import net from "node:net";

/** Parse dotted IPv4 into 4 bytes, or null. */
function v4Bytes(ip: string): number[] | null {
  if (net.isIPv4(ip) === false) return null;
  return ip.split(".").map(Number);
}

/** Expand an IPv6 address into 8 16-bit groups, or null. Handles embedded IPv4 tails. */
export function v6Groups(ip: string): number[] | null {
  const bare = ip.replace(/^\[|\]$/g, "").split("%")[0]!;
  if (!net.isIPv6(bare)) return null;
  let s = bare;
  const tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) {
    const b = v4Bytes(tail[1]!);
    if (!b) return null;
    s = s.slice(0, -tail[1]!.length) + ((b[0]! << 8) | b[1]!).toString(16) + ":" + ((b[2]! << 8) | b[3]!).toString(16);
  }
  const [head, rest] = s.split("::");
  const h = head ? head.split(":") : [];
  const r = rest !== undefined && rest !== "" ? rest.split(":") : [];
  const fill = s.includes("::") ? 8 - h.length - r.length : 0;
  const all = [...h, ...Array(Math.max(fill, 0)).fill("0"), ...r].map((x) => parseInt(x || "0", 16));
  return all.length === 8 ? all : null;
}

export type BlockReason =
  | "loopback"
  | "private"
  | "link-local"
  | "cloud-metadata"
  | "unspecified"
  | "multicast"
  | "reserved"
  | "carrier-grade-nat"
  | "invalid";

/** Returns why an IP is not publicly routable, or null if it is a normal public unicast address. */
export function classifyIp(ip: string): BlockReason | null {
  const b = v4Bytes(ip);
  if (b) {
    const [a, c] = [b[0]!, b[1]!];
    if (a === 169 && c === 254) return b[2] === 169 && b[3] === 254 ? "cloud-metadata" : "link-local";
    if (a === 0) return "unspecified";
    if (a === 127) return "loopback";
    if (a === 10) return "private";
    if (a === 172 && c >= 16 && c <= 31) return "private";
    if (a === 192 && c === 168) return "private";
    if (a === 100 && c >= 64 && c <= 127) return "carrier-grade-nat";
    if (a === 192 && c === 0 && b[2] === 0) return "reserved";
    if (a === 192 && c === 0 && b[2] === 2) return "reserved";
    if (a === 198 && (c === 18 || c === 19)) return "reserved";
    if (a === 198 && c === 51 && b[2] === 100) return "reserved";
    if (a === 203 && c === 0 && b[2] === 113) return "reserved";
    if (a >= 224 && a <= 239) return "multicast";
    if (a >= 240) return "reserved";
    return null;
  }
  const g = v6Groups(ip);
  if (!g) return "invalid";
  if (g.every((x) => x === 0)) return "unspecified";
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return "loopback";
  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible: judge by the embedded IPv4.
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) {
    return classifyIp(`${g[6]! >> 8}.${g[6]! & 255}.${g[7]! >> 8}.${g[7]! & 255}`);
  }
  // NAT64 well-known prefix 64:ff9b::/96 embeds IPv4.
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) {
    return classifyIp(`${g[6]! >> 8}.${g[6]! & 255}.${g[7]! >> 8}.${g[7]! & 255}`);
  }
  // 6to4 2002::/16 embeds IPv4 in groups 1-2.
  if (g[0] === 0x2002) return classifyIp(`${g[1]! >> 8}.${g[1]! & 255}.${g[2]! >> 8}.${g[2]! & 255}`);
  if ((g[0]! & 0xfe00) === 0xfc00) return g[0] === 0xfd00 && g[1] === 0x0ec2 ? "cloud-metadata" : "private";
  if ((g[0]! & 0xffc0) === 0xfe80) return "link-local";
  if ((g[0]! & 0xffc0) === 0xfec0) return "private";
  if ((g[0]! & 0xff00) === 0xff00) return "multicast";
  if (g[0] === 0x2001 && g[1] === 0x0db8) return "reserved";
  return null;
}

export function isPublicIp(ip: string): boolean {
  return classifyIp(ip) === null;
}
