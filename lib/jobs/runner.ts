// ═══════════════════════════════════════════════════════════════════════════════
// Worker Loop Runner (Sprint P1.1)
//
// Polls a JobRepository, maintains heartbeats during execution, forwards
// progress updates, handles retries with exponential backoff, and shuts down
// cleanly without losing or double-charging jobs.
// ═══════════════════════════════════════════════════════════════════════════════

import { computeRetryDelaySeconds, sanitizeJobError } from "./backoff.ts";
import type { AuditJobPayload, JobHandler, JobRecord, JobRepository } from "./types.ts";

export interface WorkerLoopOptions {
  workerId: string;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  staleSeconds?: number;
  onJobError?: (job: JobRecord, error: unknown, outcome: string) => void;
  onJobComplete?: (job: JobRecord) => void;
}

export class WorkerLoop<TPayload = AuditJobPayload> {
  private readonly repo: JobRepository<TPayload>;
  private readonly handler: JobHandler<TPayload>;
  private readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly staleSeconds: number;
  private readonly onJobError?: (job: JobRecord<TPayload>, error: unknown, outcome: string) => void;
  private readonly onJobComplete?: (job: JobRecord<TPayload>) => void;
  private stopped = false;

  constructor(
    repo: JobRepository<TPayload>,
    handler: JobHandler<TPayload>,
    options: WorkerLoopOptions
  ) {
    this.repo = repo;
    this.handler = handler;
    this.workerId = options.workerId;
    this.pollIntervalMs = options.pollIntervalMs ?? 2000;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 15000;
    this.staleSeconds = options.staleSeconds ?? 120;
    this.onJobError = options.onJobError as typeof this.onJobError;
    this.onJobComplete = options.onJobComplete as typeof this.onJobComplete;
  }

  stop(): void {
    this.stopped = true;
  }

  /**
   * Attempts to claim and process a single job.
   * Returns true if a job was claimed (whether it succeeded or failed), false if idle.
   */
  async runOnce(): Promise<boolean> {
    if (this.stopped) return false;

    const job = await this.repo.claimNext(this.workerId, this.staleSeconds);
    if (!job) return false;

    const beatTimer = setInterval(() => {
      this.repo.heartbeat(job.id, this.workerId).catch(() => {
        // Non-fatal; stale lease recovery handles persistent disconnect.
      });
    }, this.heartbeatIntervalMs);
    if (typeof beatTimer.unref === "function") beatTimer.unref();

    try {
      await this.handler(job, async (progress) => {
        await this.repo.updateProgress(job.id, this.workerId, progress);
      });
      await this.repo.complete(job.id, this.workerId);
      this.onJobComplete?.(job);
    } catch (err) {
      const message = sanitizeJobError(err);
      const delaySeconds = computeRetryDelaySeconds(job.attempts);
      const outcome = await this.repo.fail(job.id, this.workerId, message, delaySeconds);
      this.onJobError?.(job, err, outcome);
    } finally {
      clearInterval(beatTimer);
    }

    return true;
  }

  /**
   * Runs continuously until `stop()` is called.
   */
  async start(): Promise<void> {
    while (!this.stopped) {
      let didWork = false;
      try {
        didWork = await this.runOnce();
      } catch (err) {
        console.error(`[worker:${this.workerId}] Loop error:`, sanitizeJobError(err));
      }

      if (!didWork && !this.stopped) {
        await new Promise<void>(resolve => setTimeout(resolve, this.pollIntervalMs));
      }
    }
  }
}
