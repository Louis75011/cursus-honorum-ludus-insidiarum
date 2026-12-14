#!/usr/bin/env node
/*
 * Browser check in an invisible, silent Chromium (Playwright): every screen, a played match, a simulated pad,
 * run, wall bounces, collisions, wardrobe validation, two pads, intro, Pause on every screen, no console error. Usage: node outils/controle.mjs [dossier-des-captures] [--shots]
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

async function open(viewport, init, opts) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  if (!viewport.guides) await page.addInitScript(() => { try { localStorage.setItem('salle_guide_cursus-honorum', JSON.stringify({ main: 1, hub: 1, match: 1 })); } catch (e) { /* none */ } });
  if (init) await page.addInitScript(init);
  // ?nointro skips the signatures at launch, except in the section that tries the intro itself
  await page.goto(base + (opts && opts.intro ? '' : '?nointro'));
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


// Two fake pads (indexes 0 and 1) driven by window.__pads
const padsInit = () => {
  const mk = (i) => ({ connected: true, index: i, id: 'Pad simulee ' + i, mapping: 'standard', buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] });
  window.__pads = [mk(0), mk(1)];
  navigator.getGamepads = () => window.__pads.slice();
};
// Press and release a button of a pad, a few game frames each way
const tap = (page, pad, btn, frames = 2) => page.evaluate(([p, b, n]) => {
  const pd = window.__pads[p]; pd.buttons[b].pressed = true; window.__cursus.fastForward(n); pd.buttons[b].pressed = false; window.__cursus.fastForward(n);
}, [pad, btn, frames]);
// Same, in real time: the Pause menu reads the pad on its own animation frames
const tapReal = async (page, pad, btn, ms = 130) => {
  await page.evaluate(([p, b]) => { window.__pads[p].buttons[b].pressed = true; }, [pad, btn]);
  await page.waitForTimeout(ms);
  await page.evaluate(([p, b]) => { window.__pads[p].buttons[b].pressed = false; }, [pad, btn]);
  await page.waitForTimeout(ms);
};
const BTN = { A: 0, B: 1, LB: 4, RT: 7, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const clickCanvas = async (page, x, y) => {
  const r = await page.evaluate(() => { const b = document.getElementById('jeu').getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; });
  await page.mouse.click(r.l + x / 960 * r.w, r.t + y / 540 * r.h);
};

console.log('== Introduction : manette, une seule fois ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 }, padInit, { intro: true });
  check(await page.evaluate(() => !!document.getElementById('sj-intro') && window.SalleIntro.active()), 'l’introduction se lance avec le jeu');
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.__pad.buttons[0].pressed = true; });     // A, held on purpose
  await page.waitForTimeout(350);
  check(!(await page.evaluate(() => window.SalleIntro.active())), 'un bouton de la manette passe l’introduction');
  check((await page.evaluate(() => window.__cursus.screen)) === 'titre', 'le bouton qui passe l’introduction ne lance pas « Jouer » en même temps');
  await page.evaluate(() => { window.__pad.buttons[0].pressed = false; });
  await page.waitForTimeout(700);
  check(await page.evaluate(() => !document.getElementById('sj-intro')), 'l’introduction disparaît de la page');
  await page.evaluate(() => { window.__cursus.go('config'); window.__cursus.go('titre'); window.__cursus.go('hub'); window.__cursus.go('titre'); });
  await page.waitForTimeout(500);
  check(await page.evaluate(() => !document.getElementById('sj-intro') && !window.SalleIntro.active()), 'elle ne revient pas à chaque retour au titre');
  await ctx.close();
}
{
  const { ctx, page } = await open({ width: 1280, height: 720 }, padInit, { intro: true });
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.__pad.buttons[9].pressed = true; });     // Start during the intro
  await page.waitForTimeout(350);
  await page.evaluate(() => { window.__pad.buttons[9].pressed = false; });
  await page.waitForTimeout(300);
  check(!(await page.evaluate(() => window.SalleIntro.active())) && !(await page.evaluate(() => window.Salle.isOpen())), 'Start passe l’introduction sans ouvrir la Pause en dessous');
  await ctx.close();
}
{
  const { ctx, page } = await open({ width: 1280, height: 720 }, null, { intro: true });
  await page.waitForTimeout(500);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  check(!(await page.evaluate(() => window.SalleIntro.active())) && (await page.evaluate(() => window.__cursus.screen)) === 'titre', 'au clavier aussi, une touche passe l’introduction sans rien lancer');
  await ctx.close();
}

console.log('== Start ouvre la Pause sur chaque écran (manette) ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 }, padsInit);
  const start = async (label) => {
    await tapReal(page, 0, BTN.START);
    const opened = await page.evaluate(() => window.Salle.isOpen());
    check(opened, 'Start ouvre la Pause : ' + label);
    await tapReal(page, 0, BTN.START);
    check(!(await page.evaluate(() => window.Salle.isOpen())), 'Start la referme : ' + label);
  };
  for (const name of ['titre', 'config', 'vestiaire', 'hub']) {
    await page.evaluate((n) => window.__cursus.go(n), name);
    await page.waitForTimeout(150);
    await start(name);
  }
  await page.evaluate(() => { const c = window.__cursus; c.setSetup({ n: 2, slots: ['ia', 'ia', 'ia', 'ia'], target: 3 }); c.save.setup.slots[0] = 'ia'; c.setAi('facile'); c.startMatch(0); c.partie.budgetMs = Infinity; });
  for (const phase of ['cartes', 'pose', 'course', 'bilan']) {
    let n = 0;
    while (n++ < 400 && (await page.evaluate(() => window.__cursus.partie.phase)) !== phase) await page.evaluate(() => window.__cursus.fastForward(30));
    check((await page.evaluate(() => window.__cursus.partie.phase)) === phase, 'phase ' + phase + ' atteinte');
    await start('manche, ' + phase);
  }
  // Give the first player the win right away, instead of playing a whole match
  await page.evaluate(() => { const p = window.__cursus.partie; p.teamScore[0] = 99; p.phase = 'bilan'; p.timer = 300; window.__cursus.fastForward(3); });
  await page.waitForFunction(() => window.__cursus.screen === 'resultat', null, { timeout: 8000 });
  check((await page.evaluate(() => window.__cursus.screen)) === 'resultat', 'écran des résultats atteint');
  await start('résultats');
  await ctx.close();
}

console.log('== Bouton Pause visible, rien dessus ==');
for (const vp of [{ width: 960, height: 540 }, { width: 1280, height: 720 }]) {
  const { ctx, page } = await open(vp, padsInit);
  const r = await page.evaluate(() => {
    const f = document.querySelector('.sj-fab').getBoundingClientRect(), c = document.getElementById('jeu').getBoundingClientRect();
    return { right: (f.right - c.left) / c.width * 960, bottom: (f.bottom - c.top) / c.height * 540, pad: document.querySelector('.sj-fab').classList.contains('pad'), safe: window.__cursus.leftSafe, top: f.top, left: f.left };
  });
  check(r.pad && r.right <= r.safe && r.top >= 0 && r.left >= 0, 'à ' + vp.width + 'x' + vp.height + ', le bouton Pause avec « Start » finit à ' + Math.round(r.right) + ' sur l’image, les cadres du jeu commencent à ' + r.safe);
  await ctx.close();
}

console.log('== Courir ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 });
  await page.evaluate(() => { window.__cursus.setSetup({ n: 2, slots: ['clavier', 'ia', 'ia', 'ia'] }); window.__cursus.go('hub'); });
  await page.waitForTimeout(400);
  const vx = () => page.evaluate(() => window.__cursus.hub().avatars[0].p.vx);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(350);
  const walk = await vx();
  await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(250);
  const run = await vx();
  await page.keyboard.up('ShiftLeft'); await page.waitForTimeout(250);
  const back = await vx();
  await page.keyboard.up('KeyD');
  check(Math.abs(walk - 2.1) < 0.05, 'au clavier, à pied : ' + walk.toFixed(2));
  check(Math.abs(run - 3.0) < 0.05, 'au clavier, Maj maintenu : ' + run.toFixed(2));
  check(Math.abs(back - 2.1) < 0.05, 'Maj relâché : retour à la marche (' + back.toFixed(2) + ')');
  await page.evaluate(() => { window.__cursus.go('titre'); window.__cursus.go('hub'); });
  await page.waitForTimeout(500);
  await page.keyboard.down('KeyD'); await page.keyboard.down('KeyE'); await page.waitForTimeout(450);
  const e = await vx();
  await page.keyboard.up('KeyE'); await page.keyboard.up('KeyD');
  check(Math.abs(e - 3.0) < 0.05, 'au clavier, la touche E fait courir aussi : ' + e.toFixed(2));
  await ctx.close();
}
{
  const { ctx, page } = await open({ width: 1280, height: 720 }, padsInit);
  await page.evaluate(() => { window.__cursus.setSetup({ n: 2, slots: ['manette1', 'ia', 'ia', 'ia'] }); window.__cursus.go('hub'); });
  await page.waitForTimeout(400);
  const vx = () => page.evaluate(() => window.__cursus.hub().avatars[0].p.vx);
  const measure = async (btn) => {
    await page.evaluate(() => { window.__cursus.go('hub'); });
    await page.waitForTimeout(450);
    await page.evaluate((b) => { window.__pads[0].axes[0] = 1; if (b !== null) window.__pads[0].buttons[b].pressed = true; }, btn);
    await page.waitForTimeout(450);
    const v = await vx();
    await page.evaluate(() => { window.__pads[0].axes[0] = 0; window.__pads[0].buttons.forEach((b) => { b.pressed = false; }); });
    return v;
  };
  const w = await measure(null), b = await measure(BTN.B), t = await measure(BTN.RT), lb = await measure(BTN.LB);
  check(Math.abs(w - 2.1) < 0.05, 'à la manette, le stick seul marche : ' + w.toFixed(2));
  check(Math.abs(b - 3.0) < 0.05 && Math.abs(t - 3.0) < 0.05 && Math.abs(lb - 3.0) < 0.05, 'à la manette, B, gâchette ou épaule font courir : ' + [b, t, lb].map((v) => v.toFixed(2)).join(' / '));
  await ctx.close();
}

console.log('== Réglages : rebonds au mur et collision ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 });
  check(await page.evaluate(() => window.__cursus.save.setup.wallInf === false && window.__cursus.save.setup.collide === false), 'par défaut : rebond une fois, pas de collision');
  await page.evaluate(() => { window.__cursus.setSetup({ n: 2 }); window.__cursus.go('config'); });
  await page.waitForTimeout(300);
  for (let i = 0; i < 8; i++) await key(page, 'ArrowDown');
  await key(page, 'ArrowRight');
  check(await page.evaluate(() => window.__cursus.save.setup.wallInf === true), 'écran Partie : « Rebonds au mur » passe à l’infini au clavier');
  await key(page, 'ArrowDown'); await key(page, 'ArrowRight');
  check(await page.evaluate(() => window.__cursus.save.setup.collide === true), 'écran Partie : « Collision entre personnages » passe à oui au clavier');
  await shot(page, 'config');
  // Click on the right side of the collision row (row 9 of 11 with two players): back to no
  await clickCanvas(page, 780, 58 + 9 * 33 + 13);
  check(await page.evaluate(() => window.__cursus.save.setup.collide === false), 'un clic sur la ligne « Collision » la change');
  // Pause menu: both lines are there and drive the same setting
  await page.evaluate(() => window.Salle.open());
  await page.waitForTimeout(200);
  const txt = await page.evaluate(() => document.body.innerText);
  check(/Collision entre personnages/.test(txt) && /Rebonds au mur à l’infini/.test(txt), 'le menu Pause a les deux lignes');
  await page.getByText('Collision entre personnages').click();
  check(await page.evaluate(() => window.__cursus.save.setup.collide === true), 'le menu Pause change la collision');
  await page.getByText('Rebonds au mur à l’infini').click();
  check(await page.evaluate(() => window.__cursus.save.setup.wallInf === false), 'le menu Pause change les rebonds (retour à une fois)');
  await shot(page, 'pause_reglages');
  await page.evaluate(() => window.Salle.close());
  // Remembered across a reload
  await page.reload(); await page.waitForFunction(() => window.__cursus);
  check(await page.evaluate(() => window.__cursus.save.setup.collide === true && window.__cursus.save.setup.wallInf === false), 'les réglages sont mémorisés après un rechargement');
  // The match uses them, and the Pause menu changes them during the match
  await page.evaluate(() => { const c = window.__cursus; c.setSetup({ n: 2, slots: ['ia', 'ia', 'ia', 'ia'], wallInf: true, collide: true }); c.save.setup.slots[0] = 'ia'; c.startMatch(0); });
  check(await page.evaluate(() => window.__cursus.partie.cfg.wallInf === true && window.__cursus.partie.cfg.collide === true), 'la partie démarre avec les réglages');
  await page.evaluate(() => { window.__cursus.save.setup.collide = false; window.__cursus.fastForward(2); });
  check(await page.evaluate(() => window.__cursus.partie.cfg.collide === false), 'un changement en cours de partie est pris en compte');
  await ctx.close();
}

console.log('== Vestiaire : valider, annuler ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 });
  await page.evaluate(() => { window.__cursus.setSetup({ n: 2, slots: ['clavier2', 'clavier', 'ia', 'ia'] }); window.__cursus.go('vestiaire'); });
  await page.waitForTimeout(300);
  const ready = () => page.evaluate(() => window.__cursus.ready.join(','));
  check((await ready()) === 'false,false,false,false', 'au départ, personne n’est prêt');
  for (let i = 0; i < 6; i++) await key(page, 'ArrowDown');
  await key(page, 'Enter');
  check((await ready()).startsWith('true,false'), 'Entrée valide le choix de J1');
  await shot(page, 'vestiaire_pret');
  await page.evaluate(() => window.__cursus.fastForward(200));
  check((await page.evaluate(() => window.__cursus.screen)) === 'vestiaire', 'tant que J2 n’a pas validé, on reste au vestiaire');
  // Fields of a validated player are locked
  const look0 = await page.evaluate(() => JSON.stringify(window.__cursus.save.looks[0]));
  await key(page, 'ArrowUp'); await key(page, 'ArrowRight');
  check((await page.evaluate(() => JSON.stringify(window.__cursus.save.looks[0]))) === look0, 'le choix validé ne bouge plus');
  // B (Maj droite for the keyboard 2, J1) takes it back
  await key(page, 'ShiftRight');
  check((await ready()).startsWith('false,false'), 'la touche B du joueur reprend son choix');
  // click on the chips: J1 then J2 validate, a second click on J2 cancels, a third validates again
  await clickCanvas(page, 626, 479);
  check((await ready()).startsWith('true,false'), 'un clic sur « J1 » valide');
  await clickCanvas(page, 626 + 79, 479);
  check((await ready()).startsWith('true,true'), 'un clic sur « J2 » valide');
  await page.evaluate(() => window.__cursus.fastForward(40));
  await clickCanvas(page, 626 + 79, 479);
  check((await ready()).startsWith('true,false'), 'un clic sur « J2 » annule, même quand J1 attend');
  await page.evaluate(() => window.__cursus.fastForward(150));
  check((await page.evaluate(() => window.__cursus.screen)) === 'vestiaire', 'après l’annulation, personne n’avance');
  await clickCanvas(page, 626 + 79, 479);
  await page.evaluate(() => window.__cursus.fastForward(100));
  check((await page.evaluate(() => window.__cursus.screen)) === 'hub', 'tous prêts : on entre dans l’arbre');
  // Leaving with nothing validated still works with B
  await page.evaluate(() => window.__cursus.go('vestiaire'));
  await page.waitForTimeout(200);
  await key(page, 'KeyG');
  check((await page.evaluate(() => window.__cursus.screen)) === 'titre', 'B sans rien de validé quitte le vestiaire');
  await ctx.close();
}

console.log('== Deux manettes ==');
{
  const { ctx, page } = await open({ width: 1280, height: 720 }, padsInit);
  const screenIs = async (n) => (await page.evaluate(() => window.__cursus.screen)) === n;
  const mi = () => page.evaluate(() => window.__cursus.menuIndex);
  await tap(page, 1, BTN.DOWN);
  check((await mi()) === 1, 'titre : la manette 2 descend dans le menu');
  await tap(page, 0, BTN.DOWN);
  check((await mi()) === 2, 'titre : la manette 1 descend aussi');
  // Both pads together: each one moves the cursor on its own
  await page.evaluate(() => { window.__pads[0].buttons[13].pressed = true; window.__cursus.fastForward(2); window.__pads[1].buttons[12].pressed = true; window.__cursus.fastForward(2); window.__pads[0].buttons[13].pressed = false; window.__pads[1].buttons[12].pressed = false; window.__cursus.fastForward(2); });
  check((await mi()) === 2, 'titre : une manette tenue en bas n’empêche pas l’autre de monter (' + (await mi()) + ')');
  await tap(page, 1, BTN.A);
  check(await screenIs('vestiaire'), 'titre : la manette 2 valide « Vestiaire »');
  await page.evaluate(() => { window.__cursus.setSetup({ n: 2, slots: ['manette1', 'manette2', 'ia', 'ia'] }); window.__cursus.go('vestiaire'); });
  for (let i = 0; i < 6; i++) await tap(page, 1, BTN.DOWN);
  await tap(page, 0, BTN.A);
  check((await page.evaluate(() => window.__cursus.ready.join(','))).startsWith('true,false'), 'vestiaire : la manette 1 valide J1 pendant que la manette 2 pilote le menu');
  await tap(page, 0, BTN.B);
  check((await page.evaluate(() => window.__cursus.ready.join(','))).startsWith('false,false'), 'vestiaire : B de la manette 1 reprend le choix de J1');
  await tap(page, 0, BTN.A);
  await tap(page, 1, BTN.UP);     // the validated player's fields are skipped: straight to the first line
  await tap(page, 1, BTN.RIGHT);
  for (let i = 0; i < 6; i++) await tap(page, 0, BTN.DOWN);
  await tap(page, 1, BTN.A);
  check((await page.evaluate(() => window.__cursus.ready.join(','))).startsWith('true,true'), 'vestiaire : J2 valide avec la manette 2, tous prêts');
  await page.evaluate(() => window.__cursus.fastForward(100));
  check(await screenIs('hub'), 'vestiaire : une fois tous prêts, on entre dans l’arbre');
  // In the tree, pad 1 is J1 and pad 2 is J2
  const xs = () => page.evaluate(() => window.__cursus.hub().avatars.map((a) => a.p.x));
  const before = await xs();
  await page.evaluate(() => { window.__pads[1].axes[0] = 1; });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__pads[1].axes[0] = 0; });
  const mid = await xs();
  check(mid[1] > before[1] + 20 && Math.abs(mid[0] - before[0]) < 2, 'en partie, la manette 2 pilote J2 seulement');
  await page.evaluate(() => { window.__pads[0].axes[0] = 1; });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__pads[0].axes[0] = 0; });
  const after = await xs();
  check(after[0] > mid[0] + 20, 'en partie, la manette 1 pilote J1');
  // The pause is reachable from the pad 2 as well
  await tapReal(page, 1, BTN.START);
  check(await page.evaluate(() => window.Salle.isOpen()), 'Start de la manette 2 ouvre la Pause');
  await ctx.close();
}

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
  // A lightning card removes what it covers and is not kept, and a computer may throw its card away: at least one stays
  check((await page.evaluate(() => window.__cursus.partie.objects.length + window.__cursus.partie.lastBlast.length)) >= 1, 'les objets posés sont dans le niveau');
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
