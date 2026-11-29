import dns from "node:dns/promises";
import net from "node:net";
import { classifyIp, type BlockReason } from "./ip";

export class UrlBlockedError extends Error {
  constructor(
    message: string,
    public readonly code: "invalid-url" | "protocol" | "credentials" | "blocked-host" | "blocked-ip" | "dns-failed" | "port",
    public readonly reason?: BlockReason | string,
  ) {
    super(message);
    this.name = "UrlBlockedError";
  }
}

export interface SecurityPolicy {
  /**
   * Test-only: exact hostnames exempt from blocked-host/blocked-IP checks (e.g. a local fixture server).
   * Never populated from user input or environment variables.
   */
  allowedHosts?: string[];
  /** Injectable resolver for deterministic tests. Must return every address for the host. */
  resolver?: (host: string) => Promise<string[]>;
  blockedPorts?: number[];
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata",
  "instance-data",
  "kubernetes.default",
]);
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".localdomain", ".home.arpa", ".lan", ".intranet"];
const DEFAULT_BLOCKED_PORTS = [22, 23, 25, 110, 135, 139, 445, 2375, 2376, 3306, 5432, 6379, 11211, 27017];

/** Normalise numeric host tricks like http://2130706433/ or http://0x7f.1/ to dotted IPv4. */
export function normalizeNumericHost(host: string): string {
  const h = host.replace(/^\[|\]$/g, "");
  if (net.isIP(h)) return h;
  const parts = h.split(".");
  if (parts.length > 0 && parts.length <= 4 && parts.every((p) => /^(0x[0-9a-f]+|0[0-7]*|[1-9]\d*|0)$/i.test(p))) {
    const nums = parts.map((p) => (/^0x/i.test(p) ? parseInt(p, 16) : /^0[0-7]+$/.test(p) ? parseInt(p, 8) : parseInt(p, 10)));
    if (nums.some((n) => Number.isNaN(n))) return h;
    const last = nums[nums.length - 1]!;
    const lead = nums.slice(0, -1);
    if (lead.some((n) => n > 255) || last >= 256 ** (5 - parts.length)) return h;
    let value = last;
    lead.forEach((n, i) => (value += n * 256 ** (3 - i)));
    return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
  }
  return h;
}

/** allowedHosts entries are `host` or `host:port`. Test-only. */
export function isExempt(policy: SecurityPolicy, host: string, port?: number): boolean {
  const list = policy.allowedHosts;
  if (!list?.length) return false;
  return list.includes(host) || (port !== undefined && list.includes(`${host}:${port}`));
}

export function parseAndCheckUrl(input: string, policy: SecurityPolicy = {}): URL {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new UrlBlockedError("Not a valid URL.", "invalid-url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UrlBlockedError(`Protocol "${url.protocol}" is not allowed. Only http and https are supported.`, "protocol");
  }
  if (url.username || url.password) {
    throw new UrlBlockedError("URLs with embedded credentials are not allowed.", "credentials");
  }
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  const host0 = normalizeNumericHost(url.hostname.toLowerCase().replace(/\.$/, ""));
  const exempt = isExempt(policy, host0, port);
  if (!exempt && (policy.blockedPorts ?? DEFAULT_BLOCKED_PORTS).includes(port)) {
    throw new UrlBlockedError(`Port ${port} is not allowed.`, "port");
  }
  const host = host0;
  if (!exempt) {
    if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
      throw new UrlBlockedError(`Host "${host}" is not allowed.`, "blocked-host");
    }
    if (net.isIP(host)) {
      const reason = classifyIp(host);
      if (reason) throw new UrlBlockedError(`Address ${host} is blocked (${reason}).`, "blocked-ip", reason);
    }
  }
  return url;
}

export async function resolveHost(host: string, policy: SecurityPolicy = {}): Promise<string[]> {
  const bare = normalizeNumericHost(host.toLowerCase().replace(/\.$/, ""));
  if (net.isIP(bare)) return [bare];
  if (policy.resolver) return policy.resolver(bare);
  try {
    const res = await dns.lookup(bare, { all: true, verbatim: true });
    return res.map((r) => r.address);
  } catch {
    throw new UrlBlockedError(`Could not resolve host "${bare}".`, "dns-failed");
  }
}

/**
 * Resolve a host and ensure EVERY returned address is public. Returns the validated addresses so callers can pin
 * the connection to one of them (this is what defeats DNS rebinding: we connect to the IP we checked).
 */
export async function resolvePublicAddresses(host: string, policy: SecurityPolicy = {}, port?: number): Promise<string[]> {
  const addrs = await resolveHost(host, policy);
  if (addrs.length === 0) throw new UrlBlockedError(`Host "${host}" has no addresses.`, "dns-failed");
  if (!isExempt(policy, host.toLowerCase().replace(/\.$/, ""), port)) {
    for (const a of addrs) {
      const reason = classifyIp(a);
      if (reason) throw new UrlBlockedError(`Host "${host}" resolves to a blocked address (${a}, ${reason}).`, "blocked-ip", reason);
    }
  }
  return addrs;
}

/** Full validation of a user-entered URL, including DNS. */
export async function validateTargetUrl(input: string, policy: SecurityPolicy = {}): Promise<{ url: URL; addresses: string[] }> {
  const url = parseAndCheckUrl(input, policy);
  const addresses = await resolvePublicAddresses(url.hostname, policy, url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80);
  return { url, addresses };
}
