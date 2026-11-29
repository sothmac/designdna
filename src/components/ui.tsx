"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function cx(...a: (string | false | null | undefined)[]) { return a.filter(Boolean).join(" "); }

export function Button({ variant = "primary", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "outline" | "danger" }) {
  const base = "inline-flex items-center justify-center gap-2 rounded-xl px-4 h-9 text-sm font-medium transition-all disabled:opacity-50 disabled:pointer-events-none";
  const v = { primary: "bg-fg text-canvas shadow-lg shadow-black/20 hover:-translate-y-px hover:bg-white", ghost: "text-dim hover:bg-white/8 hover:text-fg", outline: "border border-line-strong bg-white/5 text-fg backdrop-blur hover:border-white/40 hover:bg-white/10", danger: "border border-danger/50 bg-danger/10 text-danger hover:bg-danger/20" }[variant];
  return <button {...p} className={cx(base, v, className)} />;
}

const PROV: Record<string, string> = { observed: "text-ok border-ok/40", derived: "text-accent border-accent/40", inferred: "text-warn border-warn/40", unknown: "text-faint border-line-strong" };
export function Prov({ value, confidence }: { value: string; confidence?: number }) {
  return (
    <span title={confidence !== undefined ? "Confidence is a heuristic score, not a calibrated probability." : undefined} className={cx("inline-flex items-center gap-1 rounded-full border px-2 py-px text-[11px] leading-5", PROV[value] ?? PROV.unknown)}>
      {value}{confidence !== undefined && value !== "unknown" ? <span className="tabular text-dim">{confidence.toFixed(2)}</span> : null}
    </span>
  );
}

export function Section({ title, hint, children, aside }: { title: string; hint?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="py-8 first:pt-2">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div><h2 className="text-lg font-medium tracking-tight">{title}</h2>{hint ? <p className="mt-1 max-w-2xl text-sm text-dim">{hint}</p> : null}</div>{aside}
      </div>
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="glass rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center"><p className="font-medium">{title}</p>{children ? <p className="mx-auto mt-1 max-w-md text-sm text-dim">{children}</p> : null}</div>;
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button variant="outline" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}>
      {done ? <Check size={14} /> : <Copy size={14} />}{done ? "Copied" : label}
    </Button>
  );
}

export function Table({ head, rows, className }: { head: string[]; rows: React.ReactNode[][]; className?: string }) {
  return (
    <div className={cx("glass overflow-x-auto rounded-2xl", className)}>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-panel text-xs text-dim"><tr>{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{r.map((c, j) => <td key={j} className="px-3 py-2 align-top">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return <div className="glass rounded-2xl p-4"><div className="text-xs text-dim">{label}</div><div className="mt-1 text-xl font-medium tabular tracking-tight">{value}</div>{sub ? <div className="mt-1 text-xs text-faint">{sub}</div> : null}</div>;
}

export const mono = "font-mono text-[12px]";
