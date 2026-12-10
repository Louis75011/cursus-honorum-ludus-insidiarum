/*
 * Levels and hub, written as small fill operations on a 32x18 grid of 30 px cells.
 * Tiles: # stone, ~ lava, ^ fixed spikes, S spawn, F flag (pole goes up one cell), a-f hub portals.
 */
(function (root) {
  'use strict';
  const { COLS, ROWS } = root.Cursus;

  function make(def, ops) {
    const g = Array.from({ length: ROWS }, () => Array(COLS).fill('.'));
    const fill = (c, x, y, w, h) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && i < COLS && j >= 0 && j < ROWS) g[j][i] = c;
    };
    const put = (c, x, y) => fill(c, x, y, 1, 1);
    ops(fill, put);
    const flags = [];
    const rows = g.map((r) => r.join(''));
    rows.forEach((row, cy) => { for (let cx = 0; cx < COLS; cx++) if (row[cx] === 'F') flags.push({ cx, cy }); });
    return Object.assign({}, def, { grid: rows, flags });
  }

  // Flag value by rank in the tower (level 6); a single flag is worth rank 0.
  const RANKS = ['Vigintivir', 'Questeur', 'Édile', 'Préteur', 'Consul', 'Censeur'];

  const LEVELS = [
    make({ id: 'forum', name: 'Forum Romain', note: 'Deux piliers et un fossé de lave.', sky: ['#9fd3f2', '#f4ead0'], stone: '#d8cba6', edge: '#8f8466', accent: '#d9a441' }, (fill, put) => {
      fill('#', 0, 15, 7, 3); fill('#', 25, 15, 7, 3);
      fill('~', 7, 16, 18, 2);
      fill('#', 13, 13, 2, 4); fill('#', 19, 12, 2, 5);
      fill('S', 1, 14, 5, 1); put('F', 28, 14);
    }),
    make({ id: 'aqueduc', name: 'Aqueduc', note: 'Du haut de la tour jusqu’à l’autre rive.', sky: ['#7fb6e6', '#e8e2c6'], stone: '#cdbf98', edge: '#857a5c', accent: '#4aa3c8' }, (fill, put) => {
      fill('~', 6, 16, 20, 2);
      fill('#', 0, 10, 6, 8); fill('#', 26, 6, 6, 12);
      fill('#', 11, 13, 2, 4); fill('#', 17, 12, 2, 5);
      fill('S', 1, 9, 4, 1); put('F', 29, 5);
    }),
    make({ id: 'castrum', name: 'Castrum', note: 'Une tour de six pierres au milieu du camp.', sky: ['#c9d6e2', '#efe3c5'], stone: '#c5b58c', edge: '#7c6f50', accent: '#b5503c' }, (fill, put) => {
      fill('#', 0, 15, 32, 3);
      fill('#', 14, 9, 4, 6); fill('#', 8, 12, 2, 3); fill('#', 22, 11, 2, 4);
      put('^', 11, 14); put('^', 12, 14); put('^', 19, 14); put('^', 20, 14);
      fill('S', 1, 14, 4, 1); put('F', 28, 14);
    }),
    make({ id: 'colisee', name: 'Colisée', note: 'On descend les gradins, on remonte de l’autre côté.', sky: ['#f0b878', '#fbe7c2'], stone: '#e0c79a', edge: '#97805a', accent: '#c4552d' }, (fill, put) => {
      fill('#', 0, 5, 5, 13); fill('#', 5, 7, 2, 11); fill('#', 7, 9, 2, 9); fill('#', 9, 11, 2, 7); fill('#', 11, 13, 2, 5);
      fill('#', 27, 5, 5, 13); fill('#', 25, 7, 2, 11); fill('#', 23, 9, 2, 9); fill('#', 21, 11, 2, 7); fill('#', 19, 13, 2, 5);
      fill('~', 13, 16, 6, 2);
      fill('S', 0, 4, 5, 1); put('F', 29, 4);
    }),
    make({ id: 'appia', name: 'Via Appia', note: 'La route monte et se hérisse de pointes.', sky: ['#a9d89c', '#f6efc9'], stone: '#cfc197', edge: '#857b57', accent: '#6c9a3a' }, (fill, put) => {
      fill('#', 0, 15, 8, 3); fill('#', 11, 12, 4, 6); fill('#', 18, 9, 4, 9); fill('#', 26, 6, 6, 12);
      fill('~', 8, 16, 3, 2); fill('~', 15, 16, 3, 2); fill('~', 22, 16, 4, 2);
      put('^', 12, 11); put('^', 13, 11); put('^', 19, 8); put('^', 20, 8);
      fill('S', 1, 14, 4, 1); put('F', 29, 5);
    }),
    make({ id: 'cursus', name: 'Cursus Honorum', note: 'Six degrés, six drapeaux : plus on monte, plus ça vaut.', sky: ['#2b2d6b', '#e9a65a'], stone: '#e6d3a3', edge: '#8a7240', accent: '#f6c453', ranks: RANKS }, (fill, put) => {
      fill('#', 0, 15, 9, 3); fill('~', 9, 16, 23, 2);
      fill('#', 11, 13, 5, 2); fill('#', 20, 11, 5, 2); fill('#', 26, 8, 5, 2);
      fill('#', 16, 6, 6, 2); fill('#', 8, 4, 5, 2); fill('#', 1, 2, 6, 2);
      fill('S', 1, 14, 4, 1);
      put('F', 13, 12); put('F', 22, 10); put('F', 28, 7); put('F', 18, 5); put('F', 10, 3); put('F', 3, 1);
    })
  ];
  // Rank of each flag in level 6: in order of climbing.
  const CURSUS_ORDER = [[13, 12], [22, 10], [28, 7], [18, 5], [10, 3], [3, 1]];
  LEVELS[5].flags = CURSUS_ORDER.map(([cx, cy], i) => ({ cx, cy, rank: i, name: RANKS[i] }));
  LEVELS.forEach((lv, i) => { lv.index = i; lv.flags.forEach((f) => { if (f.rank === undefined) { f.rank = 0; f.name = 'Drapeau'; } }); });

  // Hub: a tree. Portals a..e lead to levels 1..5; f (the crown) opens when the five are done.
  const HUB = make({ id: 'hub', name: 'L’Arbre des Honneurs', sky: ['#7ec8e3', '#f7efd2'], stone: '#8a5a33', edge: '#4e3219', accent: '#f6c453' }, (fill, put) => {
    fill('#', 0, 16, 32, 2);                       // ground
    fill('t', 14, 6, 4, 10);                       // trunk (decor, not solid)
    fill('#', 7, 14, 5, 1); fill('a', 9, 14, 2, 1);      // 1 low left
    fill('#', 20, 14, 5, 1); fill('b', 21, 14, 2, 1);    // 2 low right
    fill('#', 2, 12, 5, 1);                              // step
    fill('#', 7, 10, 5, 1); fill('c', 9, 10, 2, 1);      // 3 mid left
    fill('#', 25, 12, 5, 1);                             // step
    fill('#', 20, 10, 5, 1); fill('d', 21, 10, 2, 1);    // 4 mid right
    fill('#', 2, 8, 5, 1); fill('e', 3, 8, 2, 1);        // 5 high left
    fill('#', 8, 6, 4, 1);                               // up to the crown
    fill('#', 25, 8, 5, 1); fill('#', 20, 6, 4, 1);      // right side up
    fill('#', 12, 4, 8, 1); fill('f', 15, 4, 2, 1);      // crown: 6
    fill('S', 2, 15, 4, 1);
  });
  HUB.pads = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5 };

  root.Cursus.LEVELS = LEVELS;
  root.Cursus.HUB = HUB;
  root.Cursus.RANKS = RANKS;
})(typeof window !== 'undefined' ? window : globalThis);
