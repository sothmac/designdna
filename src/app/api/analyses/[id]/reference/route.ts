import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { analysisScreenshotsPath, getEdits, getResult } from "@/database/analyses";
import { buildReferenceHtml } from "@/engines/reference/sheet";
import { renderReferencePng } from "@/engines/reference/render";
import { applyEdits } from "@/lib/apply-edits";
import { notFound } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ?format=html → the static sheet (CSP forbids scripts and network); default → design-reference.png (rendered once, cached on disk). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = getResult(id);
  if (!base) return notFound();
  const q = new URL(req.url).searchParams;
  const edited = q.get("edited") === "1";
  const result = edited ? applyEdits(base, getEdits(id)) : base;
  if (q.get("format") === "html") {
    return new NextResponse(buildReferenceHtml(result), { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox", "x-content-type-options": "nosniff", "cache-control": "no-store" } });
  }
  const file = path.join(analysisScreenshotsPath(id), "design-reference.png");
  let png: Buffer;
  if (!edited && fs.existsSync(file)) png = fs.readFileSync(file);
  else { png = await renderReferencePng(buildReferenceHtml(result)); if (!edited) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, png); } }
  const headers: Record<string, string> = { "content-type": "image/png", "cache-control": "no-store", "x-content-type-options": "nosniff" };
  if (q.get("download") === "1") headers["content-disposition"] = 'attachment; filename="design-reference.png"';
  return new NextResponse(new Uint8Array(png), { headers });
}
