import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { navigate, openSession } from "@/engines/browser/browser-engine";
import { startFixtureServer, type FixtureServer } from "../helpers/server";
import type { SecurityPolicy } from "@/engines/security/url-validator";

let srv: FixtureServer;
beforeAll(async () => { srv = await startFixtureServer({ "/secret": "<title>INTERNAL SECRET</title><p>internal admin panel</p>" }); });
afterAll(() => srv.close());

describe("DNS rebinding", () => {
  it("a name that is public when validated but private when connected cannot reach internal services", async () => {
    // Classic rebinding: 1st lookup (user-facing validation) → public IP; every later lookup → 127.0.0.1.
    let calls = 0;
    const policy: SecurityPolicy = { resolver: async () => (++calls === 1 ? ["93.184.216.34"] : ["127.0.0.1"]) };
    const s = await openSession({ viewport: "desktop", policy });
    try {
      // validateTargetUrl inside navigate() consumes lookup #1 (public). The proxy's own lookup (#2) sees the private address.
      await expect(navigate(s, `http://rebind.example.com:${srv.port}/secret`, 8000, policy)).rejects.toThrow();
      expect(s.proxy.blocked.some((b) => /blocked address/.test(b.message))).toBe(true);
      expect(await s.page.content()).not.toContain("INTERNAL SECRET");
    } finally { await s.close(); }
  });
  it("the proxy pins to the validated IP: Chromium never resolves names itself", async () => {
    const policy: SecurityPolicy = { allowedHosts: ["fixture.test"], resolver: async () => ["127.0.0.1"] };
    const s = await openSession({ viewport: "desktop", policy });
    try {
      // A host Chromium could resolve on its own (localhost) is still routed through the proxy and refused.
      await expect(navigate(s, `http://localhost:${srv.port}/secret`, 8000, policy)).rejects.toThrow();
      expect(await s.page.content()).not.toContain("INTERNAL SECRET");
    } finally { await s.close(); }
  });
});
