import { readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// These pages run on an in-memory stand-in for window.RustFrame. They test the frontend,
// not the native runtime: scripts/verify_html_apps.mjs and package smoke tests cover that.
const root = fileURLToPath(new URL("../..", import.meta.url));
const bridge = readFileSync(join(root, "site/playground-bridge.js"), "utf8");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp" };

const TEMPLATES = {
  "daybreak-notes": { fields: { "note-title": "Keyboard letter", "note-body": "Written without a mouse." }, save: "save-note", required: "note-title" },
  "prism-gallery": { fields: { "title-input": "Keyboard still", "collection-input": "Tests", "format-input": "Poster", "usage-input": "Launch page" }, save: "save-asset-button", required: "title-input" },
  "meridian-inventory": { fields: { "name-input": "Keyboard tray", "sku-input": "KEY-001", "location-input": "Aisle 9", "category-input": "Desk", "supplier-input": "Nova Supply", "quantity-input": "4", "reorder-input": "2" }, save: "save-item-button", required: "name-input" },
  "dispatch-room": { fields: { "incident-title": "Keyboard incident", "incident-service": "Payments", "incident-owner": "Nadia", "incident-due-on": "2026-12-30", "incident-summary": "Opened by keyboard." }, save: "save-incident-button", required: "incident-title" },
};

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Desktop apps are tested at their declared window size");
});

async function open(page, directory, file, prepare) {
  await page.route("**/app-under-test/**", route => {
    const name = new URL(route.request().url()).pathname.split("/app-under-test/")[1];
    let body = readFileSync(join(directory, name));
    if (name === file) body = body.toString().replace("<head>", () => `<head>${prepare}<script>${bridge}</script>`);
    return route.fulfill({ body, contentType: types[extname(name)] ?? "application/octet-stream" });
  });
  await page.goto(`/app-under-test/${file}`);
}

async function expectAccessible(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter(({ impact }) => ["serious", "critical"].includes(impact)).map(({ id, nodes }) => `${id}: ${nodes.slice(0, 4).map(node => node.target.join(" ") + " " + (node.any[0]?.message ?? "")).join(" | ")}`)).toEqual([]);
}

async function tabTo(page, id) {
  for (let step = 0; step < 60; step += 1) {
    if (await page.evaluate(target => document.activeElement?.id === target, id)) {
      const visible = await page.evaluate(() => { const style = getComputedStyle(document.activeElement); return style.outlineStyle !== "none" || style.boxShadow !== "none"; });
      expect(visible, `#${id} shows its focus`).toBe(true);
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error(`#${id} cannot be reached with Tab`);
}

for (const [name, journey] of Object.entries(TEMPLATES)) {
  test(`${name}: keyboard journey and accessibility`, async ({ page }) => {
    const directory = join(root, "apps", name);
    const read = file => JSON.parse(readFileSync(join(directory, file), "utf8"));
    const { width, height } = read("rustframe.json").windows?.[0] ?? read(".rustframe/template.json").screenshot;
    await page.setViewportSize({ width, height });
    const rows = readdirSync(join(directory, "data/seeds")).flatMap(file => read(`data/seeds/${file}`).entries);
    const manifest = JSON.stringify({ id: name, database: read("data/schema.json") });
    await open(page, directory, "index.html", `<script type="application/rustframe+json">${manifest}</script>`);
    await page.evaluate(async entries => { for (const { table, rows } of entries) for (const row of rows) await window.RustFrame.db.insert(table, row); }, rows);

    await tabTo(page, journey.save);
    await page.keyboard.press("Enter");
    await expect(page.locator(`#${journey.required}`), "an empty form explains itself on the field").toHaveAttribute("aria-invalid", "true");
    await expect(page.locator(`#${journey.required}`)).toBeFocused();

    for (const [id, value] of Object.entries(journey.fields)) {
      await tabTo(page, id);
      await page.keyboard.type(value);
    }
    await tabTo(page, journey.save);
    await page.keyboard.press("Enter");
    await expect(page.getByText(Object.values(journey.fields)[0]).first()).toBeVisible();
    await expectAccessible(page);
  });
}

for (const file of readdirSync(join(root, "examples/html")).filter(name => name.endsWith(".html"))) {
  test(`${file}: accessible when empty and in use`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const directory = join(root, "examples/html");
    const manifest = JSON.parse(readFileSync(join(directory, file), "utf8").match(/rustframe\+json">([\s\S]*?)<\/script>/)[1]);
    await page.setViewportSize({ width: manifest.width, height: manifest.height });
    await open(page, directory, file, "");
    await expectAccessible(page);

    const sample = page.locator("#sample, #seed").first();
    if (await sample.isVisible()) await sample.click();
    else await page.evaluate(async tables => {
      const today = new Date(), day = today.toISOString().slice(0, 10);
      for (const { name } of tables) {
        if (name === "entries") await db.insert(name, { project: "Harbor site", start: today - 36e5, stop: +today });
        if (name === "spending") await db.insert(name, { day, cents: 1250, place: "Kiosk", category: "Coffee" });
      }
      await refresh();
    }, manifest.database?.tables ?? []);
    await page.waitForTimeout(400);
    await expectAccessible(page);
    expect(errors).toEqual([]);
  });
}
