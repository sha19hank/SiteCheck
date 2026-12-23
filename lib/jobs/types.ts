// ═══════════════════════════════════════════════════════════════════════════════
// Job Queue Contracts (Sprint P1.1)
//
// Shared interfaces for the Postgres-backed queue and in-memory test queue.
// ═══════════════════════════════════════════════════════════════════════════════

export type JobState = "queued" | "running" | "completed" | "failed" | "cancelled";

export type JobKind = "audit" | "recrawl" | "verify_fix";

export type JobStage =
  | "queued"
  | "validating"
  | "discovering"
  | "fetching"
  | "speed_tests"
  | "analyzing"
  | "scoring"
  | "saving"
  | "done"
  | "failed";

export interface AuditJobPayload {
  url: string;
  domain: string;
  pageLimit?: number;
  email?: string;
}

export interface JobProgress {
  stage: JobStage;
  message: string;
  current: number;
  total: number;
}

export interface JobRecord<TPayload = AuditJobPayload> {
  id: string;
  auditId: string | null;
  kind: JobKind;
  payload: TPayload;
  state: JobState;
  attempts: number;
  maxAttempts: number;
  workerId: string | null;
  heartbeatAt: string | null;
  progress: JobProgress;
  lastError: string | null;
  runAfter: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnqueueJobInput<TPayload = AuditJobPayload> {
  auditId: string | null;
  kind?: JobKind;
  payload: TPayload;
  maxAttempts?: number;
  runAfter?: string;
}

export interface JobRepository<TPayload = AuditJobPayload> {
  enqueue(input: EnqueueJobInput<TPayload>): Promise<JobRecord<TPayload>>;
  claimNext(workerId: string, staleSeconds: number): Promise<JobRecord<TPayload> | null>;
  heartbeat(jobId: string, workerId: string): Promise<void>;
  updateProgress(jobId: string, workerId: string, progress: JobProgress): Promise<void>;
  complete(jobId: string, workerId: string): Promise<void>;
  fail(
    jobId: string,
    workerId: string,
    errorMessage: string,
    retryDelaySeconds: number
  ): Promise<"queued" | "failed" | "not_found" | "lost_lease">;
  getById(jobId: string): Promise<JobRecord<TPayload> | null>;
}

export type JobProgressReporter = (progress: JobProgress) => Promise<void>;

export type JobHandler<TPayload = AuditJobPayload> = (
  job: JobRecord<TPayload>,
  reportProgress: JobProgressReporter
) => Promise<void>;
