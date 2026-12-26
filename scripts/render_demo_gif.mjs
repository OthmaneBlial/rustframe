#!/usr/bin/env node
// Builds docs/launch/media/demo.gif from the recording made by the "Product media" workflow.
// Usage: node scripts/render_demo_gif.mjs demo.mov typing asking opening
// The three times, in seconds, say when typing starts, the sheet shows, and the app shows.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [source, ...times] = process.argv.slice(2);
const [typing, asking, opening] = times.map(Number);
if (!source || ![typing, asking, opening].every(Number.isFinite)) throw new Error('usage: render_demo_gif.mjs demo.mov typing asking opening');
const media = fileURLToPath(new URL('../docs/launch/media/', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'rustframe-video-'));
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });

// screencapture stores a frame only when the screen changes, so give it a steady rate before cutting.
const recording = join(work, 'steady.mp4');
ffmpeg('-i', source, '-vf', 'fps=30', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', recording);

const cut = (from, seconds) => `[0:v]trim=${from}:${from + seconds},setpts=PTS-STARTPTS`;
ffmpeg('-i', recording, '-filter_complex', `${cut(typing, 2.8)}[a];${cut(asking, 3.4)}[b];${cut(opening, 4)}[c];[a][b][c]concat=n=3:v=1,fps=12,scale=860:-1:flags=lanczos,split[x][y];[x]palettegen=max_colors=96:stats_mode=diff[p];[y][p]paletteuse=dither=none`, join(media, 'demo.gif'));
