import { NextResponse } from "next/server";
import { deleteAnalysis, listAnalyses, storageUsage } from "@/database/analyses";
import { sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export function GET() { return NextResponse.json(storageUsage()); }
/** DELETE ?scope=all removes every saved analysis and its screenshots. */
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  const rows = listAnalyses(100000).filter((r) => r.status !== "running" && r.status !== "queued");
  rows.forEach((r) => deleteAnalysis(r.id));
  return NextResponse.json({ deleted: rows.length });
}
