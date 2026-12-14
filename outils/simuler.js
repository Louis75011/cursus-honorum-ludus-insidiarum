#!/usr/bin/env node
/*
 * Headless checks of the engine and of the computer players.
 *   node outils/simuler.js            levels, hub, then one AI match per level and difficulty
 *   node outils/simuler.js --quick    levels and hub only
 *   node outils/simuler.js --level 3 --ai difficile --matches 3
 *   node outils/simuler.js --collide --wall-inf    same, with collisions between characters / infinite wall bounces
 */
const path = require('path');
const root = path.join(__dirname, '..', 'js');
const C = require(path.join(root, 'moteur.js'));
require(path.join(root, 'niveaux.js'));
require(path.join(root, 'ia.js'));
const Partie = require(path.join(root, 'partie.js'));

const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : fallback; };
let failed = 0;
const fail = (msg) => { failed++; console.log('  ECHEC : ' + msg); };

// Small deterministic random generator so a failure can be replayed
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

console.log('== Plans des niveaux ==');
C.LEVELS.concat([C.HUB]).forEach((lv) => {
  const bad = lv.grid.some((row) => row.length !== C.COLS) || lv.grid.length !== C.ROWS;
  if (bad) fail(lv.name + ' : grille de mauvaise taille');
  let spawns = 0, below = 0;
  lv.grid.forEach((row, y) => { for (let x = 0; x < C.COLS; x++) if (row[x] === 'S') { spawns++; if ('#abcdef'.includes(lv.grid[y + 1][x])) below++; } });
  if (spawns < 4) fail(lv.name + ' : moins de 4 cases de départ (' + spawns + ')');
  if (below !== spawns) fail(lv.name + ' : une case de départ sans sol dessous');
  if (lv !== C.HUB) {
    if (!lv.flags.length) fail(lv.name + ' : pas de drapeau');
    lv.flags.forEach((f) => { if ('#'.includes(lv.grid[f.cy][f.cx]) || !'#'.includes(lv.grid[f.cy + 1][f.cx])) fail(lv.name + ' : drapeau ' + f.cx + ',' + f.cy + ' pas posé sur la pierre'); });
  }
  console.log('  ' + lv.name + ' : ' + spawns + ' départs, ' + (lv.flags ? lv.flags.length : 0) + ' drapeau(x)');
});

console.log('== Accès du hub (sauts réels, sans objets) ==');
{
  const world = C.buildWorld(C.HUB, []);
  const sp = C.spawnPoints(C.HUB, 1)[0];
  const pads = {};
  C.HUB.grid.forEach((row, y) => { for (let x = 0; x < C.COLS; x++) if ('abcdef'.includes(row[x]) && !pads[row[x]]) pads[row[x]] = { cx: x + 0, cy: y, rank: 0 }; });
  Object.keys(pads).sort().forEach((k) => {
    world.flags = [pads[k]];
    // reaching a pad = standing on it: the flag test on the player rectangle is enough
    const r = C.IA.plan(world, C.newPlayer(sp.x, sp.y), world.flags, { budget: 20000 });
    console.log('  portail ' + (C.HUB.pads[k] + 1) + ' : ' + (r.reached ? 'accessible en ' + (r.g / 60).toFixed(1) + ' s' : 'INACCESSIBLE'));
    if (!r.reached) fail('portail ' + (C.HUB.pads[k] + 1) + ' du hub inaccessible');
  });
}

if (args.includes('--quick')) { console.log(failed ? 'ECHEC' : 'Tout est accessible'); process.exit(failed ? 1 : 0); }

console.log('== Parties simulées (4 IA) ==');
const levels = arg('level') ? [Number(arg('level')) - 1] : [0, 1, 2, 3, 4, 5];
const ais = arg('ai') ? [arg('ai')] : ['facile', 'normal', 'difficile'];
const matches = Number(arg('matches', 1));
const rules = { collide: args.includes('--collide'), wallInf: args.includes('--wall-inf') };
if (rules.collide || rules.wallInf) console.log('Règles : collision ' + (rules.collide ? 'oui' : 'non') + ', rebonds ' + (rules.wallInf ? 'à l’infini' : 'une fois'));
levels.forEach((li) => ais.forEach((ai) => {
  for (let m = 0; m < matches; m++) {
    const t0 = Date.now();
    const rng = seeded(1000 + li * 31 + m);
    const partie = new Partie({ level: li, ai, target: 10, collide: rules.collide, wallInf: rules.wallInf, slots: [0, 1, 2, 3].map(() => ({ human: false })) }, rng);
    let frames = 0, flags = 0, kills = 0, deaths = {}, rounds = 0;
    while (partie.phase !== 'fin' && partie.round <= 40) {
      partie.tick(null); frames++;
      partie.drainEvents().forEach((e) => {
        if (e.type === 'flag') flags++;
        if (e.type === 'death') { deaths[e.why] = (deaths[e.why] || 0) + 1; }
        if (e.type === 'points' && e.why === 'touche') kills++;
      });
    }
    rounds = partie.round;
    const ok = partie.phase === 'fin';
    console.log('  ' + C.LEVELS[li].name.padEnd(15) + ai.padEnd(10) + (ok ? 'fin' : 'PAS FINI').padEnd(9) + rounds + ' manches, ' + flags + ' arrivées, ' + kills + ' touches, scores ' + partie.teamScore.join('-') + ', morts ' + JSON.stringify(deaths) + ', ' + (Date.now() - t0) + ' ms');
    if (!ok) fail(C.LEVELS[li].name + ' / ' + ai + ' : la partie ne se termine pas');
    if (flags === 0 && ai !== 'facile') fail(C.LEVELS[li].name + ' / ' + ai + ' : aucun drapeau atteint');
  }
}));
console.log(failed ? 'ECHEC (' + failed + ')' : 'Tout est bon');
process.exit(failed ? 1 : 0);
