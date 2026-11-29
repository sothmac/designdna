/** Raw facts captured from the page. No classification happens here — only measurement. */
export interface RawElement {
  /** index in snapshot.elements */
  i: number;
  tag: string;
  /** short selector such as `button.btn.primary` */
  sel: string;
  /** parent index, -1 for root */
  p: number;
  depth: number;
  visible: boolean;
  /** x, y (document coords), w, h */
  rect: [number, number, number, number];
  /** index into snapshot.styles */
  s: number;
  /** own direct text, trimmed, <= 60 chars */
  t: string;
  /** label text of an <a>/<button> whose text lives in a child element (e.g. <a><span>Go</span></a>); empty otherwise */
  lt?: string;
  /** child element count */
  cc: number;
  attrs: Record<string, string>;
  /** is element inside <nav>, <header>, <footer>, <aside>, <main>? */
  landmark: string;
  hasSvg: boolean;
  /** document-order position among siblings with same tag */
  idx: number;
}

export type StyleMap = Record<string, string>;

export interface RawPseudo {
  el: number;
  pseudo: "::before" | "::after";
  content: string;
  style: StyleMap;
}

export interface RawVarBlock {
  selector: string;
  /** enclosing media / supports / container condition, if any */
  condition: string | null;
  vars: Record<string, string>;
}

export interface RawFontFace {
  family: string;
  weight: string;
  style: string;
  display: string;
  stretch: string;
  /** hosts / file names only — font binaries are never downloaded or copied */
  sources: { kind: "url" | "local"; value: string; format: string }[];
  variable: boolean;
  unicodeRange: string;
}

export interface RawKeyframes {
  name: string;
  frames: { offset: string; props: string[] }[];
}

export interface RawStateRule {
  selector: string;
  state: string;
  declarations: StyleMap;
}

export interface RawAnimation {
  kind: "css-animation" | "css-transition" | "script";
  name: string;
  target: string;
  duration: number;
  delay: number;
  easing: string;
  iterations: number | "infinite";
  direction: string;
  properties: string[];
}

export interface RawSnapshot {
  url: string;
  finalUrl: string;
  title: string;
  lang: string;
  capturedAt: string;
  viewport: { width: number; height: number; name: string };
  document: { width: number; height: number };
  totalElements: number;
  analyzedElements: number;
  sampled: boolean;
  styles: StyleMap[];
  elements: RawElement[];
  pseudos: RawPseudo[];
  rootVars: Record<string, string>;
  varBlocks: RawVarBlock[];
  fontFaces: RawFontFace[];
  loadedFonts: { family: string; weight: string; style: string; status: string }[];
  keyframes: RawKeyframes[];
  mediaConditions: string[];
  containerConditions: string[];
  stateRules: RawStateRule[];
  inaccessibleStylesheets: { href: string; reason: string }[];
  stylesheetCount: number;
  ruleCount: number;
  animations: RawAnimation[];
  meta: { themeColor: string | null; colorScheme: string | null; generator: string | null; viewport?: string | null };
  /** the layout viewport width the page actually saw (window.innerWidth); differs from the nominal width on real mobile emulation without <meta viewport> */
  layoutViewportWidth?: number;
  emulation?: "narrow-viewport" | "device";
  rootColorScheme: string;
  hasTailwindSignals: boolean;
}
