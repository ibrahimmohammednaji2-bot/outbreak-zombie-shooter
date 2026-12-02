/*
 * Combat effects: blood and gore, decals, muzzle flashes, tracers, shell
 * casings, impact sparks and dust, explosions, smoke and fire.
 *
 * Self-contained — three and nothing else, and no asset files. Every sprite
 * and every decal is painted procedurally at startup into two atlases, and
 * from then on everything is pooled: update() allocates nothing, and the whole
 * layer is four draw calls however much is going on.
 *
 *   particles  one instanced batch of quads for every billboard: sparks,
 *              flashes, tracers, fire, smoke, dust, blood spray and mist.
 *              Premultiplied alpha, so a single draw mixes additive glow with
 *              alpha-blended smoke, and it is sorted back to front every frame
 *              (a counting sort — no allocation) so smoke in front of a
 *              fireball dims it and a fireball in front of smoke does not.
 *   decals     an InstancedMesh ring of quads laid on surfaces, lit and
 *              normal-mapped, so a pool of blood catches the brazier light.
 *   casings    brass cylinders, InstancedMesh.
 *   chunks     gibs, clods, chips and debris, InstancedMesh.
 *
 * Plus two PointLights, made once and lent to explosions and muzzle flashes.
 * They are never created later and never hidden: changing the number of lights
 * recompiles every lit shader in the scene, which is a visible hitch.
 *
 * Particles are lit in the vertex shader by the scene's own lights, so smoke
 * rising past a brazier turns orange and blood in the dark stays dark. The
 * things that make light — fire, sparks, flashes, tracers — ignore lighting
 * and are HDR, well over 1, which is what the bloom pass keys on.
 */

import * as THREE from "three";

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/* ── budgets ──────────────────────────────────────────────────────── */

// quality 0..3: how many of everything an effect spawns, and the caps
const Q_MUL = [0.35, 0.6, 1, 1.35];
const Q_PARTICLES = [500, 900, 1500, 2200];
const Q_BIG = [20, 32, 48, 64]; // pools, splats, scorch marks
const Q_SMALL = [36, 64, 96, 128]; // bullet holes, droplet splats
const Q_CHUNKS = [24, 48, 72, 96];
const Q_CASINGS = [16, 32, 48, 64];

const MAX_P = 2200;
const MAX_BIG = 64;
const MAX_SMALL = 128;
const MAX_DECALS = MAX_BIG + MAX_SMALL;
const MAX_CHUNKS = 96;
const MAX_CASINGS = 64;
const MAX_FIRES = 24;
const MAX_POURS = 24;
const MAX_BURSTS = 8;
const LIGHTS = 2;

const DECAL_LIFE = 60;
const DECAL_FADE = 6;
const DROP_DECALS_PER_FRAME = 3;

/* ── particle kinds, sprite tiles and flags ───────────────────────── */

const K_SPARK = 0;
const K_EMBER = 1;
const K_FLASH = 2;
const K_MUZZLE = 3;
const K_TRACER = 4;
const K_FIRE = 5;
const K_FLAME = 6;
const K_SMOKE = 7;
const K_DUST = 8;
const K_GRIT = 9;
const K_DROP = 10;
const K_MIST = 11;
const K_SPLASH = 12;
const K_RING = 13;
const K_ENERGY = 14;
const K_GLOW = 15;
const K_SHOCK = 16;

const T_GLOW = 0;
const T_SMOKE = 1;
const T_SMOKE2 = 2;
const T_FIRE = 3;
const T_FLAME = 4;
const T_STREAK = 5;
const T_DROP = 6;
const T_MIST = 7;
const T_STAR = 8;
const T_STAR2 = 9;
const T_CONE = 10;
const T_RING = 11;
const T_CHIP = 12;
const T_SPLAT = 13;
const T_DUST = 14;
const T_EMBER = 15;

// the sprite each kind uses unless a spawner picks another
const DEFAULT_TILE = new Uint8Array([
  T_STREAK, // spark
  T_EMBER, // ember
  T_GLOW, // flash
  T_STAR, // muzzle
  T_STREAK, // tracer
  T_FIRE, // fire
  T_FLAME, // flame
  T_SMOKE, // smoke
  T_DUST, // dust
  T_CHIP, // grit
  T_DROP, // drop
  T_MIST, // mist
  T_SPLAT, // splash
  T_RING, // ring
  T_FIRE, // energy
  T_GLOW, // glow
  T_RING, // shock
]);

const M_BILL = 0; // faces the camera, rotated
const M_STRETCH = 1; // long axis along a world vector (velocity, barrel, up)
const M_FLAT = 2; // lies in a plane (shockwave on the ground)

const F_LOCK_PENDING = 1; // rides with the camera, local offset not taken yet
const F_LOCKED = 2;
const F_CONE = 4; // muzzle side-flash rather than the star
const F_BOUNCED = 8;
const F_DRIP = 16;

const D_SPLAT_A = 0;
const D_SPLAT_B = 1;
const D_POOL = 2;
const D_DROPS = 3;
const D_HOLE = 4;
const D_HOLE_METAL = 5;
const D_SCORCH = 6;
const D_SMEAR = 7;

const CH_GIB = 0;
const CH_CLOD = 1;
const CH_STONE = 2;
const CH_DEBRIS = 3;
const CH_SPLINTER = 4;
const CH_CASING = 5;

// blood, as albedo in linear light: dark arterial red, never pink
const BLOOD_R = 0.3;
const BLOOD_G = 0.009;
const BLOOD_B = 0.007;

// fire, as emission in linear light, from cold (0) to white hot (1)
const FIRE_RAMP = new Float32Array([
  0.0, 0.04, 0.01, 0.005,
  0.2, 0.4, 0.06, 0.015,
  0.45, 1.2, 0.3, 0.05,
  0.7, 2.4, 0.9, 0.2,
  0.88, 3.4, 1.8, 0.6,
  1.0, 4.2, 2.8, 1.3,
]);

/* ── small helpers ────────────────────────────────────────────────── */

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rr = (a, b) => a + (b - a) * Math.random();

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Fill out with a tileable fbm field, size x size, normalised to 0..1. */
function fbmFill(out, size, period, octaves, seed) {
  out.fill(0);
  let amp = 0.5;
  for (let o = 0; o < octaves && period <= size; o++, period *= 2, amp *= 0.5) {
    const lat = new Float32Array(period * period);
    for (let j = 0; j < period; j++) {
      for (let i = 0; i < period; i++) lat[j * period + i] = hash(i, j, seed + o * 7919);
    }
    const k = period / size;
    const pm = period - 1; // periods are powers of two
    for (let y = 0; y < size; y++) {
      const fy = y * k;
      const iy = fy | 0;
      const ty = fy - iy;
      const uy = ty * ty * (3 - 2 * ty);
      const r0 = (iy & pm) * period;
      const r1 = ((iy + 1) & pm) * period;
      for (let x = 0; x < size; x++) {
        const fx = x * k;
        const ix = fx | 0;
        const tx = fx - ix;
        const ux = tx * tx * (3 - 2 * tx);
        const c0 = ix & pm;
        const c1 = (ix + 1) & pm;
        const a = lat[r0 + c0];
        const b = lat[r0 + c1];
        const c = lat[r1 + c0];
        const d = lat[r1 + c1];
        out[y * size + x] += amp * (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy);
      }
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < out.length; i++) {
    if (out[i] < lo) lo = out[i];
    if (out[i] > hi) hi = out[i];
  }
  const s = 1 / (hi - lo || 1);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) * s;
}

/** Bilinear, wrapping lookup into a field, in pixels. size is a power of two. */
function sampler(field, size) {
  const mask = size - 1;
  return (x, y) => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const tx = x - fx;
    const ty = y - fy;
    const x0 = fx & mask;
    const x1 = (fx + 1) & mask;
    const y0 = (fy & mask) * size;
    const y1 = ((fy + 1) & mask) * size;
    const a = field[y0 + x0];
    const b = field[y0 + x1];
    const c = field[y1 + x0];
    const d = field[y1 + x1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

function dataTexture(data, w, h, srgb) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  // uploaded blank (fully transparent) at once, and again once painted — a
  // texture never uploaded samples as opaque black
  t.needsUpdate = true;
  return t;
}

/*
 * Painting both atlases is a few hundred thousand pixels of noise and maths —
 * a couple of hundred milliseconds on a laptop, which as one block is a
 * visible stall at startup. So it is cut into jobs of a band of rows each,
 * run a few milliseconds at a time until done (see runJobs). Until a texture
 * is finished it is transparent, so an effect fired in the first moments is
 * simply not drawn rather than drawn wrong.
 */
const BAND = 16;

/* ── the particle atlas: 4 x 4 tiles of 128 ───────────────────────── */

/*
 * The channels are data, not colour, which is why this is computed per pixel
 * rather than drawn on a canvas (a canvas premultiplies, and loses whatever is
 * stored under zero alpha):
 *   R  brightness — multiplies the particle's colour
 *   G  glint — where a light catches a wet droplet
 *   B  erosion height — a particle dissolves from low B to high as it ages
 *   A  coverage
 * Every channel is kept smooth outside the shape too, so the mip levels do not
 * drag black into the edges.
 */
function paintParticleAtlas(jobs) {
  const S = 128;
  const W = S * 4;
  const data = new Uint8Array(W * W * 4);
  const tex = dataTexture(data, W, W, false);
  const nA = new Float32Array(S * S);
  const nB = new Float32Array(S * S);
  const nC = new Float32Array(S * S);
  jobs.push(() => fbmFill(nA, S, 4, 5, 3));
  jobs.push(() => fbmFill(nB, S, 8, 4, 17));
  jobs.push(() => fbmFill(nC, S, 4, 5, 29));
  const fa = sampler(nA, S);
  const fb = sampler(nB, S);
  const fc = sampler(nC, S);
  const rnd = mulberry32(1234);
  let R = 0;
  let G = 0;
  let B = 0;
  let A = 0;

  const blobs = [];
  for (let k = 0; k < 7; k++) {
    const a = rnd() * TAU;
    const d = rnd() * 0.4;
    blobs.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8 - 0.05, r: 0.26 + rnd() * 0.2 });
  }
  const rays = [];
  for (let k = 0; k < 7; k++) {
    rays.push({ a: (k / 7) * TAU + (rnd() - 0.5) * 0.5, w: 0.1 + rnd() * 0.08, len: 0.55 + rnd() * 0.45 });
  }
  const prongs = [];
  for (let k = 0; k < 4; k++) {
    prongs.push({ a: (k / 4) * TAU + 0.4 + (rnd() - 0.5) * 0.25, w: 0.09 + rnd() * 0.05, len: 0.75 + rnd() * 0.25 });
  }
  const chipR = [];
  const chipShade = [];
  for (let k = 0; k < 7; k++) {
    chipR.push(0.5 + rnd() * 0.38);
    chipShade.push(0.55 + rnd() * 0.45);
  }

  const angDiff = (a, b) => {
    let d = a - b;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    return d;
  };
  const rayField = (list, r, th, taper) => {
    let ray = 0;
    for (let k = 0; k < list.length; k++) {
      const q = list[k];
      const w = q.w * (1 - (r / q.len) * taper);
      if (w <= 0) continue;
      const d = angDiff(th, q.a);
      const v = Math.exp(-(d * d) / (w * w)) * sstep(q.len, 0, r);
      if (v > ray) ray = v;
    }
    return ray;
  };

  const painters = [
    // 0 glow: a soft gaussian, the base of every flash and light bloom
    (u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      A = Math.exp(-r * r * 4.5) * sstep(1, 0.8, r);
      R = 1;
      G = 0;
      B = fa(x, y) * 0.8 + (1 - r) * 0.2;
    },
    // 1 smoke: a lumpy fbm puff, lit a little from above
    (u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const rw = r + (fb(x + 13, y + 7) - 0.5) * 0.5;
      const mask = sstep(0.98, 0.22, rw);
      const n = fa(x + 37, y + 11);
      const dens = clamp01(mask * (0.3 + 0.95 * n) * 1.1);
      A = dens * Math.sqrt(dens);
      R = clamp01(0.6 + 0.3 * (v * 0.5 + 0.5) + 0.3 * (fc(x, y) - 0.5));
      G = 0;
      B = clamp01(dens);
    },
    // 2 smoke, billowing: overlapping blobs, each shaded from above
    (u, v, x, y) => {
      let d = 9;
      let shade = 0.7;
      for (let k = 0; k < blobs.length; k++) {
        const b = blobs[k];
        const dx = u - b.x;
        const dy = v - b.y;
        const dd = Math.sqrt(dx * dx + dy * dy) - b.r;
        if (dd < d) {
          d = dd;
          shade = 0.62 + 0.33 * clamp01((dy / b.r) * 0.5 + 0.5);
        }
      }
      const mask = sstep(0.1, -0.26, d + (fb(x + 5, y + 61) - 0.5) * 0.22);
      const dens = clamp01(mask * (0.38 + 0.8 * fa(x + 71, y + 53)));
      A = dens * Math.sqrt(dens);
      R = clamp01(shade + 0.2 * (fc(x + 9, y) - 0.5));
      G = 0;
      B = dens;
    },
    // 3 fire: domain-warped turbulence, bright where it is dense
    (u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const n = fa(x + (fb(x, y) - 0.5) * 44, y + (fb(x + 50, y + 50) - 0.5) * 44);
      const mask = sstep(1, 0.28, r + (fc(x, y) - 0.5) * 0.45);
      const dens = mask * (0.25 + n * 1.05);
      A = clamp01(sstep(0.08, 0.62, dens));
      R = clamp01(0.3 + 0.95 * n * mask);
      G = 0;
      B = clamp01(dens);
    },
    // 4 flame tongue: base at -u, tip at +u (drawn along a world-up axis)
    (u, v, x, y) => {
      const h = (u + 1) * 0.5;
      const vv = v + (fb(x * 0.5 - 20, y * 0.7) - 0.5) * 0.6 * h;
      const width = 0.66 * Math.pow(Math.max(0, 1 - h), 0.8) * sstep(0, 0.16, h) + 0.015;
      const edge = Math.abs(vv) / width;
      const tip = sstep(1, 0.7, h + (fa(x, y) - 0.5) * 0.32);
      A = sstep(1, 0.5, edge) * tip * sstep(0, 0.08, h);
      R = clamp01(1.05 - edge * 0.4 - h * 0.35);
      G = 0;
      B = clamp01(fa(x * 0.6, y + 20) * 0.85 + (1 - h) * 0.25);
    },
    // 5 streak: sparks and tracers, tail at -u, round hot head at +u
    (u, v) => {
      const s = (u + 1) * 0.5;
      const ramp = sstep(0, 0.88, s);
      const w = 0.22 + 0.6 * s;
      A = ramp * Math.sqrt(ramp) * sstep(1, 0.9, s) * Math.exp(-(v * v) / (w * w * 0.2));
      R = clamp01(0.55 + 0.45 * s);
      G = 0;
      B = 1;
    },
    // 6 droplet: a round head at +u with a tapering tail, and a wet glint
    (u, v) => {
      const hx = 0.4;
      const hr = 0.48;
      let d = Math.sqrt((u - hx) * (u - hx) + v * v) - hr;
      if (u < hx) {
        const s = (u + 0.95) / (hx + 0.95);
        if (s > 0) d = Math.min(d, Math.abs(v) - hr * s * Math.sqrt(s) * 0.92);
      }
      A = sstep(0.07, -0.07, d);
      const gx = u - 0.56;
      const gy = v - 0.2;
      G = Math.exp(-(gx * gx + gy * gy) / 0.012);
      R = clamp01(0.82 + 0.18 * v);
      B = 1;
    },
    // 7 blood mist: splotchy and holed, so it reads as spray, not a cloud
    (u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const mask = sstep(1, 0.12, r + (fb(x + 5, y + 9) - 0.5) * 0.55);
      const n = fa(x + 90, y + 40);
      A = clamp01(mask * n * n * 2.3);
      R = clamp01(0.78 + 0.3 * (fc(x + 3, y + 3) - 0.5));
      G = clamp01((n - 0.72) * 2.5) * mask;
      B = clamp01(n * mask * 1.3);
    },
    // 8 muzzle star: uneven rays round a white core
    (u, v) => {
      const r = Math.sqrt(u * u + v * v);
      const ray = rayField(rays, r, Math.atan2(v, u), 0.75);
      const core = Math.exp(-r * r * 14);
      const halo = Math.exp(-r * r * 3.5) * 0.3;
      A = clamp01(core + ray * 0.95 + halo);
      R = clamp01(core + ray * 0.72 + halo * 0.6 + 0.12);
      G = 0;
      B = clamp01(1 - r * 0.9);
    },
    // 9 muzzle flower: four prongs and a ragged petal, the rifle variant
    (u, v) => {
      const r = Math.sqrt(u * u + v * v);
      const th = Math.atan2(v, u);
      const ray = rayField(prongs, r, th, 0.8);
      const edge = 0.3 + 0.28 * fb((th / TAU + 0.5) * 128, 3);
      const petal = sstep(edge, edge * 0.35, r) * 0.75;
      const core = Math.exp(-r * r * 16);
      A = clamp01(core + ray + petal);
      R = clamp01(core + ray * 0.8 + petal * 0.65 + 0.1);
      G = 0;
      B = clamp01(1 - r * 0.85);
    },
    // 10 muzzle side-flash: a jet along +u that widens and tears
    (u, v, x, y) => {
      const s = (u + 1) * 0.5;
      const width = 0.12 + 0.72 * Math.pow(s, 0.8) * (1 - s * 0.35);
      const across = Math.abs(v) / (width * (0.7 + 0.55 * fb(x * 1.5, y)));
      const along = sstep(0, 0.05, s) * sstep(1, 0.4 + 0.32 * fa(x, y), s);
      A = clamp01(sstep(1, 0.32, across) * along);
      R = clamp01(1 - s * 0.55);
      G = 0;
      B = clamp01(1 - s);
    },
    // 11 ring: the shockwave
    (u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const e = (r - 0.8) / 0.075;
      const inner = sstep(0.8, 0.15, r) * 0.14 * sstep(0, 0.5, r);
      A = clamp01((Math.exp(-e * e) + inner) * (0.7 + 0.6 * fa(x, y))) * sstep(1, 0.95, r);
      R = 1;
      G = 0;
      B = fa(x + 10, y + 10);
    },
    // 12 chip: a faceted fragment of grit, stone or splinter
    (u, v) => {
      const r = Math.sqrt(u * u + v * v);
      let th = Math.atan2(v, u);
      if (th < 0) th += TAU;
      const seg = (th / TAU) * 7;
      const i0 = seg | 0;
      const f = seg - i0;
      const edge = chipR[i0 % 7] + (chipR[(i0 + 1) % 7] - chipR[i0 % 7]) * f;
      A = sstep(edge + 0.05, edge - 0.05, r);
      R = chipShade[i0 % 7] * (0.85 + 0.15 * (1 - r));
      G = i0 % 7 === 2 ? 0.45 : 0;
      B = 1;
    },
    // 13 splash: the burst where a round goes into flesh
    (u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const sp = fb((Math.atan2(v, u) / TAU + 0.5) * 128, 7);
      const edge = 0.28 + 0.62 * sp * sp * Math.sqrt(sp);
      let m = sstep(edge + 0.03, edge - 0.05, r);
      const sat = fc(x * 2, y * 2);
      if (sat > 0.8 && r < 0.95) m = Math.max(m, sstep(0.8, 0.85, sat));
      A = m;
      R = clamp01(0.82 + 0.3 * (fa(x, y) - 0.5));
      G = clamp01((fa(x + 30, y + 30) - 0.66) * 3) * m;
      B = clamp01(1 - r * 0.85);
    },
    // 14 dust: very soft, for impacts and the ground ring
    (u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const mask = sstep(1, 0.08, r + (fb(x + 33, y + 77) - 0.5) * 0.36);
      const dens = mask * (0.42 + 0.72 * fc(x + 61, y + 12));
      A = clamp01(dens * 0.9);
      R = clamp01(0.8 + 0.2 * v);
      G = 0;
      B = clamp01(dens);
    },
    // 15 ember: a hot point with a small halo
    (u, v) => {
      const r2 = u * u + v * v;
      A = clamp01(Math.exp(-r2 * 30) + Math.exp(-r2 * 5) * 0.3) * sstep(1, 0.8, Math.sqrt(r2));
      R = 1;
      G = 0;
      B = 1;
    },
  ];

  const paintRows = (t, y0, y1) => {
    const ox = (t % 4) * S;
    const oy = ((t / 4) | 0) * S;
    const paint = painters[t];
    for (let y = y0; y < y1; y++) {
      const v = ((y + 0.5) / S) * 2 - 1;
      let o = ((oy + y) * W + ox) * 4;
      for (let x = 0; x < S; x++, o += 4) {
        paint(((x + 0.5) / S) * 2 - 1, v, x, y);
        data[o] = clamp01(R) * 255 + 0.5;
        data[o + 1] = clamp01(G) * 255 + 0.5;
        data[o + 2] = clamp01(B) * 255 + 0.5;
        data[o + 3] = clamp01(A) * 255 + 0.5;
      }
    }
  };
  for (let t = 0; t < 16; t++) {
    for (let y0 = 0; y0 < S; y0 += BAND) jobs.push(() => paintRows(t, y0, y0 + BAND));
  }
  jobs.push(() => {
    tex.needsUpdate = true;
  });
  return tex;
}

/* ── the decal atlas: 4 x 2 tiles of 256 ─────────────────────────── */

/*
 *   0 splat   1 splat   2 pool        3 droplets
 *   4 hole    5 hole (metal)   6 scorch   7 smear (walls: runs downward)
 *
 * Three textures share the layout: colour + alpha (sRGB), a normal map built
 * from a height field (a meniscus on the blood, a crater in the concrete), and
 * a roughness map whose blue channel marks the embers in a fresh scorch.
 */
function paintDecalAtlas(jobs) {
  const S = 256;
  const W = S * 4;
  const H = S * 2;
  const N = S * S;
  const PIX = 2 / S;
  const colour = new Uint8Array(W * H * 4);
  const normal = new Uint8Array(W * H * 4);
  const rough = new Uint8Array(W * H * 4);
  const out = {
    map: dataTexture(colour, W, H, true),
    normalMap: dataTexture(normal, W, H, false),
    roughnessMap: dataTexture(rough, W, H, false),
  };
  const nA = new Float32Array(N);
  const nB = new Float32Array(N);
  const nC = new Float32Array(N);
  jobs.push(() => fbmFill(nA, S, 8, 5, 101));
  jobs.push(() => fbmFill(nB, S, 16, 4, 202));
  jobs.push(() => fbmFill(nC, S, 4, 4, 303));
  const fa = sampler(nA, S);
  const fb = sampler(nB, S);
  const fc = sampler(nC, S);
  const rnd = mulberry32(4242);
  const sdf = new Float32Array(N);
  const hgt = new Float32Array(N);
  const cR = new Float32Array(N);
  const cG = new Float32Array(N);
  const cB = new Float32Array(N);
  const cA = new Float32Array(N);
  const cRo = new Float32Array(N);
  const cEm = new Float32Array(N);

  const smin = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  };

  /** Union a circle into the signed-distance field (tile space, -1..1). */
  const circle = (cx, cy, r, k) => {
    const m = r + k + PIX * 4;
    const x0 = Math.max(0, Math.floor(((cx - m) * 0.5 + 0.5) * S));
    const x1 = Math.min(S - 1, Math.ceil(((cx + m) * 0.5 + 0.5) * S));
    const y0 = Math.max(0, Math.floor(((cy - m) * 0.5 + 0.5) * S));
    const y1 = Math.min(S - 1, Math.ceil(((cy + m) * 0.5 + 0.5) * S));
    for (let y = y0; y <= y1; y++) {
      const v = ((y + 0.5) / S) * 2 - 1;
      for (let x = x0; x <= x1; x++) {
        const u = ((x + 0.5) / S) * 2 - 1;
        const d = Math.sqrt((u - cx) * (u - cx) + (v - cy) * (v - cy)) - r;
        const i = y * S + x;
        sdf[i] = k > 0 ? smin(sdf[i], d, k) : Math.min(sdf[i], d);
      }
    }
  };

  /** A tapering spike of blood thrown out from the centre. */
  const spike = (a, from, len, w0) => {
    const steps = 12;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const d = from + t * len;
      circle(Math.cos(a) * d, Math.sin(a) * d, w0 * (1 - t * 0.82), 0.03);
    }
    if (rnd() < 0.75) {
      const d = from + len + 0.03 + rnd() * 0.08;
      circle(Math.cos(a) * d, Math.sin(a) * d, 0.02 + rnd() * 0.03, 0);
    }
  };

  const satellites = (count, inner, outer, rmin, rmax) => {
    for (let k = 0; k < count; k++) {
      const a = rnd() * TAU;
      const d = inner + rnd() * (outer - inner);
      circle(Math.cos(a) * d, Math.sin(a) * d, rmin + rnd() * (rmax - rmin), 0);
    }
  };

  /** Turn the distance field into wet blood: colour, height, gloss. */
  const shadeBlood = (seed, thick, edgeNoise, gloss, y0, y1) => {
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        const n1 = fa(x + seed * 37, y + seed * 53);
        const n2 = fb(x + seed * 11, y + seed * 7);
        const d = sdf[i] + (n1 - 0.5) * edgeNoise;
        const cov = sstep(PIX, -PIX, d);
        const th = sstep(0, thick, -d);
        const k = 0.86 + 0.26 * n2;
        // thin at the rim, where it is a touch brighter; nearly black in bulk
        cR[i] = (0.5 + (0.27 - 0.5) * th) * k;
        cG[i] = (0.045 + (0.016 - 0.045) * th) * k;
        cB[i] = (0.036 + (0.013 - 0.036) * th) * k;
        cA[i] = cov * (0.8 + 0.18 * th);
        hgt[i] = th * 0.85 + (n2 - 0.5) * 0.12 * th;
        cRo[i] = gloss + (1 - th) * 0.2 + (n1 - 0.5) * 0.06;
        cEm[i] = 0;
      }
    }
  };

  const writeTile = (t, strength, y0, y1) => {
    const ox = (t % 4) * S;
    const oy = ((t / 4) | 0) * S;
    for (let y = y0; y < y1; y++) {
      const ym = (y > 0 ? y - 1 : 0) * S;
      const yc = y * S;
      const yp = (y < S - 1 ? y + 1 : S - 1) * S;
      let o = ((oy + y) * W + ox) * 4;
      for (let x = 0; x < S; x++, o += 4) {
        const i = yc + x;
        let nx = (hgt[yc + (x > 0 ? x - 1 : 0)] - hgt[yc + (x < S - 1 ? x + 1 : S - 1)]) * strength;
        let ny = (hgt[ym + x] - hgt[yp + x]) * strength;
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        nx *= inv;
        ny *= inv;
        colour[o] = clamp01(cR[i]) * 255 + 0.5;
        colour[o + 1] = clamp01(cG[i]) * 255 + 0.5;
        colour[o + 2] = clamp01(cB[i]) * 255 + 0.5;
        colour[o + 3] = clamp01(cA[i]) * 255 + 0.5;
        normal[o] = (nx * 0.5 + 0.5) * 255 + 0.5;
        normal[o + 1] = (ny * 0.5 + 0.5) * 255 + 0.5;
        normal[o + 2] = (inv * 0.5 + 0.5) * 255 + 0.5;
        normal[o + 3] = 255;
        rough[o] = 255;
        rough[o + 1] = clamp01(cRo[i]) * 255 + 0.5;
        rough[o + 2] = clamp01(cEm[i]) * 255 + 0.5;
        rough[o + 3] = 255;
      }
    }
  };

  const eachPixel = (fn, y0, y1) => {
    for (let y = y0; y < y1; y++) {
      const v = ((y + 0.5) / S) * 2 - 1;
      for (let x = 0; x < S; x++) fn(y * S + x, ((x + 0.5) / S) * 2 - 1, v, x, y);
    }
  };

  // a tile is: build its shape (one job), shade it and write it out (bands)
  const bands = (fn) => {
    for (let y0 = 0; y0 < S; y0 += BAND) jobs.push(() => fn(y0, y0 + BAND));
  };
  const bloodTile = (t, build, seed, thick, edgeNoise, gloss, strength) => {
    jobs.push(() => {
      sdf.fill(1e3);
      build();
    });
    bands((a, b) => shadeBlood(seed, thick, edgeNoise, gloss, a, b));
    bands((a, b) => writeTile(t, strength, a, b));
  };
  const flatTile = (t, fn, strength) => {
    bands((a, b) => eachPixel(fn, a, b));
    bands((a, b) => writeTile(t, strength, a, b));
  };

  // 0, 1 — splats: a core, spikes thrown outward, and spray round it
  const splat = (cores, spikes, sats) => () => {
    for (let k = 0; k < cores; k++) circle((rnd() - 0.5) * 0.26, (rnd() - 0.5) * 0.26, 0.17 + rnd() * 0.15, 0.12);
    for (let k = 0; k < spikes; k++) spike(rnd() * TAU, 0.12, 0.35 + rnd() * 0.42, 0.045 + rnd() * 0.045);
    satellites(sats, 0.45, 0.9, 0.006, 0.034);
  };
  bloodTile(D_SPLAT_A, splat(4, 12, 26), 1, 0.06, 0.03, 0.14, 3);
  bloodTile(D_SPLAT_B, splat(3, 7, 34), 2, 0.06, 0.03, 0.14, 3);

  // 2 — a pool: big soft lobes, a hard meniscus, then flat and glossy
  bloodTile(
    D_POOL,
    () => {
      for (let k = 0; k < 8; k++) {
        const a = rnd() * TAU;
        const d = rnd() * 0.36;
        circle(Math.cos(a) * d, Math.sin(a) * d, 0.2 + rnd() * 0.2, 0.22);
      }
      satellites(8, 0.62, 0.86, 0.01, 0.04);
    },
    3, 0.035, 0.07, 0.08, 3.4,
  );

  // 3 — droplets, for spray landing on the ground
  bloodTile(
    D_DROPS,
    () => {
      for (let k = 0; k < 7; k++) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * 0.6;
        const cx = Math.cos(a) * d;
        const cy = Math.sin(a) * d;
        const r = 0.06 + rnd() * 0.15;
        circle(cx, cy, r, 0.04);
        for (let j = 0; j < 3; j++) {
          const b = rnd() * TAU;
          const e = r + 0.04 + rnd() * 0.08;
          circle(cx + Math.cos(b) * e, cy + Math.sin(b) * e, 0.008 + rnd() * 0.02, 0);
        }
      }
    },
    4, 0.04, 0.025, 0.12, 3,
  );

  // 7 — a smear for walls: a splash high on the tile and drips running down
  bloodTile(
    D_SMEAR,
    () => {
      for (let k = 0; k < 26; k++) circle(-0.6 + rnd() * 1.2, 0.2 + rnd() * 0.45, 0.02 + rnd() * 0.085, 0.035);
      for (let k = 0; k < 9; k++) {
        const a = rnd() * TAU;
        const L = 0.22 + rnd() * 0.38;
        for (let j = 0; j <= 8; j++) {
          const tt = j / 8;
          circle(Math.cos(a) * L * tt * 1.1, 0.4 + Math.sin(a) * L * tt * 0.75, 0.045 * (1 - tt * 0.8) + 0.008, 0.02);
        }
      }
      for (let k = 0; k < 6; k++) {
        const x0 = -0.55 + rnd() * 1.1;
        const y0 = 0.15 + rnd() * 0.25;
        const y1 = -0.25 - rnd() * 0.65;
        const w = 0.012 + rnd() * 0.016;
        for (let yy = y0; yy > y1; yy -= w * 0.6) circle(x0 + Math.sin(yy * 9 + k) * 0.012, yy, w, 0);
        circle(x0, y1, w * 1.7, 0.012);
      }
      satellites(18, 0.2, 0.9, 0.006, 0.02);
    },
    5, 0.05, 0.025, 0.12, 3,
  );

  // 4 — a round in concrete: a black hole, a crater, cracks and chipped dust
  const cracks = [];
  for (let k = 0; k < 6; k++) {
    cracks.push({ a: rnd() * TAU, len: 0.42 + rnd() * 0.45, w: 0.012 + rnd() * 0.012, s: rnd() * 100, wob: new Float32Array(64) });
  }
  jobs.push(() => {
    // how far each crack wanders off its line, by distance from the centre
    for (const c of cracks) for (let j = 0; j < 64; j++) c.wob[j] = (fb((j / 63) * 90 + c.s, c.s * 3) - 0.5) * 0.35;
  });
  flatTile(
    D_HOLE,
    (i, u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const th = Math.atan2(v, u);
      const n1 = fa(x, y);
      const n2 = fb(x + 40, y + 40);
      const n3 = fc(x + 80, y + 10);
      const rw = r + (n2 - 0.5) * 0.07;
      const hole = sstep(0.115, 0.092, rw);
      const crater = sstep(0.36, 0.26, rw + (n1 - 0.5) * 0.14);
      const halo = sstep(0.7, 0.3, rw + (n3 - 0.5) * 0.2) * (0.3 + 0.7 * n3);
      let crack = 0;
      if (r >= 0.1) {
        const wj = Math.min(63, (r * 63) | 0);
        for (let k = 0; k < cracks.length; k++) {
          const c = cracks[k];
          if (r > c.len) continue;
          let d = th - c.a - c.wob[wj];
          while (d > Math.PI) d -= TAU;
          while (d < -Math.PI) d += TAU;
          const w = c.w * (1 - r / c.len) + 0.004;
          crack = Math.max(crack, sstep(w, w * 0.35, Math.abs(d) * r));
        }
      }
      let cr = 0.42;
      let cg = 0.4;
      let cb = 0.37;
      const ck = 0.8 + 0.4 * n1;
      cr += (0.17 * ck - cr) * crater;
      cg += (0.16 * ck - cg) * crater;
      cb += (0.15 * ck - cb) * crater;
      cr += (0.07 - cr) * crack * 0.9;
      cg += (0.068 - cg) * crack * 0.9;
      cb += (0.064 - cb) * crack * 0.9;
      cr += (0.024 - cr) * hole;
      cg += (0.022 - cg) * hole;
      cb += (0.02 - cb) * hole;
      cR[i] = cr;
      cG[i] = cg;
      cB[i] = cb;
      cA[i] = Math.max(halo * 0.42, crater * 0.95, crack * 0.85, hole);
      hgt[i] = -hole * 0.6 - crater * 0.5 * (1 - sstep(0.1, 0.36, rw)) - crack * 0.15 + (n1 - 0.5) * 0.12 * crater;
      cRo[i] = 0.92;
      cEm[i] = 0;
    },
    4,
  );

  // 5 — a round through sheet metal: a petalled bright lip, soot and scratches
  flatTile(
    D_HOLE_METAL,
    (i, u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const th = Math.atan2(v, u);
      const n1 = fa(x + 7, y + 3);
      const n2 = fb(x + 21, y + 90);
      const n3 = fc(x + 3, y + 33);
      const hole = sstep(0.09, 0.07, r + (n2 - 0.5) * 0.03);
      const petal = 0.5 + 0.5 * Math.sin(th * 5 + 1.7 + (n1 - 0.5) * 3);
      const lipO = 0.13 + 0.06 * petal;
      const lip = sstep(lipO + 0.012, lipO - 0.012, r) * (1 - hole);
      const sootK = sstep(0.55, 0.1, r + (n3 - 0.5) * 0.15);
      const soot = sootK * Math.sqrt(sootK) * (0.55 + 0.45 * n2);
      const scratch = r > 0.12 && r < 0.5 ? sstep(0.78, 0.86, fb((th / TAU + 0.5) * S * 3, r * 18)) * (1 - r / 0.5) : 0;
      let cr = 0.06;
      cr += (0.55 - cr) * scratch;
      cr += (0.7 * (0.8 + 0.3 * n1) - cr) * lip;
      cr += (0.015 - cr) * hole;
      cR[i] = cr;
      cG[i] = cr * 0.98;
      cB[i] = cr * 0.96 + 0.004;
      cA[i] = Math.max(soot * 0.75, scratch * 0.5, lip, hole);
      hgt[i] = lip * (0.45 + 0.25 * petal) - hole * 0.7;
      cRo[i] = 0.78 + (0.3 - 0.78) * Math.max(lip, scratch);
      cEm[i] = 0;
    },
    4,
  );

  // 6 — scorch: radial streaks of soot, embers still glowing in the middle
  flatTile(
    D_SCORCH,
    (i, u, v, x, y) => {
      const r = Math.sqrt(u * u + v * v);
      const th = Math.atan2(v, u);
      const n1 = fa(x + 11, y + 71);
      const n2 = fb(x + 5, y + 5);
      const n3 = fc(x + 50, y + 20);
      const rw = r + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.14;
      const streak = fb((th / TAU + 0.5) * S * 2 + 7, r * 10);
      const body = sstep(1, 0.3, rw);
      const core = sstep(0.85, 0.1, rw);
      cR[i] = 0.15 + (0.028 - 0.15) * core;
      cG[i] = 0.13 + (0.024 - 0.13) * core;
      cB[i] = 0.11 + (0.02 - 0.11) * core;
      cA[i] = body * (0.7 + 0.3 * streak) * (0.85 + 0.15 * n3);
      hgt[i] = (n1 - 0.5) * 0.15;
      cRo[i] = 0.95;
      cEm[i] = clamp01((n3 - 0.66) * 4.5) * sstep(0.55, 0.1, rw) * sstep(0.5, 0.8, n1);
    },
    2,
  );

  jobs.push(() => {
    out.map.needsUpdate = true;
    out.normalMap.needsUpdate = true;
    out.roughnessMap.needsUpdate = true;
  });
  return out;
}

/**
 * Run jobs in order, a few milliseconds at a time, between frames. Resolves
 * when the last one has run. sync runs them all at once.
 */
function runJobs(jobs, sync) {
  let next = 0;
  if (sync) {
    while (next < jobs.length) jobs[next++]();
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const slice = () => {
      const t0 = performance.now();
      while (next < jobs.length && performance.now() - t0 < 6) jobs[next++]();
      if (next < jobs.length) setTimeout(slice, 0);
      else resolve();
    };
    setTimeout(slice, 0);
  });
}

/* ── the particle shader ──────────────────────────────────────────── */

const P_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aAxis;
attribute vec3 aSize;   // half width, half height, ground height
attribute vec4 aColor;  // linear rgb (may be HDR), alpha
attribute vec4 aA;      // rotation, tile + 16 * mode, additive, erosion
attribute vec4 aB;      // erosion softness, lit, glint, ground fade range
attribute vec3 aC;      // near-camera fade distance, self-illumination

uniform float uPixel;   // world size of one pixel at a distance of 1
uniform float uLightScale;
uniform vec3 uLightFloor;

varying vec2 vUv;
varying vec4 vColor;
varying vec4 vMisc;     // erosion, softness, additive, glint
varying vec3 vLight;
varying vec3 vSpec;
varying float vGround;

#include <fog_pars_vertex>

/*
 * Three's own light uniforms, declared here rather than included: the stock
 * chunk is written for fragment shaders. The NUM_* names are substituted by
 * three before compiling, exactly as in its own materials.
 */
uniform vec3 ambientLightColor;
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight { vec3 direction; vec3 skyColor; vec3 groundColor; };
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
#endif
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight { vec3 direction; vec3 color; };
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight { vec3 position; vec3 color; float distance; float decay; };
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight { vec3 position; vec3 direction; vec3 color; float distance; float decay; float coneCos; float penumbraCos; };
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
#endif

float fxFalloff( float d, float cutoff, float decay ) {
	float f = 1.0 / max( pow( d, decay ), 0.01 );
	if ( cutoff > 0.0 ) {
		float k = clamp( 1.0 - pow( d / cutoff, 4.0 ), 0.0, 1.0 );
		f *= k * k;
	}
	return f;
}

// Smoke and spray scatter light from every side, so no N.L: a point light
// counts in full, the moon by a wrap term, and the sky by which way is up.
void fxLighting( vec3 p, vec3 up, out vec3 diffuse, out vec3 direct ) {
	diffuse = ambientLightColor;
	direct = vec3( 0.0 );
	// declared out here: three unrolls these loops into one scope
	vec3 pc;
	vec3 sl;
	float sd;
	float sa;
	#if NUM_HEMI_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
		diffuse += mix( hemisphereLights[ i ].groundColor, hemisphereLights[ i ].skyColor, 0.5 + 0.5 * dot( up, hemisphereLights[ i ].direction ) );
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_DIR_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		diffuse += directionalLights[ i ].color * ( 0.45 + 0.25 * dot( up, directionalLights[ i ].direction ) );
		direct += directionalLights[ i ].color * 0.35;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pc = pointLights[ i ].color * fxFalloff( length( pointLights[ i ].position - p ), pointLights[ i ].distance, pointLights[ i ].decay );
		diffuse += pc * 0.7;
		direct += pc;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		sl = spotLights[ i ].position - p;
		sd = length( sl );
		sa = smoothstep( spotLights[ i ].coneCos, spotLights[ i ].penumbraCos, dot( sl / max( sd, 1e-4 ), spotLights[ i ].direction ) );
		pc = spotLights[ i ].color * ( sa * fxFalloff( sd, spotLights[ i ].distance, spotLights[ i ].decay ) );
		diffuse += pc * 0.7;
		direct += pc;
	}
	#pragma unroll_loop_end
	#endif
	diffuse *= 0.3183099;
	direct *= 0.3183099;
}

void main() {
	float mode = floor( aA.y * 0.0625 + 0.001 );
	float tile = aA.y - mode * 16.0;
	vec2 corner = position.xy;
	vec4 center = viewMatrix * vec4( aPos, 1.0 );
	float alpha = aColor.a;
	vec3 offset;

	if ( mode < 0.5 ) {
		float c = cos( aA.x );
		float s = sin( aA.x );
		vec2 p = corner * aSize.xy;
		offset = vec3( p.x * c - p.y * s, p.x * s + p.y * c, 0.0 );
	} else if ( mode < 1.5 ) {
		vec3 axis = mat3( viewMatrix ) * aAxis;
		float len = length( axis );
		vec3 dir = len > 1e-6 ? axis / len : vec3( 1.0, 0.0, 0.0 );
		vec3 side = cross( dir, center.xyz );
		float sl = length( side );
		side = sl > 1e-6 ? side / sl : vec3( 0.0, 1.0, 0.0 );
		// never thinner than a pixel: a thinner streak shimmers, so it is
		// widened to a pixel and dimmed by the same factor instead
		float w = aSize.x;
		float minW = - center.z * uPixel;
		if ( w < minW ) {
			alpha *= w / minW;
			w = minW;
		}
		offset = dir * ( corner.x * ( len + w ) ) + side * ( corner.y * w );
	} else {
		vec3 n = normalize( aAxis );
		vec3 t = abs( n.y ) < 0.99 ? normalize( cross( vec3( 0.0, 1.0, 0.0 ), n ) ) : vec3( 1.0, 0.0, 0.0 );
		vec3 b = cross( n, t );
		float c = cos( aA.x );
		float s = sin( aA.x );
		offset = mat3( viewMatrix ) * ( ( t * c + b * s ) * ( corner.x * aSize.x ) + ( b * c - t * s ) * ( corner.y * aSize.y ) );
	}

	vec4 mvPosition = center + vec4( offset, 0.0 );
	gl_Position = projectionMatrix * mvPosition;

	// height above the ground of this corner: a puff fades out where it would
	// otherwise be cut off by the floor in a hard line
	float worldY = aPos.y + dot( viewMatrix[ 1 ].xyz, offset );
	vGround = aB.w > 0.0 ? ( worldY - aSize.z ) / aB.w : 1.0;

	if ( aC.x > 0.0 ) alpha *= smoothstep( aC.x * 0.25, aC.x, length( mvPosition.xyz ) );

	float tc = mod( tile, 4.0 );
	float tr = floor( tile * 0.25 + 0.001 );
	vUv = ( vec2( tc, tr ) + ( corner * 0.5 + 0.5 ) * ( 1.0 - 2.0 / 128.0 ) + 1.0 / 128.0 ) * 0.25;

	vLight = vec3( 1.0 );
	vSpec = vec3( 0.0 );
	if ( aB.y > 0.001 ) {
		vec3 diffuse;
		vec3 direct;
		fxLighting( center.xyz, viewMatrix[ 1 ].xyz, diffuse, direct );
		vLight = mix( vec3( 1.0 ), diffuse * uLightScale + uLightFloor + aC.y, aB.y );
		vSpec = direct * ( aB.y * uLightScale );
	}

	vColor = vec4( aColor.rgb, alpha );
	vMisc = vec4( aA.w, aB.x, aA.z, aB.z );

	#include <fog_vertex>
}
`;

const P_FRAG = /* glsl */ `
uniform sampler2D uAtlas;

varying vec2 vUv;
varying vec4 vColor;
varying vec4 vMisc;
varying vec3 vLight;
varying vec3 vSpec;
varying float vGround;

#include <fog_pars_fragment>

void main() {
	vec4 tex = texture2D( uAtlas, vUv );
	float a = tex.a * vColor.a;
	if ( vMisc.x > 0.0 ) a *= smoothstep( vMisc.x, vMisc.x + vMisc.y, tex.b );
	a *= clamp( vGround, 0.0, 1.0 );
	if ( a < 0.002 ) discard;

	vec3 c = vColor.rgb * tex.r * vLight + vSpec * ( vMisc.w * tex.g );

	// premultiplied: the additive share adds light and covers nothing
	float cover = a * ( 1.0 - vMisc.z );
	vec3 glow = c * ( a * vMisc.z );

	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		c = mix( c, fogColor, fogFactor );
		glow *= 1.0 - fogFactor;
	#endif

	// both no-ops inside the composer (a linear HDR target); they matter only
	// when the renderer draws straight to the screen
	#ifdef TONE_MAPPING
		c = toneMapping( c );
		glow = toneMapping( glow );
	#endif
	c = linearToOutputTexel( vec4( c, 1.0 ) ).rgb;
	glow = linearToOutputTexel( vec4( glow, 1.0 ) ).rgb;

	gl_FragColor = vec4( c * cover + glow, cover );
}
`;

/* ── scratch, shared by everything (none of it escapes a call) ────── */

const _d = new THREE.Vector3();
const _r = new THREE.Vector3();
const _n = new THREE.Vector3();
const _t = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, "YXZ");
const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _c = new THREE.Color();
const _v2 = new THREE.Vector2();

/** A unit copy of v into out, or the fallback if v is missing or zero. */
function unitOr(v, fx, fy, fz, out) {
  if (v) {
    const l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    if (l > 1e-6) return out.set(v.x / l, v.y / l, v.z / l);
  }
  return out.set(fx, fy, fz);
}

function randUnit(out) {
  const u = Math.random() * 2 - 1;
  const th = Math.random() * TAU;
  const s = Math.sqrt(1 - u * u);
  return out.set(s * Math.cos(th), u, s * Math.sin(th));
}

/** A random direction within a cone round axis (or round -axis). */
function cone(axis, spread, flip, out) {
  randUnit(out);
  const k = flip ? -1 : 1;
  out.set(axis.x * k + out.x * spread, axis.y * k + out.y * spread, axis.z * k + out.z * spread);
  return out.normalize();
}

/* ── the module ───────────────────────────────────────────────────── */

export function createFx({ scene, camera, renderer, quality = 2, sync = false } = {}) {
  const jobs = []; // texture painting, run in the background (see runJobs)
  let q = Math.max(0, Math.min(3, Math.round(quality)));
  let qMul = Q_MUL[q];
  let pCap = Q_PARTICLES[q];
  let bigCap = Q_BIG[q];
  let smallCap = Q_SMALL[q];

  let frame = 0;
  let lastCam = camera || null;
  let camX = 0;
  let camY = 1.6;
  let camZ = 0;
  let fwdX = 0;
  let fwdY = 0;
  let fwdZ = -1;
  let anyPending = false;
  let dropDecals = 0;

  const fx = {};

  const ground = (x, z) => {
    const g = fx.groundAt;
    if (typeof g === "function") {
      const y = g(x, z);
      return Number.isFinite(y) ? y : 0;
    }
    return 0;
  };

  /* ── particles ───────────────────────────────────────────────── */

  const atlas = paintParticleAtlas(jobs);

  const PX = new Float32Array(MAX_P);
  const PY = new Float32Array(MAX_P);
  const PZ = new Float32Array(MAX_P);
  const VX = new Float32Array(MAX_P);
  const VY = new Float32Array(MAX_P);
  const VZ = new Float32Array(MAX_P);
  const AGE = new Float32Array(MAX_P);
  const LIFE = new Float32Array(MAX_P);
  const SIZE = new Float32Array(MAX_P);
  const SIZE1 = new Float32Array(MAX_P);
  const ROT = new Float32Array(MAX_P);
  const SPIN = new Float32Array(MAX_P);
  const CR = new Float32Array(MAX_P);
  const CG = new Float32Array(MAX_P);
  const CB = new Float32Array(MAX_P);
  const CA = new Float32Array(MAX_P);
  const SEED = new Float32Array(MAX_P);
  const GY = new Float32Array(MAX_P);
  const DRAG = new Float32Array(MAX_P);
  const GRAV = new Float32Array(MAX_P);
  const STR = new Float32Array(MAX_P);
  const A0 = new Float32Array(MAX_P);
  const A1 = new Float32Array(MAX_P);
  const A2 = new Float32Array(MAX_P);
  const A3 = new Float32Array(MAX_P);
  const A4 = new Float32Array(MAX_P);
  const A5 = new Float32Array(MAX_P);
  const KIND = new Uint8Array(MAX_P);
  const TILE = new Uint8Array(MAX_P);
  const FLAG = new Uint8Array(MAX_P);
  const DEPTH = new Float32Array(MAX_P);
  const KEY = new Uint16Array(MAX_P);
  const ORDER = new Int32Array(MAX_P);
  const BINS = 1024;
  const BIN = new Int32Array(BINS);
  const FLOATS = [PX, PY, PZ, VX, VY, VZ, AGE, LIFE, SIZE, SIZE1, ROT, SPIN, CR, CG, CB, CA, SEED, GY, DRAG, GRAV, STR, A0, A1, A2, A3, A4, A5];
  const NF = FLOATS.length;
  let np = 0;
  let victim = 0;
  let depthMin = 0;
  let depthMax = 0;

  const STRIDE = 24;
  const pData = new Float32Array(MAX_P * STRIDE);
  const pBuf = new THREE.InstancedInterleavedBuffer(pData, STRIDE, 1);
  pBuf.setUsage(THREE.DynamicDrawUsage);
  const pRange = { start: 0, count: 0 };

  const pGeo = new THREE.InstancedBufferGeometry();
  pGeo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  pGeo.setIndex([0, 1, 2, 0, 2, 3]);
  pGeo.setAttribute("aPos", new THREE.InterleavedBufferAttribute(pBuf, 3, 0));
  pGeo.setAttribute("aAxis", new THREE.InterleavedBufferAttribute(pBuf, 3, 3));
  pGeo.setAttribute("aSize", new THREE.InterleavedBufferAttribute(pBuf, 3, 6));
  pGeo.setAttribute("aColor", new THREE.InterleavedBufferAttribute(pBuf, 4, 9));
  pGeo.setAttribute("aA", new THREE.InterleavedBufferAttribute(pBuf, 4, 13));
  pGeo.setAttribute("aB", new THREE.InterleavedBufferAttribute(pBuf, 4, 17));
  pGeo.setAttribute("aC", new THREE.InterleavedBufferAttribute(pBuf, 3, 21));
  pGeo.instanceCount = 0;

  const pUniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog]);
  pUniforms.uAtlas = { value: atlas };
  pUniforms.uPixel = { value: 0.0015 };
  // how strongly scene light reaches the particles, and a floor so that
  // smoke on a moonless map is a dark shape rather than nothing
  pUniforms.uLightScale = { value: 1.6 };
  pUniforms.uLightFloor = { value: new THREE.Vector3(0.016, 0.017, 0.02) };

  const pMat = new THREE.ShaderMaterial({
    name: "fx.particles",
    uniforms: pUniforms,
    vertexShader: P_VERT,
    fragmentShader: P_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    fog: true,
    lights: true,
  });

  const pMesh = new THREE.Mesh(pGeo, pMat);
  pMesh.name = "fx.particles";
  pMesh.frustumCulled = false;
  pMesh.renderOrder = 50; // after the decals and anything else see-through
  pMesh.visible = false;
  scene.add(pMesh);

  function spawnP(kind, x, y, z, vx, vy, vz, life, size) {
    let i;
    if (np < pCap) i = np++;
    else {
      // full: recycle a slot rather than drop the newest effect on the floor
      victim = (victim + 7) % np;
      i = victim;
    }
    KIND[i] = kind;
    TILE[i] = DEFAULT_TILE[kind];
    FLAG[i] = 0;
    PX[i] = x;
    PY[i] = y;
    PZ[i] = z;
    VX[i] = vx;
    VY[i] = vy;
    VZ[i] = vz;
    AGE[i] = 0;
    LIFE[i] = life;
    SIZE[i] = size;
    SIZE1[i] = size;
    ROT[i] = Math.random() * TAU;
    SPIN[i] = 0;
    CR[i] = 1;
    CG[i] = 1;
    CB[i] = 1;
    CA[i] = 1;
    SEED[i] = Math.random();
    GY[i] = -1e4;
    DRAG[i] = 0;
    GRAV[i] = 0;
    STR[i] = 0;
    A0[i] = 0;
    A1[i] = 0;
    A2[i] = 0;
    A3[i] = 0;
    A4[i] = 0;
    A5[i] = 0;
    return i;
  }

  function killP(i) {
    const j = --np;
    if (i === j) return;
    for (let k = 0; k < NF; k++) {
      const a = FLOATS[k];
      a[i] = a[j];
    }
    KIND[i] = KIND[j];
    TILE[i] = TILE[j];
    FLAG[i] = FLAG[j];
  }

  const rgb = (i, r, g, b) => {
    CR[i] = r;
    CG[i] = g;
    CB[i] = b;
  };
  const tintBlood = (i, k) => rgb(i, BLOOD_R * k, BLOOD_G * k, BLOOD_B * k);

  function simParticles(dt, e) {
    if (anyPending) {
      _inv.copy(lastCam.matrixWorld).invert();
      anyPending = false;
    }
    const ie = _inv.elements;
    let dmin = Infinity;
    let dmax = -Infinity;
    let i = 0;
    while (i < np) {
      const age = AGE[i] + dt;
      if (age >= LIFE[i]) {
        killP(i);
        continue;
      }
      AGE[i] = age;
      const kind = KIND[i];
      let x = PX[i];
      let y = PY[i];
      let z = PZ[i];

      if (kind === K_TRACER) {
        // VX = path length, VY = speed, VZ = streak length
        const s = age * VY[i];
        const head = s < VX[i] ? s : VX[i];
        const tail = s - VZ[i] > 0 ? s - VZ[i] : 0;
        if (tail >= VX[i]) {
          killP(i);
          continue;
        }
        const mid = (head + tail) * 0.5;
        x = A0[i] + A3[i] * mid;
        y = A1[i] + A4[i] * mid;
        z = A2[i] + A5[i] * mid;
      } else if (FLAG[i] & (F_LOCK_PENDING | F_LOCKED)) {
        if (FLAG[i] & F_LOCK_PENDING) {
          // world -> camera space, once, against this frame's camera
          A0[i] = ie[0] * x + ie[4] * y + ie[8] * z + ie[12];
          A1[i] = ie[1] * x + ie[5] * y + ie[9] * z + ie[13];
          A2[i] = ie[2] * x + ie[6] * y + ie[10] * z + ie[14];
          const dx = VX[i];
          const dy = VY[i];
          const dz = VZ[i];
          A3[i] = ie[0] * dx + ie[4] * dy + ie[8] * dz;
          A4[i] = ie[1] * dx + ie[5] * dy + ie[9] * dz;
          A5[i] = ie[2] * dx + ie[6] * dy + ie[10] * dz;
          FLAG[i] = (FLAG[i] & ~F_LOCK_PENDING) | F_LOCKED;
        }
        const lx = A0[i];
        const ly = A1[i];
        const lz = A2[i];
        x = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
        y = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
        z = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const dx = A3[i];
        const dy = A4[i];
        const dz = A5[i];
        VX[i] = e[0] * dx + e[4] * dy + e[8] * dz;
        VY[i] = e[1] * dx + e[5] * dy + e[9] * dz;
        VZ[i] = e[2] * dx + e[6] * dy + e[10] * dz;
      } else {
        let vx = VX[i];
        let vy = VY[i];
        let vz = VZ[i];
        const drag = DRAG[i];
        if (drag !== 0) {
          const f = 1 / (1 + drag * dt);
          vx *= f;
          vy *= f;
          vz *= f;
        }
        vy -= GRAV[i] * dt;
        if (kind === K_EMBER || kind === K_SMOKE || kind === K_FLAME) {
          // a little turbulence, so nothing rises on rails
          const s = SEED[i] * 40;
          const w = kind === K_EMBER ? 1.8 : kind === K_FLAME ? 0.7 : 0.28;
          vx += Math.sin(age * 3.1 + s) * w * dt;
          vz += Math.cos(age * 2.7 + s * 1.3) * w * dt;
        }
        x += vx * dt;
        y += vy * dt;
        z += vz * dt;

        const gy = GY[i];
        if (y < gy) {
          if (kind === K_DROP) {
            landDrop(i, x, gy, z, vx, vz);
            killP(i);
            continue;
          }
          if (kind === K_SPARK || kind === K_GRIT) {
            y = gy;
            if (vy < -1.2 && !(FLAG[i] & F_BOUNCED)) {
              vy = -vy * (kind === K_SPARK ? 0.34 : 0.22);
              vx *= 0.55;
              vz *= 0.55;
              FLAG[i] |= F_BOUNCED;
            } else {
              vy = 0;
              vx *= kind === K_SPARK ? 0.6 : 0;
              vz *= kind === K_SPARK ? 0.6 : 0;
              if (kind === K_SPARK && LIFE[i] > age + 0.15) LIFE[i] = age + 0.15;
            }
          } else {
            y = gy;
            if (vy < 0) vy = 0;
          }
        }
        VX[i] = vx;
        VY[i] = vy;
        VZ[i] = vz;
        ROT[i] += SPIN[i] * dt;
        // things that fall re-read the ground now and then, in case they
        // drifted over a crate
        if ((kind === K_DROP || kind === K_GRIT) && ((frame + i) & 7) === 0) GY[i] = ground(x, z);
      }
      PX[i] = x;
      PY[i] = y;
      PZ[i] = z;
      const d = (x - camX) * fwdX + (y - camY) * fwdY + (z - camZ) * fwdZ;
      DEPTH[i] = d;
      if (d < dmin) dmin = d;
      if (d > dmax) dmax = d;
      i++;
    }
    depthMin = dmin;
    depthMax = dmax;
  }

  // fire colour for heat h (0..1), times k, left in W (a typed array, so
  // writing it never boxes a number the way a captured let would)
  const W = new Float32Array(3);
  function ramp(h, k) {
    const L = FIRE_RAMP.length;
    let j = 4;
    while (j < L - 4 && h > FIRE_RAMP[j]) j += 4;
    const h0 = FIRE_RAMP[j - 4];
    const f = clamp01((h - h0) / (FIRE_RAMP[j] - h0));
    W[0] = (FIRE_RAMP[j - 3] + (FIRE_RAMP[j + 1] - FIRE_RAMP[j - 3]) * f) * k;
    W[1] = (FIRE_RAMP[j - 2] + (FIRE_RAMP[j + 2] - FIRE_RAMP[j - 2]) * f) * k;
    W[2] = (FIRE_RAMP[j - 1] + (FIRE_RAMP[j + 3] - FIRE_RAMP[j - 1]) * f) * k;
  }

  function writeOne(i, o) {
    const kind = KIND[i];
    const t = AGE[i] / LIFE[i];
    let x = PX[i];
    let y = PY[i];
    let z = PZ[i];
    let ax = 0;
    let ay = 0;
    let az = 0;
    let hx = SIZE[i];
    let hy = SIZE[i];
    let r = CR[i];
    let g = CG[i];
    let b = CB[i];
    let a = CA[i];
    let rot = ROT[i];
    let tile = TILE[i];
    let mode = M_BILL;
    let add = 0;
    let erode = 0;
    let soft = 0.25;
    let lit = 0;
    let glint = 0;
    let gfade = 0;
    let near = 0;
    let own = 0; // self-illumination, so blood still reads as red in the dark

    switch (kind) {
      case K_SPARK: {
        const k = 1 - t;
        const st = STR[i];
        ax = VX[i] * st;
        ay = VY[i] * st;
        az = VZ[i] * st;
        x -= ax;
        y -= ay;
        z -= az;
        mode = M_STRETCH;
        tile = T_STREAK;
        add = 1;
        // cools from yellow-white to a dull red as it dies
        r *= 0.35 + 0.65 * k;
        g *= k * k;
        b *= k * k * k;
        break;
      }
      case K_EMBER: {
        const fl = 0.55 + 0.45 * Math.sin(AGE[i] * 23 + SEED[i] * 50);
        const k = (1 - t) * fl;
        r *= k;
        g *= k * (1 - t * 0.5);
        b *= k * (1 - t);
        hx = hy = SIZE[i] * (0.7 + 0.3 * fl);
        tile = T_EMBER;
        add = 1;
        break;
      }
      case K_FLASH: {
        const k = (1 - t) * (1 - t);
        r *= k;
        g *= k;
        b *= k;
        hx = hy = SIZE[i] * (1 + 0.6 * t);
        add = 1;
        break;
      }
      case K_SHOCK: {
        const e = 1 - (1 - t) * (1 - t) * (1 - t);
        hx = hy = SIZE[i] + (SIZE1[i] - SIZE[i]) * e;
        const k = (1 - t) * (1 - t);
        r *= k;
        g *= k;
        b *= k;
        tile = T_RING;
        add = 1;
        erode = t * 0.6;
        break;
      }
      case K_MUZZLE: {
        const k = t < 0.35 ? 1 : Math.pow(1 - (t - 0.35) / 0.65, 1.5);
        r *= k;
        g *= k;
        b *= k;
        add = 1;
        if (FLAG[i] & F_CONE) {
          // VX..VZ carry the barrel direction
          const half = SIZE1[i] * 0.5 * (0.85 + 0.3 * t);
          ax = VX[i] * half;
          ay = VY[i] * half;
          az = VZ[i] * half;
          x += ax;
          y += ay;
          z += az;
          mode = M_STRETCH;
          tile = T_CONE;
        } else {
          hx = hy = SIZE[i] * (0.85 + 0.35 * t);
          erode = t * 0.45;
          soft = 0.3;
        }
        break;
      }
      case K_TRACER: {
        const s = AGE[i] * VY[i];
        const head = s < VX[i] ? s : VX[i];
        const tail = s - VZ[i] > 0 ? s - VZ[i] : 0;
        const half = (head - tail) * 0.5;
        ax = A3[i] * half;
        ay = A4[i] * half;
        az = A5[i] * half;
        mode = M_STRETCH;
        tile = T_STREAK;
        add = 1;
        near = 2.2;
        // a streak that has arrived shrinks into its end and dims as it goes
        if (s > VX[i]) {
          const k = 1 - (s - VX[i]) / VZ[i];
          r *= k;
          g *= k;
          b *= k;
        }
        break;
      }
      case K_FIRE: {
        const e = 1 - Math.pow(1 - t, 2.2);
        hx = hy = SIZE[i] + (SIZE1[i] - SIZE[i]) * e;
        const heat = clamp01(1 - t * 1.15 - SEED[i] * 0.12);
        ramp(heat, A0[i]);
        /*
         * Hot, it is emission — but mostly alpha-blended, only a third of it
         * additive: a dozen overlapping puffs that all add up go white and
         * lose every bit of shape, where puffs that cover one another keep
         * the billows and the dark folds between them.
         */
        const hot = clamp01((heat - 0.18) * 2.6);
        add = hot * 0.35;
        lit = 1 - hot;
        own = 0.03;
        // burns out into smoke: the colour slots hold the smoke's albedo
        r += (W[0] - r) * hot;
        g += (W[1] - g) * hot;
        b += (W[2] - b) * hot;
        a *= 1 - sstep(0.62, 1, t);
        erode = 0.05 + t * 0.55;
        soft = 0.28;
        gfade = hx * 0.5;
        near = 1.2;
        break;
      }
      case K_ENERGY: {
        const e = 1 - Math.pow(1 - t, 2.5);
        hx = hy = SIZE[i] + (SIZE1[i] - SIZE[i]) * e;
        const k = (1 - t) * (1 - t);
        r *= k;
        g *= k;
        b *= k;
        add = 1;
        erode = 0.05 + t * 0.7;
        soft = 0.22;
        near = 1;
        break;
      }
      case K_FLAME: {
        ramp(0.3 + 0.7 * (1 - t), A0[i]);
        r = W[0];
        g = W[1];
        b = W[2];
        a = sstep(0, 0.12, t) * Math.pow(1 - t, 0.6);
        add = 0.6;
        erode = 0.06 + t * 0.5;
        soft = 0.22;
        if (tile === T_FIRE) {
          // a billow in the body of the fire
          hx = hy = SIZE[i] * (1 + 0.45 * t);
          add = 0.4;
          break;
        }
        // a tongue standing on the world's up axis, tapering as it rises
        const len = SIZE1[i] * (1 - 0.3 * t);
        hx = SIZE[i] * (1 - 0.55 * t);
        ax = VX[i] * 0.06;
        ay = len * 0.5;
        az = VZ[i] * 0.06;
        x += ax;
        y += ay;
        z += az;
        mode = M_STRETCH;
        break;
      }
      case K_GLOW: {
        const k = Math.sin(Math.PI * t);
        r *= k;
        g *= k;
        b *= k;
        add = 1;
        break;
      }
      case K_SMOKE: {
        hx = hy = SIZE[i] + (SIZE1[i] - SIZE[i]) * Math.sqrt(t);
        a *= sstep(0, 0.12, t) * Math.pow(1 - t, 1.3);
        lit = 1;
        own = 0.02;
        erode = 0.04 + t * 0.4;
        soft = 0.35;
        gfade = hx * 0.6;
        near = 1.4;
        break;
      }
      case K_DUST: {
        hx = hy = SIZE[i] + (SIZE1[i] - SIZE[i]) * (1 - Math.pow(1 - t, 3));
        a *= sstep(0, 0.06, t) * Math.pow(1 - t, 1.6);
        lit = 1;
        own = 0.03;
        erode = t * 0.45;
        soft = 0.35;
        gfade = hx * 0.5;
        near = 1;
        break;
      }
      case K_GRIT: {
        const st = 0.012;
        ax = VX[i] * st;
        ay = VY[i] * st;
        az = VZ[i] * st;
        mode = M_STRETCH;
        tile = T_CHIP;
        lit = 1;
        glint = 0.3;
        own = 0.04;
        a *= 1 - sstep(0.75, 1, t);
        break;
      }
      case K_DROP: {
        const st = STR[i];
        ax = VX[i] * st;
        ay = VY[i] * st;
        az = VZ[i] * st;
        x -= ax * 0.6;
        y -= ay * 0.6;
        z -= az * 0.6;
        mode = M_STRETCH;
        tile = T_DROP;
        lit = 1;
        glint = 0.55;
        own = 0.18;
        a *= 1 - sstep(0.85, 1, t);
        break;
      }
      case K_MIST: {
        hx = hy = SIZE[i] + (SIZE1[i] - SIZE[i]) * (1 - (1 - t) * (1 - t));
        a *= Math.pow(1 - t, 1.5);
        lit = 1;
        glint = 0.3;
        own = 0.2;
        erode = t * 0.6;
        soft = 0.3;
        near = 0.6;
        break;
      }
      case K_SPLASH: {
        hx = hy = SIZE[i] + (SIZE1[i] - SIZE[i]) * Math.sqrt(t);
        a *= (1 - t) * (1 - t);
        tile = T_SPLAT;
        lit = 1;
        glint = 0.5;
        own = 0.22;
        erode = t * 0.7;
        soft = 0.25;
        break;
      }
      case K_RING: {
        const e = 1 - (1 - t) * (1 - t) * (1 - t);
        hx = hy = SIZE[i] + (SIZE1[i] - SIZE[i]) * e;
        mode = M_FLAT;
        tile = T_RING;
        ax = 0;
        ay = 1;
        az = 0;
        add = A0[i];
        lit = 1 - add;
        const k = (1 - t) * (1 - t);
        if (add > 0.5) {
          r *= k;
          g *= k;
          b *= k;
        } else a *= k;
        erode = t * 0.5;
        break;
      }
      default:
        break;
    }

    const B = pData;
    B[o] = x;
    B[o + 1] = y;
    B[o + 2] = z;
    B[o + 3] = ax;
    B[o + 4] = ay;
    B[o + 5] = az;
    B[o + 6] = hx;
    B[o + 7] = hy;
    B[o + 8] = GY[i];
    B[o + 9] = r;
    B[o + 10] = g;
    B[o + 11] = b;
    B[o + 12] = a;
    B[o + 13] = rot;
    B[o + 14] = tile + mode * 16;
    B[o + 15] = add;
    B[o + 16] = erode;
    B[o + 17] = soft;
    B[o + 18] = lit;
    B[o + 19] = glint;
    B[o + 20] = gfade;
    B[o + 21] = near;
    B[o + 22] = own;
    B[o + 23] = 0;
  }

  function writeParticles() {
    const n = np;
    if (n === 0) {
      pMesh.visible = false;
      pGeo.instanceCount = 0;
      return;
    }
    // back to front, by a counting sort on quantised depth
    const span = depthMax - depthMin;
    const scale = span > 1e-4 ? (BINS - 1) / span : 0;
    BIN.fill(0);
    for (let i = 0; i < n; i++) {
      const k = ((DEPTH[i] - depthMin) * scale) | 0;
      KEY[i] = k;
      BIN[k]++;
    }
    let acc = 0;
    for (let k = BINS - 1; k >= 0; k--) {
      const c = BIN[k];
      BIN[k] = acc;
      acc += c;
    }
    for (let i = 0; i < n; i++) ORDER[BIN[KEY[i]]++] = i;
    for (let s = 0; s < n; s++) writeOne(ORDER[s], s * STRIDE);

    pRange.start = 0;
    pRange.count = n * STRIDE;
    pBuf.updateRanges.length = 0;
    pBuf.updateRanges.push(pRange);
    pBuf.needsUpdate = true;
    pGeo.instanceCount = n;
    pMesh.visible = true;
  }

  /* ── decals ──────────────────────────────────────────────────── */

  const decalTex = paintDecalAtlas(jobs);
  const aniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 1;
  decalTex.map.anisotropy = Math.min(8, aniso);

  const dGeo = new THREE.PlaneGeometry(1, 1);
  const dAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DECALS * 4), 4);
  dAttr.setUsage(THREE.DynamicDrawUsage);
  dGeo.setAttribute("aDecal", dAttr);

  const dMat = new THREE.MeshStandardMaterial({
    name: "fx.decals",
    map: decalTex.map,
    normalMap: decalTex.normalMap,
    roughnessMap: decalTex.roughnessMap,
    roughness: 1,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  dMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aDecal;\nvarying vec4 vDecal;")
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
        vec2 decalUv = ( uv * ( 1.0 - 2.0 / 256.0 ) + 1.0 / 256.0 + vec2( mod( aDecal.x, 4.0 ), floor( aDecal.x * 0.25 + 0.001 ) ) ) * vec2( 0.25, 0.5 );
        vMapUv = decalUv;
        vNormalMapUv = decalUv;
        vRoughnessMapUv = decalUv;
        vDecal = aDecal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vDecal;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        // blood darkens and loses its gloss as it dries
        diffuseColor.rgb *= mix( 0.62, 1.0, vDecal.z );
        diffuseColor.a *= vDecal.y;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = roughness;
        vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
        roughnessFactor *= texelRoughness.g;
        roughnessFactor = mix( max( roughnessFactor, 0.62 ), roughnessFactor, vDecal.z );
        float decalEmber = texelRoughness.b;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3( 3.2, 0.8, 0.16 ) * ( decalEmber * vDecal.w );`,
      );
  };

  const dMesh = new THREE.InstancedMesh(dGeo, dMat, MAX_DECALS);
  dMesh.name = "fx.decals";
  dMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dMesh.frustumCulled = false;
  dMesh.renderOrder = -5;
  dMesh.castShadow = false;
  dMesh.receiveShadow = true;
  dMesh.count = MAX_DECALS;
  dMesh.visible = false;
  scene.add(dMesh);

  // per slot: position, tangent, bitangent, normal, final size
  const DB = new Float32Array(MAX_DECALS * 14);
  const D_ON = new Uint8Array(MAX_DECALS);
  const D_AGE = new Float32Array(MAX_DECALS);
  const D_GROW = new Float32Array(MAX_DECALS);
  const D_ALPHA = new Float32Array(MAX_DECALS);
  const D_WET = new Float32Array(MAX_DECALS); // 0: not blood (map roughness as is)
  const D_GLOW = new Float32Array(MAX_DECALS);
  const D_TILE = new Uint8Array(MAX_DECALS);
  let bigCursor = 0;
  let smallCursor = 0;
  let decalsLive = 0;
  let dirtyDecals = false;

  const mArr = dMesh.instanceMatrix.array;
  const aArr = dAttr.array;
  for (let k = 0; k < MAX_DECALS; k++) mArr[k * 16 + 15] = 1; // zero scale, parked at the origin

  function writeDecalMatrix(slot, k) {
    const o = slot * 14;
    const m = slot * 16;
    const sx = DB[o + 12] * k;
    const sy = DB[o + 13] * k;
    mArr[m] = DB[o + 3] * sx;
    mArr[m + 1] = DB[o + 4] * sx;
    mArr[m + 2] = DB[o + 5] * sx;
    mArr[m + 3] = 0;
    mArr[m + 4] = DB[o + 6] * sy;
    mArr[m + 5] = DB[o + 7] * sy;
    mArr[m + 6] = DB[o + 8] * sy;
    mArr[m + 7] = 0;
    mArr[m + 8] = DB[o + 9];
    mArr[m + 9] = DB[o + 10];
    mArr[m + 10] = DB[o + 11];
    mArr[m + 11] = 0;
    mArr[m + 12] = DB[o];
    mArr[m + 13] = DB[o + 1];
    mArr[m + 14] = DB[o + 2];
    mArr[m + 15] = 1;
  }

  function parkDecal(slot) {
    const m = slot * 16;
    for (let k = 0; k < 15; k++) mArr[m + k] = 0;
    mArr[m + 15] = 1;
    if (D_ON[slot]) decalsLive--;
    D_ON[slot] = 0;
    aArr[slot * 4 + 1] = 0;
  }

  /*
   * orient: 0 random spin about the normal, 1 "up" on the decal follows world
   * up (walls — drips run down), 2 the decal's x follows (ox, oz) (a droplet
   * stretched along the way it was travelling).
   */
  function placeDecal(big, x, y, z, nx, ny, nz, sx, sy, tile, orient, ox, oz, alpha, wet, glow, grow) {
    let slot;
    if (big) {
      slot = bigCursor;
      bigCursor = (bigCursor + 1) % bigCap;
    } else {
      slot = MAX_BIG + smallCursor;
      smallCursor = (smallCursor + 1) % smallCap;
    }
    _n.set(nx, ny, nz);
    if (orient === 1 && Math.abs(ny) < 0.8) {
      _b.set(-nx * ny, 1 - ny * ny, -nz * ny).normalize(); // world up, flattened onto the wall
      _t.crossVectors(_b, _n);
    } else if (orient === 2 && ox * ox + oz * oz > 1e-6) {
      _t.set(ox, 0, oz);
      _t.addScaledVector(_n, -_t.dot(_n)).normalize();
      _b.crossVectors(_n, _t);
    } else {
      if (Math.abs(ny) < 0.9) _t.set(0, 1, 0);
      else _t.set(1, 0, 0);
      _t.cross(_n).normalize();
      _b.crossVectors(_n, _t);
      const a = Math.random() * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      _r.copy(_t).multiplyScalar(c).addScaledVector(_b, s);
      _b.multiplyScalar(c).addScaledVector(_t, -s);
      _t.copy(_r);
    }
    const o = slot * 14;
    // lifted a hair off the surface as well as polygon-offset: offset alone
    // loses at grazing angles on a big floor
    DB[o] = x + nx * 0.004;
    DB[o + 1] = y + ny * 0.004;
    DB[o + 2] = z + nz * 0.004;
    DB[o + 3] = _t.x;
    DB[o + 4] = _t.y;
    DB[o + 5] = _t.z;
    DB[o + 6] = _b.x;
    DB[o + 7] = _b.y;
    DB[o + 8] = _b.z;
    DB[o + 9] = nx;
    DB[o + 10] = ny;
    DB[o + 11] = nz;
    DB[o + 12] = sx;
    DB[o + 13] = sy;
    if (!D_ON[slot]) decalsLive++;
    D_ON[slot] = 1;
    D_AGE[slot] = 0;
    D_GROW[slot] = grow;
    D_ALPHA[slot] = alpha;
    D_WET[slot] = wet;
    D_GLOW[slot] = glow;
    D_TILE[slot] = tile;
    writeDecalMatrix(slot, grow > 0 ? 0.05 : 1);
    aArr[slot * 4] = tile;
    aArr[slot * 4 + 1] = alpha;
    aArr[slot * 4 + 2] = wet > 0 ? wet : 1;
    aArr[slot * 4 + 3] = glow;
    dirtyDecals = true;
  }

  function updateDecals(dt) {
    if (decalsLive === 0) {
      if (dirtyDecals) {
        dMesh.instanceMatrix.needsUpdate = true;
        dAttr.needsUpdate = true;
        dirtyDecals = false;
      }
      dMesh.visible = false;
      return;
    }
    let matrices = dirtyDecals;
    const end = MAX_BIG + smallCap;
    for (let s = 0; s < end; s++) {
      if (s === bigCap && s < MAX_BIG) s = MAX_BIG; // skip big slots beyond this quality's cap
      if (!D_ON[s]) continue;
      const age = D_AGE[s] + dt;
      D_AGE[s] = age;
      if (age >= DECAL_LIFE + DECAL_FADE) {
        parkDecal(s);
        matrices = true;
        continue;
      }
      const grow = D_GROW[s];
      if (grow > 0 && age - dt < grow) {
        const k = age >= grow ? 1 : 0.05 + 0.95 * (1 - Math.pow(1 - age / grow, 2.4));
        writeDecalMatrix(s, k);
        matrices = true;
      }
      const o = s * 4;
      aArr[o + 1] = D_ALPHA[s] * (age > DECAL_LIFE ? 1 - (age - DECAL_LIFE) / DECAL_FADE : 1);
      if (D_WET[s] > 0) aArr[o + 2] = Math.max(0.3, D_WET[s] - age / 45);
      if (D_GLOW[s] > 0) aArr[o + 3] = D_GLOW[s] * Math.exp(-age * 1.1);
    }
    if (matrices) dMesh.instanceMatrix.needsUpdate = true;
    dAttr.needsUpdate = true;
    dirtyDecals = false;
    dMesh.visible = decalsLive > 0;
  }

  function bloodDecal(x, y, z, n, s) {
    const splat = Math.random() < 0.5 ? D_SPLAT_A : D_SPLAT_B;
    if (n.y > 0.7) {
      if (s >= 0.9) placeDecal(true, x, y, z, n.x, n.y, n.z, s, s, D_POOL, 0, 0, 0, 0.97, 1, 0, 2.6);
      else if (s >= 0.3) placeDecal(true, x, y, z, n.x, n.y, n.z, s, s, splat, 0, 0, 0, 0.95, 1, 0, 0.12);
      else placeDecal(false, x, y, z, n.x, n.y, n.z, s, s, D_DROPS, 0, 0, 0, 0.95, 1, 0, 0);
    } else if (n.y > -0.7 && s >= 0.25) {
      placeDecal(s >= 0.45, x, y, z, n.x, n.y, n.z, s, s * 1.15, D_SMEAR, 1, 0, 0, 0.95, 1, 0, 0.1);
    } else {
      placeDecal(s >= 0.45, x, y, z, n.x, n.y, n.z, s, s, splat, 0, 0, 0, 0.95, 1, 0, 0.08);
    }
  }

  /** A falling droplet has reached the ground: sometimes it leaves a spot. */
  function landDrop(i, x, y, z, vx, vz) {
    if (dropDecals >= DROP_DECALS_PER_FRAME) return;
    const size = SIZE[i];
    const chance = FLAG[i] & F_DRIP ? 0.2 : size > 0.01 ? 0.75 : 0.3;
    if (Math.random() > chance * (q >= 2 ? 1 : 0.6)) return;
    dropDecals++;
    const hs = Math.sqrt(vx * vx + vz * vz);
    const s = (0.05 + size * 9) * rr(0.8, 1.3);
    const stretch = Math.min(2.6, 1 + hs * 0.32);
    placeDecal(false, x, y, z, 0, 1, 0, s * stretch, s, D_DROPS, hs > 0.5 ? 2 : 0, vx, vz, 0.92, 1, 0, 0);
  }

  /* ── bodies: casings and chunks ──────────────────────────────── */

  function makeBodies(cap, geo, mat, coloured, name) {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (coloured) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.visible = false;
    scene.add(mesh);
    const f = () => new Float32Array(cap);
    const B = {
      mesh, cap, limit: cap, n: 0, cursor: 0,
      x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(),
      rx: f(), ry: f(), rz: f(), wx: f(), wy: f(), wz: f(),
      sx: f(), sy: f(), sz: f(), age: f(), life: f(), gy: f(), rad: f(),
      cr: f(), cg: f(), cb: f(),
      kind: new Uint8Array(cap), hops: new Uint8Array(cap), rest: new Uint8Array(cap),
    };
    B.floats = [B.x, B.y, B.z, B.vx, B.vy, B.vz, B.rx, B.ry, B.rz, B.wx, B.wy, B.wz, B.sx, B.sy, B.sz, B.age, B.life, B.gy, B.rad, B.cr, B.cg, B.cb];
    B.bytes = [B.kind, B.hops, B.rest];
    return B;
  }

  const casingGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
  const casingMat = new THREE.MeshStandardMaterial({ name: "fx.casings", color: 0xd8a64a, metalness: 0.35, roughness: 0.3 });
  const casings = makeBodies(MAX_CASINGS, casingGeo, casingMat, false, "fx.casings");

  // a lumpy chunk: an icosahedron with each corner pushed in or out, the
  // shared corners moved together so the faces stay closed
  const chunkGeo = new THREE.IcosahedronGeometry(1, 0);
  {
    const pos = chunkGeo.attributes.position;
    const rnd = mulberry32(99);
    const seen = new Map();
    for (let k = 0; k < pos.count; k++) {
      const key = `${pos.getX(k).toFixed(3)},${pos.getY(k).toFixed(3)},${pos.getZ(k).toFixed(3)}`;
      if (!seen.has(key)) seen.set(key, 0.62 + rnd() * 0.55);
      const s = seen.get(key);
      pos.setXYZ(k, pos.getX(k) * s, pos.getY(k) * s * 0.8, pos.getZ(k) * s);
    }
    chunkGeo.computeVertexNormals();
  }
  const chunkMat = new THREE.MeshStandardMaterial({ name: "fx.chunks", color: 0xffffff, roughness: 0.55, metalness: 0 });
  const chunks = makeBodies(MAX_CHUNKS, chunkGeo, chunkMat, true, "fx.chunks");
  casings.limit = Q_CASINGS[q];
  chunks.limit = Q_CHUNKS[q];

  function spawnBody(B, kind, x, y, z, vx, vy, vz, sx, sy, sz, life) {
    let i;
    if (B.n < B.limit) i = B.n++;
    else {
      i = B.cursor % B.n;
      B.cursor = (B.cursor + 1) % B.n;
    }
    B.kind[i] = kind;
    B.hops[i] = 0;
    B.rest[i] = 0;
    B.x[i] = x;
    B.y[i] = y;
    B.z[i] = z;
    B.vx[i] = vx;
    B.vy[i] = vy;
    B.vz[i] = vz;
    B.rx[i] = Math.random() * TAU;
    B.ry[i] = Math.random() * TAU;
    B.rz[i] = Math.random() * TAU;
    B.wx[i] = rr(-14, 14);
    B.wy[i] = rr(-8, 8);
    B.wz[i] = rr(-14, 14);
    B.sx[i] = sx;
    B.sy[i] = sy;
    B.sz[i] = sz;
    B.age[i] = 0;
    B.life[i] = life;
    B.gy[i] = ground(x, z);
    B.rad[i] = kind === CH_CASING ? sy * 0.5 : Math.min(sx, sy, sz) * 0.7;
    B.cr[i] = 1;
    B.cg[i] = 1;
    B.cb[i] = 1;
    return i;
  }

  function killBody(B, i) {
    const j = --B.n;
    if (i === j) return;
    for (let k = 0; k < B.floats.length; k++) B.floats[k][i] = B.floats[k][j];
    for (let k = 0; k < B.bytes.length; k++) B.bytes[k][i] = B.bytes[k][j];
  }

  function updateBodies(B, dt) {
    const arr = B.mesh.instanceMatrix.array;
    const col = B.mesh.instanceColor ? B.mesh.instanceColor.array : null;
    let i = 0;
    while (i < B.n) {
      const age = B.age[i] + dt;
      if (age >= B.life[i]) {
        killBody(B, i);
        continue;
      }
      B.age[i] = age;
      const kind = B.kind[i];
      if (!B.rest[i]) {
        const f = 1 / (1 + 0.15 * dt);
        B.vx[i] *= f;
        B.vz[i] *= f;
        B.vy[i] -= 9.8 * dt;
        B.x[i] += B.vx[i] * dt;
        B.y[i] += B.vy[i] * dt;
        B.z[i] += B.vz[i] * dt;
        B.rx[i] += B.wx[i] * dt;
        B.ry[i] += B.wy[i] * dt;
        B.rz[i] += B.wz[i] * dt;
        if (((frame + i) & 7) === 0) B.gy[i] = ground(B.x[i], B.z[i]);
        const floor = B.gy[i] + B.rad[i];
        if (B.y[i] < floor) {
          B.y[i] = floor;
          const hops = kind === CH_CASING ? 1 : 2;
          if (B.hops[i] < hops && B.vy[i] < -0.9) {
            // casings bounce once, chunks twice, losing most of it each time
            B.vy[i] = -B.vy[i] * (kind === CH_CASING ? 0.38 : 0.3);
            B.vx[i] *= 0.55;
            B.vz[i] *= 0.55;
            B.wx[i] = rr(-1, 1) * Math.abs(B.wx[i]) * 0.7;
            B.wy[i] *= 0.5;
            B.wz[i] = rr(-1, 1) * Math.abs(B.wz[i]) * 0.7;
            B.hops[i]++;
            if (kind === CH_GIB && B.hops[i] === 1 && dropDecals < DROP_DECALS_PER_FRAME) {
              dropDecals++;
              const s = B.sx[i] * rr(5, 8);
              placeDecal(false, B.x[i], B.gy[i], B.z[i], 0, 1, 0, s, s, D_DROPS, 0, 0, 0, 0.95, 1, 0, 0);
            }
          } else {
            B.rest[i] = 1;
            B.vx[i] = B.vy[i] = B.vz[i] = 0;
            if (kind === CH_CASING) {
              // a casing comes to rest on its side
              B.rx[i] = Math.PI * 0.5;
              B.rz[i] = 0;
              B.y[i] = B.gy[i] + B.sx[i];
            } else {
              B.y[i] = B.gy[i] + B.rad[i] * 0.55;
            }
          }
        }
      }
      // the last moments: shrink and sink rather than pop
      const left = B.life[i] - age;
      const k = left < 0.7 ? left / 0.7 : 1;
      _p.set(B.x[i], B.y[i] - (1 - k) * B.rad[i], B.z[i]);
      _e.set(B.rx[i], B.ry[i], B.rz[i], "YXZ");
      _q.setFromEuler(_e);
      _s.set(B.sx[i] * k, B.sy[i] * k, B.sz[i] * k);
      _m.compose(_p, _q, _s);
      _m.toArray(arr, i * 16);
      if (col) {
        col[i * 3] = B.cr[i];
        col[i * 3 + 1] = B.cg[i];
        col[i * 3 + 2] = B.cb[i];
      }
      i++;
    }
    B.mesh.count = B.n;
    B.mesh.visible = B.n > 0;
    if (B.n > 0) {
      B.mesh.instanceMatrix.needsUpdate = true;
      if (B.mesh.instanceColor) B.mesh.instanceColor.needsUpdate = true;
    }
  }

  function chunk(kind, x, y, z, vx, vy, vz, size, life, r, g, b) {
    let sx = size;
    let sy = size;
    let sz = size;
    if (kind === CH_SPLINTER) {
      sx = size * 0.28;
      sy = size * 0.28;
      sz = size * 1.8;
    }
    const i = spawnBody(chunks, kind, x, y, z, vx, vy, vz, sx * rr(0.8, 1.2), sy * rr(0.8, 1.2), sz * rr(0.8, 1.2), life);
    chunks.cr[i] = r;
    chunks.cg[i] = g;
    chunks.cb[i] = b;
    return i;
  }

  /* ── lights ──────────────────────────────────────────────────── */

  const lights = [];
  for (let k = 0; k < LIGHTS; k++) {
    const L = new THREE.PointLight(0xffffff, 0, 10, 2);
    L.name = `fx.light${k}`;
    L.castShadow = false;
    scene.add(L);
    lights.push({ L, t: 0, life: 0, peak: 0, flicker: 0 });
  }

  function flashLight(x, y, z, hex, peak, distance, life, flicker) {
    let best = lights[0];
    for (let k = 1; k < lights.length; k++) if (lights[k].L.intensity < best.L.intensity) best = lights[k];
    // never steal a light that is still brighter than this one would be
    if (best.L.intensity > peak) return;
    best.L.position.set(x, y, z);
    best.L.color.setHex(hex);
    best.L.distance = distance;
    best.L.intensity = peak;
    best.t = 0;
    best.life = life;
    best.peak = peak;
    best.flicker = flicker;
  }

  function updateLights(dt) {
    for (let k = 0; k < lights.length; k++) {
      const s = lights[k];
      if (s.life <= 0) continue;
      s.t += dt;
      const f = s.t / s.life;
      if (f >= 1) {
        s.life = 0;
        s.L.intensity = 0;
        continue;
      }
      let e = (1 - f) * (1 - f);
      if (s.flicker) e *= 0.78 + 0.22 * Math.sin(s.t * 83 + f * 17) * Math.sin(s.t * 37);
      s.L.intensity = s.peak * e;
    }
  }

  /* ── emitters: fires, pours and smoke columns ────────────────── */

  const fires = [];
  for (let k = 0; k < MAX_FIRES; k++) {
    fires.push({ on: false, gen: 0, x: 0, y: 0, z: 0, size: 1, k: 1, accF: 0, accS: 0, accE: 0, accG: 0 });
  }
  const NOOP_FIRE = Object.freeze({ setIntensity() {}, remove() {} });

  const pours = [];
  for (let k = 0; k < MAX_POURS; k++) pours.push({ on: false, x: 0, y: 0, z: 0, gy: 0, left: 0, rate: 0, acc: 0 });
  let pourCursor = 0;

  const bursts = [];
  for (let k = 0; k < MAX_BURSTS; k++) {
    bursts.push({ on: false, x: 0, y: 0, z: 0, gy: 0, R: 1, t: 0, dur: 0, rate: 0, acc: 0, energy: false, cr: 0, cg: 0, cb: 0 });
  }
  let burstCursor = 0;

  function flame(f) {
    const s = f.size * (0.6 + 0.4 * Math.min(1, f.k));
    const ang = Math.random() * TAU;
    const rad = Math.sqrt(Math.random()) * 0.24 * f.size;
    const centre = 0.6 + 0.4 * (1 - rad / (0.24 * f.size + 1e-6));
    const body = Math.random() < 0.5;
    const i = spawnP(
      K_FLAME,
      f.x + Math.cos(ang) * rad,
      f.y + Math.random() * 0.06 * s,
      f.z + Math.sin(ang) * rad,
      rr(-0.12, 0.12) * s,
      (body ? rr(0.4, 0.9) : rr(0.7, 1.4)) * Math.sqrt(s),
      rr(-0.12, 0.12) * s,
      (body ? rr(0.3, 0.5) : rr(0.4, 0.75)) * Math.pow(s, 0.35),
      (body ? rr(0.18, 0.28) : rr(0.15, 0.22)) * s * centre,
    );
    SIZE1[i] = rr(0.38, 0.7) * s * centre;
    TILE[i] = body ? T_FIRE : T_FLAME;
    ROT[i] = Math.random() * TAU;
    SPIN[i] = rr(-1.5, 1.5);
    A0[i] = Math.min(1.4, f.k) * rr(0.7, 1.05);
    DRAG[i] = 1.4;
    GRAV[i] = -1.6;
  }

  function fireSmoke(f) {
    const s = f.size;
    const i = spawnP(K_SMOKE, f.x + rr(-0.15, 0.15) * s, f.y + rr(0.35, 0.6) * s, f.z + rr(-0.15, 0.15) * s,
      rr(-0.12, 0.12), rr(0.6, 1.1) * Math.sqrt(s), rr(-0.12, 0.12), rr(2.6, 4.2), rr(0.12, 0.2) * s);
    SIZE1[i] = rr(0.7, 1.2) * s;
    TILE[i] = Math.random() < 0.5 ? T_SMOKE : T_SMOKE2;
    const grey = rr(0.08, 0.12);
    rgb(i, grey, grey * 0.96, grey * 0.92);
    CA[i] = rr(0.3, 0.45) * Math.min(1, f.k);
    SPIN[i] = rr(-0.4, 0.4);
    DRAG[i] = 0.5;
    GRAV[i] = -0.12;
    GY[i] = f.y;
  }

  function fireEmber(f) {
    const s = f.size;
    const i = spawnP(K_EMBER, f.x + rr(-0.2, 0.2) * s, f.y + rr(0.1, 0.4) * s, f.z + rr(-0.2, 0.2) * s,
      rr(-0.3, 0.3), rr(0.8, 2.2) * Math.sqrt(s), rr(-0.3, 0.3), rr(1, 2.4), rr(0.012, 0.022));
    rgb(i, 5, 1.6, 0.35);
    DRAG[i] = 0.6;
    GRAV[i] = -0.25;
  }

  function fireGlow(f) {
    const s = f.size;
    const i = spawnP(K_GLOW, f.x, f.y + 0.3 * s, f.z, 0, 0.1, 0, rr(0.22, 0.34), rr(0.55, 0.75) * s);
    TILE[i] = T_GLOW;
    const k = 0.32 * Math.min(1.4, f.k);
    rgb(i, 1.6 * k, 0.55 * k, 0.12 * k);
  }

  function updateFires(dt) {
    for (let n = 0; n < MAX_FIRES; n++) {
      const f = fires[n];
      if (!f.on || f.k <= 0) continue;
      const dx = f.x - camX;
      const dy = f.y - camY;
      const dz = f.z - camZ;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // far away or behind you, a fire needs far fewer particles to look the
      // same — fog hides the first and you cannot see the second
      let lod = dist > 70 ? 0.25 : dist > 35 ? 0.55 : 1;
      if (dist > 4 && dx * fwdX + dy * fwdY + dz * fwdZ < -0.2 * dist) lod *= 0.35;
      const rate = Math.min(1.4, f.k) * qMul * lod;
      const s = f.size;
      f.accF += dt * 38 * s * rate;
      f.accS += dt * 3.4 * s * rate;
      f.accE += dt * 3 * s * rate;
      f.accG += dt * 8 * Math.min(1.4, f.k) * lod;
      while (f.accF >= 1) {
        f.accF -= 1;
        flame(f);
      }
      while (f.accS >= 1) {
        f.accS -= 1;
        fireSmoke(f);
      }
      while (f.accE >= 1) {
        f.accE -= 1;
        fireEmber(f);
      }
      while (f.accG >= 1) {
        f.accG -= 1;
        fireGlow(f);
      }
    }
  }

  function drip(p) {
    const i = spawnP(K_DROP, p.x + rr(-0.025, 0.025), p.y + rr(-0.02, 0.02), p.z + rr(-0.025, 0.025),
      rr(-0.22, 0.22), rr(-0.5, 0.15), rr(-0.22, 0.22), 3, rr(0.0035, 0.008));
    tintBlood(i, rr(0.7, 0.95));
    FLAG[i] = F_DRIP;
    GRAV[i] = 9.8;
    DRAG[i] = 0.2;
    STR[i] = 0.034;
    GY[i] = p.gy;
  }

  function updatePours(dt) {
    for (let k = 0; k < MAX_POURS; k++) {
      const p = pours[k];
      if (!p.on) continue;
      p.acc += p.rate * dt;
      while (p.acc >= 1 && p.left > 0) {
        p.acc -= 1;
        p.left--;
        drip(p);
      }
      if (p.left <= 0) p.on = false;
    }
  }

  function startPour(x, y, z, count, dur) {
    let p = null;
    for (let k = 0; k < MAX_POURS; k++) {
      if (!pours[k].on) {
        p = pours[k];
        break;
      }
    }
    if (!p) {
      p = pours[pourCursor];
      pourCursor = (pourCursor + 1) % MAX_POURS;
    }
    p.on = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.gy = ground(x, z);
    p.left = Math.round(count * 1.6 * qMul) + 2;
    p.rate = p.left / Math.max(0.15, dur);
    p.acc = 1;
    // the pool it makes, spreading as the drips arrive
    const s = Math.min(0.85, 0.12 + count * 0.028);
    if (count >= 3) {
      placeDecal(s >= 0.45, x + rr(-0.05, 0.05), p.gy, z + rr(-0.05, 0.05), 0, 1, 0, s, s,
        s >= 0.45 ? D_POOL : D_DROPS, 0, 0, 0, 0.95, 1, 0, dur + 1.6);
    }
  }

  function smokePuff(b) {
    const R = b.R;
    const i = spawnP(K_SMOKE, b.x + rr(-0.35, 0.35) * R, b.y + rr(0.05, 0.35) * R, b.z + rr(-0.35, 0.35) * R,
      rr(-0.6, 0.6) * Math.sqrt(R * 0.25), rr(1.2, 3.2) * Math.sqrt(R * 0.25), rr(-0.6, 0.6) * Math.sqrt(R * 0.25),
      rr(3.5, 6.5), R * rr(0.2, 0.3));
    SIZE1[i] = R * rr(0.85, 1.45);
    TILE[i] = Math.random() < 0.5 ? T_SMOKE : T_SMOKE2;
    SPIN[i] = rr(-0.35, 0.35);
    DRAG[i] = 0.75;
    GRAV[i] = -0.22;
    GY[i] = b.gy;
    if (b.energy) {
      rgb(i, b.cr * 0.06 + 0.02, b.cg * 0.06 + 0.02, b.cb * 0.06 + 0.02);
      CA[i] = rr(0.2, 0.32);
    } else {
      const grey = rr(0.08, 0.14);
      rgb(i, grey, grey * 0.95, grey * 0.9);
      CA[i] = rr(0.5, 0.72);
    }
  }

  function updateBursts(dt) {
    for (let k = 0; k < MAX_BURSTS; k++) {
      const b = bursts[k];
      if (!b.on) continue;
      b.t += dt;
      b.acc += b.rate * dt;
      while (b.acc >= 1) {
        b.acc -= 1;
        smokePuff(b);
      }
      if (b.t >= b.dur) b.on = false;
    }
  }

  /* ── the public effects ──────────────────────────────────────── */

  function blood(at, dir, count = 8, opts) {
    if (!at) return;
    const head = !!(opts && opts.headshot);
    const c = Math.max(1, +count || 8);
    const m = qMul;
    unitOr(dir, 0, 1, 0, _d);
    const gy = ground(at.x, at.z);
    const big = head ? 1.5 : Math.min(1.6, 0.75 + c / 16);
    let i;

    // the hit: a dense splash where it went in, facing whoever fired
    for (let k = head ? 2 : 1; k > 0; k--) {
      i = spawnP(K_SPLASH, at.x - _d.x * 0.03, at.y - _d.y * 0.03, at.z - _d.z * 0.03,
        -_d.x * 0.4, -_d.y * 0.4 + 0.2, -_d.z * 0.4, rr(0.1, 0.16), rr(0.07, 0.1) * big);
      SIZE1[i] = SIZE[i] * rr(2.2, 2.8);
      tintBlood(i, rr(1, 1.2));
      CA[i] = 0.95;
    }

    /*
     * Mist. The spray that matters most is the one thrown back out of the
     * entry wound, because that side faces the shooter; the exit cloud is
     * bigger, and shows round the silhouette.
     */
    const back = Math.max(1, Math.round((head ? 4 : 3) * Math.max(0.6, m)));
    for (let k = 0; k < back; k++) {
      cone(_d, 0.9, true, _r);
      const sp = rr(0.5, 1.6);
      i = spawnP(K_MIST, at.x, at.y, at.z, _r.x * sp, _r.y * sp + 0.25, _r.z * sp, rr(0.3, 0.6), rr(0.05, 0.08) * big);
      SIZE1[i] = rr(0.25, 0.4) * big;
      TILE[i] = Math.random() < 0.6 ? T_MIST : T_SMOKE;
      DRAG[i] = 4;
      GRAV[i] = 0.3;
      SPIN[i] = rr(-1.5, 1.5);
      tintBlood(i, rr(0.85, 1.1));
      CA[i] = rr(0.75, 0.95);
      GY[i] = gy;
    }
    const exit = Math.max(1, Math.round((head ? 5 : 1 + c / 8) * Math.max(0.6, m)));
    for (let k = 0; k < exit; k++) {
      cone(_d, 0.55, false, _r);
      const sp = rr(1, head ? 3.2 : 2.2);
      i = spawnP(K_MIST, at.x + _d.x * 0.15, at.y + _d.y * 0.15, at.z + _d.z * 0.15,
        _r.x * sp, _r.y * sp + 0.2, _r.z * sp, rr(0.4, head ? 0.95 : 0.7), rr(0.07, 0.11) * big);
      SIZE1[i] = rr(0.35, 0.6) * big;
      TILE[i] = Math.random() < 0.6 ? T_MIST : T_SMOKE;
      DRAG[i] = 3.5;
      GRAV[i] = 0.35;
      SPIN[i] = rr(-1, 1);
      tintBlood(i, rr(0.8, 1));
      CA[i] = rr(0.6, 0.85);
      GY[i] = gy;
    }

    // droplets: out the far side along the shot, fanned wide, and a few back
    const drops = Math.round((c * (head ? 2.6 : 1.7) + 4) * m);
    for (let k = 0; k < drops; k++) {
      const roll = Math.random();
      let sp;
      if (roll < 0.45) {
        cone(_d, head ? 0.7 : 0.5, false, _r);
        sp = rr(2.5, head ? 9 : 7);
      } else if (roll < 0.8) {
        cone(_d, 2.2, false, _r);
        sp = rr(1.5, 4.5);
      } else {
        cone(_d, 0.8, true, _r);
        sp = rr(1, 3.2);
      }
      let sz = rr(0.006, 0.014);
      if (Math.random() < 0.15) {
        // a few heavy drops that arc rather than spray
        sz *= 1.8;
        sp *= 0.6;
      }
      i = spawnP(K_DROP, at.x + rr(-0.03, 0.03), at.y + rr(-0.03, 0.03), at.z + rr(-0.03, 0.03),
        _r.x * sp, _r.y * sp + rr(0.3, 1.5), _r.z * sp, rr(1.2, 2.1), sz);
      tintBlood(i, rr(0.8, 1.15));
      GRAV[i] = 9.8;
      DRAG[i] = 0.35;
      STR[i] = rr(0.004, 0.008);
      GY[i] = gy;
    }

    if (!head && c >= 12) {
      const gibs = Math.round(2 * m);
      for (let k = 0; k < gibs; k++) {
        cone(_d, 1.1, false, _r);
        const sp = rr(1.2, 3.5);
        const tone = rr(0.55, 1);
        chunk(CH_GIB, at.x, at.y, at.z, _r.x * sp, _r.y * sp + rr(1, 2.4), _r.z * sp, rr(0.016, 0.034), rr(5, 8),
          0.24 * tone, 0.02 * tone, 0.016 * tone);
      }
    }
    if (head) {
      // a headshot takes pieces with it, and keeps pouring after
      const gibs = Math.max(2, Math.round(5 * m));
      for (let k = 0; k < gibs; k++) {
        cone(_d, 0.95, false, _r);
        const sp = rr(1.5, 5);
        const tone = rr(0.55, 1);
        chunk(CH_GIB, at.x, at.y, at.z, _r.x * sp, _r.y * sp + rr(1.2, 3), _r.z * sp, rr(0.018, 0.042), rr(5, 8),
          0.24 * tone, 0.02 * tone, 0.016 * tone);
      }
      startPour(at.x, at.y - 0.06, at.z, 7, 0.7);
    }

    // a big spray paints the ground where it comes down
    if (c >= 10 || head) {
      const reach = rr(0.45, 1.25);
      const gx = at.x + _d.x * reach;
      const gz = at.z + _d.z * reach;
      _n.set(0, 1, 0);
      bloodDecal(gx, ground(gx, gz), gz, _n, rr(0.4, 0.75) * (head ? 1.3 : 1));
    }
  }

  function bleed(at, count = 6) {
    if (!at) return;
    const c = Math.max(1, +count || 6);
    startPour(at.x, at.y, at.z, c, 0.22 + c * 0.035);
  }

  function dirt(at, count = 10) {
    if (!at) return;
    const c = Math.max(1, +count || 10);
    const m = qMul;
    const gy = ground(at.x, at.z);
    const big = c > 6;

    const grit = Math.round((c * 2 + 2) * m);
    for (let k = 0; k < grit; k++) {
      const a = Math.random() * TAU;
      const sp = rr(0.6, big ? 3.2 : 1.8);
      const i = spawnP(K_GRIT, at.x + rr(-0.25, 0.25), at.y + rr(0, 0.1), at.z + rr(-0.25, 0.25),
        Math.cos(a) * sp, rr(2.2, big ? 6.5 : 4), Math.sin(a) * sp, rr(0.9, 1.7), rr(0.012, 0.03));
      const k2 = rr(0.6, 1.1);
      rgb(i, 0.16 * k2, 0.11 * k2, 0.065 * k2);
      GRAV[i] = 9.8;
      DRAG[i] = 0.4;
      GY[i] = gy;
    }

    const dust = big ? Math.round((3 + c / 5) * Math.max(0.6, m)) : Math.random() < 0.5 ? 1 : 0;
    for (let k = 0; k < dust; k++) {
      const a = Math.random() * TAU;
      const sp = rr(0.3, 1.1);
      const i = spawnP(K_DUST, at.x + Math.cos(a) * 0.2, gy + rr(0.12, 0.3), at.z + Math.sin(a) * 0.2,
        Math.cos(a) * sp, rr(0.35, 0.9), Math.sin(a) * sp, rr(1.1, 1.9), rr(0.2, 0.3));
      SIZE1[i] = big ? rr(0.8, 1.3) : rr(0.35, 0.55);
      TILE[i] = Math.random() < 0.5 ? T_DUST : T_SMOKE;
      rgb(i, 0.2, 0.15, 0.1);
      CA[i] = rr(0.55, 0.75);
      DRAG[i] = 2.2;
      GRAV[i] = -0.1;
      SPIN[i] = rr(-0.5, 0.5);
      GY[i] = gy;
    }

    if (big) {
      const clods = Math.max(1, Math.round(c * 0.35 * m));
      for (let k = 0; k < clods; k++) {
        const a = Math.random() * TAU;
        const sp = rr(0.5, 2.2);
        const tone = rr(0.7, 1.1);
        chunk(CH_CLOD, at.x + rr(-0.2, 0.2), gy + 0.05, at.z + rr(-0.2, 0.2), Math.cos(a) * sp, rr(2.5, 5.5), Math.sin(a) * sp,
          rr(0.035, 0.075), rr(4, 7), 0.12 * tone, 0.085 * tone, 0.052 * tone);
      }
      if (c >= 10) {
        // the broken ground it came out of: a dark, damp patch
        const s = rr(0.9, 1.3);
        placeDecal(true, at.x, gy, at.z, 0, 1, 0, s, s, D_SCORCH, 0, 0, 0, 0.55, 0, 0, 0.3);
      }
    }
  }

  function impact(at, normal, surface = "stone") {
    if (!at) return;
    unitOr(normal, 0, 1, 0, _n);
    const nx = _n.x;
    const ny = _n.y;
    const nz = _n.z;
    if (surface === "flesh") {
      blood(at, _n, 5);
      return;
    }
    const m = qMul;
    const gy = ground(at.x, at.z);
    // a little off the surface, so nothing starts inside it
    const x = at.x + nx * 0.02;
    const y = at.y + ny * 0.02;
    const z = at.z + nz * 0.02;
    _d.set(nx, ny, nz);

    if (surface === "metal") {
      const sparks = Math.round(rr(7, 13) * m) + 1;
      for (let k = 0; k < sparks; k++) {
        cone(_d, 0.95, false, _r);
        const sp = rr(3.5, 12);
        const i = spawnP(K_SPARK, x, y, z, _r.x * sp, _r.y * sp + 0.6, _r.z * sp, rr(0.15, 0.5), rr(0.004, 0.009));
        rgb(i, 7, 4.2, 1.8);
        GRAV[i] = 9.8;
        DRAG[i] = 0.8;
        STR[i] = rr(0.005, 0.009);
        GY[i] = gy;
      }
      const f = spawnP(K_FLASH, x, y, z, 0, 0, 0, 0.05, rr(0.08, 0.12));
      TILE[f] = T_STAR;
      rgb(f, 6, 4, 2.2);
      placeDecal(false, at.x, at.y, at.z, nx, ny, nz, rr(0.075, 0.1), rr(0.075, 0.1), D_HOLE_METAL, 0, 0, 0, 1, 0, 0, 0);
      const s = spawnP(K_SMOKE, x, y, z, nx * 0.4, ny * 0.4 + 0.2, nz * 0.4, rr(0.8, 1.3), 0.04);
      SIZE1[s] = rr(0.18, 0.28);
      rgb(s, 0.2, 0.2, 0.2);
      CA[s] = 0.25;
      DRAG[s] = 1.5;
      GY[s] = gy;
      return;
    }

    const wood = surface === "wood";
    const soil = surface === "dirt";
    // stone and concrete by default; wood and soil change the colours
    const dr = wood ? 0.16 : soil ? 0.1 : 0.17;
    const dg = wood ? 0.11 : soil ? 0.075 : 0.16;
    const db = wood ? 0.065 : soil ? 0.048 : 0.145;

    const puffs = Math.max(1, Math.round(rr(2, 3.4) * Math.max(0.6, m)));
    for (let k = 0; k < puffs; k++) {
      cone(_d, 0.45, false, _r);
      const sp = rr(0.6, 2.4);
      const i = spawnP(K_DUST, x, y, z, _r.x * sp, _r.y * sp + 0.1, _r.z * sp, rr(0.7, 1.3), rr(0.07, 0.11));
      SIZE1[i] = rr(0.35, 0.6) * (soil ? 1.3 : 1);
      TILE[i] = Math.random() < 0.5 ? T_DUST : T_SMOKE;
      rgb(i, dr * 1.8, dg * 1.8, db * 1.8);
      CA[i] = rr(0.6, 0.85);
      DRAG[i] = 3.2;
      GRAV[i] = 0.05;
      SPIN[i] = rr(-1, 1);
      GY[i] = gy;
    }
    const bits = Math.round(rr(6, 11) * m) + 1;
    for (let k = 0; k < bits; k++) {
      cone(_d, 0.8, false, _r);
      const sp = rr(1.5, soil ? 4 : 6);
      const i = spawnP(K_GRIT, x, y, z, _r.x * sp, _r.y * sp + rr(0.5, 2), _r.z * sp, rr(0.5, 1.1),
        wood ? rr(0.008, 0.014) : rr(0.005, 0.012));
      const k2 = rr(0.7, 1.2);
      rgb(i, dr * k2, dg * k2, db * k2);
      GRAV[i] = 9.8;
      DRAG[i] = 0.5;
      GY[i] = gy;
    }
    if (wood) {
      const n = Math.max(1, Math.round(2 * m));
      for (let k = 0; k < n; k++) {
        cone(_d, 0.8, false, _r);
        const sp = rr(1.5, 4);
        chunk(CH_SPLINTER, x, y, z, _r.x * sp, _r.y * sp + 1.5, _r.z * sp, rr(0.02, 0.035), rr(3, 5), 0.2, 0.13, 0.07);
      }
    }
    if (!wood && !soil && Math.random() < 0.35) {
      // concrete throws the odd dull spark too
      for (let k = 0; k < 2; k++) {
        cone(_d, 0.7, false, _r);
        const sp = rr(3, 7);
        const i = spawnP(K_SPARK, x, y, z, _r.x * sp, _r.y * sp, _r.z * sp, rr(0.08, 0.18), 0.004);
        rgb(i, 4, 2.2, 0.9);
        GRAV[i] = 9.8;
        STR[i] = 0.006;
        GY[i] = gy;
      }
    }
    if (soil) {
      const s = rr(0.16, 0.26);
      placeDecal(false, at.x, at.y, at.z, nx, ny, nz, s, s, D_SCORCH, 0, 0, 0, 0.45, 0, 0, 0);
    } else {
      const s = rr(0.1, 0.14);
      placeDecal(false, at.x, at.y, at.z, nx, ny, nz, s, s, D_HOLE, 0, 0, 0, 1, 0, 0, 0);
    }
  }

  function decal(at, normal, size = 0.5, kind = "blood") {
    if (!at) return;
    unitOr(normal, 0, 1, 0, _n);
    const s = Math.max(0.02, +size || 0.5);
    if (kind === "bullet") {
      placeDecal(false, at.x, at.y, at.z, _n.x, _n.y, _n.z, s, s, D_HOLE, 0, 0, 0, 1, 0, 0, 0);
    } else if (kind === "scorch") {
      placeDecal(s >= 0.5, at.x, at.y, at.z, _n.x, _n.y, _n.z, s, s, D_SCORCH, 0, 0, 0, 0.92, 0, s >= 0.6 ? 0.8 : 0, 0);
    } else {
      bloodDecal(at.x, at.y, at.z, _n, s);
    }
  }

  function muzzle(worldPos, worldDir, scale = 1, colour = 0xffc070) {
    if (!worldPos) return;
    const sc = Math.max(0.2, +scale || 1);
    unitOr(worldDir, 0, 0, -1, _d);
    _c.setHex(colour);
    const cr = _c.r;
    const cg = _c.g;
    const cb = _c.b;
    const x = worldPos.x;
    const y = worldPos.y;
    const z = worldPos.z;
    // your own gun: the flash rides with the camera for its few frames, or it
    // is left behind in the air the moment you strafe
    const dx = x - camX;
    const dy = y - camY;
    const dz = z - camZ;
    const lock = lastCam && dx * dx + dy * dy + dz * dz < 1.6 * 1.6 ? F_LOCK_PENDING : 0;
    if (lock) anyPending = true;
    const life = rr(0.045, 0.06);

    let i = spawnP(K_MUZZLE, x + _d.x * 0.02 * sc, y + _d.y * 0.02 * sc, z + _d.z * 0.02 * sc, _d.x, _d.y, _d.z, life, rr(0.12, 0.17) * sc);
    TILE[i] = Math.random() < 0.5 ? T_STAR : T_STAR2;
    rgb(i, cr * 7, cg * 7, cb * 7);
    FLAG[i] = lock;

    i = spawnP(K_MUZZLE, x + _d.x * 0.03 * sc, y + _d.y * 0.03 * sc, z + _d.z * 0.03 * sc, _d.x, _d.y, _d.z, life * 0.8, rr(0.15, 0.21) * sc);
    TILE[i] = Math.random() < 0.5 ? T_STAR2 : T_STAR;
    rgb(i, cr * 2.6, cg * 2.2, cb * 1.6);
    FLAG[i] = lock;

    i = spawnP(K_MUZZLE, x, y, z, _d.x, _d.y, _d.z, life * 0.9, rr(0.045, 0.06) * sc);
    SIZE1[i] = rr(0.32, 0.5) * sc;
    rgb(i, cr * 5, cg * 5, cb * 5);
    FLAG[i] = lock | F_CONE;

    i = spawnP(K_FLASH, x + _d.x * 0.05 * sc, y + _d.y * 0.05 * sc, z + _d.z * 0.05 * sc, _d.x, _d.y, _d.z, 0.05, 0.17 * sc);
    TILE[i] = T_GLOW;
    rgb(i, cr * 0.9, cg * 0.9, cb * 0.9);
    FLAG[i] = lock;

    // barrel smoke: a wisp or two left hanging in the world
    const wisps = Math.random() < qMul ? 2 : 1;
    for (let k = 0; k < wisps; k++) {
      i = spawnP(K_SMOKE, x + _d.x * 0.08, y + _d.y * 0.08, z + _d.z * 0.08,
        _d.x * rr(0.3, 0.8) + rr(-0.1, 0.1), _d.y * rr(0.3, 0.8) + rr(0.15, 0.35), _d.z * rr(0.3, 0.8) + rr(-0.1, 0.1),
        rr(0.7, 1.2), 0.03 * sc);
      SIZE1[i] = rr(0.14, 0.24) * sc;
      TILE[i] = T_SMOKE;
      rgb(i, 0.32, 0.31, 0.3);
      CA[i] = rr(0.12, 0.2);
      DRAG[i] = 2.5;
      GRAV[i] = -0.15;
      SPIN[i] = rr(-1, 1);
    }

    if (sc >= 1 && Math.random() < 0.5) {
      for (let k = 0; k < 2; k++) {
        cone(_d, 0.25, false, _r);
        const sp = rr(6, 14);
        i = spawnP(K_SPARK, x, y, z, _r.x * sp, _r.y * sp, _r.z * sp, rr(0.05, 0.12), 0.003);
        rgb(i, cr * 6, cg * 5, cb * 4);
        STR[i] = 0.006;
      }
    }

    flashLight(x + _d.x * 0.15, y + _d.y * 0.15, z + _d.z * 0.15, colour, 7 * sc, 9, 0.07, 0);
  }

  function tracer(from, to, colour = 0xffd9a0) {
    if (!from || !to) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.5) return;
    _c.setHex(colour);
    // slower than a real round (which would cross the screen in a frame or
    // two and never be seen) — the streak is for the eye, not the ballistics
    const speed = rr(150, 230);
    const streak = Math.min(len * 0.45, rr(1.6, 3));
    const i = spawnP(K_TRACER, from.x, from.y, from.z, len, speed, streak, (len + streak) / speed + 0.02, rr(0.007, 0.01));
    A0[i] = from.x;
    A1[i] = from.y;
    A2[i] = from.z;
    A3[i] = dx / len;
    A4[i] = dy / len;
    A5[i] = dz / len;
    rgb(i, _c.r * 9, _c.g * 9, _c.b * 9);
  }

  function casing(worldPos, worldVel) {
    if (!worldPos) return;
    const vx = (worldVel ? worldVel.x : 1.5) + rr(-0.3, 0.3);
    const vy = (worldVel ? worldVel.y : 2) + rr(-0.2, 0.4);
    const vz = (worldVel ? worldVel.z : 0) + rr(-0.3, 0.3);
    const i = spawnBody(casings, CH_CASING, worldPos.x, worldPos.y, worldPos.z, vx, vy, vz, 0.0075, rr(0.03, 0.04), 0.0075, rr(10, 14));
    casings.wx[i] = rr(-30, 30);
    casings.wz[i] = rr(-30, 30);
  }

  function explosion(at, radius = 4, colour = null) {
    if (!at) return;
    const R = Math.max(0.5, +radius || 4);
    const m = qMul;
    const gy = ground(at.x, at.z);
    const x = at.x;
    const y = at.y;
    const z = at.z;
    const lowK = Math.sqrt(R / 4);
    const nearGround = y - gy < R * 0.75;
    const energy = colour !== null && colour !== undefined;
    let tr = 1;
    let tg = 0.6;
    let tb = 0.3;
    if (energy) {
      _c.setHex(colour);
      tr = _c.r;
      tg = _c.g;
      tb = _c.b;
    }

    // the flash, and the light that goes with it
    let i = spawnP(K_FLASH, x, y + R * 0.1, z, 0, 0, 0, 0.1, R * 0.4);
    TILE[i] = T_GLOW;
    if (energy) rgb(i, (tr + 0.3) * 2.6, (tg + 0.3) * 2.6, (tb + 0.3) * 2.6);
    else rgb(i, 3, 2, 1.2);
    flashLight(x, y + Math.min(1, R * 0.25), z, energy ? colour : 0xffa050, 12 * lowK * lowK, R * 4 + 4, 0.45, 1);

    if (energy) {
      // plasma, not fire: a crisp core, a wall of it tearing apart, a ring
      i = spawnP(K_ENERGY, x, y, z, 0, 0, 0, 0.28, R * 0.12);
      SIZE1[i] = R * 0.5;
      TILE[i] = T_GLOW;
      rgb(i, (tr + 0.4) * 5, (tg + 0.4) * 5, (tb + 0.4) * 5);
      const n = Math.round(9 * m) + 3;
      for (let k = 0; k < n; k++) {
        randUnit(_r);
        const sp = rr(3, 7) * lowK;
        i = spawnP(K_ENERGY, x + _r.x * R * 0.08, y + _r.y * R * 0.08, z + _r.z * R * 0.08, _r.x * sp, _r.y * sp, _r.z * sp,
          rr(0.3, 0.55), R * rr(0.08, 0.13));
        SIZE1[i] = R * rr(0.28, 0.45);
        TILE[i] = Math.random() < 0.6 ? T_FIRE : T_SMOKE2;
        const k2 = rr(1.4, 2.6);
        rgb(i, tr * k2, tg * k2, tb * k2);
        DRAG[i] = 4.5;
        SPIN[i] = rr(-2, 2);
      }
      i = spawnP(K_SHOCK, x, y, z, 0, 0, 0, 0.3, R * 0.25);
      SIZE1[i] = R * 1.3;
      rgb(i, tr * 3, tg * 3, tb * 3);
    } else {
      /*
       * The fireball: a slow dense heart and faster puffs rolling out of it,
       * burning white to red and going to smoke while still moving — which
       * is what keeps it from reading as a sphere.
       */
      const n = Math.round(14 * m) + 5;
      for (let k = 0; k < n; k++) {
        randUnit(_r);
        if (_r.y < -0.2) _r.y = -_r.y * 0.5;
        const core = k < n * 0.35;
        const sp = (core ? rr(0.6, 2) : rr(2, 5.5)) * lowK;
        i = spawnP(K_FIRE, x + _r.x * R * 0.12, y + Math.abs(_r.y) * R * 0.1, z + _r.z * R * 0.12,
          _r.x * sp, _r.y * sp + rr(0.6, 2), _r.z * sp, rr(0.7, 1.15), R * rr(0.14, 0.22));
        SIZE1[i] = R * (core ? rr(0.35, 0.5) : rr(0.4, 0.62));
        TILE[i] = Math.random() < 0.65 ? T_FIRE : T_SMOKE;
        A0[i] = rr(0.7, 1.1);
        const grey = rr(0.07, 0.12);
        rgb(i, grey, grey * 0.95, grey * 0.9); // the smoke it becomes
        CA[i] = rr(0.8, 0.95);
        DRAG[i] = 3.2;
        GRAV[i] = -2.4;
        SPIN[i] = rr(-1.2, 1.2);
        GY[i] = gy;
      }
    }

    // the column that hangs over it afterwards
    const b = bursts[burstCursor];
    burstCursor = (burstCursor + 1) % MAX_BURSTS;
    b.on = true;
    b.x = x;
    b.y = y;
    b.z = z;
    b.gy = gy;
    b.R = R;
    b.t = 0;
    b.dur = energy ? 0.35 : 1;
    b.rate = (energy ? 8 : 16) * Math.max(0.5, m);
    b.acc = 1;
    b.energy = energy;
    b.cr = tr;
    b.cg = tg;
    b.cb = tb;

    // sparks and burning debris thrown out of it
    const sparks = Math.round(26 * m) + 6;
    for (let k = 0; k < sparks; k++) {
      randUnit(_r);
      _r.y = Math.abs(_r.y) * 0.9 + 0.1;
      _r.normalize();
      const sp = (energy ? rr(7, 18) : rr(5, 15)) * lowK;
      i = spawnP(K_SPARK, x, y + 0.1, z, _r.x * sp, _r.y * sp, _r.z * sp, rr(0.35, energy ? 0.7 : 1.1), rr(0.005, 0.01));
      if (energy) rgb(i, (tr + 0.2) * 4.5, (tg + 0.2) * 4.5, (tb + 0.2) * 4.5);
      else {
        const k2 = rr(0.7, 1.2);
        rgb(i, 6 * k2, 3 * k2, 1 * k2);
      }
      GRAV[i] = energy ? 3 : 9.8;
      DRAG[i] = energy ? 1.4 : 0.55;
      STR[i] = rr(0.006, 0.012);
      GY[i] = gy;
    }
    const embers = Math.round(12 * m);
    for (let k = 0; k < embers; k++) {
      randUnit(_r);
      const sp = rr(0.8, 3) * lowK;
      i = spawnP(K_EMBER, x + _r.x * R * 0.2, y + Math.abs(_r.y) * R * 0.2, z + _r.z * R * 0.2,
        _r.x * sp, Math.abs(_r.y) * sp + 1, _r.z * sp, rr(1.4, 3), rr(0.014, 0.026));
      if (energy) rgb(i, tr * 4, tg * 4, tb * 4);
      else rgb(i, 5, 1.7, 0.35);
      DRAG[i] = 0.9;
      GRAV[i] = -0.3;
    }
    if (!energy) {
      const n = Math.round(8 * m) + 1;
      for (let k = 0; k < n; k++) {
        randUnit(_r);
        _r.y = Math.abs(_r.y) + 0.3;
        _r.normalize();
        const sp = rr(4, 11) * lowK;
        const tone = rr(0.4, 1);
        chunk(CH_DEBRIS, x, y + 0.1, z, _r.x * sp, _r.y * sp, _r.z * sp, rr(0.03, 0.08), rr(5, 8), 0.05 * tone, 0.045 * tone, 0.04 * tone);
      }
    }

    if (nearGround) {
      // on the ground: a shockwave, a ring of dust pushed out, a scorch mark
      i = spawnP(K_RING, x, gy + 0.06, z, 0, 0, 0, 0.34, R * 0.2);
      SIZE1[i] = R * 1.6;
      A0[i] = 1;
      if (energy) rgb(i, tr * 2.2, tg * 2.2, tb * 2.2);
      else rgb(i, 1, 0.55, 0.28);
      ROT[i] = Math.random() * TAU;

      const dust = Math.round(14 * Math.max(0.5, m));
      for (let k = 0; k < dust; k++) {
        const a = (k / dust) * TAU + rr(-0.2, 0.2);
        const sp = rr(5, 10) * lowK;
        i = spawnP(K_DUST, x + Math.cos(a) * R * 0.15, gy + rr(0.15, 0.35) * lowK, z + Math.sin(a) * R * 0.15,
          Math.cos(a) * sp, rr(0.2, 0.8), Math.sin(a) * sp, rr(1.2, 2.2), R * rr(0.1, 0.16));
        SIZE1[i] = R * rr(0.35, 0.55);
        TILE[i] = Math.random() < 0.5 ? T_DUST : T_SMOKE;
        rgb(i, 0.17, 0.155, 0.13);
        CA[i] = rr(0.35, 0.5);
        DRAG[i] = 3;
        GRAV[i] = -0.12;
        SPIN[i] = rr(-0.6, 0.6);
        GY[i] = gy;
      }
      const s = R * rr(0.85, 1.05) * (energy ? 0.75 : 1);
      placeDecal(true, x, gy, z, 0, 1, 0, s, s, D_SCORCH, 0, 0, 0, energy ? 0.7 : 0.95, 0, energy ? 0 : 1, 0.15);
    }
  }

  function addFire(at, size = 1) {
    if (!at) return NOOP_FIRE;
    let f = null;
    for (let k = 0; k < MAX_FIRES; k++) {
      if (!fires[k].on) {
        f = fires[k];
        break;
      }
    }
    if (!f) return NOOP_FIRE;
    f.on = true;
    f.gen++;
    f.x = at.x;
    f.y = at.y;
    f.z = at.z;
    f.size = Math.max(0.2, +size || 1);
    f.k = 1;
    f.accF = Math.random();
    f.accS = Math.random();
    f.accE = Math.random();
    f.accG = Math.random();
    const gen = f.gen;
    return {
      setIntensity(k) {
        if (f.gen === gen) f.k = Math.max(0, +k || 0);
      },
      remove() {
        if (f.gen === gen) {
          f.on = false;
          f.gen++;
        }
      },
    };
  }

  /* ── the frame ───────────────────────────────────────────────── */

  function update(dt, cam) {
    dt = +dt;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    cam = cam || lastCam;
    if (!cam) return;
    lastCam = cam;
    frame++;
    dropDecals = 0;

    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    camX = e[12];
    camY = e[13];
    camZ = e[14];
    const fl = Math.sqrt(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]) || 1;
    fwdX = -e[8] / fl;
    fwdY = -e[9] / fl;
    fwdZ = -e[10] / fl;
    if (cam.isPerspectiveCamera && renderer) {
      renderer.getDrawingBufferSize(_v2);
      pUniforms.uPixel.value = (2 * Math.tan(cam.fov * 0.5 * DEG)) / ((cam.zoom || 1) * Math.max(1, _v2.y));
    }

    updateFires(dt);
    updatePours(dt);
    updateBursts(dt);
    simParticles(dt, e);
    writeParticles();
    updateBodies(casings, dt);
    updateBodies(chunks, dt);
    updateDecals(dt);
    updateLights(dt);
  }

  function setQuality(level) {
    q = Math.max(0, Math.min(3, Math.round(+level || 0)));
    qMul = Q_MUL[q];
    pCap = Q_PARTICLES[q];
    if (np > pCap) np = pCap;
    victim = 0;
    const nb = Q_BIG[q];
    const ns = Q_SMALL[q];
    for (let s = nb; s < MAX_BIG; s++) if (D_ON[s]) parkDecal(s);
    for (let s = ns; s < MAX_SMALL; s++) if (D_ON[MAX_BIG + s]) parkDecal(MAX_BIG + s);
    bigCap = nb;
    smallCap = ns;
    bigCursor %= bigCap;
    smallCursor %= smallCap;
    dirtyDecals = true;
    casings.limit = Q_CASINGS[q];
    chunks.limit = Q_CHUNKS[q];
    if (casings.n > casings.limit) casings.n = casings.limit;
    if (chunks.n > chunks.limit) chunks.n = chunks.limit;
  }

  function clear() {
    np = 0;
    pGeo.instanceCount = 0;
    pMesh.visible = false;
    casings.n = 0;
    chunks.n = 0;
    casings.mesh.count = 0;
    chunks.mesh.count = 0;
    casings.mesh.visible = false;
    chunks.mesh.visible = false;
    for (let s = 0; s < MAX_DECALS; s++) parkDecal(s);
    decalsLive = 0;
    bigCursor = 0;
    smallCursor = 0;
    dirtyDecals = true;
    dMesh.visible = false;
    for (let k = 0; k < MAX_FIRES; k++) {
      // the map that owned these is gone; a stale handle must not revive one
      fires[k].on = false;
      fires[k].gen++;
    }
    for (let k = 0; k < MAX_POURS; k++) pours[k].on = false;
    for (let k = 0; k < MAX_BURSTS; k++) bursts[k].on = false;
    for (let k = 0; k < lights.length; k++) {
      lights[k].life = 0;
      lights[k].L.intensity = 0;
    }
  }

  function dispose() {
    clear();
    for (const o of [pMesh, dMesh, casings.mesh, chunks.mesh]) scene.remove(o);
    for (const l of lights) scene.remove(l.L);
    pGeo.dispose();
    pMat.dispose();
    atlas.dispose();
    dGeo.dispose();
    dMat.dispose();
    decalTex.map.dispose();
    decalTex.normalMap.dispose();
    decalTex.roughnessMap.dispose();
    casingGeo.dispose();
    casingMat.dispose();
    chunkGeo.dispose();
    chunkMat.dispose();
    casings.mesh.dispose();
    chunks.mesh.dispose();
  }

  /** Counts, for a debug readout. Allocates; not for every frame. */
  function stats() {
    let f = 0;
    for (let k = 0; k < MAX_FIRES; k++) if (fires[k].on) f++;
    return { particles: np, particleCap: pCap, decals: decalsLive, casings: casings.n, chunks: chunks.n, fires: f, quality: q };
  }

  Object.assign(fx, {
    blood, bleed, dirt, impact, decal, muzzle, tracer, casing, explosion, addFire,
    update, setQuality, clear, dispose, stats,
    /** Resolves once both atlases are painted; until then effects are invisible. */
    ready: runJobs(jobs, sync),
    /** Optional hook: (x, z) => height of whatever is underfoot there. */
    groundAt: null,
    /** The particle material's light response, for tuning per map. */
    uniforms: pUniforms,
  });
  return fx;
}
