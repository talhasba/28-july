/* Dayfile — the engine.
 *
 * A score is kept in localStorage. Time on the page, scrolling and clicking
 * raise it; score -> level 0..15. Level 15 is the cake.
 *
 * Markup hooks:
 *   data-v{N}="..."   replace the element's HTML once level >= N
 *   data-p{N}="..."   replace an input's placeholder once level >= N
 *   data-min="N"      hidden until level >= N
 *   data-max="N"      hidden once level > N
 * Changes are only made while an element is OFF screen, so nothing is ever
 * seen changing. It's just different when you scroll back.
 *
 * Debug:  ?level=7   jump to a level (sticks for this tab; ?level=off to undo)
 *         ?reset     start over
 *         ?for=Name  use this name instead of the one in config.js
 */
(function () {
  'use strict';

  /* ---------- config ---------- */
  const C = Object.assign({ name: '', from: '', candles: 28, pace: 1, message: [] }, window.BIRTHDAY || {});
  const qs = new URLSearchParams(location.search);
  if (qs.get('for')) C.name = qs.get('for').slice(0, 40);
  const NAME = String(C.name || '').trim();
  const FROM = String(C.from || '').trim();
  const MAXL = 15;
  const CAKE = 15;
  const STEP = 1.75 / Math.max(0.1, +C.pace || 1);

  const root = document.documentElement;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const fmt = (n) => Math.max(0, Math.round(n)).toLocaleString('en-GB');
  const pad2 = (n) => String(n).padStart(2, '0');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const snd = (fn, ...a) => { const s = window.DaySound; if (s && typeof s[fn] === 'function') return s[fn](...a); };

  /* ---------- state ---------- */
  const KEY = 'dayfile.v1';
  const FK = 'dayfile.force';
  const fresh = (rounds) => ({ score: 0, rounds: rounds || 0, cookie: null, wishes: [], seen: {} });
  const ss = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  let S;
  try { S = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { S = fresh(); }
  if (qs.has('reset')) { S = fresh(); ss.del(FK); }
  if (qs.has('level')) {
    const v = qs.get('level');
    if (v === 'off' || v === '') ss.del(FK); else ss.set(FK, String(Math.max(0, Math.min(MAXL, parseInt(v, 10) || 0))));
  }
  const forcedRaw = ss.get(FK);
  const forced = forcedRaw === null ? null : +forcedRaw;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
  const once = (k) => { if (S.seen[k]) return false; S.seen[k] = 1; save(); return true; };

  S.score += 0.5; // every visit counts a little
  const computeLevel = () => (forced !== null ? forced : Math.min(MAXL, Math.floor(S.score / STEP)));
  let L = computeLevel();
  root.dataset.level = L;
  if (S.rounds > 0) root.classList.add('after');

  /* ---------- dates ---------- */
  const today = new Date();
  const BM = 5; // the birthday month, 0-based: 5 = June
  const isBirthday = today.getMonth() === BM && today.getDate() === 28;
  function next28() {
    const n = new Date();
    let d = new Date(n.getFullYear(), BM, 28);
    if (n.getMonth() === BM && n.getDate() === 28) return d;
    if (n >= d) d = new Date(n.getFullYear() + 1, BM, 28);
    return d;
  }
  const T28 = next28();
  const WEEKDAY = T28.toLocaleDateString('en-GB', { weekday: 'long' });
  const LONG28 = T28.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const TODAY = today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  /* ---------- tokens ---------- */
  function fill(scope) {
    $$('.nm', scope).forEach((e) => { e.textContent = NAME || 'you'; });
    $$('.nm-cap', scope).forEach((e) => { e.textContent = NAME || 'You'; });
    $$('.nm-comma', scope).forEach((e) => { e.textContent = NAME ? ', ' + NAME : ''; });
    $$('.today', scope).forEach((e) => { e.textContent = TODAY; });
    $$('.curyr', scope).forEach((e) => { e.textContent = today.getFullYear(); });
  }
  fill(document);

  /* ---------- variant engine ---------- */
  const items = [];
  function reg(el, apply) { items.push({ el, apply, at: -1 }); }

  function rectOf(el) {
    let e = el;
    for (let i = 0; i < 30 && e && e !== document.body; i++) {
      const r = e.getBoundingClientRect();
      if (r.width || r.height) return r;
      e = e.previousElementSibling || e.parentElement;
    }
    return null;
  }
  function offscreen(el) {
    const r = rectOf(el);
    if (!r) return true;
    return r.bottom < -20 || r.top > window.innerHeight + 20;
  }

  $$('*').forEach((el) => {
    const vs = [], ps = [];
    for (const a of el.attributes) {
      let m = /^data-v(\d+)$/.exec(a.name);
      if (m) vs.push(+m[1]);
      m = /^data-p(\d+)$/.exec(a.name);
      if (m) ps.push(+m[1]);
    }
    const min = el.hasAttribute('data-min') ? +el.dataset.min : null;
    const max = el.hasAttribute('data-max') ? +el.dataset.max : null;
    if (!vs.length && !ps.length && min === null && max === null) return;
    vs.sort((a, b) => a - b); ps.sort((a, b) => a - b);
    const base = el.innerHTML, basePh = el.getAttribute('placeholder');
    let cur = -1, curP = -1;
    reg(el, (lv) => {
      let k = 0; for (const n of vs) if (n <= lv) k = n;
      if (vs.length && k !== cur) { el.innerHTML = k ? el.getAttribute('data-v' + k) : base; cur = k; fill(el); }
      let kp = 0; for (const n of ps) if (n <= lv) kp = n;
      if (ps.length && kp !== curP && document.activeElement !== el) { el.setAttribute('placeholder', kp ? el.getAttribute('data-p' + kp) : basePh); curP = kp; }
      el.hidden = (min !== null && lv < min) || (max !== null && lv > max);
    });
  });

  function pump(force) {
    for (const it of items) {
      if (it.at === L) continue;
      if (force || offscreen(it.el)) { it.apply(L); it.at = L; }
    }
  }

  /* ---------- level classes (applied while the page is moving) ---------- */
  let classesAt = -1, classesDue = 0;
  const classHooks = [];
  function applyClasses() {
    for (let i = 1; i <= MAXL; i++) root.classList.toggle('w' + i, i <= L);
    classesAt = L;
    classHooks.forEach((fn) => fn(L));
  }

  /* ---------- countdown ---------- */
  const cd = { el: $('#countdown'), mode: -1, extra: 0, k: 0, n: 10, hold: 0 };
  const cdLabel = $('.cd-label', cd.el), cdNum = $('.cd-num', cd.el), cdSub = $('.cd-sub', cd.el);
  const cdModeFor = (lv) => (isBirthday ? 9 : lv === 14 ? 5 : lv >= 10 ? 4 : lv >= 8 ? 3 : lv >= 6 ? 2 : lv >= 4 ? 1 : 0);
  reg(cd.el, (lv) => { const m = cdModeFor(lv); if (m !== cd.mode) { cd.mode = m; cd.k = 0; cd.n = 10; cd.hold = 0; } cdTick(); });
  function cdTick() {
    const ms = Math.max(0, T28 - Date.now());
    let label = 'Next 28 June in', num = '', sub = LONG28;
    if (cd.mode <= 1) {
      if (cd.mode === 1) { cd.extra += 1; sub = LONG28 + ' (getting closer faster)'; }
      const real = Math.floor(ms / 1000);
      const s = cd.mode === 1 ? Math.max(Math.min(real, 86400 * 3), real - cd.extra) : real;
      num = `${Math.floor(s / 86400)} days ${pad2(Math.floor(s / 3600) % 24)}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
    } else if (cd.mode === 2) {
      const units = [
        `${fmt(Math.ceil(ms / 864e5))} days`,
        `${fmt(Math.ceil(ms / 36e5))} hours`,
        `${fmt(Math.ceil(ms / 6e4))} minutes`,
        `${fmt(Math.ceil(ms / 864e5))} sleeps`,
        `${fmt(ms / 1000 * 1.2 / 1e6)} million heartbeats`,
        '1 cake',
      ];
      num = units[Math.floor(cd.k / 5) % units.length];
      sub = 'We’ve been counting in every unit we know.';
    } else if (cd.mode === 3) {
      label = 'Almost…';
      sub = 'Hold on. Hold on.';
      if (cd.hold > 0) { cd.hold--; num = '…not yet.'; if (!cd.hold) cd.n = 10; }
      else { num = String(cd.n); if (cd.k % 2 === 0) { cd.n--; if (cd.n < 1) cd.hold = 4; } }
    } else if (cd.mode === 5) {
      label = 'Shh';
      num = ['3…', '2…', '2…', '2…', '2 and a half…', '2 and three quarters…'][Math.floor(cd.k / 6) % 6];
      sub = 'Wait for it. Wait for it.';
    } else if (cd.mode === 4) {
      label = 'It’s 28 June'; num = '00:00:00'; sub = 'It’s today. It’s always today.';
    } else {
      label = 'It’s 28 June!'; num = 'Today 🎉'; sub = 'Happy birthday to everyone born today.';
    }
    cd.k++;
    if (cdLabel.textContent !== label) cdLabel.textContent = label;
    if (cdNum.textContent !== num) cdNum.textContent = num;
    if (cdSub.textContent !== sub) cdSub.textContent = sub;
  }

  /* ---------- mini calendar ---------- */
  const calCard = $('#calendar');
  reg(calCard, (lv) => {
    const y = T28.getFullYear();
    const lead = (new Date(y, BM, 1).getDay() + 6) % 7;
    const mdays = new Date(y, BM + 1, 0).getDate();
    let html = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((h) => `<span class="h">${lv >= 10 ? '28' : h}</span>`).join('');
    html += '<span></span>'.repeat(lead);
    // every day of the month is 28 June (except while the others are off in the conga line)
    for (let d = 1; d <= mdays; d++) {
      let cls = 'd', shown = 28;
      if (d === 28) cls += ' is28';
      else if (lv >= 12 && lv < 15) { shown = ''; cls += ' gone'; }
      else cls += lv >= 15 ? ' also28 back' : ' also28';
      html += `<span class="${cls}">${shown}</span>`;
    }
    $('.cal-grid', calCard).innerHTML = html;
    $('.cal-title', calCard).textContent = lv >= 15 ? 'June (everyone’s back)' : lv === 14 ? 'Shh' : lv >= 12 ? 'June (empty)' : lv >= 10 ? '28 June 28 June' : lv >= 8 ? 'June (all of it)' : `June ${y}`;
    $('.cal-cap', calCard).textContent =
      lv >= 15 ? 'Every single day came back. For you.' :
      lv === 14 ? 'The other days are hiding. Don’t say anything.' :
      lv >= 12 ? 'The other 29 days have left to join the conga line. 28 is holding the fort.' :
      lv >= 8 ? 'Please stop checking the calendar. It isn’t going to change back.' :
      lv >= 6 ? 'Still 28 June, all month. Nobody seems to mind.' :
      lv >= 4 ? 'Every day this month is 28 June. We’ve reported it twice.' :
      `Every day this month is 28 June. The real one is a ${WEEKDAY}.`;
  });

  /* ---------- tear-off calendar ---------- */
  const tear = $('.tearoff');
  const pad = $('.pad', tear);
  const padReset = $('.pad-reset', tear);
  const padCandles = $('.pad-candles', tear);
  let torn = 0, tearing = false;
  const candleHTML = (n) => '<span class="candle"></span>'.repeat(n);
  function sheetContent(n) {
    if (L >= 3 || n === 0) {
      const w = n === 0 ? WEEKDAY : L >= 8 ? 'still' : L >= 5 ? 'again' : WEEKDAY;
      return { m: 'June', d: 28, w };
    }
    const d = new Date(T28.getFullYear(), BM, 28 + n);
    return { m: d.toLocaleDateString('en-GB', { month: 'long' }), d: d.getDate(), w: d.toLocaleDateString('en-GB', { weekday: 'long' }) };
  }
  function setSheet(sheet, n) {
    const c = sheetContent(n);
    $('.sh-m', sheet).textContent = c.m;
    $('.sh-d', sheet).textContent = c.d;
    $('.sh-w', sheet).textContent = c.w;
  }
  const firstSheet = $('.sheet', pad);
  firstSheet.classList.add('top');
  setSheet(firstSheet, 0);
  reg(tear, (lv) => {
    padCandles.innerHTML = candleHTML(lv >= 5 ? Math.min(lv - 4, 6) : 0);
    const top = $('.sheet.top', pad);
    if (top && !tearing) setSheet(top, torn);
  });
  let pileEl = null;
  function addToPile(c) {
    if (!pileEl) { pileEl = document.createElement('div'); pileEl.className = 'pile'; pileEl.setAttribute('aria-hidden', 'true'); document.body.append(pileEl); }
    const m = document.createElement('div');
    m.className = 'mini';
    m.textContent = c.d;
    m.style.transform = `translate(${rnd(-30, 30)}px, ${rnd(-4, 4) - pileEl.children.length * 2}px) rotate(${rnd(-35, 35)}deg)`;
    pileEl.append(m);
    while (pileEl.children.length > 14) pileEl.firstChild.remove();
  }
  pad.addEventListener('click', () => {
    if (tearing) return;
    tearing = true;
    const top = $('.sheet.top', pad);
    const was = { d: $('.sh-d', top).textContent };
    torn++;
    const next = top.cloneNode(true);
    next.classList.remove('top', 'tearing');
    next.classList.add('under');
    setSheet(next, torn);
    pad.insertBefore(next, top);
    top.classList.add('tearing');
    snd('rip');
    S.score += 0.15;
    setTimeout(() => {
      top.remove();
      next.classList.remove('under');
      next.classList.add('top');
      tearing = false;
      if (L >= 6) addToPile(was);
      padReset.hidden = !(L < 3 && torn > 0);
    }, 1050);
  });
  padReset.addEventListener('click', () => {
    torn = 0;
    setSheet($('.sheet.top', pad), 0);
    padReset.hidden = true;
  });

  /* ---------- the cake ---------- */
  const cakeWrap = $('.cake-wrap');
  const cakeCandles = $('.cake .candles');
  const nCandles = Math.max(1, Math.min(80, parseInt(C.candles, 10) || 28));
  cakeCandles.innerHTML = candleHTML(nCandles);
  let finaleOn = false;
  function blowOut(c) {
    if (c.classList.contains('out')) return;
    c.classList.add('out');
    const sm = document.createElement('span'); sm.className = 'smoke'; c.append(sm);
    snd('puff');
    if (!$$('.candle:not(.out)', cakeCandles).length) setTimeout(celebrate, 700);
  }
  cakeCandles.addEventListener('click', (e) => { if (e.target.classList.contains('candle')) blowOut(e.target); });
  $('.blow', cakeWrap).addEventListener('click', () => {
    snd('whoosh');
    $$('.candle:not(.out)', cakeCandles).forEach((c, i) => setTimeout(() => {
      if (c.classList.contains('out')) return;
      c.classList.add('out');
      const sm = document.createElement('span'); sm.className = 'smoke'; c.append(sm);
      if (!$$('.candle:not(.out)', cakeCandles).length) setTimeout(celebrate, 900);
    }, i * 35));
  });

  /* ---------- confetti ---------- */
  const confetti = (() => {
    let cv = null, cx, parts = [], rainUntil = 0, running = false;
    const COLORS = ['#e85a76', '#ffcf4a', '#5bb3e0', '#7bc47f', '#b48cf2', '#ff8a3d'];
    function ensure() {
      if (cv) return;
      cv = document.createElement('canvas'); cv.className = 'confetti'; document.body.append(cv);
      cx = cv.getContext('2d'); size(); addEventListener('resize', size);
    }
    function size() { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; }
    function add(x, y, vx, vy) {
      parts.push({ x, y, vx, vy, r: rnd(0, 6.28), vr: rnd(-.2, .2), w: rnd(6, 11), h: rnd(3, 6), c: COLORS[(Math.random() * COLORS.length) | 0], life: 1 });
    }
    function loop() {
      const d = devicePixelRatio;
      cx.clearRect(0, 0, cv.width, cv.height);
      if (Date.now() < rainUntil) for (let i = 0; i < 5; i++) add(rnd(0, innerWidth), -10, rnd(-1, 1), rnd(1, 3));
      parts = parts.filter((p) => p.y < innerHeight + 30 && p.life > 0);
      for (const p of parts) {
        p.vy += 0.09; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        if (p.vy > 3.2) p.vy = 3.2;
        cx.save(); cx.translate(p.x * d, p.y * d); cx.rotate(p.r); cx.fillStyle = p.c;
        cx.fillRect(-p.w * d / 2, -p.h * d / 2, p.w * d, p.h * d * Math.abs(Math.cos(p.r * 2)) + d); cx.restore();
      }
      if (parts.length || Date.now() < rainUntil) requestAnimationFrame(loop); else { running = false; cx.clearRect(0, 0, cv.width, cv.height); }
    }
    function go() { if (!running) { running = true; requestAnimationFrame(loop); } }
    return {
      burst(x, y, n) { ensure(); for (let i = 0; i < (n || 30); i++) { const a = rnd(0, 6.28), s = rnd(2, 7); add(x, y, Math.cos(a) * s, Math.sin(a) * s - 2); } go(); },
      rain(ms) { ensure(); rainUntil = Math.max(rainUntil, Date.now() + ms); go(); },
    };
  })();

  /* ---------- toasts ---------- */
  const toasts = document.createElement('div');
  toasts.className = 'toasts'; toasts.setAttribute('aria-live', 'polite');
  document.body.append(toasts);
  const live = new Map(); // text -> toast, so the same message never stacks
  function toast(text, icon, ms) {
    const hide = (t) => { clearTimeout(t._timer); live.delete(t._text); t.classList.add('out'); setTimeout(() => t.remove(), 450); };
    let t = live.get(text);
    if (t) {
      // already showing: give it a nudge and keep it up a little longer
      t.classList.remove('nudge'); void t.offsetWidth; t.classList.add('nudge');
    } else {
      t = document.createElement('div');
      t.className = 'toast';
      t.innerHTML = `<i>${icon || '🎈'}</i><span></span>`;
      t.lastChild.textContent = text;
      t._text = text;
      live.set(text, t);
      toasts.append(t);
      const shown = [...live.values()];
      if (shown.length > 3) hide(shown[0]);
    }
    clearTimeout(t._timer);
    t._timer = setTimeout(() => hide(t), ms || 5200);
  }
  const MILESTONES = {
    2: ['Mira from Lisbon just left a birthday wish.', '💬'],
    4: ['Someone born on 28 June is viewing this page.', '👀'],
    5: ['27 June has left the chat.', '🚪'],
    6: ['29 June is typing…', '✍️'],
    7: ['A candle has asked to speak to the manager.', '🕯️'],
    8: ['The other 364 days are on their way.', '📅'],
    9: ['The cake has arrived. It looks nervous.', '🎂'],
    10: ['Someone turned the lights down and the music up.', '🪩'],
    11: ['Your birthday is trending in 14 languages.', '🌍'],
    12: ['A conga line has formed behind your cursor.', '💃'],
    13: ['Some of the words have started turning into “birthday”.', '📖'],
    14: ['Shh. Lights off. Everyone hide.', '🤫'],
  };
  function milestones() {
    let delay = 2500;
    for (let i = 2; i <= L; i++) {
      if (MILESTONES[i] && once(`r${S.rounds}:t${i}`)) {
        const [msg, ic] = MILESTONES[i];
        setTimeout(() => toast(msg, ic), delay);
        delay += 3500;
      }
    }
  }

  /* ---------- balloons ---------- */
  const balloons = [];
  let mouse = null, bRunning = false, lastT = 0;
  addEventListener('pointermove', (e) => { mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });
  const BCOL = ['#e85a76', '#ffcf4a', '#5bb3e0', '#7bc47f', '#b48cf2', '#ff8a3d'];
  function spawnBalloon() {
    if (finaleOn) return;
    const c = BCOL[(Math.random() * BCOL.length) | 0];
    const el = document.createElement('div');
    el.className = 'balloon';
    el.setAttribute('aria-hidden', 'true');
    const big = L >= 7 ? rnd(1, 1.5) : 1;
    el.style.width = 54 * big + 'px';
    el.innerHTML = `<svg viewBox="0 0 54 120"><ellipse cx="27" cy="30" rx="24" ry="29" fill="${c}"/><ellipse cx="18" cy="19" rx="5" ry="9" fill="#fff" opacity=".35"/><path d="M23 58 L31 58 L27 63z" fill="${c}"/><path d="M27 63 Q20 80 27 95 T25 120" stroke="#999" stroke-width="1.2" fill="none"/>${L >= 9 && Math.random() < 0.6 ? '<text x="27" y="38" text-anchor="middle" font-family="Georgia" font-weight="700" font-size="19" fill="#fff">28</text>' : ''}</svg>`;
    const b = { el, x: rnd(20, innerWidth - 80), y: innerHeight + 20, vx: 0, vy: -rnd(0.5, 0.95), ph: rnd(0, 6.28), w: 54 * big };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.width * 0.55;
      snd('pop');
      confetti.burst(x, y, 26);
      const lab = document.createElement('div');
      lab.className = 'pop-label'; lab.textContent = L >= 6 ? '28' : 'pop!';
      lab.style.left = x - 16 + 'px'; lab.style.top = y - 20 + 'px';
      document.body.append(lab); setTimeout(() => lab.remove(), 1300);
      el.remove(); b.dead = true;
      S.score += 0.2;
    });
    document.body.append(el);
    balloons.push(b);
    if (!bRunning) { bRunning = true; lastT = performance.now(); requestAnimationFrame(bLoop); }
  }
  function bLoop(t) {
    const dt = Math.min(50, t - lastT) / 16.7; lastT = t;
    for (const b of balloons) {
      if (b.dead) continue;
      b.ph += 0.02 * dt;
      if (L >= 8 && mouse) { b.vx += (mouse.x - b.x - b.w / 2) * 0.00006 * dt; b.vx *= 0.985; }
      b.x += (Math.sin(b.ph) * 0.35 + b.vx) * dt;
      b.y += b.vy * dt * 1.4;
      b.el.style.transform = `translate(${b.x}px, ${b.y}px) rotate(${Math.sin(b.ph) * 6}deg)`;
      if (b.y < -b.w * 2.4) { b.el.remove(); b.dead = true; }
    }
    for (let i = balloons.length - 1; i >= 0; i--) if (balloons[i].dead) balloons.splice(i, 1);
    if (balloons.length) requestAnimationFrame(bLoop); else bRunning = false;
  }
  const balloonGap = (lv) => (lv === 14 ? 0 : lv >= 10 ? 2600 : lv >= 8 ? 6000 : lv >= 6 ? 14000 : lv >= 4 ? 30000 : lv >= 3 ? 55000 : 0);
  (function balloonLoop() {
    const g = balloonGap(L);
    if (g && !document.hidden) spawnBalloon();
    else if (L === 2 && !document.hidden && once(`r${S.rounds}:b2`)) spawnBalloon();
    setTimeout(balloonLoop, g ? g * rnd(0.6, 1.3) : 8000);
  })();

  /* ---------- cookie banner(s) ---------- */
  function banner(text, a, b, done) {
    const el = document.createElement('div');
    el.className = 'cookie'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Cookies');
    el.innerHTML = '<p></p><div class="row"><button class="btn" type="button"></button><button class="btn btn-ghost" type="button"></button></div>';
    $('p', el).textContent = text;
    const [b1, b2] = $$('button', el);
    b1.textContent = a; b2.textContent = b;
    b1.onclick = () => { el.remove(); done(0); };
    b2.onclick = () => { el.remove(); done(1); };
    document.body.append(el);
  }
  setTimeout(() => {
    if (L < 7 && S.cookie === null && S.rounds === 0) {
      banner('Dayfile keeps a little data in your browser to remember your preferences. Nothing leaves your device.', 'Accept', 'Decline', (i) => { S.cookie = i ? 'declined' : 'accepted'; save(); });
    }
  }, 1400);
  function cakeCookie() {
    if (L >= 7 && L < 14 && once(`r${S.rounds}:cake-cookie`)) {
      setTimeout(() => banner('We use cake to remember birthdays. By continuing to scroll, you agree to the cake.', 'Accept cake', 'Also accept cake', (i) => toast(i ? 'Also a great choice.' : 'Great choice.', '🍰')), 4000);
    }
  }

  /* ---------- navigation that goes nowhere ---------- */
  const goTop = () => scrollTo({ top: 0, behavior: 'smooth' });
  const SOON = 'That page is being updated. Back soon!';
  const GO = {
    prev: () => (L >= 5 ? 'same' : L >= 3 ? '27 June isn’t taking visitors today.' : SOON),
    next: () => (L >= 5 ? 'same' : L >= 3 ? '29 June is too nervous to come out.' : SOON),
    calendar: () => 'calendar',
    random: () => (L >= 3 ? 'random' : 'Random day is having a little rest. Try again later.'),
    month: () => (L >= 10 ? 'There is only 28 June.' : L >= 5 ? 'Every month is June now. It’s simpler.' : 'Month pages are being updated. Back soon!'),
    about: () => 'about',
    home: () => 'top',
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-go]');
    if (!a) return;
    e.preventDefault();
    const r = (GO[a.dataset.go] || GO.home)();
    if (r === 'top') return goTop();
    if (r === 'same') { goTop(); toast(L >= 8 ? 'There’s nowhere else to go.' : 'You’re already on 28 June.', '📅'); return; }
    if (r === 'random') { goTop(); toast('🎲 Rolling… 28 June!', '🎲'); return; }
    if (r === 'calendar') { openCalendar(a); return; }
    if (r === 'about') { openAbout(a); return; }
    toast(r, '🛠️');
  });

  /* ---------- the full calendar: a whole year, and every day is 28 June ---------- */
  let calModal = null, calOpener = null;
  function calCaption() {
    if (L >= 15) return 'Every square is a birthday. All 365 of them are yours.';
    if (L === 14) return 'Shh. Everyone is hiding behind the 28s.';
    if (L >= 12) return 'The other 364 days have left the calendar. 28 June is covering their shifts.';
    if (L >= 10) return 'There is only 28 June. There was only ever 28 June.';
    if (L >= 8) return 'Every month is June. Every day is the 28th. It’s simpler that way.';
    if (L >= 5) return 'The other days were asked to appear. 28 June went instead, 364 times.';
    if (L >= 3) return 'We checked again. Still 28 June, all the way down.';
    return 'All 365 days, as requested. They all came out as 28 June. We’re looking into it.';
  }
  function closeCalendar() {
    if (!calModal) return;
    calModal.remove(); calModal = null;
    if (calOpener) calOpener.focus();
  }
  function openCalendar(opener) {
    if (calModal) return;
    calOpener = opener || null;
    const y = T28.getFullYear();
    const heads = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((h) => `<span class="h">${L >= 10 ? '28' : h}</span>`).join('');
    let months = '';
    for (let m = 0; m < 12; m++) {
      // a real year's layout (each month starts on the right weekday and has the right
      // number of days), but every single date in it is 28 June
      const lead = (new Date(y, m, 1).getDay() + 6) % 7;
      const days = new Date(y, m + 1, 0).getDate();
      let cells = '<span></span>'.repeat(lead);
      for (let d = 1; d <= days; d++) {
        if (m === BM && d === 28) cells += `<button class="the28" type="button" aria-label="28 June ${y}">28</button>`;
        else cells += '<span class="d28">28</span>';
      }
      months += `<div class="mon${m === BM ? ' is-bday' : ''}"><h4>June</h4><div class="mgrid">${heads}${cells}</div></div>`;
    }
    calModal = document.createElement('div');
    calModal.className = 'calmodal';
    calModal.setAttribute('role', 'dialog'); calModal.setAttribute('aria-modal', 'true'); calModal.setAttribute('aria-label', `Calendar ${y}`);
    calModal.innerHTML = `<div class="calmodal-card">
      <div class="calmodal-head"><div><p class="eyebrow">Calendar</p><h2>${y}</h2></div><button class="calmodal-x" type="button" aria-label="Close calendar">×</button></div>
      <div class="year-grid">${months}</div>
      <p class="small calmodal-cap"></p>
    </div>`;
    $('.calmodal-cap', calModal).textContent = calCaption();
    document.body.append(calModal);
    $('.calmodal-x', calModal).onclick = closeCalendar;
    calModal.addEventListener('click', (e) => { if (e.target === calModal) closeCalendar(); });
    // any 28 will do: they're all 28 June
    $('.year-grid', calModal).addEventListener('click', (e) => {
      if (!e.target.closest('.the28, .d28')) return;
      closeCalendar(); goTop();
      if (L >= 5) toast(L >= 8 ? 'Good choice. It was the only choice.' : 'Good choice.', '📅');
    });
    $('.calmodal-x', calModal).focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && calModal) closeCalendar(); });

  /* ---------- the About page: a perfectly normal company page, staffed by the other days ---------- */
  let aboutModal = null, aboutOpener = null;
  const WHO = () => esc(NAME || 'you');
  // [face, name, job, the normal blurb, what they say at the party]
  const TEAM = [
    ['🗓️', '1 January', 'Founder', 'Started Dayfile to cover all 366 days. Has not been seen since we narrowed it down.', 'Came back for this. Says it was always the plan.'],
    ['😤', '27 June', 'Head of Jealousy', 'Lives next door to 28 June. Has filed 14 complaints this year.', 'Got over it. Brought a card. Signed it “from 27 June (the day before)”.'],
    ['😰', '29 June', 'Intern', 'Very nervous. Turns up the day after everything important.', 'Turned up a day early for once. Very proud of this.'],
    ['🌙', '31 December', 'Night shift', 'Stays up late. Insists every year ends with them.', 'Brought the fireworks. Was told to wait.'],
    ['🐸', '29 February', 'Part-time', 'Comes in once every four years. Still on probation.', 'Made it. Took four years to get here.'],
    ['🥧', '14 March', 'Legal', 'Pi Day. Currently suing Tau Day (also 28 June) over a circle.', 'Dropped the lawsuit. Brought pie. A circle, obviously.'],
    ['☕', WEEKDAY, 'Relationship manager', `28 June is a ${WEEKDAY} this year and ${WEEKDAY} won’t stop bringing it up.`, `Still bringing it up. It’s fine. It’s their year.`],
    ['🎂', 'The cake', 'Chief Morale Officer', 'Has not been eaten yet. Is aware of this.', 'Ready. Candles in. Please blow.'],
  ];
  function aboutHTML() {
    const y = T28.getFullYear(), who = WHO();
    const party = L >= 15, shh = L === 14, away = L >= 12 && L < 14, insider = L >= 9;

    const eyebrow = party ? 'About you' : shh ? 'About' : insider ? 'About us (the other 364 days)' : 'About';
    const title = party ? 'Surprise. It was us.' : shh ? 'There’s nobody here' : insider ? 'About us' : 'About Dayfile';
    const intro =
      party ? `Fine, it was us. All 364 of us, plus the cake. We built an entire almanac, with facts and footnotes and a calendar, just so we could say it properly: happy birthday, ${who}.` :
      shh ? 'Shh. Close this and go back to the top. Don’t look behind the sofa. Or the curtains. Or the other sofa.' :
      away ? 'Most of the staff are out of the office at the moment, in a conga line, directly behind your cursor. 28 June is minding the website. Please don’t make any sudden movements.' :
      insider ? `Here’s the truth: Dayfile is run by the other 364 days of the year. This year we all agreed to give our pages to 28 June, because someone born on it deserved a whole website. (Hi, ${who}.)` :
      L >= 5 ? 'Dayfile is an almanac about one day. We used to cover others. We don’t talk about it.' :
      'Dayfile is a small independent almanac. We started in 2009 with a simple goal: one carefully researched page for every day of the year. We are proud to say we have finished one of them.';

    const bars = party
      ? [['28 June', 100, 'all of it'], ['Party', 100, 'in progress'], ['Cake', 100, 'uneaten'], ['Everyone else', 100, 'here']]
      : [['28 June', L >= 8 ? 128 : 100, L >= 8 ? 'we went over' : 'complete'],
         ['27 June', L >= 5 ? 0 : 0.3, L >= 5 ? 'removed after complaints' : 'mentioned once, by accident'],
         ['29 June', 0, L >= 6 ? 'hiding' : 'next year, maybe'],
         ['The other 362', 0, insider ? 'busy with something' : 'coming soon']];
    const cover = bars.map(([n, v, note]) => `<div class="ab-bar"><span class="ab-bn">${esc(n)}</span>` +
      `<span class="ab-track"><i style="width:${Math.min(100, Math.max(v, v ? 2 : 0))}%"${v > 100 ? ' class="over"' : ''}></i></span>` +
      `<span class="ab-bv">${v}%</span><span class="ab-note">${note}</span></div>`).join('');

    const history = [
      ['2009', 'Founded to cover all 366 days.'],
      ['2012', 'Narrowed down to “the good ones”.'],
      ['2016', 'Narrowed down to “the really good ones”.'],
      ['2019', 'Narrowed down to one. Nobody complained except 27 June.'],
      [String(y - 1), L >= 6 ? 'Somebody suggested a website for one person. Everybody said yes at once.' : 'Redesigned the website. Kept the one day.'],
      ['Now', party ? 'Surprise!' : insider ? `You’re here, ${who}. Act natural.` : 'You’re reading it. Thank you.'],
    ].map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join('');

    const values = ['Accuracy.', 'Accuracy about 28 June.', 'Cake.'];
    if (L >= 7) values.push(party ? 'Okay, you can mention the surprise now.' : 'Never mention the surprise.');
    if (L >= 10 && !party) values.push('Seriously. Don’t mention it.');

    const status = party ? '' : shh ? '' : away ? 'Out of office (conga line)' : insider ? 'Planning something 🤫' : L >= 6 ? 'Currently: 28 June' : '';
    const team = TEAM.map(([face, name, job, blurb, party28], i) => {
      const cake = i === TEAM.length - 1;
      if (shh) return `<div class="ab-person hidden"><span class="ab-face">🫣</span><b>—</b><small>Not here</small><p>Definitely not behind the sofa.</p></div>`;
      const gone = away && !cake;
      return `<div class="ab-person${gone ? ' gone' : ''}${!party && !gone && name === '29 June' && L >= 5 ? ' shy' : ''}">` +
        `<span class="ab-face">${party ? (cake ? '🎂' : '🥳') : gone ? '💃' : face}</span><b>${esc(name)}</b><small>${esc(job)}</small>` +
        `<p>${party ? party28 : gone ? 'Back after the party.' : blurb}</p>${status && !cake ? `<em>${status}</em>` : ''}</div>`;
    }).join('');

    const faq = [
      ['Why only 28 June?', party ? `Because it’s ${who}’s birthday. That was always the answer.` : L >= 8 ? 'You know why.' : 'We get this a lot. Next question.'],
      ['Can you add my birthday?', party ? 'Next year. Probably. Ask 27 June, they’ve been waiting.' : 'Is it 28 June? Then it’s already here.'],
      ['Is this site haunted?', party ? 'No, it’s a surprise party. Very different.' : L >= 12 ? 'Define “haunted”.' : L >= 6 ? 'No. (Please stop scrolling so fast. It frightens the days.)' : 'No.'],
      ['Who is this website for?', insider ? `${esc(NAME || 'You')}. It was always for ${who}.` : 'Everyone who loves dates!'],
      ['Why does the calendar only have one day in it?', L >= 10 ? 'There is only 28 June.' : 'We’re looking into it.'],
    ].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('');

    const join = party ? 'Join the party' : insider ? 'Join the team' : 'Careers';
    return `<div class="calmodal-card about-card">
      <div class="calmodal-head"><div><p class="eyebrow">${eyebrow}</p><h2>${title}</h2></div><button class="calmodal-x" type="button" aria-label="Close">×</button></div>
      <p class="ab-intro">${intro}</p>
      <div class="ab-cols">
        <section><h3>What we cover</h3><div class="ab-bars">${cover}</div></section>
        <section><h3>Our history</h3><ol class="ab-hist">${history}</ol></section>
      </div>
      <section><h3>Our values</h3><ol class="ab-values">${values.map((v) => `<li>${v}</li>`).join('')}</ol></section>
      <section><h3>${shh ? 'The team (nobody)' : party ? 'Everyone' : 'Meet the team'}</h3><div class="ab-team">${team}</div></section>
      <section><h3>Questions</h3><div class="ab-faq">${faq}</div></section>
      <section class="ab-press">
        <blockquote>“Remarkably focused.”<cite>The 29 June Gazette, reluctantly</cite></blockquote>
        <blockquote>“★★★★★”<cite>28 June</cite></blockquote>
        <blockquote>${L >= 9 ? '“We all helped.”' : '“Fine, I suppose.”'}<cite>${L >= 9 ? 'The other 364 days' : '27 June'}</cite></blockquote>
      </section>
      <div class="ab-foot"><button class="btn ab-join" type="button">${join}</button><span class="small ab-reply" aria-live="polite"></span></div>
      <p class="small ab-fine">Write to us on the 28th of any June. We reply within a year. This page was last updated on 28 June, every day.</p>
    </div>`;
  }
  function closeAbout() {
    if (!aboutModal) return;
    aboutModal.remove(); aboutModal = null;
    if (aboutOpener) aboutOpener.focus();
  }
  function openAbout(opener) {
    if (aboutModal) return;
    aboutOpener = opener || null;
    aboutModal = document.createElement('div');
    aboutModal.className = 'calmodal about';
    aboutModal.setAttribute('role', 'dialog'); aboutModal.setAttribute('aria-modal', 'true'); aboutModal.setAttribute('aria-label', 'About Dayfile');
    aboutModal.innerHTML = aboutHTML();
    document.body.append(aboutModal);
    $('.calmodal-x', aboutModal).onclick = closeAbout;
    aboutModal.addEventListener('click', (e) => { if (e.target === aboutModal) closeAbout(); });
    if (L === 14) snd('shh');
    // the intern can't be looked at directly
    $$('.ab-person.shy', aboutModal).forEach((p) => {
      const f = $('.ab-face', p);
      p.addEventListener('mouseenter', () => { f.textContent = '🙈'; });
      p.addEventListener('mouseleave', () => { f.textContent = '😰'; });
    });
    const replies = L >= 15 ? ['You’re already the guest of honour.', 'There’s cake at the top of the page.', 'Go on, blow the candles out.']
      : L === 14 ? ['Shh!', 'SHH.', 'Go back to the top. Please.']
      : L >= 9 ? ['Applications are closed. We’re busy. With a thing.', 'Don’t ask what the thing is.', 'It’s not a party. Who said party?']
      : ['We’re only hiring people born on 28 June.', 'Were you born on 28 June? Then you’re overqualified.', 'Thanks! We’ll get back to you on 28 June.'];
    let n = 0;
    $('.ab-join', aboutModal).onclick = () => { $('.ab-reply', aboutModal).textContent = replies[n++ % replies.length]; snd('tick'); };
    $('.calmodal-x', aboutModal).focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aboutModal) closeAbout(); });

  /* ---------- search ---------- */
  const search = $('.search');
  const sInput = $('input', search);
  const WANT = '28 June';
  sInput.addEventListener('input', (e) => {
    if (L < 6 || e.inputType === undefined) return;
    if (e.inputType.startsWith('delete')) return;
    sInput.value = WANT.slice(0, Math.min(WANT.length, sInput.value.length));
  });
  search.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = sInput.value.trim();
    if (!q) return;
    if (L >= 9) { goTop(); toast('Found it. It was 28 June.', '🔍'); }
    else if (L >= 3) toast(`No results for “${q.slice(0, 30)}”. Did you mean 28 June?`, '🔍');
    else toast('Date search is being rebuilt. Back soon!', '🛠️');
    sInput.value = '';
  });

  /* ---------- wishes ---------- */
  const mine = $('.mine-wishes');
  function renderWishes() {
    mine.innerHTML = '';
    S.wishes.slice(-12).reverse().forEach((w) => {
      const f = document.createElement('figure');
      f.className = 'wish mine';
      f.innerHTML = '<blockquote></blockquote><figcaption></figcaption>';
      $('blockquote', f).textContent = w.t;
      $('figcaption', f).textContent = w.n || 'you';
      mine.append(f);
    });
  }
  renderWishes();
  const wishForm = $('.wish-form');
  wishForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = $('#wish-text').value.trim().slice(0, 280);
    const n = $('#wish-name').value.trim().slice(0, 40);
    const out = $('.form-result', wishForm);
    out.hidden = false;
    if (!t) { out.textContent = 'Write something first!'; return; }
    S.wishes.push({ t, n }); save(); renderWishes();
    $('#wish-text').value = '';
    out.textContent = L >= 8 ? 'Lovely. Everyone read it out loud, together, slightly out of time.' : L >= 5 ? 'Lovely. We’ve read it out loud.' : 'Thanks! Your wish is saved in this browser only.';
    snd('chime');
  });
  const remind = $('.remind-form');
  remind.addEventListener('submit', (e) => {
    e.preventDefault();
    const out = $('.form-result', remind);
    out.hidden = false;
    out.textContent = L >= 8 ? 'No need. It’s already 28 June. (Demo: nothing was sent or stored.)' :
      L >= 5 ? 'Done. We’ll remind you. Then remind you again. (Demo: nothing was sent or stored.)' :
      'Done! (This is a demo: nothing was sent or stored.)';
    $('input', remind).value = '';
  });

  /* ---------- the song button ---------- */
  $('.play-song').addEventListener('click', () => snd('playSong'));
  let autoPlayed = false;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => {
      if (es[0].isIntersecting && L >= 9 && L < 14 && !autoPlayed && snd('ready')) { autoPlayed = true; snd('playSong'); }
    }, { threshold: 0.6 }).observe($('.tune-card'));
  }

  /* ---------- title, tabs, copying ---------- */
  const baseTitle = () => (L >= CAKE ? '🎂 Make a wish' : L === 14 ? 'shh' : L >= 9 ? '28 June 28 June 28 June' : L >= 6 ? '28 June — On Every Day | Dayfile' : '28 June — On This Day | Dayfile');
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && L >= 5) document.title = L >= 8 ? 'we can see you’re on another tab' : 'come back, the candles are lit';
    else document.title = baseTitle();
    if (document.hidden) { applyClasses(); pump(true); }
  });
  document.addEventListener('copy', (e) => {
    if (L < 7 || !e.clipboardData) return;
    const sel = String(getSelection());
    if (!sel) return;
    e.clipboardData.setData('text/plain', sel + ' (happy birthday)');
    e.preventDefault();
  });

  /* ---------- the finale ---------- */
  function esc(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function celebrate() {
    if (finaleOn) return;
    finaleOn = true;
    snd('stopAmbient');
    balloons.forEach((b) => { b.el.remove(); b.dead = true; });
    const ov = document.createElement('div');
    ov.className = 'finale';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Happy birthday');
    const paras = (Array.isArray(C.message) ? C.message : [C.message]).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('');
    ov.innerHTML = `<div class="finale-card">
      <p class="eyebrow">28 June</p>
      <h2>${NAME ? `Happy birthday, ${esc(NAME)}.` : 'Happy birthday.'}</h2>
      <div class="msg">${paras}</div>
      ${FROM ? `<p class="sig">— ${esc(FROM)}</p>` : '<div style="height:12px"></div>'}
      <div class="row"><button class="btn btn-ghost again" type="button">♪ Play the song again</button><button class="btn close" type="button">Back to the almanac</button></div>
    </div>`;
    document.body.append(ov);
    requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add('show')));
    confetti.rain(9000);
    setTimeout(() => confetti.burst(innerWidth / 2, innerHeight / 2, 120), 300);
    setTimeout(() => snd('playSong', 'finale'), 700);
    $('.again', ov).onclick = () => { snd('playSong', 'finale'); confetti.rain(5000); };
    $('.close', ov).onclick = endRound;
    setTimeout(() => $('.close', ov).focus(), 1600);
  }
  function endRound() {
    S.rounds += 1; S.score = 0; S.seen = {};
    save();
    ss.del(FK);
    const keep = qs.get('for');
    location.replace(location.pathname + (keep ? '?for=' + encodeURIComponent(keep) : ''));
  }
  // Escape closes the finale.
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && finaleOn) endRound(); });

  /* ==========================================================
     LAYERS 11–15
     ========================================================== */

  /* ---------- 11: every language, a scrolling title, a cake favicon ---------- */
  const HB = ['İyi ki doğdun', 'Feliz cumpleaños', 'Joyeux anniversaire', 'Alles Gute zum Geburtstag', 'Buon compleanno', 'お誕生日おめでとう',
    'С днём рождения', 'Grattis på födelsedagen', '생일 축하해', 'Gelukkige verjaardag', 'Wszystkiego najlepszego', 'Χρόνια πολλά', 'Parabéns', '生日快乐'];
  const tickerLine = [...HB, NAME ? `Happy birthday, ${NAME}` : 'Happy birthday'].join('  ✦  ') + '  ✦  ';
  $('.ticker-run').textContent = tickerLine + tickerLine;

  const marquee = NAME ? `happy birthday ${NAME} · ` : 'happy birthday · ';
  let mq = 0;
  setInterval(() => {
    if (document.hidden || classesAt < 11 || classesAt > 13 || finaleOn) return;
    mq = (mq + 1) % marquee.length;
    document.title = marquee.slice(mq) + marquee.slice(0, mq);
  }, 320);

  const iconLink = $('link[rel="icon"]');
  const icon0 = iconLink.href;
  const cakeIcon = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect x='4' y='15' width='24' height='14' rx='3' fill='#ffd9e3'/><path d='M4 18h24v-1a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3z' fill='#fff'/><rect x='4' y='23' width='24' height='2' fill='#e85a76'/><rect x='14.8' y='6' width='2.4' height='9' fill='#e85a76'/><ellipse cx='16' cy='4' rx='2.2' ry='3.2' fill='#ffb627'/></svg>");
  classHooks.push((lv) => { iconLink.href = lv >= 11 ? cakeIcon : icon0; });

  /* ---------- 11–13: letters fall off the page ---------- */
  const fallen = [];
  function dropLetter() {
    const pool = $$('main h2, main p, .wish blockquote, .people strong, .chips b').filter((el) => {
      if (el.closest('[hidden]') || el.closest('.countdown')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.top > 40 && r.bottom < innerHeight - 30;
    });
    if (!pool.length) return;
    const el = pool[(Math.random() * pool.length) | 0];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/\S/.test(n.nodeValue) && !n.parentElement.classList.contains('gone-letter')) nodes.push(n);
    if (!nodes.length) return;
    const node = nodes[(Math.random() * nodes.length) | 0];
    const idx = [];
    for (let i = 0; i < node.nodeValue.length; i++) if (/[A-Za-z0-9À-ž]/.test(node.nodeValue[i])) idx.push(i);
    if (!idx.length) return;
    const mid = node.splitText(idx[(Math.random() * idx.length) | 0]);
    mid.splitText(1);
    const hole = document.createElement('span');
    hole.className = 'gone-letter';
    mid.replaceWith(hole); hole.append(mid);
    const r = hole.getBoundingClientRect();
    const cs = getComputedStyle(hole);
    const f = document.createElement('span');
    f.className = 'fall-letter';
    f.setAttribute('aria-hidden', 'true');
    f.textContent = mid.nodeValue;
    Object.assign(f.style, { left: r.left + 'px', top: r.top + 'px', fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, color: cs.color });
    document.body.append(f);
    const dy = innerHeight - r.bottom - rnd(2, 24), dx = rnd(-50, 50), rot = rnd(-220, 220);
    requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg)`; }));
    setTimeout(() => snd('tick'), 1300);
    fallen.push(f);
    while (fallen.length > 50) fallen.shift().remove();
  }
  (function letterLoop() {
    const on = classesAt >= 11 && classesAt <= 13 && !document.hidden && !finaleOn;
    if (on) dropLetter();
    setTimeout(letterLoop, classesAt >= 13 ? rnd(1500, 2800) : classesAt >= 12 ? rnd(3500, 5500) : rnd(6000, 9000));
  })();
  classHooks.push((lv) => {
    if (lv >= 14) { fallen.forEach((f) => f.remove()); fallen.length = 0; }
  });

  /* ---------- 12–13: the conga line ---------- */
  const CONGA_DAYS = ['27', '29', '1', '14', '31', '3', '9', '19', '25', '12', '5', '30', '2', '8', '21', '17'];
  let conga = [], trail = [], congaRaf = 0, congaT = 0;
  function startConga() {
    if (conga.length) return;
    conga = CONGA_DAYS.map((d) => {
      const e = document.createElement('div');
      e.className = 'conga'; e.setAttribute('aria-hidden', 'true');
      e.innerHTML = `<b></b>${d}`;
      document.body.append(e);
      return e;
    });
    trail = [];
    const step = () => {
      congaT += 1;
      let x, y;
      if (mouse) { x = mouse.x; y = mouse.y; }
      else { x = innerWidth / 2 + Math.cos(congaT / 90) * innerWidth * 0.35; y = innerHeight / 2 + Math.sin(congaT / 60) * innerHeight * 0.3; }
      // only record real movement, so the line stays stretched out when the mouse rests
      const last = trail[trail.length - 1];
      if (!last) for (let i = 0; i < 200; i++) trail.push([x - 200 + i, y]);
      else if (Math.hypot(x - last[0], y - last[1]) > 3) {
        const steps = Math.min(40, Math.ceil(Math.hypot(x - last[0], y - last[1]) / 3));
        for (let i = 1; i <= steps; i++) trail.push([last[0] + (x - last[0]) * i / steps, last[1] + (y - last[1]) * i / steps]);
      }
      while (trail.length > 400) trail.shift();
      conga.forEach((e, i) => {
        const p = trail[Math.max(0, trail.length - 1 - (i + 1) * 9)];
        const hop = Math.abs(Math.sin(congaT / 7 + i * 0.6)) * -7;
        e.style.transform = `translate(${p[0] + 8}px, ${p[1] + 14 + hop}px) rotate(${Math.sin(congaT / 7 + i * 0.6) * 9}deg)`;
      });
      congaRaf = requestAnimationFrame(step);
    };
    congaRaf = requestAnimationFrame(step);
  }
  function stopConga() { cancelAnimationFrame(congaRaf); conga.forEach((e) => e.remove()); conga = []; }
  classHooks.push((lv) => { if (lv === 12 || lv === 13) startConga(); else stopConga(); });

  /* ---------- 13: words turn into "birthday" ---------- */
  const BWORDS = ['birthday', 'birthday', 'birthday', 'birthday', 'cake', 'candles', 'balloons', NAME || 'you'];
  const doneText = new WeakSet();
  function birthdayify(el, frac) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const list = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) if (!doneText.has(n)) list.push(n);
    list.forEach((t) => {
      doneText.add(t);
      t.nodeValue = t.nodeValue.replace(/[A-Za-zÀ-ž’']{4,}/g, (m) => {
        if (Math.random() > frac) return m;
        const r = BWORDS[(Math.random() * BWORDS.length) | 0];
        return m[0] !== m[0].toLowerCase() ? r[0].toUpperCase() + r.slice(1) : r;
      });
    });
  }
  $$('main p:not(.keep):not(.lead):not(.whisper):not(.viewers):not(.cd-label):not(.cd-num):not(.cd-sub):not(.form-result):not(.pad-hint):not(.cal-cap), main blockquote, .people li div > span, .obs span')
    .forEach((el) => reg(el, (lv) => { if (lv >= 13 && lv < CAKE) birthdayify(el, lv >= 14 ? 0.3 : 0.2); }));

  /* ---------- 14: lights off, hide and seek ---------- */
  const torch = document.createElement('div');
  torch.className = 'torch'; torch.hidden = true; torch.setAttribute('aria-hidden', 'true');
  document.body.append(torch);
  const moveTorch = (x, y) => { torch.style.setProperty('--tx', x + 'px'); torch.style.setProperty('--ty', y + 'px'); };
  moveTorch(innerWidth / 2, innerHeight * 0.45);
  let peeks = [];
  const EYES = '<svg viewBox="0 0 40 30"><path d="M20 0 L26 11 H14z" fill="#e85a76"/><circle cx="20" cy="1" r="2" fill="#ffcf4a"/><g class="lids"><ellipse cx="13" cy="20" rx="6" ry="7" fill="#fffdf2"/><ellipse cx="27" cy="20" rx="6" ry="7" fill="#fffdf2"/><circle class="pupil" cx="13" cy="21" r="3" fill="#160f2b"/><circle class="pupil" cx="27" cy="21" r="3" fill="#160f2b"/></g></svg>';
  function lookAt(x, y) {
    peeks.forEach((p) => {
      const r = p.getBoundingClientRect();
      const ang = Math.atan2(y - (r.top + 14), x - (r.left + 20));
      const dx = Math.cos(ang) * 2.2, dy = Math.sin(ang) * 2.2;
      $$('.pupil', p).forEach((c, i) => { c.setAttribute('cx', (i ? 27 : 13) + dx); c.setAttribute('cy', 21 + dy); });
    });
  }
  function onTorch(e) { if (!torch.hidden) { moveTorch(e.clientX, e.clientY); lookAt(e.clientX, e.clientY); } }
  addEventListener('pointermove', onTorch, { passive: true });
  addEventListener('pointerdown', onTorch, { passive: true });
  function addPeeks() {
    if (peeks.length) return;
    const hosts = $$('.card, .wish, .chips li, .countdown, .people li, .timeline li, .remind').filter((e) => !e.closest('[hidden]'));
    for (let i = hosts.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [hosts[i], hosts[j]] = [hosts[j], hosts[i]]; }
    hosts.slice(0, 16).forEach((h) => {
      if (getComputedStyle(h).position === 'static') h.style.position = 'relative';
      const p = document.createElement('span');
      p.className = 'peek'; p.setAttribute('aria-hidden', 'true');
      p.style.left = rnd(8, 72) + '%';
      p.innerHTML = EYES;
      p.firstChild.style.animationDelay = rnd(0.2, 3) + 's';
      $('.lids', p).style.animationDelay = rnd(0, 4) + 's';
      h.append(p);
      peeks.push(p);
    });
  }
  function removePeeks() { peeks.forEach((p) => p.remove()); peeks = []; }
  classHooks.push((lv) => {
    torch.hidden = lv !== 14;
    if (lv === 14) addPeeks(); else removePeeks();
  });
  const GIGGLES = ['hehe', 'shh!', '*giggle*', 'shhh', 'ow, my foot', 'is that them?', 'hehehe'];
  setInterval(() => {
    if (torch.hidden || document.hidden || Math.random() < 0.35) return;
    const vis = peeks.filter((p) => { const r = p.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
    if (!vis.length) return;
    const r = vis[(Math.random() * vis.length) | 0].getBoundingClientRect();
    const g = document.createElement('div');
    g.className = 'giggle';
    g.textContent = GIGGLES[(Math.random() * GIGGLES.length) | 0];
    g.style.left = r.left + 'px'; g.style.top = r.top - 18 + 'px';
    document.body.append(g);
    setTimeout(() => g.remove(), 1700);
    snd(g.textContent.startsWith('sh') ? 'shh' : 'giggle');
  }, 3500);

  /* ---------- 15: SURPRISE! ---------- */
  let surprised = false;
  setInterval(() => {
    if (surprised || L < CAKE || cakeWrap.hidden || finaleOn || document.hidden) return;
    const r = cakeWrap.getBoundingClientRect();
    if (r.top < innerHeight * 0.85 && r.bottom > 0) {
      surprised = true;
      const s = document.createElement('div');
      s.className = 'surprise'; s.textContent = 'SURPRISE!';
      document.body.append(s);
      setTimeout(() => s.remove(), 2700);
      snd('horn');
      confetti.burst(innerWidth * 0.2, innerHeight * 0.45, 90);
      confetti.burst(innerWidth * 0.8, innerHeight * 0.45, 90);
      for (let i = 0; i < 10; i++) setTimeout(spawnBalloon, i * 160);
    }
  }, 400);

  /* ---------- scoring ---------- */
  let lastY = scrollY;
  let ticking = false;
  addEventListener('scroll', () => {
    const dy = scrollY - lastY; lastY = scrollY;
    S.score += (dy > 0 ? dy * 0.5 : -dy * 0.25) / innerHeight;
    if (classesAt !== L && Date.now() > classesDue) applyClasses();
    if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; pump(false); }); }
  }, { passive: true });
  document.addEventListener('click', () => { S.score += 0.25; }, true);

  function onLevel(prev) {
    root.dataset.level = L;
    classesDue = Date.now() + 1500;
    document.title = baseTitle();
    milestones();
    cakeCookie();
    if (L >= CAKE && prev < CAKE) {
      // Once the cake has quietly replaced the calendar, tell them where to look.
      const wait = setInterval(() => {
        if (finaleOn) return clearInterval(wait);
        if (!cakeWrap.hidden) {
          clearInterval(wait);
          if (offscreen($('h1'))) toast('Psst. Go back to the top. We’re ready.', '🎂', 9000);
        }
      }, 1000);
    }
  }

  let lastSave = 0;
  setInterval(() => {
    if (!document.hidden && !finaleOn) S.score += 0.06;
    if (forced === null) {
      const nl = computeLevel();
      if (nl !== L) { const prev = L; L = nl; onLevel(prev); }
    }
    if (classesAt !== L && Date.now() > classesDue + 20000) applyClasses();
    pump(false);
    if (Date.now() - lastSave > 3000) { save(); lastSave = Date.now(); }
  }, 1000);
  setInterval(cdTick, 500);
  addEventListener('pagehide', save);

  /* ---------- start ---------- */
  applyClasses();
  pump(true);
  document.title = baseTitle();
  milestones();
  cakeCookie();
  save();
  if (L >= 4) console.log('%cpsst. it’s someone’s birthday. don’t tell them.', 'font: 600 14px Georgia; color: #b3261e');

  // Console helpers: Dayfile.skip() moves one level on, the normal way.
  window.Dayfile = { level: () => L, toast, confetti, skip(n) { S.score = (Math.floor(S.score / STEP) + (n || 1)) * STEP + 0.01; } };
})();
