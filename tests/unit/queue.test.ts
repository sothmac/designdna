import { describe, expect, it } from "vitest";
import { JobQueue } from "@/lib/job-queue";

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("x", "AbortError")); });
});

describe("JobQueue", () => {
  it("runs one job at a time and computes progress from real stages", async () => {
    const q = new JobQueue();
    let concurrent = 0, max = 0;
    const mk = () => { const my = { id: "" }; my.id = q.enqueue(["connecting", "colors"], async (c) => {
      concurrent++; max = Math.max(max, concurrent);
      c.begin("connecting"); await sleep(20); c.done("connecting");
      expect(q.get(my.id)!.progress.fraction).toBe(0.5);
      c.begin("colors"); await sleep(20); c.done("colors");
      concurrent--; return "ok";
    }); return my.id; };
    const idOf = mk(); const b = mk();
    const [ra, rb] = await Promise.all([q.wait(idOf), q.wait(b)]);
    expect(max).toBe(1);
    expect(ra?.status).toBe("completed"); expect(rb?.progress.fraction).toBe(1);
  });
  it("cancels running and queued jobs", async () => {
    const q = new JobQueue();
    const a = q.enqueue(["connecting"], async (c) => { await sleep(5000, c.signal); });
    const b = q.enqueue(["connecting"], async () => "never");
    await sleep(30);
    expect(q.cancel(b)).toBe(true);
    expect(q.cancel(a)).toBe(true);
    expect((await q.wait(a))?.status).toBe("cancelled");
    expect((await q.wait(b))?.status).toBe("cancelled");
  });
  it("records failures and keeps processing", async () => {
    const q = new JobQueue();
    const a = q.enqueue(["connecting"], async () => { throw new Error("boom"); });
    const b = q.enqueue(["connecting"], async () => 1);
    expect((await q.wait(a))?.error).toBe("boom");
    expect((await q.wait(b))?.status).toBe("completed");
  });
});
