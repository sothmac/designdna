"use client";
import { Download, FlaskConical, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, cx } from "@/components/ui";
import { api } from "@/lib/client";
import type { AnalysisRow } from "@/database/analyses";
import type { AnalysisResult } from "@/schemas/analysis";
import type { TokenSet } from "@/engines/tokens/types";
import { applyEdits } from "@/lib/apply-edits";
import { OverviewTab } from "./tab-overview";
import { ColorsTab } from "./tab-colors";
import { TypographyTab } from "./tab-typography";
import { SpacingTab } from "./tab-spacing";
import { LayoutTab, ComponentsTab, EffectsTab } from "./tab-structure";
import { MotionTab } from "./tab-motion";
import { ResponsiveTab } from "./tab-responsive";
import { TokensTab } from "./tab-tokens";
import { DesignMdTab, ExportTab } from "./tab-export";
import { CompositionTab } from "./tab-composition";
import { ReferenceTab } from "./tab-reference";

const TABS = ["Overview", "Colors", "Typography", "Spacing", "Layout", "Composition", "Components", "Effects", "Motion", "Responsive", "Reference", "Tokens", "DESIGN.md", "Export"] as const;
type Tab = (typeof TABS)[number];

export function Results({ id, row, result, savedEdits }: { id: string; row: AnalysisRow; result: AnalysisResult; savedEdits: TokenSet | null }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Overview");
  const [busy, setBusy] = useState(false);
  const effective = applyEdits(result, savedEdits);
  const host = (() => { try { return new URL(result.meta.finalUrl).hostname; } catch { return result.meta.finalUrl; } })();

  return (
    <main className="page-enter results-shell mx-auto max-w-6xl px-6 pb-24 pt-8">
      <div className="liquid-panel flex flex-wrap items-end justify-between gap-4 p-5 sm:p-7">
        <div className="min-w-0">
          <p className="tech-label text-dim">{result.meta.settings.mode === "deep" ? "Deep Scan" : "Quick Scan"} · {new Date(result.meta.analyzedAt).toLocaleString()} · {(result.meta.durationMs / 1000).toFixed(1)}s</p>
          <h1 className="chrome-text tech-heading mt-2 truncate text-3xl sm:text-4xl">{result.meta.title || host}</h1>
          <a href={result.meta.finalUrl} target="_blank" rel="noreferrer noopener" className="font-mono text-sm text-dim hover:text-fg">{result.meta.finalUrl}</a>
        </div>
        <div className="flex gap-2">
          <Link href={`/analysis/${id}/playground`}><Button variant="outline"><FlaskConical size={14} />Playground</Button></Link>
          <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { const r = await api<{ id: string }>(`/api/analyses/${id}/reanalyze`, { method: "POST" }); router.push(`/analysis/${r.id}`); } catch { setBusy(false); } }}><RefreshCw size={14} />Re-analyze</Button>
          <a href={`/api/analyses/${id}/zip`}><Button><Download size={14} />ZIP</Button></a>
        </div>
      </div>
      {savedEdits ? <p className="mt-3 rounded-ui border border-warn/40 px-3 py-2 text-sm text-warn">You have saved Playground edits. Tabs show the original analysis; exports can include either version.</p> : null}

      <div role="tablist" aria-label="Analysis results" className="glass mt-6 flex gap-1 overflow-x-auto rounded-2xl p-2">
        {TABS.map((t) => (
          <button key={t} role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls="panel" onClick={() => setTab(t)}
            className={cx("result-tab whitespace-nowrap px-3 py-2 text-sm", tab === t ? "" : "text-dim hover:bg-white/8 hover:text-fg")}>{t}</button>
        ))}
      </div>
      <div key={tab} id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="results-panel pt-6">
        {tab === "Overview" && <OverviewTab id={id} r={result} onJump={(t) => setTab(t as Tab)} />}
        {tab === "Colors" && <ColorsTab r={result} />}
        {tab === "Typography" && <TypographyTab r={result} />}
        {tab === "Spacing" && <SpacingTab r={result} />}
        {tab === "Layout" && <LayoutTab r={result} />}
        {tab === "Composition" && <CompositionTab id={id} r={result} />}
        {tab === "Reference" && <ReferenceTab id={id} r={result} hasEdits={!!savedEdits} />}
        {tab === "Components" && <ComponentsTab id={id} r={result} />}
        {tab === "Effects" && <EffectsTab r={result} />}
        {tab === "Motion" && <MotionTab r={result} />}
        {tab === "Responsive" && <ResponsiveTab id={id} r={result} />}
        {tab === "Tokens" && <TokensTab r={result} />}
        {tab === "DESIGN.md" && <DesignMdTab id={id} r={effective} hasEdits={!!savedEdits} />}
        {tab === "Export" && <ExportTab id={id} r={effective} hasEdits={!!savedEdits} />}
      </div>
    </main>
  );
}
