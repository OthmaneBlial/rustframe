#!/usr/bin/env node
// Photographs the real example apps, one picture per state, for the launch film.
// The apps run in Chrome on the playground's in-memory stand-in, so typing can be stepped exactly.
// Usage: node docs/launch/film/capture.mjs OUTPUT_DIRECTORY [SHEET_HTML]
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const { chromium } = createRequire(join(root, 'site/package.json'))('@playwright/test');
const out = resolve(process.argv[2] ?? 'film-shots');
mkdirSync(out, { recursive: true });
const bridge = readFileSync(join(root, 'site/playground-bridge.js'), 'utf8');
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });

async function open(name, now = '2026-12-26T10:00:00') {
  const page = await browser.newPage({ viewport: { width: 1024, height: 642 }, deviceScaleFactor: 2 });
  await page.clock.install({ time: new Date(now) });
  const html = readFileSync(join(root, `examples/html/${name}.html`), 'utf8').replace('<head>', () => `<head><script>${bridge}</script>`);
  await page.route('http://film.test/', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('http://film.test/');
  await page.clock.runFor(400);
  let count = 0;
  page.shot = async () => page.screenshot({ path: join(out, `${name}-${String(count++).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 93 });
  page.type = async (selector, text) => {
    await page.focus(selector);
    for (const letter of text) { await page.keyboard.type(letter); await page.clock.runFor(50); await page.shot(); }
  };
  return page;
}
const seed = "for (const [date, cents, place, category] of [[2, 6240, 'Market hall', 'Groceries'], [3, 320, 'Kiosk', 'Coffee'], [5, 1850, 'Cinema Rex', 'Going out'], [8, 4785, 'Market hall', 'Groceries'], [9, 340, 'Kiosk', 'Coffee'], [12, 7900, 'Rail pass', 'Transport'], [14, 2600, 'Bistro Nord', 'Going out'], [17, 5520, 'Market hall', 'Groceries'], [21, 9400, 'Gifts', 'Family'], [24, 3850, 'Bakery', 'Groceries']]) await db.insert('spending', { day: month + '-' + String(date).padStart(2, '0'), cents, place, category }); await db.insert('limits', { category: 'Groceries', cents: 20000 }); await db.insert('limits', { category: 'Going out', cents: 8000 }); await refresh();";
const evaluate = (page, code) => page.evaluate(`(async () => { ${code} })()`);

const pocket = await open('pocket');
await pocket.shot();                                      // 00 empty
await pocket.type('[name=amount]', '62.40');              // 01-05
await pocket.type('[name=place]', 'Market');              // 06-11
await pocket.fill('#add [name=category]', 'Groceries');
await pocket.shot();                                      // 12
await pocket.keyboard.press('Enter');
await pocket.clock.runFor(300);
await pocket.shot();                                      // 13 saved
await evaluate(pocket, seed);
await pocket.evaluate(() => document.activeElement.blur());
await pocket.clock.runFor(300);
await pocket.shot();                                      // 14 a month later

const daylog = await open('daylog', '2026-12-26T16:20:00');
await evaluate(daylog, "const start = midnight(Date.now(), 0); for (const [project, note, from, to] of [['Harbor site', 'Navigation copy', 8.5, 10.2], ['Email', '', 10.2, 10.6], ['Harbor site', 'Review with Ana', 11, 12.4], ['Bookkeeping', 'Q4 invoices', 13.5, 15]]) await db.insert('entries', { project, note, start: start + from * 36e5, stop: start + to * 36e5 }); await refresh();");
await daylog.fill('#project', 'Harbor site');
await daylog.shot();                                      // 00
await daylog.keyboard.press('Enter');
for (let step = 0; step < 12; step += 1) { await daylog.clock.runFor(7 * 60_000); await daylog.shot(); } // seven minutes a picture

const recall = await open('recall');
await evaluate(recall, 'await seed();');
await recall.clock.runFor(400);
for (let card = 0; card < 2; card += 1) {
  await recall.shot();
  await evaluate(recall, 'turn();');
  for (const wait of [60, 500]) { await new Promise(done => setTimeout(done, wait)); await recall.shot(); }
  await recall.locator('#bar button').nth(1).click();
  await recall.clock.runFor(800);
}

const sift = await open('sift');
await sift.click('#sample');
await sift.clock.runFor(600);
await sift.shot();                                        // 00
await sift.type('#query', 'amount>300');                  // 01-10
await sift.clock.runFor(600);
await sift.shot();
await evaluate(sift, "document.getElementById('by').value = '2'; drawGroups();");
await sift.shot();                                        // 12

const marginalia = await open('marginalia');
await marginalia.shot();
await marginalia.click('#sample');
await marginalia.clock.runFor(600);
await evaluate(marginalia, "for (const [quote, body] of [['A line without a reason is only decoration.', 'True of code comments too.'], ['The margin is there for the argument', 'Adler said this in 1940. Check.']]) notes.push(await db.insert('notes', { document: current.uri, quote, body })); drawPage();");
await marginalia.shot();

// The permission sheet, exactly as the program renders it: pass the HTML it produced as the second argument.
if (process.argv[3]) {
  const sheet = await browser.newPage({ viewport: { width: 520, height: 640 }, deviceScaleFactor: 3 });
  await sheet.setContent(readFileSync(process.argv[3], 'utf8'));
  await sheet.screenshot({ path: join(out, 'sheet.jpg'), type: 'jpeg', quality: 95 });
}
await browser.close();
