import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db";
import { dataDir, screenshotsDir } from "@/lib/paths";
import { AnalysisResultSchema, type AnalysisResult } from "@/schemas/analysis";
import { AnalysisSettingsSchema, type AnalysisSettings } from "@/schemas/common";
import type { TokenSet } from "@/engines/tokens/types";

export type AnalysisStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface AnalysisRow {
  id: string; url: string; finalUrl: string | null; title: string | null; status: AnalysisStatus; mode: string; settings: AnalysisSettings; error: string | null;
  createdAt: string; finishedAt: string | null; palette: string[]; screenshot: string | null;
}

interface DbRow { id: string; url: string; final_url: string | null; title: string | null; status: AnalysisStatus; mode: string; settings_json: string; error: string | null; created_at: string; finished_at: string | null; palette_json: string | null; screenshot_path: string | null }

const toRow = (r: DbRow): AnalysisRow => ({
  id: r.id, url: r.url, finalUrl: r.final_url, title: r.title, status: r.status, mode: r.mode, settings: AnalysisSettingsSchema.parse(JSON.parse(r.settings_json)), error: r.error,
  createdAt: r.created_at, finishedAt: r.finished_at, palette: r.palette_json ? (JSON.parse(r.palette_json) as string[]) : [], screenshot: r.screenshot_path,
});

export function createAnalysis(id: string, url: string, settings: AnalysisSettings): AnalysisRow {
  getDb().prepare("INSERT INTO analyses (id,url,status,mode,settings_json,created_at) VALUES (?,?,?,?,?,?)").run(id, url, "queued", settings.mode, JSON.stringify(settings), new Date().toISOString());
  return getAnalysis(id)!;
}
export function setStatus(id: string, status: AnalysisStatus, error?: string) {
  const terminal = status === "failed" || status === "cancelled";
  getDb().prepare("UPDATE analyses SET status=?, error=?, finished_at=CASE WHEN ? THEN ? ELSE finished_at END WHERE id=?").run(status, error ?? null, terminal ? 1 : 0, new Date().toISOString(), id);
}
export function saveResult(result: AnalysisResult) {
  const m = result.meta;
  const palette = result.colors.palette.filter((c) => c.alpha >= 1).slice(0, 8).map((c) => c.hex);
  const shot = result.screenshots[0]?.file ?? null;
  getDb().prepare("UPDATE analyses SET status='completed', final_url=?, title=?, error=NULL, finished_at=?, palette_json=?, screenshot_path=?, result_json=? WHERE id=?")
    .run(m.finalUrl, m.title, new Date().toISOString(), JSON.stringify(palette), shot, JSON.stringify(result), m.id);
}
export function getAnalysis(id: string): AnalysisRow | null {
  const r = getDb().prepare("SELECT id,url,final_url,title,status,mode,settings_json,error,created_at,finished_at,palette_json,screenshot_path FROM analyses WHERE id=?").get(id) as DbRow | undefined;
  return r ? toRow(r) : null;
}
export function listAnalyses(limit = 200): AnalysisRow[] {
  return (getDb().prepare("SELECT id,url,final_url,title,status,mode,settings_json,error,created_at,finished_at,palette_json,screenshot_path FROM analyses ORDER BY created_at DESC LIMIT ?").all(limit) as DbRow[]).map(toRow);
}
export function getResult(id: string): AnalysisResult | null {
  const r = getDb().prepare("SELECT result_json FROM analyses WHERE id=?").get(id) as { result_json: string | null } | undefined;
  return r?.result_json ? AnalysisResultSchema.parse(JSON.parse(r.result_json)) : null;
}
/** User edits are stored separately; the original analysis is never overwritten. */
export function getEdits(id: string): TokenSet | null {
  const r = getDb().prepare("SELECT edits_json FROM analyses WHERE id=?").get(id) as { edits_json: string | null } | undefined;
  return r?.edits_json ? (JSON.parse(r.edits_json) as TokenSet) : null;
}
export function saveEdits(id: string, tokens: TokenSet | null) {
  getDb().prepare("UPDATE analyses SET edits_json=? WHERE id=?").run(tokens ? JSON.stringify(tokens) : null, id);
}
export function analysisScreenshotsPath(id: string): string { return path.join(dataDir(), "screenshots", id.replace(/[^\w-]/g, "")); }
export function deleteAnalysis(id: string): boolean {
  const res = getDb().prepare("DELETE FROM analyses WHERE id=?").run(id);
  const dir = analysisScreenshotsPath(id);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  return res.changes > 0;
}
/** On startup, anything left "running"/"queued" by a previous process can never finish. */
export function failOrphans() {
  getDb().prepare("UPDATE analyses SET status='failed', error='Interrupted by application restart', finished_at=? WHERE status IN ('queued','running')").run(new Date().toISOString());
}
export function storageUsage(): { dbBytes: number; screenshotBytes: number; count: number } {
  const dir = path.join(dataDir(), "screenshots");
  const size = (p: string): number => (fs.existsSync(p) ? fs.readdirSync(p, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? size(path.join(p, e.name)) : fs.statSync(path.join(p, e.name)).size), 0) : 0);
  const dbFile = path.join(dataDir(), "designdna.sqlite");
  return { dbBytes: fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0, screenshotBytes: size(dir), count: (getDb().prepare("SELECT COUNT(*) c FROM analyses").get() as { c: number }).c };
}
export function getSetting<T>(key: string, fallback: T): T {
  const r = getDb().prepare("SELECT value FROM app_settings WHERE key=?").get(key) as { value: string } | undefined;
  return r ? (JSON.parse(r.value) as T) : fallback;
}
export function setSetting(key: string, value: unknown) {
  getDb().prepare("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, JSON.stringify(value));
}
export { screenshotsDir };
