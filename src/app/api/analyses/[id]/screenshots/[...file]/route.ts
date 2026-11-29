import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { analysisScreenshotsPath } from "@/database/analyses";
import { notFound } from "@/lib/http";

export const runtime = "nodejs";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; file: string[] }> }) {
  const { id, file } = await params;
  const root = analysisScreenshotsPath(id);
  const target = path.resolve(root, ...file.map((f) => decodeURIComponent(f)));
  // Path traversal guard: the resolved path must stay inside the analysis' screenshot directory and be a .webp.
  if (!target.startsWith(root + path.sep) || !target.endsWith(".webp") || !fs.existsSync(target)) return notFound();
  return new NextResponse(new Uint8Array(fs.readFileSync(target)), { headers: { "content-type": "image/webp", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
}
