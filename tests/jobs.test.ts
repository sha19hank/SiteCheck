import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeRetryDelaySeconds,
  isHeartbeatStale,
  sanitizeJobError,
} from "../lib/jobs/backoff.ts";
import { WorkerLoop } from "../lib/jobs/runner.ts";
import type {
  AuditJobPayload,
  EnqueueJobInput,
  JobProgress,
  JobRecord,
  JobRepository,
} from "../lib/jobs/types.ts";

class InMemoryJobRepository implements JobRepository<AuditJobPayload> {
  public jobs: JobRecord<AuditJobPayload>[] = [];
  public heartbeats = 0;
  private nowMs: () => number;
  private seq = 1;

  constructor(nowMs: () => number = () => Date.now()) {
    this.nowMs = nowMs;
  }

  async enqueue(input: EnqueueJobInput<AuditJobPayload>): Promise<JobRecord<AuditJobPayload>> {
    const nowIso = new Date(this.nowMs()).toISOString();
    const record: JobRecord<AuditJobPayload> = {
      id: `job-${this.seq++}`,
      auditId: input.auditId,
      kind: input.kind ?? "audit",
      payload: input.payload,
      state: "queued",
      attempts: 0,
      maxAttempts: input.maxAttempts ?? 3,
      workerId: null,
      heartbeatAt: null,
      progress: { stage: "queued", message: "Queued", current: 0, total: 1 },
      lastError: null,
      runAfter: input.runAfter ?? nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.jobs.push(record);
    return structuredClone(record);
  }

  async claimNext(workerId: string, staleSeconds: number): Promise<JobRecord<AuditJobPayload> | null> {
    const now = this.nowMs();
    for (const job of this.jobs) {
      if (
        job.state === "running" &&
        job.attempts >= job.maxAttempts &&
        isHeartbeatStale(job.heartbeatAt, staleSeconds, now)
      ) {
        job.state = "failed";
        job.workerId = null;
        job.lastError = job.lastError ?? "Worker heartbeat expired after max attempts";
      }
    }

    const candidate = this.jobs.find(job => {
      if (job.attempts >= job.maxAttempts) return false;
      if (job.state === "queued" && Date.parse(job.runAfter) <= now) return true;
      if (job.state === "running" && isHeartbeatStale(job.heartbeatAt, staleSeconds, now)) return true;
      return false;
    });

    if (!candidate) return null;
    candidate.state = "running";
    candidate.attempts += 1;
    candidate.workerId = workerId;
    candidate.heartbeatAt = new Date(now).toISOString();
    candidate.updatedAt = candidate.heartbeatAt;
    return structuredClone(candidate);
  }

  async heartbeat(jobId: string, workerId: string): Promise<void> {
    const job = this.jobs.find(j => j.id === jobId && j.workerId === workerId);
    if (!job) return;
    this.heartbeats += 1;
    job.heartbeatAt = new Date(this.nowMs()).toISOString();
    job.updatedAt = job.heartbeatAt;
  }

  async updateProgress(jobId: string, workerId: string, progress: JobProgress): Promise<void> {
    const job = this.jobs.find(j => j.id === jobId && j.workerId === workerId);
    if (!job) return;
    job.progress = progress;
    job.heartbeatAt = new Date(this.nowMs()).toISOString();
    job.updatedAt = job.heartbeatAt;
  }

  async complete(jobId: string, workerId: string): Promise<void> {
    const job = this.jobs.find(j => j.id === jobId && j.workerId === workerId);
    if (!job) return;
    job.state = "completed";
    job.progress = { stage: "done", message: "Complete", current: job.progress.total, total: job.progress.total };
    job.updatedAt = new Date(this.nowMs()).toISOString();
  }

  async fail(
    jobId: string,
    workerId: string,
    errorMessage: string,
    retryDelaySeconds: number
  ): Promise<"queued" | "failed" | "not_found" | "lost_lease"> {
    const job = this.jobs.find(j => j.id === jobId);
    if (!job) return "not_found";
    if (job.workerId && job.workerId !== workerId) return "lost_lease";

    job.lastError = errorMessage;
    job.workerId = null;
    if (job.attempts < job.maxAttempts) {
      job.state = "queued";
      job.runAfter = new Date(this.nowMs() + retryDelaySeconds * 1000).toISOString();
      return "queued";
    }
    job.state = "failed";
    return "failed";
  }

  async getById(jobId: string): Promise<JobRecord<AuditJobPayload> | null> {
    const job = this.jobs.find(j => j.id === jobId);
    return job ? structuredClone(job) : null;
  }
}

describe("job backoff helpers", () => {
  it("computes bounded exponential retry delays", () => {
    assert.equal(computeRetryDelaySeconds(1), 15);
    assert.equal(computeRetryDelaySeconds(2), 60);
    assert.equal(computeRetryDelaySeconds(3), 240);
    assert.equal(computeRetryDelaySeconds(4), 300);
  });

  it("detects stale heartbeats accurately", () => {
    const now = 1_000_000;
    assert.equal(isHeartbeatStale(null, 120, now), true);
    assert.equal(isHeartbeatStale(new Date(now - 60_000).toISOString(), 120, now), false);
    assert.equal(isHeartbeatStale(new Date(now - 121_000).toISOString(), 120, now), true);
  });

  it("sanitizes multiline error messages", () => {
    assert.equal(sanitizeJobError(new Error("Line 1\nLine 2\tOK")), "Line 1 Line 2 OK");
    assert.ok(sanitizeJobError("x".repeat(900), 100).length === 100);
  });
});

describe("WorkerLoop", () => {
  it("claims, reports progress, and completes a job once (no double claim)", async () => {
    const repo = new InMemoryJobRepository();
    const enqueued = await repo.enqueue({
      auditId: "audit-1",
      payload: { url: "https://example.com", domain: "example.com" },
    });

    const stages: string[] = [];
    const loopA = new WorkerLoop(
      repo,
      async (job, report) => {
        await report({ stage: "fetching", message: "Fetching", current: 1, total: 2 });
        stages.push(`${job.id}:fetching`);
        await report({ stage: "saving", message: "Saving", current: 2, total: 2 });
      },
      { workerId: "worker-a" }
    );
    const loopB = new WorkerLoop(repo, async () => {
      throw new Error("worker-b should never claim an already completed job");
    }, { workerId: "worker-b" });

    assert.equal(await loopA.runOnce(), true);
    assert.equal(await loopB.runOnce(), false);

    const saved = await repo.getById(enqueued.id);
    assert.equal(saved?.state, "completed");
    assert.equal(saved?.progress.stage, "done");
    assert.deepEqual(stages, ["job-1:fetching"]);
  });

  it("recovers a job when a worker crashes mid-flight (stale heartbeat)", async () => {
    let clock = 1_000_000;
    const repo = new InMemoryJobRepository(() => clock);
    const job = await repo.enqueue({
      auditId: "audit-crash",
      payload: { url: "https://crash-test.example", domain: "crash-test.example" },
      maxAttempts: 3,
    });

    // Simulate worker-dead claiming the job and crashing without completing it
    const claimed = await repo.claimNext("worker-dead", 120);
    assert.equal(claimed?.id, job.id);
    assert.equal(claimed?.attempts, 1);

    // Before lease expiry, another worker must NOT steal it
    clock += 60_000;
    assert.equal(await repo.claimNext("worker-alive", 120), null);

    // After lease expiry, worker-alive safely reclaims and completes it
    clock += 61_000;
    const loopAlive = new WorkerLoop(repo, async () => {}, {
      workerId: "worker-alive",
      staleSeconds: 120,
    });
    assert.equal(await loopAlive.runOnce(), true);

    const finished = await repo.getById(job.id);
    assert.equal(finished?.state, "completed");
    assert.equal(finished?.attempts, 2);
    assert.equal(finished?.workerId, "worker-alive");
  });

  it("retries failed jobs with backoff and marks failed after maxAttempts", async () => {
    let clock = 2_000_000;
    const repo = new InMemoryJobRepository(() => clock);
    const job = await repo.enqueue({
      auditId: "audit-retry",
      payload: { url: "https://flaky.example", domain: "flaky.example" },
      maxAttempts: 2,
    });

    const outcomes: string[] = [];
    const loop = new WorkerLoop(
      repo,
      async () => {
        throw new Error("Transient upstream timeout");
      },
      {
        workerId: "worker-1",
        onJobError: (_j, _e, outcome) => outcomes.push(outcome),
      }
    );

    // Attempt 1 fails -> re-queued with 15s backoff
    assert.equal(await loop.runOnce(), true);
    assert.equal((await repo.getById(job.id))?.state, "queued");
    assert.equal(outcomes[0], "queued");

    // Not due yet during backoff window
    assert.equal(await loop.runOnce(), false);

    // Advance past 15s backoff -> Attempt 2 fails -> permanently failed
    clock += 16_000;
    assert.equal(await loop.runOnce(), true);
    const finalJob = await repo.getById(job.id);
    assert.equal(finalJob?.state, "failed");
    assert.equal(finalJob?.attempts, 2);
    assert.equal(outcomes[1], "failed");
    assert.equal(finalJob?.lastError, "Transient upstream timeout");
  });

  it("respects stop() and sends heartbeats while executing", async () => {
    const repo = new InMemoryJobRepository();
    await repo.enqueue({
      auditId: "audit-beat",
      payload: { url: "https://slow.example", domain: "slow.example" },
    });

    const loop = new WorkerLoop(
      repo,
      async () => {
        await new Promise(r => setTimeout(r, 60));
      },
      { workerId: "worker-beat", heartbeatIntervalMs: 15 }
    );

    assert.equal(await loop.runOnce(), true);
    assert.ok(repo.heartbeats >= 1, `Expected >= 1 heartbeat, got ${repo.heartbeats}`);

    loop.stop();
    await repo.enqueue({
      auditId: "audit-after-stop",
      payload: { url: "https://after.example", domain: "after.example" },
    });
    assert.equal(await loop.runOnce(), false);
  });
});
