/*
 * Drawing: levels, items, characters, panels. Logical canvas 960x540 (32x18 cells of 30 px).
 */
(function (root) {
  'use strict';
  const C = root.Cursus;
  const { T, COLS, ROWS, W, H, ITEMS } = C;

  const INK = '#1b1a2b';
  const SLOT_COLORS = ['#e2493b', '#3d86e0', '#43b05e', '#e6a92d'];
  const SLOT_NAMES = ['J1', 'J2', 'J3', 'J4'];
  const SERIF = 'Georgia, "Times New Roman", serif';
  const SANS = 'system-ui, "Segoe UI", Roboto, sans-serif';
  const FAMILY_COLORS = { build: '#c9a14a', move: '#4aa86a', attack: '#d2483c', destroy: '#9b6be0' };
  const FAMILY_NAMES = { build: 'Construit', move: 'Anime', attack: 'Attaque', destroy: 'Détruit' };

  // ----- Wardrobe -----
  const PERSOS = [
    { id: 'legionnaire', name: 'Légionnaire', skin: '#e9b98c', hair: '#4b2f1c', long: false },
    { id: 'vestale', name: 'Vestale', skin: '#f2cca4', hair: '#2c1b13', long: true, robe: true },
    { id: 'pelerin', name: 'Pèlerin', skin: '#d8a169', hair: '#7a4b2a', long: false },
    { id: 'croise', name: 'Croisé', skin: '#e9b98c', hair: '#d2a64b', long: false },
    { id: 'moine', name: 'Moine', skin: '#ebbb98', hair: '#6a4a33', tonsure: true, robe: true },
    { id: 'gaulois', name: 'Gaulois', skin: '#f1caa2', hair: '#c4672a', long: false, moustache: true }
  ];
  const COULEURS = [
    { name: 'Pourpre', c: '#c0392b' }, { name: 'Azur', c: '#2e86c1' }, { name: 'Olive', c: '#5d9b3a' }, { name: 'Or', c: '#e0b023' },
    { name: 'Améthyste', c: '#8e44ad' }, { name: 'Lin', c: '#ece5d3' }, { name: 'Brique', c: '#d3622a' }, { name: 'Nuit', c: '#2c3e5a' }
  ];
  const CAPES = [{ name: 'Sans cape', c: null }].concat(COULEURS);
  const TETES = ['Aucun', 'Galea', 'Laurier', 'Capuchon', 'Pétase', 'Mitre', 'Casquette de plombier'];
  const ACCS = ['Aucun', 'Croix', 'Bouclier', 'Chapelet', 'Écharpe'];

  function defaultLook(i) {
    const presets = [
      { perso: 0, tunique: 0, cape: 3, tete: 1, acc: 2 },
      { perso: 1, tunique: 5, cape: 2, tete: 2, acc: 3 },
      { perso: 3, tunique: 1, cape: 6, tete: 0, acc: 1 },
      { perso: 5, tunique: 3, cape: 0, tete: 6, acc: 4 }
    ];
    return Object.assign({}, presets[i % presets.length]);
  }

  // ----- Helpers -----
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function text(ctx, str, x, y, o) {
    o = o || {};
    ctx.font = (o.weight || '700') + ' ' + (o.size || 16) + 'px ' + (o.font || SANS);
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = o.base || 'alphabetic';
    if (o.shadow !== false) { ctx.fillStyle = o.shadowColor || 'rgba(0,0,0,.55)'; ctx.fillText(str, x + 1.5, y + 1.5); }
    ctx.fillStyle = o.color || '#fff';
    ctx.fillText(str, x, y);
  }
  function wrapText(ctx, str, x, y, maxW, lineH, o) {
    const words = String(str).split(' ');
    let line = '';
    let yy = y;
    words.forEach((word) => {
      const test = line ? line + ' ' + word : word;
      ctx.font = ((o && o.weight) || '600') + ' ' + ((o && o.size) || 14) + 'px ' + ((o && o.font) || SANS);
      if (ctx.measureText(test).width > maxW && line) { text(ctx, line, x, yy, o); line = word; yy += lineH; } else line = test;
    });
    if (line) text(ctx, line, x, yy, o);
    return yy;
  }
  function panel(ctx, x, y, w, h, o) {
    o = o || {};
    ctx.save();
    rr(ctx, x, y, w, h, o.r || 12);
    ctx.fillStyle = o.fill || 'rgba(20,18,38,.88)';
    ctx.fill();
    ctx.lineWidth = o.line || 2;
    ctx.strokeStyle = o.stroke || '#d9a441';
    ctx.stroke();
    ctx.restore();
  }
  function shade(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.max(0, Math.min(255, (n >> 16) + amount)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount)), b = Math.max(0, Math.min(255, (n & 255) + amount));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  // ----- Backdrops -----
  function drawBackdrop(ctx, level, t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, level.sky[0]); g.addColorStop(1, level.sky[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const id = level.id;
    if (id === 'cursus') {
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      for (let i = 0; i < 40; i++) { const x = (i * 97) % W, y = (i * 53) % 300; ctx.globalAlpha = 0.4 + 0.4 * Math.sin(t / 30 + i); ctx.fillRect(x, y, 2, 2); }
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = 'rgba(255,248,214,.85)';
      ctx.beginPath(); ctx.arc(820, 90, 34, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (let i = 0; i < 4; i++) {
        const x = ((i * 260 + t * 0.15) % (W + 200)) - 100, y = 60 + (i * 47) % 130;
        ctx.beginPath(); ctx.ellipse(x, y, 54, 14, 0, 0, 7); ctx.ellipse(x + 30, y - 8, 36, 12, 0, 0, 7); ctx.fill();
      }
    }
    // far silhouettes
    ctx.fillStyle = id === 'cursus' ? 'rgba(20,18,60,.55)' : 'rgba(70,90,110,.22)';
    ctx.beginPath(); ctx.moveTo(0, 400);
    for (let x = 0; x <= W; x += 40) ctx.lineTo(x, 380 - 36 * Math.sin(x / 130 + (id.length)) - 18 * Math.sin(x / 47));
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
    ctx.fillStyle = id === 'cursus' ? 'rgba(15,14,40,.6)' : 'rgba(60,70,90,.25)';
    if (id === 'forum' || id === 'hub') {
      for (let i = 0; i < 6; i++) { const x = 90 + i * 150; ctx.fillRect(x, 330, 14, 120); ctx.fillRect(x - 6, 322, 26, 10); }
      ctx.fillRect(60, 316, 800, 8);
    } else if (id === 'aqueduc') {
      for (let i = 0; i < 9; i++) { const x = 20 + i * 110; ctx.fillRect(x, 250, 24, 200); ctx.beginPath(); ctx.arc(x + 55, 330, 40, Math.PI, 0); ctx.fill(); }
      ctx.fillRect(0, 240, W, 14);
    } else if (id === 'castrum') {
      for (let i = 0; i < 12; i++) ctx.fillRect(i * 84, 300 + (i % 2) * 18, 54, 150);
      ctx.fillStyle = 'rgba(180,70,50,.5)';
      for (let i = 0; i < 4; i++) { ctx.fillRect(130 + i * 230, 250, 5, 90); ctx.fillRect(135 + i * 230, 252, 30, 22); }
    } else if (id === 'colisee') {
      for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(30 + i * 70, 360, 26, Math.PI, 0); ctx.rect(4 + i * 70, 360, 52, 90); ctx.fill(); }
    } else if (id === 'appia') {
      for (let i = 0; i < 9; i++) { const x = 40 + i * 110, h = 90 + (i % 3) * 20; ctx.beginPath(); ctx.moveTo(x, 450); ctx.lineTo(x + 14, 450 - h); ctx.lineTo(x + 28, 450); ctx.fill(); }
    } else if (id === 'cursus') {
      for (let i = 0; i < 7; i++) { const x = 60 + i * 140; ctx.fillRect(x, 260, 16, 190); }
      ctx.beginPath(); ctx.moveTo(40, 262); ctx.lineTo(500, 190); ctx.lineTo(920, 262); ctx.fill();
    }
  }

  // ----- Tiles -----
  function drawStone(ctx, x, y, level, up, o) {
    const base = (o && o.color) || level.stone;
    ctx.fillStyle = base; ctx.fillRect(x, y, T, T);
    ctx.fillStyle = shade(base, -16); ctx.fillRect(x, y + T - 4, T, 4);
    ctx.fillStyle = shade(base, 14); ctx.fillRect(x, y, T, 3);
    ctx.fillStyle = (o && o.edge) || level.edge;
    ctx.fillRect(x, y, 1, T); ctx.fillRect(x + T - 1, y, 1, T);
    if (((x / T) + (y / T)) % 2 === 0) ctx.fillRect(x + 6, y + 11, 10, 1); else ctx.fillRect(x + 12, y + 20, 11, 1);
    if (up) { ctx.fillStyle = level.accent; ctx.fillRect(x, y, T, 3); }
  }

  function drawFlag(ctx, f, level, t, taken) {
    const x = f.cx * T + T / 2, y = (f.cy + 1) * T;
    ctx.fillStyle = '#e8e4d6'; ctx.fillRect(x - 2, y - 2 * T + 2, 4, 2 * T - 2);
    ctx.fillStyle = '#c9a14a'; ctx.beginPath(); ctx.arc(x, y - 2 * T + 2, 4, 0, 7); ctx.fill();
    const colors = ['#e0483a', '#e0483a', '#d98e2c', '#d4b52c', '#8a56c4', '#e6c453'];
    const col = level.ranks ? colors[f.rank] : '#e0483a';
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(x + 2, y - 2 * T + 6);
    const wave = Math.sin(t / 8 + f.cx) * 3;
    ctx.quadraticCurveTo(x + 14, y - 2 * T + 6 + wave, x + 26, y - 2 * T + 10);
    ctx.quadraticCurveTo(x + 14, y - 2 * T + 18 - wave, x + 26, y - 2 * T + 24);
    ctx.lineTo(x + 2, y - 2 * T + 22); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
    if (level.ranks) {
      text(ctx, String(f.rank + 1), x + 12, y - 2 * T + 20, { size: 11, color: '#1b1a2b', align: 'center', shadow: false });
      text(ctx, f.name, x, y - 2 * T - 6, { size: 11, align: 'center', color: '#fff7dc' });
    } else {
      text(ctx, 'Signum', x, y - 2 * T - 6, { size: 11, align: 'center', color: '#fff7dc' });
    }
  }

  function drawLevel(ctx, level, world, t, opt) {
    opt = opt || {};
    drawBackdrop(ctx, level, t);
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = 0; cx < COLS; cx++) {
        const c = level.grid[cy][cx];
        const x = cx * T, y = cy * T;
        if (c === '#') {
          if (level.id === 'hub') {
            ctx.fillStyle = '#6aa23a'; ctx.fillRect(x, y, T, T);
            ctx.fillStyle = '#4e7d2a'; ctx.fillRect(x, y + T - 5, T, 5);
            ctx.fillStyle = '#8bc34a'; ctx.fillRect(x, y, T, 4);
            ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(x + 4, y + 12, 6, 3); ctx.fillRect(x + 18, y + 20, 7, 3);
          } else drawStone(ctx, x, y, level, cy > 0 && level.grid[cy - 1][cx] === '.' && !world.occ[(cy - 1) * COLS + cx] && level.grid[cy - 1][cx] !== '#');
        } else if (c === 't') {
          ctx.fillStyle = '#7a4d28'; ctx.fillRect(x, y, T, T);
          ctx.fillStyle = '#5e3a1c'; ctx.fillRect(x + 6, y, 3, T); ctx.fillRect(x + 20, y + 4, 3, T - 4);
        } else if ('abcdef'.includes(c)) {
          ctx.fillStyle = '#6aa23a'; ctx.fillRect(x, y, T, T);
        } else if (c === '~') {
          const g = ctx.createLinearGradient(0, y, 0, y + T);
          g.addColorStop(0, '#ffb347'); g.addColorStop(1, '#c0392b');
          ctx.fillStyle = g; ctx.fillRect(x, y, T, T);
          if (cy === 0 || level.grid[cy - 1][cx] !== '~') {
            ctx.fillStyle = '#ffe08a';
            ctx.beginPath(); ctx.moveTo(x, y + 6);
            for (let i = 0; i <= 6; i++) ctx.lineTo(x + i * 5, y + 4 + Math.sin(t / 10 + cx + i) * 3);
            ctx.lineTo(x + T, y + 12); ctx.lineTo(x, y + 12); ctx.fill();
          }
        } else if (c === '^') {
          ctx.fillStyle = '#cfd4dc';
          for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x + i * 10 + 1, y + T); ctx.lineTo(x + i * 10 + 6, y + 12); ctx.lineTo(x + i * 10 + 11, y + T); ctx.fill(); }
          ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
        } else if (c === 'S' && !opt.noMarks) {
          ctx.strokeStyle = 'rgba(255,248,214,.55)'; ctx.setLineDash([3, 4]); ctx.strokeRect(x + 3, y + 3, T - 6, T - 6); ctx.setLineDash([]);
        }
      }
    }
    if (level.id === 'hub') drawHubDecor(ctx, level, world, t, opt);
    (level.flags || []).forEach((f) => drawFlag(ctx, f, level, t));
  }

  function drawHubDecor(ctx, level, world, t, opt) {
    // Foliage over the trunk, and the portals
    ctx.fillStyle = '#3f8f3a';
    [[480, 150, 96], [400, 190, 70], [570, 190, 70], [480, 230, 60]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); });
    ctx.fillStyle = '#58b04a';
    [[455, 130, 60], [515, 150, 50]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); });
    const done = opt.done || [];
    const open6 = opt.unlocked;
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
      const c = level.grid[cy][cx];
      if (opt.noMarks || !'abcdef'.includes(c)) continue;
      const n = level.pads[c];
      if (cx > 0 && level.grid[cy][cx - 1] === c) continue;     // draw once per pair
      const x = cx * T, y = cy * T;
      const locked = n === 5 && !open6;
      const pulse = 0.5 + 0.5 * Math.sin(t / 14 + n);
      ctx.save();
      ctx.translate(x + T, y + 2);
      const R = 22;
      ctx.fillStyle = locked ? '#59586b' : (done[n] ? '#e8c451' : '#f6f2e4');
      ctx.beginPath(); ctx.ellipse(0, 0, R, 7, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = locked ? '#3c3b4d' : (done[n] ? '#b8892a' : '#d94a3a');
      ctx.beginPath(); ctx.ellipse(0, 0, R * 0.62, 4.2, 0, 0, Math.PI); ctx.fill();
      ctx.restore();
      if (!locked) {
        ctx.save(); ctx.globalAlpha = 0.25 + 0.25 * pulse; ctx.fillStyle = '#fff3b0';
        ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.lineTo(x + 2 * T - 14, y); ctx.lineTo(x + 2 * T - 6, y - 44); ctx.lineTo(x + 6, y - 44); ctx.fill(); ctx.restore();
      }
      const lv = C.LEVELS[n];
      text(ctx, (n + 1) + '. ' + lv.name, x + T, y - 50, { size: 13, align: 'center', color: locked ? '#d0cfe0' : '#fff7dc' });
      if (done[n]) text(ctx, 'Fait', x + T, y - 36, { size: 12, align: 'center', color: '#ffe08a' });
      if (locked) {
        ctx.fillStyle = '#d9a441'; rr(ctx, x + T - 10, y - 30, 20, 16, 3); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(x + T, y - 30, 7, Math.PI, 0); ctx.stroke();
        text(ctx, 'Terminez les cinq autres', x + T, y - 70, { size: 12, align: 'center', color: '#fff0c0' });
      }
    }
    // A small yellow bird, a discreet bow to the fast birds of old
    const bx = 600 + 40 * Math.sin(t / 90), by = 480;
    ctx.save(); ctx.translate(bx, by); ctx.scale(Math.cos(t / 90) > 0 ? 1 : -1, 1);
    ctx.fillStyle = '#f4d03f'; ctx.beginPath(); ctx.ellipse(0, -14, 11, 9, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(8, -26, 6, 6, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#e08a2c'; ctx.beginPath(); ctx.moveTo(13, -27); ctx.lineTo(20, -25); ctx.lineTo(13, -23); ctx.fill();
    ctx.fillRect(-3, -6, 2, 6 + Math.sin(t / 5) * 1.5); ctx.fillRect(3, -6, 2, 6 - Math.sin(t / 5) * 1.5);
    ctx.fillStyle = INK; ctx.fillRect(10, -29, 2, 2);
    ctx.restore();
  }

  // ----- Items -----
  function ownerColor(o) { return SLOT_COLORS[(o === undefined || o < 0 ? 0 : o) % 4]; }

  // Draw an item placement at pixel origin (x, y) with the given cell size.
  function drawItem(ctx, id, rot, x, y, cell, o) {
    o = o || {};
    const def = ITEMS[id];
    const cells = C.rotatedCells(id, rot);
    const s = cell / T;
    const dir = C.rotDir(def, rot);
    const t = o.t || 0;
    ctx.save();
    ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
    cells.forEach(([cx, cy], idx) => {
      const px = x + cx * cell, py = y + cy * cell;
      ctx.save(); ctx.translate(px, py); ctx.scale(s, s);
      drawCell(ctx, def, dir, idx, cells.length, t, o);
      ctx.restore();
    });
    ctx.restore();
    if (o.tint) {
      ctx.save();
      cells.forEach(([cx, cy]) => { rr(ctx, x + cx * cell + 1, y + cy * cell + 1, cell - 2, cell - 2, 3); ctx.lineWidth = 2.5; ctx.strokeStyle = o.tint; ctx.stroke(); });
      ctx.restore();
    }
  }

  function drawCell(ctx, def, dir, idx, count, t, o) {
    const k = def.kind;
    if (k === 'solid') {
      const col = o.stone || '#dcc99a';
      ctx.fillStyle = col; ctx.fillRect(0, 0, T, T);
      ctx.fillStyle = shade(col, 16); ctx.fillRect(0, 0, T, 4);
      ctx.fillStyle = shade(col, -22); ctx.fillRect(0, T - 4, T, 4);
      ctx.fillStyle = shade(col, -44); ctx.fillRect(0, 0, 1.5, T); ctx.fillRect(T - 1.5, 0, 1.5, T);
      ctx.fillRect(6, 14, 11, 1.5);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(0.75, 0.75, T - 1.5, T - 1.5);
    } else if (k === 'ressort') {
      ctx.translate(T / 2, T / 2); ctx.rotate(dir === 1 ? 0.5 : dir === 3 ? -0.5 : 0); ctx.translate(-T / 2, -T / 2);
      ctx.fillStyle = '#7a4d28'; ctx.fillRect(2, T - 8, T - 4, 8);
      ctx.strokeStyle = '#cfd4dc'; ctx.lineWidth = 4; ctx.beginPath();
      const squash = o.sprung ? 5 : 0;
      ctx.moveTo(6, T - 8); for (let i = 0; i < 4; i++) ctx.lineTo(i % 2 ? 7 : T - 7, T - 8 - (i + 1) * (4 - squash / 4));
      ctx.stroke();
      ctx.fillStyle = '#e0483a'; rr(ctx, 2, 4 + squash, T - 4, 7, 3); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
    } else if (k === 'fan') {
      ctx.fillStyle = '#8a8fa3'; ctx.fillRect(1, 1, T - 2, T - 2);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(1, 1, T - 2, T - 2);
      ctx.save(); ctx.translate(T / 2, T / 2); ctx.rotate(t / 4);
      ctx.fillStyle = '#e7ecf5';
      for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI * 2 / 3); ctx.beginPath(); ctx.ellipse(0, -7, 4, 8, 0, 0, 7); ctx.fill(); }
      ctx.restore();
      // arrow of the wind
      ctx.save(); ctx.translate(T / 2, T / 2); ctx.rotate(dir * Math.PI / 2);
      ctx.fillStyle = '#4aa8d8'; ctx.beginPath(); ctx.moveTo(0, -T / 2 + 1); ctx.lineTo(5, -T / 2 + 7); ctx.lineTo(-5, -T / 2 + 7); ctx.fill(); ctx.restore();
    } else if (k === 'tapis') {
      ctx.fillStyle = '#4b4a5e'; ctx.fillRect(0, 6, T, T - 12);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(0.5, 6.5, T - 1, T - 13);
      const off = ((t * (dir === 1 ? 0.6 : -0.6)) % 10 + 10) % 10;
      ctx.fillStyle = '#f0c040';
      for (let i = -1; i < 4; i++) {
        const cx = i * 10 + off;
        ctx.beginPath();
        if (dir === 1) { ctx.moveTo(cx, 11); ctx.lineTo(cx + 5, T / 2); ctx.lineTo(cx, T - 11); ctx.lineTo(cx + 2, T - 11); ctx.lineTo(cx + 7, T / 2); ctx.lineTo(cx + 2, 11); }
        else { ctx.moveTo(cx + 7, 11); ctx.lineTo(cx + 2, T / 2); ctx.lineTo(cx + 7, T - 11); ctx.lineTo(cx + 5, T - 11); ctx.lineTo(cx, T / 2); ctx.lineTo(cx + 5, 11); }
        ctx.fill();
      }
      ctx.fillStyle = '#8a8fa3'; ctx.beginPath(); ctx.arc(idx === 0 ? 4 : T, T / 2, 5, 0, 7); if (idx === count - 1) { ctx.arc(T - 4, T / 2, 5, 0, 7); } ctx.fill();
    } else if (k === 'pointes') {
      ctx.translate(T / 2, T / 2); ctx.rotate(dir * Math.PI / 2); ctx.translate(-T / 2, -T / 2);
      ctx.fillStyle = '#5b5d70'; ctx.fillRect(0, T - 7, T, 7);
      ctx.fillStyle = '#d7dce6'; ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(i * 10 + 0.5, T - 7); ctx.lineTo(i * 10 + 5, 3); ctx.lineTo(i * 10 + 9.5, T - 7); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    } else if (k === 'arbalete' || k === 'baliste') {
      ctx.fillStyle = k === 'arbalete' ? '#7a4d28' : '#5a4a3a'; ctx.fillRect(2, 8, T - 4, T - 10);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(2, 8, T - 4, T - 10);
      ctx.save(); ctx.translate(T / 2, T / 2); ctx.rotate(dir * Math.PI / 2);
      if (k === 'arbalete') {
        ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-11, -6); ctx.quadraticCurveTo(-4, -14, 11, -6); ctx.stroke();
        ctx.fillStyle = '#d7dce6'; ctx.beginPath(); ctx.moveTo(14, -6); ctx.lineTo(6, -9); ctx.lineTo(6, -3); ctx.fill();
        ctx.fillRect(-10, -7, 16, 2);
      } else {
        ctx.fillStyle = '#2f2f3d'; ctx.beginPath(); ctx.arc(8, -8, 7, 0, 7); ctx.fill();
        ctx.fillStyle = '#a07a46'; ctx.fillRect(-12, -6, 16, 5);
      }
      ctx.restore();
      ctx.fillStyle = '#2f2f3d'; ctx.beginPath(); ctx.arc(8, T - 3, 4, 0, 7); ctx.arc(T - 8, T - 3, 4, 0, 7); ctx.fill();
    } else if (k === 'foudre') {
      ctx.fillStyle = 'rgba(155,107,224,.35)'; ctx.fillRect(0, 0, T, T);
      if (idx === 0) {
        ctx.save(); ctx.translate(T, T); ctx.fillStyle = '#ffe36a'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(4, -26); ctx.lineTo(-10, 2); ctx.lineTo(-1, 2); ctx.lineTo(-6, 26); ctx.lineTo(12, -6); ctx.lineTo(3, -6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      }
    }
  }

  // Small preview of an item, centred in a box (cards)
  function drawItemIcon(ctx, id, cx, cy, boxW, boxH, t) {
    const b = C.bbox(id, 0);
    const cell = Math.min(boxW / b.w, boxH / b.h, 26);
    drawItem(ctx, id, 0, cx - b.w * cell / 2, cy - b.h * cell / 2, cell, { t });
  }

  // ----- Characters -----
  function drawHat(ctx, look, perso) {
    const hat = look.tete;
    if (hat === 1) {            // galea with a red crest
      ctx.fillStyle = '#b8c0cc'; ctx.beginPath(); ctx.arc(1, -31, 9.5, Math.PI, 0); ctx.lineTo(10, -28); ctx.lineTo(-8, -28); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#d63a2e'; ctx.beginPath(); ctx.moveTo(-6, -40); ctx.quadraticCurveTo(1, -50, 9, -40); ctx.lineTo(7, -38); ctx.quadraticCurveTo(1, -44, -4, -38); ctx.fill();
    } else if (hat === 2) {     // laurel
      ctx.strokeStyle = '#4a9a3a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(1, -31, 9.5, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.fillStyle = '#5db84a';
      for (let i = 0; i < 6; i++) { const a = Math.PI * (1.1 + i * 0.16); ctx.beginPath(); ctx.ellipse(1 + Math.cos(a) * 9.5, -31 + Math.sin(a) * 9.5, 3, 1.6, a, 0, 7); ctx.fill(); }
    } else if (hat === 3) {     // hood
      ctx.fillStyle = '#6b4a2c'; ctx.beginPath(); ctx.arc(0, -30, 11, Math.PI * 0.85, Math.PI * 2.15); ctx.lineTo(8, -22); ctx.lineTo(-9, -22); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = perso.skin; ctx.beginPath(); ctx.arc(2, -30, 7.4, 0, 7); ctx.fill();
    } else if (hat === 4) {     // petasos, a wide travelling hat
      ctx.fillStyle = '#c9a04a'; ctx.beginPath(); ctx.ellipse(1, -36, 16, 4.5, 0, 0, 7); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(1, -37, 7, Math.PI, 0); ctx.fill(); ctx.stroke();
    } else if (hat === 5) {     // mitre
      ctx.fillStyle = '#f3ecd6'; ctx.beginPath(); ctx.moveTo(-7, -36); ctx.lineTo(1, -52); ctx.lineTo(9, -36); ctx.closePath(); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#d9a441'; ctx.fillRect(-1, -48, 4, 10); ctx.fillRect(-4, -44, 10, 3);
    } else if (hat === 6) {     // plumber's cap, a wink
      ctx.fillStyle = '#d63a2e'; ctx.beginPath(); ctx.arc(1, -32, 9.5, Math.PI, 0); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillRect(2, -33, 12, 3); ctx.strokeRect(2, -33, 12, 3);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(2, -38, 3.2, 0, 7); ctx.fill();
    }
  }

  function faceExpression(p, state) {
    if (state === 'dead') return 'dead';
    if (state === 'win') return 'win';
    if (!p.ground && p.vy < -1) return 'up';
    if (!p.ground && p.vy > 4) return 'fall';
    return 'idle';
  }

  // Character with its feet at the middle of the bottom of the hitbox
  function drawPlayer(ctx, p, look, color, t, o) {
    o = o || {};
    const perso = PERSOS[look.perso % PERSOS.length];
    const tunic = COULEURS[look.tunique % COULEURS.length].c;
    const capeDef = CAPES[look.cape % CAPES.length];
    const state = o.state || 'run';
    const fx = p.x + p.w / 2, fy = p.y + p.h;
    const face = p.face || 1;
    const swing = p.ground ? Math.sin(p.anim * 1.6) * 4.5 : 0;
    ctx.save();
    ctx.translate(fx, fy);
    if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    ctx.scale(face * (o.scale || 1), o.scale || 1);
    ctx.lineJoin = 'round';
    // cape
    if (capeDef.c) {
      ctx.fillStyle = capeDef.c; ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
      const fl = Math.max(-6, Math.min(6, -p.vx * 1.6)) - (p.ground ? 0 : 2);
      ctx.beginPath(); ctx.moveTo(-5, -24); ctx.lineTo(-11 + fl, -6); ctx.lineTo(-4 + fl * 0.6, -4); ctx.lineTo(3, -22); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // long hair behind
    if (perso.long) { ctx.fillStyle = perso.hair; ctx.fillRect(-9, -36, 7, 20); }
    // legs
    ctx.fillStyle = perso.skin; ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
    const lift = p.ground ? 0 : 3;
    ctx.fillRect(-6 + swing * 0.5, -9, 5, 9 - lift); ctx.strokeRect(-6 + swing * 0.5, -9, 5, 9 - lift);
    ctx.fillRect(1 - swing * 0.5, -9, 5, 9 - (p.ground ? 0 : 0)); ctx.strokeRect(1 - swing * 0.5, -9, 5, 9);
    ctx.fillStyle = '#4a3220'; ctx.fillRect(-7 + swing * 0.5, -2, 7, 2); ctx.fillRect(1 - swing * 0.5, -2, 7, 2);
    // tunic
    ctx.fillStyle = tunic;
    ctx.beginPath(); ctx.moveTo(-9, -24); ctx.lineTo(9, -24); ctx.lineTo(perso.robe ? 11 : 10, perso.robe ? -3 : -8); ctx.lineTo(perso.robe ? -11 : -10, perso.robe ? -3 : -8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = shade(tunic, -40); ctx.fillRect(-9, -15, 18, 3);
    // arm
    const up = !p.ground && p.vy < 0 || state === 'win';
    ctx.fillStyle = perso.skin;
    ctx.beginPath();
    if (up) { ctx.moveTo(5, -22); ctx.lineTo(11, -33); ctx.lineTo(14, -31); ctx.lineTo(9, -20); } else { ctx.moveTo(5, -22); ctx.lineTo(10 + swing * 0.3, -12); ctx.lineTo(7 + swing * 0.3, -11); ctx.lineTo(3, -20); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // accessories on the body
    const acc = look.acc;
    if (acc === 1) { ctx.fillStyle = '#e8c451'; ctx.fillRect(-1, -23, 3, 9); ctx.fillRect(-3, -21, 7, 3); }
    else if (acc === 2) { ctx.fillStyle = '#b8352a'; rr(ctx, 4, -22, 9, 13, 3); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#e8c451'; ctx.fillRect(7, -18, 3, 5); }
    else if (acc === 3) { ctx.fillStyle = '#f3ecd6'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(-4 + i * 1.6, -22 + Math.abs(i - 2.5) * 1.8 + 4, 1.4, 0, 7); ctx.fill(); } ctx.fillStyle = '#e8c451'; ctx.fillRect(-1, -14, 2, 5); }
    else if (acc === 4) { ctx.fillStyle = '#e8e0cf'; ctx.fillRect(-9, -25, 18, 4); ctx.strokeRect(-9, -25, 18, 4); ctx.fillRect(5, -25, 4, 11); }
    // head
    ctx.fillStyle = perso.skin; ctx.beginPath(); ctx.arc(1, -31, 8.5, 0, 7); ctx.fill(); ctx.stroke();
    if (!perso.tonsure) { ctx.fillStyle = perso.hair; ctx.beginPath(); ctx.arc(1, -32, 8.7, Math.PI * 0.95, Math.PI * 2.05); ctx.lineTo(8, -34); ctx.lineTo(-6, -33); ctx.fill(); }
    else { ctx.fillStyle = perso.hair; ctx.beginPath(); ctx.arc(1, -31, 8.7, Math.PI * 0.2, Math.PI * 0.95, true); ctx.arc(1, -31, 8.7, Math.PI * 1.05, Math.PI * 1.35); ctx.fill(); ctx.beginPath(); ctx.arc(-6, -29, 3, 0, 7); ctx.fill(); }
    // face
    const ex = faceExpression(p, state);
    ctx.fillStyle = '#fff';
    if (ex === 'dead') { ctx.strokeStyle = INK; ctx.lineWidth = 1.6; [[1, 6]].concat([[5, 8]]).forEach(([x]) => { ctx.beginPath(); ctx.moveTo(x - 2, -34); ctx.lineTo(x + 2, -30); ctx.moveTo(x + 2, -34); ctx.lineTo(x - 2, -30); ctx.stroke(); }); }
    else {
      const big = ex === 'up' || ex === 'fall' ? 3 : 2.4;
      ctx.beginPath(); ctx.arc(3, -32, big, 0, 7); ctx.arc(8, -32, big, 0, 7); ctx.fill();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(4, -32, 1.2, 0, 7); ctx.arc(9, -32, 1.2, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ex === 'win') ctx.arc(6, -28.5, 3, 0.1, Math.PI - 0.1);
    else if (ex === 'dead' || ex === 'fall') ctx.arc(6, -25.5, 2.2, Math.PI * 1.1, Math.PI * 1.9);
    else if (ex === 'up') ctx.ellipse(6, -27, 1.8, 2.2, 0, 0, 7);
    else { ctx.moveTo(4, -27); ctx.lineTo(8, -27); }
    ctx.stroke();
    if (perso.moustache) { ctx.fillStyle = perso.hair; ctx.beginPath(); ctx.moveTo(3, -28); ctx.quadraticCurveTo(8, -26, 13, -29); ctx.quadraticCurveTo(8, -30, 3, -28); ctx.fill(); }
    drawHat(ctx, look, perso);
    ctx.restore();
    if (o.label) {
      const lx = fx, ly = fy - 56;
      ctx.save();
      if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
      ctx.fillStyle = color; rr(ctx, lx - 11, ly - 9, 22, 13, 6); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      text(ctx, o.label, lx, ly + 1, { size: 10, align: 'center', shadow: false, color: '#fff' });
      ctx.restore();
    }
  }

  function drawProjectiles(ctx, world, F) {
    C.projectilesAt(world, F).forEach((q) => {
      if (q.kind === 'arbalete') {
        ctx.fillStyle = '#d7dce6'; ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, 7); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = '#2f2f3d'; ctx.beginPath(); ctx.arc(q.x, q.y, 8, 0, 7); ctx.fill();
        ctx.fillStyle = '#6a6a80'; ctx.beginPath(); ctx.arc(q.x - 2.5, q.y - 2.5, 2.6, 0, 7); ctx.fill();
      }
    });
  }

  root.Cursus.R = {
    INK, SLOT_COLORS, SLOT_NAMES, SERIF, SANS, FAMILY_COLORS, FAMILY_NAMES, PERSOS, COULEURS, CAPES, TETES, ACCS,
    defaultLook, rr, text, wrapText, panel, shade, drawBackdrop, drawLevel, drawItem, drawItemIcon, drawPlayer, drawProjectiles, ownerColor
  };
})(typeof window !== 'undefined' ? window : globalThis);
