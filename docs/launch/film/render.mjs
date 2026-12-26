#!/usr/bin/env node
// Draws the film frame by frame. Usage: node render.mjs WORK [seconds to look at...]
// WORK holds shots/ (capture.mjs), three.module.js and three.core.js. Without seconds it writes WORK/picture.mp4.
import { spawn } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), root = join(here, '../../..');
const work = resolve(process.argv[2]), looks = process.argv.slice(3).map(Number);
const { chromium } = createRequire(join(root, 'site/package.json'))('@playwright/test');
for (const file of ['film.html', 'film.js']) copyFileSync(join(here, file), join(work, file));
copyFileSync(join(root, 'examples/html/pocket.html'), join(work, 'pocket.html'));
cpSync(join(root, 'site/assets/fonts'), join(work, 'fonts'), { recursive: true });
for (const name of ['prism-gallery', 'dispatch-room', 'daybreak-notes', 'meridian-inventory']) copyFileSync(join(root, `site/assets/screenshots/${name}.webp`), join(work, `shots/${name}.webp`));

const types = { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  try { const body = readFileSync(join(work, path)); response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' }).end(body); } catch { if (path !== '/favicon.ico') console.log('missing', path); response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('console', message => ['error', 'warning'].includes(message.type()) && console.log(message.text().slice(0, 400)));
page.on('pageerror', error => console.log('ERROR', error.message));
await page.goto(`http://127.0.0.1:${server.address().port}/film.html?samples=${process.env.SAMPLES ?? 8}`);
await page.waitForFunction(() => window.film, null, { timeout: 60_000 });
const { LENGTH, FPS, SOUNDS, VOICE } = await page.evaluate(() => window.film);
writeFileSync(join(work, 'sounds.json'), JSON.stringify({ LENGTH, VOICE, SOUNDS }));
const frame = async t => { await page.evaluate(second => window.seek(second), t); return page.screenshot({ type: 'jpeg', quality: 96 }); };

if (looks.length) {
  mkdirSync(join(work, 'looks'), { recursive: true });
  for (const [index, t] of looks.entries()) writeFileSync(join(work, `looks/${String(index).padStart(3, '0')}.jpg`), await frame(t));
} else {
  const encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '15', '-preset', 'medium', '-pix_fmt', 'yuv420p', join(work, 'picture.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = new Promise(done => encoder.on('close', done));
  for (let index = 0; index < LENGTH * FPS; index += 1) {
    if (!encoder.stdin.write(await frame(index / FPS))) await new Promise(done => encoder.stdin.once('drain', done));
    if (index % 300 === 0) console.log(`${index / FPS} s`);
  }
  encoder.stdin.end();
  await closed;
}
await browser.close();
server.close();
