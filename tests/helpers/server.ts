import http from "node:http";
import type { AddressInfo } from "node:net";
import type { SecurityPolicy } from "@/engines/security/url-validator";

export interface FixtureServer {
  port: number;
  origin: string; // http://fixture.test:PORT
  policy: SecurityPolicy;
  close(): Promise<void>;
}

/** Local HTTP server. Pages are reached via the fake host fixture.test which the injected resolver maps to 127.0.0.1. */
export async function startFixtureServer(routes: Record<string, string | ((req: http.IncomingMessage, res: http.ServerResponse) => void)>): Promise<FixtureServer> {
  const server = http.createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0]!;
    const r = routes[path];
    if (typeof r === "function") return r(req, res);
    if (r === undefined) {
      res.writeHead(404);
      return void res.end("not found");
    }
    res.writeHead(200, { "content-type": path.endsWith(".css") ? "text/css" : "text/html; charset=utf-8" });
    res.end(r);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    origin: `http://fixture.test:${port}`,
    policy: { allowedHosts: ["fixture.test"], resolver: async (h) => (h === "fixture.test" ? ["127.0.0.1"] : ["93.184.216.34"]) },
    close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}
