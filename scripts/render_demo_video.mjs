#!/usr/bin/env node
// Builds docs/launch/media/demo.mp4 and demo.gif from the recording made by the "Product media" workflow.
// Usage: node scripts/render_demo_video.mjs demo.mov typing asking opening
// The three times, in seconds, say when typing starts, the sheet shows, and the app shows.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [source, ...times] = process.argv.slice(2);
const [typing, asking, opening] = times.map(Number);
if (!source || ![typing, asking, opening].every(Number.isFinite)) throw new Error('usage: render_demo_video.mjs demo.mov typing asking opening');
const { chromium } = createRequire(new URL('../site/package.json', import.meta.url))('@playwright/test');
const media = fileURLToPath(new URL('../docs/launch/media/', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'rustframe-video-'));
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });

// screencapture stores a frame only when the screen changes, so give it a steady rate before cutting.
const recording = join(work, 'steady.mp4');
ffmpeg('-i', source, '-vf', 'fps=30', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', recording);

// Scene, seconds, and where its part of the recording starts.
const scenes = [
  ['title', 2.6], ['type', 2.8, typing], ['ask', 4, asking], ['open', 4.5, opening],
  ['marginalia', 2.8], ['pocket', 2.8], ['daylog', 2.8], ['bundle', 3.6], ['end', 3],
];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const parts = [];
for (const [index, [scene, seconds, from]] of scenes.entries()) {
  const plate = join(work, `${scene}.png`);
  await page.goto(`${new URL('demo-video.html', import.meta.url).href}#${scene}`);
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(image => image.decode())]));
  await page.screenshot({ path: plate });
  const part = join(work, `${index}.mp4`);
  const video = from === undefined ? [] : ['-ss', String(from), '-t', String(seconds), '-i', recording];
  const filter = from === undefined ? '[0:v]null[v]' : '[1:v]scale=1216:912:flags=lanczos,setsar=1[r];[0:v][r]overlay=608:84:eof_action=repeat[v]';
  ffmpeg('-loop', '1', '-framerate', '30', '-t', String(seconds), '-i', plate, ...video, '-filter_complex', filter, '-map', '[v]', '-r', '30', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', part);
  parts.push(part);
}
await browser.close();
ffmpeg(...parts.flatMap(part => ['-i', part]), '-filter_complex', `${parts.map((_, index) => `[${index}:v]`).join('')}concat=n=${parts.length}:v=1[v]`, '-map', '[v]', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(media, 'demo.mp4'));

const cut = (from, seconds) => `[0:v]trim=${from}:${from + seconds},setpts=PTS-STARTPTS`;
ffmpeg('-i', recording, '-filter_complex', `${cut(typing, 2.8)}[a];${cut(asking, 3.4)}[b];${cut(opening, 4)}[c];[a][b][c]concat=n=3:v=1,fps=12,scale=860:-1:flags=lanczos,split[x][y];[x]palettegen=max_colors=96:stats_mode=diff[p];[y][p]paletteuse=dither=none`, join(media, 'demo.gif'));
