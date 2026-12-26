#!/usr/bin/env node
// Renders scripts/social-preview.html to site/assets/social-preview.png. Needs `npm --prefix site ci`.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(new URL('../site/package.json', import.meta.url))('@playwright/test');
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
await page.goto(new URL('social-preview.html', import.meta.url).href);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: fileURLToPath(new URL('../site/assets/social-preview.png', import.meta.url)) });
await browser.close();
