#!/usr/bin/env node
/*
 * Browser check in an invisible, silent Chromium (Playwright): every screen, a played match, a simulated pad,
 * no console error. Usage: node outils/controle.mjs [dossier-des-captures] [--shots]
 * The Playwright package and browser are those of ~/outils/arx-playwright.
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/tmp/cursus-captures';
const shots = process.argv.includes('--shots');
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = 'http://localhost:' + server.address().port + '/';

const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({
  executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--mute-audio']
});
const errors = [];
let failed = 0;
const check = (ok, msg) => { console.log((ok ? '  ok     ' : '  ECHEC  ') + msg); if (!ok) failed++; };

async function open(viewport, init) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  if (!viewport.guides) await page.addInitScript(() => { try { localStorage.setItem('salle_guide_cursus-honorum', JSON.stringify({ main: 1, hub: 1, match: 1 })); } catch (e) { /* none */ } });
  if (init) await page.addInitScript(init);
  await page.goto(base);
  await page.waitForFunction(() => window.__cursus);
  return { ctx, page };
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(outDir, name + '.png') }); };
const key = async (page, k, ms = 60) => { await page.keyboard.down(k); await page.waitForTimeout(ms); await page.keyboard.up(k); await page.waitForTimeout(40); };

// A fake pad driven by window.__pad, to try the gamepad without hardware
const padInit = () => {
  window.__pad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [{ connected: true, index: 0, id: 'Pad simulee', mapping: 'standard', buttons: window.__pad.buttons, axes: window.__pad.axes }];
};

console.log('== Bulles du guide (première visite) ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720, guides: true });
  await page.evaluate(() => window.__cursus.go('hub'));
  await page.waitForTimeout(500);
  check(await page.evaluate(() => window.Salle.isOpen()), 'la bulle du guide s’ouvre à la première visite de l’arbre');
  await shot(page, 'guide');
  // The scene must stay visible behind the bubble (it once stayed black while the game was held).
  await page.waitForTimeout(500);
  const colours = await page.evaluate(() => {
    const c = document.querySelector('canvas'), x = c.getContext('2d');
    const seen = new Set();
    for (let i = 0; i < 400; i++) { const d = x.getImageData(Math.floor(Math.random() * c.width), Math.floor(Math.random() * c.height), 1, 1).data; seen.add(d[0] + ',' + d[1] + ',' + d[2]); }
    return seen.size;
  });
  check(colours > 12, 'l’image reste visible derrière la bulle du guide (' + colours + ' couleurs)');
  await ctx.close();
}

console.log('== Décompte des portails ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 });
  await page.evaluate(() => { window.__cursus.setSetup({ n: 2, slots: ['clavier', 'clavier2', 'ia', 'ia'] }); window.__cursus.go('hub'); });
  await page.waitForTimeout(300);
  const put = (avatar, letter) => page.evaluate(([k, l]) => {
    const g = window.Cursus.HUB.grid, T = 30;
    for (let cy = 0; cy < g.length; cy++) for (let cx = 0; cx < g[cy].length; cx++) {
      if (g[cy][cx] === l) { const p = window.__cursus.hub().avatars[k].p; p.x = cx * T + 6; p.y = cy * T - p.h - 0.01; p.vx = 0; p.vy = 0; return true; }
    }
    return false;
  }, [avatar, letter]);
  const state = () => page.evaluate(() => ({ screen: window.__cursus.screen, cd: window.__cursus.hub() && window.__cursus.hub().countdown, enter: window.__cursus.hub() && window.__cursus.hub().enter }));
  const names = await page.evaluate(() => Object.keys(window.Cursus.HUB.pads));
  check(await put(0, names[0]), 'joueur 1 posé sur un portail');
  await page.evaluate(() => window.__cursus.fastForward(30));
  let s = await state();
  check(s.cd !== null && s.screen === 'hub', 'le décompte démarre au premier contact, sans lancer le niveau');
  await page.evaluate(() => window.__cursus.fastForward(100));
  s = await state();
  check(s.screen === 'hub' && !s.enter, 'après environ 2 s, rien n’est encore lancé');
  // Leaving cancels it
  await page.evaluate(() => { const p = window.__cursus.hub().avatars[0].p; p.y -= 80; p.vy = 0; });
  await page.evaluate(() => window.__cursus.fastForward(3));
  s = await state();
  check(s.cd === null, 'quitter le portail annule le décompte');
  // Two players on two different portals: one of them is chosen after 3 s
  await put(0, names[0]); await put(1, names[1]);
  await page.evaluate(() => window.__cursus.fastForward(185));
  s = await state();
  check(s.enter !== null || s.screen === 'partie', 'à deux sur deux portails, un niveau est tiré au sort après 3 s');
  await ctx.close();
}

console.log('== Écrans ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 });
  check((await page.evaluate(() => window.__cursus.screen)) === 'titre', 'l’écran titre s’affiche');
  await shot(page, 'titre');
  for (const s of ['config', 'vestiaire', 'hub']) {
    await page.evaluate((n) => window.__cursus.go(n), s);
    await page.waitForTimeout(400);
    check((await page.evaluate(() => window.__cursus.screen)) === s, 'écran ' + s);
    await shot(page, s);
  }
  // Jump onto the first portal of the hub with the keyboard? The hub is checked by simulation; here just walk a bit.
  await page.keyboard.down('KeyD'); await page.waitForTimeout(500); await page.keyboard.up('KeyD');
  const hx0 = await page.evaluate(() => window.__cursus.hub().avatars[0].p.x);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(500); await page.keyboard.up('KeyD');
  check(await page.evaluate((x0) => window.__cursus.hub().avatars[0].p.x > x0 + 20, hx0), 'le personnage avance dans l’arbre');
  await ctx.close();
}

console.log('== Une manche au clavier ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 });
  await page.evaluate(() => { window.__cursus.setSetup({ n: 3, slots: ['clavier', 'ia', 'ia', 'ia'], target: 3, perTurn: 1 }); window.__cursus.setAi('normal'); window.__cursus.startMatch(0); });
  await page.waitForTimeout(300);
  // Close the first-time bubbles, if they show
  for (let i = 0; i < 6; i++) { const open = await page.evaluate(() => window.Salle.isOpen()); if (!open) break; await key(page, 'Escape'); await page.waitForTimeout(100); }
  check(await page.evaluate(() => window.__cursus.partie.phase) === 'cartes', 'phase cartes');
  await shot(page, 'cartes');
  await key(page, 'ArrowRight'); await key(page, 'Space');
  await page.waitForFunction(() => window.__cursus.partie.phase === 'pose', null, { timeout: 15000 });
  check(true, 'phase pose atteinte après les choix');
  for (let i = 0; i < 4; i++) await key(page, 'KeyA');
  await key(page, 'KeyG');
  await shot(page, 'pose');
  await key(page, 'Space');
  await page.waitForFunction(() => window.__cursus.partie.phase === 'course', null, { timeout: 30000 });
  check(true, 'phase course atteinte');
  await page.waitForTimeout(3000);
  await shot(page, 'course');
  check((await page.evaluate(() => window.__cursus.partie.objects.length)) >= 3, 'les objets posés sont dans le niveau');
  // run with the keyboard
  await page.keyboard.down('KeyD'); await page.keyboard.down('Space'); await page.waitForTimeout(1200); await page.keyboard.up('Space'); await page.keyboard.up('KeyD');
  check(await page.evaluate(() => window.__cursus.partie.slots[0].p.x > 80), 'le joueur 1 se déplace');
  await page.waitForFunction(() => window.__cursus.partie.phase === 'bilan', null, { timeout: 60000 });
  await shot(page, 'bilan');
  check(true, 'phase bilan atteinte');
  await ctx.close();
}

console.log('== Parties entières avec IA (accéléré) ==');
for (const lvl of [0, 3, 5]) {
  const { ctx, page } = await open({ width: 960, height: 540 });
  const r = await page.evaluate((l) => {
    const c = window.__cursus;
    c.setSetup({ n: 4, slots: ['ia', 'ia', 'ia', 'ia'], target: 3, perTurn: 1 });
    c.save.setup.slots[0] = 'ia';
    c.setAi(['facile', 'normal', 'difficile'][l % 3]);
    c.startMatch(l);
    const p = c.partie;
    p.budgetMs = Infinity;
    let frames = 0;
    const t0 = Date.now();
    while (p.phase !== 'fin' && p.round <= 30 && Date.now() - t0 < 70000) { p.tick([]); frames++; p.drainEvents(); }
    return { phase: p.phase, rounds: p.round, scores: p.teamScore.slice(), ai: ['facile', 'normal', 'difficile'][l % 3] };
  }, lvl);
  check(r.phase === 'fin' || r.rounds >= 2, 'niveau ' + (lvl + 1) + ' (' + r.ai + ') : ' + r.rounds + ' manches, scores ' + r.scores.join('-') + (r.phase === 'fin' ? ', terminée' : ', toujours en cours à la fin du temps imparti (pas de blocage)'));
  await ctx.close();
}

console.log('== Fluidité (IA difficile au Castrum, temps réel) ==');
{
  const { ctx, page } = await open({ width: 960, height: 540 });
  await page.evaluate(() => { const c = window.__cursus; c.setSetup({ n: 4, slots: ['ia', 'ia', 'ia', 'ia'], target: 8 }); c.save.setup.slots = ['ia', 'ia', 'ia', 'ia']; c.setAi('difficile'); c.startMatch(2); });
  const r = await page.evaluate(() => new Promise((resolve) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(now) { gaps.push(now - last); last = now; if (now - t0 < 25000) requestAnimationFrame(f); else resolve({ max: Math.max(...gaps), mean: gaps.reduce((a, b) => a + b, 0) / gaps.length, n: gaps.length, phase: window.__cursus.partie.phase, round: window.__cursus.partie.round }); }
    requestAnimationFrame(f);
  }));
  check(r.max < 250, 'plus long intervalle entre deux images : ' + Math.round(r.max) + ' ms (moyenne ' + r.mean.toFixed(1) + ' ms, ' + r.n + ' images, manche ' + r.round + ', phase ' + r.phase + ')');
  await ctx.close();
}

console.log('== Manette simulée ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 }, padInit);
  await page.evaluate(() => { window.__cursus.setSetup({ n: 2, slots: ['manette1', 'ia', 'ia', 'ia'], target: 3 }); window.__cursus.go('hub'); });
  await page.waitForTimeout(500);
  const x0 = await page.evaluate(() => window.__cursus.hub().avatars[0].p.x);
  // hold right on the stick: the avatar walks
  await page.evaluate(() => { window.__pad.axes[0] = 1; });
  await page.waitForTimeout(600);
  await page.evaluate(() => { window.__pad.axes[0] = 0; });
  const x1 = await page.evaluate(() => window.__cursus.hub().avatars[0].p.x);
  check(x1 > x0 + 30, 'le stick fait avancer le personnage (' + Math.round(x0) + ' vers ' + Math.round(x1) + ')');
  await page.evaluate(() => { window.__pad.buttons[0].pressed = true; });
  await page.waitForTimeout(150);
  const jumped = await page.evaluate(() => !window.__cursus.hub().avatars[0].p.ground);
  await page.evaluate(() => { window.__pad.buttons[0].pressed = false; });
  check(jumped, 'le bouton A fait sauter');
  await shot(page, 'manette');
  await ctx.close();
}

console.log('== Petit écran (téléphone couché) ==');
{
  const { ctx, page } = await open({ width: 740, height: 360 });
  const size = await page.evaluate(() => { const c = document.getElementById('jeu').getBoundingClientRect(); return [Math.round(c.width), Math.round(c.height)]; });
  check(size[0] > 500 && size[1] > 280, 'le canevas tient dans la fenêtre : ' + size.join(' x '));
  await ctx.close();
}

await browser.close();
server.close();
console.log('== Erreurs de la console ==');
check(errors.length === 0, errors.length ? errors.slice(0, 6).join('\n    ') : 'aucune erreur');
console.log(failed ? 'ECHEC (' + failed + ')' : 'Tout est bon');
process.exit(failed ? 1 : 0);
