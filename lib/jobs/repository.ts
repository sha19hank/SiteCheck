// ═══════════════════════════════════════════════════════════════════════════════
// Job Queue Repository (Supabase / Postgres implementation)
// ═══════════════════════════════════════════════════════════════════════════════

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AuditJobPayload,
  EnqueueJobInput,
  JobKind,
  JobProgress,
  JobRecord,
  JobRepository,
  JobStage,
  JobState,
} from "./types.ts";

interface JobRow {
  id: string;
  audit_id: string | null;
  kind: JobKind;
  payload: AuditJobPayload;
  state: JobState;
  attempts: number;
  max_attempts: number;
  worker_id: string | null;
  heartbeat_at: string | null;
  progress_stage: JobStage;
  progress_message: string;
  progress_current: number;
  progress_total: number;
  last_error: string | null;
  run_after: string;
  created_at: string;
  updated_at: string;
}

function mapRow(row: JobRow): JobRecord {
  return {
    id: row.id,
    auditId: row.audit_id,
    kind: row.kind,
    payload: row.payload,
    state: row.state,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    workerId: row.worker_id,
    heartbeatAt: row.heartbeat_at,
    progress: {
      stage: row.progress_stage,
      message: row.progress_message,
      current: row.progress_current,
      total: row.progress_total,
    },
    lastError: row.last_error,
    runAfter: row.run_after,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SupabaseJobRepository implements JobRepository {
  private readonly supabase: SupabaseClient;

  constructor(supabase: SupabaseClient) {
    this.supabase = supabase;
  }

  async enqueue(input: EnqueueJobInput): Promise<JobRecord> {
    const { data, error } = await this.supabase
      .from("jobs")
      .insert({
        audit_id: input.auditId,
        kind: input.kind ?? "audit",
        payload: input.payload,
        max_attempts: input.maxAttempts ?? 3,
        run_after: input.runAfter ?? new Date().toISOString(),
        state: "queued",
        progress_stage: "queued",
        progress_message: "Queued for analysis",
        progress_current: 0,
        progress_total: 1,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to enqueue job: ${error?.message ?? "No row returned"}`);
    }
    return mapRow(data as JobRow);
  }

  async claimNext(workerId: string, staleSeconds = 120): Promise<JobRecord | null> {
    const { data, error } = await this.supabase.rpc("claim_next_job", {
      p_worker_id: workerId,
      p_stale_seconds: staleSeconds,
    });

    if (error) {
      throw new Error(`claim_next_job RPC failed: ${error.message}`);
    }

    const rows = Array.isArray(data) ? data : data ? [data] : [];
    if (rows.length === 0) return null;
    return mapRow(rows[0] as JobRow);
  }

  async heartbeat(jobId: string, workerId: string): Promise<void> {
    const now = new Date().toISOString();
    await this.supabase
      .from("jobs")
      .update({ heartbeat_at: now, updated_at: now })
      .eq("id", jobId)
      .eq("worker_id", workerId);
  }

  async updateProgress(jobId: string, workerId: string, progress: JobProgress): Promise<void> {
    const now = new Date().toISOString();
    await this.supabase
      .from("jobs")
      .update({
        progress_stage: progress.stage,
        progress_message: progress.message,
        progress_current: progress.current,
        progress_total: Math.max(1, progress.total),
        heartbeat_at: now,
        updated_at: now,
      })
      .eq("id", jobId)
      .eq("worker_id", workerId);
  }

  async complete(jobId: string, workerId: string): Promise<void> {
    const { error } = await this.supabase.rpc("complete_job", {
      p_job_id: jobId,
      p_worker_id: workerId,
    });
    if (error) {
      throw new Error(`complete_job RPC failed: ${error.message}`);
    }
  }

  async fail(
    jobId: string,
    workerId: string,
    errorMessage: string,
    retryDelaySeconds: number
  ): Promise<"queued" | "failed" | "not_found" | "lost_lease"> {
    const { data, error } = await this.supabase.rpc("fail_job", {
      p_job_id: jobId,
      p_worker_id: workerId,
      p_error: errorMessage,
      p_retry_delay_seconds: retryDelaySeconds,
    });
    if (error) {
      throw new Error(`fail_job RPC failed: ${error.message}`);
    }
    return (data as "queued" | "failed" | "not_found" | "lost_lease") ?? "failed";
  }

  async getById(jobId: string): Promise<JobRecord | null> {
    const { data, error } = await this.supabase
      .from("jobs")
      .select("*")
      .eq("id", jobId)
      .single();

    if (error || !data) return null;
    return mapRow(data as JobRow);
  }
}
