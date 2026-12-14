#!/usr/bin/env node
/*
 * Headless checks of the movement rules added in 1.4: walking and running, wall bounces (once / infinite) and
 * collisions between characters. Usage: node outils/physique.js
 */
const path = require('path');
const root = path.join(__dirname, '..', 'js');
const C = require(path.join(root, 'moteur.js'));
require(path.join(root, 'niveaux.js'));
require(path.join(root, 'ia.js'));

let failed = 0;
const check = (ok, msg) => { console.log((ok ? '  ok     ' : '  ECHEC  ') + msg); if (!ok) failed++; };

// A small test level: a floor and a tall wall at column 12.
function testLevel(wall) {
  const g = Array.from({ length: C.ROWS }, () => Array(C.COLS).fill('.'));
  for (let y = 16; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) g[y][x] = '#';
  if (wall) for (let y = 3; y < 16; y++) g[y][12] = '#';
  return { id: 'test', name: 'Test', grid: g.map((r) => r.join('')), flags: [] };
}
const spawn = (world, x) => { const p = C.newPlayer(x, 16 * C.T); for (let i = 0; i < 5; i++) C.stepPlayer(world, p, {}); return p; };

console.log('== Marche et course ==');
{
  C.setOptions({ wallInf: false, collide: false });
  const world = C.buildWorld(testLevel(true), []);
  const walker = spawn(world, 60), runner = spawn(world, 60);
  for (let i = 0; i < 40; i++) { C.stepPlayer(world, walker, { r: true }); C.stepPlayer(world, runner, { r: true, run: true }); }
  check(Math.abs(walker.vx - C.WALK) < 0.01, 'à pied, la vitesse est de ' + C.WALK + ' (mesurée ' + walker.vx.toFixed(2) + ')');
  check(Math.abs(runner.vx - C.RUN) < 0.01, 'en courant, la vitesse est de ' + C.RUN + ' (mesurée ' + runner.vx.toFixed(2) + ')');
  check(C.WALK < C.RUN * 0.8, 'la marche est nettement plus lente que la course');
  for (let i = 0; i < 30; i++) C.stepPlayer(world, runner, { r: true });
  check(Math.abs(runner.vx - C.WALK) < 0.01, 'relâcher la course ramène à la marche');
}

// One attempt at a wall: jump from the ground once, then press jump on every frame the wall is touched.
// Returns the number of wall bounces and the highest point reached (smallest y).
function attempt(level, x, towards, opts, frames, stopOnLanding) {
  C.setOptions(opts);
  const world = C.buildWorld(level, []);
  const p = spawn(world, x);
  let bounces = 0, top = p.y, was = false;
  for (let f = 0; f < frames; f++) {
    const touching = p.wall !== 0 && !p.ground;
    const jp = f === 0 || (touching && !was);
    was = jp;
    C.stepPlayer(world, p, { l: towards < 0, r: towards > 0, jp, jh: true, run: true });
    if (p.jumped && touching) bounces++;
    top = Math.min(top, p.y);
    if (f > 3 && p.ground && stopOnLanding) break;
  }
  return { bounces, top, p };
}

console.log('== Rebonds au mur ==');
{
  const lv = testLevel(true);
  const one = attempt(lv, 12 * C.T - 40, 1, { wallInf: false }, 150, true);
  const inf = attempt(lv, 12 * C.T - 40, 1, { wallInf: true }, 150, true);
  check(one.bounces === 1, 'une fois : un seul rebond sur le même mur (' + one.bounces + ')');
  check(inf.bounces >= 4, 'à l’infini : le rebond se répète (' + inf.bounces + ')');
  check(inf.top < one.top - 60, 'à l’infini, on monte bien plus haut (sommet ' + Math.round(inf.top) + ' contre ' + Math.round(one.top) + ')');
  // Two facing walls: the zigzag still works in the default mode (as before 1.4)
  const g = lv.grid.map((r) => r.split(''));
  for (let y = 3; y < 16; y++) g[y][15] = '#';
  const lv2 = Object.assign({}, lv, { grid: g.map((r) => r.join('')) });
  C.setOptions({ wallInf: false });
  const world = C.buildWorld(lv2, []);
  const p = spawn(world, 14 * C.T - 10);
  let seen = 0, top = p.y;
  for (let f = 0; f < 300; f++) {
    const touching = p.wall !== 0 && !p.ground;
    const jp = p.ground ? f % 25 === 0 : touching && p.wall !== p.lastWall;
    const dir = p.wall !== 0 ? p.wall : (p.vx >= 0 ? 1 : -1);
    C.stepPlayer(world, p, { l: dir < 0, r: dir > 0, jp, jh: true, run: true });
    if (p.jumped && touching) seen++;
    top = Math.min(top, p.y);
  }
  check(seen >= 3 && top < 16 * C.T - 200, 'entre deux murs face à face, on monte en zigzag comme avant (' + seen + ' rebonds, sommet ' + Math.round(top) + ')');
}

console.log('== Bord de l’écran ==');
{
  const lv = testLevel(false);
  const one = attempt(lv, 40, -1, { wallInf: false }, 200, true);
  const inf = attempt(lv, 40, -1, { wallInf: true }, 200, true);
  check(one.bounces === 0, 'une fois : le bord de l’écran ne donne aucun rebond (' + one.bounces + ')');
  check(inf.bounces >= 4, 'à l’infini : on rebondit sur le bord de l’écran (' + inf.bounces + ')');
  check(inf.top < one.top - 60, 'à l’infini, on grimpe le long du bord (sommet ' + Math.round(inf.top) + ' contre ' + Math.round(one.top) + ')');
  const far = attempt(lv, 40, -1, { wallInf: true }, 900);
  check(far.top >= -C.PH, 'on ne sort pas de l’image par le haut (sommet ' + Math.round(far.top) + ')');
}

console.log('== Collision entre personnages ==');
{
  const world = C.buildWorld(testLevel(false), []);
  C.setOptions({ collide: false });
  let a = spawn(world, 100), b = spawn(world, 200);
  for (let i = 0; i < 120; i++) C.stepPlayer(world, a, { r: true, run: true }, [b]);
  check(a.x > b.x + b.w, 'sans collision, on traverse l’autre personnage');
  C.setOptions({ collide: true });
  a = spawn(world, 100); b = spawn(world, 200);
  for (let i = 0; i < 120; i++) C.stepPlayer(world, a, { r: true, run: true }, [b]);
  check(a.x + a.w <= b.x + 0.01, 'avec collision, on est arrêté contre l’autre personnage (bord droit ' + (a.x + a.w).toFixed(1) + ', autre à ' + b.x.toFixed(1) + ')');
  a.x = b.x + 2; a.y = b.y - 120; a.vx = 0; a.vy = 0;
  for (let i = 0; i < 60; i++) C.stepPlayer(world, a, {}, [b]);
  const onHead = a.ground && Math.abs(a.y + a.h - b.y) < 0.5;
  check(onHead, 'avec collision, on se pose sur la tête de l’autre (pieds ' + (a.y + a.h).toFixed(1) + ', tête de l’autre ' + b.y.toFixed(1) + ')');
  a = spawn(world, 300); b = spawn(world, 300);
  for (let i = 0; i < 90; i++) { C.stepPlayer(world, a, { r: true, run: true }, [b]); C.stepPlayer(world, b, { l: true, run: true }, [a]); }
  check(a.x > b.x + b.w - 1, 'deux personnages au même départ se séparent sans rester coincés (a ' + a.x.toFixed(0) + ', b ' + b.x.toFixed(0) + ')');
  C.setOptions({ collide: false, wallInf: false });
}

console.log(failed ? 'ECHEC (' + failed + ')' : 'Tout est bon');
process.exit(failed ? 1 : 0);
