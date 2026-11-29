"use client";
import { Check, Circle, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, cx } from "@/components/ui";
import { api, usePoll } from "@/lib/client";
import { STAGE_LABELS } from "@/schemas/common";
import type { AnalysisRow } from "@/database/analyses";
import type { JobProgress } from "@/lib/job-queue";
import type { AnalysisResult } from "@/schemas/analysis";
import type { TokenSet } from "@/engines/tokens/types";
import { Results } from "@/features/results/results";

interface Status { analysis: AnalysisRow; progress: JobProgress | null }
const terminal = (s: Status) => ["completed", "failed", "cancelled"].includes(s.analysis.status);

export function AnalysisView({ id }: { id: string }) {
  const { data, error } = usePoll<Status>(`/api/analyses/${id}`, terminal);
  const [payload, setPayload] = useState<{ result: AnalysisResult; edits: TokenSet | null } | null>(null);
  const status = data?.analysis.status;
  useEffect(() => { if (status === "completed") api<{ result: AnalysisResult; edits: TokenSet | null }>(`/api/analyses/${id}/result`).then(setPayload).catch(() => undefined); }, [status, id]);

  if (error && !data) return <Centered><p className="text-danger" role="alert">{error}</p><Link className="mt-3 inline-block text-sm text-dim underline" href="/library">Back to library</Link></Centered>;
  if (!data) return <Centered><Loader2 className="animate-spin text-dim" /></Centered>;
  if (data.analysis.status === "completed") return payload ? <Results id={id} row={data.analysis} result={payload.result} savedEdits={payload.edits} /> : <Centered><Loader2 className="animate-spin text-dim" /></Centered>;
  if (data.analysis.status === "failed" || data.analysis.status === "cancelled") return <Failed row={data.analysis} />;
  return <Progress id={id} row={data.analysis} progress={data.progress} />;
}

function Centered({ children }: { children: React.ReactNode }) { return <main className="mx-auto flex max-w-xl flex-col items-center px-6 py-32 text-center">{children}</main>; }

function Progress({ id, row, progress }: { id: string; row: AnalysisRow; progress: JobProgress | null }) {
  const [cancelling, setCancelling] = useState(false);
  const stages = progress?.stages ?? [];
  const pct = Math.round((progress?.fraction ?? 0) * 100);
  return (
    <main className="analysis-progress page-enter mx-auto max-w-2xl px-6 py-20" aria-live="polite">
      <div className="liquid-panel p-7 sm:p-10">
      <div className="relative z-10 flex items-center gap-5"><div className="scan-orbit"><Loader2 className="relative z-10 text-canvas" size={18} /></div><div><p className="tech-label text-dim">Live scan · {row.url}</p><h1 className="chrome-text tech-heading mt-1 text-3xl sm:text-4xl">{row.status === "queued" ? "Waiting for the analysis worker…" : progress?.label ?? "Starting…"}</h1></div></div>
      <div className="progress-track relative z-10 mt-8 h-2 rounded-full" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Analysis progress">
        <div className="progress-fill h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs text-faint tabular">{progress?.completed.length ?? 0} of {stages.length} stages complete</p>
      <ol className="relative z-10 mt-8 space-y-2">
        {stages.map((s) => {
          const done = progress?.completed.includes(s), cur = progress?.current === s;
          return <li key={s} className={cx("flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-all", done ? "bg-white/8 text-fg" : cur ? "border border-white/15 bg-white/10 text-fg" : "text-faint")}>
            {done ? <Check size={16} className="text-ok" /> : cur ? <Loader2 size={16} className="animate-spin text-accent" /> : <Circle size={16} />}{STAGE_LABELS[s]}
          </li>;
        })}
      </ol>
      {progress?.notes.length ? <ul className="mt-6 space-y-1 text-xs text-warn">{progress.notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : null}
      <div className="relative z-10 mt-10"><Button variant="outline" disabled={cancelling} onClick={async () => { setCancelling(true); await api(`/api/analyses/${id}/cancel`, { method: "POST" }).catch(() => undefined); }}><X size={14} />{cancelling ? "Cancelling…" : "Cancel analysis"}</Button></div>
      </div>
    </main>
  );
}

function Failed({ row }: { row: AnalysisRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Centered>
      <h1 className="text-2xl font-medium">{row.status === "cancelled" ? "Analysis cancelled" : "Analysis failed"}</h1>
      <p className="mt-1 font-mono text-sm text-dim">{row.url}</p>
      {row.error ? <p role="alert" className="mt-4 rounded-ui border border-danger/40 px-3 py-2 text-sm text-danger">{row.error}</p> : null}
      <div className="mt-6 flex gap-2">
        <Button disabled={busy} onClick={async () => { setBusy(true); try { const { id } = await api<{ id: string }>(`/api/analyses/${row.id}/reanalyze`, { method: "POST" }); router.push(`/analysis/${id}`); } catch { setBusy(false); } }}>Try again</Button>
        <Link href="/"><Button variant="outline">New analysis</Button></Link>
      </div>
    </Centered>
  );
}
