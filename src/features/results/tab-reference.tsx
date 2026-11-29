"use client";
import { Download } from "lucide-react";
import type { AnalysisResult } from "@/schemas/analysis";
import { Button, Section } from "@/components/ui";

export function ReferenceTab({ id, r, hasEdits }: { id: string; r: AnalysisResult; hasEdits: boolean }) {
  void r;
  return (
    <div>
      <Section title="Design reference sheet" hint="Rendered from the extracted tokens with static local markup — no scripts, no remote resources. Items marked inferred are heuristic; items that were not detected are shown as missing, not invented." aside={<div className="flex gap-2"><a href={`/api/analyses/${id}/reference?download=1`}><Button><Download size={14} />design-reference.png</Button></a>{hasEdits ? <a href={`/api/analyses/${id}/reference?download=1&edited=1`}><Button variant="outline">Edited tokens</Button></a> : null}</div>}>
        <iframe title="Design reference sheet" src={`/api/analyses/${id}/reference?format=html`} sandbox="" referrerPolicy="no-referrer" className="h-[1600px] w-full rounded-ui border border-line bg-white" />
      </Section>
    </div>
  );
}
