/* ============================================================
   COSMOS: the deep-space backdrop behind the maze.

   The universe is one big plane of layers. Each layer has a depth
   factor `f`: how many screen pixels it moves when the camera moves
   one pixel at the card plane (f = 1, where the sectors live).

     f ≈ 0.03   nebula        barely moves: unimaginably far away
     f ≈ 0.05   far stars
     f ≈ 0.1    distant planets
     ...
     f ≈ 5      a giant planet you can fly past
     f ≈ 8–22   dust (front canvas): many screens per hop

   One hop between sectors moves the camera one grid step, so the
   near layers sweep across several screens while the far ones creep.
   Taking a second to do that is what reads as "light years in
   seconds". Everything is placed by hashing its grid cell, so each
   sector always shows the same sky.

   Every planet is the same 27×27, 10-frame sprite (icons/planets/
   planet-1-a.gif), recoloured from palette ramps and given rings,
   moons, glow, scale, spin speed and spin direction.
   ============================================================ */
(function () {
  'use strict';

  /* ---------- Planet sprite: 10 frames, 27×27, run-length encoded ----------
     a = transparent, b..e = shadow → highlight, f = white glint          */
  const PLANET_N = 27;
  const PLANET_FRAMES = [
    '37a4c3d18a5c2dc2de14a7cdc2d4e11a7c4d6e9a7c5d6ed7a6c7d5e3d6a5c7d6e3d5a5c7d6e5d4a4c7d7e4dc3a3c8d3ed3e5d2c2a10d3ed3e5d3c2a8d4ed2e6d4c2a6d8e6d5c2a3d10e6d6c2ad10e6d7cb2a10e6d7c2b2a8e7d7c2b4a4e9d7c3b5a11d7c3b6a10d7c4b7a8dc2b4c4b9a5d8c4b10a2dc2d7c4b14a8c3b18a4c3b37a',
    '37a5c2d18a5c6d14a6c2dc3d3e11a7cdc3d5e9a7c6d5ed7a6c6d7e2d6a5c6d8e2d5a5c6d8e4d4a4c7d7e5d3a3c8d7e7d2a10d7e6d2c2a8d4ed2e6d4c2a6d4e2d2e6d5c2a3d6ed3e6d6c2ad10e6d8c2a10e6d7c2b2a8e7d7c2b4a4e9d7c3b5a11d7c3b6a10d7c4b7a8d7c4b9a5d8c4b10a2d3cb6c4b14a2b6c3b18a4c3b37a',
    '37a5c2d18a6c5d14a6c6d3e11a6c2dc3d5e9a6c2dc4d5ed7a6c2dc4d5e3d6a5c8d5e3d5a5c6d8e4d4a4c6d8e4dc3a3c7d9e4d2c2a10d8e5d2c2a8d8e6d3c2a6d8e6d3cfc2a3d5e2d3e6d6c2ad5e2d3e6d8c2a10e6d8cb2a8e7d7c2b4a4e9d7c3b5a11d7c3b6a10d7c4b7a8d7c4b9a5d8c4b10a2d10c4b14a8c3b18a4c3b37a',
    '37a5c2d18a6c5d14a7c5d3e11a6c6d5e9a6c2dc4d5ed7a5c3dc4d5e3d6a4c3dc5d5e3d5a5c2dc4d6e5d4a4c7d7e4dc3a3c8d7e5d2c2a9d8e5d3c2a7d8e6d4c2a4d11e6d3cb2a3d11e6d5c2ad4e2d6e4d4cf2cb2a4e2d5e5d8cb2a3ed4e7d8cb4a4e9d7c3b5a11d7c3b6a10d7c4b7a8d7c4b9a5d8c4b10a2d10c4b14a8c3b18a4c3b37a',
    '37a5c2d18a6c5d14a7c5d3e11a7c5d5e9a7c6d5ed7a5c8d5e3d6a4c3dc5d5e3d5a4c3dc4d6e5d4a4c2dc4d7e4dc3a3c8d7e5d2c2a10d7e5d3c2a8d7e6d4c2a6d8e6d5c2a3d10e6d6c2ad11e7d5cb2a2ed8e7d5c2b2a2d4e9d4cf2c2b4a3e10d4cb3c2b5a11d4cb3c2b6a10d7c4b7a8d7c4b9a5d8c4b10a2d10c4b14a8c3b18a4c3b37a',
    '37a5c2d18a6c5d14a7c5d3e11a7c5d5e9a7c6d5ed7a6c7d5e3d6a4c9d5e3d5a4c3dc4d6e5d4a3c3dc4d7e4dc3a3c3dc4d7e5d2c2a10d7e5d3c2a8d7e6d4c2a6d8e6d5c2a3d10e6d6c2ad10e6d7cb2a10e7d6c2b2a5e11d6c2b4a2e12d6c3b5a11d4cf2c3b6a10d8c3b7a8d2cb5c3b9a5d3cb4c4b10a2d10c4b14a8c3b18a4c3b37a',
    '37a5c2d18a6c5d14a7c5d3e11a7c5d5e9a7c6d5ed7a6c7d5e3d6a5c8d5e3d5a4c8d6e5d4a2c9d7e4dc3a3c3dc4d7e5d2c2a4dc5d7e5d3c2a8d7e6d4c2a6d8e6d5c2a3d10e6d6c2ad10e6d7cb2a10e6d7c2b2a7e8d7c2b4a3e11d6c3b5a12d6c3b6a11d6c4b7a8d4cf2c4b9a5d9c3b10a2d3cb7c3b14ac2b5c3b18a4c3b37a',
    '37a5c2d18a6c5d14a7c5d2ed11a7c5d2e2de9a7c6d2ed3e7a6c7d6e2d6a5c8d6e2d5a5c6d8e4d4a4c6d8e4dc3a2c8d8e5d2c2a10d7e5d2cb2a3dc4d7e6d3cb2a6d8e6d3cbc2a3d10e6d6c2ad10e6d7cb2a10e6d7c2b2a8e7d7c2b4a4e9d7c3b5a12d6c3b6a11d6c4b7a9d6c4b9a5d3cf4c4b10a2d10c4b14a9c2b18a5c2b37a',
    '37a5c2d18a6c5d14a7c4d4e11a7c5d3ede9a7c6d2ed2ed7a6c7d2ed2e3d6a5c7d2ed3e3d5a5c7d3ed3e4d4a4c7d7e4dc3ac10d7e5d2c2a8d9e5d3c2a7d8e6d4c2ac4d9e6d2cb2c2a3d10e6d2cb3c2ad11e5d7cb2a10e6d7c2b2a9e6d7c2b4a4e9d7c3b5a11d7c3b6a10d7c4b7a9d6c4b9a7d6c4b10a2d4cf5c4b14a8c3b18a4c3b37a',
    '37a4c3d18a6c2dc2d14a7c5d3e11a7c5d5e9a7c6d5ed7a6c7d5e3d6a5c8ded3e3d5a5c7d2ed3e5d4a4c7d3ed3e4dc3a3c8d3ed3e5d2c2a10d7e5d3c2a8d8e5d4c2a4d11e5d5c2a2d12e5d6c2a12e5d7cb2a10e6d7c2b2a8e7d3cb3c2b4a4e9d3cb3c3b5a11d7c3b6a10d7c4b7a8d7c4b9a7d6c4b10a6d6c4b14af7c3b18a4c3b37a'
  ];

  function decodeFrame(s) {
    const out = new Uint8Array(PLANET_N * PLANET_N);
    let i = 0;
    s.replace(/(\d*)([a-f])/g, (_, n, c) => {
      const len = n ? +n : 1, v = c.charCodeAt(0) - 97;
      out.fill(v, i, i + len); i += len;
      return '';
    });
    return out;
  }
  const FRAMES = PLANET_FRAMES.map(decodeFrame);

  /* ---------- Palette ramps: shadow → highlight (DB32 colours, like the sprite) ---------- */
  const RAMPS = [
    ['#222034', '#45283c', '#663931', '#8f563b'], // the original: rust giant
    ['#222034', '#306082', '#639bff', '#cbdbfc'], // ice
    ['#222034', '#3f3f74', '#5b6ee1', '#639bff'], // ocean
    ['#222034', '#45283c', '#ac3232', '#df7126'], // lava
    ['#45283c', '#8f563b', '#d9a066', '#eec39a'], // desert
    ['#222034', '#4b692f', '#6abe30', '#99e550'], // toxic
    ['#222034', '#45283c', '#76428a', '#d77bba'], // violet
    ['#222034', '#76428a', '#d95763', '#eec39a'], // rose
    ['#222034', '#595652', '#847e87', '#9badb7'], // dead rock
    ['#222034', '#8a6f30', '#d9a066', '#fbf236'], // gold
    ['#222034', '#323c39', '#37946e', '#5fcde4'], // teal
    ['#222034', '#3f3f74', '#76428a', '#5fcde4']  // aurora
  ];
  const MOON_RAMP = ['#222034', '#595652', '#9badb7'];

  /* ---------- Small helpers ---------- */
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mod = (a, n) => ((a % n) + n) % n;

  function hash(x, y, s) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return h >>> 0;
  }
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hexRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // CSS-style cubic-bezier timing so the sky and the cards share one curve
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = t => ((ax * t + bx) * t + cx) * t;
    const sy = t => ((ay * t + by) * t + cy) * t;
    const dx = t => (3 * ax * t + 2 * bx) * t + cx;
    return function (x) {
      let t = x;
      for (let i = 0; i < 8; i++) {
        const e = sx(t) - x, d = dx(t);
        if (Math.abs(e) < 1e-5) break;
        if (Math.abs(d) < 1e-6) break;
        t -= e / d;
      }
      // fall back to bisection if Newton wandered off
      if (t < 0 || t > 1 || Math.abs(sx(t) - x) > 1e-3) {
        let lo = 0, hi = 1; t = x;
        for (let i = 0; i < 30; i++) { if (sx(t) < x) lo = t; else hi = t; t = (lo + hi) / 2; }
      }
      return sy(t);
    };
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  /* ============================================================
     Planet sprites: palette swap + optional ring, baked per variant
     into a 10-frame strip at native pixel size.
     ============================================================ */
  const BOX = 55;                 // native canvas, room for a ring
  const C0 = (BOX - PLANET_N) / 2; // where the 27×27 disk sits
  const stripCache = new Map();

  function bakeStrip(rampIdx, ring) {
    const key = rampIdx + '|' + (ring ? ring.tilt + ',' + ring.ang + ',' + ring.w : '-');
    let strip = stripCache.get(key);
    if (strip) return strip;

    const ramp = RAMPS[rampIdx].map(hexRgb);
    const glint = rampIdx === 8 ? hexRgb('#cbdbfc') : [255, 255, 255];
    const cols = [null, ramp[0], ramp[1], ramp[2], ramp[3], glint];

    // ring mask (same for every frame): 1 = behind the planet, 2 = in front
    let ringPix = null;
    if (ring) {
      ringPix = new Uint8Array(BOX * BOX * 2); // [mask, shade]
      const c = BOX / 2 - 0.5, a = PLANET_N * (0.86 + ring.w * 0.12), b = a * ring.tilt;
      const cs = Math.cos(ring.ang), sn = Math.sin(ring.ang);
      for (let y = 0; y < BOX; y++) for (let x = 0; x < BOX; x++) {
        const dx = x - c, dy = y - c;
        const u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
        const e = (u * u) / (a * a) + (v * v) / (b * b);
        if (e > 1 || e < 0.5) continue;
        const i = (y * BOX + x) * 2;
        ringPix[i] = v < 0 ? 1 : 2;
        // bands: bright outer, gap line, darker inner
        ringPix[i + 1] = e > 0.82 ? 3 : e > 0.74 ? 0 : 2;
      }
    }

    strip = makeCanvas(BOX * FRAMES.length, BOX);
    const sctx = strip.getContext('2d');
    const img = sctx.createImageData(strip.width, BOX);
    const d = img.data;
    const put = (x, y, rgb, alpha = 255) => {
      const i = (y * strip.width + x) * 4;
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = alpha;
    };

    FRAMES.forEach((fr, f) => {
      const ox = f * BOX;
      if (ringPix) for (let y = 0; y < BOX; y++) for (let x = 0; x < BOX; x++) {
        const i = (y * BOX + x) * 2;
        if (ringPix[i] === 1 && ringPix[i + 1]) put(ox + x, y, ramp[ringPix[i + 1]], 200);
      }
      for (let y = 0; y < PLANET_N; y++) for (let x = 0; x < PLANET_N; x++) {
        const v = fr[y * PLANET_N + x];
        if (v) put(ox + C0 + x, C0 + y, cols[v]);
      }
      if (ringPix) for (let y = 0; y < BOX; y++) for (let x = 0; x < BOX; x++) {
        const i = (y * BOX + x) * 2;
        if (ringPix[i] !== 2 || !ringPix[i + 1]) continue;
        // the front arc falls into the planet's shadow on its lower-right side
        const onDisk = x >= C0 && x < C0 + PLANET_N && y >= C0 && y < C0 + PLANET_N && fr[(y - C0) * PLANET_N + (x - C0)];
        const shade = onDisk && (x + y > BOX) ? ringPix[i + 1] - 1 : ringPix[i + 1];
        put(ox + x, y, ramp[shade], 235);
      }
    });
    sctx.putImageData(img, 0, 0);
    stripCache.set(key, strip);
    return strip;
  }

  const moonCache = new Map();
  function bakeMoon(r) { // tiny shaded pixel moon, lit from the upper left like the planets
    let m = moonCache.get(r);
    if (m) return m;
    const n = r * 2 + 1;
    m = makeCanvas(n, n);
    const c = m.getContext('2d');
    const ramp = MOON_RAMP;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = x - r, dy = y - r;
      if (dx * dx + dy * dy > r * r + 0.6) continue;
      const lit = -(dx + dy) / (r * 2);
      c.fillStyle = lit > 0.15 ? ramp[2] : lit > -0.35 ? ramp[1] : ramp[0];
      c.fillRect(x, y, 1, 1);
    }
    moonCache.set(r, m);
    return m;
  }

  /* ============================================================
     Nebula: tileable value noise, dithered into chunky pixels,
     one cloud in the sector colour and one in deep indigo.
     ============================================================ */
  const NEB = 160, NEB_PX = 5; // low-res tile size and its pixel scale

  function nebulaMask(seed, lo, hi) {
    const rand = (x, y, p) => hash(mod(x, p), mod(y, p), seed + p * 7) / 4294967296;
    const sm = t => t * t * (3 - 2 * t);
    function noise(x, y, p) { // periodic in p cells
      const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
      const a = rand(xi, yi, p), b = rand(xi + 1, yi, p), c = rand(xi, yi + 1, p), d = rand(xi + 1, yi + 1, p);
      return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
    }
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const cv = makeCanvas(NEB, NEB), cx = cv.getContext('2d');
    const img = cx.createImageData(NEB, NEB);
    for (let y = 0; y < NEB; y++) for (let x = 0; x < NEB; x++) {
      let v = 0, amp = 0.5, norm = 0;
      for (const p of [3, 6, 12, 24]) {
        v += noise(x / NEB * p, y / NEB * p, p) * amp; norm += amp; amp *= 0.5;
      }
      v = clamp((v / norm - lo) / (hi - lo), 0, 1);
      // 5 dithered levels: reads as pixel art rather than a blur
      const lvl = Math.floor(v * 4 + bayer[(y & 3) * 4 + (x & 3)] / 16);
      const i = (y * NEB + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = lvl * 30;
    }
    cx.putImageData(img, 0, 0);
    return cv;
  }

  /* ============================================================
     The engine
     ============================================================ */
  window.createCosmos = function createCosmos(opts) {
    const back = opts.back, fore = opts.fore;
    const bctx = back.getContext('2d'), fctx = fore.getContext('2d');
    const reduced = opts.reduced || (() => false);
    const ease = bezier.apply(null, opts.ease || [0.7, -0.12, 0.12, 1]);

    let W = 0, H = 0, DPR = 1;
    let stepX = 380, stepY = 270;           // px per grid step at f = 1
    const cam = { x: 0, y: 0 };              // in grid units
    const drift = { x: 0, y: 0 };            // slow idle drift, grid units
    let vel = { x: 0, y: 0 };                // grid units / second
    let trip = null;                         // { from, to, t0, ms, ly, p }
    let zoom = 0, zoomVel = 0, dockTrip = null;
    let tint = [122, 106, 238], tintTarget = tint.slice();
    let lastTintKey = '';

    /* ---- star layers (tiled fields) ---- */
    const STAR_LAYERS = [
      { f: 0.045, density: 1 / 2600, size: [1, 1], alpha: [0.25, 0.6], cross: 0 },
      { f: 0.12,  density: 1 / 6500, size: [1, 2], alpha: [0.4, 0.85], cross: 0.03 },
      { f: 0.35,  density: 1 / 16000, size: [1, 2], alpha: [0.55, 1], cross: 0.12 },
      { f: 0.8,   density: 1 / 42000, size: [2, 2], alpha: [0.6, 1], cross: 0.35 }
    ];
    const DUST_LAYERS = [ // front canvas
      { f: 2.4, density: 1 / 16000, size: [1, 1], alpha: [0.18, 0.35], boost: 0.55 },
      { f: 7,   density: 1 / 36000, size: [1, 2], alpha: [0.15, 0.3],  boost: 0.7 },
      { f: 18,  density: 1 / 90000, size: [2, 3], alpha: [0.1, 0.22],  boost: 0.85 }
    ];
    const STAR_COLS = ['#ffffff', '#cbdbfc', '#cbdbfc', '#9badb7', '#eec39a', '#5fcde4'];

    /* ---- planet layers (hashed cells) ---- */
    const PLANET_LAYERS = [
      { f: 0.09, cell: 240,  p: 0.32, scale: [1, 1], alpha: 0.5,  ring: 0.2,  moons: 0,   seed: 11 },
      { f: 0.22, cell: 420,  p: 0.4,  scale: [1, 2], alpha: 0.72, ring: 0.3,  moons: 0.3, seed: 23 },
      { f: 0.5,  cell: 520,  p: 0.5,  scale: [2, 4], alpha: 0.9,  ring: 0.35, moons: 0.5, seed: 37 },
      { f: 1.6,  cell: 950,  p: 0.42, scale: [5, 7], alpha: 1,    ring: 0.4,  moons: 0.6, seed: 51 },
      { f: 4.5,  cell: 1900, p: 0.5,  scale: [12, 16], alpha: 1,  ring: 0.45, moons: 0.5, seed: 67 }
    ];
    // the f = 1.6 and f = 4.5 layers sit in front of the cards, so they go
    // on the front canvas and keep clear of the middle of the screen
    PLANET_LAYERS[3].front = PLANET_LAYERS[4].front = true;

    let starFields = [], dustFields = [];
    const planetCellCache = new Map();

    function makeField(L, seed) {
      const T = Math.ceil(Math.max(W, H) + 240);
      const n = Math.max(6, Math.round(T * T * L.density));
      const r = rng(seed);
      const stars = [];
      for (let i = 0; i < n; i++) {
        stars.push({
          x: r() * T, y: r() * T,
          s: L.size[0] + Math.floor(r() * (L.size[1] - L.size[0] + 1)),
          a: L.alpha[0] + r() * (L.alpha[1] - L.alpha[0]),
          c: r() < 0.22 ? -1 : Math.floor(r() * STAR_COLS.length), // -1 = sector tint
          cross: r() < (L.cross || 0),
          tw: 0.6 + r() * 2.2, ph: r() * TAU
        });
      }
      // group by colour so the canvas switches fillStyle less often
      stars.sort((p, q) => p.c - q.c);
      return { L, T, stars };
    }

    function planetAt(L, ix, iy) {
      const key = L.seed + ':' + ix + ':' + iy;
      if (planetCellCache.has(key)) return planetCellCache.get(key);
      const r = rng(hash(ix, iy, L.seed));
      let pl = null;
      if (r() < L.p) {
        const scale = L.scale[0] + Math.floor(r() * (L.scale[1] - L.scale[0] + 1));
        const ring = r() < L.ring ? {
          tilt: [0.2, 0.28, 0.36][Math.floor(r() * 3)],
          ang: [-0.45, -0.2, 0, 0.2, 0.45][Math.floor(r() * 5)],
          w: Math.floor(r() * 3)
        } : null;
        const moons = [];
        if (r() < L.moons) {
          const nm = 1 + (r() < 0.35 ? 1 : 0);
          for (let k = 0; k < nm; k++) moons.push({
            a: 20 + r() * 14, tilt: 0.18 + r() * 0.3, sp: (0.15 + r() * 0.35) * (r() < 0.5 ? -1 : 1),
            ph: r() * TAU, rad: 1 + Math.floor(r() * 3)
          });
        }
        pl = {
          x: (ix + 0.12 + r() * 0.76) * L.cell, y: (iy + 0.12 + r() * 0.76) * L.cell,
          ramp: Math.floor(r() * RAMPS.length), ring, moons, scale,
          fps: (2.5 + r() * 6) * (r() < 0.3 ? -1 : 1), ph: r() * 10,
          glow: r() < 0.55 ? 0.08 + r() * 0.16 : 0
        };
      }
      if (planetCellCache.size > 600) planetCellCache.clear();
      planetCellCache.set(key, pl);
      return pl;
    }

    /* ---- nebula ---- */
    const nebA = nebulaMask(1234, 0.48, 0.82);
    const nebB = nebulaMask(987, 0.42, 0.8);
    const nebTint = makeCanvas(NEB, NEB), ntctx = nebTint.getContext('2d');
    const nebBase = makeCanvas(NEB, NEB);
    (function () {
      const c = nebBase.getContext('2d');
      c.fillStyle = '#3f3f74'; c.fillRect(0, 0, NEB, NEB);
      c.globalCompositeOperation = 'destination-in';
      c.drawImage(nebB, 0, 0);
    })();
    function retintNebula() {
      const key = tint.map(v => Math.round(v / 3)).join(',');
      if (key === lastTintKey) return;
      lastTintKey = key;
      ntctx.globalCompositeOperation = 'source-over';
      ntctx.clearRect(0, 0, NEB, NEB);
      ntctx.fillStyle = `rgb(${tint.map(Math.round).join(',')})`;
      ntctx.fillRect(0, 0, NEB, NEB);
      ntctx.globalCompositeOperation = 'destination-in';
      ntctx.drawImage(nebA, 0, 0);
    }

    /* ---- public: sizing ---- */
    function resize(w, h, dpr) {
      W = w; H = h; DPR = dpr;
      for (const c of [back, fore]) {
        c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
      }
      for (const c of [bctx, fctx]) {
        c.setTransform(DPR, 0, 0, DPR, 0, 0);
        c.imageSmoothingEnabled = false;
      }
      starFields = STAR_LAYERS.map((L, i) => makeField(L, 777 + i * 101));
      dustFields = DUST_LAYERS.map((L, i) => makeField(L, 4242 + i * 131));
    }
    function setStep(x, y) { stepX = x; stepY = y; }

    /* ---- public: motion ---- */
    function place(gx, gy) { cam.x = gx; cam.y = gy; trip = null; vel = { x: 0, y: 0 }; }

    function travel(gx, gy, ms, ly) {
      if (reduced()) { place(gx, gy); return; }
      trip = { from: { x: cam.x, y: cam.y }, to: { x: gx, y: gy }, t0: performance.now(), ms, ly: ly || 0, p: 0, v: 0 };
    }

    function dock(ms) {
      if (reduced()) return;
      dockTrip = { t0: performance.now(), ms };
    }
    function undock() { dockTrip = null; zoom = 0; zoomVel = 0; }

    function setTint(rgb) { tintTarget = [rgb.r, rgb.g, rgb.b]; }

    /* ---- per-frame update ---- */
    function update(now, dt) {
      const px = cam.x, py = cam.y;
      if (trip) {
        const p = clamp((now - trip.t0) / trip.ms, 0, 1);
        const e = ease(p);
        cam.x = trip.from.x + (trip.to.x - trip.from.x) * e;
        cam.y = trip.from.y + (trip.to.y - trip.from.y) * e;
        trip.v = dt > 0 ? Math.abs(e - trip.p) / dt : 0;
        trip.p = e;
        if (p >= 1) { cam.x = trip.to.x; cam.y = trip.to.y; trip = null; }
      }
      // velocity, smoothed a touch so streaks don't flicker on uneven frames
      const k = Math.min(1, dt * 30);
      const vx = dt > 0 ? (cam.x - px) / dt : 0, vy = dt > 0 ? (cam.y - py) / dt : 0;
      vel.x += (vx - vel.x) * k; vel.y += (vy - vel.y) * k;

      if (dockTrip) {
        const p = clamp((now - dockTrip.t0) / dockTrip.ms, 0, 1);
        const z = Math.pow(p, 3) * 6;  // slow start, then the floor drops out
        zoomVel = dt > 0 ? (z - zoom) / dt : 0;
        zoom = z;
      } else { zoomVel = 0; }

      if (!reduced()) { drift.x += dt * 0.0045; drift.y += dt * 0.0012; }

      const tk = Math.min(1, dt * 3);
      for (let i = 0; i < 3; i++) tint[i] += (tintTarget[i] - tint[i]) * tk;
    }

    // screen position of a point living on layer f
    function layerOffset(f, mouse) {
      const mf = Math.min(f, 5);
      return {
        x: -(cam.x + drift.x) * stepX * f - mouse.x * 14 * mf,
        y: -(cam.y + drift.y) * stepY * f - mouse.y * 9 * mf
      };
    }
    // per-frame screen motion of layer f (px per frame at 60 fps, a 1.4-frame shutter)
    function layerStreak(f) {
      return { x: -vel.x * stepX * f / 60 * 1.4, y: -vel.y * stepY * f / 60 * 1.4 };
    }
    const zk = f => 1 + zoom * Math.min(f, 6) * 0.5;

    function drawStars(ctx, field, mouse, now, tintCol, streakBoost) {
      const { L, T, stars } = field;
      const off = layerOffset(L.f, mouse);
      const sk = layerStreak(L.f);
      const k = zk(L.f);
      const zv = zoomVel * Math.min(L.f, 6) * 0.5 / 60 * 1.4;
      const cx = W / 2, cy = H / 2;
      let speed = Math.hypot(sk.x, sk.y);
      const still = reduced();
      let lastC = null;

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        let x = mod(s.x + off.x, T) - (T - W) / 2;
        let y = mod(s.y + off.y, T) - (T - H) / 2;
        let lx = sk.x, ly = sk.y;
        if (zoom) {
          const dx = x - cx, dy = y - cy;
          x = cx + dx * k; y = cy + dy * k;
          lx += dx * zv; ly += dy * zv;
          speed = Math.hypot(lx, ly);
        }
        if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;

        const col = s.c < 0 ? tintCol : STAR_COLS[s.c];
        if (col !== lastC) { ctx.fillStyle = ctx.strokeStyle = col; lastC = col; }
        const tw = still ? 1 : 0.7 + 0.3 * Math.sin(now * 0.001 * s.tw + s.ph);
        let a = s.a * tw;

        if (speed > 1.5) {
          // motion blur: a streak as long as the distance covered this frame
          const len = Math.min(speed, W * 0.9) / speed;
          // close dust lights up while moving, so the rush reads in front of the cards
          ctx.globalAlpha = clamp(Math.max(a * (0.7 + streakBoost * 0.6), (L.boost || 0) * streakBoost), 0, 1);
          ctx.lineWidth = s.s;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - lx * len, y - ly * len);
          ctx.stroke();
        } else {
          ctx.globalAlpha = a;
          const rx = Math.round(x), ry = Math.round(y);
          ctx.fillRect(rx, ry, s.s, s.s);
          if (s.cross) { // pixel twinkle: a little plus sign
            ctx.globalAlpha = a * 0.45 * tw;
            ctx.fillRect(rx - 2, ry, 2, 1); ctx.fillRect(rx + s.s, ry, 2, 1);
            ctx.fillRect(rx, ry - 2, 1, 2); ctx.fillRect(rx, ry + s.s, 1, 2);
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    function drawPlanetLayer(ctx, L, mouse, now, speedNorm) {
      const off = layerOffset(L.f, mouse);
      const k = zk(L.f);
      const cx = W / 2, cy = H / 2;
      const margin = BOX * L.scale[1];
      // the world rectangle this layer shows
      const x0 = -off.x - margin, x1 = -off.x + W + margin;
      const y0 = -off.y - margin, y1 = -off.y + H + margin;
      const sk = layerStreak(L.f);
      const speed = Math.hypot(sk.x, sk.y);
      const t = reduced() ? 0 : now / 1000;

      for (let iy = Math.floor(y0 / L.cell); iy <= Math.floor(y1 / L.cell); iy++) {
        for (let ix = Math.floor(x0 / L.cell); ix <= Math.floor(x1 / L.cell); ix++) {
          const pl = planetAt(L, ix, iy);
          if (!pl) continue;
          let x = pl.x + off.x, y = pl.y + off.y, s = pl.scale;
          if (zoom) { x = cx + (x - cx) * k; y = cy + (y - cy) * k; s *= k; }
          const size = BOX * s;
          if (x + size < 0 || y + size < 0 || x - size > W || y - size > H) continue;

          let alpha = L.alpha;
          if (L.front) {
            // Foreground planets pass in front of the cards. While parked,
            // they fade out if they would cover the middle of the screen.
            const R = Math.min(W, H) * 0.5;
            const e = Math.hypot((x - cx) / (W * 0.5), (y - cy) / (H * 0.5)) - (PLANET_N * s * 0.5) / R;
            const rest = clamp((e - 0.45) / 0.3, 0, 1);
            alpha *= rest + (1 - rest) * speedNorm;
            if (alpha < 0.02) continue;
          }

          // ghost trail at speed: a few fading copies along the path
          if (speed > 6 && !reduced()) drawGhosts(ctx, pl, x, y, s, sk, alpha, t);
          drawPlanet(ctx, pl, x, y, s, alpha, t);
        }
      }
    }

    function drawGhosts(ctx, pl, x, y, s, sk, alpha, t) {
      const n = 4;
      for (let i = n; i >= 1; i--) {
        const f = i / n;
        drawPlanet(ctx, pl, x - sk.x * f * 1.2, y - sk.y * f * 1.2, s, alpha * 0.16 * (1 - f * 0.6), t, true);
      }
    }

    function drawPlanet(ctx, pl, x, y, s, alpha, t, ghost) {
      const strip = bakeStrip(pl.ramp, pl.ring);
      const frame = mod(Math.floor(t * pl.fps + pl.ph), FRAMES.length);
      const size = BOX * s;
      const sx = Math.round(x - size / 2), sy = Math.round(y - size / 2);
      const rgb = hexRgb(RAMPS[pl.ramp][3]);

      if (pl.glow && !ghost) {
        const r = PLANET_N * s * 0.95;
        const g = ctx.createRadialGradient(x, y, PLANET_N * s * 0.35, x, y, r);
        g.addColorStop(0, `rgba(${rgb},${pl.glow * alpha})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.globalCompositeOperation = 'source-over';
      }

      const moonsBehind = [], moonsFront = [];
      if (!ghost) for (const m of pl.moons) {
        const ang = m.ph + t * m.sp;
        const mx = Math.cos(ang) * m.a, my = Math.sin(ang) * m.a * m.tilt - Math.cos(ang) * m.a * 0.12;
        (Math.sin(ang) < 0 ? moonsBehind : moonsFront).push({ m, mx, my });
      }
      const drawMoon = ({ m, mx, my }) => {
        const img = bakeMoon(m.rad);
        // snap to the planet's pixel grid so the moon stays crisp
        ctx.drawImage(img, sx + Math.round(BOX / 2 + mx - m.rad) * s, sy + Math.round(BOX / 2 + my - m.rad) * s, img.width * s, img.height * s);
      };

      ctx.globalAlpha = alpha;
      moonsBehind.forEach(drawMoon);
      ctx.drawImage(strip, frame * BOX, 0, BOX, BOX, sx, sy, size, size);
      moonsFront.forEach(drawMoon);
      ctx.globalAlpha = 1;
    }

    function drawNebula(ctx, mouse) {
      retintNebula();
      const f = 0.03;
      const off = layerOffset(f, mouse);
      const T = NEB * NEB_PX;
      const k = zk(f);
      ctx.save();
      if (zoom) { ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-W / 2, -H / 2); }
      const ox = mod(off.x, T) - T, oy = mod(off.y, T) - T;
      for (let y = oy; y < H; y += T) for (let x = ox; x < W; x += T) {
        ctx.globalAlpha = 0.55;
        ctx.drawImage(nebBase, x, y, T, T);
        ctx.globalAlpha = 0.6;
        ctx.drawImage(nebTint, x, y, T, T);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    function render(now, dt, mouse) {
      update(now, dt);
      const tintCol = `rgb(${tint.map(v => Math.round(v * 0.6 + 255 * 0.4)).join(',')})`;
      const speedNorm = trip ? clamp(trip.v / 3, 0, 1) : 0;

      // ---- back canvas: everything behind the cards ----
      bctx.clearRect(0, 0, W, H);
      drawNebula(bctx, mouse);
      drawStars(bctx, starFields[0], mouse, now, tintCol, speedNorm);
      drawPlanetLayer(bctx, PLANET_LAYERS[0], mouse, now, speedNorm);
      drawStars(bctx, starFields[1], mouse, now, tintCol, speedNorm);
      drawPlanetLayer(bctx, PLANET_LAYERS[1], mouse, now, speedNorm);
      drawStars(bctx, starFields[2], mouse, now, tintCol, speedNorm);
      drawPlanetLayer(bctx, PLANET_LAYERS[2], mouse, now, speedNorm);
      drawStars(bctx, starFields[3], mouse, now, tintCol, speedNorm);

      // ---- front canvas: close planets and dust that pass in front ----
      fctx.clearRect(0, 0, W, H);
      drawPlanetLayer(fctx, PLANET_LAYERS[3], mouse, now, speedNorm);
      drawStars(fctx, dustFields[0], mouse, now, tintCol, speedNorm);
      drawPlanetLayer(fctx, PLANET_LAYERS[4], mouse, now, speedNorm);
      drawStars(fctx, dustFields[1], mouse, now, tintCol, speedNorm);
      drawStars(fctx, dustFields[2], mouse, now, tintCol, speedNorm);
    }

    return {
      resize, setStep, place, travel, dock, undock, setTint, render,
      get trip() { return trip; },
      get moving() { return !!trip; }
    };
  };
})();
