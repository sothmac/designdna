import { NextResponse } from "next/server";
import { getAnalysis } from "@/database/analyses";
import { startAnalysis } from "@/lib/analysis-service";
import { fail, notFound, sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  const { id } = await params;
  const row = getAnalysis(id);
  if (!row) return notFound();
  try { const next = await startAnalysis(row.url, row.settings); return NextResponse.json({ id: next.id }, { status: 202 }); } catch (e) { return fail(e); }
}
