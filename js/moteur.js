/*
 * Cursus Honorum : Ludus Insidiarum - physics, items and world (no DOM, also runs in Node).
 * Everything here is deterministic: the AI plans with the very same step function as the game.
 */
(function (root) {
  'use strict';

  const T = 30, COLS = 32, ROWS = 18, W = COLS * T, H = ROWS * T;

  // ----- Player physics -----
  const PW = 18, PH = 28;
  const WALK = 2.1, RUN = 3.0, ACC_G = 0.5, ACC_A = 0.32, FRIC_G = 0.55, FRIC_A = 0.06;
  const GRAV = 0.55, JUMP = 10.6, MAXFALL = 11, WALLSLIDE = 2.0, WJ_Y = 9.8, WJ_X = 4.4;
  const SPRING = 13.2;

  // Rules the players can change (menu): infinite wall bounces (the screen edges then count as walls too) and
  // collisions between characters. Defaults keep the physics the levels were built and checked with.
  const OPT = { wallInf: false, collide: false };
  function setOptions(o) { if (o) { OPT.wallInf = !!o.wallInf; OPT.collide = !!o.collide; } }

  // ----- Items -----
  // cells: offsets of the occupied cells. rots: number of distinct rotations.
  // shape: true = rotating turns the cells, false = rotating only changes the direction.
  const ITEMS = {
    pont:       { id: 'pont',       name: 'Pont',        kind: 'solid',  cells: [[0, 0], [1, 0], [2, 0], [3, 0]], rots: 2, shape: true,  family: 'build', hint: 'Quatre cases de pierre' },
    dalle:      { id: 'dalle',      name: 'Dalle',       kind: 'solid',  cells: [[0, 0], [1, 0], [0, 1], [1, 1]], rots: 1, shape: true,  family: 'build', hint: 'Un bloc de deux sur deux' },
    escalier:   { id: 'escalier',   name: 'Escalier',    kind: 'solid',  cells: [[0, 2], [1, 2], [2, 2], [1, 1], [2, 1], [2, 0]], rots: 4, shape: true, family: 'build', hint: 'Trois marches' },
    corniche:   { id: 'corniche',   name: 'Corniche',    kind: 'solid',  cells: [[0, 0], [1, 0], [0, 1]], rots: 4, shape: true, family: 'build', hint: 'Un angle de pierre' },
    ressort:    { id: 'ressort',    name: 'Ressort',     kind: 'ressort', cells: [[0, 0]], rots: 3, shape: false, family: 'move', hint: 'Tout en haut, ou de côté' },
    ventilateur: { id: 'ventilateur', name: 'Zéphyr',    kind: 'fan',    cells: [[0, 0]], rots: 4, shape: false, family: 'move', hint: 'Un souffle qui porte' },
    tapis:      { id: 'tapis',      name: 'Tapis',       kind: 'tapis',  cells: [[0, 0], [1, 0], [2, 0]], rots: 2, shape: false, family: 'move', hint: 'Une route qui roule' },
    pointes:    { id: 'pointes',    name: 'Pointes',     kind: 'pointes', cells: [[0, 0]], rots: 4, shape: false, family: 'attack', hint: 'Fer dressé' },
    arbalete:   { id: 'arbalete',   name: 'Arbalète',    kind: 'arbalete', cells: [[0, 0]], rots: 4, shape: false, family: 'attack', hint: 'Un carreau toutes les 1,7 s' },
    baliste:    { id: 'baliste',    name: 'Baliste',     kind: 'baliste', cells: [[0, 0]], rots: 4, shape: false, family: 'attack', hint: 'Un boulet en arc' },
    foudre:     { id: 'foudre',     name: 'Foudre',      kind: 'foudre', cells: [[0, 0], [1, 0], [0, 1], [1, 1]], rots: 1, shape: true, family: 'destroy', hint: 'Détruit les objets posés' }
  };
  const ITEM_IDS = Object.keys(ITEMS);
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

  function rotatedCells(item, rot) {
    const def = ITEMS[item];
    if (!def.shape) return def.cells.map((c) => [c[0], c[1]]);
    let cells = def.cells.map((c) => [c[0], c[1]]);
    for (let r = 0; r < (rot % 4); r++) cells = cells.map(([x, y]) => [-y, x]);
    const mx = Math.min(...cells.map((c) => c[0]));
    const my = Math.min(...cells.map((c) => c[1]));
    return cells.map(([x, y]) => [x - mx, y - my]);
  }
  // Absolute cells of a placement { id, cx, cy, rot }
  function placementCells(pl) {
    return rotatedCells(pl.id, pl.rot).map(([x, y]) => [pl.cx + x, pl.cy + y]);
  }
  function bbox(id, rot) {
    const cells = rotatedCells(id, rot);
    return { w: Math.max(...cells.map((c) => c[0])) + 1, h: Math.max(...cells.map((c) => c[1])) + 1 };
  }
  function rotDir(def, rot) {
    // Direction index (0 up, 1 right, 2 down, 3 left) of a directional item.
    if (def.id === 'tapis') return rot % 2 === 0 ? 1 : 3;
    if (def.id === 'ressort') return [0, 1, 3][rot % 3];
    return rot % 4;
  }

  // ----- World -----
  function inGrid(cx, cy) { return cx >= 0 && cx < COLS && cy >= 0 && cy < ROWS; }
  const SOLID_TILES = '#abcdef';

  function buildWorld(level, objects) {
    const w = {
      level, objects: objects.slice(), frame: 0,
      solid: new Uint8Array(COLS * ROWS), occ: new Array(COLS * ROWS).fill(null), cellObj: new Array(COLS * ROWS).fill(null),
      fans: [], spikes: [], turrets: [], noBuild: new Uint8Array(COLS * ROWS), pads: level.pads || {}
    };
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = level.grid[y][x];
        if (SOLID_TILES.includes(c)) w.solid[y * COLS + x] = 1;
        if (c !== '.') w.noBuild[y * COLS + x] = 1;
        if (c === 'S') { if (y > 0) w.noBuild[(y - 1) * COLS + x] = 1; }
        if (c === 'F' && y > 0) w.noBuild[(y - 1) * COLS + x] = 1;
      }
    }
    w.objects.forEach((o, index) => {
      o.index = index;
      const def = ITEMS[o.id];
      const cells = placementCells(o);
      cells.forEach(([x, y]) => { if (inGrid(x, y)) w.occ[y * COLS + x] = o; });
      if (def.kind === 'foudre') return;
      if (def.kind !== 'pointes') cells.forEach(([x, y]) => { if (inGrid(x, y)) { w.solid[y * COLS + x] = 1; w.cellObj[y * COLS + x] = o; } });
      const dir = rotDir(def, o.rot);
      const [x0, y0] = cells[0];
      if (def.kind === 'pointes') {
        w.spikes.push({ owner: o.owner, x: x0 * T, y: y0 * T, w: T, h: T, dir, obj: o });
      } else if (def.kind === 'fan') {
        const [dx, dy] = DIRS[dir];
        let n = 0;
        let fx = x0 + dx, fy = y0 + dy;
        while (n < 4 && inGrid(fx, fy) && !w.solid[fy * COLS + fx]) { n++; fx += dx; fy += dy; }
        if (n > 0) {
          const rx = dx > 0 ? (x0 + 1) * T : dx < 0 ? (x0 - n) * T : x0 * T;
          const ry = dy > 0 ? (y0 + 1) * T : dy < 0 ? (y0 - n) * T : y0 * T;
          w.fans.push({ x: rx, y: ry, w: dx !== 0 ? n * T : T, h: dy !== 0 ? n * T : T, dir, obj: o });
        }
      } else if (def.kind === 'arbalete' || def.kind === 'baliste') {
        w.turrets.push({ obj: o, owner: o.owner, kind: def.kind, dir, x: x0 * T + T / 2, y: y0 * T + T / 2, cx: x0, cy: y0 });
      }
    });
    // Moving hazards come from turrets: their paths are precomputed once the solids are known.
    w.turrets.forEach((t, i) => {
      t.period = t.kind === 'arbalete' ? 100 : 150;
      t.phase = 80 + (i * 37) % t.period;
      t.r = t.kind === 'arbalete' ? 5 : 8;
      t.path = turretPath(w, t);
    });
    w.flags = level.flags;
    return w;
  }

  function solidCell(w, cx, cy, noBorder) {
    if (cx < 0 || cx >= COLS) return !noBorder;
    if (cy < 0 || cy >= ROWS) return false;
    return w.solid[cy * COLS + cx] === 1;
  }

  function turretPath(w, t) {
    const [dx, dy] = DIRS[t.dir];
    const speed = t.kind === 'arbalete' ? 5.5 : 3.8;
    let x = t.x + dx * (T / 2), y = t.y + dy * (T / 2);
    let vx = dx * speed, vy = dy * speed;
    if (t.kind === 'baliste') vy -= 1.8;
    const path = [];
    for (let i = 0; i < 420; i++) {
      x += vx; y += vy;
      if (t.kind === 'baliste') vy += 0.09;
      if (x < -20 || x > W + 20 || y > H + 20 || y < -200) break;
      const cx = Math.floor(x / T), cy = Math.floor(y / T);
      if (cy >= 0 && solidCell(w, cx, cy)) break;
      path.push([x, y]);
    }
    return path;
  }

  // Projectiles alive at absolute frame F (a pure function of the turrets)
  function projectilesAt(w, F) {
    const out = [];
    for (let i = 0; i < w.turrets.length; i++) {
      const t = w.turrets[i], len = t.path.length;
      if (!len) continue;
      const hi = Math.floor((F - t.phase) / t.period);
      const lo = Math.ceil((F - len + 1 - t.phase) / t.period);
      for (let k = Math.max(0, lo); k <= hi; k++) {
        const age = F - (t.phase + k * t.period);
        if (age >= 0 && age < len) out.push({ x: t.path[age][0], y: t.path[age][1], r: t.r, owner: t.owner, kind: t.kind });
      }
    }
    return out;
  }

  function hitSolid(w, x, y, pw, ph, noBorder) {
    const x0 = Math.floor(x / T), x1 = Math.floor((x + pw - 0.001) / T);
    const y0 = Math.floor(y / T), y1 = Math.floor((y + ph - 0.001) / T);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) if (solidCell(w, cx, cy, noBorder)) return true;
    }
    return false;
  }

  function newPlayer(x, y) {
    return { x: x - PW / 2, y: y - PH, w: PW, h: PH, vx: 0, vy: 0, ground: false, wall: 0, coy: 0, buf: 0, face: 1, belt: 0, anim: 0, jumped: false, lastWall: 0 };
  }

  function overlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  // inp = { l, r, jp, jh, run }: walking is slower, holding run gives the full speed.
  // blockers: the other characters (only used when collisions are on); one that already overlaps is ignored
  // until it is left, so characters sharing a start cell can part.
  function stepPlayer(w, p, inp, blockers) {
    let bl = null;
    if (OPT.collide && blockers && blockers.length) {
      bl = blockers.filter((b) => b !== p && !overlap(p.x, p.y, p.w, p.h, b.x, b.y, b.w, b.h));
      if (!bl.length) bl = null;
    }
    const target = ((inp.r ? 1 : 0) - (inp.l ? 1 : 0)) * (inp.run ? RUN : WALK);
    const accel = p.ground ? ACC_G : ACC_A;
    if (target !== 0) {
      p.face = target > 0 ? 1 : -1;
      if (p.vx < target) p.vx = Math.min(target, p.vx + accel);
      else if (p.vx > target) p.vx = Math.max(target, p.vx - accel);
    } else {
      const f = p.ground ? FRIC_G : FRIC_A;
      p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
    }
    if (p.ground) p.coy = 6; else if (p.coy > 0) p.coy--;
    if (inp.jp) p.buf = 7; else if (p.buf > 0) p.buf--;
    p.jumped = false;
    if (p.buf > 0) {
      if (p.coy > 0) { p.vy = -JUMP; p.buf = 0; p.coy = 0; p.jumped = true; }
      else if (p.wall !== 0 && !p.ground && (OPT.wallInf || p.wall !== p.lastWall)) { p.lastWall = p.wall; p.vy = -WJ_Y; p.vx = -p.wall * WJ_X; p.face = -p.wall; p.buf = 0; p.jumped = true; }
    }
    if (!inp.jh && p.vy < -3.2) p.vy = -3.2;
    p.vy = Math.min(MAXFALL, p.vy + GRAV);
    if (p.wall !== 0 && !p.ground && p.vy > WALLSLIDE && ((p.wall < 0 && inp.l) || (p.wall > 0 && inp.r))) p.vy = WALLSLIDE;
    for (let i = 0; i < w.fans.length; i++) {
      const f = w.fans[i];
      if (!overlap(p.x, p.y, p.w, p.h, f.x, f.y, f.w, f.h)) continue;
      const [dx, dy] = DIRS[f.dir];
      if (dy < 0) p.vy = Math.max(-5.2, p.vy - 1.1);
      else if (dy > 0) p.vy = Math.min(MAXFALL, p.vy + 0.6);
      else p.vx = Math.max(-5, Math.min(5, p.vx + dx * 0.55));
    }
    // X then Y, with resolution against the solid grid
    let dx = p.vx + (p.ground ? p.belt : 0);
    p.x += dx;
    if (hitSolid(w, p.x, p.y, p.w, p.h)) {
      if (dx > 0) p.x = Math.floor((p.x + p.w) / T) * T - p.w - 0.001;
      else p.x = Math.floor(p.x / T) * T + T + 0.001;
      p.vx = 0;
    }
    if (bl) {
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (!overlap(p.x, p.y, p.w, p.h, b.x, b.y, b.w, b.h)) continue;
        if (dx > 0) p.x = b.x - p.w - 0.001; else if (dx < 0) p.x = b.x + b.w + 0.001;
        p.vx = 0;
      }
    }
    const falling = p.vy > 0;
    p.y += p.vy;
    let landed = false;
    if (hitSolid(w, p.x, p.y, p.w, p.h)) {
      if (p.vy > 0) { p.y = Math.floor((p.y + p.h) / T) * T - p.h - 0.001; landed = true; }
      else p.y = Math.floor(p.y / T) * T + T + 0.001;
      p.vy = 0;
    }
    let onBody = false;
    if (bl) {
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (!overlap(p.x, p.y, p.w, p.h, b.x, b.y, b.w, b.h)) continue;
        if (p.vy > 0) { p.y = b.y - p.h - 0.001; landed = true; } else if (p.vy < 0) p.y = b.y + b.h + 0.001;
        p.vy = 0;
      }
      for (let i = 0; i < bl.length && !onBody; i++) onBody = overlap(p.x, p.y + 1, p.w, p.h, bl[i].x, bl[i].y, bl[i].w, bl[i].h);
    }
    p.ground = hitSolid(w, p.x, p.y + 1, p.w, p.h) || onBody;
    if (p.ground) p.lastWall = 0;
    p.wall = 0;
    if (!p.ground) {
      // The edges of the screen stop you; they only give wall bounces when infinite bounces are on
      const edge = OPT.wallInf && p.y >= 80;    // a bounce rises about 90 px: this keeps the climber inside the picture
      if (hitSolid(w, p.x - 1, p.y, p.w, p.h, !edge)) p.wall = -1;
      else if (hitSolid(w, p.x + 1, p.y, p.w, p.h, !edge)) p.wall = 1;
    }
    p.belt = 0;
    if (p.ground) {
      const cx = Math.floor((p.x + p.w / 2) / T), cy = Math.floor((p.y + p.h + 1) / T);
      const obj = cy >= 0 && cy < ROWS ? w.cellObj[cy * COLS + cx] : null;
      if (obj) {
        const def = ITEMS[obj.id];
        if (def.kind === 'ressort' && (landed || falling)) {
          const dir = rotDir(def, obj.rot);
          p.vy = -SPRING; p.ground = false; p.coy = 0; p.buf = 0;
          if (dir === 1) p.vx = 5.2; else if (dir === 3) p.vx = -5.2;
          p.sprung = 12;
        } else if (def.kind === 'tapis') p.belt = rotDir(def, obj.rot) === 1 ? 1.5 : -1.5;
      }
    }
    if (p.sprung) p.sprung--;
    p.anim += Math.abs(p.vx) * 0.12;
    return p;
  }

  // Death and flag check. dyn = also test the moving hazards at absolute frame F.
  function checkPlayer(w, p, F, dyn) {
    if (p.y > H + 30) return { dead: 'pit', owner: -1 };
    const ix = p.x + 3, iy = p.y + 3, iw = p.w - 6, ih = p.h - 6;
    const x0 = Math.floor(ix / T), x1 = Math.floor((ix + iw) / T), y0 = Math.floor(iy / T), y1 = Math.floor((iy + ih) / T);
    for (let cy = Math.max(0, y0); cy <= Math.min(ROWS - 1, y1); cy++) {
      for (let cx = Math.max(0, x0); cx <= Math.min(COLS - 1, x1); cx++) {
        const c = w.level.grid[cy][cx];
        if (c === '~' && overlap(ix, iy, iw, ih, cx * T, cy * T + 6, T, T - 6)) return { dead: 'lava', owner: -1 };
        if (c === '^' && overlap(ix, iy, iw, ih, cx * T + 3, cy * T + 14, T - 6, 16)) return { dead: 'pointes', owner: -1 };
      }
    }
    for (let i = 0; i < w.spikes.length; i++) {
      const s = w.spikes[i];
      if (overlap(ix, iy, iw, ih, s.x + 2, s.y + 1, s.w - 4, s.h - 1)) return { dead: 'pointes', owner: s.owner };
    }
    if (dyn) {
      const list = projectilesAt(w, F);
      for (let i = 0; i < list.length; i++) {
        const q = list[i];
        if (overlap(ix, iy, iw, ih, q.x - q.r, q.y - q.r, q.r * 2, q.r * 2)) return { dead: q.kind, owner: q.owner };
      }
    }
    for (let i = 0; i < w.flags.length; i++) {
      const f = w.flags[i];
      if (overlap(p.x, p.y, p.w, p.h, f.cx * T + 6, (f.cy - 1) * T, T - 12, 2 * T)) return { flag: f };
    }
    return {};
  }

  function canPlace(w, pl) {
    const def = ITEMS[pl.id];
    const cells = placementCells(pl);
    for (const [x, y] of cells) if (!inGrid(x, y)) return false;
    if (def.kind === 'foudre') return true;
    for (const [x, y] of cells) {
      if (w.noBuild[y * COLS + x] || w.occ[y * COLS + x]) return false;
    }
    return true;
  }

  function spawnPoints(level, count) {
    const out = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (level.grid[y][x] === 'S') out.push({ x: x * T + T / 2, y: (y + 1) * T });
    if (!out.length) out.push({ x: 60, y: 450 });
    const res = [];
    for (let i = 0; i < count; i++) res.push(out[Math.min(out.length - 1, Math.round(i * (out.length - 1) / Math.max(1, count - 1)))] || out[0]);
    return res;
  }

  root.Cursus = Object.assign(root.Cursus || {}, {
    T, COLS, ROWS, W, H, PW, PH, WALK, RUN, JUMP, options: OPT, setOptions, GRAV, ITEMS, ITEM_IDS, DIRS,
    rotatedCells, placementCells, bbox, rotDir, inGrid, buildWorld, solidCell, projectilesAt, hitSolid,
    newPlayer, stepPlayer, checkPlayer, canPlace, spawnPoints, overlap
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Cursus;
})(typeof window !== 'undefined' ? window : globalThis);
