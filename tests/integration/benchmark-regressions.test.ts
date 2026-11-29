import { describe, expect, it } from "vitest";
import { detectComponents } from "@/engines/components/detect";
import { analyzeLayout } from "@/engines/layout/analyze";
import { analyzeSpacing } from "@/engines/spacing/analyze";
import { withFixtures } from "../helpers/snapshots";

const PAGE = `<!doctype html><html><head><title>R</title><style>
body{margin:0;font:16px system-ui}
.bar{position:fixed;top:0;left:0;right:0;height:64px;background:#111;color:#fff;display:flex;align-items:center;padding:0 24px}
.main{padding:100px 24px 40px}
.card{margin:7px;padding:13px}.c2{margin:9.5px;padding:11px}.c3{margin:5px;padding:15px 14.5px}
</style></head><body>
<div class="bar">Top bar</div>
<div class="main"><button class="primary _2V6ug DBt7hq_spacer">Go</button>
<div class="grecaptcha-badge" style="width:70px;height:60px;box-shadow:0 0 5px #000"><textarea class="g-recaptcha-response" style="height:5px"></textarea></div>
<input type="text" style="height:1px;width:1px" aria-hidden="true"><input type="text" style="height:38px">
<div class="card">a</div><div class="c2">b</div><div class="c3">c</div></div></body></html>`;

describe("fixes driven by the real-site benchmark and the blind reconstruction", () => {
  it("drops hashed class names, third-party widgets and hidden inputs; finds a fixed div header; does not fake a spacing scale", async () => {
    await withFixtures({ "/r": PAGE }, async (take) => {
      const snap = await take("/r");
      const btn = snap.elements.find((e) => e.tag === "button")!;
      expect(btn.sel).toBe("button.primary"); // `_2V6ug`, `DBt7hq_spacer`, `x7Kq9` were noise
      const comps = detectComponents(snap);
      expect(comps.groups.some((g) => g.selector.includes("recaptcha"))).toBe(false);
      const inputs = comps.groups.filter((g) => g.type === "input");
      expect(inputs.every((g) => g.dimensions.heightPx >= 20)).toBe(true);
      const layout = analyzeLayout(snap);
      expect(layout.header).toMatchObject({ present: true, heightPx: 64, position: "fixed" });
      const sp = analyzeSpacing(snap);
      expect(sp.grid.baseUnitPx).toBeNull();
      expect(sp.normalizedScale.length).toBeLessThanOrEqual(8);
      expect(sp.componentSizing.find((c) => c.kind === "input")?.heightPx.map((h) => h.px) ?? [38]).not.toContain(1);
    });
  });
});
