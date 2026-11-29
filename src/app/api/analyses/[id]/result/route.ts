import { NextResponse } from "next/server";
import { getEdits, getResult } from "@/database/analyses";
import { notFound } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = getResult(id);
  if (!result) return notFound();
  return NextResponse.json({ result, edits: getEdits(id) });
}
