import { Fragment } from "react";

/** Tiny, dependency-free, XSS-safe markdown renderer (headings, tables, fenced code, lists, bold, inline code). Output is React elements only. */
function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(_[^_]+_)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("`")) out.push(<code key={`${key}${i++}`} className="rounded bg-raised px-1 py-px text-[0.85em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith("**")) out.push(<strong key={`${key}${i++}`}>{t.slice(2, -2)}</strong>);
    else out.push(<em key={`${key}${i++}`} className="text-dim">{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
const cells = (row: string) => row.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));

export function Markdown({ source }: { source: string }) {
  const lines = source.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0, k = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.startsWith("```")) {
      const buf: string[] = []; i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) buf.push(lines[i++]!);
      i++;
      blocks.push(<pre key={k++} className="my-3 overflow-x-auto rounded-ui border border-line bg-panel p-3 text-[12px] leading-relaxed"><code>{buf.join("\n")}</code></pre>);
    } else if (/^#{1,6} /.test(line)) {
      const level = line.match(/^#+/)![0].length, text = line.replace(/^#+\s*/, "");
      const cls = ["", "mt-2 mb-4 text-2xl font-semibold tracking-tight", "mt-10 mb-3 border-t border-line pt-6 text-xl font-semibold tracking-tight", "mt-6 mb-2 text-base font-semibold", "mt-4 mb-1 font-medium", "font-medium", "font-medium"][level]!;
      const Tag = `h${level}` as "h1";
      blocks.push(<Tag key={k++} className={cls}>{inline(text, `h${k}`)}</Tag>); i++;
    } else if (line.startsWith("|") && lines[i + 1]?.startsWith("|") && /^\|[\s:|-]+\|$/.test(lines[i + 1]!)) {
      const head = cells(line); i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.startsWith("|")) rows.push(cells(lines[i++]!));
      blocks.push(
        <div key={k++} className="my-3 overflow-x-auto rounded-ui border border-line"><table className="w-full text-left text-[13px]">
          <thead className="bg-panel text-xs text-dim"><tr>{head.map((h, j) => <th key={j} className="px-3 py-2 font-medium">{inline(h, `th${j}`)}</th>)}</tr></thead>
          <tbody>{rows.map((r, a) => <tr key={a} className="border-t border-line">{r.map((c, b) => <td key={b} className="px-3 py-1.5 align-top">{c.split("<br>").map((p, n) => <Fragment key={n}>{n ? <br /> : null}{inline(p, `td${a}${b}${n}`)}</Fragment>)}</td>)}</tr>)}</tbody>
        </table></div>,
      );
    } else if (/^\s*(-|\d+\.) /.test(line)) {
      const ordered = /^\s*\d+\./.test(line); const items: string[] = [];
      while (i < lines.length && /^\s*(-|\d+\.) /.test(lines[i]!)) items.push(lines[i++]!.replace(/^\s*(-|\d+\.) /, ""));
      const L = ordered ? "ol" : "ul";
      blocks.push(<L key={k++} className={`my-2 space-y-1 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>{items.map((t, j) => <li key={j}>{inline(t, `li${j}`)}</li>)}</L>);
    } else if (line.startsWith("> ")) { blocks.push(<blockquote key={k++} className="my-3 border-l-2 border-accent pl-3 text-dim">{inline(line.slice(2), `q${k}`)}</blockquote>); i++; }
    else if (line.trim() === "") i++;
    else { blocks.push(<p key={k++} className="my-2">{inline(line, `p${k}`)}</p>); i++; }
  }
  return <div className="max-w-none text-sm leading-relaxed">{blocks}</div>;
}
