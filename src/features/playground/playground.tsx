"use client";
import { ArrowLeft, Download, RotateCcw, Save } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button, Prov, cx } from "@/components/ui";
import { api } from "@/lib/client";
import type { AnalysisResult } from "@/schemas/analysis";
import type { Token, TokenSet } from "@/engines/tokens/types";
import { isFallback, tokensToVars, validateEdit } from "./vars";

export function PlaygroundLoader({ id }: { id: string }) {
  const [data, setData] = useState<{ result: AnalysisResult; edits: TokenSet | null } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<{ result: AnalysisResult; edits: TokenSet | null }>(`/api/analyses/${id}/result`).then(setData).catch((e) => setErr((e as Error).message)); }, [id]);
  if (err) return <main className="p-10 text-danger" role="alert">{err}</main>;
  if (!data) return null;
  return <Playground id={id} result={data.result} saved={data.edits} />;
}

function Playground({ id, result, saved }: { id: string; result: AnalysisResult; saved: TokenSet | null }) {
  const original = result.tokens;
  // Original analysis data is never mutated: edits live in a separate copy (and a separate DB column).
  const [tokens, setTokens] = useState<Token[]>(() => structuredClone((saved ?? original).tokens));
  const [mode, setMode] = useState<"default" | "dark" | "light">("default");
  const [group, setGroup] = useState("color");
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<string | null>(null);
  const vars = useMemo(() => tokensToVars(tokens, mode), [tokens, mode]);
  const groups = useMemo(() => [...new Set(tokens.map((t) => t.path.split(".")[0]!))], [tokens]);
  const origOf = (p: string) => original.tokens.find((t) => t.path === p);
  const dirty = JSON.stringify(tokens.map((t) => t.css)) !== JSON.stringify(original.tokens.map((t) => t.css));
  const hasModes = tokens.some((t) => t.modes);

  const edit = (path: string, value: string) => {
    const t = tokens.find((x) => x.path === path)!;
    const ok = validateEdit(t.type, value);
    setInvalid((i) => ({ ...i, [path]: ok === null }));
    if (ok === null) return;
    setTokens((ts) => ts.map((x) => (x.path === path ? { ...x, css: ok, value: x.type === "typography" ? x.value : ok, provenance: "observed", description: `${x.description} (edited in Playground)` } : x)));
  };
  const editTypo = (path: string, key: "fontSize" | "fontWeight" | "lineHeight", value: string) => {
    const t = tokens.find((x) => x.path === path)!;
    const v = { ...(t.value as Record<string, unknown>) };
    if (key === "fontWeight") { if (!/^[1-9]00$/.test(value)) return setInvalid((i) => ({ ...i, [path + key]: true })); v[key] = Number(value); }
    else if (key === "fontSize") { if (!/^\d*\.?\d+(px|rem|em)$/.test(value)) return setInvalid((i) => ({ ...i, [path + key]: true })); v[key] = value; }
    else { if (!/^\d*\.?\d+$/.test(value)) return setInvalid((i) => ({ ...i, [path + key]: true })); v[key] = Number(value); }
    setInvalid((i) => ({ ...i, [path + key]: false }));
    setTokens((ts) => ts.map((x) => (x.path === path ? { ...x, value: v, css: `${v.fontWeight} ${v.fontSize}/${v.lineHeight} ${x.css.split(" ").slice(2).join(" ")}` } : x)));
  };

  const persist = async () => {
    const set: TokenSet = { ...original, tokens, generatedFrom: { ...original.generatedFrom, edited: true } };
    await api(`/api/analyses/${id}/edits`, { method: "PUT", body: JSON.stringify(set) });
    setStatus("Saved — original analysis is untouched."); setTimeout(() => setStatus(null), 2200);
  };
  const reset = async () => { setTokens(structuredClone(original.tokens)); setInvalid({}); await api(`/api/analyses/${id}/edits`, { method: "DELETE" }).catch(() => undefined); setStatus("Reset to the original analysis."); setTimeout(() => setStatus(null), 2200); };

  const rows = tokens.filter((t) => t.path.startsWith(group + "."));
  const style = vars as React.CSSProperties;
  const comp = result.components?.groups;
  const btnPad = comp?.find((g) => g.type === "primary-button")?.style.padding ?? "10px 20px";
  const missing = ["color.brand.primary", "color.background.default", "color.text.primary"].filter((p) => isFallback(tokens, p));

  return (
    <main className="mx-auto max-w-7xl px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Link href={`/analysis/${id}`} className="inline-flex items-center gap-1 text-sm text-dim hover:text-fg"><ArrowLeft size={14} />Results</Link>
          <h1 className="mt-1 text-2xl font-medium tracking-tight">Design Playground</h1>
          <p className="text-sm text-dim">Local React components styled by the extracted tokens — the original site&apos;s code never runs here. Edits are kept separate from the measured analysis.</p></div>
        <div className="flex items-center gap-2">
          {status ? <span role="status" className="text-sm text-ok">{status}</span> : null}
          {hasModes ? <select aria-label="Preview theme" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="h-9 rounded-md border border-line-strong bg-panel px-2 text-sm"><option value="default">As observed</option>{tokens.some((t) => t.modes?.dark) ? <option value="dark">Dark variant</option> : null}{tokens.some((t) => t.modes?.light) ? <option value="light">Light variant</option> : null}</select> : null}
          <Button variant="outline" onClick={reset} disabled={!dirty && !saved}><RotateCcw size={14} />Reset</Button>
          <Button variant="outline" onClick={persist} disabled={!dirty}><Save size={14} />Save edits</Button>
          <a href={`/api/analyses/${id}/zip?edited=1`}><Button disabled={!saved && !dirty}><Download size={14} />Export edited</Button></a>
        </div>
      </div>
      {missing.length ? <p className="mt-3 rounded-ui border border-warn/40 px-3 py-2 text-sm text-warn">Not determined by the analysis, so the preview uses a neutral placeholder (it is never exported): {missing.join(", ")}.</p> : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[360px_1fr]">
        <aside aria-label="Token editor" className="rounded-ui border border-line bg-panel">
          <div className="flex flex-wrap gap-1 border-b border-line p-2">{groups.map((g) => <button key={g} onClick={() => setGroup(g)} className={cx("rounded-md px-2.5 py-1 text-xs", group === g ? "bg-raised text-fg" : "text-dim hover:text-fg")}>{g}</button>)}</div>
          <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto">
            {rows.map((t) => {
              const o = origOf(t.path);
              const changed = o && o.css !== t.css;
              return (
                <li key={t.path} className="space-y-1.5 p-3">
                  <div className="flex items-center justify-between gap-2"><code className="truncate text-xs">{t.path}</code><Prov value={changed ? "observed" : t.provenance} /></div>
                  {t.type === "typography" ? (
                    <div className="grid grid-cols-3 gap-1.5">{(["fontSize", "fontWeight", "lineHeight"] as const).map((k) => <label key={k} className="text-[10px] text-faint">{k}<input defaultValue={String((t.value as Record<string, unknown>)[k])} onChange={(e) => editTypo(t.path, k, e.target.value)} aria-invalid={invalid[t.path + k]} className={cx("mt-0.5 h-8 w-full rounded border bg-canvas px-1.5 font-mono text-xs text-fg", invalid[t.path + k] ? "border-danger" : "border-line-strong")} /></label>)}</div>
                  ) : (
                    <div className="flex items-center gap-2">
                      {t.type === "color" && /^#[0-9a-f]{6}$/i.test(t.css) ? <input type="color" aria-label={`${t.path} colour`} value={t.css} onChange={(e) => edit(t.path, e.target.value)} className="size-8 shrink-0 cursor-pointer rounded border border-line-strong bg-transparent p-0" /> : null}
                      <input value={t.css} onChange={(e) => edit(t.path, e.target.value)} aria-label={t.path} aria-invalid={invalid[t.path]} spellCheck={false} className={cx("h-8 w-full rounded border bg-canvas px-2 font-mono text-xs text-fg", invalid[t.path] ? "border-danger" : "border-line-strong")} />
                    </div>
                  )}
                  {invalid[t.path] ? <p className="text-[11px] text-danger">Not a valid {t.type} value — ignored.</p> : changed ? <p className="text-[11px] text-faint">original: <code>{o.css}</code></p> : null}
                </li>
              );
            })}
          </ul>
        </aside>

        <div style={style} className="min-w-0 space-y-10 rounded-ui border border-line p-6" data-testid="playground-preview">
          <div style={{ background: "var(--p-color-background-default)", color: "var(--p-color-text-primary)", fontFamily: "var(--p-typography-body-base-family, inherit)", margin: -24, padding: 24, borderRadius: 8 }} className="space-y-10">
            <Block title="Navigation">
              <nav style={{ display: "flex", alignItems: "center", gap: 24, padding: "12px 20px", background: "var(--p-color-surface-default)", border: "1px solid var(--p-color-border-default)", borderRadius: "var(--p-radius-card, 8px)" }} aria-label="Preview navigation">
                <strong>Brand</strong>{["Docs", "Pricing", "Blog"].map((l) => <span key={l} style={{ color: "var(--p-color-text-secondary)", fontSize: "var(--p-typography-navigation-size, 14px)", fontWeight: "var(--p-typography-navigation-weight, 500)" as unknown as number }}>{l}</span>)}
                <span style={{ marginLeft: "auto", background: "var(--p-color-brand-primary)", color: "var(--p-on-primary)", padding: "6px 14px", borderRadius: "var(--p-radius-button, 6px)", fontSize: 14 }}>Sign up</span>
              </nav>
            </Block>
            <Block title="Typography">
              {["h1", "h2", "h3", "h4"].map((h) => <div key={h} style={{ fontFamily: `var(--p-typography-heading-${h}-family, inherit)`, fontSize: `var(--p-typography-heading-${h}-size, ${{ h1: "40px", h2: "30px", h3: "22px", h4: "18px" }[h]})`, fontWeight: `var(--p-typography-heading-${h}-weight, 700)` as unknown as number, lineHeight: `var(--p-typography-heading-${h}-lh, 1.2)`, letterSpacing: `var(--p-typography-heading-${h}-ls, normal)` }}>{h.toUpperCase()} — The quick brown fox</div>)}
              <p style={{ fontSize: "var(--p-typography-body-base-size, 16px)", lineHeight: "var(--p-typography-body-base-lh, 1.5)", maxWidth: 560 }}>Body copy sets the reading rhythm. <span style={{ color: "var(--p-color-text-secondary)" }}>Secondary text is softer.</span></p>
            </Block>
            <Block title="Buttons">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                <button style={{ background: "var(--p-color-brand-primary)", color: "var(--p-on-primary)", padding: btnPad, borderRadius: "var(--p-radius-button, 6px)", border: 0, fontSize: "var(--p-typography-button-size, 14px)", fontWeight: "var(--p-typography-button-weight, 600)" as unknown as number, boxShadow: "var(--p-shadow-button, none)", cursor: "pointer" }}>Primary</button>
                <button style={{ background: "transparent", color: "var(--p-color-text-primary)", padding: btnPad, borderRadius: "var(--p-radius-button, 6px)", border: "1px solid var(--p-color-border-default)", fontSize: "var(--p-typography-button-size, 14px)", fontWeight: "var(--p-typography-button-weight, 600)" as unknown as number, cursor: "pointer" }}>Secondary</button>
                <button style={{ background: "transparent", color: "var(--p-color-brand-primary)", padding: btnPad, borderRadius: "var(--p-radius-button, 6px)", border: 0, fontSize: "var(--p-typography-button-size, 14px)", fontWeight: "var(--p-typography-button-weight, 600)" as unknown as number, cursor: "pointer" }}>Ghost</button>
                <button disabled style={{ background: "var(--p-color-surface-default)", color: "var(--p-color-text-secondary)", padding: btnPad, borderRadius: "var(--p-radius-button, 6px)", border: 0, opacity: "var(--p-opacity-disabled, 0.5)" as unknown as number }}>Disabled</button>
              </div>
            </Block>
            <Block title="Cards">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "var(--p-spacing-md, 16px)" }}>
                {["Alpha", "Beta"].map((n) => <div key={n} style={{ background: "var(--p-color-surface-default)", border: "1px solid var(--p-color-border-default)", borderRadius: "var(--p-radius-card, 12px)", padding: "var(--p-spacing-lg, 20px)", boxShadow: "var(--p-shadow-card, none)" }}><h4 style={{ margin: "0 0 6px", fontWeight: 600 }}>{n}</h4><p style={{ margin: 0, color: "var(--p-color-text-secondary)", fontSize: 14 }}>Card body using surface, border, radius and shadow tokens.</p></div>)}
              </div>
            </Block>
            <Block title="Inputs & badges">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                <input placeholder="Email address" aria-label="Preview input" style={{ padding: "10px 14px", borderRadius: "var(--p-radius-input, 6px)", border: "1px solid var(--p-color-border-default)", background: "var(--p-color-background-default)", color: "var(--p-color-text-primary)", fontSize: 14, outlineColor: "var(--p-color-brand-primary)" }} />
                <span style={{ background: "var(--p-color-surface-default)", color: "var(--p-color-brand-primary)", border: "1px solid var(--p-color-border-default)", borderRadius: "var(--p-radius-full, 9999px)", padding: "2px 10px", fontSize: 12, fontWeight: 600 }}>Badge</span>
              </div>
            </Block>
            <Block title="Alerts">
              <div style={{ display: "grid", gap: 8 }}>
                {ALERTS.map((a) => <div key={a.name} role="alert" style={{ borderLeft: `3px solid var(--p-color-status-${a.key})`, background: "var(--p-color-surface-default)", padding: "10px 14px", borderRadius: "var(--p-radius-md, 6px)", color: "var(--p-color-text-primary)" }}><b style={{ color: `var(--p-color-status-${a.key})` }}>{a.name}</b> — status colour token{isFallback(tokens, `color.status.${a.key}`) ? " (placeholder)" : ""}.</div>)}
              </div>
            </Block>
            <Block title="Shadows">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>{["sm", "md", "lg", "xl"].filter((s) => tokens.some((t) => t.path === `shadow.${s}`)).map((s) => <div key={s} style={{ width: 110, height: 70, background: "var(--p-color-surface-default)", borderRadius: 8, boxShadow: `var(--p-shadow-${s})`, display: "grid", placeItems: "center", fontSize: 12 }}>shadow.{s}</div>)}{!tokens.some((t) => t.path.startsWith("shadow.")) ? <span className="text-sm" style={{ color: "var(--p-color-text-secondary)" }}>No shadow tokens were determined.</span> : null}</div>
            </Block>
            <Block title="Gradients">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>{tokens.filter((t) => t.type === "gradient").map((g) => <div key={g.path} style={{ width: 180, height: 80, borderRadius: 8, background: `var(--p-${g.path.replace(/\./g, "-")})` }} title={g.path} />)}{!tokens.some((t) => t.type === "gradient") ? <span style={{ color: "var(--p-color-text-secondary)", fontSize: 14 }}>No gradients were observed.</span> : null}</div>
            </Block>
          </div>
        </div>
      </div>
    </main>
  );
}

const ALERTS = [{ name: "Error", key: "error" }, { name: "Success", key: "success" }, { name: "Warning", key: "warning" }];

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <section aria-label={title}><h3 style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", opacity: 0.6, margin: "0 0 12px" }}>{title}</h3>{children}</section>;
}
