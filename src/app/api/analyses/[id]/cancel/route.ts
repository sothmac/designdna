import { NextResponse } from "next/server";
import { cancelAnalysis } from "@/lib/analysis-service";
import { sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  const { id } = await params;
  return NextResponse.json({ cancelled: cancelAnalysis(id) });
}
