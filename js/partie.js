/*
 * One match: cards -> placing -> race -> score, round after round, until a team reaches the target.
 * Pure logic, driven by tick(held) once per frame (60 per second). Also used headless to test the AI.
 *
 * cfg = { level: 0..5, slots: [{ human, team, look }], target, pFirst, pOther, pHit, perTurn, ai, teams, wallInf, collide }
 * held[i] = { l, r, u, d, a, b, c } for human slots (c: run; b also runs during the race).
 */
(function (root) {
  'use strict';
  const C = root.Cursus;
  const { T, COLS, ROWS, ITEMS, ITEM_IDS } = C;

  const DEFAULTS = { level: 0, target: 10, pFirst: 3, pOther: 1, pHit: 2, perTurn: 1, ai: 'normal', teams: false, wallInf: false, collide: false };
  const POSE_FRAMES = 60 * 25;
  const RACE_FRAMES = 60 * 45;
  const AFTER_FIRST = 60 * 8;
  const GO_FRAMES = 150;
  const BILAN_FRAMES = 200;
  const REPEAT_FIRST = 14, REPEAT_NEXT = 5;
  const MAX_ROUNDS = 30;
  const MAX_OBJECTS = 16;       // the oldest ruins crumble beyond this, so the course stays readable

  const BLANK = { l: false, r: false, u: false, d: false, a: false, b: false, c: false };

  class Partie {
    constructor(cfg, rng) {
      this.cfg = Object.assign({}, DEFAULTS, cfg);
      this.rng = rng || Math.random;
      this.level = C.LEVELS[this.cfg.level];
      this.slots = this.cfg.slots.map((s, i) => ({
        i, human: !!s.human, team: this.cfg.teams ? i % 2 : i, look: s.look || null,
        prev: Object.assign({}, BLANK), hold: { l: 0, r: 0, u: 0, d: 0 },
        picks: [], queue: [], cur: null, ready: false, cursorIdx: 0,
        p: null, alive: false, done: false, flagRank: -1, gain: 0, gainWhy: [], deathBy: null, racer: null, delay: 0, aiPlan: null
      }));
      this.teamScore = [];
      this.slots.forEach((s) => { if (this.teamScore[s.team] === undefined) this.teamScore[s.team] = 0; });
      for (let i = 0; i < this.teamScore.length; i++) if (this.teamScore[i] === undefined) this.teamScore[i] = 0;
      this.objects = [];
      this.world = C.buildWorld(this.level, this.objects);
      this.round = 0;
      this.phase = 'init';
      this.timer = 0;
      this.frame = 0;
      this.events = [];
      this.winner = -1;
      this.finishOrder = [];
      this.cards = [];
      this.lastBlast = [];
      this.jobs = [];
      this.budgetMs = Infinity;   // time given to the AI searches per frame (the game sets a few ms)
      this.startRound();
    }

    // ----- Time-sliced jobs (AI searches) -----
    startJob(gen, done) { this.jobs.push({ gen, done }); }
    pump(ms) {
      const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const end = now() + ms;
      while (this.jobs.length) {
        const job = this.jobs.shift();
        const r = job.gen.next();
        if (r.done) job.done(r.value); else this.jobs.push(job);
        if (ms !== Infinity && now() >= end) break;
      }
    }

    emit(type, data) { this.events.push(Object.assign({ type }, data)); }
    drainEvents() { const e = this.events; this.events = []; return e; }

    // ----- Round flow -----
    startRound() {
      this.round++;
      this.jobs = [];
      this.phase = 'cartes';
      this.timer = 0;
      const n = this.slots.length * this.cfg.perTurn + 2;
      const pool = [];
      ITEM_IDS.forEach((id) => { const copies = ITEMS[id].family === 'build' ? 2 : 1; for (let k = 0; k < copies; k++) pool.push(id); });
      const cards = [];
      for (let k = 0; k < n; k++) {
        const idx = Math.floor(this.rng() * pool.length);
        cards.push({ id: pool[idx], takenBy: -1 });
        if (pool.length > 6) pool.splice(idx, 1);
      }
      this.cards = cards;
      this.slots.forEach((s, i) => {
        s.picks = []; s.queue = []; s.cur = null; s.ready = false; s.cursorIdx = Math.min(cards.length - 1, i);
        s.gain = 0; s.gainWhy = []; s.hitDone = false; s.p = null; s.alive = false; s.done = false; s.flagRank = -1; s.deathBy = null; s.racer = null;
        s.delay = 50 + Math.floor(this.rng() * 80) + i * 25;
        s.aiPlan = null; s.planning = false; s.picking = false;
      });
      this.emit('round', { round: this.round });
    }

    // Input edges from held buttons, with key repeat on directions
    edges(slot, h) {
      const e = {};
      ['a', 'b'].forEach((k) => { e[k] = !!h[k] && !slot.prev[k]; });
      ['l', 'r', 'u', 'd'].forEach((k) => {
        if (h[k]) {
          slot.hold[k]++;
          e[k] = slot.hold[k] === 1 || (slot.hold[k] > REPEAT_FIRST && (slot.hold[k] - REPEAT_FIRST) % REPEAT_NEXT === 0);
        } else { slot.hold[k] = 0; e[k] = false; }
      });
      slot.prev = Object.assign({}, BLANK, h);
      return e;
    }

    tick(held) {
      this.frame++;
      C.setOptions(this.cfg);
      const edges = this.slots.map((s) => this.edges(s, s.human ? (held && held[s.i]) || BLANK : BLANK));
      if (this.phase === 'cartes') this.tickCards(edges);
      else if (this.phase === 'pose') this.tickPlace(edges);
      else if (this.phase === 'course') this.tickRace(held);
      else if (this.phase === 'bilan') this.tickBilan();
      if (this.jobs.length) this.pump(this.budgetMs);
    }

    // ----- Cards -----
    tickCards(edges) {
      this.timer++;
      this.slots.forEach((s) => {
        if (s.picks.length >= this.cfg.perTurn) return;
        if (s.human) {
          const e = edges[s.i];
          const n = this.cards.length;
          if (e.l) { s.cursorIdx = (s.cursorIdx + n - 1) % n; this.emit('move', { slot: s.i }); }
          if (e.r) { s.cursorIdx = (s.cursorIdx + 1) % n; this.emit('move', { slot: s.i }); }
          if (e.u) s.cursorIdx = (s.cursorIdx + n - Math.min(5, n)) % n;
          if (e.d) s.cursorIdx = (s.cursorIdx + Math.min(5, n)) % n;
          if (e.a && this.cards[s.cursorIdx].takenBy < 0) this.take(s, s.cursorIdx);
        } else {
          if (s.delay-- > 0 || s.picking) return;
          s.picking = true;
          this.startJob(C.IA.pickCardGen(this, s, this.rng), (idx) => {
            s.picking = false;
            if (s.picks.length >= this.cfg.perTurn || this.phase !== 'cartes') return;
            if (idx < 0 || this.cards[idx].takenBy >= 0) {
              const free = this.cards.map((c, i) => (c.takenBy < 0 ? i : -1)).filter((i) => i >= 0);
              idx = free.length ? free[Math.floor(this.rng() * free.length)] : -1;
            }
            if (idx >= 0) this.take(s, idx);
            s.delay = 30 + Math.floor(this.rng() * 50);
          });
        }
      });
      const pending = this.slots.filter((s) => s.picks.length < this.cfg.perTurn);
      // The human who dithers too long gets a random card
      if (this.timer > 60 * 20) pending.forEach((s) => {
        const free = this.cards.map((c, i) => (c.takenBy < 0 ? i : -1)).filter((i) => i >= 0);
        if (free.length) this.take(s, free[Math.floor(this.rng() * free.length)]);
      });
      if (this.slots.every((s) => s.picks.length >= this.cfg.perTurn)) this.startPlacing();
    }

    take(slot, idx) {
      const card = this.cards[idx];
      if (!card || card.takenBy >= 0) return;
      card.takenBy = slot.i;
      slot.picks.push(card.id);
      this.emit('pick', { slot: slot.i, id: card.id });
      // move other humans off a card that has just gone
      this.slots.forEach((o) => {
        if (o.human && o.picks.length < this.cfg.perTurn && this.cards[o.cursorIdx].takenBy >= 0) {
          for (let k = 1; k <= this.cards.length; k++) {
            const j = (o.cursorIdx + k) % this.cards.length;
            if (this.cards[j].takenBy < 0) { o.cursorIdx = j; break; }
          }
        }
      });
    }

    // ----- Placing -----
    startPlacing() {
      this.phase = 'pose';
      this.timer = 0;
      this.slots.forEach((s) => {
        s.queue = s.picks.slice();
        s.ready = false;
        this.nextItem(s);
      });
    }

    nextItem(s) {
      const id = s.queue.shift();
      if (!id) { s.cur = null; s.ready = true; return; }
      const b = C.bbox(id, 0);
      s.cur = { id, cx: Math.floor((COLS - b.w) / 2), cy: Math.floor((ROWS - b.h) / 2) - 2, rot: 0 };
      if (!s.human) { s.aiPlan = null; s.planning = false; s.delay = 25 + Math.floor(this.rng() * 50); }
    }

    clampCursor(c) {
      const b = C.bbox(c.id, c.rot);
      c.cx = Math.max(0, Math.min(COLS - b.w, c.cx));
      c.cy = Math.max(0, Math.min(ROWS - b.h, c.cy));
    }

    tickPlace(edges) {
      this.timer++;
      this.slots.forEach((s) => {
        if (s.ready) return;
        const c = s.cur;
        if (s.human) {
          const e = edges[s.i];
          if (e.l) c.cx--; if (e.r) c.cx++; if (e.u) c.cy--; if (e.d) c.cy++;
          if (e.b) { c.rot = (c.rot + 1) % ITEMS[c.id].rots; this.emit('rotate', { slot: s.i }); }
          this.clampCursor(c);
          if (e.a) this.tryPlace(s);
        } else {
          if (s.delay > 0) { s.delay--; return; }
          if (!s.aiPlan) {
            if (!s.planning) {
              s.planning = true;
              const mine = c;
              this.startJob(C.IA.placementGen(this, s, c.id, this.rng), (pl) => {
                s.planning = false;
                if (s.cur === mine) s.aiPlan = pl || { discard: true };
              });
            }
            return;
          }
          const goal = s.aiPlan;
          if (goal.discard) { this.emit('discard', { slot: s.i, id: c.id }); this.nextItem(s); return; }
          if (c.rot !== goal.rot && this.frame % 6 === 0) { c.rot = (c.rot + 1) % ITEMS[c.id].rots; }
          if (this.frame % 2 === 0) {
            if (c.cx < goal.cx) c.cx++; else if (c.cx > goal.cx) c.cx--;
            if (c.cy < goal.cy) c.cy++; else if (c.cy > goal.cy) c.cy--;
          }
          if (c.cx === goal.cx && c.cy === goal.cy && c.rot === goal.rot) {
            if (!this.tryPlace(s)) { this.emit('discard', { slot: s.i, id: c.id }); this.nextItem(s); }
          }
        }
      });
      if (this.timer > POSE_FRAMES) {
        // Out of time: place where the cursor is, or anywhere valid, or lose the item
        this.slots.forEach((s) => {
          while (!s.ready) {
            if (!this.tryPlace(s)) {
              const pl = C.IA.randomPlacement(this, s.cur.id, this.rng, null);
              if (pl) { Object.assign(s.cur, pl); this.tryPlace(s); } else this.nextItem(s);
            }
          }
        });
      }
      if (this.slots.every((s) => s.ready)) this.finishPlacing();
    }

    tryPlace(s) {
      const c = s.cur;
      if (!C.canPlace(this.world, c)) { this.emit('deny', { slot: s.i }); return false; }
      const o = { id: c.id, cx: c.cx, cy: c.cy, rot: c.rot, owner: s.i };
      this.pendingObjects = this.pendingObjects || [];
      // Everyone places at the same time: the world must know it now so two items never overlap
      this.objects.push(o);
      this.world = C.buildWorld(this.level, this.objects);
      this.emit('place', { slot: s.i, id: c.id });
      this.nextItem(s);
      return true;
    }

    finishPlacing() {
      // Lightning removes what it covers (not the other lightning, not the level)
      this.lastBlast = [];
      const bolts = this.objects.filter((o) => ITEMS[o.id].kind === 'foudre');
      bolts.forEach((b) => {
        const cells = C.placementCells(b);
        this.objects.forEach((o) => {
          if (o === b || ITEMS[o.id].kind === 'foudre' || o.dead) return;
          const mine = C.placementCells(o);
          if (mine.some(([x, y]) => cells.some(([bx, by]) => bx === x && by === y))) { o.dead = true; this.lastBlast.push({ id: o.id, cx: o.cx, cy: o.cy }); }
        });
      });
      if (this.lastBlast.length) this.emit('blast', { count: this.lastBlast.length });
      this.objects = this.objects.filter((o) => !o.dead && ITEMS[o.id].kind !== 'foudre');
      this.crumbled = 0;
      while (this.objects.length > MAX_OBJECTS) { this.objects.shift(); this.crumbled++; }
      if (this.crumbled) this.emit('crumble', { count: this.crumbled });
      this.world = C.buildWorld(this.level, this.objects);
      this.startRace();
    }

    // ----- Race -----
    startRace() {
      this.phase = 'course';
      this.timer = 0;
      this.raceFrame = 0;
      this.finishOrder = [];
      this.firstAt = -1;
      this.humansOut = 0;
      const sp = C.spawnPoints(this.level, this.slots.length);
      this.slots.forEach((s, i) => {
        const at = sp[(i + this.round) % this.slots.length];   // the places turn from round to round
        s.p = C.newPlayer(at.x, at.y);
        s.p.look = s.look;
        s.alive = true; s.done = false; s.deathBy = null; s.flagRank = -1; s.gain = 0; s.gainWhy = []; s.hitDone = false;
        s.racer = s.human ? null : new C.IA.Racer(this.world, this.cfg.ai, this.rng, (gen, done) => this.startJob(gen, done));
      });
      this.emit('go', {});
    }

    tickRace(held) {
      this.timer++;
      const countdown = this.timer <= GO_FRAMES;
      if (countdown) {
        // Players stand still until the start: they only settle on the ground
        this.slots.forEach((s) => {
          C.stepPlayer(this.world, s.p, BLANK);
          if (this.timer === 4 && s.racer) s.racer.begin(s.p, 0, 0);
        });
        return;
      }
      this.raceFrame++;
      const F = this.raceFrame;
      const n = this.slots.length;
      for (let k = 0; k < n; k++) {
        const s = this.slots[(k + this.round) % n];   // the order turns, so a tie is not always won by J1
        if (!s.alive || s.done) continue;
        // Characters still running are solid for each other when collisions are on
        const others = this.cfg.collide ? this.slots.filter((o) => o !== s && o.alive && !o.done && o.p).map((o) => o.p) : null;
        let inp;
        if (s.human) {
          const h = (held && held[s.i]) || BLANK;
          const jp = (h.a || h.u) && !(s.prevJump);
          s.prevJump = h.a || h.u;
          inp = { l: h.l, r: h.r, jp, jh: h.a || h.u, run: !!(h.c || h.b) };
        } else inp = s.racer.act(s.p, F);
        C.stepPlayer(this.world, s.p, inp, others);
        if (s.p.jumped) this.emit('jump', { slot: s.i });
        const res = C.checkPlayer(this.world, s.p, F, true);
        if (res.dead) this.kill(s, res);
        else if (res.flag) this.reach(s, res.flag);
      }
      const active = this.slots.filter((s) => s.alive && !s.done);
      // When every human is out (dead or at the flag), the computers get ten more seconds, not the whole clock
      const anyHuman = this.slots.some((s) => s.human);
      if (anyHuman && !active.some((s) => s.human)) this.humansOut++;
      const over = !active.length || this.raceFrame > RACE_FRAMES || this.humansOut > 600 || (this.firstAt >= 0 && this.raceFrame - this.firstAt > AFTER_FIRST);
      if (over) this.endRace();
    }

    kill(s, res) {
      s.alive = false; s.deathBy = res.dead;
      this.emit('death', { slot: s.i, why: res.dead });
      const o = res.owner;
      if (o >= 0 && o !== s.i && this.slots[o].team !== s.team && !this.slots[o].hitDone) {
        this.slots[o].hitDone = true;     // one hit bonus per owner and round, so a lone turret cannot decide a match
        this.award(this.slots[o], this.cfg.pHit, 'touche');
      }
    }

    reach(s, flag) {
      s.done = true; s.flagRank = flag.rank;
      const first = this.finishOrder.length === 0;
      this.finishOrder.push(s.i);
      if (first) this.firstAt = this.raceFrame;
      const bonus = Math.floor(flag.rank / 2);
      this.award(s, (first ? this.cfg.pFirst : this.cfg.pOther) + bonus, first ? 'drapeau le premier' : 'drapeau');
      this.emit('flag', { slot: s.i, first, rank: flag.rank });
    }

    award(s, points, why) {
      if (points <= 0) return;
      this.teamScore[s.team] += points;
      s.gain += points; s.gainWhy.push(why);
      this.emit('points', { slot: s.i, points, why });
    }

    endRace() {
      this.phase = 'bilan';
      this.timer = 0;
      this.emit('bilan', {});
    }

    tickBilan() {
      this.timer++;
      if (this.timer < BILAN_FRAMES) return;
      const max = Math.max(...this.teamScore);
      const leaders = this.teamScore.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0);
      // Past the round limit the leader takes it, even on a tie (the first listed), so a match always ends
      const limit = this.round >= MAX_ROUNDS;
      if ((max >= this.cfg.target && leaders.length === 1) || limit) {
        this.winner = leaders[0];
        this.phase = 'fin';
        this.emit('fin', { team: this.winner });
        return;
      }
      this.startRound();
    }

    // Convenience for the UI
    get human() { return this.slots.filter((s) => s.human); }
  }

  C.Partie = Partie;
  C.BLANK = BLANK;
  if (typeof module !== 'undefined' && module.exports) module.exports = Partie;
})(typeof window !== 'undefined' ? window : globalThis);
