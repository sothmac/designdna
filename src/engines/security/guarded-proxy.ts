import http from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import { parseAndCheckUrl, resolvePublicAddresses, UrlBlockedError, type SecurityPolicy } from "./url-validator";

export interface BlockedRequest {
  target: string;
  code: string;
  message: string;
}

/**
 * Local forward proxy that Chromium is forced through. Every request (document, redirects, sub-resources,
 * WebSocket upgrades via CONNECT) is DNS-resolved HERE, every address is checked, and the upstream socket is
 * opened to the already-validated IP. Chromium therefore never gets the chance to re-resolve the name to a
 * different (internal) address, which is what makes DNS rebinding ineffective at the network level.
 */
export class GuardedProxy {
  private server = http.createServer();
  private sockets = new Set<Duplex>();
  readonly blocked: BlockedRequest[] = [];
  port = 0;

  constructor(private readonly policy: SecurityPolicy = {}) {
    this.server.on("request", (req, res) => void this.handleHttp(req, res));
    this.server.on("connect", (req, clientSocket, head) => void this.handleConnect(req, clientSocket, head));
    this.server.on("connection", (s) => this.track(s));
    this.server.on("clientError", (_e, s) => s.destroy());
  }

  private track(s: Duplex) {
    this.sockets.add(s);
    s.once("close", () => this.sockets.delete(s));
  }

  async start(): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(0, "127.0.0.1", () => resolve());
    });
    this.port = (this.server.address() as net.AddressInfo).port;
    return this.port;
  }

  async stop(): Promise<void> {
    for (const s of this.sockets) s.destroy();
    this.sockets.clear();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private record(target: string, err: unknown) {
    const e = err instanceof UrlBlockedError ? err : null;
    if (this.blocked.length < 200) {
      this.blocked.push({ target, code: e?.code ?? "error", message: err instanceof Error ? err.message : String(err) });
    }
  }

  private async handleHttp(req: http.IncomingMessage, res: http.ServerResponse) {
    try {
      const url = parseAndCheckUrl(req.url ?? "", this.policy);
      if (url.protocol !== "http:") throw new UrlBlockedError("Only plain http is proxied here.", "protocol");
      const addrs = await resolvePublicAddresses(url.hostname, this.policy, url.port ? Number(url.port) : 80);
      const headers = { ...req.headers };
      delete headers["proxy-connection"];
      delete headers["proxy-authorization"];
      const upstream = http.request(
        {
          host: addrs[0],
          port: url.port ? Number(url.port) : 80,
          method: req.method,
          path: url.pathname + url.search,
          headers: { ...headers, host: url.host },
        },
        (up) => {
          res.writeHead(up.statusCode ?? 502, up.headers);
          up.pipe(res);
        },
      );
      this.track(upstream.socket ?? new net.Socket());
      upstream.on("socket", (s) => this.track(s));
      upstream.on("error", () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      req.pipe(upstream);
    } catch (err) {
      this.record(req.url ?? "", err);
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("Blocked by DesignDNA network policy");
    }
  }

  private async handleConnect(req: http.IncomingMessage, client: Duplex, head: Buffer) {
    this.track(client);
    const target = req.url ?? "";
    try {
      const idx = target.lastIndexOf(":");
      const host = target.slice(0, idx).replace(/^\[|\]$/g, "");
      const port = Number(target.slice(idx + 1));
      if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new UrlBlockedError("Bad port.", "port");
      // Reuse the URL checks (blocked hostnames, numeric tricks, ports).
      parseAndCheckUrl(`https://${host.includes(":") ? `[${host}]` : host}:${port}/`, this.policy);
      const addrs = await resolvePublicAddresses(host, this.policy, port);
      const upstream = net.connect({ host: addrs[0]!, port });
      this.track(upstream);
      upstream.once("connect", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.on("error", () => client.destroy());
      client.on("error", () => upstream.destroy());
      client.once("close", () => upstream.destroy());
    } catch (err) {
      this.record(target, err);
      client.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      client.destroy();
    }
  }
}
