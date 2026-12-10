#!/usr/bin/env node
/* Follow one simulated match round by round: node outils/suivre.js <niveau 1-6> <facile|normal|difficile> [manches] */
const path = require('path');
const D = path.join(__dirname, '..', 'js');
const C = require(path.join(D, 'moteur.js'));
require(path.join(D, 'niveaux.js'));
require(path.join(D, 'ia.js'));
const Partie = require(path.join(D, 'partie.js'));

const level = Number(process.argv[2] || 1) - 1;
const ai = process.argv[3] || 'normal';
const maxRounds = Number(process.argv[4] || 12);
let s = 7;
const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const p = new Partie({ level, ai, slots: [0, 1, 2, 3].map(() => ({ human: false })) }, rng);
let frames = 0, t0 = Date.now(), last = '', flags = 0, deaths = {};
while (p.phase !== 'fin' && p.round <= maxRounds && frames < 60 * 60 * 30) {
  p.tick(null); frames++;
  p.drainEvents().forEach((e) => {
    if (e.type === 'flag') flags++;
    if (e.type === 'death') deaths[e.why] = (deaths[e.why] || 0) + 1;
  });
  if (p.phase !== last) {
    if (p.phase === 'bilan') console.log('manche ' + p.round + ' : ' + p.objects.length + ' objets, arrivées ' + flags + ', morts ' + JSON.stringify(deaths) + ', scores ' + p.teamScore.join('-') + ', ' + (Date.now() - t0) + ' ms');
    last = p.phase;
  }
}
console.log('fin : ' + p.phase + ' après ' + p.round + ' manches, ' + (frames / 3600).toFixed(1) + ' min de jeu');
