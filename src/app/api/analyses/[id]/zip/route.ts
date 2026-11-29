import { NextResponse } from "next/server";
import { analysisScreenshotsPath, getEdits, getResult } from "@/database/analyses";
import fs from "node:fs";
import path from "node:path";
import { buildReferenceHtml } from "@/engines/reference/sheet";
import { renderReferencePng } from "@/engines/reference/render";
import { buildZip } from "@/engines/export/bundle";
import { applyEdits } from "@/lib/apply-edits";
import { notFound } from "@/lib/http";
import { sanitizeFileName } from "@/lib/paths";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = getResult(id);
  if (!base) return notFound();
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") === "tr" ? "tr" : q.get("lang") === "en" ? "en" : undefined;
  const result = q.get("edited") === "1" ? applyEdits(base, getEdits(id)) : base;
  const refFile = path.join(analysisScreenshotsPath(id), "design-reference.png");
  let ref: Buffer | null = null;
  try { ref = q.get("edited") !== "1" && fs.existsSync(refFile) ? fs.readFileSync(refFile) : await renderReferencePng(buildReferenceHtml(result)); } catch { ref = null; }
  const buf = await buildZip(result, analysisScreenshotsPath(id), lang, ref);
  let host = "design"; try { host = new URL(base.meta.finalUrl).hostname; } catch { /* keep default */ }
  return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="designdna-${sanitizeFileName(host)}.zip"`, "cache-control": "no-store" } });
}
