"use client";
import { motion } from "motion/react";
import type { AnalysisResult } from "@/schemas/analysis";
import { Empty, Prov, Section, Table, mono } from "@/components/ui";
import { safeCss } from "@/lib/safe-css";
import { NotRun } from "./tab-overview";

const EASE: Record<string, [number, number, number, number]> = { linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1] };
function bezier(v: string): [number, number, number, number] {
  if (EASE[v]) return EASE[v]!;
  const m = v.match(/cubic-bezier\(([^)]+)\)/)?.[1]?.split(",").map(Number);
  return m && m.length === 4 && m.every(Number.isFinite) ? (m as [number, number, number, number]) : [0.25, 0.1, 0.25, 1];
}
const SAFE_PROP = /^(opacity|transform|translate|scale|rotate|background-color|color|width|height|left|top|right|bottom|filter|box-shadow|border-radius|border-color|margin-[a-z]+|padding-[a-z]+|clip-path)$/;

/** Keyframes come from the target site; only whitelisted properties and sanitised values are re-emitted. */
function KeyframeDemo({ a, index }: { a: NonNullable<AnalysisResult["motion"]>["animations"][number]; index: number }) {
  if (!a.keyframes) return null;
  const name = `dd-kf-${index}`;
  const css = `@keyframes ${name}{${a.keyframes.map((f) => `${/^(from|to|\d+(\.\d+)?%)$/.test(f.offset) ? f.offset : "0%"}{${f.props.map((p) => { const i = p.indexOf(":"); const k = p.slice(0, i).trim(), v = safeCss(p.slice(i + 1).trim()); return SAFE_PROP.test(k) && v ? `${k}:${v}` : ""; }).filter(Boolean).join(";")}}`).join("")}}`;
  return (
    <div className="flex h-16 items-center justify-center rounded-md bg-raised">
      <style>{css}</style>
      <div className="size-8 rounded-md bg-accent" style={{ animation: `${name} ${a.durationMs}ms ${safeCss(a.easing, "ease")} ${a.delayMs}ms ${/^(infinite|\d+(\.\d+)?)$/.test(a.iterations) ? a.iterations : "1"} ${/^(normal|reverse|alternate|alternate-reverse)$/.test(a.direction) ? "" : ""}` }} />
    </div>
  );
}

export function MotionTab({ r }: { r: AnalysisResult }) {
  const m = r.motion;
  if (!m) return <NotRun what="Motion analysis" />;
  const ease = m.tokens.easings[0]?.value ?? "ease";
  return (
    <div>
      <Section title="Duration tokens" hint="Each bar travels back and forth using the measured duration and the site's most common easing.">
        {m.tokens.durationsMs.length === 0 ? <Empty title="No CSS transitions or animations observed" /> : (
          <div className="space-y-3">
            {m.tokens.durationsMs.map((d) => (
              <div key={d.ms} className="flex items-center gap-4">
                <span className={`${mono} w-28 text-dim`}>{d.name} · {d.ms}ms</span>
                <div className="relative h-6 flex-1 rounded-full bg-raised"><motion.div className="absolute top-1 size-4 rounded-full bg-accent" animate={{ left: ["2%", "94%", "2%"] }} transition={{ duration: Math.max(0.1, (d.ms / 1000) * 2), ease: bezier(ease), repeat: Infinity, repeatDelay: 0.6 }} /></div>
                <span className="w-10 text-xs text-faint tabular">{d.count}×</span>
              </div>
            ))}
          </div>
        )}
        {m.tokens.easings.length ? <p className="mt-3 text-sm text-dim">Easings: {m.tokens.easings.map((e) => <code key={e.value} className="mr-2 text-fg">{e.value} ×{e.count}</code>)}</p> : null}
      </Section>
      <Section title="Transitions">
        {m.transitions.length === 0 ? <Empty title="No CSS transitions observed" /> : (
          <Table head={["Properties", "Duration", "Easing", "Category", "Uses", "Elements", "Try"]} rows={m.transitions.map((t, i) => [
            <span key="p" className={mono}>{t.properties.join(", ")}</span>, `${t.durationMs}ms${t.delayMs ? ` +${t.delayMs}ms` : ""}`, <span key="e" className={mono}>{t.easing}</span>, t.category, t.count, <span key="el" className={`${mono} text-dim`}>{t.elements.slice(0, 2).join(" ")}</span>,
            <motion.div key={`d${i}`} whileHover={{ x: 28, scale: 1.1 }} transition={{ duration: t.durationMs / 1000, ease: bezier(t.easing) }} className="size-5 rounded bg-accent" aria-label="hover to preview" />,
          ])} />
        )}
      </Section>
      <Section title="Animations" hint="Real @keyframes from the stylesheet, replayed with whitelisted properties only.">
        {m.animations.length === 0 ? <Empty title="No CSS animations observed" /> : (
          <div className="grid gap-4 sm:grid-cols-2">
            {m.animations.slice(0, 12).map((a, i) => (
              <div key={a.name + i} className="rounded-ui border border-line p-3">
                <div className="mb-2 flex items-center justify-between"><b className="text-sm">{a.name}</b><Prov value={a.provenance} /></div>
                <KeyframeDemo a={a} index={i} />
                <p className={`${mono} mt-2 text-dim`}>{a.category} · {a.durationMs}ms · {a.easing} · ×{a.iterations}</p>
                <p className="text-xs text-faint">animates: {a.animatedProperties.join(", ") || "n/a"}</p>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title="Limits"><ul className="space-y-1 text-sm text-dim">{m.limitations.map((l) => <li key={l}>• {l}</li>)}</ul></Section>
    </div>
  );
}
