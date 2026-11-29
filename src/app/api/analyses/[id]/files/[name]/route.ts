import { NextResponse } from "next/server";
import { getEdits, getResult } from "@/database/analyses";
import { buildExportFiles, CONTENT_TYPES, isExportFileName } from "@/engines/export/bundle";
import { applyEdits } from "@/lib/apply-edits";
import { notFound } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request, { params }: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await params;
  const fileName = decodeURIComponent(name);
  if (!isExportFileName(fileName)) return notFound();
  const base = getResult(id);
  if (!base) return notFound();
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") === "tr" ? "tr" : q.get("lang") === "en" ? "en" : base.meta.settings.exportLanguage;
  const result = q.get("edited") === "1" ? applyEdits(base, getEdits(id)) : base;
  const body = buildExportFiles(result, lang)[fileName];
  const headers: Record<string, string> = { "content-type": CONTENT_TYPES[fileName], "x-content-type-options": "nosniff", "cache-control": "no-store" };
  if (q.get("download") === "1") headers["content-disposition"] = `attachment; filename="${fileName}"`;
  return new NextResponse(body, { headers });
}
