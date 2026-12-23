import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { SupabaseJobRepository } from "@/lib/jobs";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid job ID" }, { status: 400 });
  }

  try {
    const supabase = await createServiceClient();
    const repo = new SupabaseJobRepository(supabase);
    const job = await repo.getById(id);

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    let shareToken: string | null = null;
    if (job.auditId) {
      const { data: audit } = await supabase
        .from("audits")
        .select("share_token, status")
        .eq("id", job.auditId)
        .single();
      shareToken = audit?.share_token ?? null;
    }

    return NextResponse.json({
      jobId: job.id,
      auditId: job.auditId,
      shareToken,
      kind: job.kind,
      state: job.state,
      progress: job.progress,
      attempts: job.attempts,
      maxAttempts: job.maxAttempts,
      error: job.state === "failed" ? "Audit failed after multiple attempts. No credit was charged." : null,
      updatedAt: job.updatedAt,
    });
  } catch (err) {
    console.error("Job status error:", err);
    return NextResponse.json({ error: "Unable to read job status" }, { status: 500 });
  }
}
