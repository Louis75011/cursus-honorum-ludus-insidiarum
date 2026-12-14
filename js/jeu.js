/*
 * Cursus Honorum : Ludus Insidiarum - the application: screens, inputs, sound, save, and the pause menu bridge.
 */
(function () {
  'use strict';
  const C = window.Cursus;
  const R = C.R;
  const { T, COLS, ROWS, W, H, ITEMS } = C;
  const BLANK = { l: false, r: false, u: false, d: false, a: false, b: false, c: false };
  const LEFT_SAFE = 96;       // canvas x right of the floating Pause button (wide when a pad shows its Start hint)
  const introOn = () => !!(window.SalleIntro && window.SalleIntro.active());

  const canvas = document.getElementById('jeu');
  const ctx = canvas.getContext('2d');
  let scale = 1;

  // ----- Save -----
  const SAVE_KEY = 'cursus_honorum_save';
  const DEFAULT_SAVE = () => ({
    looks: [0, 1, 2, 3].map((i) => R.defaultLook(i)),
    setup: { n: 3, slots: ['clavier', 'ia', 'ia', 'ia'], teams: false, target: 10, pFirst: 3, pOther: 1, pHit: 2, perTurn: 1, wallInf: false, collide: false },
    done: [false, false, false, false, false, false],
    wonSix: false
  });
  let save = DEFAULT_SAVE();
  function loadSave() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (raw) {
        const d = DEFAULT_SAVE();
        save = { looks: raw.looks || d.looks, setup: Object.assign(d.setup, raw.setup || {}), done: raw.done || d.done, wonSix: !!raw.wonSix };
        for (let i = 0; i < 4; i++) save.looks[i] = Object.assign(R.defaultLook(i), save.looks[i] || {});
        save.setup.slots[0] = save.setup.slots[0] === 'ia' ? 'clavier' : save.setup.slots[0];
      }
    } catch (e) { save = DEFAULT_SAVE(); }
  }
  function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } }
  loadSave();

  // ----- Sound (synthesised, no audio files) -----
  let actx = null, master = null, sfxVolume = 0.8;
  function audio() {
    if (!actx) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      actx = new A(); master = actx.createGain(); master.gain.value = sfxVolume; master.connect(actx.destination);
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(freq, dur, type, vol, slide, delay) {
    const a = audio();
    if (!a || sfxVolume <= 0) return;
    const t0 = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol || 0.12, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  const SFX = {
    move: () => tone(520, 0.04, 'square', 0.05),
    pick: () => { tone(620, 0.08, 'square', 0.1); tone(930, 0.12, 'square', 0.1, 0, 0.07); },
    place: () => { tone(180, 0.12, 'triangle', 0.2, -60); tone(300, 0.06, 'square', 0.08); },
    rotate: () => tone(700, 0.05, 'triangle', 0.1, 200),
    deny: () => tone(150, 0.14, 'sawtooth', 0.1),
    jump: () => tone(360, 0.14, 'square', 0.07, 320),
    death: () => tone(320, 0.35, 'sawtooth', 0.14, -260),
    flag: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'square', 0.1, 0, i * 0.08)); },
    go: () => { tone(880, 0.3, 'square', 0.14); },
    tick: () => tone(440, 0.08, 'square', 0.1),
    blast: () => { tone(120, 0.4, 'sawtooth', 0.2, -80); tone(900, 0.2, 'square', 0.08, -700); },
    win: () => { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'square', 0.1, 0, i * 0.12)); },
    portal: () => { tone(400, 0.2, 'triangle', 0.15, 500); tone(800, 0.25, 'triangle', 0.12, 400, 0.12); },
    points: () => tone(784, 0.1, 'square', 0.08)
  };
  const play = (name) => { try { SFX[name] && SFX[name](); } catch (e) { /* no audio */ } };

  // ----- Inputs -----
  const down = new Set();
  const KEYS = {
    // c: run (held). During the race b runs too, so Maj, which turns the object while placing, also runs.
    kb1: { l: ['KeyA'], r: ['KeyD'], u: ['KeyW'], d: ['KeyS'], a: ['Space', 'KeyF'], b: ['KeyG', 'KeyR'], c: ['ShiftLeft', 'KeyE'] },
    kb2: { l: ['ArrowLeft'], r: ['ArrowRight'], u: ['ArrowUp'], d: ['ArrowDown'], a: ['Enter', 'NumpadEnter'], b: ['ShiftRight', 'Period', 'Slash'], c: ['ControlRight', 'Numpad0'] }
  };
  KEYS.kbAll = {};
  ['l', 'r', 'u', 'd', 'a', 'b', 'c'].forEach((k) => { KEYS.kbAll[k] = KEYS.kb1[k].concat(KEYS.kb2[k], k === 'b' ? ['ShiftLeft'] : []); });
  const GAME_KEYS = new Set([].concat(...Object.values(KEYS.kbAll)).concat(['Space', 'Enter', 'Tab']));
  window.addEventListener('keydown', (e) => {
    if (window.Salle && window.Salle.isOpen()) return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    down.add(e.code);
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());

  function pads() {
    const list = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    return list.filter((p) => p && p.connected && p.buttons && p.buttons.length >= 4);
  }
  function keyHeld(map) {
    const h = {};
    ['l', 'r', 'u', 'd', 'a', 'b', 'c'].forEach((k) => { h[k] = map[k].some((c) => down.has(c)); });
    return h;
  }
  function padHeld(pad, race) {
    const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
    const ax = pad.axes || [0, 0];
    return { l: b(14) || ax[0] < -0.5, r: b(15) || ax[0] > 0.5, u: !race && (b(12) || ax[1] < -0.5), d: b(13) || ax[1] > 0.5, a: b(0) || b(2), b: b(1) || b(3), c: b(4) || b(5) || b(6) || b(7) };
  }
  function deviceHeld(dev, race, setup) {
    if (window.Salle && window.Salle.isOpen()) return BLANK;
    if (dev === 'clavier') {
      const other = setup && setup.slots.slice(0, setup.n).some((d) => d === 'clavier2');
      return keyHeld(other ? KEYS.kb1 : KEYS.kbAll);
    }
    if (dev === 'clavier2') return keyHeld(KEYS.kb2);
    const m = /^manette(\d)$/.exec(dev);
    if (m) { const p = pads()[Number(m[1]) - 1]; return p ? padHeld(p, race) : BLANK; }
    return BLANK;
  }
  // Menu input: the keyboard and EVERY connected pad each have their own edges and key repeat, merged with "or",
  // so two players can browse and confirm at the same time with their own pads.
  const sources = new Map();
  function menuEdges(frozen) {
    const open = window.Salle && window.Salle.isOpen();
    const held = new Map();
    held.set('clavier', keyHeld(KEYS.kbAll));
    Array.from(navigator.getGamepads ? navigator.getGamepads() : []).forEach((p, i) => {
      if (p && p.connected && p.buttons && p.buttons.length >= 4) held.set('manette' + i, padHeld(p, false));
    });
    const out = {};
    held.forEach((h, id) => {
      const st = sources.get(id) || { prev: Object.assign({}, BLANK), hold: { l: 0, r: 0, u: 0, d: 0 } };
      sources.set(id, st);
      ['a', 'b'].forEach((k) => { if (h[k] && !st.prev[k] && !open && !frozen) out[k] = true; });
      ['l', 'r', 'u', 'd'].forEach((k) => {
        if (h[k]) {
          st.hold[k]++;
          if (!open && !frozen && (st.hold[k] === 1 || (st.hold[k] > 18 && (st.hold[k] - 18) % 6 === 0))) out[k] = true;
        } else st.hold[k] = 0;
      });
      st.prev = h;     // while frozen (intro, Pause) the state still follows, so a button held on return makes no edge
    });
    sources.forEach((st, id) => { if (!held.has(id)) sources.delete(id); });
    return out;
  }

  function deviceLabel(dev) {
    return { clavier: 'Clavier', clavier2: 'Clavier 2', manette1: 'Manette 1', manette2: 'Manette 2', manette3: 'Manette 3', ia: 'IA' }[dev] || dev;
  }
  const DEVICES = ['clavier', 'clavier2', 'manette1', 'manette2', 'manette3', 'ia'];

  // ----- Menus drawn on the canvas -----
  class Menu {
    constructor(items) { this.items = items; this.index = 0; this.rects = []; this.skipDisabled(1); }
    visible() { return this.items.filter((i) => !i.hidden || !i.hidden()); }
    skipDisabled(step) { const v = this.visible(); let n = 0; while (v[this.index] && v[this.index].disabled && v[this.index].disabled() && n++ < v.length) this.index = (this.index + step + v.length) % v.length; }
    update(e) {
      const v = this.visible();
      if (!v.length) return;
      if (this.index >= v.length) this.index = v.length - 1;
      if (e.u) { this.index = (this.index + v.length - 1) % v.length; this.skipDisabled(-1); play('move'); }
      if (e.d) { this.index = (this.index + 1) % v.length; this.skipDisabled(1); play('move'); }
      const it = v[this.index];
      if (!it) return;
      if (e.l && it.left) { it.left(); play('move'); }
      if (e.r && it.right) { it.right(); play('move'); }
      if (e.a && it.press) { it.press(); }
    }
    click(x, y) {
      const v = this.visible();
      for (let i = 0; i < this.rects.length; i++) {
        const r = this.rects[i];
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h && v[i] && !(v[i].disabled && v[i].disabled())) {
          this.index = i;
          const it = v[i];
          if (it.left && x < r.x + r.w * 0.3 && it.value) it.left();
          else if (it.right && x > r.x + r.w * 0.7 && it.value) it.right();
          else if (it.press) it.press();
          else if (it.right) it.right();
          return true;
        }
      }
      return false;
    }
    draw(x, y, w, rowH, o) {
      o = o || {};
      const v = this.visible();
      this.rects = [];
      v.forEach((it, i) => {
        const yy = y + i * (rowH + 6);
        const on = i === this.index;
        const off = it.disabled && it.disabled();
        this.rects.push({ x, y: yy, w, h: rowH });
        R.panel(ctx, x, yy, w, rowH, { fill: on ? 'rgba(70,56,110,.95)' : 'rgba(20,18,38,.82)', stroke: on ? '#f6c453' : '#4a4c72', line: on ? 3 : 2, r: 10 });
        R.text(ctx, typeof it.label === 'function' ? it.label() : it.label, x + 18, yy + rowH / 2 + (o.size || 18) * 0.35, { size: o.size || 18, color: off ? '#8d8aa6' : '#fff7dc', font: R.SERIF });
        if (it.value) {
          const val = it.value();
          R.text(ctx, (it.left && on ? '◄ ' : '') + val + (it.right && on ? ' ►' : ''), x + w - 18, yy + rowH / 2 + (o.size || 18) * 0.35, { size: (o.size || 18) - 1, color: '#f6c453', align: 'right' });
        }
      });
    }
  }

  // ----- Screens -----
  let screen = 'titre';
  let menu = null;
  let partie = null;
  let hub = null;
  let t = 0;
  let toast = null;
  let fade = 0;
  let guideDemo = null, demoT = 0;      // animated demonstration shown while a guide bubble is up
  let wardrobeSlot = 0;
  let aiLevel = 'normal';
  let result = null;

  function say(str, frames) { toast = { str, left: frames || 150 }; }
  function go(name) {
    screen = name; fade = 18;
    menu = null;
    if (name === 'titre') buildTitle();
    else if (name === 'config') buildConfig();
    else if (name === 'vestiaire') buildWardrobe();
    else if (name === 'hub') buildHub();
    else if (name === 'resultat') buildResult();
  }

  function setupSlots() {
    const s = save.setup;
    return Array.from({ length: s.n }, (_, i) => ({
      human: s.slots[i] !== 'ia', device: s.slots[i], team: 0,
      look: s.slots[i] !== 'ia' ? save.looks[i] : R.defaultLook(i + 1)
    }));
  }
  function teamsOn() { return save.setup.n === 4 && save.setup.teams; }
  function humanSlots() { return setupSlots().map((s, i) => Object.assign({ i }, s)).filter((s) => s.human); }

  // Title
  function buildTitle() {
    menu = new Menu([
      { label: 'Jouer', press: () => { play('pick'); go('hub'); } },
      { label: 'Partie : joueurs et règles', press: () => go('config') },
      { label: 'Vestiaire', press: () => go('vestiaire') },
      { label: 'Comment jouer', press: () => { window.Salle.guide(guideSteps('titre')); } }
    ]);
  }

  // Match setup
  function buildConfig() {
    const s = save.setup;
    const cycle = (key, list, step) => { const i = list.indexOf(s[key]); s[key] = list[(i + step + list.length) % list.length]; writeSave(); };
    const num = (key, lo, hi, step) => () => { s[key] = Math.max(lo, Math.min(hi, s[key] + step)); writeSave(); };
    const rows = [
      { label: 'Nombre de joueurs', value: () => String(s.n), left: () => { s.n = Math.max(2, s.n - 1); if (s.n < 4) s.teams = false; writeSave(); }, right: () => { s.n = Math.min(4, s.n + 1); writeSave(); } }
    ];
    for (let i = 0; i < 4; i++) {
      rows.push({
        label: 'Joueur ' + (i + 1), hidden: () => i >= s.n, value: () => deviceLabel(s.slots[i]) + (s.slots[i] === 'ia' ? ' (' + ({ facile: 'facile', normal: 'normal', difficile: 'difficile' }[aiLevel]) + ')' : ''),
        left: () => cycleDevice(i, -1), right: () => cycleDevice(i, 1)
      });
    }
    rows.push({
      label: 'Équipes', hidden: () => s.n < 4, value: () => (s.teams ? 'J1 + J3 contre J2 + J4' : 'Chacun pour soi'),
      left: () => { s.teams = !s.teams; writeSave(); }, right: () => { s.teams = !s.teams; writeSave(); }
    });
    rows.push({ label: 'Points pour gagner', value: () => String(s.target), left: num('target', 3, 30, -1), right: num('target', 3, 30, 1) });
    rows.push({ label: 'Drapeau, le premier', value: () => s.pFirst + ' pt', left: num('pFirst', 1, 6, -1), right: num('pFirst', 1, 6, 1) });
    rows.push({ label: 'Drapeau, les suivants', value: () => s.pOther + ' pt', left: num('pOther', 0, 4, -1), right: num('pOther', 0, 4, 1) });
    rows.push({ label: 'Adversaire touché par un piège', value: () => s.pHit + ' pt', left: num('pHit', 1, 6, -1), right: num('pHit', 1, 6, 1) });
    rows.push({ label: 'Objets par tour', value: () => String(s.perTurn), left: () => { s.perTurn = s.perTurn === 1 ? 2 : 1; writeSave(); }, right: () => { s.perTurn = s.perTurn === 1 ? 2 : 1; writeSave(); } });
    const flip = (key) => () => { s[key] = !s[key]; writeSave(); };
    rows.push({ label: 'Rebonds au mur', value: () => (s.wallInf ? 'à l’infini' : 'une fois'), left: flip('wallInf'), right: flip('wallInf') });
    rows.push({ label: 'Collision entre personnages', value: () => (s.collide ? 'oui' : 'non'), left: flip('collide'), right: flip('collide') });
    rows.push({ label: 'Retour', press: () => go('titre') });
    menu = new Menu(rows);
    function cycleDevice(i, step) {
      let list = DEVICES.slice();
      if (i === 0) list = list.filter((d) => d !== 'ia');
      const cur = list.indexOf(s.slots[i]);
      let next = list[(cur + step + list.length) % list.length];
      // a keyboard or a pad serves one player only
      for (let k = 0; k < list.length; k++) {
        const taken = next !== 'ia' && s.slots.slice(0, s.n).some((d, j) => j !== i && d === next);
        if (!taken) break;
        next = list[(list.indexOf(next) + step + list.length) % list.length];
      }
      s.slots[i] = next; writeSave();
    }
  }

  // Wardrobe: each human player validates the choice, and can take it back until everybody has validated
  let wardrobeReady = [false, false, false, false];
  let wardrobeOrder = [];            // validation order, to take back the latest one
  let wardrobeGo = 0;                // frames since everybody is ready
  let wardrobeChips = [];
  const wardrobeBPrev = {};
  const isHumanSlot = (i) => setupSlots()[i] && setupSlots()[i].human;
  function setReady(i, on, quiet) {
    if (!isHumanSlot(i)) { if (!quiet) say('J' + (i + 1) + ' est une IA : rien à valider.', 120); return; }
    if (wardrobeReady[i] === on) return;
    wardrobeReady[i] = on;
    wardrobeOrder = wardrobeOrder.filter((k) => k !== i);
    if (on) wardrobeOrder.push(i);
    wardrobeGo = 0;
    play(on ? 'pick' : 'deny');
  }
  function allReady() { const hs = humanSlots(); return hs.length > 0 && hs.every((h) => wardrobeReady[h.i]); }
  function buildWardrobe() {
    wardrobeReady = [false, false, false, false]; wardrobeOrder = []; wardrobeGo = 0;
    const locked = () => wardrobeReady[wardrobeSlot];
    const look = () => save.looks[wardrobeSlot];
    const field = (label, key, list) => ({
      label, value: () => list(look()[key]),
      left: () => { if (!locked()) { look()[key] = (look()[key] + count(key) - 1) % count(key); writeSave(); } },
      right: () => { if (!locked()) { look()[key] = (look()[key] + 1) % count(key); writeSave(); } },
      disabled: locked
    });
    const count = (key) => ({ perso: R.PERSOS.length, tunique: R.COULEURS.length, cape: R.CAPES.length, tete: R.TETES.length, acc: R.ACCS.length }[key]);
    menu = new Menu([
      { label: 'Pour quel joueur', value: () => 'J' + (wardrobeSlot + 1) + (wardrobeReady[wardrobeSlot] ? ' (prêt)' : ''), left: () => { wardrobeSlot = (wardrobeSlot + 3) % 4; }, right: () => { wardrobeSlot = (wardrobeSlot + 1) % 4; } },
      field('Personnage', 'perso', (v) => R.PERSOS[v].name),
      field('Tunique', 'tunique', (v) => R.COULEURS[v].name),
      field('Cape', 'cape', (v) => R.CAPES[v].name),
      field('Couvre-chef', 'tete', (v) => R.TETES[v]),
      field('Accessoire', 'acc', (v) => R.ACCS[v]),
      {
        label: () => (wardrobeReady[wardrobeSlot] ? 'Annuler mon choix' : 'Valider mon choix'),
        value: () => (wardrobeReady[wardrobeSlot] ? 'prêt' : isHumanSlot(wardrobeSlot) ? 'à valider' : 'IA'),
        press: () => setReady(wardrobeSlot, !wardrobeReady[wardrobeSlot])
      },
      { label: 'Retour', press: () => go('titre') }
    ]);
  }

  // Hub: a tree, with a portal per level
  function buildHub() {
    const world = C.buildWorld(C.HUB, []);
    const hs = humanSlots();
    const sp = C.spawnPoints(C.HUB, Math.max(1, hs.length));
    hub = { world, avatars: hs.map((s, k) => { const p = C.newPlayer(sp[k].x, sp[k].y); return { slot: s, p }; }), enter: null, frame: 0 };
    window.Salle.firstGuide('hub', guideSteps('hub')).catch(() => {});
  }
  function doneCount() { return save.done.slice(0, 5).filter(Boolean).length; }
  function unlocked() { return doneCount() === 5; }

  const HUB_COUNTDOWN = 180;     // 3 s at 60 fps between the first touch of a portal and the start
  function updateHub() {
    hub.frame++;
    C.setOptions(save.setup);
    hub.avatars.forEach((a) => {
      const h = deviceHeld(a.slot.device, true, save.setup);
      const jp = (h.a || h.u) && !a.prevJump;
      a.prevJump = h.a || h.u;
      C.stepPlayer(hub.world, a.p, { l: h.l, r: h.r, jp, jh: h.a || h.u, run: !!(h.c || h.b) });
      if (a.p.jumped) play('jump');
      if (a.p.x < 0) a.p.x = 0;
      // Which portal is this player standing on (null if none)? A standing player is a vote for that level.
      a.on = null;
      if (a.p.ground && !hub.enter) {
        const cx = Math.floor((a.p.x + a.p.w / 2) / T), cy = Math.floor((a.p.y + a.p.h + 1) / T);
        const c = C.HUB.grid[cy] && C.HUB.grid[cy][cx];
        if (c && 'abcdef'.includes(c)) {
          const n = C.HUB.pads[c];
          if (n < 5 || unlocked()) a.on = n;
          else if (!hub.said) { hub.said = true; say('Le sixième portail s’ouvre quand les cinq autres sont faits.', 200); }
        }
      }
    });
    if (!hub.enter) {
      const voters = hub.avatars.filter((a) => a.on !== null);
      if (!voters.length) hub.countdown = null;               // everybody left: nothing starts
      else if (hub.countdown === null) { hub.countdown = 0; play('portal'); }   // first touch starts a 3 s countdown
      if (hub.countdown !== null && ++hub.countdown >= HUB_COUNTDOWN) {
        // Same portal for everybody who stands on one: that level. Different portals: one of them, at random.
        const levels = voters.map((a) => a.on);
        hub.enter = { n: levels[Math.floor(Math.random() * levels.length)], frames: 0 };
        play('go');
      }
    }
    if (hub.enter) {
      hub.enter.frames++;
      if (hub.enter.frames > 28) startMatch(hub.enter.n);
    }
  }

  // Match
  function startMatch(levelIndex) {
    const s = save.setup;
    const slots = setupSlots().map((sl, i) => ({ human: sl.human, look: sl.look, team: i }));
    partie = new C.Partie({
      level: levelIndex, slots, target: s.target, pFirst: s.pFirst, pOther: s.pOther, pHit: s.pHit, perTurn: s.perTurn, ai: aiLevel, teams: teamsOn(), wallInf: !!s.wallInf, collide: !!s.collide
    });
    partie.budgetMs = 5;
    partie.levelIndex = levelIndex;
    screen = 'partie'; fade = 18; menu = null; result = null;
    window.Salle.firstGuide('match', guideSteps('partie')).catch(() => {});
    play('go');
  }

  function updateMatch() {
    const held = setupSlots().map((s) => (s.human ? deviceHeld(s.device, partie.phase === 'course', save.setup) : BLANK));
    partie.cfg.ai = aiLevel;
    partie.cfg.wallInf = !!save.setup.wallInf;      // the Pause menu can change both rules during the match
    partie.cfg.collide = !!save.setup.collide;
    partie.tick(held);
    partie.drainEvents().forEach((e) => {
      if (e.type === 'move') play('move');
      else if (e.type === 'pick') play('pick');
      else if (e.type === 'place') play('place');
      else if (e.type === 'rotate') play('rotate');
      else if (e.type === 'deny') play('deny');
      else if (e.type === 'jump') { if (partie.slots[e.slot].human) play('jump'); }
      else if (e.type === 'death') { play('death'); if (partie.slots[e.slot].human) window.Salle.add('deaths'); }
      else if (e.type === 'flag') { play('flag'); if (partie.slots[e.slot].human) window.Salle.add('flags'); }
      else if (e.type === 'blast') play('blast');
      else if (e.type === 'crumble') say('Les plus anciens objets s’effondrent.', 170);
      else if (e.type === 'go') play('go');
      else if (e.type === 'points') { play('points'); if (e.why === 'touche' && partie.slots[e.slot].human) window.Salle.add('hits'); }
      else if (e.type === 'fin') finishMatch(e.team);
    });
    // countdown ticks
    if (partie.phase === 'course' && partie.timer < 150 && partie.timer % 50 === 1 && partie.timer > 1) play('tick');
  }

  function finishMatch(team) {
    const humanWon = partie.slots.some((s) => s.human && s.team === team);
    const li = partie.levelIndex;
    result = { team, humanWon, newlyDone: false, opened: false, scores: partie.teamScore.slice() };
    window.Salle.add('matches');
    if (humanWon) {
      window.Salle.add('wins'); window.Salle.add('win_' + li);
      if (!save.done[li]) {
        save.done[li] = true; result.newlyDone = true;
        if (li < 5 && unlocked()) result.opened = true;
      }
      if (li === 5) save.wonSix = true;
      writeSave();
      play('win');
    } else play('death');
    window.Salle.best('score_' + li, Math.max(...partie.teamScore));
    setTimeout(() => { if (screen === 'partie') go('resultat'); }, 1500);
  }

  function buildResult() {
    const again = { label: 'Rejouer ce niveau', press: () => startMatch(partie.levelIndex) };
    const tree = { label: 'Retour à l’arbre', press: () => go('hub') };
    const title = { label: 'Retour au titre', press: () => go('titre') };
    menu = new Menu([again, tree, title]);
    menu.index = 1;
  }

  // ----- Guide bubbles -----
  function canvasRect(x, y, w, h) {
    const r = canvas.getBoundingClientRect();
    const k = r.width / W;
    return { x: r.left + x * k, y: r.top + y * k, w: w * k, h: h * k };
  }
  // `at` also tells the canvas which small animated demonstration to draw inside the highlighted frame.
  function guideAt(demo, x, y, w, h) { return () => { guideDemo = demo; return canvasRect(x, y, w, h); }; }
  function guideSteps(where) {
    if (where === 'hub') return [
      { title: 'L’arbre des honneurs', text: 'Marchez, sautez, et maintenez Maj (B à la manette, COURIR au toucher) pour courir de branche en branche. Chaque portail mène à un niveau.', at: guideAt('hub', 0, 120, W, 400) },
      { title: 'Entrer dans un niveau', text: 'Posez-vous sur un portail : le niveau démarre après 3 secondes. À deux, visez le même portail, sinon le hasard choisit. Le sixième s’ouvre quand les cinq autres sont faits.', at: guideAt('portail', 260, 260, 440, 110) }
    ];
    if (where === 'partie') return [
      { title: 'Choisir un objet', text: 'Chaque manche, vous prenez une carte : un pont, un ressort, une arbalète… Les cartes prises disparaissent.', at: guideAt('cartes', 120, 120, 720, 340) },
      { title: 'Poser', text: 'Placez-le sur le niveau : flèches pour le déplacer, A pour le poser, B pour le tourner.', at: guideAt('pose', 0, 0, W, H) },
      { title: 'Courir au drapeau', text: 'Tous courent ensemble : on marche, et on maintient Maj (B à la manette) pour courir. Un mort est hors de la manche : les pièges des autres comptent.', at: guideAt('course', 0, 0, W, H) },
      { title: 'Les points', text: 'Le drapeau rapporte des points, plus encore au premier arrivé. Toucher un adversaire avec votre piège aussi.', at: guideAt('points', 60, 6, 520, 200) }
    ];
    return [
      { title: 'Cursus Honorum', text: 'On construit le niveau à tour de rôle, puis on court au drapeau. Premier à dix points.', at: guideAt(null, 180, 150, 600, 330) },
      { title: 'Jouer', text: 'Entrez dans l’arbre des honneurs, ou réglez joueurs et règles dans « Partie ».', at: guideAt(null, 300, 280, 360, 250) }
    ];
  }

  // ----- Guide demonstrations (drawn on the canvas, inside the highlighted frame) -----
  function keycap(x, y, label, pressed) {
    const w = Math.max(26, 12 + label.length * 9), h = 26, dy = pressed ? 2 : 0;
    ctx.fillStyle = pressed ? '#f6c453' : '#f1e7c9'; R.rr(ctx, x - w / 2, y + dy, w, h, 6); ctx.fill();
    ctx.strokeStyle = R.INK; ctx.lineWidth = 2; ctx.stroke();
    R.text(ctx, label, x, y + dy + 18, { size: 14, align: 'center', color: R.INK, shadow: false, weight: '700' });
  }
  function demoHero(x, feetY, slot, face, air, alpha, state) {
    const p = { x: x - 9, y: feetY - 28, w: 18, h: 28, vx: air ? 0 : face * 2, vy: 0, ground: !air, face, anim: demoT / 4 };
    R.drawPlayer(ctx, p, save.looks[slot] || R.defaultLook(slot + 1), R.SLOT_COLORS[slot], demoT, { scale: 1.5, alpha, state: state || 'run' });
  }
  function demoFlag(x, feetY) {
    ctx.strokeStyle = R.INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, feetY); ctx.lineTo(x, feetY - 54); ctx.stroke();
    ctx.fillStyle = '#f6c453'; ctx.beginPath(); ctx.moveTo(x, feetY - 54); ctx.lineTo(x + 28, feetY - 46 + Math.sin(demoT / 8) * 2); ctx.lineTo(x, feetY - 36); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  function demoSpikes(x, feetY, n) {
    ctx.fillStyle = '#c9ccd6'; ctx.strokeStyle = R.INK; ctx.lineWidth = 2;
    for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.moveTo(x + i * 14, feetY); ctx.lineTo(x + i * 14 + 7, feetY - 16); ctx.lineTo(x + i * 14 + 14, feetY); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  }
  function demoGround(x, y, w) {
    ctx.fillStyle = '#4a7a3a'; ctx.fillRect(x, y, w, 8); ctx.fillStyle = '#6b4a2b'; ctx.fillRect(x, y + 8, w, 10);
    ctx.strokeStyle = R.INK; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, 18);
  }
  function demoBlock(x, y, w, h, alpha, tint) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = tint; R.rr(ctx, x, y, w, h, 4); ctx.fill();
    ctx.strokeStyle = R.INK; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }

  const DEMO_PANEL = { r: 12, fill: 'rgba(14,12,30,.97)' };
  function drawGuideDemo() {
    const ph = (demoT % 300) / 300;
    const label = (str, x, y) => R.text(ctx, str, x, y, { size: 13, align: 'center', color: '#fff7dc', weight: '600' });
    if (guideDemo === 'hub') {
      R.panel(ctx, 300, 330, 360, 150, DEMO_PANEL);
      demoGround(310, 440, 340);
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(520, 400, 110, 40); ctx.fillStyle = '#4a7a3a'; ctx.fillRect(520, 394, 110, 8);
      ctx.strokeStyle = '#f6c453'; ctx.lineWidth = 4; R.rr(ctx, 590, 352, 30, 42, 14); ctx.stroke();
      let x, fy, air = false;
      if (ph < 0.5) { x = 340 + (ph / 0.5) * 150; fy = 440; }
      else if (ph < 0.75) { const u = (ph - 0.5) / 0.25; x = 490 + u * 70; fy = 440 - 46 * u - 40 * Math.sin(Math.PI * u); air = true; }
      else { x = 560; fy = 394; }
      demoHero(x, fy, 0, 1, air);
      keycap(345, 342, '→', ph < 0.5); keycap(425, 342, 'Espace', ph >= 0.5 && ph < 0.75);
      label('marcher, sauter', 385, 392);
    } else if (guideDemo === 'portail') {
      R.panel(ctx, 270, 266, 420, 98, DEMO_PANEL);
      ctx.fillStyle = '#4a7a3a'; ctx.fillRect(290, 340, 100, 8); ctx.fillRect(570, 340, 100, 8);
      ctx.strokeStyle = '#f6c453'; ctx.lineWidth = 4; R.rr(ctx, 612, 298, 32, 42, 14); ctx.stroke();
      let x, fy, air = false;
      if (ph < 0.55) { const u = ph / 0.55; x = 320 + u * 285; fy = 340 - 62 * Math.sin(Math.PI * u); air = u > 0.02 && u < 0.98; }
      else { x = 606; fy = 340; ctx.fillStyle = 'rgba(246,196,83,' + (0.25 + 0.2 * Math.sin(demoT / 5)) + ')'; R.rr(ctx, 612, 298, 32, 42, 14); ctx.fill(); }
      demoHero(x, fy, 1, 1, air);
      label(ph >= 0.55 ? 'Décompte : ' + Math.max(1, 3 - Math.floor((ph - 0.55) / 0.15)) : 'Sauter vers le portail', 480, 296);
    } else if (guideDemo === 'cartes') {
      keycap(430, 412, '←', Math.floor(demoT / 40) % 3 === 0); keycap(480, 412, '→', Math.floor(demoT / 40) % 3 === 1);
      keycap(545, 412, 'A', Math.floor(demoT / 40) % 3 === 2);
      label('choisir une carte, A pour la prendre', 480, 456);
    } else if (guideDemo === 'pose') {
      R.panel(ctx, 290, 150, 380, 262, DEMO_PANEL);
      demoGround(310, 330, 340);
      let bx = 340 + Math.min(1, ph / 0.4) * 110, by = 262, w = 64, h = 26, alpha = 0.6 + 0.15 * Math.sin(demoT / 6), tint = '#3d86e0';
      if (ph >= 0.4) alpha = 1;
      if (ph >= 0.7) { w = 26; h = 64; by = 224; }
      demoBlock(bx, by, w, h, alpha, tint);
      keycap(350, 352, '←', ph < 0.4); keycap(386, 352, '→', ph < 0.4);
      keycap(450, 352, 'A', ph >= 0.4 && ph < 0.55); keycap(520, 352, 'B', ph >= 0.7);
      label('déplacer', 368, 402); label('poser', 450, 402); label('tourner', 520, 402);
      label(ph >= 0.7 ? 'Tourné d’un quart de tour' : ph >= 0.4 ? 'Posé !' : 'On le glisse où l’on veut', 480, 178);
    } else if (guideDemo === 'course') {
      R.panel(ctx, 290, 150, 380, 262, DEMO_PANEL);
      demoGround(310, 340, 340);
      demoSpikes(470, 340, 3); demoFlag(618, 340);
      const u = Math.min(1, ph / 0.8);
      const x1 = 350 + u * 250, jump = x1 > 440 && x1 < 520;
      const fy1 = jump ? 340 - 52 * Math.sin(Math.PI * (x1 - 440) / 80) : 340;
      demoHero(x1, fy1, 0, 1, jump);
      const x2 = Math.min(490, 305 + u * 230);
      demoHero(x2, 340, 3, 1, false, x2 >= 490 ? 0.45 : 1, x2 >= 490 ? 'dead' : 'run');
      label(x2 >= 490 ? 'Un piège : hors de la manche' : 'Cap sur le drapeau', 480, 178);
      if (ph > 0.85) label('Drapeau pris !', 618, 262);
    } else if (guideDemo === 'points') {
      R.panel(ctx, 70, 56, 500, 140, DEMO_PANEL);
      demoFlag(110, 150);
      R.text(ctx, 'Drapeau : 3 points au premier, 1 aux suivants', 150, 112, { size: 15, color: '#fff7dc', weight: '600' });
      demoSpikes(96, 182, 2);
      R.text(ctx, 'Votre piège touche un adversaire : 2 points', 150, 172, { size: 15, color: '#fff7dc', weight: '600' });
    }
  }

  // ----- Drawing -----
  function bg(level) {
    R.drawLevel(ctx, level, partie ? partie.world : hub ? hub.world : C.buildWorld(level, []), t, { done: save.done, unlocked: unlocked() });
  }

  function drawTitle() {
    const world = C.buildWorld(C.HUB, []);
    R.drawLevel(ctx, C.HUB, world, t, { done: save.done, unlocked: false, noMarks: true });
    ctx.fillStyle = 'rgba(14,12,30,.55)'; ctx.fillRect(0, 0, W, H);
    // sample characters on the ground
    const banner = !!window.__banner;      // set by outils/captures.mjs for the share picture
    [0, 1, 2, 3].forEach((i) => {
      const p = banner
        ? { x: 215 + i * 150, y: 16 * T - 28, w: 18, h: 28, vx: 0, vy: 0, ground: true, face: i % 2 ? -1 : 1, anim: t / 6 + i }
        : { x: 300 + i * 90, y: 16 * T - 28, w: 18, h: 28, vx: 0, vy: 0, ground: true, face: i % 2 ? -1 : 1, anim: t / 6 + i };
      R.drawPlayer(ctx, p, save.looks[i], R.SLOT_COLORS[i], t, { scale: banner ? 2.6 : 1.4, label: banner ? null : undefined });
    });
    R.text(ctx, 'CURSUS HONORUM', W / 2, 98, { size: 58, align: 'center', color: '#f6c453', font: R.SERIF, weight: '900' });
    R.text(ctx, 'Ludus Insidiarum', W / 2, 136, { size: 26, align: 'center', color: '#fff7dc', font: R.SERIF, weight: '400' });
    if (banner) { R.text(ctx, 'Posez, piégez, courez au drapeau', W / 2, 250, { size: 28, align: 'center', color: '#fff7dc', font: R.SERIF, weight: '400' }); return; }
    menu.draw(300, 170, 360, 46);
    R.text(ctx, 'Difficulté des IA : ' + { facile: 'Facile', normal: 'Normal', difficile: 'Difficile' }[aiLevel] + ' (menu Pause, Échap)', W / 2, 400, { size: 13, align: 'center', color: '#e8e0c8' });
    R.text(ctx, 'Hommage amateur à Ultimate Chicken Horse, gratuit et sans lien avec ses auteurs. Louis Rouanet, Arx Systema.', W / 2, 524, { size: 11, align: 'center', color: '#cfc8b0', weight: '500' });
  }

  function drawConfig() {
    R.drawBackdrop(ctx, C.LEVELS[0], t);
    ctx.fillStyle = 'rgba(14,12,30,.6)'; ctx.fillRect(0, 0, W, H);
    R.text(ctx, 'Partie', W / 2, 46, { size: 34, align: 'center', color: '#f6c453', font: R.SERIF });
    menu.draw(150, 58, 660, 27, { size: 14 });
    R.text(ctx, 'Flèches pour changer, A pour valider. Les IA suivent la difficulté du menu Pause.', W / 2, 533, { size: 12, align: 'center', color: '#e8e0c8', weight: '500' });
  }

  function drawWardrobe() {
    R.drawBackdrop(ctx, C.HUB, t);
    ctx.fillStyle = 'rgba(14,12,30,.55)'; ctx.fillRect(0, 0, W, H);
    R.text(ctx, 'Vestiaire', W / 2, 52, { size: 36, align: 'center', color: '#f6c453', font: R.SERIF });
    menu.draw(60, 90, 480, 46);
    R.panel(ctx, 590, 90, 310, 360, { fill: 'rgba(240,232,200,.14)' });
    const p = { x: 745 - 9 * 5, y: 425 - 28 * 5, w: 18, h: 28, vx: Math.sin(t / 30) * 1.2, vy: 0, ground: true, face: 1, anim: t / 5 };
    R.drawPlayer(ctx, p, save.looks[wardrobeSlot], R.SLOT_COLORS[wardrobeSlot], t, { scale: 5 });
    R.text(ctx, 'Joueur ' + (wardrobeSlot + 1), 610, 116, { size: 18, color: R.SLOT_COLORS[wardrobeSlot] });
    // one chip per player: click to validate or take the choice back
    wardrobeChips = [];
    for (let i = 0; i < 4; i++) {
      const rc = { x: 590 + i * 79, y: 462, w: 73, h: 34 };
      wardrobeChips.push(rc);
      const human = isHumanSlot(i), rd = wardrobeReady[i];
      R.panel(ctx, rc.x, rc.y, rc.w, rc.h, { r: 8, fill: rd ? 'rgba(60,110,60,.92)' : 'rgba(20,18,38,.82)', stroke: i === wardrobeSlot ? '#f6c453' : R.SLOT_COLORS[i], line: i === wardrobeSlot ? 3 : 2 });
      R.text(ctx, 'J' + (i + 1) + (human ? (rd ? ' prêt' : ' ...') : ' IA'), rc.x + rc.w / 2, rc.y + 22, { size: 13, align: 'center', color: human ? '#fff7dc' : '#8d8aa6', shadow: false });
    }
    if (allReady()) {
      R.panel(ctx, 600, 130, 290, 50, { r: 10, fill: 'rgba(60,110,60,.92)' });
      R.text(ctx, 'Tout le monde est prêt : en route', 745, 151, { size: 15, align: 'center', color: '#fff7dc', shadow: false });
      R.text(ctx, 'B ou un clic sur son nom pour reprendre', 745, 170, { size: 12, align: 'center', color: '#e8e0c8', shadow: false });
    } else R.text(ctx, 'Chacun valide, ou annule (B) tant que tous ne sont pas prêts.', 745, 520, { size: 11, align: 'center', color: '#e8e0c8', weight: '500' });
    R.text(ctx, 'Les IA ont leur propre garde-robe.', 745, 536, { size: 11, align: 'center', color: '#cfc8b0', weight: '500' });
  }

  function drawHub() {
    R.drawLevel(ctx, C.HUB, hub.world, t, { done: save.done, unlocked: unlocked() });
    hub.avatars.forEach((a) => R.drawPlayer(ctx, a.p, a.slot.look, R.SLOT_COLORS[a.slot.i], t, { label: 'J' + (a.slot.i + 1) }));
    R.panel(ctx, LEFT_SAFE, 8, 250, 34, { r: 8 });
    R.text(ctx, 'Niveaux faits : ' + doneCount() + ' sur 5' + (save.done[5] ? ' + le Cursus' : ''), LEFT_SAFE + 14, 31, { size: 15, color: '#fff7dc' });
    R.text(ctx, hub.avatars.length > 1 ? 'Posez-vous sur un portail : à deux, le même, ou le hasard tranche' : 'Posez-vous sur un portail pour y entrer', W - 14, 528, { size: 13, align: 'right', color: '#fff7dc' });
    if (hub.countdown !== null && hub.countdown !== undefined && !hub.enter) {
      const left = Math.max(1, Math.ceil((HUB_COUNTDOWN - hub.countdown) / 60));
      const picks = hub.avatars.filter((a) => a.on !== null);
      const same = picks.every((a) => a.on === picks[0].on);
      const msg = same ? C.LEVELS[picks[0].on].name : 'Chacun son portail : le hasard tranche';
      R.panel(ctx, W / 2 - 230, 58, 460, 44, { r: 10 });
      R.text(ctx, msg + ' dans ' + left, W / 2, 87, { size: 18, align: 'center', color: '#f6c453', font: R.SERIF });
      picks.forEach((a) => {
        R.text(ctx, String(left), a.p.x + a.p.w / 2, a.p.y - 30, { size: 26, align: 'center', color: '#fff7dc', font: R.SERIF, weight: '900' });
      });
    }
    if (hub.countdown !== null && hub.countdown !== undefined && !hub.enter && hub.avatars.length > 1 && hub.avatars.some((a) => a.on === null)) {
      R.text(ctx, 'Rejoignez un portail avant la fin du décompte', W / 2, 120, { size: 13, align: 'center', color: '#fff7dc', weight: '600' });
    }
    if (hub.enter) { ctx.fillStyle = 'rgba(255,255,255,' + Math.min(1, hub.enter.frames / 26) + ')'; ctx.fillRect(0, 0, W, H); }
  }

  function slotName(s) { return s.human ? 'J' + (s.i + 1) : 'IA' + (s.i + 1); }

  function drawScoreboard() {
    const teams = partie.teamScore;
    const x0 = partie.level.id === 'cursus' ? 236 : LEFT_SAFE;     // the top flag of the Cursus sits at the left
    let x = x0 + 4;
    R.panel(ctx, x0, 6, 40 + teams.length * 118, 40, { r: 8, fill: 'rgba(20,18,38,.82)' });
    teams.forEach((score, tm) => {
      const members = partie.slots.filter((s) => s.team === tm);
      members.forEach((s, k) => { ctx.fillStyle = R.SLOT_COLORS[s.i]; ctx.beginPath(); ctx.arc(x + 10 + k * 14, 26, 6, 0, 7); ctx.fill(); ctx.strokeStyle = R.INK; ctx.lineWidth = 1.5; ctx.stroke(); });
      R.text(ctx, score + '/' + partie.cfg.target, x + 14 + members.length * 14, 32, { size: 16, color: '#fff7dc' });
      x += 118;
    });
    R.text(ctx, partie.level.name + ' : manche ' + partie.round, W - 14, 26, { size: 14, align: 'right', color: '#fff7dc' });
  }

  function drawObjects(alpha) {
    partie.world.objects.forEach((o) => R.drawItem(ctx, o.id, o.rot, o.cx * T, o.cy * T, T, { t, tint: R.SLOT_COLORS[o.owner % 4], stone: partie.level.stone === '#d8cba6' ? '#e9d9ae' : undefined, alpha }));
  }

  function cardLayout(n) {
    const perRow = n <= 5 ? n : Math.ceil(n / 2);
    const rows = n <= 5 ? 1 : 2;
    const cw = 138, ch = 176, gap = 12;
    const totalW = perRow * cw + (perRow - 1) * gap;
    const x0 = (W - totalW) / 2;
    const y0 = rows === 1 ? 170 : 136;
    return Array.from({ length: n }, (_, i) => ({ x: x0 + (i % perRow) * (cw + gap), y: y0 + Math.floor(i / perRow) * (ch + gap), w: cw, h: ch }));
  }

  function drawCards() {
    ctx.fillStyle = 'rgba(12,10,28,.62)'; ctx.fillRect(0, 0, W, H);
    R.text(ctx, 'Choisissez un objet', W / 2, 70, { size: 30, align: 'center', color: '#f6c453', font: R.SERIF });
    const left = partie.slots.filter((s) => s.picks.length < partie.cfg.perTurn).length;
    R.text(ctx, left ? 'Il reste ' + left + ' joueur' + (left > 1 ? 's' : '') + ' à choisir' : 'Place aux constructeurs', W / 2, 90, { size: 14, align: 'center', color: '#e8e0c8', weight: '500' });
    const lay = cardLayout(partie.cards.length);
    partie.cards.forEach((card, i) => {
      const r = lay[i], def = ITEMS[card.id];
      const taken = card.takenBy >= 0;
      ctx.save(); ctx.globalAlpha = taken ? 0.4 : 1;
      R.panel(ctx, r.x, r.y, r.w, r.h, { fill: '#f1e7c9', stroke: R.INK, line: 3, r: 10 });
      ctx.fillStyle = R.FAMILY_COLORS[def.family]; R.rr(ctx, r.x + 6, r.y + 6, r.w - 12, 20, 6); ctx.fill();
      R.text(ctx, R.FAMILY_NAMES[def.family], r.x + r.w / 2, r.y + 21, { size: 12, align: 'center', color: '#fff', shadow: false });
      ctx.fillStyle = '#ddd0a8'; R.rr(ctx, r.x + 8, r.y + 32, r.w - 16, 70, 6); ctx.fill();
      R.drawItemIcon(ctx, card.id, r.x + r.w / 2, r.y + 67, r.w - 30, 58, t);
      R.text(ctx, def.name, r.x + r.w / 2, r.y + 124, { size: 17, align: 'center', color: R.INK, font: R.SERIF, shadow: false });
      R.wrapText(ctx, def.hint, r.x + 10, r.y + 143, r.w - 20, 14, { size: 11, color: '#4a3f28', shadow: false, weight: '500' });
      ctx.restore();
      if (taken) {
        const s = partie.slots[card.takenBy];
        ctx.fillStyle = R.SLOT_COLORS[s.i]; R.rr(ctx, r.x + r.w / 2 - 24, r.y + r.h / 2 - 13, 48, 26, 8); ctx.fill();
        ctx.strokeStyle = R.INK; ctx.lineWidth = 2; ctx.stroke();
        R.text(ctx, slotName(s), r.x + r.w / 2, r.y + r.h / 2 + 5, { size: 15, align: 'center', shadow: false });
      }
    });
    partie.slots.forEach((s) => {
      if (!s.human || s.picks.length >= partie.cfg.perTurn) return;
      const r = lay[s.cursorIdx];
      const off = s.i * 4;
      ctx.strokeStyle = R.SLOT_COLORS[s.i]; ctx.lineWidth = 4;
      R.rr(ctx, r.x - 4 - off, r.y - 4 - off, r.w + 8 + off * 2, r.h + 8 + off * 2, 14); ctx.stroke();
      ctx.fillStyle = R.SLOT_COLORS[s.i]; R.rr(ctx, r.x - 4 - off + s.i * 30, r.y - 24 - off, 28, 18, 6); ctx.fill();
      R.text(ctx, slotName(s), r.x - 4 - off + s.i * 30 + 14, r.y - 10 - off, { size: 11, align: 'center', shadow: false });
    });
    R.text(ctx, controlsHint(false), W / 2, 528, { size: 13, align: 'center', color: '#e8e0c8', weight: '500' });
  }

  function controlsHint(place) {
    const devs = humanSlots().map((s) => s.device);
    const parts = devs.map((d) => {
      const name = d === 'clavier2' ? 'Flèches, Entrée, Maj droite' : d.startsWith('manette') ? 'Manette (croix, A, B)' : devs.includes('clavier2') ? 'ZQSD, Espace, G' : 'Flèches ou ZQSD, Espace, G';
      return name;
    });
    return (place ? 'Déplacer, A poser, B tourner : ' : 'Choisir, A prendre : ') + parts.join('  |  ');
  }

  function runHint() {
    const devs = humanSlots().map((s) => s.device);
    const kb = devs.some((d) => d.startsWith('clavier')), pad = devs.some((d) => d.startsWith('manette'));
    return 'On marche ; maintenir ' + [kb ? 'Maj' : '', pad ? 'B ou une gâchette' : ''].filter(Boolean).join(' / ') + ' pour courir. Sauter contre un mur : rebond' + (save.setup.wallInf ? ' à l’infini.' : '.');
  }

  function drawPlace() {
    partie.slots.forEach((s) => {
      if (!s.cur) return;
      const ok = C.canPlace(partie.world, s.cur);
      const c = s.cur;
      const col = R.SLOT_COLORS[s.i];
      const wob = 0.65 + 0.15 * Math.sin(t / 6 + s.i);
      const kind = ITEMS[c.id].kind;
      R.drawItem(ctx, c.id, c.rot, c.cx * T, c.cy * T, T, { t, alpha: wob, tint: ok ? col : '#ff3b3b' });
      if (kind === 'foudre') { ctx.strokeStyle = '#d6b8ff'; ctx.lineWidth = 2; ctx.strokeRect(c.cx * T, c.cy * T, 2 * T, 2 * T); }
      const b = C.bbox(c.id, c.rot);
      ctx.fillStyle = col; R.rr(ctx, c.cx * T, c.cy * T - 18, 30, 15, 5); ctx.fill();
      R.text(ctx, slotName(s), c.cx * T + 15, c.cy * T - 6, { size: 10, align: 'center', shadow: false });
    });
    const left = Math.max(0, 25 - Math.floor(partie.timer / 60));
    R.panel(ctx, W / 2 - 150, 46, 300, 30, { r: 8 });
    R.text(ctx, 'Posez vos objets : ' + left + ' s', W / 2, 68, { size: 16, align: 'center', color: '#fff7dc' });
    R.text(ctx, controlsHint(true), W / 2, 528, { size: 13, align: 'center', color: '#fff7dc', weight: '500' });
  }

  function drawRace() {
    const F = partie.raceFrame;
    if (partie.raceFrame > 0) R.drawProjectiles(ctx, partie.world, F);
    partie.slots.forEach((s) => {
      if (!s.p) return;
      const state = !s.alive ? 'dead' : s.done ? 'win' : 'run';
      if (!s.alive && s.deathBy === 'pit') return;
      R.drawPlayer(ctx, s.p, s.look || R.defaultLook(s.i + 1), R.SLOT_COLORS[s.i], t, { state, label: slotName(s), alpha: s.alive || s.done ? 1 : 0.45 });
    });
    if (partie.timer <= 150) {
      const n = 3 - Math.floor(partie.timer / 50);
      R.text(ctx, n > 0 ? String(n) : 'Cursus !', W / 2, 270, { size: n > 0 ? 110 : 80, align: 'center', color: '#f6c453', font: R.SERIF, weight: '900' });
    } else {
      const left = Math.max(0, Math.ceil((45 * 60 - partie.raceFrame) / 60));
      R.panel(ctx, W / 2 - 60, 46, 120, 26, { r: 8 });
      let label = left + ' s';
      if (partie.firstAt >= 0) label = Math.max(0, Math.ceil((8 * 60 - (partie.raceFrame - partie.firstAt)) / 60)) + ' s';
      R.text(ctx, label, W / 2, 65, { size: 15, align: 'center', color: partie.firstAt >= 0 ? '#ffb4a8' : '#fff7dc' });
      if (partie.phase === 'course' && partie.raceFrame < 60 * 8) R.text(ctx, runHint(), W / 2, 528, { size: 13, align: 'center', color: '#e8e0c8', weight: '500' });
    }
  }

  function drawBilan() {
    const pw = 560, ph = 56 + partie.slots.length * 38 + 36;
    const x = (W - pw) / 2, y = (H - ph) / 2 - 10;
    R.panel(ctx, x, y, pw, ph, {});
    R.text(ctx, 'Manche ' + partie.round, W / 2, y + 36, { size: 26, align: 'center', color: '#f6c453', font: R.SERIF });
    partie.slots.forEach((s, i) => {
      const yy = y + 56 + i * 38;
      ctx.fillStyle = R.SLOT_COLORS[s.i]; R.rr(ctx, x + 20, yy, 42, 24, 7); ctx.fill();
      R.text(ctx, slotName(s), x + 41, yy + 17, { size: 13, align: 'center', shadow: false });
      const why = s.gain ? '+' + s.gain + '  ' + s.gainWhy.join(', ') : (s.deathBy ? ({ lava: 'tombé dans la lave', pit: 'tombé dans le vide', pointes: 'embroché', arbalete: 'carreau d’arbalète', baliste: 'boulet de baliste' }[s.deathBy] || 'hors course') : 'trop lent');
      R.text(ctx, why, x + 76, yy + 17, { size: 15, color: s.gain ? '#a6f0a6' : '#d8d0c0', weight: '600' });
      R.text(ctx, String(partie.teamScore[s.team]) + ' / ' + partie.cfg.target, x + pw - 24, yy + 17, { size: 16, align: 'right', color: '#fff7dc' });
    });
  }

  function drawResult() {
    R.drawBackdrop(ctx, partie.level, t);
    ctx.fillStyle = 'rgba(14,12,30,.7)'; ctx.fillRect(0, 0, W, H);
    const won = result && result.humanWon;
    R.text(ctx, won ? 'Victoire !' : 'Défaite', W / 2, 96, { size: 54, align: 'center', color: won ? '#f6c453' : '#d8d0c0', font: R.SERIF, weight: '900' });
    const members = partie.slots.filter((s) => s.team === result.team).map(slotName).join(' et ');
    R.text(ctx, members + ' l’emporte' + (members.includes(' et ') ? 'nt' : '') + ' au ' + partie.level.name + ', ' + Math.max(...partie.teamScore) + ' points.', W / 2, 136, { size: 18, align: 'center', color: '#fff7dc', font: R.SERIF, weight: '400' });
    if (result.newlyDone) R.text(ctx, partie.levelIndex === 5 ? 'Le Cursus Honorum est achevé !' : 'Niveau accompli : ' + partie.level.name, W / 2, 170, { size: 18, align: 'center', color: '#a6f0a6' });
    if (result.opened) R.text(ctx, 'Les cinq niveaux sont faits : le sixième portail est ouvert, au sommet de l’arbre.', W / 2, 194, { size: 16, align: 'center', color: '#ffe08a' });
    // winners on a podium
    partie.slots.filter((s) => s.team === result.team).forEach((s, k, arr) => {
      const p = { x: W / 2 - arr.length * 40 + k * 80 + 31 - 9, y: 330 - 28, w: 18, h: 28, vx: 0, vy: 0, ground: true, face: 1, anim: t / 5 };
      R.drawPlayer(ctx, p, s.look || R.defaultLook(s.i + 1), R.SLOT_COLORS[s.i], t, { scale: 3, state: 'win', label: slotName(s) });
    });
    ctx.fillStyle = '#e0c88a'; ctx.fillRect(W / 2 - 200, 330, 400, 14);
    menu.draw(300, 370, 360, 42);
  }

  function drawToast() {
    if (!toast) return;
    R.panel(ctx, W / 2 - 300, H - 90, 600, 40, { r: 10 });
    R.text(ctx, toast.str, W / 2, H - 64, { size: 15, align: 'center', color: '#fff7dc' });
  }

  function draw() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b0f1a'; ctx.fillRect(0, 0, W, H);
    if (screen === 'titre') drawTitle();
    else if (screen === 'config') drawConfig();
    else if (screen === 'vestiaire') drawWardrobe();
    else if (screen === 'hub') drawHub();
    else if (screen === 'resultat') drawResult();
    else if (screen === 'partie' && partie) {
      R.drawLevel(ctx, partie.level, partie.world, t, {});
      drawObjects(1);
      if (partie.phase === 'cartes') drawCards();
      else if (partie.phase === 'pose') drawPlace();
      else if (partie.phase === 'course') drawRace();
      else if (partie.phase === 'bilan') { drawRace(); drawBilan(); }
      else if (partie.phase === 'fin') drawRace();
      drawScoreboard();
    }
    drawToast();
    if (guideDemo) { if (window.Salle.isOpen()) drawGuideDemo(); else guideDemo = null; }
    if (fade > 0) { ctx.fillStyle = 'rgba(11,15,26,' + (fade / 18) + ')'; ctx.fillRect(0, 0, W, H); }
  }

  // ----- Loop -----
  function update() {
    t++;
    if (fade > 0) fade--;
    if (toast && --toast.left <= 0) toast = null;
    if (window.Salle.isOpen() || introOn()) { menuEdges(true); return; }
    if (screen === 'partie' && partie) { updateMatch(); return; }
    if (screen === 'hub') { updateHub(); return; }
    if (menu) {
      const e = menuEdges();
      if (screen === 'vestiaire') {
        // B takes a validation back: the player's own device first, then the current or latest one; with none, it leaves
        let took = false;
        humanSlots().forEach((hs) => {
          const b = deviceHeld(hs.device, false, save.setup).b;
          const edge = b && !wardrobeBPrev[hs.i];
          wardrobeBPrev[hs.i] = b;
          if (edge && wardrobeReady[hs.i]) { setReady(hs.i, false, true); wardrobeSlot = hs.i; say('J' + (hs.i + 1) + ' reprend son choix.', 100); took = true; }
        });
        if (!took && e.b) {
          const last = wardrobeReady[wardrobeSlot] ? wardrobeSlot : wardrobeOrder[wardrobeOrder.length - 1];
          if (last !== undefined) { setReady(last, false, true); wardrobeSlot = last; say('J' + (last + 1) + ' reprend son choix.', 100); } else { go('titre'); return; }
        }
        if (allReady()) { if (++wardrobeGo > 90) { go('hub'); return; } } else wardrobeGo = 0;
      } else if (e.b && screen !== 'resultat' && screen !== 'titre') { go('titre'); return; }
      menu.update(e);
    }
  }

  let last = performance.now(), acc = 0, paused = false;
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min(100, now - last); last = now;
    while (acc >= 1000 / 60) {
      acc -= 1000 / 60; demoT++;
      // The fade-in must finish even while a guide or the Pause menu holds the game, or the screen stays black.
      if (!paused) update(); else if (fade > 0) fade--;
    }
    draw();
  }

  function fit() {
    const w = Math.min(window.innerWidth, window.innerHeight * 16 / 9);
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = Math.floor(w) + 'px'; canvas.style.height = Math.floor(w * 9 / 16) + 'px';
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(w * 9 / 16 * dpr);
    scale = canvas.width / W;
  }
  window.addEventListener('resize', fit);
  canvas.addEventListener('pointerdown', (e) => {
    audio();
    if (!menu || window.Salle.isOpen() || introOn()) return;
    const r = canvas.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * W, py = (e.clientY - r.top) / r.height * H;
    if (screen === 'vestiaire') {
      const i = wardrobeChips.findIndex((c) => px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h);
      if (i >= 0) { wardrobeSlot = i; setReady(i, !wardrobeReady[i]); return; }
    }
    menu.click(px, py);
  });

  // ----- Pause menu (common to the games of the hall) -----
  window.Salle.init({
    id: 'cursus-honorum',
    music: false, sfx: true,
    onVolume: ({ sfx }) => { sfxVolume = sfx; if (master) master.gain.value = sfx; },
    difficulty: true,
    onDifficulty: (level) => { aiLevel = level; },
    toggles: [
      { label: 'Collision entre personnages', get: () => !!save.setup.collide, set: (v) => { save.setup.collide = !!v; writeSave(); } },
      { label: 'Rebonds au mur à l’infini', get: () => !!save.setup.wallInf, set: (v) => { save.setup.wallInf = !!v; writeSave(); } }
    ],
    canOpenByPad: () => !introOn(),
    canOpenByKey: () => !introOn(),
    controls: [
      ['Se déplacer, choisir', 'ZQSD ou flèches', 'Stick ou croix'],
      ['Sauter, prendre, poser', 'Espace, F ou Entrée', 'A'],
      ['Courir (maintenu) ; sinon on marche', 'Maj, E (J2 : Maj droite, Ctrl droit)', 'B ou gâchette'],
      ['Rebondir sur un mur', 'Sauter contre le mur', 'A contre le mur'],
      ['Tourner l’objet', 'G, R ou Maj', 'B'],
      ['Deux joueurs au clavier', 'J1 ZQSD + Espace, G, E ; J2 flèches + Entrée, Maj droite', ''],
      ['Deux manettes', 'Les menus se pilotent avec n’importe laquelle ; en partie, manette 1 = J1, manette 2 = J2', ''],
      ['Sur téléphone ou tablette', 'Croix glissante à gauche, boutons SAUT, TOURNER et COURIR à droite', ''],
      ['Pause', 'Échap', 'Start']
    ],
    onPause: () => { paused = true; },
    onResume: () => { paused = false; },
    onTitle: () => { partie = null; go('titre'); },
    canTitle: () => screen !== 'titre',
    leaveWarning: 'La manche en cours sera perdue.',
    saveKeys: [SAVE_KEY],
    records: () => [
      ['Parties jouées', window.Salle.stat('matches')],
      ['Victoires', window.Salle.stat('wins')],
      ['Drapeaux pris', window.Salle.stat('flags')],
      ['Adversaires touchés par un piège', window.Salle.stat('hits')],
      ['Niveaux faits', doneCount() + ' sur 5'],
      ['Cursus Honorum (niveau 6)', save.wonSix ? 'achevé' : 'à faire']
    ],
    guide: () => guideSteps(screen === 'partie' ? 'partie' : screen === 'hub' ? 'hub' : 'titre'),
    button: { top: '8px', left: '8px' }
  });

  // Touch screens: sliding cross and three buttons, turned into the same keys as joueur 1 au clavier
  if (window.Tactile) {
    window.Tactile.init({
      keys: { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS' },
      buttons: [{ id: 'a', label: 'SAUT', code: 'Space' }, { id: 'b', label: 'TOURNER', code: 'KeyG' }, { id: 'c', label: 'COURIR', code: 'KeyE' }]
    });
  }

  fit();
  go('titre');
  requestAnimationFrame(frame);

  // Hook for automated checks: drives the screens without going through the keyboard.
  window.__cursus = {
    get screen() { return screen; },
    get partie() { return partie; },
    get save() { return save; },
    go, startMatch, say,
    setAi: (l) => { aiLevel = l; },
    setSetup: (patch) => { Object.assign(save.setup, patch); writeSave(); },
    fastForward: (n) => { for (let i = 0; i < n; i++) update(); },
    freeze: (b) => { paused = !!b; },
    hub: () => hub,
    get ready() { return wardrobeReady.slice(); },
    get menuIndex() { return menu ? menu.index : -1; },
    leftSafe: LEFT_SAFE,
    setSlot: (i) => { wardrobeSlot = i; }
  };
})();
