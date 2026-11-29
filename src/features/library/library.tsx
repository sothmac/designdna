"use client";
import { Download, FlaskConical, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Empty } from "@/components/ui";
import { api } from "@/lib/client";
import type { AnalysisRow } from "@/database/analyses";

const STATUS: Record<string, string> = { completed: "text-ok", failed: "text-danger", cancelled: "text-faint", running: "text-accent", queued: "text-warn" };

export function Library() {
  const router = useRouter();
  const [rows, setRows] = useState<AnalysisRow[] | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const load = () => api<{ analyses: AnalysisRow[] }>("/api/analyses").then((d) => setRows(d.analyses)).catch(() => setRows([]));
  useEffect(() => { void load(); }, []);

  return (
    <main className="mx-auto max-w-6xl px-6 pb-24 pt-10">
      <h1 className="text-3xl font-medium tracking-tight">Library</h1>
      <p className="mt-1 text-sm text-dim">Every analysis is stored locally on this computer.</p>
      <div className="mt-8">
        {rows === null ? null : rows.length === 0 ? <Empty title="No analyses yet">Run your first analysis from the Extract page. Results, screenshots and exports will be saved here.</Empty> : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => (
              <li key={r.id} className="glass flex flex-col overflow-hidden rounded-2xl transition-transform hover:-translate-y-0.5">
                <Link href={`/analysis/${r.id}`} className="block h-40 overflow-hidden bg-raised">
                  {r.screenshot ? <img src={`/api/analyses/${r.id}/screenshots/${r.screenshot}`} alt={`Screenshot of ${r.finalUrl ?? r.url}`} className="w-full object-cover object-top" /> : <div className="flex h-full items-center justify-center text-xs text-faint">no screenshot</div>}
                </Link>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <div className="min-w-0"><p className="truncate font-medium">{r.title || (() => { try { return new URL(r.finalUrl ?? r.url).hostname; } catch { return r.url; } })()}</p><p className="truncate font-mono text-xs text-dim">{r.finalUrl ?? r.url}</p></div>
                  <div className="flex gap-0.5" aria-label="Palette preview">{r.palette.length ? r.palette.map((c) => <span key={c} title={c} className="h-4 flex-1 first:rounded-l last:rounded-r" style={{ background: c }} />) : <span className="h-4 flex-1 rounded border border-dashed border-line-strong" />}</div>
                  <div className="flex items-center justify-between text-xs text-dim"><span>{new Date(r.createdAt).toLocaleString()} · {r.mode}</span><span className={STATUS[r.status]}>{r.status}</span></div>
                  {r.error ? <p className="line-clamp-2 text-xs text-danger" title={r.error}>{r.error}</p> : null}
                  <div className="mt-auto flex flex-wrap gap-1 pt-2">
                    <Link href={`/analysis/${r.id}`}><Button variant="outline" className="h-8 px-3">Open</Button></Link>
                    {r.status === "completed" ? <Link href={`/analysis/${r.id}/playground`} aria-label="Playground"><Button variant="ghost" className="h-8 px-2"><FlaskConical size={14} /></Button></Link> : null}
                    {r.status === "completed" ? <a href={`/api/analyses/${r.id}/zip`} aria-label="Export ZIP"><Button variant="ghost" className="h-8 px-2"><Download size={14} /></Button></a> : null}
                    <Button variant="ghost" className="h-8 px-2" aria-label="Re-analyze" onClick={async () => { const { id } = await api<{ id: string }>(`/api/analyses/${r.id}/reanalyze`, { method: "POST" }); router.push(`/analysis/${id}`); }}><RefreshCw size={14} /></Button>
                    {confirm === r.id ? (
                      <><Button variant="danger" className="h-8 px-3" onClick={async () => { await api(`/api/analyses/${r.id}`, { method: "DELETE" }); setConfirm(null); await load(); }}>Delete forever</Button><Button variant="ghost" className="h-8 px-2" onClick={() => setConfirm(null)}>Cancel</Button></>
                    ) : <Button variant="ghost" className="ml-auto h-8 px-2" aria-label="Delete" onClick={() => setConfirm(r.id)}><Trash2 size={14} /></Button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
