import { describe, expect, it } from "vitest";
import { classifyIp } from "@/engines/security/ip";
import { normalizeNumericHost, parseAndCheckUrl, resolvePublicAddresses, validateTargetUrl, UrlBlockedError } from "@/engines/security/url-validator";

describe("URL validation", () => {
  it("accepts http/https public URLs", () => {
    expect(parseAndCheckUrl("https://example.com/path?q=1").hostname).toBe("example.com");
    expect(parseAndCheckUrl("http://example.com").protocol).toBe("http:");
  });
  it.each(["ftp://example.com", "file:///etc/passwd", "javascript:alert(1)", "data:text/html,hi", "gopher://x"])("rejects protocol %s", (u) => {
    expect(() => parseAndCheckUrl(u)).toThrow(UrlBlockedError);
  });
  it("rejects garbage and embedded credentials", () => {
    expect(() => parseAndCheckUrl("not a url")).toThrow(/valid URL/);
    expect(() => parseAndCheckUrl("https://user:pw@example.com")).toThrow(/credentials/);
  });
  it.each([
    "http://localhost", "http://app.localhost", "http://127.0.0.1", "http://127.1", "http://2130706433", "http://0x7f000001",
    "http://017700000001", "http://10.0.0.1", "http://172.16.5.4", "http://192.168.1.1", "http://169.254.169.254/latest/meta-data",
    "http://[::1]", "http://[::ffff:127.0.0.1]", "http://[fe80::1]", "http://[fd00:ec2::254]", "http://metadata.google.internal",
    "http://printer.local", "http://0.0.0.0", "http://100.64.0.1", "https://example.com:6379",
  ])("blocks %s", (u) => {
    expect(() => parseAndCheckUrl(u)).toThrow(UrlBlockedError);
  });
  it("normalises numeric host forms", () => {
    expect(normalizeNumericHost("2130706433")).toBe("127.0.0.1");
    expect(normalizeNumericHost("0x7f.1")).toBe("127.0.0.1");
    expect(normalizeNumericHost("example.com")).toBe("example.com");
  });
});

describe("IP classification", () => {
  it("flags non-public ranges and passes public ones", () => {
    expect(classifyIp("8.8.8.8")).toBeNull();
    expect(classifyIp("93.184.216.34")).toBeNull();
    expect(classifyIp("2606:4700:4700::1111")).toBeNull();
    expect(classifyIp("127.0.0.1")).toBe("loopback");
    expect(classifyIp("169.254.169.254")).toBe("cloud-metadata");
    expect(classifyIp("::ffff:10.1.2.3")).toBe("private");
    expect(classifyIp("2002:7f00:1::")).toBe("loopback");
    expect(classifyIp("224.0.0.1")).toBe("multicast");
  });
});

describe("SSRF / DNS protection", () => {
  it("blocks a public-looking name that resolves to a private address", async () => {
    const policy = { resolver: async () => ["10.0.0.5"] };
    await expect(validateTargetUrl("https://evil.example.com", policy)).rejects.toMatchObject({ code: "blocked-ip" });
  });
  it("blocks when ANY resolved address is private (multi-record rebinding)", async () => {
    const policy = { resolver: async () => ["93.184.216.34", "127.0.0.1"] };
    await expect(resolvePublicAddresses("rebind.example.com", policy)).rejects.toBeInstanceOf(UrlBlockedError);
  });
  it("returns validated addresses for public hosts", async () => {
    const policy = { resolver: async () => ["93.184.216.34"] };
    const r = await validateTargetUrl("https://example.com", policy);
    expect(r.addresses).toEqual(["93.184.216.34"]);
  });
  it("reports DNS failure", async () => {
    await expect(validateTargetUrl("https://nonexistent-host-designdna.invalid")).rejects.toMatchObject({ code: "dns-failed" });
  });
});
