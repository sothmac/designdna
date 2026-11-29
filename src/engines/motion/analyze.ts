import { z } from "zod";
import type { RawSnapshot } from "@/engines/dom/types";
import { ProvenanceSchema } from "@/schemas/common";

export const MotionCategorySchema = z.enum(["micro-interaction", "hover-transition", "entrance", "loading", "scroll", "continuous"]);
export const MotionAnalysisSchema = z.object({
  transitions: z.array(z.object({ properties: z.array(z.string()), durationMs: z.number(), delayMs: z.number(), easing: z.string(), count: z.number(), elements: z.array(z.string()), hasHoverRule: z.boolean(), category: MotionCategorySchema })),
  animations: z.array(z.object({
    name: z.string(), durationMs: z.number(), delayMs: z.number(), easing: z.string(), iterations: z.string(), direction: z.string(), fillMode: z.string(),
    count: z.number(), elements: z.array(z.string()), category: MotionCategorySchema, keyframes: z.array(z.object({ offset: z.string(), props: z.array(z.string()) })).nullable(), animatedProperties: z.array(z.string()), provenance: ProvenanceSchema,
  })),
  runtimeAnimations: z.array(z.object({ kind: z.string(), name: z.string(), target: z.string(), durationMs: z.number(), easing: z.string(), iterations: z.string(), properties: z.array(z.string()) })),
  tokens: z.object({ durationsMs: z.array(z.object({ ms: z.number(), count: z.number(), name: z.string() })), easings: z.array(z.object({ value: z.string(), count: z.number(), name: z.string() })) }),
  transforms: z.object({ translate: z.number(), scale: z.number(), rotate: z.number(), matrix: z.number() }),
  keyframeNames: z.array(z.string()),
  limitations: z.array(z.string()),
});
export type MotionAnalysis = z.infer<typeof MotionAnalysisSchema>;

const splitList = (v: string | undefined) => (v ?? "").split(/,(?![^(]*\))/).map((s) => s.trim()).filter(Boolean);
const toMs = (v: string): number => (/ms$/.test(v) ? parseFloat(v) : /s$/.test(v) ? parseFloat(v) * 1000 : 0);
const LOADING_RE = /spin|load|pulse|shimmer|skeleton|ping|bounce|dots/i;

export function analyzeMotion(snap: RawSnapshot): MotionAnalysis {
  const hoverSelectors = snap.stateRules.filter((r) => r.state === "hover").map((r) => r.selector);
  const hasHover = (sel: string) => { const cls = sel.split(".").slice(1); const tag = sel.split(/[.#]/)[0]!; return hoverSelectors.some((h) => (cls.length ? cls.some((c) => h.includes(`.${c}`)) : false) || (cls.length === 0 && new RegExp(`(^|[\\s>+~,])${tag}(:hover|\\b)`).test(h))); };
  const trans = new Map<string, { properties: string[]; durationMs: number; delayMs: number; easing: string; els: Set<string>; count: number; hover: boolean }>();
  const anims = new Map<string, { name: string; d: number; delay: number; easing: string; it: string; dir: string; fill: string; els: Set<string>; count: number }>();
  const tf = { translate: 0, scale: 0, rotate: 0, matrix: 0 };
  for (const e of snap.elements) {
    if (!e.visible) continue;
    const s = snap.styles[e.s]!;
    const durs = splitList(s["transition-duration"]).map(toMs);
    if (durs.some((d) => d > 0)) {
      const props = splitList(s["transition-property"]);
      const dl = splitList(s["transition-delay"]).map(toMs), ez = splitList(s["transition-timing-function"]);
      props.forEach((p, i) => {
        const d = durs[i % durs.length]!;
        if (d <= 0) return;
        const delay = dl[i % Math.max(dl.length, 1)] ?? 0, easing = ez[i % Math.max(ez.length, 1)] ?? "ease";
        const k = `${d}|${delay}|${easing}`;
        const t = trans.get(k) ?? { properties: [], durationMs: d, delayMs: delay, easing, els: new Set<string>(), count: 0, hover: false };
        if (!t.properties.includes(p)) t.properties.push(p);
        t.els.add(e.sel); t.count++; t.hover ||= hasHover(e.sel);
        trans.set(k, t);
      });
    }
    const names = splitList(s["animation-name"]).filter((n) => n !== "none");
    names.forEach((n, i) => {
      const pick = (prop: string, def: string) => { const l = splitList(s[prop]); return l[i % Math.max(l.length, 1)] ?? def; };
      const d = toMs(pick("animation-duration", "0s"));
      if (d <= 0 && !/infinite/.test(s["animation-iteration-count"] ?? "")) return;
      const key = `${n}|${d}|${pick("animation-timing-function", "ease")}|${pick("animation-iteration-count", "1")}`;
      const a = anims.get(key) ?? { name: n, d, delay: toMs(pick("animation-delay", "0s")), easing: pick("animation-timing-function", "ease"), it: pick("animation-iteration-count", "1"), dir: pick("animation-direction", "normal"), fill: s["animation-fill-mode"] ?? "none", els: new Set<string>(), count: 0 };
      a.els.add(e.sel); a.count++; anims.set(key, a);
    });
    const t = s.transform;
    if (t && t !== "none") { if (/^matrix/.test(t)) tf.matrix++; }
    if (s.translate && s.translate !== "none") tf.translate++;
    if (s.scale && s.scale !== "none") tf.scale++;
    if (s.rotate && s.rotate !== "none") tf.rotate++;
  }
  const kfByName = new Map(snap.keyframes.map((k) => [k.name, k]));
  const transitions = [...trans.values()].map((t) => ({
    properties: t.properties.slice(0, 8), durationMs: t.durationMs, delayMs: t.delayMs, easing: t.easing, count: t.count, elements: [...t.els].slice(0, 5), hasHoverRule: t.hover,
    category: (t.hover ? "hover-transition" : t.durationMs <= 300 ? "micro-interaction" : "hover-transition") as "hover-transition" | "micro-interaction",
  })).sort((a, b) => b.count - a.count).slice(0, 15);
  const animations = [...anims.values()].map((a) => {
    const kf = kfByName.get(a.name) ?? null;
    const animated = kf ? [...new Set(kf.frames.flatMap((f) => f.props.map((p) => p.split(":")[0]!)))] : [];
    const infinite = a.it === "infinite";
    const fromHidden = !!kf && kf.frames.some((f) => (f.offset === "0%" || f.offset === "from") && f.props.some((p) => /^opacity:\s*0$/.test(p) || /^transform:.*(translate|scale)/.test(p)));
    const category = LOADING_RE.test(a.name) || (infinite && animated.every((p) => /transform|opacity|background/.test(p)) && a.d <= 2000 && /rotate|opacity/.test(JSON.stringify(kf?.frames ?? []))) ? "loading" : infinite ? "continuous" : fromHidden || /fade|slide|enter|appear|reveal|in\b/i.test(a.name) ? "entrance" : "micro-interaction";
    return { name: a.name, durationMs: a.d, delayMs: a.delay, easing: a.easing, iterations: a.it, direction: a.dir, fillMode: a.fill, count: a.count, elements: [...a.els].slice(0, 5), category: category as MotionAnalysis["animations"][number]["category"], keyframes: kf ? kf.frames : null, animatedProperties: animated, provenance: (kf ? "observed" : "observed") as "observed" };
  }).sort((a, b) => b.count - a.count);

  // duration / easing tokens
  const durCount = new Map<number, number>();
  transitions.forEach((t) => durCount.set(t.durationMs, (durCount.get(t.durationMs) ?? 0) + t.count));
  animations.forEach((a) => a.durationMs > 0 && durCount.set(a.durationMs, (durCount.get(a.durationMs) ?? 0) + a.count));
  const durs = [...durCount.entries()].sort((a, b) => a[0] - b[0]);
  const DNAMES = ["instant", "fast", "normal", "slow", "slower", "slowest"];
  const durationsMs = durs.slice(0, 6).map(([ms, count], i) => ({ ms, count, name: durs.length <= DNAMES.length ? DNAMES[Math.min(i + (durs.length < 4 ? 1 : 0), DNAMES.length - 1)]! : `step-${i + 1}` }));
  const ezCount = new Map<string, number>();
  transitions.forEach((t) => ezCount.set(t.easing, (ezCount.get(t.easing) ?? 0) + t.count));
  animations.forEach((a) => ezCount.set(a.easing, (ezCount.get(a.easing) ?? 0) + a.count));
  const easings = [...ezCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([value, count], i) => ({ value, count, name: i === 0 ? "default" : `alt-${i}` }));

  return {
    transitions, animations,
    runtimeAnimations: snap.animations.filter((a) => a.kind === "script" || a.kind === "css-animation").slice(0, 20).map((a) => ({ kind: a.kind, name: a.name, target: a.target, durationMs: a.duration, easing: a.easing, iterations: String(a.iterations), properties: a.properties })),
    tokens: { durationsMs, easings }, transforms: tf, keyframeNames: snap.keyframes.map((k) => k.name),
    limitations: ["Canvas, WebGL, Lottie and animations driven by requestAnimationFrame are not inspectable and are not analysed.", "Scroll-triggered animations are only detected when expressed as CSS animations or the Web Animations API at capture time."],
  };
}
