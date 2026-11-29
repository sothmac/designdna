/**
 * In-page collector, kept as a plain-JS string so no bundler helper can leak into the page context.
 * It only READS: it never clicks, submits, or mutates page state (besides scrolling to trigger lazy content).
 * Called as `(${COLLECTOR})(options)`.
 */
export const STYLE_PROPS = [
  "color", "background-color", "background-image", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
  "outline-color", "outline-width", "outline-style", "fill", "stroke", "box-shadow", "text-shadow", "text-decoration-color", "text-decoration-line", "caret-color",
  "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "word-spacing", "text-transform",
  "font-variation-settings", "font-stretch", "text-align",
  "padding-top", "padding-right", "padding-bottom", "padding-left", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "row-gap", "column-gap", "border-top-width", "border-top-style", "border-right-style", "border-bottom-style", "border-left-style", "border-right-width", "border-bottom-width", "border-left-width",
  "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius",
  "width", "height", "max-width", "min-width", "max-height", "min-height", "aspect-ratio", "box-sizing",
  "display", "position", "top", "z-index", "overflow-x", "overflow-y", "visibility", "opacity", "cursor",
  "flex-direction", "flex-wrap", "justify-content", "align-items", "align-content", "flex-grow", "justify-items",
  "grid-template-columns", "grid-template-rows", "grid-auto-flow", "order",
  "filter", "backdrop-filter", "mix-blend-mode", "mask-image", "clip-path", "transform", "translate", "scale", "rotate",
  "transition-property", "transition-duration", "transition-delay", "transition-timing-function",
  "animation-name", "animation-duration", "animation-delay", "animation-direction", "animation-iteration-count",
  "animation-timing-function", "animation-fill-mode", "will-change", "scroll-behavior", "color-scheme", "pointer-events",
];

export const COLLECTOR = String.raw`function (opts) {
  var PROPS = opts.props;
  var MAX = opts.maxElements;
  var out = {};
  var doc = document;
  var root = doc.documentElement;

  function shortSel(el) {
    var s = el.tagName.toLowerCase();
    if (el.id && /^[A-Za-z][\w-]{0,30}$/.test(el.id)) s += '#' + el.id;
    var cls = (typeof el.className === 'string' ? el.className : (el.getAttribute && el.getAttribute('class')) || '').trim().split(/\s+/).filter(function (c) { return c && c.length < 32 && !/[^\w-]/.test(c); }).slice(0, 3);
    if (cls.length) s += '.' + cls.join('.');
    return s.slice(0, 90);
  }

  // ---------- Stylesheets ----------
  var varBlocks = [], keyframes = [], fontFaces = [], media = {}, containers = {}, stateRules = [], inaccessible = [];
  var ruleCount = 0, sheetCount = 0, stateCap = 1500;
  var ROOTISH = /^(:root|html|body|\.dark|\.light|\[data-theme[^\]]*\]|\[data-mode[^\]]*\]|\[class[^\]]*\]|:host|\.theme[\w-]*|\.dark-mode|\.light-mode)(\b|$)/i;
  var STATE_RE = /:(hover|focus-visible|focus-within|focus|active|disabled|checked|selected)|::selection|\[aria-(expanded|selected|checked|pressed|disabled)|\[disabled\]|\[data-state=/i;
  var visitedSheets = new Set();

  function declMap(style) {
    var m = {};
    for (var i = 0; i < style.length && i < 60; i++) {
      var n = style[i];
      m[n] = style.getPropertyValue(n).trim().slice(0, 300);
    }
    return m;
  }

  function walk(rules, cond) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      ruleCount++;
      var t = r.constructor && r.constructor.name;
      if (r.type === 1 || t === 'CSSStyleRule') {
        var sel = r.selectorText || '';
        var hasVar = false, vars = {};
        for (var k = 0; k < r.style.length; k++) {
          var pn = r.style[k];
          if (pn.indexOf('--') === 0) { hasVar = true; vars[pn] = r.style.getPropertyValue(pn).trim().slice(0, 400); }
        }
        if (hasVar && varBlocks.length < 400) varBlocks.push({ selector: sel.slice(0, 160), condition: cond, vars: vars });
        if (STATE_RE.test(sel) && stateRules.length < stateCap) {
          var m = sel.match(STATE_RE);
          stateRules.push({ selector: sel.slice(0, 200), state: (m[1] || (m[2] ? 'aria-' + m[2] : /::selection/.test(sel) ? 'selection' : 'disabled') ), declarations: declMap(r.style) });
        }
        if (r.cssRules && r.cssRules.length) walk(r.cssRules, cond); // nested CSS
      } else if (t === 'CSSMediaRule') {
        media[r.conditionText || r.media.mediaText] = 1;
        walk(r.cssRules, (cond ? cond + ' and ' : '') + '@media ' + (r.conditionText || r.media.mediaText));
      } else if (t === 'CSSContainerRule') {
        containers[r.conditionText || ''] = 1;
        walk(r.cssRules, (cond ? cond + ' and ' : '') + '@container ' + (r.conditionText || ''));
      } else if (t === 'CSSSupportsRule') {
        walk(r.cssRules, (cond ? cond + ' and ' : '') + '@supports ' + r.conditionText);
      } else if (t === 'CSSLayerBlockRule' || t === 'CSSScopeRule' || t === 'CSSStartingStyleRule') {
        walk(r.cssRules, cond);
      } else if (t === 'CSSImportRule') {
        if (r.styleSheet) walkSheet(r.styleSheet, cond);
      } else if (t === 'CSSKeyframesRule') {
        if (keyframes.length < 200) {
          var frames = [];
          for (var j = 0; j < r.cssRules.length && j < 20; j++) {
            var kf = r.cssRules[j];
            var props = [];
            for (var q = 0; q < kf.style.length; q++) props.push(kf.style[q] + ':' + kf.style.getPropertyValue(kf.style[q]).trim().slice(0, 80));
            frames.push({ offset: kf.keyText, props: props });
          }
          keyframes.push({ name: r.name, frames: frames });
        }
      } else if (t === 'CSSFontFaceRule') {
        var st = r.style;
        var src = st.getPropertyValue('src') || '';
        var sources = [];
        var re = /(url\(\s*["']?([^"')]+)["']?\s*\)(?:\s*format\(\s*["']?([^"')]+)["']?\s*\))?)|local\(\s*["']?([^"')]+)["']?\s*\)/g, mm;
        while ((mm = re.exec(src)) && sources.length < 8) {
          if (mm[2]) {
            var v = mm[2];
            try { var u = new URL(v, r.parentStyleSheet && r.parentStyleSheet.href || location.href); v = u.hostname + u.pathname.split('/').slice(-1)[0]; } catch (e) { v = v.slice(0, 80); }
            if (/^data:/.test(mm[2])) v = 'data-uri';
            sources.push({ kind: 'url', value: v, format: mm[3] || '' });
          } else if (mm[4]) sources.push({ kind: 'local', value: mm[4], format: '' });
        }
        var weight = st.getPropertyValue('font-weight').trim() || '400';
        fontFaces.push({
          family: st.getPropertyValue('font-family').replace(/^["']|["']$/g, '').trim(),
          weight: weight, style: st.getPropertyValue('font-style').trim() || 'normal',
          display: st.getPropertyValue('font-display').trim(), stretch: st.getPropertyValue('font-stretch').trim(),
          sources: sources, variable: /\s+\d/.test(weight) || /variations|woff2-variations/i.test(src),
          unicodeRange: st.getPropertyValue('unicode-range').trim().slice(0, 60)
        });
      }
    }
  }

  function walkSheet(sheet, cond) {
    if (visitedSheets.has(sheet)) return;
    visitedSheets.add(sheet);
    sheetCount++;
    var rules;
    try { rules = sheet.cssRules; } catch (e) { inaccessible.push({ href: (sheet.href || 'inline').slice(0, 200), reason: 'cross-origin stylesheet blocked by CORS' }); return; }
    if (!rules) { inaccessible.push({ href: (sheet.href || 'inline').slice(0, 200), reason: 'no accessible rules' }); return; }
    walk(rules, cond);
  }
  try {
    var sheets = Array.prototype.slice.call(doc.styleSheets).concat(doc.adoptedStyleSheets || []);
    sheets.forEach(function (s) { walkSheet(s, null); });
  } catch (e) {}

  // ---------- Root variables (resolved) ----------
  var rootVars = {};
  var rootCS = getComputedStyle(root);
  var names = {};
  varBlocks.forEach(function (b) { if (ROOTISH.test(b.selector.split(',')[0].trim()) || /:root|html|body/.test(b.selector)) Object.keys(b.vars).forEach(function (n) { names[n] = 1; }); });
  Object.keys(names).slice(0, 1500).forEach(function (n) { var v = rootCS.getPropertyValue(n).trim(); if (v) rootVars[n] = v.slice(0, 300); });

  // ---------- Lazy content: bounded scroll ----------
  var vh = window.innerHeight;
  var total = Math.max(doc.body ? doc.body.scrollHeight : 0, root.scrollHeight);
  var steps = Math.min(Math.ceil(total / vh), opts.maxScrollSteps);
  var sc = doc.scrollingElement || root;
  // collection happens at scroll origin; scrolling is driven from Node so awaits are possible
  out.scrollInfo = { total: total, vh: vh, steps: steps };

  // ---------- Elements ----------
  var all = Array.prototype.slice.call(doc.body ? doc.body.querySelectorAll('*') : []);
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, LINK: 1, META: 1, TEMPLATE: 1, HEAD: 1, TITLE: 1, BASE: 1, PATH: 1, CIRCLE: 1, RECT: 1, G: 1, LINE: 1, POLYGON: 1, POLYLINE: 1, ELLIPSE: 1, DEFS: 1, USE: 1, SYMBOL: 1, CLIPPATH: 1, LINEARGRADIENT: 1, STOP: 1, MASK: 1 };
  all = [root, doc.body].concat(all).filter(function (e) { return e && !SKIP[e.tagName.toUpperCase()]; });
  var totalEls = all.length;
  var sampled = false;
  if (all.length > MAX) {
    sampled = true;
    // keep landmark / interactive elements first, then stride-sample the remainder
    var must = [], rest = [];
    all.forEach(function (e) { (/^(HTML|BODY|HEADER|FOOTER|NAV|MAIN|ASIDE|SECTION|H1|H2|H3|H4|H5|H6|BUTTON|A|INPUT|SELECT|TEXTAREA|FORM|TABLE|DIALOG)$/.test(e.tagName) || e.hasAttribute('role') ? must : rest).push(e); });
    var room = Math.max(0, MAX - must.length);
    var stride = Math.max(1, Math.ceil(rest.length / Math.max(room, 1)));
    var picked = must.concat(rest.filter(function (_, k) { return k % stride === 0; }).slice(0, room));
    var set = new Set(picked);
    all = all.filter(function (e) { return set.has(e); });
  }

  window.__ddnaEls = all; // kept only so rendered-font probing can address elements; removed by the caller
  var styleKey = {}, styles = [], indexOf = new Map(), elements = [];
  var sx = window.scrollX, sy = window.scrollY;
  all.forEach(function (el, n) { indexOf.set(el, n); });
  var LANDMARK = { NAV: 'nav', HEADER: 'header', FOOTER: 'footer', ASIDE: 'aside', MAIN: 'main' };

  all.forEach(function (el, n) {
    var cs = getComputedStyle(el);
    var m = {};
    for (var k = 0; k < PROPS.length; k++) m[PROPS[k]] = cs.getPropertyValue(PROPS[k]);
    var key = JSON.stringify(m);
    var si = styleKey[key];
    if (si === undefined) { si = styles.length; styleKey[key] = si; styles.push(m); }
    var rc = el.getBoundingClientRect();
    var vis;
    try { vis = el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }) : (cs.display !== 'none' && cs.visibility !== 'hidden'); } catch (e) { vis = cs.display !== 'none'; }
    if (rc.width < 1 && rc.height < 1) vis = false;
    var own = '';
    for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) own += c.nodeValue;
    own = own.replace(/\s+/g, ' ').trim().slice(0, 60);
    var attrs = {};
    ['role', 'type', 'aria-expanded', 'aria-selected', 'aria-checked', 'aria-pressed', 'aria-label', 'aria-haspopup', 'aria-modal', 'aria-live', 'placeholder', 'disabled', 'checked', 'href', 'target', 'alt', 'contenteditable', 'data-state', 'open', 'name', 'for', 'tabindex'].forEach(function (a) {
      if (el.hasAttribute(a)) { var v = el.getAttribute(a) || ''; attrs[a] = a === 'href' ? (/^https?:/i.test(v) ? 'abs' : v.charAt(0) === '#' ? 'hash' : 'rel') : v.slice(0, 40); }
    });
    var lm = '';
    for (var a = el; a && a !== doc.body; a = a.parentElement) { if (LANDMARK[a.tagName]) { lm = LANDMARK[a.tagName]; break; } }
    var sib = 0; for (var s = el.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === el.tagName) sib++;
    var depth = 0; for (var d = el.parentElement; d; d = d.parentElement) depth++;
    var parent = -1; for (var pe = el.parentElement; pe; pe = pe.parentElement) { if (indexOf.has(pe)) { parent = indexOf.get(pe); break; } }
    elements.push({
      i: n, tag: el.tagName.toLowerCase(), sel: shortSel(el), p: parent, depth: depth, visible: !!vis,
      rect: [Math.round((rc.left + sx) * 10) / 10, Math.round((rc.top + sy) * 10) / 10, Math.round(rc.width * 10) / 10, Math.round(rc.height * 10) / 10],
      s: si, t: own, cc: el.childElementCount, attrs: attrs, landmark: lm, hasSvg: !!el.querySelector('svg'), idx: sib
    });
  });

  // ---------- Pseudo-elements (bounded) ----------
  var pseudos = [];
  for (var pi = 0; pi < all.length && pseudos.length < 300; pi++) {
    if (!elements[pi].visible) continue;
    ['::before', '::after'].forEach(function (ps) {
      var pcs = getComputedStyle(all[pi], ps);
      var content = pcs.getPropertyValue('content');
      if (content && content !== 'none' && content !== 'normal' && pseudos.length < 300) {
        var pm = {};
        ['color', 'background-color', 'background-image', 'width', 'height', 'border-top-left-radius', 'box-shadow', 'font-size', 'display', 'position'].forEach(function (p) { pm[p] = pcs.getPropertyValue(p); });
        pseudos.push({ el: pi, pseudo: ps, content: content.slice(0, 40), style: pm });
      }
    });
  }

  // ---------- Fonts, animations, meta ----------
  var loadedFonts = [];
  try { doc.fonts.forEach(function (f) { if (loadedFonts.length < 80) loadedFonts.push({ family: f.family.replace(/^["']|["']$/g, ''), weight: f.weight, style: f.style, status: f.status }); }); } catch (e) {}
  var animations = [];
  try {
    (doc.getAnimations ? doc.getAnimations() : []).slice(0, 200).forEach(function (a) {
      var eff = a.effect, tm = eff && eff.getTiming ? eff.getTiming() : {};
      var tgt = eff && eff.target ? shortSel(eff.target) : '';
      var kind = a.constructor.name === 'CSSTransition' ? 'css-transition' : a.constructor.name === 'CSSAnimation' ? 'css-animation' : 'script';
      var props = [];
      try { (eff.getKeyframes() || []).forEach(function (kf) { Object.keys(kf).forEach(function (p) { if (['offset', 'computedOffset', 'easing', 'composite'].indexOf(p) < 0 && props.indexOf(p) < 0) props.push(p); }); }); } catch (e) {}
      animations.push({ kind: kind, name: a.animationName || a.transitionProperty || a.id || '', target: tgt, duration: typeof tm.duration === 'number' ? tm.duration : 0, delay: tm.delay || 0, easing: tm.easing || 'linear', iterations: tm.iterations === Infinity ? 'infinite' : (tm.iterations || 1), direction: tm.direction || 'normal', properties: props.slice(0, 12) });
    });
  } catch (e) {}
  function meta(n) { var m = doc.querySelector('meta[name="' + n + '"]'); return m ? m.getAttribute('content') : null; }
  var hasTw = !!doc.querySelector('[class*="tw-"],[class*="px-4"],[class*="flex "],[class*="text-sm"]') && varBlocks.some(function (b) { return Object.keys(b.vars).some(function (v) { return /^--tw-/.test(v); }); }) || Object.keys(rootVars).some(function (v) { return /^--(tw-|color-.*-\d{2,3}$|spacing$)/.test(v); });

  var maxW = 0, maxH = 0;
  maxW = Math.max(root.scrollWidth, doc.body ? doc.body.scrollWidth : 0); maxH = total;

  out.snapshot = {
    title: doc.title || '', lang: root.lang || '', url: location.href,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    document: { width: maxW, height: maxH },
    totalElements: totalEls, analyzedElements: elements.length, sampled: sampled,
    styles: styles, elements: elements, pseudos: pseudos, rootVars: rootVars, varBlocks: varBlocks,
    fontFaces: fontFaces, loadedFonts: loadedFonts, keyframes: keyframes,
    mediaConditions: Object.keys(media), containerConditions: Object.keys(containers), stateRules: stateRules,
    inaccessibleStylesheets: inaccessible, stylesheetCount: sheetCount, ruleCount: ruleCount, animations: animations,
    meta: { themeColor: meta('theme-color'), colorScheme: meta('color-scheme'), generator: meta('generator'), viewport: meta('viewport') },
    rootColorScheme: rootCS.getPropertyValue('color-scheme'), hasTailwindSignals: !!hasTw
  };
  return out;
}`;
