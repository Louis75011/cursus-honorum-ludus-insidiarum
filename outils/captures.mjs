#!/usr/bin/env node
/*
 * Takes the nine showcase pictures (1280x720) of the game in an invisible, silent Chromium.
 * Usage: node outils/captures.mjs <dossier-de-sortie>
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] || '/tmp/cursus-photos';
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = 'http://localhost:' + server.address().port + '/';
const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({ executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.addInitScript(() => {
  localStorage.setItem('salle_guide_cursus-honorum', JSON.stringify({ main: 1, hub: 1, match: 1 }));
  localStorage.setItem('cursus_honorum_save', JSON.stringify({ done: [true, true, false, false, false, false], wonSix: false }));
});
await page.goto(base + '?nointro');
await page.waitForFunction(() => window.__cursus);
const snap = async (n) => { await page.waitForTimeout(350); await page.screenshot({ path: path.join(outDir, n + '.png') }); console.log('capture', n); };

// 1. title
await page.evaluate(() => window.__cursus.go('titre')); await snap(1);

// 2. the tree, two walkers
await page.evaluate(() => { window.__cursus.setSetup({ n: 2, slots: ['clavier', 'clavier2', 'ia', 'ia'] }); window.__cursus.go('hub'); });
await page.waitForTimeout(200);
await page.evaluate(() => { const h = window.__cursus.hub(); h.avatars[0].p.x = 330; h.avatars[0].p.y = 16 * 30 - 40; h.avatars[1].p.x = 400; h.avatars[1].p.y = 16 * 30 - 40; });
await snap(2);

// Match helper: 4 AIs run fast up to the wanted state, then two seats become "human" for the labels
async function reach(level, ai, round, phase, humans = 2) {
  await page.evaluate(({ level, ai, round, phase }) => {
    const c = window.__cursus;
    c.setSetup({ n: 4, slots: ['ia', 'ia', 'ia', 'ia'], target: 12 });
    c.save.setup.slots = ['ia', 'ia', 'ia', 'ia'];
    c.setAi(ai); c.startMatch(level);
    const p = c.partie; p.budgetMs = Infinity;
    let guard = 0;
    while (!(p.round >= round && p.phase === phase) && p.phase !== 'fin' && guard++ < 60 * 60 * 6) c.fastForward(1);
    c.freeze(true);
  }, { level, ai, round, phase });
  await page.evaluate((h) => { window.__cursus.partie.slots.forEach((s, i) => { s.human = i < h; }); }, humans);
}

// 3. the cards (round 4, objects already piled up)
await reach(0, 'normal', 4, 'cartes'); await snap(3);
// 4. placing
await reach(1, 'normal', 3, 'pose'); await page.waitForTimeout(100);
await page.evaluate(() => { const p = window.__cursus.partie; p.budgetMs = Infinity; window.__cursus.freeze(false); window.__cursus.fastForward(20); window.__cursus.freeze(true); });
await snap(4);
// 5. racing at the Colisee
await reach(3, 'normal', 3, 'course');
await page.evaluate(() => { const c = window.__cursus; c.freeze(false); c.fastForward(150 + 170); c.freeze(true); });
await snap(5);
// 6. result of a round
await reach(2, 'normal', 3, 'bilan');
await page.evaluate(() => {
  const c = window.__cursus, p = c.partie; p.budgetMs = Infinity;
  let guard = 0;
  while (!(p.phase === 'bilan' && p.slots.some((s) => s.gain > 0) && p.round >= 4) && p.round < 14 && guard++ < 60 * 3000) c.fastForward(1);
  c.freeze(true);
});
await snap(6);
// 7. wardrobe
await page.evaluate(() => { window.__cursus.freeze(false); window.__cursus.go('vestiaire'); });
await page.evaluate(() => { const s = window.__cursus.save; s.looks[0].perso = 2; s.looks[0].tunique = 4; s.looks[0].tete = 2; s.looks[0].acc = 1; });
await snap(7);
// 8. level 6, the Cursus
await page.evaluate(() => { window.__cursus.freeze(false); });
await reach(5, 'difficile', 2, 'course');
await page.evaluate(() => { const c = window.__cursus; c.freeze(false); c.fastForward(150 + 130); c.freeze(true); });
await snap(8);
// 9. game setup
await page.evaluate(() => { window.__cursus.freeze(false); window.__cursus.setSetup({ n: 4, slots: ['clavier', 'clavier2', 'manette1', 'ia'], teams: true }); window.__cursus.go('config'); });
await snap(9);

// share picture: the title without its menu, heroes enlarged (cropped to 1200x630 afterwards)
await page.evaluate(() => { window.__banner = true; window.__cursus.go('titre'); document.querySelectorAll('button').forEach((b) => { b.style.display = 'none'; }); });
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(outDir, 'banniere.png') }); console.log('capture banniere');

await browser.close(); server.close();
console.log('fini');
