import { randomUUID } from "node:crypto";
import { analysisScreenshotsPath, createAnalysis, failOrphans, getAnalysis, saveResult, setStatus, type AnalysisRow } from "@/database/analyses";
import { runAnalysis } from "@/engines/pipeline";
import { validateTargetUrl, type SecurityPolicy } from "@/engines/security/url-validator";
import { AnalysisSettingsSchema, stagesForMode, type AnalysisSettings } from "@/schemas/common";
import { getQueue, type JobQueue, type JobSnapshot } from "./job-queue";

/**
 * Optional test-only policy for end-to-end tests: exempt exactly one `host:port` (the local fixture server).
 * Without DESIGNDNA_E2E_FIXTURE this is empty and every private/loopback target is blocked.
 */
export function policyFromEnv(): SecurityPolicy {
  const fx = process.env.DESIGNDNA_E2E_FIXTURE; // e.g. "fixture.test:4567"
  if (!fx || !/^[a-z0-9.-]+:\d{2,5}$/i.test(fx)) return {};
  const host = fx.split(":")[0]!;
  return { allowedHosts: [fx], resolver: async (h) => (h === host ? ["127.0.0.1"] : (await import("node:dns/promises")).lookup(h, { all: true, verbatim: true }).then((r) => r.map((x) => x.address))) };
}

let booted = false;
function boot() { if (!booted) { booted = true; failOrphans(); } }

export interface StartOptions { queue?: JobQueue; policy?: SecurityPolicy }

/** Validate the URL (incl. DNS) up front so bad input is rejected synchronously, then enqueue. */
export async function startAnalysis(url: string, settingsInput: Partial<AnalysisSettings> = {}, opts: StartOptions = {}): Promise<AnalysisRow> {
  boot();
  const settings = AnalysisSettingsSchema.parse(settingsInput);
  const policy = opts.policy ?? policyFromEnv();
  const { url: checked } = await validateTargetUrl(url, policy);
  const id = randomUUID();
  const row = createAnalysis(id, checked.href, settings);
  const queue = opts.queue ?? getQueue();
  queue.enqueue(stagesForMode(settings.mode), async (ctx) => {
    setStatus(id, "running");
    try {
      const result = await runAnalysis({ id, url: checked.href, settings, screenshotsDir: analysisScreenshotsPath(id), policy }, ctx);
      saveResult(result);
      return { id };
    } catch (err) {
      if (ctx.signal.aborted || (err instanceof Error && err.name === "AbortError")) setStatus(id, "cancelled");
      else setStatus(id, "failed", err instanceof Error ? err.message : String(err));
      throw err;
    }
  }, id);
  return row;
}

export function cancelAnalysis(id: string, queue: JobQueue = getQueue()): boolean {
  const ok = queue.cancel(id);
  if (ok && getAnalysis(id)?.status === "queued") setStatus(id, "cancelled");
  return ok;
}

export function progressOf(id: string, queue: JobQueue = getQueue()): { row: AnalysisRow | null; job: JobSnapshot | null } {
  boot();
  return { row: getAnalysis(id), job: queue.get(id) ?? null };
}
