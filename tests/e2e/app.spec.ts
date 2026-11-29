import { expect, test } from "@playwright/test";

const FIXTURE = "http://fixture.test:4567";

test.describe.configure({ mode: "serial" });

test("home is sparse, has the required copy and a real empty state", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Turn any website into a design system.");
  await expect(page.getByLabel("Website URL")).toBeVisible();
  await expect(page.getByRole("button", { name: /Analyze Website/ })).toBeVisible();
  await expect(page.getByText("Nothing analyzed yet")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Quick Scan/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Deep Scan/ })).toBeVisible();
  await page.getByRole("button", { name: "Analysis settings" }).click();
  await expect(page.getByText("Browser timeout (s)")).toBeVisible();
  await expect(page.getByText(/api key/i)).toHaveCount(0); // no AI settings in v1
});

test("rejects unsafe URLs with a clear message", async ({ page }) => {
  await page.goto("/");
  for (const [url, msg] of [["http://127.0.0.1:4567/light", /blocked \(loopback\)/], ["http://169.254.169.254/latest", /cloud-metadata/], ["file:///etc/passwd", /Only http and https/], ["ftp://example.com", /Only http and https/]] as const) {
    await page.getByLabel("Website URL").fill(url);
    await page.getByRole("button", { name: /Analyze Website/ }).click();
    await expect(page.locator("main p[role=alert]")).toContainText(msg);
  }
});

test("Quick Scan: real progress → results → DESIGN.md → exports", async ({ page, request }) => {
  await page.goto("/");
  await page.getByLabel("Website URL").fill(`${FIXTURE}/light`);
  await page.getByRole("button", { name: /Analyze Website/ }).click();
  await page.waitForURL(/\/analysis\/[0-9a-f-]{36}/);
  const id = page.url().split("/").pop()!;
  await expect(page.getByRole("tablist", { name: "Analysis results" })).toBeVisible({ timeout: 60_000 });

  // Results header + overview from real data
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fixture Light");
  await expect(page.getByText("Quick Scan ·")).toBeVisible();
  await expect(page.getByRole("img", { name: /Screenshot of/ })).toBeVisible();

  await page.getByRole("tab", { name: "Colors" }).click();
  await expect(page.getByText("#3b82f6").first()).toBeVisible();
  await expect(page.getByText("not determined").first()).toBeVisible(); // honest unknowns

  await page.getByRole("tab", { name: "Typography" }).click();
  await expect(page.getByText("Build faster with Fixture").first()).toBeVisible();

  await page.getByRole("tab", { name: "Spacing" }).click();
  await expect(page.getByText("96px").first()).toBeVisible();

  await page.getByRole("tab", { name: "Layout" }).click();
  await expect(page.getByText("Layout analysis was not analyzed")).toBeVisible(); // quick scan says so

  await page.getByRole("tab", { name: "Tokens" }).click();
  await expect(page.getByText("color.brand.primary")).toBeVisible();

  await page.getByRole("tab", { name: "DESIGN.md" }).click();
  await page.getByRole("button", { name: "complete" }).click();
  await expect(page.getByRole("heading", { name: "Color Palette" })).toBeVisible();
  await page.getByRole("button", { name: "Türkçe" }).click();
  await expect(page.getByRole("heading", { name: "Renk Paleti" })).toBeVisible();
  await page.getByRole("button", { name: "raw" }).click();
  await expect(page.locator("pre")).toContainText("# Tasarım Sistemi");

  await page.getByRole("tab", { name: "Export" }).click();
  for (const name of ["DESIGN.md", "DESIGN.compact.md", "DESIGN.complete.md", "design-tokens.json", "variables.css", "tailwind.css", "components.md", "component-recipes.md", "component-recipes.json", "composition.json", "blueprint.md", "typography.md", "motion.md", "responsive.md", "analysis.json", "ai-instructions.md"]) {
    const res = await request.get(`/api/analyses/${id}/files/${name}?download=1`);
    expect(res.status(), name).toBe(200);
    expect(res.headers()["content-disposition"]).toContain(name);
  }
  const css = await (await request.get(`/api/analyses/${id}/files/tailwind.css`)).text();
  expect(css).toContain('@import "tailwindcss"');
  const zip = await request.get(`/api/analyses/${id}/zip`);
  expect(zip.headers()["content-type"]).toBe("application/zip");
  expect((await zip.body()).subarray(0, 2).toString()).toBe("PK");

  // security: path traversal on screenshots, bad file names, cross-origin writes
  expect((await request.get(`/api/analyses/${id}/screenshots/..%2F..%2Fdesignna.sqlite`)).status()).toBe(404);
  expect((await request.get(`/api/analyses/${id}/screenshots/%2e%2e/%2e%2e/designdna.sqlite`)).status()).toBe(404);
  expect((await request.get(`/api/analyses/${id}/files/..%2Fsecrets`)).status()).toBe(404);
  expect((await request.post("/api/analyses", { headers: { origin: "http://evil.example" }, data: { url: `${FIXTURE}/light` } })).status()).toBe(403);
});

test("Playground: live token editing, unsafe values rejected, edits saved separately", async ({ page }) => {
  await page.goto("/library");
  await page.getByRole("link", { name: "Open" }).first().click();
  await page.waitForURL(/\/analysis\//);
  await page.getByRole("link", { name: "Playground" }).click();
  const signUp = page.getByTestId("playground-preview").getByText("Sign up");
  await expect(signUp).toBeVisible();
  const before = await signUp.evaluate((el) => getComputedStyle(el).backgroundColor);
  const input = page.getByLabel("color.brand.primary", { exact: true });
  await input.fill("#e11d48");
  await expect.poll(() => signUp.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(225, 29, 72)");
  await input.fill("url(http://evil.test/x)");
  await expect(page.getByText("Not a valid color value")).toBeVisible();
  await expect(signUp).toHaveCSS("background-color", "rgb(225, 29, 72)"); // unsafe edit ignored
  await input.fill("#e11d48");
  await page.getByRole("button", { name: "Save edits" }).click();
  await expect(page.getByRole("status")).toContainText("original analysis is untouched");
  await page.reload();
  await expect(page.getByTestId("playground-preview").getByText("Sign up")).toHaveCSS("background-color", "rgb(225, 29, 72)");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByTestId("playground-preview").getByText("Sign up")).toHaveCSS("background-color", before);
});

test("Cancel a running analysis", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Website URL").fill(`${FIXTURE}/slow`);
  await page.getByRole("button", { name: /Analyze Website/ }).click();
  await expect(page.getByRole("progressbar", { name: "Analysis progress" })).toBeVisible();
  await page.getByRole("button", { name: /Cancel analysis/ }).click();
  await expect(page.getByRole("heading", { name: "Analysis cancelled" })).toBeVisible({ timeout: 20_000 });
});

test("Deep Scan renders every tab with real data", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: /Deep Scan/ }).click();
  await page.getByLabel("Website URL").fill(`${FIXTURE}/components`);
  await page.getByRole("button", { name: /Analyze Website/ }).click();
  await expect(page.getByRole("tablist", { name: "Analysis results" })).toBeVisible({ timeout: 90_000 });
  for (const [tab, text] of [["Layout", "sidebar-layout"], ["Components", "primary-button"], ["Effects", "Shadows"], ["Motion", "Duration tokens"], ["Responsive", "Viewports"]] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
  }
  await expect(page.getByText("laptop").first()).toBeVisible();
});

test("Phase 9: composition, semantic colours, recipes, profiles and reference sheet", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: /Deep Scan/ }).click();
  await page.getByLabel("Website URL").fill(`${FIXTURE}/landing`);
  await page.getByRole("button", { name: /Analyze Website/ }).click();
  await expect(page.getByRole("tablist", { name: "Analysis results" })).toBeVisible({ timeout: 120_000 });
  const id = page.url().split("/").pop()!;
  await page.getByRole("tab", { name: "Composition" }).click();
  await expect(page.getByLabel("Section order")).toContainText("feature-grid");
  await expect(page.getByLabel("Section order")).toContainText("pricing");
  await expect(page.getByText("Header & navigation")).toBeVisible();
  await expect(page.getByText("3-column layout becomes a single column").first()).toBeVisible();
  await expect(page.getByText("Mobile device emulation").first()).toBeVisible();
  await page.getByRole("tab", { name: "Colors" }).click();
  await expect(page.getByText("Semantic colors (V2)")).toBeVisible();
  await expect(page.getByText("color.action.primary.background").first().or(page.getByText("action.primary.background").first())).toBeVisible();
  await page.getByRole("tab", { name: "Components" }).click();
  await expect(page.getByText("Component recipes")).toBeVisible();
  await page.getByRole("tab", { name: "DESIGN.md" }).click();
  for (const p of ["compact", "standard", "complete"]) await expect(page.getByRole("button", { name: new RegExp(`^${p}`) })).toContainText("tok");
  await expect(page.getByRole("heading", { name: "Decision brief" })).toBeVisible();
  await page.getByRole("button", { name: /^compact/ }).click();
  await expect(page.getByRole("heading", { name: "Essentials" })).toBeVisible();
  await page.getByRole("tab", { name: "Reference" }).click();
  await expect(page.locator("iframe[title='Design reference sheet']")).toBeVisible();
  const html = await request.get(`/api/analyses/${id}/reference?format=html`);
  expect(html.headers()["content-security-policy"]).toContain("default-src 'none'");
  expect(await html.text()).not.toMatch(/<script/i);
  const png = await request.get(`/api/analyses/${id}/reference`);
  expect(png.headers()["content-type"]).toBe("image/png"); expect((await png.body()).subarray(1, 4).toString()).toBe("PNG");
  const zip = await request.get(`/api/analyses/${id}/zip`); expect((await zip.body()).length).toBeGreaterThan(20000);
});

test("Library lists, re-analyzes and deletes", async ({ page }) => {
  await page.goto("/library");
  await expect(page.getByRole("listitem").filter({ hasText: "Fixture Light" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "cancelled" })).toBeVisible();
  const count = await page.getByRole("listitem").count();
  await page.getByRole("listitem").filter({ hasText: "cancelled" }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(count - 1);
});

test("Settings persist and theme flips", async ({ page }) => {
  await page.goto("/settings");
  await page.locator("label", { hasText: "Theme" }).locator("select").selectOption("light");
  await page.getByLabel("Export language").selectOption("tr");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByLabel("Export language")).toHaveValue("tr");
  await expect(page.getByText("no AI calls", { exact: false })).toBeVisible();
  await expect(page.getByText(/no ai calls/i)).toBeVisible();
});
