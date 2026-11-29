import { chromium, devices, type Browser, type BrowserContext, type Page } from "playwright";
import { GuardedProxy } from "../security/guarded-proxy";
import { validateTargetUrl, type SecurityPolicy } from "../security/url-validator";
import { VIEWPORTS, type ViewportName } from "@/schemas/common";

export interface BrowserSession {
  context: BrowserContext;
  page: Page;
  proxy: GuardedProxy;
  /** A second, sequential context in the same Chromium using a real mobile device profile (touch, mobile viewport handling). Caller must close it. */
  openDeviceContext(profile?: string): Promise<{ page: Page; close(): Promise<void>; profile: string }>;
  close(): Promise<void>;
}

/** Registry used by tests (and diagnostics) to prove no browser/proxy outlives its analysis. */
const live = new Set<BrowserSession>();
export function liveSessionCount(): number {
  return live.size;
}

export interface OpenOptions {
  viewport: ViewportName;
  policy?: SecurityPolicy;
  signal?: AbortSignal;
}

/**
 * One Chromium process + one isolated incognito context per analysis. No user profile is touched,
 * the Chromium sandbox stays enabled, and all traffic is forced through the SSRF-guarding proxy.
 */
export async function openSession(opts: OpenOptions): Promise<BrowserSession> {
  const proxy = new GuardedProxy(opts.policy);
  const port = await proxy.start();
  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({
      headless: true,
      proxy: { server: `http://127.0.0.1:${port}`, bypass: "<-loopback>" },
      args: [
        "--proxy-bypass-list=<-loopback>",
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--disable-background-networking",
        "--disable-extensions",
        "--disable-sync",
        "--mute-audio",
        "--no-first-run",
      ],
    });
    const vp = VIEWPORTS[opts.viewport];
    const context = await browser.newContext({
      viewport: vp,
      deviceScaleFactor: 1,
      acceptDownloads: false,
      serviceWorkers: "block",
      permissions: [],
      javaScriptEnabled: true,
      ignoreHTTPSErrors: false,
      // isMobile is deliberately false: with it, pages lacking <meta viewport> would be laid out at 980px and the
      // 390px viewport the user asked for would never be evaluated by media queries.
      isMobile: false,
      hasTouch: opts.viewport === "mobile",
    } as Parameters<Browser["newContext"]>[0]);
    // Never submit forms, never leave via downloads or popups.
    await context.route("**/*", (route) => {
      const type = route.request().resourceType();
      if (type === "websocket" || type === "eventsource") return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    page.on("popup", (p) => void p.close().catch(() => undefined));
    page.on("dialog", (d) => void d.dismiss().catch(() => undefined));

    const b = browser;
    let closed = false;
    const session: BrowserSession = {
      context,
      page,
      proxy,
      async openDeviceContext(profile = "iPhone 13") {
        const d = devices[profile] ?? devices["iPhone 13"]!;
        // deviceScaleFactor 1 keeps memory low; everything else (mobile viewport rules, touch, UA) is the real device profile.
        const ctx = await b.newContext({ ...d, deviceScaleFactor: 1, acceptDownloads: false, serviceWorkers: "block", permissions: [] });
        await ctx.route("**/*", (route) => { const t = route.request().resourceType(); return t === "websocket" || t === "eventsource" ? route.abort() : route.continue(); });
        const pg = await ctx.newPage();
        pg.on("popup", (p) => void p.close().catch(() => undefined)); pg.on("dialog", (dl) => void dl.dismiss().catch(() => undefined));
        return { page: pg, profile, close: async () => { await ctx.close().catch(() => undefined); } };
      },
      async close() {
        if (closed) return;
        closed = true;
        live.delete(session);
        await context.close().catch(() => undefined);
        await b.close().catch(() => undefined);
        await proxy.stop().catch(() => undefined);
      },
    };
    live.add(session);
    opts.signal?.addEventListener("abort", () => void session.close(), { once: true });
    return session;
  } catch (err) {
    await browser?.close().catch(() => undefined);
    await proxy.stop().catch(() => undefined);
    throw err;
  }
}

export interface NavigationResult {
  finalUrl: string;
  title: string;
  status: number | null;
}

/** Validate (incl. DNS), navigate, then wait for network quiet / fonts within the timeout. */
export async function navigate(session: BrowserSession, url: string, timeoutMs: number, policy?: SecurityPolicy): Promise<NavigationResult> {
  const { url: checked } = await validateTargetUrl(url, policy);
  const response = await session.page.goto(checked.href, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  const settle = Math.min(8000, Math.floor(timeoutMs / 3));
  await session.page.waitForLoadState("load", { timeout: settle }).catch(() => undefined);
  await session.page.waitForLoadState("networkidle", { timeout: Math.min(4000, settle) }).catch(() => undefined);
  await session.page.evaluate(() => document.fonts?.ready).catch(() => undefined);
  const finalUrl = session.page.url();
  // Redirect targets were already forced through the proxy; re-check the literal final URL as defence in depth.
  await validateTargetUrl(finalUrl, policy);
  return { finalUrl, title: await session.page.title().catch(() => ""), status: response?.status() ?? null };
}
