/* Dayfile — sound.
 *
 * All synthesised with the Web Audio API; there are no audio files.
 * Browsers only allow sound after a click, tap or key press, so nothing
 * plays until then. A mute button appears bottom-left once sound is on.
 *
 * The music box plays "Happy Birthday" (public domain). How well it plays
 * depends on <html data-level>:
 *   0–3   in tune
 *   4–6   slightly out of tune
 *   7–8   slower, a few notes gone flat, echoing
 *   9–13  a second, lower music box joins in late, everything sinks
 *   14    whispered, so nobody hears
 *   finale: in tune, brighter, with a bass line
 * From level 8 the music box also plays fragments by itself (not at 14:
 * everyone is hiding). 11–13: letters land with a click. 14: shushing and
 * giggles. 15: a party horn.
 */
(function () {
  'use strict';
  const AC = window.AudioContext || window.webkitAudioContext;
  const root = document.documentElement;
  const level = () => +root.dataset.level || 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const KEY = 'dayfile.sound';

  let muted = false;
  try { muted = localStorage.getItem(KEY) === 'off'; } catch (e) { /* ignore */ }

  let ctx = null, master = null, echo = null, noiseBuf = null, ambientOn = true, songUntil = 0;

  function build() {
    if (ctx || !AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(comp); comp.connect(ctx.destination);

    // a simple feedback echo, used from level 7
    echo = ctx.createGain(); echo.gain.value = 0;
    const dl = ctx.createDelay(1.5); dl.delayTime.value = 0.38;
    const fb = ctx.createGain(); fb.gain.value = 0.42;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    echo.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    root.classList.add('sound-on');
    addToggle();
  }
  function unlock() {
    build();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('keydown', unlock, { capture: true });

  /* ---------- mute button ---------- */
  function addToggle() {
    const b = document.createElement('button');
    b.className = 'sound-toggle'; b.type = 'button';
    const draw = () => {
      b.setAttribute('aria-pressed', String(!muted));
      b.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
      b.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/>${muted ? '<path d="M17 9l5 6M22 9l-5 6"/>' : '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'}</svg>`;
    };
    b.onclick = () => {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? 'off' : 'on'); } catch (e) { /* ignore */ }
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.05);
      draw();
    };
    draw();
    document.body.append(b);
  }

  /* ---------- instruments ---------- */
  const hz = (midi, cents) => 440 * Math.pow(2, (midi - 69) / 12 + (cents || 0) / 1200);

  // a music-box tine: a few decaying partials
  function tine(t, midi, cents, vol, dur, out) {
    const f = hz(midi, cents);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out || master);
    if (echo && out !== echo && level() >= 7) g.connect(echo);
    [[1, 1], [2.0, 0.28], [3.01, 0.12], [5.4, 0.05]].forEach(([m, a]) => {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f * m;
      og.gain.value = a;
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }
  function bass(t, midi, vol, dur) {
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = hz(midi);
    lp.type = 'lowpass'; lp.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(t, dur, vol, type, freq, q, sweepTo) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q || 1;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.05);
  }

  /* ---------- Happy Birthday (public domain) ---------- */
  // [midi note, beats]
  const SONG = [
    [67, .75], [67, .25], [69, 1], [67, 1], [72, 1], [71, 2],
    [67, .75], [67, .25], [69, 1], [67, 1], [74, 1], [72, 2],
    [67, .75], [67, .25], [79, 1], [76, 1], [72, 1], [71, 1], [69, 2],
    [77, .75], [77, .25], [76, 1], [72, 1], [74, 1], [72, 3],
  ];
  // bass notes for the finale: [beat, midi]
  const BASS = [[1, 48], [4, 43], [7, 43], [10, 48], [13, 48], [16, 53], [19, 53], [21, 48], [23, 43], [24, 48]];

  function playSong(mode) {
    unlock();
    if (!ctx) return;
    const L = level();
    const finale = mode === 'finale';
    const clean = finale || L < 4;
    const beat = finale ? 0.42 : L >= 7 ? 0.64 : L >= 4 ? 0.52 : 0.48;
    const t0 = ctx.currentTime + 0.08;
    let b = 0;
    const total = SONG.reduce((s, n) => s + n[1], 0);
    const voice = (offsetBeats, transpose, vol, sink) => {
      let bb = 0;
      SONG.forEach(([m, len], i) => {
        let midi = m + transpose, cents = 0;
        if (!clean) {
          cents = rnd(-1, 1) * (L >= 7 ? 45 : 8 + L * 5);
          if (L >= 7 && (m === 76 || m === 71) && i % 2) midi -= 1; // a few notes go flat
          if (sink) cents -= (bb / total) * (L >= 10 ? 350 : 180);
        }
        const t = t0 + (bb + offsetBeats) * beat + (clean ? 0 : rnd(0, L * 0.006));
        tine(t, midi, cents, vol, Math.max(1.2, len * beat * 2.2));
        if (finale) tine(t, midi + 12, 0, vol * 0.25, 0.8);
        bb += len;
      });
    };
    const hush = !finale && L === 14 ? 0.3 : 1;
    voice(0, 0, (finale ? 0.32 : 0.28) * hush, L >= 9 && !finale);
    if (!finale && L >= 9) voice(1.5, -12, 0.18 * hush, true);
    if (finale) BASS.forEach(([at, m]) => bass(t0 + at * beat, m, 0.22, beat * 2.6));
    b = total;
    songUntil = Date.now() + (b + 3) * beat * 1000;
  }

  /* ---------- small effects ---------- */
  const at = () => ctx.currentTime + 0.01;
  const api = {
    ready: () => !!(ctx && ctx.state === 'running'),
    playSong,
    pop() { if (!ctx) return; const t = at(); noise(t, 0.12, 0.6, 'bandpass', 1800, 0.8, 300); tine(t + 0.01, 84 + ((Math.random() * 5) | 0), 0, 0.05, 0.3); },
    puff() { if (!ctx) return; const t = at(); noise(t, 0.35, 0.18, 'lowpass', 1200, 0.7, 200); },
    whoosh() { if (!ctx) return; const t = at(); noise(t, 1.4, 0.35, 'bandpass', 400, 0.6, 2400); },
    rip() { if (!ctx) return; const t = at(); for (let i = 0; i < 7; i++) noise(t + i * 0.045 + rnd(0, 0.02), 0.06, 0.16, 'highpass', 2500 + rnd(0, 2500), 0.8); },
    chime() { if (!ctx) return; const t = at(); [79, 84, 88].forEach((m, i) => tine(t + i * 0.09, m, 0, 0.12, 1.4)); },
    stopAmbient() { ambientOn = false; },
    tick() { if (!ctx) return; const t = at(); noise(t, 0.03, 0.12, 'bandpass', 3200 + rnd(0, 1500), 3); },
    shh() { if (!ctx) return; const t = at(); noise(t, 0.9, 0.07, 'highpass', 3600, 0.7); },
    giggle() {
      if (!ctx) return;
      const t = at(), base = rnd(520, 700);
      for (let i = 0; i < 5; i++) {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        const s0 = t + i * 0.085;
        o.type = 'sawtooth'; o.frequency.setValueAtTime(base - i * 25, s0); o.frequency.exponentialRampToValueAtTime(base - i * 25 - 90, s0 + 0.07);
        f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 2.5;
        g.gain.setValueAtTime(0.0001, s0); g.gain.exponentialRampToValueAtTime(0.05, s0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.07);
        o.connect(f); f.connect(g); g.connect(master); o.start(s0); o.stop(s0 + 0.1);
      }
    },
    horn() {
      if (!ctx) return;
      const t = at();
      [0, 7, -5].forEach((d) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = 'sawtooth'; o.detune.value = d;
        o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.25);
        o.frequency.setValueAtTime(520, t + 0.9); o.frequency.exponentialRampToValueAtTime(470, t + 1.2);
        f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 1.2;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.05); g.gain.setValueAtTime(0.16, t + 1.0); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
        o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + 1.35);
      });
      noise(t, 0.5, 0.25, 'bandpass', 2000, 0.8, 600);
    },
  };
  window.DaySound = api;

  /* ---------- the music box plays by itself (level 8+) ---------- */
  (function ambient() {
    setTimeout(ambient, rnd(24000, 42000));
    const L = level();
    if (!ambientOn || !ctx || ctx.state !== 'running' || muted || document.hidden || L < 8 || L >= 14 || Date.now() < songUntil) return;
    const start = (Math.random() * (SONG.length - 6)) | 0;
    const t0 = ctx.currentTime + 0.1;
    let bb = 0;
    const slow = 0.9 + Math.random() * 0.4;
    for (let i = start; i < start + 4 + ((Math.random() * 4) | 0); i++) {
      const [m, len] = SONG[i];
      tine(t0 + bb * slow, m - (L >= 10 ? 12 : 0), rnd(-60, 30) - bb * 40, 0.09, 2.2);
      bb += len;
    }
  })();
})();
