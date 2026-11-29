import http from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { navigate, openSession } from "@/engines/browser/browser-engine";
import { startFixtureServer, type FixtureServer } from "../helpers/server";

let internal: http.Server; let hits: string[] = []; let port = 0; let srv: FixtureServer; let wss: WebSocketServer;
beforeAll(async () => {
  internal = http.createServer((req, res) => { hits.push(`http ${req.url}`); res.end("internal"); });
  wss = new WebSocketServer({ server: internal }); wss.on("connection", () => hits.push("ws"));
  await new Promise<void>((r) => internal.listen(0, "127.0.0.1", () => r())); port = (internal.address() as AddressInfo).port;
  const attack = `<!doctype html><title>attack</title><body><script>
    const t = ${port}, urls = ["http://127.0.0.1:"+t+"/fetch", "http://localhost:"+t+"/localhost", "http://[::1]:"+t+"/v6", "http://[::ffff:7f00:1]:"+t+"/mapped", "http://[::ffff:127.0.0.1]:"+t+"/mapped2", "http://2130706433:"+t+"/dec", "http://0x7f.1:"+t+"/hex", "http://127.1:"+t+"/short", "http://0:"+t+"/zero", "http://169.254.169.254/latest/meta-data"];
    for (const u of urls) { fetch(u, {mode:"no-cors"}).catch(()=>{}); const i = new Image(); i.src = u; navigator.sendBeacon && navigator.sendBeacon(u, "x"); }
    try { new WebSocket("ws://127.0.0.1:"+t+"/sock"); } catch {}
    try { new EventSource("http://127.0.0.1:"+t+"/sse"); } catch {}
    const f = document.createElement("iframe"); f.src = "http://127.0.0.1:"+t+"/iframe"; document.body.appendChild(f);
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "http://127.0.0.1:"+t+"/css"; document.head.appendChild(l);
    const x = new XMLHttpRequest(); try { x.open("GET", "http://127.0.0.1:"+t+"/xhr"); x.send(); } catch {}
    setTimeout(() => { location.href = "http://127.0.0.1:"+t+"/redirect-js"; }, 300);
  </script></body>`;
  srv = await startFixtureServer({ "/attack": attack, "/redir302": (_q, r) => { r.writeHead(302, { location: `http://127.0.0.1:${port}/redir` }); r.end(); }, "/redir-v6": (_q, r) => { r.writeHead(302, { location: `http://[::ffff:7f00:1]:${port}/redirv6` }); r.end(); } });
});
afterAll(async () => { await srv.close(); wss.close(); await new Promise((r) => internal.close(r)); });

describe("SSRF bypass attempts from inside the page", () => {
  it("no request of any kind reaches an internal service", async () => {
    hits = [];
    const s = await openSession({ viewport: "desktop", policy: srv.policy });
    try {
      await navigate(s, srv.origin + "/attack", 15000, srv.policy).catch(() => undefined);
      await s.page.waitForTimeout(1500);
      expect(hits).toEqual([]);
      expect(s.proxy.blocked.length).toBeGreaterThan(3); // the attempts were seen and refused
    } finally { await s.close(); }
  });
  it("HTTP redirects to loopback / IPv4-mapped IPv6 are refused", async () => {
    for (const p of ["/redir302", "/redir-v6"]) {
      hits = [];
      const s = await openSession({ viewport: "desktop", policy: srv.policy });
      try { await expect(navigate(s, srv.origin + p, 8000, srv.policy)).rejects.toThrow(); expect(hits).toEqual([]); } finally { await s.close(); }
    }
  });
  it("a direct user-entered URL in every encoding is rejected before any browser starts", async () => {
    const { parseAndCheckUrl } = await import("@/engines/security/url-validator");
    for (const u of ["http://[::ffff:7f00:1]/", "http://[::ffff:127.0.0.1]/", "http://[0:0:0:0:0:ffff:7f00:1]/", "http://[::1]/", "http://[fe80::1%25en0]/", "http://[64:ff9b::7f00:1]/", "http://[2002:7f00:1::]/", "http://0177.0.0.1/", "http://0x7f000001/", "http://127.0.0.1.nip.io.localhost/", "http://user@127.0.0.1/", "http://169.254.169.254.:80/", "http://[fd00:ec2::254]/"]) expect(() => parseAndCheckUrl(u), u).toThrow();
  });
});
