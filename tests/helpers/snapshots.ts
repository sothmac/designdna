import { navigate, openSession } from "@/engines/browser/browser-engine";
import { extractSnapshot } from "@/engines/dom/extract";
import type { RawSnapshot } from "@/engines/dom/types";
import type { ViewportName } from "@/schemas/common";
import { startFixtureServer, type FixtureServer } from "./server";

export async function withFixtures<T>(routes: Record<string, string>, fn: (take: (path: string, vp?: ViewportName) => Promise<RawSnapshot>, srv: FixtureServer) => Promise<T>): Promise<T> {
  const srv = await startFixtureServer(routes);
  try {
    const take = async (path: string, vp: ViewportName = "desktop") => {
      const s = await openSession({ viewport: vp, policy: srv.policy });
      try {
        const nav = await navigate(s, srv.origin + path, 20000, srv.policy);
        return await extractSnapshot(s.page, { viewport: vp, maxElements: 4000, originalUrl: srv.origin + path, finalUrl: nav.finalUrl });
      } finally { await s.close(); }
    };
    return await fn(take, srv);
  } finally { await srv.close(); }
}
