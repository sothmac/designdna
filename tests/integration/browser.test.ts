import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { liveSessionCount, navigate, openSession } from "@/engines/browser/browser-engine";
import { startFixtureServer, type FixtureServer } from "../helpers/server";

let srv: FixtureServer;
beforeAll(async () => {
  srv = await startFixtureServer({
    "/": "<!doctype html><title>Hello</title><h1>Hi</h1>",
    "/redirect-meta": (_q, r) => { r.writeHead(302, { location: "http://169.254.169.254/latest/meta-data" }); r.end(); },
    "/slow": (_q, r) => { setTimeout(() => { r.writeHead(200); r.end("late"); }, 8000); },
    "/sub": `<!doctype html><title>sub</title><img src="http://169.254.169.254/x.png"><img src="http://10.0.0.1/y.png">`,
  });
});
afterAll(() => srv.close());

describe("browser engine", () => {
  it("loads a page through the guarded proxy and cleans up", async () => {
    const s = await openSession({ viewport: "desktop", policy: srv.policy });
    expect(liveSessionCount()).toBe(1);
    const nav = await navigate(s, srv.origin + "/", 15000, srv.policy);
    expect(nav.title).toBe("Hello");
    await s.close();
    expect(liveSessionCount()).toBe(0);
  });
  it("blocks redirects to cloud metadata", async () => {
    const s = await openSession({ viewport: "desktop", policy: srv.policy });
    try {
      await expect(navigate(s, srv.origin + "/redirect-meta", 15000, srv.policy)).rejects.toThrow();
      expect(s.proxy.blocked.some((b) => b.target.includes("169.254.169.254"))).toBe(true);
    } finally { await s.close(); }
    expect(liveSessionCount()).toBe(0);
  });
  it("blocks private sub-resource requests", async () => {
    const s = await openSession({ viewport: "desktop", policy: srv.policy });
    try {
      await navigate(s, srv.origin + "/sub", 15000, srv.policy);
      await s.page.waitForTimeout(500);
      const targets = s.proxy.blocked.map((b) => b.target).join(" ");
      expect(targets).toContain("169.254.169.254");
      expect(targets).toContain("10.0.0.1");
    } finally { await s.close(); }
  });
  it("times out slow pages and still cleans up", async () => {
    const s = await openSession({ viewport: "desktop", policy: srv.policy });
    try { await expect(navigate(s, srv.origin + "/slow", 1500, srv.policy)).rejects.toThrow(/Timeout/i); }
    finally { await s.close(); }
    expect(liveSessionCount()).toBe(0);
  });
  it("closes the session when the abort signal fires", async () => {
    const ac = new AbortController();
    const s = await openSession({ viewport: "mobile", policy: srv.policy, signal: ac.signal });
    ac.abort();
    await new Promise((r) => setTimeout(r, 500));
    expect(liveSessionCount()).toBe(0);
    void s;
  });
});
