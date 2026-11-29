/** Deterministic fixtures modelled on patterns seen in real sites (Phase 8 benchmark). No real brand content. */
const mockup = (accent: string) => `<div class="app-window" style="margin:40px auto;width:900px;height:420px;background:#111114;border:1px solid #26262b;border-radius:12px;padding:16px;color:#d0d6e0">
${Array.from({ length: 16 }, (_, i) => `<div style="font-size:12px;line-height:16px;padding:6px"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${accent}"></span> Issue ${i + 1} <b style="font-size:11px;color:${accent}">In progress</b></div>`).join("")}</div>`;

/** Dark, monochrome page: white pill CTA (<a>, 0 vertical padding), product mock-up full of yellow, a faint ghost button. */
export const LINEAR_LIKE = `<!doctype html><html><head><title>L</title><style>
body{margin:0;background:#08090a;color:#f7f8f8;font:16px/24px system-ui}
header{display:flex;justify-content:space-between;align-items:center;padding:0 32px;height:64px;border-bottom:1px solid rgba(255,255,255,.08)}
nav a{color:#8a8f98;margin-right:20px;text-decoration:none;font-size:14px}
.pill{display:inline-flex;align-items:center;height:32px;padding:0 14px;background:#e5e5e6;color:#08090a;border-radius:9999px;text-decoration:none;font-weight:600;font-size:13px}
.ghost{background:rgba(255,255,255,.02);color:#f7f8f8;border:0;padding:8px 14px;border-radius:6px}
h1{font-size:64px;line-height:64px;font-weight:600;letter-spacing:-1.4px;margin:96px 32px 24px}
.hero a.pill{height:40px;padding:0 18px;font-size:15px;margin-left:32px}
</style></head><body><header><strong>Mark</strong><nav><a href="/a">Product</a><a href="/b">Pricing</a></nav><a class="pill" href="/s">Sign up</a></header>
<section class="hero"><h1>Plan the work</h1><a class="pill" href="/start">Start planning</a> <button class="ghost">Docs</button></section>${mockup("#e4f222")}</body></html>`;

/** Dark page with a declared brand variable (coral), white primary CTA and a coral secondary action. */
export const RAYCAST_LIKE = `<!doctype html><html><head><title>R</title><meta name="theme-color" content="#07080a"><style>
:root{--brand:#ff6363;--bg:#07080a}
body{margin:0;background:var(--bg);color:#fff;font:16px/24px system-ui}
header{position:fixed;top:12px;left:120px;right:120px;height:56px;border-radius:28px;background:rgba(255,255,255,.04);display:flex;align-items:center;justify-content:space-between;padding:0 16px}
header a{color:#9c9c9d;font-size:14px;text-decoration:none;margin:0 10px}
.cta{background:rgba(255,255,255,.9);color:#07080a;padding:10px 20px;border-radius:8px;border:0;font-weight:600}
.cta2{background:var(--brand);color:#fff;padding:10px 20px;border-radius:8px;border:0}
h1{font-size:64px;line-height:68px;margin:140px auto 24px;text-align:center;width:800px}
.row{text-align:center}.dot{color:var(--brand)}
</style></head><body><header><strong class="dot">●</strong><nav><a href="/a">Features</a><a href="/b">Pricing</a></nav><a href="/x" style="color:#fff">Sign in</a></header>
<h1>One keystroke</h1><div class="row"><button class="cta">Get it</button> <button class="cta2">Download</button></div></body></html>`;

/** Light page, green 3-D buttons built from <a>, blue secondary, light-green links in a dark-green footer. */
export const DUOLINGO_LIKE = `<!doctype html><html><head><title>D</title><style>
body{margin:0;background:#fff;color:#3c3c3c;font:17px/24px system-ui}
.btn{display:inline-block;padding:14px 24px;border-radius:12px;font-weight:700;text-transform:uppercase;text-decoration:none;letter-spacing:.8px;font-size:15px}
.go{background:#58cc02;color:#fff;border-bottom:4px solid #46a302}
.has{background:#fff;color:#1cb0f6;border:2px solid #e5e5e5;border-bottom-width:4px}
h1{font-size:32px;margin:80px 40px 24px}.panel{background:#ddf4ff;padding:40px;margin:40px}
footer{background:#58cc02;padding:32px}footer a{color:#a5ed6e;margin-right:16px;font-size:14px}
</style></head><body><h1>Small habits</h1><p style="margin:0 40px 24px"><a class="btn go" href="/s">Get started</a> <a class="btn has" href="/h">I have an account</a></p>
<div class="panel">Light panel</div><footer><a href="/1">One</a><a href="/2">Two</a><a href="/3">Three</a><a href="/4">Four</a><a href="/5">Five</a></footer></body></html>`;

/** Light, near-black alpha text, blue CTA, faint alpha overlays that must not become brand. */
export const NOTION_LIKE = `<!doctype html><html><head><title>N</title><style>
body{margin:0;background:#fff;color:rgba(0,0,0,.95);font:16px/24px system-ui}
.cta{background:#0075de;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-weight:600}
.secondary{background:#f6f5f4;color:rgba(0,0,0,.95);border:0;border-radius:8px;padding:10px 18px}
.veil{background:rgba(59,20,0,.05);padding:12px}
h1{font-size:80px;line-height:84px;margin:80px 32px 24px;font-weight:600;letter-spacing:-3px}
a.l{color:#097fe8}
</style></head><body><h1>Write. Plan.</h1><p style="margin:0 32px"><button class="cta">Get Notion free</button> <button class="secondary">Request a demo</button></p>
<div class="veil">overlay tint</div><p style="margin:24px 32px">Read <a class="l" href="/x">the docs</a> and <a class="l" href="/y">guides</a>.</p></body></html>`;

/** Pure black & white, no chromatic colour anywhere. */
export const MONO_PAGE = `<!doctype html><html><head><title>M</title><style>
body{margin:0;background:#fff;color:#000;font:16px/24px Georgia,serif}
header{display:flex;justify-content:space-between;padding:20px 32px;border-bottom:1px solid #000}
.cta{background:#000;color:#fff;padding:12px 24px;border:0;font:600 15px system-ui}
.sec{background:#fff;color:#000;padding:12px 24px;border:1px solid #000;font:600 15px system-ui}
h1{font-size:56px;margin:64px 32px 24px}a{color:#000}
</style></head><body><header><svg width="24" height="24" style="fill:#000"><circle cx="12" cy="12" r="10"/></svg><a href="/a">About</a></header>
<h1>Quiet design</h1><p style="margin:0 32px"><button class="cta">Subscribe</button> <button class="sec">Read more</button></p></body></html>`;

/** Status colours: only elements/variables that NAME a status may claim the role; plain green/red text must not. */
export const STATUS_PAGE = `<!doctype html><html><head><title>S</title><style>
:root{--success:#16a34a}
body{margin:0;background:#fff;color:#111;font:16px system-ui;padding:24px}
.error{color:#dc2626}.pretty-green{color:#15803d}.red-heading{color:#b91c1c}.amber{color:#b45309}
</style></head><body><p class="error">Something failed</p><p class="pretty-green">Decorative green</p><h2 class="red-heading">Red heading</h2><p class="amber">Amber note</p></body></html>`;

/** A conventional SaaS landing page with every section type the engine claims to detect. */
export const COMPOSITION_PAGE = `<!doctype html><html lang="en"><head><title>C</title><style>
*{box-sizing:border-box}body{margin:0;font:16px/24px system-ui;color:#111;background:#fff}
.wrap{max-width:1200px;margin:0 auto;padding:0 24px}
header{position:sticky;top:0;height:64px;background:#fff;border-bottom:1px solid #e5e5e5}
header .wrap{display:flex;align-items:center;height:64px;justify-content:space-between}
header nav{display:flex;gap:24px}header nav a{color:#555;text-decoration:none;font-size:14px}
.btn{display:inline-block;background:#111;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;border:0;font-weight:600}
.btn2{display:inline-block;background:#fff;color:#111;padding:10px 18px;border-radius:8px;text-decoration:none;border:1px solid #ccc}
.hero{padding:120px 0 80px;text-align:center}.hero h1{font-size:60px;line-height:64px;margin:0 auto 24px;max-width:760px}.hero p{max-width:560px;margin:0 auto 32px;color:#555}
.logos{padding:32px 0;background:#fafafa}.logos .wrap{display:flex;justify-content:space-between}.logos svg{width:90px;height:24px}
.feat{padding:96px 0}.feat h2{font-size:36px;text-align:center;margin:0 0 48px}.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
.card{border:1px solid #e5e5e5;border-radius:12px;padding:24px}.card h3{margin:0 0 8px}
.stats{padding:64px 0;background:#111;color:#fff}.stats .wrap{display:flex;justify-content:space-around}.stats b{font-size:48px;display:block}
.pricing{padding:96px 0}.pricing h2{font-size:36px;text-align:center;margin:0 0 40px}.plan{border:1px solid #ddd;border-radius:12px;padding:24px}.price{font-size:40px;font-weight:700}
.faq{padding:80px 0}.cta{padding:96px 0;text-align:center;background:#f5f5f5}.cta h2{font-size:40px;margin:0 0 24px}
footer{background:#111;color:#bbb;padding:48px 0}footer .wrap{display:grid;grid-template-columns:repeat(4,1fr);gap:24px}footer a{display:block;color:#bbb;font-size:14px;margin:6px 0}
@media (max-width:700px){.grid3,footer .wrap{grid-template-columns:1fr}header nav{display:none}.hero h1{font-size:36px;line-height:40px}.hero{padding:64px 0 48px}}
</style></head><body>
<header><div class="wrap"><strong>Mark</strong><nav><a href="/a">Product</a><a href="/b">Pricing</a><a href="/c">Docs</a></nav><a class="btn" href="/s">Sign up</a></div></header>
<section class="hero"><div class="wrap"><h1>Build calmer software</h1><p>A deterministic fixture paragraph that explains a fictional product in two lines of copy.</p><a class="btn" href="/g">Get started</a> <a class="btn2" href="/d">Book a demo</a></div></section>
<section class="logos"><div class="wrap"><svg><rect width="90" height="24"/></svg><svg><rect width="90" height="24"/></svg><svg><rect width="90" height="24"/></svg><svg><rect width="90" height="24"/></svg><svg><rect width="90" height="24"/></svg></div></section>
<section class="feat"><div class="wrap"><h2>Everything you need</h2><div class="grid3"><div class="card"><h3>Alpha</h3><p>Alpha copy for the card.</p></div><div class="card"><h3>Beta</h3><p>Beta copy for the card.</p></div><div class="card"><h3>Gamma</h3><p>Gamma copy for the card.</p></div></div></div></section>
<section class="stats"><div class="wrap"><div><b>99%</b>uptime</div><div><b>120</b>countries</div><div><b>4M</b>users</div></div></section>
<section class="pricing"><div class="wrap"><h2>Pricing</h2><div class="grid3"><div class="plan"><div class="price">$0</div><p>per month</p><a class="btn" href="/p">Start</a></div><div class="plan"><div class="price">$12</div><p>per month</p><a class="btn" href="/p">Start</a></div><div class="plan"><div class="price">$49</div><p>per month</p><a class="btn" href="/p">Start</a></div></div></div></section>
<section class="faq"><div class="wrap"><h2>Questions</h2><details><summary>One?</summary>Answer</details><details><summary>Two?</summary>Answer</details><details><summary>Three?</summary>Answer</details></div></section>
<section class="cta"><div class="wrap"><h2>Ready to start?</h2><a class="btn" href="/g">Get started</a></div></section>
<footer><div class="wrap"><div><a href="/1">One</a><a href="/2">Two</a><a href="/3">Three</a></div><div><a href="/4">Four</a><a href="/5">Five</a><a href="/6">Six</a></div><div><a href="/7">Seven</a><a href="/8">Eight</a></div><div><a href="/9">Nine</a><a href="/10">Ten</a></div></div></footer>
</body></html>`;
