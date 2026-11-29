import { NextResponse } from "next/server";
import { getAnalysis, saveEdits } from "@/database/analyses";
import { TokenSetSchema } from "@/engines/tokens/types";
import { fail, notFound, sameOrigin } from "@/lib/http";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };
export async function PUT(req: Request, { params }: Ctx) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  const { id } = await params;
  if (!getAnalysis(id)) return notFound();
  try { saveEdits(id, TokenSetSchema.parse(await req.json())); return NextResponse.json({ ok: true }); } catch (e) { return fail(e); }
}
export async function DELETE(req: Request, { params }: Ctx) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-origin request refused" }, { status: 403 });
  const { id } = await params;
  if (!getAnalysis(id)) return notFound();
  saveEdits(id, null);
  return NextResponse.json({ ok: true });
}
