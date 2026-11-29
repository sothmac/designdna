import fs from "node:fs";
import path from "node:path";

/** Root for the SQLite DB and screenshots. Override with DESIGNDNA_DATA_DIR. */
export function dataDir(): string {
  const dir = process.env.DESIGNDNA_DATA_DIR ? path.resolve(process.env.DESIGNDNA_DATA_DIR) : path.resolve(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function screenshotsDir(analysisId: string): string {
  const dir = path.join(dataDir(), "screenshots", sanitizeFileName(analysisId));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Strip anything that is not a safe filename character. Never returns an empty string or dot-segments. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 80);
  return cleaned || "file";
}
