import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { JobQueue } from "@/lib/job-queue";
import { AnalysisResultSchema } from "@/schemas/analysis";
import { LIGHT_PAGE } from "../fixtures/pages";
import { startFixtureServer, type FixtureServer } from "../helpers/server";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dd-data-"));
process.env.DESIGNDNA_DATA_DIR = dir;
let srv: FixtureServer;
beforeAll(async () => { srv = await startFixtureServer({ "/light": LIGHT_PAGE }); });
afterAll(async () => { await srv.close(); (await import("@/database/db")).closeDb(); fs.rmSync(dir, { recursive: true, force: true }); });

describe("persistence + library operations", () => {
  it("runs the full service flow: validate → queue → analyse → persist → list → export → delete", async () => {
    const repo = await import("@/database/analyses");
    const { startAnalysis, progressOf, cancelAnalysis } = await import("@/lib/analysis-service");
    const { buildZip } = await import("@/engines/export/bundle");
    const queue = new JobQueue();

    // rejected input never creates a row
    await expect(startAnalysis("http://10.0.0.1/", {}, { queue })).rejects.toThrow(/blocked/i);
    expect(repo.listAnalyses()).toHaveLength(0);

    const row = await startAnalysis(srv.origin + "/light", { mode: "quick" }, { queue, policy: srv.policy });
    expect(row.status).toBe("queued");
    const snap = await queue.wait(row.id);
    expect(snap?.status).toBe("completed");

    const saved = repo.getAnalysis(row.id)!;
    expect(saved).toMatchObject({ status: "completed", title: "Fixture Light" });
    expect(saved.palette.length).toBeGreaterThan(3);
    expect(saved.palette).toContain("#3b82f6");
    expect(saved.screenshot).toBe("desktop.webp");
    const result = repo.getResult(row.id)!;
    expect(() => AnalysisResultSchema.parse(result)).not.toThrow();
    expect(fs.existsSync(path.join(repo.analysisScreenshotsPath(row.id), "desktop.webp"))).toBe(true);
    // screenshots are files, never DB blobs
    expect(fs.statSync(path.join(dir, "designdna.sqlite")).size).toBeLessThan(2_000_000);

    // edits are stored separately from the original
    const edited = { ...result.tokens, tokens: result.tokens.tokens.map((t) => (t.path === "color.brand.primary" ? { ...t, css: "#ff0000", value: "#ff0000" } : t)) };
    repo.saveEdits(row.id, edited);
    expect(repo.getEdits(row.id)!.tokens.find((t) => t.path === "color.brand.primary")!.css).toBe("#ff0000");
    expect(repo.getResult(row.id)!.tokens.tokens.find((t) => t.path === "color.brand.primary")!.css).toBe("#3b82f6");

    expect((await buildZip(result, repo.analysisScreenshotsPath(row.id))).length).toBeGreaterThan(1000);
    expect(progressOf(row.id, queue).row?.id).toBe(row.id);
    expect(repo.storageUsage().count).toBe(1);

    // settings round-trip
    repo.setSetting("app", { theme: "light" });
    expect(repo.getSetting("app", {})).toEqual({ theme: "light" });

    // second analysis queued then cancelled while waiting
    const slow = await startAnalysis(srv.origin + "/light", { mode: "deep" }, { queue, policy: srv.policy });
    const waiting = await startAnalysis(srv.origin + "/light", { mode: "quick" }, { queue, policy: srv.policy });
    expect(cancelAnalysis(waiting.id, queue)).toBe(true);
    expect(repo.getAnalysis(waiting.id)!.status).toBe("cancelled");
    cancelAnalysis(slow.id, queue);
    await queue.wait(slow.id);
    expect(repo.getAnalysis(slow.id)!.status).toBe("cancelled");

    // listing newest first, delete removes files + row
    const times = repo.listAnalyses().map((r) => r.createdAt);
    expect(times).toEqual([...times].sort().reverse());
    expect(repo.listAnalyses().length).toBe(3);
    expect(repo.deleteAnalysis(row.id)).toBe(true);
    expect(repo.getAnalysis(row.id)).toBeNull();
    expect(fs.existsSync(repo.analysisScreenshotsPath(row.id))).toBe(false);
  }, 120000);

  it("marks analyses interrupted by a restart as failed", async () => {
    const repo = await import("@/database/analyses");
    repo.createAnalysis("orphan-1", "https://example.com/", { mode: "quick", defaultViewport: "desktop", maxElements: 4000, timeoutMs: 45000, screenshots: "viewport", exportLanguage: "en" });
    repo.setStatus("orphan-1", "running");
    repo.failOrphans();
    expect(repo.getAnalysis("orphan-1")).toMatchObject({ status: "failed", error: "Interrupted by application restart" });
  });
});
