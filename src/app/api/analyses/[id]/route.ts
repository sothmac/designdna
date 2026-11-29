import { NextResponse } from "next/server";
import { deleteAnalysis, getAnalysis } from "@/database/analyses";
import { cancelAnalysis, progressOf } from "@/lib/analysis-service";
import { getQueue } from "@/lib/job-queue";
import { notFound, sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const { row, job } = progressOf(id);
  if (!row) return notFound();
  return NextResponse.json({ analysis: row, progress: job ? job.progress : null });
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  const { id } = await params;
  const row = getAnalysis(id);
  if (!row) return notFound();
  if (row.status === "running" || row.status === "queued") { cancelAnalysis(id); await getQueue().wait(id); }
  deleteAnalysis(id);
  return NextResponse.json({ ok: true });
}
