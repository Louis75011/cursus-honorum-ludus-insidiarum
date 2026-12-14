/*
 * Computer players. The race planner is an A* search over macro actions (5 frames each) that replays the
 * real physics, so a plan found here is a plan the player can actually follow.
 *   facile    : static hazards ignored, hesitates, picks and places roughly
 *   normal    : avoids fixed hazards, builds where the search says it helps, places traps near its own route
 *   difficile : also times the arrows and balls, checks that its own traps leave it a way through
 *
 * Searches are generators: they give the hand back every few milliseconds so that the game stays smooth.
 * The game pumps them (Partie.pump); Node tests run them to the end (runSync).
 */
(function (root) {
  'use strict';
  const C = root.Cursus;
  const { T, COLS, ROWS, ITEMS } = C;
  const MACRO = 5;
  const RUN_SPEED = 3.0;
  const W_H = 3;       // weight of the distance estimate: greedier is faster
  const SLICE = 40;    // expansions between two hand-backs
  const LAG = 45;      // frames an AI stands still while it plans in the middle of a race
  const ACTIONS = [
    { d: 1, j: 0 }, { d: 1, j: 1 }, { d: -1, j: 0 }, { d: -1, j: 1 }, { d: 0, j: 0 }, { d: 0, j: 1 }
  ];
  const NOTHING = { l: false, r: false, jp: false, jh: false, run: false };

  function goalDistance(p, goals) {
    let best = Infinity;
    for (let i = 0; i < goals.length; i++) {
      const g = goals[i];
      const dx = Math.abs(p.x + p.w / 2 - (g.cx * T + T / 2));
      const dy = Math.abs(p.y + p.h / 2 - (g.cy * T + T / 2));
      const d = dx + dy * 1.4;
      if (d < best) best = d;
    }
    return best;
  }

  class Heap {
    constructor() { this.a = []; }
    push(n) {
      const a = this.a; a.push(n);
      let i = a.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
    }
    pop() {
      const a = this.a, top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < a.length && a[l].f < a[m].f) m = l;
          if (r < a.length && a[r].f < a[m].f) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]]; i = m;
        }
      }
      return top;
    }
    get size() { return this.a.length; }
  }

  // Coarse key: grounded states ignore speed, flying ones keep a rough idea of it.
  function keyOf(p, j) {
    const base = ((p.x / 8) | 0) + ',' + ((p.y / 8) | 0) + ',' + j;
    if (p.ground) return base + 'G' + Math.round(p.vx / 3);
    return base + ',' + Math.round(p.vx / 2.5) + ',' + Math.round(p.vy / 4) + ',' + (p.wall + 1);
  }

  function finish(node, reached, flag) {
    const actions = [], states = [];
    for (let n = node; n && n.act; n = n.parent) { actions.push(n.act); states.push(n.p); }
    actions.reverse(); states.reverse();
    return { actions, states, reached, flag, h: node.h, g: node.g, end: node.p };
  }

  /*
   * searchGen(world, start, goals, { budget, dyn, frame }) -> { actions, states, reached, h, g, end }
   * dyn: also time the moving hazards. frame: absolute frame of the start state.
   */
  function* searchGen(world, start, goals, opt) {
    const budget = (opt && opt.budget) || 1500;
    const dyn = !!(opt && opt.dyn);
    const F0 = (opt && opt.frame) || 0;
    const heap = new Heap();
    const seen = new Set();
    const first = { p: Object.assign({}, start), g: 0, h: goalDistance(start, goals), j: 0, parent: null, act: null, f: 0 };
    heap.push(first);
    let best = first, expansions = 0;
    while (heap.size && expansions < budget) {
      const n = heap.pop();
      const k = keyOf(n.p, n.j);
      if (seen.has(k)) continue;
      seen.add(k);
      expansions++;
      if (expansions % SLICE === 0) yield;
      for (let ai = 0; ai < ACTIONS.length; ai++) {
        const a = ACTIONS[ai];
        const p2 = Object.assign({}, n.p);
        let dead = false, flag = null;
        for (let s = 0; s < MACRO; s++) {
          C.stepPlayer(world, p2, { l: a.d < 0, r: a.d > 0, jp: a.j === 1 && s === 0 && n.j === 0, jh: a.j === 1, run: true });
          const res = C.checkPlayer(world, p2, F0 + n.g + s + 1, dyn);
          if (res.dead) { dead = true; break; }
          if (res.flag) { flag = res.flag; break; }
        }
        if (dead) continue;
        const h = flag ? 0 : goalDistance(p2, goals);
        const child = { p: p2, g: n.g + MACRO, h, j: a.j, parent: n, act: a, f: 0 };
        child.f = child.g + (h / RUN_SPEED) * W_H;
        if (flag) return finish(child, true, flag);
        if (h < best.h - 0.5 || (Math.abs(h - best.h) <= 0.5 && child.g < best.g)) best = child;
        heap.push(child);
      }
    }
    return finish(best, false, null);
  }

  function runSync(gen) {
    let r;
    do { r = gen.next(); } while (!r.done);
    return r.value;
  }
  function plan(world, start, goals, opt) { return runSync(searchGen(world, start, goals, opt)); }

  // Flag sets an AI is willing to aim for, best first (level 6 has six ranks)
  function goalSets(world, level) {
    const flags = world.flags;
    if (flags.length <= 1) return [flags];
    const rank = (r) => flags.filter((f) => f.rank === r);
    if (level === 'difficile') return [rank(5), rank(3), rank(1)];
    if (level === 'normal') return [rank(3), rank(1)];
    return [rank(1), rank(0)];
  }
  function budgetFor(level, sets) {
    const total = level === 'difficile' ? 3500 : level === 'normal' ? 2500 : 2000;
    return sets > 1 ? Math.max(700, Math.round(total * 0.55)) : total;
  }

  function* planBestGen(world, p, level, frame) {
    const sets = goalSets(world, level);
    let fallback = null;
    for (const goals of sets) {
      const r = yield* searchGen(world, p, goals, { budget: budgetFor(level, sets.length), dyn: level === 'difficile', frame });
      if (r.reached) return r;
      if (!fallback || r.h < fallback.h) fallback = r;
    }
    return fallback;
  }
  function planBest(world, p, level, frame) { return runSync(planBestGen(world, p, level, frame)); }

  // ----- Race controller of one AI slot -----
  class Racer {
    constructor(world, level, rng, schedule) {
      this.world = world; this.level = level; this.rng = rng || Math.random; this.schedule = schedule;
      this.queue = []; this.states = []; this.macro = 0; this.step = 0; this.wait = 0; this.jhPrev = 0;
      this.searching = false; this.startAt = 0; this.ready = false;
    }
    // Begin a search from state p (standing), valid from absolute frame at.
    begin(p, now, at) {
      // Standing where the last (failed) search began: nothing has changed, so rest a little before looking again
      const same = this.lastFail && this.lastPos && Math.abs(p.x - this.lastPos.x) < 6 && Math.abs(p.y - this.lastPos.y) < 6;
      if (same) at += 150;
      this.lastPos = { x: p.x, y: p.y };
      this.searching = true; this.ready = false; this.startAt = at;
      const start = Object.assign({}, p);
      for (let i = 0; i < at - now; i++) C.stepPlayer(this.world, start, NOTHING);
      this.schedule(planBestGen(this.world, start, this.level, at), (r) => {
        this.lastFail = !r.reached;
        this.queue = r.actions.slice(); this.states = r.states.slice(); this.macro = 0; this.step = 0;
        this.searching = false; this.ready = true;
      });
    }
    // Held inputs for this frame
    act(p, frame) {
      if (this.searching) return NOTHING;
      if (!this.ready || this.macro >= this.queue.length) {
        // plan used up (or empty): look again, but only from the ground
        if (p.ground) this.begin(p, frame, frame + LAG);
        return NOTHING;
      }
      if (frame < this.startAt) return NOTHING;
      // Drifted from the plan (a gust of wind, a spring): look again
      if (this.step === 0 && this.macro > 0) {
        const want = this.states[this.macro - 1];
        if (want && (Math.abs(want.x - p.x) > 12 || Math.abs(want.y - p.y) > 12) && p.ground) { this.queue = []; return NOTHING; }
      }
      if (this.level !== 'difficile' && p.ground && this.step === 0 && this.macro > 0 && this.rng() < (this.level === 'facile' ? 0.05 : 0.012)) {
        this.startAt = frame + 10 + Math.floor(this.rng() * 22);
        return NOTHING;
      }
      const a = this.queue[this.macro];
      const prevJ = this.macro > 0 ? this.queue[this.macro - 1].j : this.jhPrev;
      const out = { l: a.d < 0, r: a.d > 0, jp: a.j === 1 && this.step === 0 && prevJ === 0, jh: a.j === 1, run: true };   // the computers always run
      this.step++;
      if (this.step >= MACRO) { this.step = 0; this.macro++; this.jhPrev = a.j; }
      return out;
    }
  }

  // ----- Card choice and placement (generators) -----
  function randomOf(rng, list) { return list[Math.floor(rng() * list.length)]; }

  function* pickCardGen(partie, slot, rng) {
    const avail = partie.cards.map((c, i) => (c.takenBy < 0 ? i : -1)).filter((i) => i >= 0);
    if (!avail.length) return -1;
    const level = partie.cfg.ai;
    if (level === 'facile') return randomOf(rng, avail);
    const sp = C.spawnPoints(partie.level, 1)[0];
    const r = yield* planBestGen(partie.world, C.newPlayer(sp.x, sp.y), level, 0);
    const reach = r.reached;
    const want = [];
    avail.forEach((i) => {
      const f = ITEMS[partie.cards[i].id].family;
      let weight;
      if (!reach) weight = f === 'build' || f === 'move' ? 5 : 1;
      else if (level === 'difficile') weight = f === 'attack' ? 5 : f === 'destroy' && partie.world.objects.length ? 3 : 1;
      else weight = f === 'attack' ? 3 : f === 'build' ? 1 : 2;
      for (let k = 0; k < weight; k++) want.push(i);
    });
    return randomOf(rng, want);
  }

  function randomPlacement(partie, id, rng, near) {
    const w = partie.world;
    for (let t = 0; t < 60; t++) {
      const rot = Math.floor(rng() * ITEMS[id].rots);
      const b = C.bbox(id, rot);
      let cx, cy;
      if (near && rng() < 0.85) { cx = Math.round(near.x / T + (rng() - 0.5) * 8 - b.w / 2); cy = Math.round(near.y / T + (rng() - 0.5) * 6 - b.h / 2); }
      else { cx = 1 + Math.floor(rng() * (COLS - 2 - b.w)); cy = 2 + Math.floor(rng() * (ROWS - 4 - b.h)); }
      cx = Math.max(0, Math.min(COLS - b.w, cx)); cy = Math.max(0, Math.min(ROWS - b.h, cy));
      const pl = { id, cx, cy, rot };
      if (C.canPlace(w, pl)) return pl;
    }
    return null;
  }

  function withObject(partie, pl, owner) {
    return C.buildWorld(partie.level, partie.world.objects.concat([Object.assign({ owner }, pl)]));
  }

  // Where to place an item for an AI slot: { id, cx, cy, rot } or null (discard it)
  function* placementGen(partie, slot, id, rng) {
    const level = partie.cfg.ai;
    const def = ITEMS[id];
    const w = partie.world;
    const sp = C.spawnPoints(partie.level, 1)[0];
    const base = C.newPlayer(sp.x, sp.y);
    const baseline = yield* planBestGen(w, base, level, 0);
    const front = baseline.end;
    if (level === 'facile') {
      if (def.kind === 'foudre') return randomPlacement(partie, id, rng, null);
      return randomPlacement(partie, id, rng, rng() < 0.6 ? { x: front.x + 30, y: front.y } : null);
    }
    if (def.family === 'build' || def.family === 'move') {
      if (baseline.reached && rng() < 0.5) return randomPlacement(partie, id, rng, { x: front.x, y: front.y });
      let best = null, bestScore = Infinity;
      const tries = level === 'difficile' ? 12 : 7;
      for (let t = 0; t < tries; t++) {
        const pl = randomPlacement(partie, id, rng, { x: front.x + 40, y: front.y });
        if (!pl) continue;
        const goals = baseline.reached ? w.flags : goalSets(w, level)[0];
        const r = yield* searchGen(withObject(partie, pl, slot.i), base, goals, { budget: level === 'difficile' ? 900 : 600 });
        const score = r.reached ? -10000 + r.g : r.h;
        if (score < bestScore) { bestScore = score; best = pl; }
      }
      return best;
    }
    if (def.kind === 'foudre') {
      let target = null, load = 0;
      w.objects.forEach((o) => {
        if (o.owner === slot.i || ITEMS[o.id].kind === 'foudre') return;
        let c = 0;
        baseline.states.forEach((s) => { if (Math.abs(s.x - o.cx * T) < 90 && Math.abs(s.y - o.cy * T) < 90) c++; });
        if (c > load) { load = c; target = o; }
      });
      if (!target) return rng() < 0.5 ? randomPlacement(partie, id, rng, null) : null;
      return { id, cx: Math.max(0, Math.min(COLS - 2, target.cx)), cy: Math.max(0, Math.min(ROWS - 2, target.cy)), rot: 0 };
    }
    // Attack item: near the route, such that the AI still has a way through
    const nodes = baseline.states.length ? baseline.states : [base];
    let best = null, bestScore = -Infinity;
    const tries = level === 'difficile' ? 10 : 5;
    for (let t = 0; t < tries; t++) {
      const n = nodes[Math.floor(rng() * nodes.length)];
      const pl = randomPlacement(partie, id, rng, { x: n.x + 30, y: n.y });
      if (!pl) continue;
      const w2 = withObject(partie, pl, slot.i);
      let hit = 0;
      for (let k = 0; k < baseline.states.length; k++) {
        const r = C.checkPlayer(w2, baseline.states[k], k * MACRO, true);
        if (r.dead && r.owner === slot.i) { hit = 1; break; }
      }
      let safe = 1;
      if (level === 'difficile') {
        const mine = yield* searchGen(w2, base, goalSets(w2, level)[0], { budget: 900, dyn: true, frame: 0 });
        safe = mine.reached ? 1 : -1;
      }
      const score = hit * 3 + safe;
      if (score > bestScore) { bestScore = score; best = pl; }
    }
    return best;
  }

  root.Cursus.IA = { plan, planBest, runSync, Racer, pickCardGen, placementGen, randomPlacement, MACRO, LAG, NOTHING };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Cursus.IA;
})(typeof window !== 'undefined' ? window : globalThis);
