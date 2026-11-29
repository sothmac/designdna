"use client";
import { Download, Eye } from "lucide-react";
import { useEffect, useState } from "react";
import { Markdown } from "@/components/markdown";
import { Button, CopyButton, Section, cx } from "@/components/ui";
import { EXPORT_FILE_NAMES, PROFILE_FILES } from "@/engines/export/names";
import { estimateTokens, TOKEN_ESTIMATE_METHOD } from "@/engines/export/estimate";
import type { AnalysisResult } from "@/schemas/analysis";

function useFile(id: string, name: string, lang: string, edited: boolean) {
  const url = `/api/analyses/${id}/files/${encodeURIComponent(name)}?lang=${lang}${edited ? "&edited=1" : ""}`;
  const [loaded, setLoaded] = useState<{ url: string; text: string } | null>(null);
  useEffect(() => {
    let off = false;
    fetch(url).then((r) => r.text()).then((text) => { if (!off) setLoaded({ url, text }); }).catch(() => { if (!off) setLoaded({ url, text: "Failed to load file." }); });
    return () => { off = true; };
  }, [url]);
  return loaded?.url === url ? loaded.text : null;
}

type Profile = "compact" | "standard" | "complete";
const PROFILE_HINT: Record<Profile, string> = { compact: "essentials for small prompts (≈1.5–2.5K tokens)", standard: "default: decisions, components, composition, responsive (≈3–5K)", complete: "the full technical document" };

export function DesignMdTab({ id, r, hasEdits }: { id: string; r: AnalysisResult; hasEdits: boolean }) {
  const [lang, setLang] = useState<"en" | "tr">(r.meta.settings.exportLanguage);
  const [view, setView] = useState<"rendered" | "raw">("rendered");
  const [edited, setEdited] = useState(false);
  const [profile, setProfile] = useState<Profile>("standard");
  const compact = useFile(id, PROFILE_FILES.compact, lang, edited), standard = useFile(id, PROFILE_FILES.standard, lang, edited), complete = useFile(id, PROFILE_FILES.complete, lang, edited);
  const texts = { compact, standard, complete };
  const text = texts[profile];
  const est = (t: string | null) => (t === null ? "…" : `~${estimateTokens(t).toLocaleString()}`);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="Export profile">{(["compact", "standard", "complete"] as Profile[]).map((p) => <button key={p} onClick={() => setProfile(p)} aria-pressed={profile === p} title={PROFILE_HINT[p]} className={cx("rounded px-3 py-1 text-sm", profile === p ? "bg-raised text-fg" : "text-dim")}>{p} <span className="tabular text-xs text-faint">{est(texts[p])} tok</span></button>)}</div>
        <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="View">{(["rendered", "raw"] as const).map((v) => <button key={v} onClick={() => setView(v)} className={cx("rounded px-3 py-1 text-sm", view === v ? "bg-raised text-fg" : "text-dim")}>{v}</button>)}</div>
        <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="Language">{(["en", "tr"] as const).map((v) => <button key={v} onClick={() => setLang(v)} className={cx("rounded px-3 py-1 text-sm", lang === v ? "bg-raised text-fg" : "text-dim")}>{v === "en" ? "English" : "Türkçe"}</button>)}</div>
        {hasEdits ? <label className="flex items-center gap-2 text-sm text-dim"><input type="checkbox" checked={edited} onChange={(e) => setEdited(e.target.checked)} />Use Playground edits</label> : null}
        <div className="ml-auto flex gap-2"><CopyButton text={text ?? ""} /><a href={`/api/analyses/${id}/files/${PROFILE_FILES[profile]}?lang=${lang}&download=1${edited ? "&edited=1" : ""}`}><Button><Download size={14} />Download</Button></a></div>
      </div>
      <p className="mb-3 text-xs text-faint">{PROFILE_HINT[profile]}. Token counts are estimates: {TOKEN_ESTIMATE_METHOD}.</p>
      <div className="rounded-ui border border-line bg-panel p-6">{text === null ? <p className="text-dim">Compiling…</p> : view === "raw" ? <pre className="overflow-x-auto whitespace-pre-wrap text-[12px] leading-relaxed">{text}</pre> : <Markdown source={text} />}</div>
    </div>
  );
}

export function ExportTab({ id, r, hasEdits }: { id: string; r: AnalysisResult; hasEdits: boolean }) {
  const [lang, setLang] = useState<"en" | "tr">(r.meta.settings.exportLanguage);
  const [edited, setEdited] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const text = useFile(id, preview ?? "DESIGN.md", lang, edited);
  const q = `lang=${lang}${edited ? "&edited=1" : ""}`;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-dim">Language<select value={lang} onChange={(e) => setLang(e.target.value as "en" | "tr")} className="h-9 rounded-md border border-line-strong bg-panel px-2 text-fg"><option value="en">English</option><option value="tr">Türkçe</option></select></label>
        {hasEdits ? <label className="flex items-center gap-2 text-sm text-dim"><input type="checkbox" checked={edited} onChange={(e) => setEdited(e.target.checked)} />Use Playground edits</label> : null}
        <a className="ml-auto" href={`/api/analyses/${id}/zip?${q}`}><Button><Download size={14} />Download everything (ZIP)</Button></a>
      </div>
      <Section title="Files" hint="Every file is generated from the same token set, so values never disagree between formats.">
        <ul className="divide-y divide-line rounded-ui border border-line">
          {EXPORT_FILE_NAMES.map((n) => (
            <li key={n} className="flex items-center gap-3 px-4 py-2.5">
              <code className="flex-1 text-sm">{n}</code>
              <Button variant="ghost" onClick={() => setPreview(preview === n ? null : n)} aria-pressed={preview === n}><Eye size={14} />{preview === n ? "Hide" : "View"}</Button>
              <a href={`/api/analyses/${id}/files/${encodeURIComponent(n)}?${q}&download=1`}><Button variant="outline"><Download size={14} />Download</Button></a>
            </li>
          ))}
          <li className="flex items-center gap-3 px-4 py-2.5"><code className="flex-1 text-sm">design-reference.png</code><a href={`/api/analyses/${id}/reference?download=1${edited ? "&edited=1" : ""}`}><Button variant="outline"><Download size={14} />Download</Button></a></li>
          <li className="flex items-center gap-3 px-4 py-2.5"><code className="flex-1 text-sm">screenshots/</code><span className="text-xs text-dim">{r.screenshots.length} viewport screenshots{Object.keys(r.componentCrops).length ? ` + ${Object.keys(r.componentCrops).length} component crops` : ""} — included in the ZIP</span></li>
        </ul>
      </Section>
      {preview ? <div className="rounded-ui border border-line bg-panel"><div className="flex items-center justify-between border-b border-line px-4 py-2"><code className="text-sm">{preview}</code><CopyButton text={text ?? ""} /></div><pre className="max-h-[480px] overflow-auto p-4 text-[12px] leading-relaxed">{text ?? "Loading…"}</pre>{text && /\.md$/.test(preview) ? <p className="border-t border-line px-4 py-2 text-xs text-faint">~{estimateTokens(text).toLocaleString()} tokens (estimate: {TOKEN_ESTIMATE_METHOD})</p> : null}</div> : null}
    </div>
  );
}
