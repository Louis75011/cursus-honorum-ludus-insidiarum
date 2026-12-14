/*
 * Intro commune de "La salle de jeux" : les deux signatures (FloMilio, puis Waitoz) au lancement.
 * Même fichier dans chaque jeu (js/intro.js). À charger EN PREMIER (avant socle.js), sans autre appel.
 *   - passable par touche, clic, toucher ou bouton de manette ;
 *   - ?nointro dans l'adresse la supprime (tests) ;
 *   - réglage mémorisé (localStorage 'salle_intro' = 'off') et proposé dans le menu Pause par socle.js ;
 *   - window.SalleIntro.active() dit si elle tourne encore : le jeu ignore ses touches pendant ce temps
 *     (elle les intercepte déjà en phase de capture).
 * Bataille des Champions et Arx Citharoedi ont leur propre intro (même rendu) : ils n'ont pas besoin de ce fichier.
 */
(function () {
  'use strict';
  const KEY = 'salle_intro';
  const enabled = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };
  const set = (on) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* mode privé */ } };
  let running = false;
  window.SalleIntro = { enabled, set, active: () => running };
  if (!enabled() || /[?&]nointro/.test(location.search)) return;

  const css = [
    '@keyframes sjShow{0%{opacity:0}12%{opacity:1}82%{opacity:1}100%{opacity:0}}',
    '@keyframes sjWrite{to{clip-path:inset(-20% 0 -20% 0)}}',
    '@keyframes sjDraw{from{opacity:1;stroke-dashoffset:1}to{opacity:1;stroke-dashoffset:0}}',
    '@keyframes sjRoll{to{opacity:1;transform:none}}',
    '#sj-intro{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:#0b0f19;cursor:pointer;transition:opacity .5s ease}',
    '#sj-intro.out{opacity:0;pointer-events:none}',
    '#sj-intro .sig{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;opacity:0;font-family:Caveat,"Segoe Script","Brush Script MT",cursive;font-weight:700;line-height:1}',
    '#sj-intro .sig-1{font-size:clamp(38px,11vw,72px)}',
    '#sj-intro .sig-2{font-size:clamp(48px,15vw,104px);letter-spacing:.04em;perspective:600px}',
    '#sj-intro .flo{color:#7dd3fc;text-shadow:0 0 14px rgba(56,189,248,.55)}',
    '#sj-intro .milio{color:#fbbf24;text-shadow:0 0 14px rgba(251,191,36,.45)}',
    '#sj-intro .write{display:inline-block;clip-path:inset(-20% 100% -20% 0)}',
    '#sj-intro .swash{display:block;width:clamp(150px,38vw,260px);height:22px;margin:6px auto 0;overflow:visible}',
    '#sj-intro .swash path{fill:none;stroke:#94a3b8;stroke-width:2.5;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1;opacity:0}',
    '#sj-intro .sig-2 .ltr{display:inline-block;color:#ef4444;text-shadow:0 0 18px rgba(239,68,68,.7),0 0 4px rgba(254,202,202,.6);opacity:0;transform:translateY(46%) rotateX(95deg) scale(.7);transform-origin:50% 100%}',
    '#sj-intro .skip{position:absolute;bottom:22px;left:0;right:0;text-align:center;font:600 11px sans-serif;color:#475569;letter-spacing:.04em}',
    '#sj-intro.run .sig-1{animation:sjShow 2.2s .2s both}',
    '#sj-intro.run .sig-1 .write{animation:sjWrite 1.1s .45s cubic-bezier(.4,0,.2,1) forwards}',
    '#sj-intro.run .sig-1 .swash path{animation:sjDraw .9s 1.2s ease-out forwards}',
    '#sj-intro.run .sig-2{animation:sjShow 2.2s 2.35s both}',
    '#sj-intro.run .sig-2 .ltr{animation:sjRoll .62s cubic-bezier(.2,.9,.3,1.2) forwards;animation-delay:calc(2.5s + var(--i) * .11s)}',
    '@media (prefers-reduced-motion:reduce){#sj-intro.run .sig-1{animation:sjShow 1.2s .1s both}#sj-intro.run .sig-1 .write{animation:none;clip-path:none}#sj-intro.run .sig-1 .swash path{animation:none;stroke-dashoffset:0;opacity:1}#sj-intro.run .sig-2{animation:sjShow 1.2s 1.3s both}#sj-intro.run .sig-2 .ltr{animation:none;opacity:1;transform:none}}'
  ].join('\n');

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let box = null;
  let timer = 0;

  function end() {
    if (!running) return;
    running = false;
    clearTimeout(timer);
    window.removeEventListener('keydown', on_key, true);
    window.removeEventListener('keyup', swallow, true);
    box.classList.add('out');
    setTimeout(() => { if (box && box.parentNode) box.parentNode.removeChild(box); }, 600);
  }
  function swallow(event) { if (running) { event.stopImmediatePropagation(); event.preventDefault(); } }
  function on_key(event) {
    if (!running) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (event.code !== 'F5' && event.code !== 'F12') end();
  }
  function poll_pad() {
    if (!running) return;
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    if (pads.some((p) => p && p.connected && p.buttons.some((b) => b.pressed))) { end(); return; }
    requestAnimationFrame(poll_pad);
  }

  function start() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    box = document.createElement('div');
    box.id = 'sj-intro';
    box.setAttribute('aria-hidden', 'true');
    const letters = 'Waitoz'.split('').map((c, i) => '<span class="ltr" style="--i:' + i + '">' + c + '</span>').join('');
    box.innerHTML = '<div class="sig sig-1"><span class="write"><span class="flo">Flo</span><span class="milio">Milio</span></span>'
      + '<svg class="swash" viewBox="0 0 220 22" preserveAspectRatio="none"><path pathLength="1" d="M4 15 C 48 2, 96 22, 150 10 S 206 4, 216 9"/></svg></div>'
      + '<div class="sig sig-2">' + letters + '</div>'
      + '<div class="skip">Touche, clic ou bouton pour passer</div>';
    document.body.appendChild(box);
    running = true;
    box.addEventListener('pointerdown', (event) => { event.stopPropagation(); end(); });
    window.addEventListener('keydown', on_key, true);
    window.addEventListener('keyup', swallow, true);
    requestAnimationFrame(() => box.classList.add('run'));
    timer = setTimeout(end, reduced ? 2800 : 4700);
    // Une manette déjà appuyée au chargement ne la passe pas : on attend un peu avant d'écouter.
    setTimeout(poll_pad, 400);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
