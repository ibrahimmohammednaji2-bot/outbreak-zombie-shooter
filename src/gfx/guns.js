/*
 * Procedural first-person weapons, and the arms that hold them.
 *
 * Nothing here is an asset file. Every gun is built at startup from 2D side
 * profiles extruded with a machined chamfer (receivers, slides, grips, stocks,
 * magazines), lathes (barrels, muzzle devices, scopes), small boxes and
 * cylinders, then merged so each static material is ONE draw call. The parts
 * that move — magazine, slide or bolt, pump, cylinder, charging handle — stay
 * separate so they can be animated. Textures are tiny tileable data textures
 * generated once (parkerized grain, brushed streaks, polymer stipple,
 * knurling, walnut, fabric, skin) and shared by every gun.
 *
 * Conventions, for every model:
 *   origin   on the bore axis, directly above the trigger
 *   axes     barrel along -Z, +Y up, +X to the shooter's right
 *   units    metres. The rig inside `group` is scaled up from life by
 *            `model.scale` (1.1 - 1.5), the way viewmodels always are, so a
 *            carbine fills the frame the way the old boxes did. The arms are
 *            scaled by the same amount so a hand still fits a grip.
 *   sightY   height of the line of sight above the origin, in group units:
 *            put the group at y = -sightY and the sights sit on the crosshair.
 *
 * In recipes a position is written (x, y, f) where f = -z, "metres forward of
 * the trigger" — it keeps the side profiles, which are drawn muzzle-right,
 * the same sign as everything else.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const PI = Math.PI;
const TAU = PI * 2;
const DEG = PI / 180;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (v) => {
  v = clamp01(v);
  return v * v * (3 - 2 * v);
};
/** eased 0 → 1 across [a, b] */
const span = (t, a, b) => ease((t - a) / (b - a));
/** up across [a, b], held, down across [c, d] */
const hold = (t, a, b, c, d) => span(t, a, b) * (1 - span(t, c, d));
const mix = (a, b, t) => a + (b - a) * t;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/* ══ textures ════════════════════════════════════════════════════════════ */

const TS = 128;

/** Tileable value noise on a px × py lattice; sample with (u·px, v·py). */
function lattice(px, py, rand) {
  const g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % px) + px) % px, y0 = ((yi % py) + py) % py;
    const x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
    const a = g[y0 * px + x0], b = g[y0 * px + x1], c = g[y1 * px + x0], d = g[y1 * px + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

function field(fn) {
  const h = new Float32Array(TS * TS);
  for (let y = 0, i = 0; y < TS; y++) for (let x = 0; x < TS; x++, i++) h[i] = fn(x / TS, y / TS);
  return h;
}

function dataTex(data, srgb) {
  const t = new THREE.DataTexture(data, TS, TS, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** A height field to a tangent-space normal map (OpenGL convention, +Y up). */
function normalTex(h, k) {
  const d = new Uint8Array(TS * TS * 4);
  for (let y = 0; y < TS; y++) {
    for (let x = 0; x < TS; x++) {
      const l = h[y * TS + ((x + TS - 1) % TS)], r = h[y * TS + ((x + 1) % TS)];
      const dn = h[((y + TS - 1) % TS) * TS + x], up = h[((y + 1) % TS) * TS + x];
      const nx = (l - r) * k, ny = (dn - up) * k;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * TS + x) * 4;
      d[i] = (nx * il * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * il * 0.5 + 0.5) * 255;
      d[i + 2] = (il * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  return dataTex(d, false);
}

/** G = roughness factor, B = metalness factor (three reads them from there). */
function roughTex(fn) {
  const d = new Uint8Array(TS * TS * 4);
  for (let y = 0, i = 0; y < TS; y++) {
    for (let x = 0; x < TS; x++, i += 4) {
      const g = clamp01(fn(x / TS, y / TS));
      d[i] = 255;
      d[i + 1] = g * 255;
      d[i + 2] = 255;
      d[i + 3] = 255;
    }
  }
  return dataTex(d, false);
}

let TEX = null;
function textures() {
  if (TEX) return TEX;
  const r = rng(90210);
  const n64 = lattice(64, 64, r), n32 = lattice(32, 32, r), n16 = lattice(16, 16, r);
  const n8 = lattice(8, 8, r), n4 = lattice(4, 4, r);
  const s4x64 = lattice(4, 64, r), s2x32 = lattice(2, 32, r), s3x10 = lattice(3, 10, r);
  const s4x96 = lattice(4, 96, r), s1x16 = lattice(1, 16, r);
  const tri = (t) => Math.abs(t - Math.floor(t) - 0.5) * 2;

  // bead-blasted / parkerized grain
  const grain = field((u, v) => 0.5 * n64(u * 64, v * 64) + 0.32 * n32(u * 32, v * 32) + 0.18 * n16(u * 16, v * 16));
  // brushed: streaks running along u, which the projection lays along the bore
  const brush = field((u, v) => 0.62 * s4x64(u * 4, v * 64) + 0.26 * s2x32(u * 2, v * 32) + 0.12 * n64(u * 64, v * 64));
  // polymer stipple: a field of small soft bumps
  const stip = new Float32Array(TS * TS);
  for (let i = 0; i < 760; i++) {
    const cx = Math.floor(r() * TS), cy = Math.floor(r() * TS);
    const rad = 1.0 + r() * 1.5, a = 0.45 + r() * 0.55, R = Math.ceil(rad * 2);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        stip[((cy + dy + TS) % TS) * TS + ((cx + dx + TS) % TS)] += a * Math.exp(-(dx * dx + dy * dy) / (rad * rad));
      }
    }
  }
  // diamond knurl: pyramids between two crossing sets of grooves
  const knurl = field((u, v) => Math.min(1 - tri(u * 12 + v * 12), 1 - tri(u * 12 - v * 12)));
  // fabric: a plain weave plus slubs
  const fab = field((u, v) => {
    const a = Math.sin(u * TAU * 32), b = Math.sin(v * TAU * 32);
    const weave = (Math.sin(u * TAU * 16 + (b > 0 ? 0 : PI)) * 0.5 + 0.5) * 0.6 + a * b * 0.2;
    return weave + 0.35 * n16(u * 16, v * 16);
  });
  const leather = field((u, v) => 0.45 * n32(u * 32, v * 32) + 0.3 * n16(u * 16, v * 16) + 0.25 * Math.abs(n8(u * 8, v * 8) - 0.5) * 2);
  const skin = field((u, v) => 0.6 * n64(u * 64, v * 64) + 0.4 * n32(u * 32, v * 32));

  // walnut: grain lines along u, pores drawn out along them
  const wc = new Uint8Array(TS * TS * 4), wh = new Float32Array(TS * TS), wr = new Uint8Array(TS * TS * 4);
  for (let y = 0, i = 0; y < TS; y++) {
    for (let x = 0; x < TS; x++, i++) {
      const u = x / TS, v = y / TS;
      const t = v * 7 + s3x10(u * 3, v * 10) * 1.7 + s1x16(u, v * 16) * 0.35;
      const ring = Math.pow(0.5 + 0.5 * Math.sin(t * TAU), 5);
      const pore = s4x96(u * 4, v * 96);
      const dark = clamp01(0.5 * ring + (pore > 0.7 ? (pore - 0.7) * 2.2 : 0) + 0.18 * n8(u * 8, v * 8));
      wc[i * 4] = mix(0.42, 0.16, dark) * 255;
      wc[i * 4 + 1] = mix(0.23, 0.08, dark) * 255;
      wc[i * 4 + 2] = mix(0.12, 0.035, dark) * 255;
      wc[i * 4 + 3] = 255;
      wh[i] = -dark * 0.6 - (pore > 0.72 ? 0.5 : 0);
      wr[i * 4] = 255;
      wr[i * 4 + 1] = (0.82 + 0.18 * (pore > 0.7 ? 1 : 0)) * 255;
      wr[i * 4 + 2] = 255;
      wr[i * 4 + 3] = 255;
    }
  }

  TEX = {
    grainN: normalTex(grain, 2.4),
    brushN: normalTex(brush, 3.0),
    stipN: normalTex(stip, 1.6),
    knurlN: normalTex(knurl, 5.0),
    fabricN: normalTex(fab, 2.2),
    leatherN: normalTex(leather, 2.6),
    skinN: normalTex(skin, 1.2),
    woodC: dataTex(wc, true),
    woodN: normalTex(wh, 1.4),
    woodR: dataTex(wr, false),
    grimeR: roughTex((u, v) => 0.8 + 0.15 * n8(u * 8, v * 8) + 0.05 * n64(u * 64, v * 64) - 0.06 * n4(u * 4, v * 4)),
  };
  return TEX;
}

/* ══ materials ═══════════════════════════════════════════════════════════ */

let MATS = null;
const rep = (t, u, v = u) => {
  const c = t.clone();
  c.repeat.set(u, v);
  c.needsUpdate = true;
  return c;
};
const nscale = (s) => new THREE.Vector2(s, s);
const std = (p) => new THREE.MeshStandardMaterial(p);
const phys = (p) => new THREE.MeshPhysicalMaterial(p);

/** Shared by every gun, so a hundred-odd parts cost a couple of dozen programs. */
function mats() {
  if (MATS) return MATS;
  const T = textures();
  const grainN = rep(T.grainN, 26), grime = rep(T.grimeR, 5);
  const stip = rep(T.stipN, 46);
  const glow = (c, i) => std({ color: 0x0b0b0b, roughness: 0.35, metalness: 0, emissive: c, emissiveIntensity: i });
  const poly = (color, rough = 0.66) =>
    std({ color, metalness: 0, roughness: rough, normalMap: stip, normalScale: nscale(0.3) });
  MATS = {
    // parkerized / black-oxide steel: barrels, slides, small parts
    steel: std({ color: 0x45494f, metalness: 0.5, roughness: 0.52, normalMap: grainN, normalScale: nscale(0.45), roughnessMap: grime }),
    // polished bluing: revolvers, shotgun receivers, the side-by-side
    blued: std({ color: 0x313844, metalness: 0.9, roughness: 0.32, normalMap: rep(T.brushN, 34), normalScale: nscale(0.07), roughnessMap: grime }),
    // hard-anodized aluminium: AR receivers, rails, scopes
    alu: std({ color: 0x34373c, metalness: 0.32, roughness: 0.5, normalMap: rep(T.grainN, 40), normalScale: nscale(0.3), roughnessMap: grime }),
    aluFDE: std({ color: 0x8c7656, metalness: 0.2, roughness: 0.58, normalMap: rep(T.grainN, 40), normalScale: nscale(0.3), roughnessMap: grime }),
    // bare machined steel: bolt faces, carriers, extractors
    bright: std({ color: 0x8e939a, metalness: 1, roughness: 0.34, normalMap: rep(T.brushN, 30), normalScale: nscale(0.2) }),
    chrome: std({ color: 0xe6eaf0, metalness: 1, roughness: 0.1, normalMap: rep(T.brushN, 6), normalScale: nscale(0.05) }),
    brass: std({ color: 0xc9a04a, metalness: 1, roughness: 0.3 }),
    poly: poly(0x1c1d20),
    polyFDE: poly(0x8b7454, 0.7),
    polyOD: poly(0x4c5236, 0.7),
    polyGrey: poly(0x4e5258, 0.62),
    polySmoke: std({ color: 0x2c2a26, metalness: 0, roughness: 0.3 }), // translucent-looking magazine plastic
    rubber: std({ color: 0x121315, metalness: 0, roughness: 0.92, normalMap: rep(T.stipN, 60), normalScale: nscale(0.35) }),
    knurl: std({ color: 0x2b2e33, metalness: 0.7, roughness: 0.48, normalMap: rep(T.knurlN, 70), normalScale: nscale(0.9) }),
    wood: phys({
      color: 0xffffff, map: rep(T.woodC, 3.5, 9), roughness: 0.6, roughnessMap: rep(T.woodR, 3.5, 9),
      normalMap: rep(T.woodN, 3.5, 9), normalScale: nscale(0.35), clearcoat: 0.35, clearcoatRoughness: 0.4,
    }),
    // the RPG's laminated birch, varnished orange-brown
    woodRed: phys({
      color: 0xf0a070, map: rep(T.woodC, 5, 6), roughness: 0.5, normalMap: rep(T.woodN, 5, 6),
      normalScale: nscale(0.25), clearcoat: 0.5, clearcoatRoughness: 0.3,
    }),
    leather: std({ color: 0x3b2a1f, metalness: 0, roughness: 0.78, normalMap: rep(T.leatherN, 40), normalScale: nscale(0.7) }),
    black: std({ color: 0x040404, metalness: 0, roughness: 0.9 }),
    olive: std({ color: 0x4b5632, metalness: 0.25, roughness: 0.58, normalMap: grainN, normalScale: nscale(0.3) }),
    hull: std({ color: 0x9a1e18, metalness: 0, roughness: 0.42 }),
    // see-through optics: tinted, glossy, and they let the world through at ADS
    glass: phys({
      color: 0x9fc0d6, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.2, depthWrite: false,
      iridescence: 0.9, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 520], envMapIntensity: 2.4,
    }),
    lens: phys({
      color: 0x34506a, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.42, depthWrite: false,
      iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [240, 680], envMapIntensity: 3,
    }),
    dot: glow(0xff2a1a, 7),
    tritium: glow(0x63ff74, 2.6),
    gGreen: glow(0x5dff8a, 3),
    gPurple: glow(0xb86bff, 3.2),
    gCyan: glow(0x5fe8ff, 3),
    gOrange: glow(0xff8a2a, 3.4),
  };
  for (const k of ["gGreen", "gPurple", "gCyan", "gOrange"]) MATS[k].userData.base = MATS[k].emissiveIntensity;
  return MATS;
}

/* ══ the knife's blood ═══════════════════════════════════════════════════ */

/*
 * One uniform drives every blade material. The mask is procedural and lives
 * in the blade's own object space, so it rides with the knife instead of
 * swimming across it: fbm noise stretched along the blade, biased by a
 * per-vertex (edge, tip) weight so the edge and point stain first and worst,
 * plus a per-material bias so the fuller holds blood in its groove.
 */
const BLOOD = { value: 0 };
const BLOOD_NOISE = /* glsl */ `
float bHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float bNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bHash(i), bHash(i + vec3(1, 0, 0)), f.x), mix(bHash(i + vec3(0, 1, 0)), bHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(bHash(i + vec3(0, 0, 1)), bHash(i + vec3(1, 0, 1)), f.x), mix(bHash(i + vec3(0, 1, 1)), bHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float bFbm(vec3 p) { return bNoise(p) * 0.5 + bNoise(p * 2.07 + 7.1) * 0.3 + bNoise(p * 4.13 + 3.7) * 0.2; }
`;

function bloodify(mat, zone) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBlood = BLOOD;
    sh.uniforms.uZone = { value: zone };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aBlood;\nvarying vec2 vBl;\nvarying vec3 vBp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBl = aBlood;\nvBp = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform float uBlood;\nuniform float uZone;\nvarying vec2 vBl;\nvarying vec3 vBp;\n${BLOOD_NOISE}`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        /* glsl */ `#include <metalnessmap_fragment>
        // region: 0 on the clean flat near the guard, ~1 at the edge and the point
        float bRegion = 0.42 * vBl.x + 0.7 * vBl.y * vBl.y + uZone;
        float bN = bFbm(vBp * vec3(150.0, 150.0, 34.0));
        float bDrip = bNoise(vBp * vec3(40.0, 900.0, 9.0));
        float bCov = uBlood * (0.5 + bRegion) + uBlood * uBlood * uBlood * 0.7;
        float bMask = smoothstep(1.0 - bCov, 1.0 - bCov + 0.16, bN * 0.78 + bRegion * 0.22 + bDrip * 0.12 * vBl.x);
        bMask *= step(0.001, uBlood);
        vec3 bCol = mix(vec3(0.26, 0.012, 0.01), vec3(0.085, 0.004, 0.003), smoothstep(0.25, 1.0, uBlood) * (0.4 + 0.6 * bN));
        diffuseColor.rgb = mix(diffuseColor.rgb, bCol, bMask);
        metalnessFactor = mix(metalnessFactor, 0.04, bMask);
        roughnessFactor = mix(roughnessFactor, mix(0.38, 0.66, uBlood), bMask);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * (1.0 - bMask * 0.85);"),
      );
  };
  mat.customProgramCacheKey = () => `knife-blood-${zone}`;
  return mat;
}

let KNIFE_MATS = null;
function knifeMats() {
  if (KNIFE_MATS) return KNIFE_MATS;
  const T = textures();
  KNIFE_MATS = {
    kBlade: bloodify(std({ color: 0x9399a2, metalness: 0.95, roughness: 0.3, normalMap: rep(T.brushN, 30, 60), normalScale: nscale(0.1) }), 0),
    kEdge: bloodify(std({ color: 0xdfe3e8, metalness: 1, roughness: 0.12, normalMap: rep(T.brushN, 40, 60), normalScale: nscale(0.12) }), 0.45),
    kFuller: bloodify(std({ color: 0x8a9099, metalness: 0.95, roughness: 0.24, normalMap: rep(T.brushN, 30), normalScale: nscale(0.15) }), 0.38),
  };
  return KNIFE_MATS;
}

/* ══ geometry ════════════════════════════════════════════════════════════ */

const KEEP = new Set(["position", "normal", "uv"]);

/** Non-indexed, position/normal/uv only (plus anything the caller asked to keep). */
function clean(g) {
  const keep = g.userData.keep;
  // always hand back a plain BufferGeometry: cloning an ExtrudeGeometry or a
  // BoxGeometry re-runs its constructor, which made rails cost milliseconds
  const out = new THREE.BufferGeometry();
  const idx = g.index ? g.index.array : null;
  for (const k of Object.keys(g.attributes)) {
    if (!KEEP.has(k) && !(keep && keep.includes(k))) continue;
    const a = g.attributes[k];
    if (!idx) {
      out.setAttribute(k, a);
      continue;
    }
    const s = a.itemSize, src = a.array;
    const dst = new src.constructor(idx.length * s);
    for (let i = 0; i < idx.length; i++) {
      const o = idx[i] * s;
      for (let c = 0; c < s; c++) dst[i * s + c] = src[o + c];
    }
    out.setAttribute(k, new THREE.BufferAttribute(dst, s));
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) out.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  return out;
}

/*
 * Box-projected UVs in metres, chosen per triangle from its facing, so every
 * part has the same texel density and the generated textures tile at a fixed
 * physical size. Sides and tops both put z (the bore) along u, which is what
 * lays brushed streaks and wood grain down the length of the gun.
 */
function boxUV(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, uv = g.attributes.uv.array;
  for (let t = 0; t < p.length; t += 9) {
    const nx = Math.abs(n[t] + n[t + 3] + n[t + 6]);
    const ny = Math.abs(n[t + 1] + n[t + 4] + n[t + 7]);
    const nz = Math.abs(n[t + 2] + n[t + 5] + n[t + 8]);
    const ax = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
    for (let k = 0; k < 3; k++) {
      const i = t + k * 3, j = (t / 3 + k) * 2;
      if (ax === 0) { uv[j] = p[i + 2]; uv[j + 1] = p[i + 1]; }
      else if (ax === 1) { uv[j] = p[i + 2]; uv[j + 1] = p[i]; }
      else { uv[j] = p[i]; uv[j + 1] = p[i + 1]; }
    }
  }
  g.attributes.uv.needsUpdate = true;
}

/*
 * Smooth the normals of a flat-shaded (non-indexed) geometry across every
 * edge flatter than `deg`, keeping the sharper ones crisp. three's own
 * toCreasedNormals hashes positions at a centimetre, which welds together
 * half the vertices of a trigger.
 */
function crease(g, deg = 34) {
  const p = g.attributes.position.array, nrm = g.attributes.normal.array;
  const nv = p.length / 3, nf = nv / 3;
  const fn = new Float32Array(nf * 3), fw = new Float32Array(nf * 3);
  for (let f = 0; f < nf; f++) {
    const o = f * 9;
    const ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2];
    const bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const l = Math.hypot(cx, cy, cz) || 1;
    fw[f * 3] = cx; fw[f * 3 + 1] = cy; fw[f * 3 + 2] = cz;
    fn[f * 3] = cx / l; fn[f * 3 + 1] = cy / l; fn[f * 3 + 2] = cz / l;
  }
  // weld coincident corners through an open-addressed table of quantised
  // positions (10 µm), then walk each weld group as a linked list
  let size = 1;
  while (size < nv * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1), qk = new Int32Array(nv * 3), next = new Int32Array(nv).fill(-1);
  const head = new Int32Array(nv).fill(-1);
  for (let v = 0; v < nv; v++) {
    const x = Math.round(p[v * 3] * 1e5), y = Math.round(p[v * 3 + 1] * 1e5), z = Math.round(p[v * 3 + 2] * 1e5);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const r = table[h];
      if (r < 0) {
        table[h] = v;
        head[v] = v;
        qk[v * 3] = x; qk[v * 3 + 1] = y; qk[v * 3 + 2] = z;
        break;
      }
      if (qk[r * 3] === x && qk[r * 3 + 1] === y && qk[r * 3 + 2] === z) {
        head[v] = r;
        next[v] = next[r];
        next[r] = v;
        break;
      }
      h = (h + 1) & (size - 1);
    }
  }
  const c = Math.cos(deg * DEG);
  for (let v = 0; v < nv; v++) {
    const f = (v / 3) | 0;
    let sx = 0, sy = 0, sz = 0;
    for (let w = head[v]; w >= 0; w = next[w]) {
      const h = (w / 3) | 0;
      if (fn[f * 3] * fn[h * 3] + fn[f * 3 + 1] * fn[h * 3 + 1] + fn[f * 3 + 2] * fn[h * 3 + 2] >= c) {
        sx += fw[h * 3]; sy += fw[h * 3 + 1]; sz += fw[h * 3 + 2];
      }
    }
    const l = Math.hypot(sx, sy, sz);
    if (l > 0) { nrm[v * 3] = sx / l; nrm[v * 3 + 1] = sy / l; nrm[v * 3 + 2] = sz / l; }
  }
  g.attributes.normal.needsUpdate = true;
  return g;
}

/** Outline with optional per-corner fillets: points are [a, b] or [a, b, radius]. */
function trace(path, pts, R = 0) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const c = pts[i], r = c[2] ?? R;
    if (!(r > 0)) {
      if (i === 0) path.moveTo(c[0], c[1]);
      else path.lineTo(c[0], c[1]);
      continue;
    }
    const p = pts[(i + n - 1) % n], q = pts[(i + 1) % n];
    const ax = p[0] - c[0], ay = p[1] - c[1], bx = q[0] - c[0], by = q[1] - c[1];
    const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
    const rr = Math.min(r, la * 0.48, lb * 0.48);
    const x1 = c[0] + (ax / la) * rr, y1 = c[1] + (ay / la) * rr;
    const x2 = c[0] + (bx / lb) * rr, y2 = c[1] + (by / lb) * rr;
    if (i === 0) path.moveTo(x1, y1);
    else path.lineTo(x1, y1);
    path.quadraticCurveTo(c[0], c[1], x2, y2);
  }
  path.closePath();
}

/*
 * Construction is the startup cost, so the expensive pieces are made once:
 * unit primitives are cloned and scaled, and every extrusion is cached by its
 * parameters — the AR receiver, the rails, the grips and the stocks are the
 * same shapes on half a dozen guns.
 */
const PROTO = new Map();
function proto(key, make) {
  let g = PROTO.get(key);
  if (!g) PROTO.set(key, (g = clean(make())));
  return g.clone();
}
const XCACHE = new Map();
function cached(kind, args, make) {
  const key = kind + JSON.stringify(args);
  let g = XCACHE.get(key);
  if (!g) XCACHE.set(key, (g = clean(make())));
  return g.clone();
}

function extrude(pts, depth, o) {
  const shape = new THREE.Shape();
  trace(shape, pts, o.r ?? 0);
  if (o.holes) {
    for (const h of o.holes) {
      const path = new THREE.Path();
      trace(path, h, o.hr ?? 0);
      shape.holes.push(path);
    }
  }
  const bv = Math.min(o.bevel ?? 0.0012, depth * 0.4);
  const d = Math.max(depth - 2 * bv, 1e-4);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d, bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv, bevelOffset: -bv,
    bevelSegments: o.segs ?? 1, curveSegments: o.curve ?? 3, steps: 1,
  });
  return { g, d, bv };
}

const G = {
  box(w, h, l) {
    const g = proto("box", () => new THREE.BoxGeometry(1, 1, 1));
    g.scale(w, h, l);
    return g;
  },
  /** along the bore, front radius first; spans f −len/2 … +len/2 */
  cyl(rf, rb, len, seg = 16, open = false) {
    if (rf === rb) {
      const g = proto(`cyl${seg}${open}`, () => new THREE.CylinderGeometry(1, 1, 1, seg, 1, open).rotateX(-PI / 2));
      g.scale(rf, rf, len);
      return g;
    }
    const g = new THREE.CylinderGeometry(rf, rb, len, seg, 1, open);
    g.rotateX(-PI / 2);
    return g;
  },
  cylX(r, len, seg = 12) {
    const g = proto(`cylX${seg}`, () => new THREE.CylinderGeometry(1, 1, 1, seg).rotateZ(PI / 2));
    g.scale(len, r, r);
    return g;
  },
  cylY(rt, rb, len, seg = 12) {
    if (rt !== rb) return new THREE.CylinderGeometry(rt, rb, len, seg);
    const g = proto(`cylY${seg}`, () => new THREE.CylinderGeometry(1, 1, 1, seg));
    g.scale(rt, len, rt);
    return g;
  },
  sphere(r, w = 14, h = 10) {
    const g = proto(`sph${w}_${h}`, () => new THREE.SphereGeometry(1, w, h));
    g.scale(r, r, r);
    return g;
  },
  /** in the XY plane, i.e. a ring around the bore */
  torus: (R, r, rs = 8, ts = 24, arc = TAU) => cached("torus", [R, r, rs, ts, arc], () => new THREE.TorusGeometry(R, r, rs, ts, arc)),
  /*
   * A lathe around the bore. prof = [[radius, f], …] with f increasing (that
   * is what keeps the normals outward); every point is a hard edge unless it
   * carries a third element, which keeps it smooth.
   */
  lathe(prof, seg = 18, phi0 = 0, phiLen = TAU) {
    return cached("lathe", [prof, seg, phi0, phiLen], () => {
      const pts = [];
      for (const p of prof) {
        const v = new THREE.Vector2(Math.max(p[0], 1e-5), p[1]);
        pts.push(v);
        if (!p[2]) pts.push(v.clone()); // duplicated = a crisp edge in LatheGeometry's normals
      }
      const g = new THREE.LatheGeometry(pts, seg, phi0, phiLen);
      g.rotateX(-PI / 2);
      return g;
    });
  },
  /** the same lathe turned to spin about X — drums, knobs on the side */
  latheX(prof, seg = 24) {
    const g = G.lathe(prof, seg);
    g.rotateY(PI / 2);
    return g;
  },
  /** side profile [[f, y], …] extruded across X, centred on x = 0 */
  side(pts, width, o = {}) {
    return cached("side", [pts, width, o], () => {
      const { g, d } = extrude(pts, width, o);
      g.translate(0, 0, -d / 2);
      g.rotateY(PI / 2);
      return o.smooth ? crease(g, o.smooth) : g;
    });
  },
  /** cross-section [[x, y], …] extruded along the bore from f = 0 to f = len */
  front(pts, len, o = {}) {
    return cached("front", [pts, len, o], () => {
      const { g, bv } = extrude(pts, len, o);
      g.translate(0, 0, -(len - bv));
      return o.smooth ? crease(g, o.smooth) : g;
    });
  },
  /** plan view [[x, f], …] extruded up Y, centred on y = 0 */
  top(pts, h, o = {}) {
    return cached("top", [pts, h, o], () => {
      const { g, d } = extrude(pts, h, o);
      g.rotateX(-PI / 2);
      g.translate(0, -d / 2, 0);
      return o.smooth ? crease(g, o.smooth) : g;
    });
  },
};

/** a rounded-rectangle outline, for cross-sections */
const rrect = (w, h, r = 0, cx = 0, cy = 0) => [
  [cx - w / 2, cy - h / 2, r], [cx + w / 2, cy - h / 2, r], [cx + w / 2, cy + h / 2, r], [cx - w / 2, cy + h / 2, r],
];
/** a regular polygon cross-section (octagonal handguards, hex barrels) */
const ngon = (n, rad, rot = 0, r = 0, cx = 0, cy = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = rot + (i / n) * TAU;
    return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, r];
  });

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);

/*
 * The builder every recipe writes into. Geometry is bucketed by (part,
 * material) and merged at the end, so a gun's static body is one mesh per
 * material however many pieces went into it.
 */
class Kit {
  constructor(lod = 0) {
    this.lod = lod;
    this.parts = new Map([["", { pivot: new THREE.Vector3(), parent: null, buckets: new Map(), extras: [] }]]);
    this.cur = "";
    this.anchors = {};
  }
  /** start (or return to) a movable part, pivoting at (x, y, f) */
  part(name, x = 0, y = 0, f = 0, parent = "") {
    if (!this.parts.has(name)) {
      this.parts.set(name, { pivot: new THREE.Vector3(x, y, -f), parent, buckets: new Map(), extras: [] });
    }
    this.cur = name;
    return this;
  }
  base() {
    this.cur = "";
    return this;
  }
  put(mat, g, x = 0, y = 0, f = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    g = clean(g);
    if (x || y || f || rx || ry || rz || sx !== 1 || sy !== 1 || sz !== 1) {
      _e.set(rx, ry, rz);
      _q.setFromEuler(_e);
      _v.set(x, y, -f);
      _m4.compose(_v, _q, _one.set(sx, sy, sz));
      g.applyMatrix4(_m4);
      _one.set(1, 1, 1);
    }
    const p = this.parts.get(this.cur);
    let list = p.buckets.get(mat);
    if (!list) p.buckets.set(mat, (list = []));
    list.push(g);
    return g;
  }
  box(mat, w, h, l, x, y, f, rx = 0, ry = 0, rz = 0) {
    return this.put(mat, G.box(w, h, l), x, y, f, rx, ry, rz);
  }
  /** cylinder along the bore from f0 to f0 + len */
  cyl(mat, rf, rb, len, x, y, f0, seg = 16, open = false) {
    return this.put(mat, G.cyl(rf, rb, len, seg, open), x, y, f0 + len / 2);
  }
  side(mat, pts, width, x = 0, o = {}) {
    return this.put(mat, G.side(pts, width, o), x, o.y ?? 0, o.f ?? 0, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  }
  /** cross-section extruded along the bore from f0 to f1 */
  front(mat, pts, f0, f1, x = 0, y = 0, o = {}) {
    return this.put(mat, G.front(pts, f1 - f0, o), x, y, f0, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  }
  top(mat, pts, h, y = 0, o = {}) {
    return this.put(mat, G.top(pts, h, o), o.x ?? 0, y, o.f ?? 0, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  }
  lathe(mat, prof, x = 0, y = 0, seg = 18, o = {}) {
    return this.put(mat, G.lathe(prof, seg, o.phi0, o.phiLen), x, y, 0, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, o.sx ?? 1, o.sy ?? 1, 1);
  }
  sph(mat, r, x, y, f, sx = 1, sy = 1, sz = 1, seg = 12) {
    return this.put(mat, G.sphere(r, seg, Math.max(6, seg >> 1)), x, y, f, 0, 0, 0, sx, sy, sz);
  }
  /** a pin across the gun */
  pin(mat, r, len, x, y, f, seg = 10) {
    return this.put(mat, G.cylX(r, len, seg), x, y, f);
  }
  /** a post standing up (sights, studs) */
  post(mat, rt, rb, h, x, y, f, seg = 10, rx = 0, rz = 0) {
    return this.put(mat, G.cylY(rt, rb, h, seg), x, y, f, rx, 0, rz);
  }
  ring(mat, R, r, x, y, f, rs = 8, ts = 24) {
    return this.put(mat, G.torus(R, r, rs, ts), x, y, f);
  }
  /** a plain marker (muzzle, ejection port) attached to the current part */
  mark(name, x, y, f) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, -f);
    this.parts.get(this.cur).extras.push(o);
    return o;
  }
  /*
   * Where a hand goes. `fwd` is the way the fingers point out of the palm
   * (wrist → knuckles), `dorsal` the way the back of the hand faces; both in
   * (x, y, f). The position is the centre of whatever is being gripped — the
   * grip preset knows where that sits inside the closed hand.
   */
  anchor(name, x, y, f, fwd, dorsal, grip, extra = {}) {
    const o = this.mark(name, x, y, f);
    const zc = new THREE.Vector3(-fwd[0], -fwd[1], fwd[2]).normalize();
    const yc = new THREE.Vector3(dorsal[0], dorsal[1], -dorsal[2]);
    yc.addScaledVector(zc, -yc.dot(zc)).normalize();
    const xc = new THREE.Vector3().crossVectors(yc, zc);
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xc, yc, zc));
    // a grip crosses the palm on a diagonal, web of the thumb to the heel of
    // the hand: turn the hand about the back of itself (+ = fingers toward
    // the thumb side for a right hand; pass it negated for a left)
    if (extra.twist) o.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), extra.twist));
    o.userData = { grip, ...extra };
    this.anchors[name] = o;
    return o;
  }

  build(table, shadows = false) {
    const root = new THREE.Group();
    const holders = { "": root };
    let calls = 0, tris = 0;
    for (const [name, p] of this.parts) {
      let h = root;
      if (name) {
        h = new THREE.Group();
        h.name = name;
        const par = this.parts.get(p.parent);
        h.position.copy(p.pivot).sub(par ? par.pivot : _v.set(0, 0, 0));
        (holders[p.parent] ?? root).add(h);
        holders[name] = h;
      }
      for (const [mk, list] of p.buckets) {
        const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
        if (list.length > 1) for (const x of list) x.dispose();
        if (!g) throw new Error(`merge failed: ${name}/${mk}`);
        boxUV(g);
        if (name) g.translate(-p.pivot.x, -p.pivot.y, -p.pivot.z);
        g.computeBoundingSphere();
        const mat = table[mk];
        if (!mat) throw new Error(`no material ${mk}`);
        const mesh = new THREE.Mesh(g, mat);
        mesh.name = mk;
        mesh.castShadow = shadows;
        mesh.receiveShadow = shadows;
        h.add(mesh);
        calls++;
        tris += g.attributes.position.count / 3;
      }
      for (const o of p.extras) {
        o.position.sub(p.pivot);
        h.add(o);
      }
    }
    return { root, holders, calls, tris };
  }
}

/* ══ shared components ═══════════════════════════════════════════════════ */

let TOOTH = null;

/** Picatinny rail from f0 to f1 on a surface at (x, y), facing `side`. */
function rail(b, mat, f0, f1, o = {}) {
  const len = f1 - f0;
  if (len <= 0.006) return;
  const rz = { top: 0, right: -PI / 2, bottom: PI, left: PI / 2 }[o.side ?? "top"];
  const parts = [];
  const base = G.box(o.w ?? 0.0158, 0.0026, len);
  base.translate(0, 0.0013, -len / 2);
  parts.push(clean(base));
  if (b.lod === 0) {
    if (!TOOTH) {
      TOOTH = clean(G.front([[-0.0106, 0], [0.0106, 0], [0.0106, 0.0014], [0.0084, 0.003], [-0.0084, 0.003], [-0.0106, 0.0014]], 0.0049, { bevel: 0.00035 }));
    }
    const n = Math.max(1, Math.floor((len - 0.002) / 0.01));
    const start = (len - (n - 1) * 0.01 - 0.0049) / 2;
    for (let i = 0; i < n; i++) {
      const t = TOOTH.clone();
      t.translate(0, 0.0019, -(start + i * 0.01));
      parts.push(t);
    }
  } else {
    const top = G.box(0.0212, 0.003, len);
    top.translate(0, 0.0034, -len / 2);
    parts.push(clean(top));
  }
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  b.put(mat, g, o.x ?? 0, o.y ?? 0, f0, 0, 0, rz);
}

/*
 * A pistol grip hanging from its front-top corner (f, y), raked back by
 * `rake`. Finger ridges on the front strap, a swell on the back strap.
 */
function gripPts({ f = -0.004, y = -0.04, rake = 0.36, len = 0.1, depth = 0.044, ridges = [0.38, 0.68], bump = 0.0026, swell = 0.0032, toe = 0.004, flare = 0.003 } = {}) {
  const dx = -Math.sin(rake), dy = -Math.cos(rake); // down the grip
  const bx = -Math.cos(rake), by = Math.sin(rake); // front strap → back strap
  const pts = [];
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let out = 0;
    for (const rp of ridges) out += bump * Math.exp(-((t - rp) ** 2) / 0.003);
    pts.push([f + dx * len * t - bx * out, y + dy * len * t - by * out]);
  }
  const fb = [f + dx * len, y + dy * len];
  pts.push([fb[0] + dx * toe - bx * flare * 0.4, fb[1] + dy * toe - by * flare * 0.4, 0.004]);
  pts.push([fb[0] + dx * toe + bx * (depth + flare), fb[1] + dy * toe + by * (depth + flare), 0.007]);
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    const sw = Math.sin(t * PI) * swell;
    pts.push([f + bx * (depth + sw) + dx * len * t, y + by * (depth + sw) + dy * len * t]);
  }
  return pts;
}

/** the anchor for a right hand closing round a grip built by gripPts */
function gripHand(b, o = {}, t = 0.42, grip = "pistol", name = "gripR", twist = 0) {
  const { f = -0.004, y = -0.04, rake = 0.36, len = 0.1, depth = 0.044 } = o;
  const dx = -Math.sin(rake), dy = -Math.cos(rake), bx = -Math.cos(rake), by = Math.sin(rake);
  const cf = f + dx * len * t + bx * depth * 0.5, cy = y + dy * len * t + by * depth * 0.5;
  // the hand's own axis sits flatter than the grip: the knuckle arch makes up the rake
  const a = rake * 0.5;
  return b.anchor(name, 0, cy, cf, [0, -Math.sin(a), Math.cos(a)], [1, 0.18, 0.04], grip, { r: depth * 0.42, twist });
}

function pistolGrip(b, mat, o = {}, w = 0.03) {
  b.side(mat, gripPts(o), w, 0, { bevel: 0.0045, segs: 2, curve: 3, smooth: 36 });
  return gripHand(b, o);
}

function trigger(b, mat, f, y, o = {}) {
  const h = o.h ?? 0.02, curl = o.curl ?? 0.006;
  b.side(mat, [
    [f + 0.002, y], [f + 0.0032, y - h * 0.3], [f + 0.0012, y - h * 0.72, 0.002], [f - curl, y - h, 0.0014],
    [f - curl - 0.0034, y - h + 0.001], [f - 0.0028, y - h * 0.62, 0.002], [f - 0.0018, y - h * 0.25], [f - 0.003, y],
  ], o.w ?? 0.0055, 0, { bevel: 0.0007 });
}

/** a closed trigger guard loop, f0 rear to f1 front */
function guard(b, mat, f0, f1, yTop, yBot, o = {}) {
  const t = o.t ?? 0.0045, r = o.r ?? 0.009;
  b.side(mat, [[f0, yTop], [f1, yTop], [f1, yBot, r * 0.5], [f0, yBot, r]], o.w ?? 0.011, o.x ?? 0, {
    holes: [[[f0 + t, yTop - 0.0006], [f1 - t, yTop - 0.0006], [f1 - t, yBot + t, r * 0.35], [f0 + t, yBot + t, r * 0.7]]],
    bevel: 0.0012, curve: 4,
  });
}

/** the dark hole at a muzzle */
function bore(b, f, r, x = 0, y = 0) {
  b.cyl("black", r, r, 0.006, x, y, f - 0.0055, 12);
}

function birdcage(b, f, r = 0.0108, len = 0.052) {
  b.lathe("steel", [[r * 0.82, f], [r, f + 0.003], [r, f + len - 0.003], [r * 0.9, f + len]], 0, 0, 16);
  if (b.lod === 0) {
    for (const a of [-1.15, -0.4, 0.4, 1.15]) {
      b.box("black", 0.0026, 0.0024, len * 0.56, Math.sin(a) * r, Math.cos(a) * r, f + len * 0.56, 0, 0, -a);
    }
  }
  bore(b, f + len, r * 0.52);
}

/** a muzzle brake with ports through both sides */
function brake(b, mat, f, r, len, ports = 2, o = {}) {
  const sq = o.square;
  if (sq) b.front(mat, rrect(r * 2.1, r * 1.9, r * 0.35), f, f + len, 0, 0, { bevel: 0.0015 });
  else b.lathe(mat, [[r * 0.8, f], [r, f + 0.004], [r, f + len - 0.004], [r * 0.85, f + len]], 0, 0, 18);
  if (b.lod === 0) {
    const pl = (len - 0.008) / ports;
    for (let i = 0; i < ports; i++) {
      const pf = f + 0.006 + pl * i + pl * 0.5;
      for (const sx of [-1, 1]) b.box("black", 0.004, r * 1.05, pl * 0.62, sx * r * (sq ? 1.04 : 0.98), 0, pf);
    }
  }
  bore(b, f + len, r * 0.45);
}

function suppressor(b, mat, f, r, len) {
  b.lathe(mat, [[r * 0.6, f], [r * 0.96, f + 0.006], [r, f + 0.012], [r, f + len - 0.012], [r * 0.94, f + len - 0.004], [r * 0.5, f + len]], 0, 0, 20);
  if (b.lod === 0) {
    b.lathe("steel", [[r * 1.005, f + 0.018], [r * 1.02, f + 0.02], [r * 1.02, f + 0.028], [r * 1.005, f + 0.03]], 0, 0, 20);
  }
  bore(b, f + len, r * 0.22);
}

/** AR-style flip-up aperture: base, protective ears, and a leaf with a real hole */
function rearSight(b, mat, f, yRail, sy, o = {}) {
  const w = o.w ?? 0.021;
  b.box(mat, w, 0.0065, 0.026, 0, yRail + 0.0033, f);
  const top = sy + 0.0055;
  b.front(mat, [[-0.0055, yRail + 0.006], [0.0055, yRail + 0.006], [0.0055, top, 0.0025], [-0.0055, top, 0.0025]], f - 0.0018, f + 0.0018, 0, 0, {
    holes: [ngon(12, 0.0017, 0, 0, 0, sy)], bevel: 0.0004,
  });
  for (const sx of [-1, 1]) {
    b.side(mat, [[f - 0.009, yRail + 0.006], [f + 0.007, yRail + 0.006], [f + 0.004, sy + 0.007, 0.003], [f - 0.007, sy + 0.007, 0.003]], 0.0028, sx * 0.0085, { bevel: 0.0005 });
  }
}

function frontSight(b, mat, f, yRail, sy, o = {}) {
  b.box(mat, o.w ?? 0.021, 0.0065, 0.018, 0, yRail + 0.0033, f);
  b.box(mat, 0.0026, sy - yRail - 0.004, 0.0026, 0, (sy + yRail + 0.004) / 2, f);
  for (const sx of [-1, 1]) {
    b.side(mat, [[f - 0.008, yRail + 0.006], [f + 0.008, yRail + 0.006], [f + 0.004, sy + 0.005, 0.003], [f - 0.005, sy + 0.005, 0.003]], 0.0028, sx * 0.0074, { bevel: 0.0005 });
  }
  if (o.dot) b.sph("tritium", 0.0009, 0, sy - 0.0012, f - 0.0014);
}

/** Aimpoint-style tube: hollow, see-through, with the dot floating on the sight line */
function redDot(b, f, yMount, sy, o = {}) {
  const R = o.r ?? 0.0128, len = o.len ?? 0.046, body = o.mat ?? "alu";
  const r0 = f - len / 2, r1 = f + len / 2;
  b.lathe(body, [[R * 0.8, r0], [R, r0 + 0.002], [R, r1 - 0.002], [R * 0.92, r1], [R * 0.8, r1], [R * 0.8, r0]], 0, sy, 22);
  // mount / riser
  const mh = sy - R * 0.7 - yMount;
  b.front(body, [[-0.011, yMount], [0.011, yMount], [0.009, yMount + mh, 0.002], [-0.009, yMount + mh, 0.002]], f - len * 0.36, f + len * 0.3, 0, 0, { bevel: 0.0012 });
  if (b.lod === 0) {
    b.post(body, 0.0058, 0.0058, 0.008, 0, sy + R + 0.002, f + 0.003, 14);
    b.put(body, G.cylX(0.0058, 0.008, 14), R + 0.002, sy, f + 0.003);
    b.put("knurl", G.cylX(0.0045, 0.014, 12), -0.006, yMount + mh * 0.5, f - 0.008);
  }
  b.cyl("glass", R * 0.8, R * 0.8, 0.0012, 0, sy, r1 - 0.004, 20);
  b.cyl("glass", R * 0.8, R * 0.8, 0.0012, 0, sy, r0 + 0.003, 20);
  b.sph("dot", 0.00065, 0, sy, f, 1, 1, 1, 8);
}

/** EOTech-style holographic sight: a battery box and a hood, a ring-and-dot reticle */
function holo(b, f, yMount, sy, o = {}) {
  const mat = o.mat ?? "alu";
  const wr = 0.0145, hr = 0.0125; // window half-extents
  b.front(mat, rrect(0.03, sy - hr - yMount + 0.002, 0.003, 0, yMount + (sy - hr - yMount) / 2 + 0.001), f - 0.04, f + 0.036, 0, 0, { bevel: 0.0015 });
  b.front(mat, [[-wr - 0.003, sy - hr - 0.003], [wr + 0.003, sy - hr - 0.003], [wr + 0.003, sy + hr + 0.003, 0.004], [-wr - 0.003, sy + hr + 0.003, 0.004]], f - 0.004, f + 0.036, 0, 0, {
    holes: [[[-wr, sy - hr], [wr, sy - hr], [wr, sy + hr, 0.002], [-wr, sy + hr, 0.002]]], bevel: 0.001,
  });
  b.box("glass", wr * 2, hr * 2, 0.0012, 0, sy, f + 0.004);
  b.box("glass", wr * 2, hr * 2, 0.0012, 0, sy, f + 0.03);
  if (b.lod === 0) {
    b.box("rubber", 0.008, 0.005, 0.006, 0.008, sy - hr - 0.0035, f - 0.036);
    b.box("rubber", 0.008, 0.005, 0.006, -0.008, sy - hr - 0.0035, f - 0.036);
    b.put("knurl", G.cylX(0.006, 0.006, 12), 0.018, yMount + 0.008, f - 0.02);
  }
  b.ring("dot", 0.0032, 0.00028, 0, sy, f + 0.016, 4, 28);
  b.sph("dot", 0.00055, 0, sy, f + 0.016, 1, 1, 1, 8);
}

/*
 * A riflescope: a hollow lathe (so at full zoom you look down the tube at the
 * world), coated lenses, turrets, rings and bases.
 */
function scope(b, f0, f1, sy, yMount, o = {}) {
  const ro = o.obj ?? 0.024, re = o.eye ?? 0.0195, rt = o.tube ?? 0.0152;
  const mat = o.mat ?? "alu";
  b.lathe(mat, [
    [re * 0.82, f0], [re, f0 + 0.003], [re, f0 + 0.048], [rt, f0 + 0.078],
    [rt, f1 - 0.075], [ro, f1 - 0.028], [ro, f1], [ro * 0.88, f1],
    [ro * 0.5, f1 - 0.05], [rt * 0.8, f1 - 0.075], [rt * 0.8, f0 + 0.078], [re * 0.82, f0 + 0.03], [re * 0.82, f0],
  ], 0, sy, 26);
  if (b.lod === 0) {
    b.lathe("rubber", [[re * 1.01, f0 + 0.004], [re * 1.04, f0 + 0.008], [re * 1.04, f0 + 0.022], [re * 1.01, f0 + 0.026]], 0, sy, 26);
    b.lathe("knurl", [[rt * 1.08, f0 + 0.056], [rt * 1.12, f0 + 0.058], [rt * 1.12, f0 + 0.068], [rt * 1.08, f0 + 0.07]], 0, sy, 22);
  }
  const mid = (f0 + f1) / 2 - 0.01;
  b.front(mat, rrect(rt * 2.2, rt * 2.1, rt * 0.6), mid - 0.03, mid + 0.03, 0, sy, { bevel: 0.002 });
  b.post("knurl", 0.0105, 0.0105, 0.016, 0, sy + rt + 0.011, mid, 18);
  b.post(mat, 0.0098, 0.0098, 0.003, 0, sy + rt + 0.0205, mid, 18);
  b.put("knurl", G.cylX(0.0098, 0.014, 18), rt + 0.01, sy, mid);
  if (b.lod === 0) b.put("knurl", G.cylX(0.008, 0.01, 16), -rt - 0.007, sy, mid);
  // rings and bases
  for (const rf of [f0 + 0.096, f1 - 0.09]) {
    b.lathe(mat, [[rt * 1.02, rf - 0.008], [rt * 1.25, rf - 0.007], [rt * 1.25, rf + 0.007], [rt * 1.02, rf + 0.008]], 0, sy, 22);
    b.front(mat, [[-0.011, yMount], [0.011, yMount], [0.009, sy - rt * 0.8, 0.002], [-0.009, sy - rt * 0.8, 0.002]], rf - 0.009, rf + 0.009, 0, 0, { bevel: 0.001 });
    if (b.lod === 0) b.put("steel", G.cylX(0.003, 0.03, 8), 0, yMount + 0.004, rf);
  }
  b.cyl("lens", re * 0.82, re * 0.82, 0.0015, 0, sy, f0 + 0.006, 24);
  b.cyl("lens", ro * 0.86, ro * 0.86, 0.0015, 0, sy, f1 - 0.008, 26);
}

/** ACOG-style compact prism sight with a lit chevron */
function acog(b, f, yMount, sy, o = {}) {
  const mat = o.mat ?? "alu";
  b.lathe(mat, [[0.016, f - 0.06], [0.017, f - 0.056], [0.017, f - 0.035], [0.013, f - 0.02], [0.013, f + 0.035], [0.019, f + 0.048], [0.019, f + 0.062], [0.016, f + 0.062], [0.012, f + 0.04], [0.011, f - 0.03], [0.013, f - 0.06]], 0, sy, 22);
  b.front(mat, rrect(0.03, 0.026, 0.006, 0, sy - 0.004), f - 0.022, f + 0.03, 0, 0, { bevel: 0.002 });
  b.front(mat, [[-0.012, yMount], [0.012, yMount], [0.01, sy - 0.015], [-0.01, sy - 0.015]], f - 0.02, f + 0.028, 0, 0, { bevel: 0.001 });
  if (b.lod === 0) {
    b.cyl("tritium", 0.0018, 0.0018, 0.05, 0, sy + 0.0125, f - 0.02, 8);
    b.post(mat, 0.006, 0.006, 0.006, 0.0, sy + 0.012, f + 0.012, 12);
  }
  b.cyl("lens", 0.0135, 0.0135, 0.0015, 0, sy, f - 0.058, 20);
  b.cyl("lens", 0.0168, 0.0168, 0.0015, 0, sy, f + 0.056, 22);
  b.put("dot", G.cylY(0.0001, 0.0009, 0.0016, 4), 0, sy - 0.0008, f + 0.01);
}

/** a curved box magazine, top inside the well from fr (rear) to ff (front) at height y */
function curvedMag(b, mat, o) {
  const { fr, ff, y, len, curve = 0.03, w = 0.022, base = 0.008, ribs = 0, baseMat = mat, pow = 1.5 } = o;
  const N = 6;
  const rear = [], front = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const off = curve * Math.pow(t, pow);
    rear.push([fr + off, y - len * t]);
    front.push([ff + off, y - len * t]);
  }
  b.side(mat, [...rear, ...front.reverse()], w, 0, { bevel: 0.0016, segs: 2, smooth: 30 });
  const bf = fr + curve, bff = ff + curve;
  b.side(baseMat, [[bf - 0.002, y - len + 0.003], [bff + 0.003, y - len + 0.003], [bff + 0.005, y - len - base, 0.0025], [bf - 0.004, y - len - base, 0.0025]], w + 0.0045, 0, { bevel: 0.0016, segs: 2 });
  if (b.lod === 0 && ribs) {
    for (let i = 0; i < ribs; i++) {
      const t = 0.42 + (i / ribs) * 0.45, t2 = t + 0.03;
      const o1 = curve * Math.pow(t, pow), o2 = curve * Math.pow(t2, pow);
      b.side(mat, [[fr + o1 + 0.004, y - len * t], [ff + o1 - 0.004, y - len * t], [ff + o2 - 0.004, y - len * t2], [fr + o2 + 0.004, y - len * t2]], w + 0.0025, 0, { bevel: 0.0008 });
    }
  }
  // where the left hand closes on it
  const ht = 0.62, ho = curve * Math.pow(ht, pow);
  return b.anchor("magHold", 0, y - len * ht, (fr + ff) / 2 + ho, [0.85, 0.25, 0.1], [-0.45, -0.3, -0.85], "mag", { r: (ff - fr) * 0.4 });
}

/** a round drum hanging below the well; (f, y) is the drum's centre */
function drumMag(b, mat, o) {
  const { f, y, R, w = 0.05, neckF0, neckF1, neckY, wellY } = o;
  b.put(mat, G.latheX([[0.004, -w / 2], [R - 0.005, -w / 2], [R, -w / 2 + 0.005], [R, w / 2 - 0.005], [R - 0.005, w / 2], [0.004, w / 2]], 30), 0, y, f);
  b.side(mat, [[neckF0, wellY], [neckF1, wellY], [neckF1 + 0.004, neckY, 0.004], [neckF0 - 0.004, neckY, 0.004]], w * 0.42, 0, { bevel: 0.0015 });
  if (b.lod === 0) {
    for (const sx of [-1, 1]) {
      b.put(mat, G.latheX([[0.004, 0], [R * 0.72, 0], [R * 0.7, 0.003], [0.004, 0.004]], 26), sx * (w / 2), y, f, 0, sx > 0 ? 0 : PI, 0);
    }
    b.put("steel", G.latheX([[0.004, 0], [0.008, 0], [0.008, 0.008], [0.004, 0.01]], 12), w / 2 + 0.003, y, f);
  }
  return b.anchor("magHold", 0, y - R * 0.3, f, [0.9, 0.35, 0.0], [-0.35, -0.6, -0.7], "mag", { r: w * 0.5 });
}

/** a folded bipod tucked under the handguard */
function bipod(b, f, y, o = {}) {
  const len = o.len ?? 0.2, spread = o.spread ?? 0.012;
  b.box("steel", 0.03, 0.012, 0.022, 0, y - 0.006, f);
  for (const sx of [-1, 1]) {
    b.cyl("steel", 0.0042, 0.0042, len, sx * spread, y - 0.014, f - len, 10);
    b.cyl("rubber", 0.0056, 0.0056, 0.016, sx * spread, y - 0.014, f - len - 0.012, 10);
  }
}

/** a vertical foregrip with ribs, clamped to a rail at yRail */
function vgrip(b, mat, f, yRail, h = 0.075, o = {}) {
  const r = o.r ?? 0.0135;
  b.box(mat, 0.026, 0.012, 0.03, 0, yRail - 0.006, f);
  b.put(mat, G.lathe([[r * 0.82, -h], [r * 0.9, -h + 0.003], [r * 1.04, -h + 0.02, 1], [r, -0.01], [r * 1.06, 0]], 18), 0, yRail - 0.008, f, PI / 2, 0, 0);
  return b.anchor("gripL", 0, yRail - h * 0.5 - 0.006, f, [0.15, -0.25, 1], [-1, 0.15, 0.2], "vert", { r });
}

/* ══ recipes ═════════════════════════════════════════════════════════════ */

/*
 * Each recipe writes one gun into a Kit and returns what the rest of the
 * system needs to know about it:
 *   kind, scale        see the header
 *   style              reload choreography: mag pistol pump break revolver
 *                      belt rocket cell vent bolt none
 *   cycle              "bolt" | "pump" — worked by hand after every shot
 *   sightY, sightF     the line of sight, unscaled
 *   rest               { part: [rx, ry, rz] } resting rotations
 */
const R = {};

/* ── pistols ─────────────────────────────────────────────────────────── */

/** the support hand wrapped over the shooting hand's fingers */
function cupHand(b, gripO, t = 0.5) {
  const { f = -0.01, y = -0.02, rake = 0.3, len = 0.095, depth = 0.05 } = gripO;
  const cf = f - Math.sin(rake) * len * t - Math.cos(rake) * depth * 0.2, cy = y - Math.cos(rake) * len * t;
  return b.anchor("gripL", -0.006, cy - 0.004, cf + 0.002, [0.05, -Math.sin(rake * 0.5), Math.cos(rake * 0.5)], [-1, 0.12, -0.12], "cup", { r: 0.03 });
}

/*
 * The shared skeleton of the semi-automatics: a slide part riding on a frame,
 * a magazine part in the grip. Everything else is per gun.
 */
function slidePistol(b, o) {
  const sl = o.slide; // { r: rear f, f: front f, top, bot, w }
  const fr = o.frame;
  const gripO = o.grip;
  const sy = sl.top + (o.sightH ?? 0.0048);
  // ── slide
  b.part("slide", 0, 0, 0);
  if (o.slideShape) o.slideShape(b, sl);
  else {
    b.front(o.slideMat ?? "steel", [
      [-sl.w / 2, sl.bot], [sl.w / 2, sl.bot], [sl.w / 2, sl.top - 0.006, 0.0015], [sl.w * 0.36, sl.top, 0.003],
      [-sl.w * 0.36, sl.top, 0.003], [-sl.w / 2, sl.top - 0.006, 0.0015],
    ], sl.r, sl.f, 0, 0, { bevel: 0.0012, segs: 2, smooth: 30 });
  }
  // ejection port with the barrel hood showing in it
  b.box("black", 0.0014, (sl.top - sl.bot) * 0.5, 0.034, sl.w / 2 + 0.0001, (sl.top + sl.bot) / 2 + 0.002, o.port ?? 0.026);
  b.box("bright", 0.0012, (sl.top - sl.bot) * 0.36, 0.024, sl.w / 2 + 0.0004, (sl.top + sl.bot) / 2 + 0.002, (o.port ?? 0.026) + 0.004);
  // rear serrations
  if (b.lod === 0) {
    const n = o.serr ?? 9;
    for (let i = 0; i < n; i++) {
      for (const sx of [-1, 1]) {
        b.box("black", 0.0008, (sl.top - sl.bot) * 0.72, 0.0011, sx * (sl.w / 2 + 0.0001), (sl.top + sl.bot) / 2 - 0.0005, sl.r + 0.006 + i * 0.0026);
      }
    }
  }
  // sights: a notch at the back, a blade at the front, three tritium dots
  const rf = sl.r + 0.012;
  for (const sx of [-1, 1]) b.box("steel", 0.0046, 0.0062, 0.008, sx * 0.0041, sl.top + 0.0031, rf);
  b.box("steel", 0.0032, sy - sl.top + 0.001, 0.007, 0, sl.top + (sy - sl.top) / 2, sl.f - 0.01);
  if (b.lod === 0) {
    for (const sx of [-1, 1]) b.sph("tritium", 0.0007, sx * 0.0041, sy - 0.0016, rf - 0.0041);
    b.sph("tritium", 0.0007, 0, sy - 0.0016, sl.f - 0.0136);
  }
  // muzzle: the barrel crown inside the slide's nose
  const mzf = o.muzzleF ?? sl.f;
  if (!o.muzzleF) b.cyl(o.barrelMat ?? "bright", 0.0068, 0.0068, 0.006, 0, 0, sl.f - 0.0045, 16);
  bore(b, mzf + 0.0016, 0.0045);
  b.mark("muzzle", 0, 0, mzf + 0.002);
  b.mark("eject", sl.w / 2 + 0.002, 0.006, o.port ?? 0.026);
  b.anchor("rack", 0, sl.top - 0.004, sl.r + 0.02, [0.95, -0.3, 0.05], [-0.2, 0.95, 0.1], "pinch", { r: 0.012 });
  b.base();
  // ── frame
  const fm = o.frameMat ?? "poly";
  b.side(fm, [
    [sl.r + 0.012, sl.bot + 0.0005], [fr.f, sl.bot + 0.0005], [fr.f, fr.bot + 0.002, 0.004], [fr.f - 0.01, fr.bot],
    [0.052, fr.bot], [0.052, fr.bot - 0.002], [gripO.f + 0.008, fr.bot - 0.003], [gripO.f - 0.01, fr.bot - 0.005],
    [sl.r + 0.006, fr.bot - 0.004, 0.006],
  ], fr.w, 0, { bevel: 0.0012 });
  if (o.rail) rail(b, fm, 0.06, fr.f - 0.006, { y: fr.bot - 0.001, side: "bottom", w: 0.014 });
  guard(b, fm, gripO.f - 0.004, o.guardF ?? 0.056, fr.bot + 0.002, fr.bot - (o.guardH ?? 0.027), { w: o.guardW ?? 0.0105, t: 0.004, r: o.guardR ?? 0.008 });
  b.side(fm, gripPts(gripO), fr.gw ?? 0.029, 0, { bevel: 0.004, segs: 2, smooth: 36 });
  if (o.panels) o.panels(b, gripO);
  trigger(b, o.trigMat ?? "steel", 0.006, fr.bot - 0.002, { h: 0.017, curl: 0.005 });
  // slide stop / takedown on the left
  if (b.lod === 0) {
    b.box("steel", 0.0016, 0.004, 0.018, -fr.w / 2 - 0.0007, fr.bot + 0.005, 0.028);
    b.pin("steel", 0.0022, fr.w + 0.002, 0, fr.bot + 0.006, 0.02);
  }
  const gR = gripHand(b, gripO, 0.44);
  cupHand(b, gripO);
  // ── magazine
  const top = fr.bot - 0.002;
  const bot = gripO.y - Math.cos(gripO.rake) * gripO.len - 0.003;
  const mf = gripO.f - Math.cos(gripO.rake) * gripO.depth * 0.5;
  b.part("mag", 0, top, mf);
  const ext = o.magExt ?? 0;
  const mlen = top - bot + ext;
  const dx = -Math.sin(gripO.rake);
  b.side(o.magMat ?? "steel", [
    [mf + 0.012, top], [mf - 0.014, top], [mf - 0.014 + dx * mlen, top - mlen], [mf + 0.012 + dx * mlen, top - mlen],
  ], o.magW ?? 0.0205, 0, { bevel: 0.0008 });
  b.side(o.baseMat ?? "poly", [
    [mf + 0.016 + dx * mlen, top - mlen + 0.003], [mf - 0.02 + dx * mlen, top - mlen + 0.003],
    [mf - 0.022 + dx * (mlen + 0.008), top - mlen - 0.007, 0.002], [mf + 0.018 + dx * (mlen + 0.008), top - mlen - 0.007, 0.003],
  ], (fr.gw ?? 0.029) + 0.001, 0, { bevel: 0.0014, segs: 2 });
  b.anchor("magHold", 0, top - mlen + 0.01, mf + dx * mlen, [0.7, 0.55, 0.4], [-0.6, -0.5, -0.6], "mag", { r: 0.015 });
  b.base();
  return { sy, gR };
}

R.pistol = (b) => {
  // M1911: steel slide and frame, walnut grips, spur hammer, beavertail
  const grip = { f: -0.014, y: -0.019, rake: 0.3, len: 0.094, depth: 0.05, ridges: [], swell: 0.0012 };
  const { sy } = slidePistol(b, {
    slide: { r: -0.083, f: 0.137, top: 0.0185, bot: -0.0075, w: 0.0235 },
    frame: { f: 0.128, bot: -0.0205, w: 0.0215, gw: 0.0265 },
    grip, slideMat: "blued", frameMat: "blued", baseMat: "steel", magMat: "steel", barrelMat: "bright", guardH: 0.026, guardR: 0.005,
    port: 0.03,
    slideShape(b, sl) {
      b.front("blued", [[-sl.w / 2, sl.bot], [sl.w / 2, sl.bot], [sl.w / 2, sl.top - 0.0065, 0.001], [sl.w * 0.32, sl.top, 0.006], [-sl.w * 0.32, sl.top, 0.006], [-sl.w / 2, sl.top - 0.0065, 0.001]], sl.r, sl.f, 0, 0, { bevel: 0.0009, segs: 2, smooth: 30, curve: 4 });
      b.lathe("steel", [[0.0104, sl.f - 0.008], [0.0106, sl.f - 0.007], [0.0106, sl.f + 0.0003], [0.0072, sl.f + 0.0004]], 0, 0, 20);
    },
    panels(b, g) {
      const p = gripPts({ ...g, f: g.f - 0.006, y: g.y - 0.009, len: g.len - 0.016, depth: g.depth - 0.012, swell: 0 });
      b.side("wood", p, 0.0335, 0, { bevel: 0.0022, segs: 2, smooth: 40 });
      if (b.lod === 0) for (const sx of [-1, 1]) b.post("steel", 0.0028, 0.0028, 0.002, sx * 0.0168, g.y - 0.022, g.f - 0.03, 10, 0, PI / 2);
    },
  });
  // spur hammer, beavertail and thumb safety
  b.side("steel", [[-0.079, -0.003], [-0.083, 0.012, 0.002], [-0.094, 0.016, 0.002], [-0.096, 0.011], [-0.087, 0.004], [-0.085, -0.006]], 0.0075, 0, { bevel: 0.0008 });
  b.side("blued", [[-0.072, -0.0075], [-0.09, -0.012, 0.004], [-0.096, -0.019, 0.004], [-0.084, -0.024], [-0.07, -0.03]], 0.02, 0, { bevel: 0.0014, segs: 2 });
  b.box("steel", 0.0022, 0.004, 0.016, -0.0118, -0.012, -0.062);
  return { kind: "pistol", scale: 1.45, style: "pistol", sightY: sy, sightF: -0.07 };
};

R.fiveseven = (b) => {
  // FN Five-seveN: long slim slide with a raked nose, earth-tone frame, squared guard
  const grip = { f: -0.012, y: -0.02, rake: 0.33, len: 0.1, depth: 0.05, ridges: [0.36, 0.62], bump: 0.0016, swell: 0.0024 };
  const { sy } = slidePistol(b, {
    slide: { r: -0.08, f: 0.128, top: 0.0165, bot: -0.0085, w: 0.0225 },
    frame: { f: 0.124, bot: -0.021, w: 0.023, gw: 0.031 },
    grip, frameMat: "polyFDE", slideMat: "steel", baseMat: "poly", rail: true, guardR: 0.003, guardH: 0.026, guardF: 0.058,
    slideShape(b, sl) {
      b.side("steel", [[sl.r, sl.bot], [sl.f, sl.bot], [sl.f, sl.top - 0.009, 0.002], [sl.f - 0.026, sl.top, 0.004], [sl.r + 0.003, sl.top, 0.002], [sl.r, sl.top - 0.006, 0.002]], sl.w, 0, { bevel: 0.0018, segs: 2 });
    },
  });
  return { kind: "pistol", scale: 1.45, style: "pistol", sightY: sy, sightF: -0.068 };
};

R.tac45 = (b) => {
  // HK45 Tactical: a heavy rounded slide, threaded barrel, finger-grooved grip
  const grip = { f: -0.013, y: -0.021, rake: 0.3, len: 0.1, depth: 0.054, ridges: [0.34, 0.6, 0.84], bump: 0.003, swell: 0.0035 };
  const { sy } = slidePistol(b, {
    slide: { r: -0.084, f: 0.13, top: 0.019, bot: -0.0085, w: 0.0258 },
    frame: { f: 0.124, bot: -0.0225, w: 0.025, gw: 0.033 },
    grip, frameMat: "poly", slideMat: "steel", rail: true, guardH: 0.028, guardR: 0.009, sightH: 0.0075, port: 0.028, muzzleF: 0.157,
  });
  b.part("slide");
  b.cyl("bright", 0.0074, 0.0074, 0.013, 0, 0, 0.129, 16);
  b.lathe("steel", [[0.0084, 0.141], [0.0091, 0.1415], [0.0091, 0.1565], [0.0081, 0.157]], 0, 0, 18);
  b.base();
  return { kind: "pistol", scale: 1.42, style: "pistol", sightY: sy, sightF: -0.07 };
};

R.b23r = (b) => {
  // Beretta 93R: open-top slide, compensator, the fold-down front grip, a long magazine
  const grip = { f: -0.014, y: -0.021, rake: 0.3, len: 0.098, depth: 0.05, ridges: [], swell: 0.002 };
  const { sy } = slidePistol(b, {
    slide: { r: -0.086, f: 0.142, top: 0.0175, bot: -0.0085, w: 0.0235 },
    frame: { f: 0.132, bot: -0.0215, w: 0.022, gw: 0.031 },
    grip, slideMat: "blued", frameMat: "steel", magMat: "steel", baseMat: "poly", magExt: 0.048, guardH: 0.03, guardR: 0.007, guardF: 0.062,
    port: 0.018, muzzleF: 0.178,
    slideShape(b, s) {
      b.front("blued", [[-s.w / 2, s.bot], [s.w / 2, s.bot], [s.w / 2, s.top - 0.006, 0.002], [s.w * 0.3, s.top, 0.005], [-s.w * 0.3, s.top, 0.005], [-s.w / 2, s.top - 0.006, 0.002]], s.r, 0.034, 0, 0, { bevel: 0.001, segs: 2, smooth: 30 });
      for (const sx of [-1, 1]) {
        b.side("blued", [[0.033, s.bot], [s.f - 0.014, s.bot], [s.f - 0.014, s.top - 0.009, 0.003], [0.06, s.top - 0.004, 0.01], [0.033, s.top - 0.001]], 0.0045, sx * (s.w / 2 - 0.0023), { bevel: 0.0008 });
      }
      b.front("blued", rrect(s.w, s.top - s.bot - 0.004, 0.004, 0, (s.top + s.bot) / 2 - 0.002), s.f - 0.015, s.f, 0, 0, { bevel: 0.001 });
      b.cyl("bright", 0.0071, 0.0071, s.f - 0.036, 0, 0, 0.034, 16);
      brake(b, "steel", s.f, 0.0108, 0.036, 3, { square: true });
    },
    panels(b, g) {
      const p = gripPts({ ...g, f: g.f - 0.006, y: g.y - 0.01, len: g.len - 0.018, depth: g.depth - 0.012, swell: 0 });
      b.side("poly", p, 0.033, 0, { bevel: 0.002, segs: 2, smooth: 40 });
    },
  });
  // the folding front grip, down
  b.side("steel", [[0.064, -0.02], [0.083, -0.02], [0.083, -0.03], [0.08, -0.074, 0.004], [0.066, -0.074, 0.004], [0.062, -0.03]], 0.012, 0, { bevel: 0.0016, segs: 2 });
  b.pin("steel", 0.003, 0.016, 0, -0.025, 0.073);
  b.anchor("gripL", 0, -0.048, 0.073, [0.12, -0.25, 1], [-1, 0.1, 0.15], "vert", { r: 0.01 });
  return {
    kind: "pistol", scale: 1.42, style: "pistol", sightY: sy, sightF: -0.072,
    shoulders: { R: [0.22, -0.42, 0.1], L: [-0.08, -0.46, -0.16] },
  };
};

R.kap40 = (b) => {
  // a machine pistol: square slide with compensator ports, and a thirty-round stick
  const grip = { f: -0.013, y: -0.02, rake: 0.36, len: 0.096, depth: 0.05, ridges: [0.34, 0.6, 0.84], bump: 0.0022 };
  const { sy } = slidePistol(b, {
    slide: { r: -0.08, f: 0.118, top: 0.0172, bot: -0.0085, w: 0.0255 },
    frame: { f: 0.114, bot: -0.0215, w: 0.0245, gw: 0.031 },
    grip, slideMat: "steel", frameMat: "poly", magMat: "poly", magW: 0.0235, magExt: 0.078, rail: true, guardR: 0.004, guardH: 0.027,
    slideShape(b, s) {
      b.front("steel", [[-s.w / 2, s.bot], [s.w / 2, s.bot], [s.w / 2, s.top - 0.004, 0.0012], [s.w / 2 - 0.004, s.top, 0.001], [-s.w / 2 + 0.004, s.top, 0.001], [-s.w / 2, s.top - 0.004, 0.0012]], s.r, s.f, 0, 0, { bevel: 0.001 });
      for (let i = 0; i < 3; i++) b.box("black", 0.0062, 0.0014, 0.0062, 0, s.top + 0.0002, s.f - 0.013 - i * 0.0098);
      b.box("black", 0.0012, 0.004, 0.06, s.w / 2 + 0.0002, s.top - 0.006, s.f - 0.04);
      b.box("black", 0.0012, 0.004, 0.06, -s.w / 2 - 0.0002, s.top - 0.006, s.f - 0.04);
    },
  });
  // the fire selector on the back of the slide
  b.part("slide");
  b.box("steel", 0.012, 0.007, 0.004, 0, 0.004, -0.082);
  b.base();
  return { kind: "pistol", scale: 1.45, style: "pistol", sightY: sy, sightF: -0.068 };
};

/* ── the revolver ────────────────────────────────────────────────────── */

R.executioner = (b) => {
  // Taurus Judge: a long five-shot cylinder for .410 shells, full underlug, rubber grip
  const m = "blued";
  const cy = -0.0128, c0 = 0.004, c1 = 0.072;
  b.side(m, [[c0 - 0.012, 0.0148], [c1 + 0.024, 0.0148], [c1 + 0.024, -0.026, 0.004], [c1 + 0.006, -0.041, 0.004], [c0 - 0.012, -0.041]], 0.026, 0, {
    holes: [[[c0, 0.0095], [c1 + 0.002, 0.0095], [c1 + 0.002, -0.0362], [c0, -0.0362]]], bevel: 0.0014, segs: 2,
  });
  b.side(m, [[-0.047, 0.004, 0.006], [c0 - 0.01, 0.0148], [c0 - 0.01, -0.041], [-0.008, -0.046], [-0.036, -0.038, 0.006], [-0.052, -0.014, 0.008]], 0.024, 0, { bevel: 0.0014, segs: 2 });
  guard(b, m, -0.014, 0.036, -0.041, -0.068, { w: 0.01, t: 0.0042, r: 0.012 });
  trigger(b, "steel", 0.006, -0.042, { h: 0.019, curl: 0.006 });
  const grip = { f: -0.018, y: -0.034, rake: 0.42, len: 0.105, depth: 0.05, ridges: [0.36, 0.62, 0.85], bump: 0.0032, swell: 0.004 };
  b.side("rubber", gripPts(grip), 0.0355, 0, { bevel: 0.006, segs: 2, smooth: 40 });
  gripHand(b, grip, 0.42);
  cupHand(b, grip);
  // barrel, full-length underlug, ventilated rib, fibre front sight
  b.cyl(m, 0.0108, 0.0108, 0.178 - c1 - 0.024, 0, 0, c1 + 0.024, 20);
  b.side(m, [[c1 + 0.02, -0.004], [0.178, -0.004], [0.178, -0.022, 0.004], [c1 + 0.024, -0.03]], 0.0172, 0, { bevel: 0.0014, segs: 2 });
  b.box(m, 0.009, 0.005, 0.178 - c1 - 0.03, 0, 0.0122, (0.178 + c1 + 0.03) / 2);
  bore(b, 0.178, 0.0068);
  b.box("steel", 0.0032, 0.0075, 0.008, 0, 0.0185, 0.172);
  b.sph("tritium", 0.0011, 0, 0.0205, 0.168);
  for (const sx of [-1, 1]) b.box("steel", 0.0042, 0.0045, 0.008, sx * 0.004, 0.017, c0 - 0.006);
  // spur hammer and the cylinder latch
  b.side("steel", [[-0.03, 0.004], [-0.036, 0.016, 0.002], [-0.05, 0.022, 0.002], [-0.052, 0.016], [-0.04, 0.008], [-0.038, -0.004]], 0.0075, 0, { bevel: 0.0008 });
  b.box("steel", 0.003, 0.007, 0.012, -0.0138, -0.006, -0.014);
  b.mark("muzzle", 0, 0, 0.18);
  // crane (swings out to the left) carrying the cylinder (which turns on every shot)
  b.part("crane", -0.006, cy - 0.019, c1 + 0.008);
  b.side("steel", [[c1 + 0.002, cy + 0.004], [c1 + 0.014, cy + 0.004], [c1 + 0.014, cy - 0.023, 0.003], [c1 + 0.002, cy - 0.023]], 0.012, -0.002, { bevel: 0.001 });
  b.cyl("bright", 0.0032, 0.0032, 0.036, 0, cy, c1, 10);
  b.part("cylinder", 0, cy, (c0 + c1) / 2, "crane");
  b.lathe(m, [[0.018, c0], [0.0215, c0 + 0.0025], [0.0215, c1 - 0.0025], [0.0192, c1]], 0, cy, 30);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const x = Math.sin(a) * 0.0127, y = cy + Math.cos(a) * 0.0127;
    b.cyl("black", 0.0058, 0.0058, 0.002, x, y, c1 - 0.0016, 12);
    b.cyl("brass", 0.0066, 0.0066, 0.0016, x, y, c0 - 0.0012, 12);
    if (b.lod === 0) b.box("black", 0.0024, 0.0008, 0.04, Math.sin(a + PI / 5) * 0.0216, cy + Math.cos(a + PI / 5) * 0.0216, (c0 + c1) / 2, 0, 0, -(a + PI / 5));
  }
  b.cyl("bright", 0.0045, 0.0045, 0.002, 0, cy, c1 - 0.0005, 12);
  // a speedloader, only seen during the reload
  b.part("loader", 0, cy, -0.06);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    b.cyl("hull", 0.0055, 0.0055, 0.056, Math.sin(a) * 0.0127, cy + Math.cos(a) * 0.0127, -0.07, 12);
    b.cyl("brass", 0.0064, 0.0064, 0.008, Math.sin(a) * 0.0127, cy + Math.cos(a) * 0.0127, -0.078, 12);
  }
  b.lathe("poly", [[0.004, -0.106], [0.011, -0.104], [0.012, -0.094], [0.016, -0.09], [0.016, -0.078], [0.004, -0.078]], 0, cy, 18);
  b.anchor("loaderHold", 0, cy, -0.098, [0.2, 0.3, 1], [-0.9, -0.3, 0.3], "pinch", { r: 0.012 });
  b.base();
  return { kind: "revolver", scale: 1.4, style: "revolver", sightY: 0.0222, sightF: c0 - 0.006, hidden: ["loader"] };
};

/* ── the AR family ───────────────────────────────────────────────────── */

/*
 * Upper, lower, buffer tube and grip — the parts every AR-pattern gun here
 * shares. Returns the heights later parts sit on.
 */
function arReceiver(b, o = {}) {
  const m = o.mat ?? "alu";
  // lower: fire-control housing, magazine well with its flare, rear tang
  b.side(m, [
    [-0.098, -0.0105], [0.118, -0.0105], [0.125, -0.016, 0.003], [0.125, -0.031, 0.002], [0.118, -0.036],
    [0.118, -0.07, 0.002], [0.123, -0.079, 0.002], [0.04, -0.079, 0.002], [0.044, -0.07], [0.044, -0.046],
    [-0.006, -0.046], [-0.035, -0.046], [-0.064, -0.038, 0.005], [-0.09, -0.028, 0.006], [-0.098, -0.02, 0.004],
  ], 0.0235, 0, { bevel: 0.0011 });
  b.side(m, [[0.0405, -0.07], [0.1235, -0.07], [0.124, -0.079, 0.002], [0.0395, -0.079, 0.002]], 0.027, 0, { bevel: 0.0012 });
  // the trigger guard bar
  b.side(m, [[0.046, -0.0655], [0.046, -0.0728, 0.002], [-0.011, -0.0728, 0.005], [-0.018, -0.065, 0.002], [-0.018, -0.056], [-0.01, -0.056], [-0.006, -0.0655]], 0.0115, 0, { bevel: 0.001 });
  // upper
  b.side(m, [[-0.098, -0.0105], [0.122, -0.0105], [0.122, 0.0185], [-0.098, 0.0185]], 0.026, 0, { bevel: 0.0013 });
  rail(b, m, -0.097, 0.121, { y: 0.0185 });
  // ejection port (open), the dust cover swung down, the brass deflector, the forward assist
  b.box("black", 0.0012, 0.0145, 0.054, 0.0127, 0.0035, 0.042);
  b.box("steel", 0.001, 0.012, 0.055, 0.0158, -0.0085, 0.042, 0, 0, -0.75);
  b.side(m, [[-0.022, -0.003], [0.006, -0.003], [-0.001, 0.017, 0.002], [-0.022, 0.017, 0.002]], 0.0058, 0.0152, { bevel: 0.0012 });
  b.put(m, G.cyl(0.0062, 0.0062, 0.028, 14), 0.0148, 0.0062, -0.07, 0, 0.32, 0);
  b.put("steel", G.cyl(0.0068, 0.0068, 0.008, 14), 0.0175, 0.0062, -0.082, 0, 0.32, 0);
  if (b.lod === 0) {
    // takedown pins, selector, magazine catch, bolt catch
    b.pin("steel", 0.0026, 0.0255, 0, -0.024, 0.118);
    b.pin("steel", 0.0026, 0.0255, 0, -0.016, -0.084);
    b.put("steel", G.cylX(0.0055, 0.003, 14), -0.0128, -0.028, -0.034);
    b.box("steel", 0.0024, 0.0042, 0.018, -0.0135, -0.028, -0.026, 0.35, 0, 0);
    b.put("steel", G.cylX(0.0042, 0.004, 12), 0.0135, -0.03, 0.05);
    b.box("steel", 0.0022, 0.016, 0.009, -0.0127, -0.026, 0.038);
  }
  // buffer tube and castle nut
  if (o.tube !== false) {
    b.cyl(m, 0.0145, 0.0145, (o.tubeLen ?? 0.2), 0, -0.003, -0.098 - (o.tubeLen ?? 0.2), 18);
    b.lathe("steel", [[0.0165, -0.108], [0.0172, -0.106], [0.0172, -0.1], [0.0165, -0.098]], 0, -0.003, 18);
  }
  const g = o.grip ?? { f: -0.006, y: -0.044, rake: 0.36, len: 0.097, depth: 0.045 };
  const gR = pistolGrip(b, o.gripMat ?? "poly", g, 0.0295);
  trigger(b, "steel", 0.006, -0.046);
  // the charging handle, pulled during the reload
  b.part("handle", 0, 0.011, -0.098);
  b.box(m, 0.012, 0.0068, 0.03, 0, 0.0115, -0.104);
  b.box(m, 0.036, 0.0055, 0.0095, 0, 0.0118, -0.117);
  b.anchor("pull", -0.012, 0.012, -0.12, [0.8, 0.45, -0.25], [-0.25, 0.75, -0.5], "pinch", { r: 0.006 });
  b.base();
  // the bolt carrier, glinting in the port; it is what blows back on a shot
  b.part("bolt", 0, 0, 0.042);
  b.box("bright", 0.0012, 0.011, 0.05, 0.0129, 0.0035, 0.042);
  if (b.lod === 0) b.post("bright", 0.0024, 0.0024, 0.0015, 0.0138, 0.0035, 0.024, 10, 0, PI / 2);
  b.base();
  b.mark("eject", 0.016, 0.004, 0.042);
  return { gR, railY: 0.0185 + 0.0049 };
}

/** the M4's collapsible stock on the buffer tube */
function ctrStock(b, mat = "poly", pos = 0) {
  const d = -pos; // slide it out along the tube
  b.side(mat, [
    [-0.186 + d, 0.0195], [-0.218 + d, 0.0255, 0.004], [-0.336 + d, 0.028, 0.006], [-0.352 + d, 0.03, 0.004],
    [-0.352 + d, -0.098, 0.004], [-0.331 + d, -0.104, 0.008], [-0.292 + d, -0.09], [-0.232 + d, -0.04, 0.01],
    [-0.2 + d, -0.026, 0.008], [-0.186 + d, -0.019, 0.006],
  ], 0.041, 0, { bevel: 0.0035, segs: 2, smooth: 34, holes: [[[-0.318 + d, -0.07], [-0.268 + d, -0.034], [-0.318 + d, -0.034]]], hr: 0.004 });
  b.side(mat, [[-0.351 + d, 0.03], [-0.366 + d, 0.029, 0.003], [-0.366 + d, -0.1, 0.003], [-0.351 + d, -0.101]], 0.045, 0, { bevel: 0.003, segs: 2 });
  if (b.lod === 0) b.box("steel", 0.005, 0.006, 0.03, 0, -0.022, -0.21 + d);
}

/*
 * The flat-top carbine: m27, swat556, smr and hamr are all this with
 * different furniture.
 */
function arCarbine(b, o) {
  const m = o.mat ?? "alu";
  const { railY } = arReceiver(b, { mat: m, gripMat: o.gripMat, tubeLen: o.tubeLen });
  const hg0 = 0.122, hg1 = o.hgEnd ?? 0.345;
  if (o.hg === "quad") {
    b.front(m, rrect(0.044, 0.044, 0.007, 0, -0.002), hg0, hg1, 0, 0, { bevel: 0.0015 });
    rail(b, m, hg0 + 0.002, hg1 - 0.002, { y: 0.020 });
    rail(b, m, hg0 + 0.012, hg1 - 0.012, { x: 0.022, y: -0.002, side: "right" });
    rail(b, m, hg0 + 0.012, hg1 - 0.012, { x: -0.022, y: -0.002, side: "left" });
    rail(b, m, hg0 + 0.012, hg1 - 0.002, { y: -0.024, side: "bottom" });
  } else {
    // a slim free-float tube, octagonal, with M-LOK slots
    b.front(m, ngon(8, 0.0235, PI / 8, 0.002, 0, -0.002), hg0, hg1, 0, 0, { bevel: 0.0012 });
    rail(b, m, hg0 + 0.002, hg1 - 0.002, { y: 0.0195 });
    if (b.lod === 0) {
      const n = Math.floor((hg1 - hg0 - 0.05) / 0.034);
      for (let i = 0; i < n; i++) {
        const f = hg0 + 0.04 + i * 0.034;
        for (const a of [PI / 4, -PI / 4, PI * 0.75, -PI * 0.75]) {
          b.box("black", 0.0016, 0.0062, 0.022, Math.sin(a) * 0.0213, -0.002 + Math.cos(a) * 0.0213, f, 0, 0, -a);
        }
      }
    }
  }
  b.lathe(m, [[0.0105, hg1 - 0.001], [0.0215, hg1], [0.0215, hg1 + 0.004], [0.0105, hg1 + 0.0045]], 0, -0.002, 18);
  // barrel past the handguard, gas block if it shows, muzzle device
  const bl = o.barrel ?? 0.43;
  b.cyl("steel", 0.0093, 0.0093, bl - hg1, 0, 0, hg1, 16);
  if (o.muzzle === "brake") brake(b, "steel", bl, 0.0118, 0.055, 3);
  else if (o.muzzle === "can") suppressor(b, "steel", bl, 0.018, 0.16);
  else birdcage(b, bl);
  const mz = bl + (o.muzzle === "can" ? 0.16 : 0.052);
  b.mark("muzzle", 0, 0, mz);
  // sights
  let sy = 0.066;
  if (o.optic === "dot") { sy = 0.0705; redDot(b, -0.02, railY, sy); }
  else if (o.optic === "holo") { sy = 0.069; holo(b, -0.035, railY, sy); }
  else if (o.optic === "acog") { sy = 0.064; acog(b, -0.03, railY, sy); }
  else if (o.optic === "scope") { sy = 0.071; scope(b, -0.13, 0.17, sy, railY, { obj: 0.0215, eye: 0.0185, tube: 0.0127 }); }
  if (o.optic) {
    // flip-up irons lie folded under an optic
    b.box(m, 0.016, 0.006, 0.026, 0, railY + 0.003, -0.085);
    b.box(m, 0.016, 0.006, 0.018, 0, railY + 0.003, hg1 - 0.016);
  } else {
    rearSight(b, m, -0.083, railY, sy);
    frontSight(b, m, hg1 - 0.016, 0.0195 + 0.0049, sy);
  }
  if (o.stock !== false) ctrStock(b, o.stockMat ?? "poly", o.stockPos ?? 0);
  // left hand on the handguard
  if (o.vgrip) vgrip(b, o.gripMat ?? "poly", o.vgrip, -0.024 - 0.0049, 0.07);
  else foreHand(b, o.handF ?? 0.25, -0.002, 0.024);
  return { sy, mz };
}

/** the support hand cupped under a round handguard or pump (axis at y, radius r) */
function foreHand(b, f, y, r, grip = "fore") {
  return b.anchor("gripL", 0, y, f, [0.72, -0.68, 0.12], [-0.68, -0.72, 0], grip, { r });
}

/** a 30-round polymer magazine in an AR well */
function arMag(b, o = {}) {
  b.part("mag", 0, -0.04, 0.081);
  curvedMag(b, o.mat ?? "poly", { fr: 0.047, ff: 0.115, y: -0.034, len: o.len ?? 0.172, curve: o.curve ?? 0.048, w: 0.0215, ribs: o.ribs ?? 3, baseMat: o.baseMat ?? o.mat ?? "poly" });
  b.base();
}

R.m27 = (b) => {
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.33, barrel: 0.42 });
  arMag(b, {});
  return { kind: "ar", scale: 1.3, style: "mag", sightY: sy, sightF: -0.083 };
};

R.swat556 = (b) => {
  // a burst-fire AR: long free-float M-LOK tube, red dot, slim muzzle brake
  const { sy } = arCarbine(b, { hg: "mlok", hgEnd: 0.37, barrel: 0.44, muzzle: "brake", optic: "dot", handF: 0.27, stockMat: "poly" });
  arMag(b, { ribs: 2 });
  return { kind: "ar", scale: 1.3, style: "mag", sightY: sy, sightF: -0.02 };
};

R.smr = (b) => {
  // a marksman AR: long rail, longer barrel with a brake, a low-power scope
  const { sy } = arCarbine(b, { hg: "mlok", hgEnd: 0.4, barrel: 0.52, muzzle: "brake", optic: "scope", handF: 0.29, mat: "alu", gripMat: "polyFDE", stockMat: "polyFDE" });
  b.part("mag", 0, -0.04, 0.081);
  curvedMag(b, "poly", { fr: 0.047, ff: 0.115, y: -0.034, len: 0.118, curve: 0.012, w: 0.0215, ribs: 2 });
  b.base();
  return { kind: "ar", scale: 1.26, style: "mag", sightY: sy, sightF: -0.13, scope: true };
};

/** a Beta C-Mag: two drums either side of a feed tower */
function twinDrum(b, o) {
  const { f, y, R, gap = 0.028 } = o;
  b.part("mag", 0, -0.04, f);
  b.side("poly", [[f - 0.034, -0.032], [f + 0.034, -0.032], [f + 0.036, y + 0.01, 0.006], [f - 0.036, y + 0.01, 0.006]], 0.024, 0, { bevel: 0.0015 });
  for (const sx of [-1, 1]) {
    b.put("polySmoke", G.latheX([[0.004, -0.024], [R - 0.006, -0.024], [R, -0.018], [R, 0.018], [R - 0.006, 0.024], [0.004, 0.024]], 30), sx * (gap / 2 + 0.024), y, f);
    b.put("poly", G.latheX([[0.004, 0], [R * 0.45, 0], [R * 0.42, 0.004], [0.004, 0.005]], 20), sx * (gap / 2 + 0.048), y, f, 0, sx > 0 ? 0 : PI, 0);
  }
  b.anchor("magHold", 0, y - R * 0.6, f, [0.95, 0.3, 0], [-0.3, -0.95, 0], "mag", { r: 0.04 });
  b.base();
}

R.hamr = (b) => {
  // an AR light machine gun: quad rail, heavy barrel, bipod, a hundred rounds in a twin drum
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.36, barrel: 0.5, optic: "acog", vgrip: 0.27, stockMat: "poly" });
  b.cyl("steel", 0.0118, 0.0118, 0.08, 0, 0, 0.36, 18);
  bipod(b, 0.355, -0.03, { len: 0.17 });
  twinDrum(b, { f: 0.081, y: -0.13, R: 0.062 });
  return { kind: "lmg", scale: 1.25, style: "mag", sightY: sy, sightF: -0.03, magPull: 0.06 };
};

R.peacekeeper = (b) => {
  // a sleek SMG-calibre carbine: smooth shrouded handguard, holographic sight, short barrel
  const { sy } = arCarbine(b, { hg: "mlok", hgEnd: 0.3, barrel: 0.335, optic: "holo", handF: 0.23, gripMat: "polyGrey", stockMat: "polyGrey", stockPos: 0.03 });
  // the shroud that makes it look like one piece
  b.side("polyGrey", [[0.124, -0.026], [0.29, -0.026], [0.3, -0.016, 0.004], [0.3, 0.012], [0.124, 0.012]], 0.05, 0, { bevel: 0.004, segs: 2, smooth: 36 });
  b.part("mag", 0, -0.04, 0.081);
  curvedMag(b, "polyGrey", { fr: 0.047, ff: 0.115, y: -0.034, len: 0.16, curve: 0.04, w: 0.0215, ribs: 3, baseMat: "poly" });
  b.base();
  return { kind: "smg", scale: 1.32, style: "mag", sightY: sy, sightF: -0.035 };
};

/* ── the AK family ───────────────────────────────────────────────────── */

/*
 * A Kalashnikov: stamped receiver with its domed dust cover, the big selector
 * lever on the right, gas tube over the barrel, the reciprocating charging
 * handle on the carrier (which is what blows back here).
 */
function akRifle(b, o = {}) {
  const sc = o.k ?? 1; // the Saiga is the same rifle, a size up
  const w = 0.03 * sc;
  const st = "steel";
  // receiver and dust cover
  b.side(st, [[-0.135, 0.0], [0.115, 0.0], [0.115, -0.03 * sc], [0.1, -0.032 * sc], [0.03, -0.032 * sc], [-0.03, -0.031 * sc], [-0.135, -0.026 * sc]], w, 0, { bevel: 0.0012 });
  b.front(st, [[-w / 2, -0.001], [w / 2, -0.001], [w / 2, 0.006, 0.002], [w * 0.36, 0.016 * sc, 0.006], [-w * 0.36, 0.016 * sc, 0.006], [-w / 2, 0.006, 0.002]], -0.128, 0.075, 0, 0, { bevel: 0.001, segs: 2, smooth: 30 });
  b.box(st, w * 0.5, 0.006, 0.012, 0, 0.004, -0.134);
  if (o.topRail) rail(b, st, -0.11, 0.07, { y: 0.016 * sc });
  // rear sight block on the trunnion, with its leaf
  b.side(st, [[0.075, 0.0], [0.118, 0.0], [0.118, 0.022 * sc, 0.004], [0.075, 0.016 * sc, 0.004]], w * 0.86, 0, { bevel: 0.0015 });
  b.box(st, 0.012, 0.004, 0.04, 0, 0.022 * sc + 0.002, 0.098, -0.06, 0, 0);
  // selector lever, magazine catch, ejection gap with the carrier showing
  b.side(st, [[-0.12, -0.002], [0.028, -0.006], [0.03, -0.0105], [-0.118, -0.0085]], 0.0016, w / 2 + 0.0009, { bevel: 0.0004 });
  b.box(st, 0.012, 0.006, 0.01, 0, -0.033 * sc, -0.0);
  b.box("black", 0.0012, 0.008, 0.07, w / 2 + 0.0002, -0.002, 0.02);
  // trigger guard, grip, trigger
  guard(b, st, -0.026, 0.026, -0.03 * sc, -0.054 * sc, { w: 0.011, t: 0.0035, r: 0.006 });
  const grip = o.grip ?? { f: -0.032, y: -0.03 * sc, rake: 0.42, len: 0.094, depth: 0.036, ridges: [], swell: 0.003 };
  b.side(o.gripMat ?? o.furn, gripPts(grip), 0.03, 0, { bevel: 0.005, segs: 2, smooth: 36 });
  gripHand(b, grip, 0.42);
  trigger(b, st, 0.006, -0.031 * sc, { h: 0.018 });
  // gas block, gas tube, handguards in the furniture
  b.cyl(st, 0.0105 * sc, 0.0105 * sc, 0.21, 0, 0.026 * sc, 0.1, 16);
  b.side(st, [[0.285, -0.004], [0.32, -0.004], [0.32, 0.034 * sc], [0.3, 0.034 * sc], [0.285, 0.018]], 0.02 * sc, 0, { bevel: 0.0014 });
  const fu = o.furn;
  b.lathe(fu, [[0.013 * sc, 0.128], [0.0155 * sc, 0.132, 1], [0.0165 * sc, 0.2, 1], [0.0155 * sc, 0.265, 1], [0.012 * sc, 0.272]], 0, 0.026 * sc, 18);
  b.front(fu, [[-0.022 * sc, -0.026 * sc, 0.008], [0.022 * sc, -0.026 * sc, 0.008], [0.023 * sc, 0.012, 0.003], [0.012, 0.014], [0.012, 0.002], [-0.012, 0.002], [-0.012, 0.014], [-0.023 * sc, 0.012, 0.003]], 0.118, 0.282, 0, 0, { bevel: 0.002, segs: 2, smooth: 34 });
  if (b.lod === 0 && fu !== "wood") for (const f of [0.15, 0.19, 0.23]) b.box("black", 0.045 * sc + 0.001, 0.004, 0.012, 0, -0.012, f);
  // barrel, front sight base, muzzle device
  const bl = o.barrel ?? 0.415;
  b.cyl(st, 0.0085 * sc, 0.0085 * sc, bl - 0.28, 0, 0, 0.28, 16);
  b.side(st, [[bl - 0.042, -0.012 * sc], [bl - 0.01, -0.012 * sc], [bl - 0.012, 0.012], [bl - 0.02, 0.034 * sc - 0.002], [bl - 0.03, 0.034 * sc - 0.002], [bl - 0.035, 0.012]], 0.016 * sc, 0, { bevel: 0.0012 });
  b.box(st, 0.0024, 0.01, 0.0024, 0, 0.03 * sc, bl - 0.025);
  for (const sx of [-1, 1]) b.box(st, 0.0022, 0.014, 0.01, sx * 0.0055, 0.03 * sc, bl - 0.025);
  let mz = bl;
  if (o.muzzle === "brake") { brake(b, st, bl, 0.016 * sc, 0.07, 3); mz = bl + 0.07; }
  else {
    b.lathe(st, [[0.0105, bl], [0.0112, bl + 0.004], [0.0112, bl + 0.03], [0.009, bl + 0.034]], 0, 0, 16);
    b.box("black", 0.004, 0.003, 0.016, 0, 0.0105, bl + 0.02);
    bore(b, bl + 0.034, 0.0055);
    mz = bl + 0.034;
  }
  b.mark("muzzle", 0, 0, mz);
  b.mark("eject", w / 2 + 0.003, 0.004, 0.02);
  // the bolt carrier and its handle, on the right
  b.part("bolt", 0, 0, 0.06);
  b.box("bright", 0.0015, 0.0055, 0.068, w / 2 + 0.0004, -0.002, 0.02);
  b.box("steel", 0.014, 0.007, 0.007, w / 2 + 0.007, 0.004, 0.068);
  b.sph("steel", 0.0055, w / 2 + 0.014, 0.004, 0.068);
  b.anchor("pull", w / 2 + 0.014, 0.004, 0.068, [-0.3, 0.3, -0.9], [0.1, 1, -0.2], "pinch", { r: 0.006 });
  b.base();
  // left hand on the lower handguard
  foreHand(b, 0.2, -0.004, 0.024 * sc);
  return { mz, sy: 0.031 * sc };
}

function akStock(b, mat, sc = 1) {
  b.side(mat, [[-0.13, 0.002], [-0.142, 0.004], [-0.4, -0.012, 0.004], [-0.405, -0.024], [-0.405, -0.118 * sc, 0.006], [-0.39, -0.124 * sc], [-0.21, -0.06], [-0.142, -0.032 * sc], [-0.13, -0.03 * sc]], 0.038, 0, { bevel: 0.004, segs: 2, smooth: 34 });
  b.side("steel", [[-0.402, -0.008], [-0.412, -0.008, 0.002], [-0.412, -0.12 * sc, 0.003], [-0.402, -0.124 * sc]], 0.04, 0, { bevel: 0.0012 });
}

/** the folding skeleton stock, open */
function foldStock(b, mat, sc = 1) {
  b.box("steel", 0.026, 0.024, 0.02, 0, -0.012, -0.142);
  b.side(mat, [[-0.15, 0.006], [-0.37, -0.002, 0.006], [-0.385, -0.01, 0.004], [-0.385, -0.11 * sc, 0.006], [-0.36, -0.115 * sc, 0.006], [-0.16, -0.03, 0.004]], 0.03, 0, {
    holes: [[[-0.18, -0.012], [-0.345, -0.012], [-0.355, -0.024], [-0.355, -0.085 * sc], [-0.33, -0.088 * sc], [-0.19, -0.028]]], hr: 0.006, bevel: 0.003, segs: 2, smooth: 34,
  });
}

R.type25 = (b) => {
  // a Kalashnikov in laminated walnut, the classic banana magazine
  const { sy } = akRifle(b, { furn: "wood" });
  akStock(b, "wood");
  b.part("mag", 0, -0.04, 0.066);
  curvedMag(b, "blued", { fr: 0.034, ff: 0.099, y: -0.03, len: 0.2, curve: 0.074, w: 0.026, ribs: 3, pow: 1.3 });
  b.base();
  return { kind: "ar", scale: 1.28, style: "mag", sightY: sy, sightF: 0.098, magOut: [0, -1, -0.3] };
};

R.s12 = (b) => {
  // Saiga-12: a shotgun on the Kalashnikov action, polymer furniture, a fat box magazine
  const { sy } = akRifle(b, { furn: "poly", k: 1.12, muzzle: "brake", barrel: 0.43, topRail: true });
  foldStock(b, "poly", 1.1);
  b.part("mag", 0, -0.045, 0.07);
  curvedMag(b, "poly", { fr: 0.03, ff: 0.112, y: -0.034, len: 0.165, curve: 0.03, w: 0.04, ribs: 2, base: 0.012 });
  b.base();
  return { kind: "shotgun", scale: 1.26, style: "mag", sightY: sy, sightF: 0.1, magOut: [0, -1, -0.25] };
};

/* ── SCAR-H, FAL, Tavor ──────────────────────────────────────────────── */

R.scarh = (b) => {
  const up = "aluFDE", lo = "polyFDE";
  // the long monolithic upper, full-length top rail, rails at the front
  b.side(up, [[-0.105, -0.012], [0.28, -0.012], [0.285, -0.004, 0.004], [0.285, 0.022], [-0.105, 0.022]], 0.034, 0, { bevel: 0.0022, segs: 2 });
  rail(b, up, -0.104, 0.284, { y: 0.022 });
  rail(b, up, 0.16, 0.27, { x: 0.017, y: 0.004, side: "right" });
  rail(b, up, 0.16, 0.27, { x: -0.017, y: 0.004, side: "left" });
  rail(b, up, 0.13, 0.27, { y: -0.012, side: "bottom" });
  b.box("black", 0.0012, 0.014, 0.05, 0.0172, 0.004, 0.04);
  // lower: fire control group, magazine well
  b.side(lo, [[-0.1, -0.012], [0.12, -0.012], [0.122, -0.03], [0.116, -0.038], [0.116, -0.078, 0.003], [0.04, -0.078, 0.003], [0.04, -0.05], [-0.01, -0.05], [-0.06, -0.044, 0.006], [-0.1, -0.03, 0.008]], 0.031, 0, { bevel: 0.0025, segs: 2 });
  guard(b, lo, -0.016, 0.042, -0.048, -0.074, { w: 0.013, t: 0.0045, r: 0.008 });
  const grip = { f: -0.01, y: -0.048, rake: 0.36, len: 0.096, depth: 0.046, ridges: [0.4], bump: 0.002 };
  b.side(lo, gripPts(grip), 0.031, 0, { bevel: 0.0045, segs: 2, smooth: 36 });
  gripHand(b, grip, 0.42);
  trigger(b, "steel", 0.006, -0.05);
  b.put("steel", G.cylX(0.006, 0.004, 14), -0.017, -0.03, -0.03);
  b.box("steel", 0.003, 0.004, 0.02, -0.018, -0.03, -0.022, 0.4, 0, 0);
  // barrel and flash hider
  b.cyl("steel", 0.0105, 0.0105, 0.12, 0, 0, 0.284, 16);
  b.lathe("steel", [[0.011, 0.4], [0.0125, 0.404], [0.0125, 0.455], [0.0105, 0.46]], 0, 0, 16);
  for (let i = 0; i < 4; i++) b.box("black", 0.0026, 0.026, 0.0028, Math.cos(i * PI / 2) * 0.012, Math.sin(i * PI / 2) * 0.012, 0.44, 0, 0, i * PI / 2);
  bore(b, 0.46, 0.006);
  b.mark("muzzle", 0, 0, 0.46);
  b.mark("eject", 0.02, 0.004, 0.04);
  // sights folded up for use
  rearSight(b, up, -0.088, 0.0269, 0.066);
  frontSight(b, up, 0.27, 0.0269, 0.066);
  // side-folding stock with its cheek riser and butt pad
  b.side(up, [[-0.105, 0.016], [-0.135, 0.016], [-0.135, -0.03], [-0.105, -0.03]], 0.03, 0, { bevel: 0.002 });
  b.side(lo, [[-0.135, 0.02], [-0.32, 0.028, 0.006], [-0.338, 0.03], [-0.338, -0.11, 0.006], [-0.31, -0.114], [-0.24, -0.05, 0.02], [-0.16, -0.03, 0.01], [-0.135, -0.028]], 0.036, 0, {
    holes: [[[-0.2, -0.008], [-0.29, -0.006], [-0.3, -0.03], [-0.3, -0.07], [-0.24, -0.035]]], hr: 0.006, bevel: 0.004, segs: 2, smooth: 34,
  });
  b.side("poly", [[-0.337, 0.03], [-0.352, 0.03, 0.003], [-0.352, -0.112, 0.003], [-0.337, -0.112]], 0.04, 0, { bevel: 0.003, segs: 2 });
  // the reciprocating charging handle on the left
  b.part("handle", -0.017, 0.012, 0.11);
  b.box("steel", 0.008, 0.006, 0.012, -0.021, 0.012, 0.11);
  b.box("steel", 0.006, 0.012, 0.008, -0.026, 0.012, 0.114, 0, 0, 0.3);
  b.anchor("pull", -0.026, 0.012, 0.112, [0.9, 0.1, -0.3], [-0.1, 1, 0], "pinch", { r: 0.006 });
  b.base();
  b.part("mag", 0, -0.045, 0.078);
  curvedMag(b, "poly", { fr: 0.043, ff: 0.113, y: -0.035, len: 0.14, curve: 0.014, w: 0.026, ribs: 2 });
  b.base();
  foreHand(b, 0.215, 0.004, 0.024);
  return { kind: "ar", scale: 1.27, style: "mag", sightY: 0.066, sightF: -0.088, handleTravel: 0.07 };
};

R.faldsw = (b) => {
  // FN FAL: long steel receiver with its carry handle, vented handguard, 20-round box
  b.side("steel", [[-0.12, -0.012], [0.135, -0.012], [0.135, 0.016], [0.12, 0.022, 0.004], [-0.105, 0.022, 0.004], [-0.12, 0.012]], 0.028, 0, { bevel: 0.0014, segs: 2 });
  rail(b, "alu", -0.1, 0.06, { y: 0.022 });
  b.box("black", 0.0012, 0.014, 0.05, 0.0142, 0.004, 0.035);
  b.side("alu", [[-0.1, -0.012], [0.095, -0.012], [0.11, -0.018], [0.11, -0.074, 0.003], [0.03, -0.074, 0.003], [0.03, -0.05], [-0.06, -0.046, 0.006], [-0.1, -0.028, 0.006]], 0.026, 0, { bevel: 0.0016 });
  guard(b, "alu", -0.016, 0.034, -0.046, -0.07, { w: 0.011, r: 0.008 });
  const grip = { f: -0.012, y: -0.046, rake: 0.36, len: 0.095, depth: 0.044 };
  b.side("poly", gripPts(grip), 0.03, 0, { bevel: 0.0045, segs: 2, smooth: 36 });
  gripHand(b, grip, 0.42);
  trigger(b, "steel", 0.006, -0.047);
  // the carry handle, folded up
  b.side("poly", [[-0.02, 0.022], [0.0, 0.054, 0.006], [0.08, 0.054, 0.006], [0.1, 0.022]], 0.012, -0.004, { holes: [[[0.004, 0.026], [0.012, 0.044, 0.004], [0.07, 0.044, 0.004], [0.084, 0.026]]], bevel: 0.002, segs: 2 });
  // vented polymer handguard, gas regulator, front sight, long flash hider
  b.front("poly", rrect(0.046, 0.05, 0.012, 0, -0.004), 0.135, 0.34, 0, 0, { bevel: 0.003, segs: 2, smooth: 34 });
  if (b.lod === 0) for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) b.box("black", 0.002, 0.006, 0.022, sx * 0.0232, 0.008, 0.16 + i * 0.03);
  b.cyl("steel", 0.0098, 0.0098, 0.2, 0, 0, 0.34, 16);
  b.side("steel", [[0.34, -0.012], [0.372, -0.012], [0.372, 0.012], [0.362, 0.044], [0.35, 0.044], [0.345, 0.012]], 0.02, 0, { bevel: 0.0015 });
  frontSight(b, "steel", 0.357, 0.042, 0.064, { w: 0.016 });
  b.lathe("steel", [[0.0108, 0.54], [0.012, 0.544], [0.012, 0.6], [0.0102, 0.605]], 0, 0, 16);
  for (let i = 0; i < 4; i++) b.box("black", 0.0024, 0.03, 0.0026, Math.cos(i * PI / 2 + PI / 4) * 0.0116, Math.sin(i * PI / 2 + PI / 4) * 0.0116, 0.585, 0, 0, i * PI / 2 + PI / 4);
  bore(b, 0.605, 0.0058);
  b.mark("muzzle", 0, 0, 0.605);
  b.mark("eject", 0.016, 0.004, 0.035);
  acog(b, -0.04, 0.0269, 0.064);
  // the fixed stock
  b.side("poly", [[-0.12, 0.012], [-0.13, 0.014], [-0.39, 0.004, 0.006], [-0.4, -0.004], [-0.4, -0.12, 0.006], [-0.385, -0.124], [-0.2, -0.05, 0.02], [-0.13, -0.03]], 0.038, 0, { bevel: 0.004, segs: 2, smooth: 34 });
  b.side("poly", [[-0.398, 0.004], [-0.41, 0.003, 0.003], [-0.41, -0.122, 0.003], [-0.398, -0.124]], 0.042, 0, { bevel: 0.003 });
  // the folding charging handle on the left
  b.part("handle", -0.015, 0.006, 0.11);
  b.box("steel", 0.012, 0.005, 0.008, -0.02, 0.006, 0.11);
  b.box("steel", 0.004, 0.014, 0.006, -0.026, 0.0, 0.11);
  b.anchor("pull", -0.026, 0.004, 0.11, [0.9, 0.2, -0.3], [-0.1, 1, 0], "pinch", { r: 0.006 });
  b.base();
  b.part("mag", 0, -0.04, 0.07);
  curvedMag(b, "steel", { fr: 0.033, ff: 0.105, y: -0.032, len: 0.13, curve: 0.01, w: 0.025, ribs: 2 });
  b.base();
  foreHand(b, 0.25, -0.004, 0.025);
  return { kind: "ar", scale: 1.22, style: "mag", sightY: 0.064, sightF: -0.04, handleTravel: 0.07 };
};

R.mtar = (b) => {
  // Tavor X95: a bullpup — action and magazine behind the grip, a guard that closes round the whole hand
  const body = "poly";
  b.side(body, [
    [-0.365, 0.014], [0.112, 0.016], [0.118, -0.012, 0.006], [0.11, -0.032, 0.006], [0.03, -0.034], [-0.085, -0.034],
    [-0.09, -0.058], [-0.158, -0.058], [-0.163, -0.042], [-0.24, -0.05, 0.02], [-0.33, -0.088, 0.01], [-0.365, -0.096, 0.006],
  ], 0.05, 0, { bevel: 0.005, segs: 2, smooth: 36 });
  b.side("poly", [[-0.364, 0.012], [-0.376, 0.011, 0.003], [-0.376, -0.094, 0.003], [-0.364, -0.096]], 0.054, 0, { bevel: 0.003 });
  rail(b, "alu", -0.21, 0.11, { y: 0.016 });
  b.box("black", 0.0014, 0.016, 0.05, 0.0252, -0.006, -0.18);
  const grip = { f: -0.01, y: -0.033, rake: 0.24, len: 0.092, depth: 0.046, ridges: [0.38, 0.66] };
  b.side(body, gripPts(grip), 0.03, 0, { bevel: 0.0045, segs: 2, smooth: 36 });
  gripHand(b, grip, 0.42);
  trigger(b, "steel", 0.008, -0.034);
  b.side(body, [[0.03, -0.034], [0.042, -0.034], [0.034, -0.122, 0.014], [-0.046, -0.138, 0.008], [-0.052, -0.13], [0.02, -0.116, 0.01], [0.024, -0.04]], 0.014, 0, { bevel: 0.002, segs: 2, smooth: 34 });
  b.cyl("steel", 0.0095, 0.0095, 0.16, 0, 0, 0.11, 16);
  birdcage(b, 0.27);
  b.mark("muzzle", 0, 0, 0.322);
  b.mark("eject", 0.027, -0.004, -0.18);
  redDot(b, -0.01, 0.0209, 0.054, { r: 0.0135 });
  b.part("handle", -0.025, 0.0, 0.085);
  b.box("steel", 0.012, 0.006, 0.008, -0.03, 0.0, 0.085);
  b.anchor("pull", -0.035, 0.0, 0.085, [0.9, 0.2, -0.3], [-0.1, 1, 0], "pinch", { r: 0.006 });
  b.base();
  b.part("bolt", 0, 0, -0.18);
  b.box("bright", 0.0012, 0.011, 0.044, 0.0254, -0.006, -0.18);
  b.base();
  b.part("mag", 0, -0.06, -0.124);
  curvedMag(b, "poly", { fr: -0.158, ff: -0.09, y: -0.05, len: 0.16, curve: 0.045, w: 0.0215, ribs: 3 });
  b.base();
  foreHand(b, 0.075, -0.01, 0.026);
  return { kind: "ar", scale: 1.3, style: "mag", sightY: 0.054, sightF: -0.01, handleTravel: 0.06 };
};

/* ── submachine guns ─────────────────────────────────────────────────── */

const smgMag = (b, mat, len, curve, o = {}) => {
  b.part("mag", 0, -0.04, 0.075);
  curvedMag(b, mat, { fr: 0.052, ff: 0.1, y: -0.034, len, curve, w: 0.02, ribs: o.ribs ?? 2, baseMat: o.baseMat ?? "poly" });
  b.base();
};

R.msmc = (b) => {
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.24, barrel: 0.27, optic: "dot", handF: 0.19, tubeLen: 0.15, stockPos: 0.05 });
  smgMag(b, "steel", 0.14, 0.03);
  return { kind: "smg", scale: 1.35, style: "mag", sightY: sy, sightF: -0.02 };
};

R.skorpion = (b) => {
  const { sy } = arCarbine(b, { hg: "mlok", hgEnd: 0.22, barrel: 0.25, optic: "holo", handF: 0.18, tubeLen: 0.14, gripMat: "polyGrey", stockMat: "polyGrey", stockPos: 0.06 });
  smgMag(b, "polySmoke", 0.15, 0.035, { baseMat: "polyGrey" });
  return { kind: "smg", scale: 1.36, style: "mag", sightY: sy, sightF: -0.035 };
};

R.vectork10 = (b) => {
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.22, barrel: 0.26, optic: "dot", muzzle: "brake", handF: 0.19, tubeLen: 0.15 });
  // the Vector's deep angular nose under the barrel
  b.side("poly", [[0.122, -0.024], [0.205, -0.024], [0.21, -0.05, 0.006], [0.16, -0.098, 0.01], [0.125, -0.07, 0.006]], 0.042, 0, { bevel: 0.004, segs: 2, smooth: 34 });
  smgMag(b, "poly", 0.16, 0.004);
  return { kind: "smg", scale: 1.34, style: "mag", sightY: sy, sightF: -0.02 };
};

R.mp7 = (b) => {
  const { sy } = arCarbine(b, { hg: "mlok", hgEnd: 0.2, barrel: 0.24, optic: "dot", vgrip: 0.165, gripMat: "polyGrey", stockMat: "polyGrey", stockPos: 0.07, tubeLen: 0.12 });
  smgMag(b, "polyGrey", 0.12, 0.01);
  return { kind: "smg", scale: 1.38, style: "mag", sightY: sy, sightF: -0.02 };
};

R.pdw57 = (b) => {
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.25, barrel: 0.28, optic: "holo", handF: 0.2, tubeLen: 0.15, stockPos: 0.04 });
  b.part("mag", 0, -0.04, 0.081);
  drumMag(b, "poly", { f: 0.088, y: -0.118, R: 0.064, w: 0.05, neckF0: 0.05, neckF1: 0.112, neckY: -0.07, wellY: -0.034 });
  b.base();
  return { kind: "smg", scale: 1.34, style: "mag", sightY: sy, sightF: -0.035 };
};

R.chicom = (b) => {
  const meta = R.mtar(b);
  b.cyl("steel", 0.017, 0.017, 0.15, 0, 0, 0.115, 18); // a heavy barrel shroud
  return { ...meta, kind: "smg", scale: 1.34 };
};

/* ── light machine guns ──────────────────────────────────────────────── */

/** a hundred-round box under the receiver, with the belt going up into it */
function ammoBox(b, mat, f0, f1, yTop, yBot, w = 0.06) {
  b.part("mag", 0, yTop, (f0 + f1) / 2);
  b.side(mat, [[f0, yTop], [f1, yTop], [f1 + 0.004, yBot, 0.006], [f0 - 0.004, yBot, 0.006]], w, -0.008, { bevel: 0.003, segs: 2 });
  if (b.lod === 0) for (let i = 0; i < 5; i++) b.cyl("brass", 0.0045, 0.0045, 0.012, -0.042, yTop + 0.006 + i * 0.002, f0 + 0.02 + i * 0.012, 10);
  b.anchor("magHold", -0.008, (yTop + yBot) / 2, (f0 + f1) / 2, [0.95, 0.3, 0], [-0.3, -0.95, 0], "mag", { r: 0.035 });
  b.base();
}

R.lsat = (b) => {
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.4, barrel: 0.52, optic: "acog", vgrip: 0.3, tubeLen: 0.22 });
  b.cyl("steel", 0.0125, 0.0125, 0.12, 0, 0, 0.4, 18);
  bipod(b, 0.395, -0.03, { len: 0.18 });
  b.side("alu", [[-0.04, 0.03], [-0.02, 0.07, 0.008], [0.08, 0.07, 0.008], [0.1, 0.03]], 0.012, 0, { holes: [[[-0.016, 0.034], [-0.004, 0.06, 0.004], [0.07, 0.06, 0.004], [0.084, 0.034]]], bevel: 0.002 });
  ammoBox(b, "poly", 0.04, 0.13, -0.034, -0.15);
  return { kind: "lmg", scale: 1.24, style: "mag", sightY: sy, sightF: -0.03, magPull: 0.05 };
};

R.mk48 = (b) => {
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.42, barrel: 0.56, optic: "holo", vgrip: 0.32, mat: "steel", tubeLen: 0.22 });
  b.cyl("steel", 0.013, 0.013, 0.14, 0, 0, 0.42, 18);
  bipod(b, 0.415, -0.03, { len: 0.19 });
  // feed cover with its carry handle, and a soft pouch for the belt
  b.side("steel", [[-0.08, 0.024], [0.12, 0.024], [0.12, 0.036], [-0.07, 0.036]], 0.032, 0, { bevel: 0.002 });
  b.side("poly", [[0.2, 0.02], [0.22, 0.06, 0.008], [0.3, 0.06, 0.008], [0.32, 0.02]], 0.012, 0, { holes: [[[0.224, 0.026], [0.234, 0.05, 0.004], [0.29, 0.05, 0.004], [0.3, 0.026]]], bevel: 0.002 });
  ammoBox(b, "polyOD", 0.035, 0.14, -0.034, -0.16, 0.07);
  return { kind: "lmg", scale: 1.22, style: "mag", sightY: sy, sightF: -0.035, magPull: 0.05 };
};

R.qbb = (b) => {
  const { sy } = arCarbine(b, { hg: "mlok", hgEnd: 0.4, barrel: 0.55, optic: "acog", handF: 0.3, gripMat: "polyOD", stockMat: "polyOD", tubeLen: 0.22 });
  b.cyl("steel", 0.012, 0.012, 0.15, 0, 0, 0.4, 18);
  bipod(b, 0.395, -0.03, { len: 0.18 });
  b.part("mag", 0, -0.04, 0.081);
  drumMag(b, "polyOD", { f: 0.084, y: -0.125, R: 0.072, w: 0.056, neckF0: 0.05, neckF1: 0.112, neckY: -0.07, wellY: -0.034 });
  b.base();
  return { kind: "lmg", scale: 1.24, style: "mag", sightY: sy, sightF: -0.03, magPull: 0.05 };
};

R.infinitysprayer = (b) => {
  // a chrome machine gun that never runs dry: the infinity glows on its side
  const { sy } = arCarbine(b, { mat: "chrome", hg: "quad", hgEnd: 0.4, barrel: 0.52, optic: "holo", vgrip: 0.3, tubeLen: 0.22 });
  b.cyl("chrome", 0.0125, 0.0125, 0.12, 0, 0, 0.4, 18);
  for (const df of [-0.0105, 0.0105]) b.put("gOrange", G.torus(0.0088, 0.0017, 6, 22), 0.0138, -0.028, 0.08 + df, 0, PI / 2, 0);
  for (const sx of [-1, 1]) b.box("gOrange", 0.0012, 0.0016, 0.2, sx * 0.0226, -0.012, 0.25);
  b.ring("gOrange", 0.0135, 0.0014, 0, 0, 0.515, 6, 24);
  b.part("mag", 0, -0.04, 0.081);
  drumMag(b, "chrome", { f: 0.084, y: -0.12, R: 0.066, w: 0.05, neckF0: 0.05, neckF1: 0.112, neckY: -0.07, wellY: -0.034 });
  for (const sx of [-1, 1]) b.put("gOrange", G.torus(0.04, 0.003, 6, 30), sx * 0.0255, -0.12, 0.084, 0, PI / 2, 0);
  b.base();
  return { kind: "wonder", scale: 1.24, style: "none", sightY: sy, sightF: -0.035 };
};

/* ── shotguns ────────────────────────────────────────────────────────── */

/** a pump gun: receiver, barrel over a magazine tube, the pump the left hand rides */
function pumpGun(b, o) {
  const m = o.mat ?? "blued", fu = o.furn ?? "poly";
  b.side(m, [[-0.08, -0.03], [0.1, -0.03], [0.1, 0.012, 0.004], [0.07, 0.022, 0.01], [-0.06, 0.022, 0.006], [-0.08, 0.008]], 0.03, 0, { bevel: 0.0018, segs: 2 });
  b.box("black", 0.0012, 0.016, 0.05, 0.0152, 0.004, 0.03);
  guard(b, m, -0.02, 0.03, -0.03, -0.056, { w: 0.011, r: 0.007 });
  trigger(b, "steel", 0.006, -0.031);
  const bl = o.barrel ?? 0.46;
  b.cyl(m, 0.0115, 0.0115, bl - 0.1, 0, 0.002, 0.1, 18);
  bore(b, bl, 0.0092, 0, 0.002);
  b.sph("brass", 0.0022, 0, 0.0155, bl - 0.008);
  b.cyl(m, 0.0105, 0.0105, bl - 0.14, 0, -0.024, 0.1, 16);
  if (o.shield && b.lod === 0) {
    b.lathe("steel", [[0.0145, 0.12], [0.0152, 0.124], [0.0152, bl - 0.05], [0.0145, bl - 0.046]], 0, 0.002, 18, { phi0: -PI / 2, phiLen: PI });
    for (let i = 0; i < 7; i++) b.sph("black", 0.0032, 0, 0.0172, 0.15 + i * 0.035, 1, 0.3, 1);
  }
  b.mark("muzzle", 0, 0.002, bl);
  b.mark("eject", 0.017, 0.004, 0.03);
  if (o.straight) {
    b.side(fu, [[-0.075, 0.016], [-0.1, 0.014], [-0.37, -0.012, 0.006], [-0.375, -0.02], [-0.375, -0.115, 0.006], [-0.36, -0.12], [-0.12, -0.05, 0.02], [-0.075, -0.03]], 0.038, 0, { bevel: 0.004, segs: 2, smooth: 34 });
    b.anchor("gripR", 0, -0.03, -0.105, [0, -0.3, 0.95], [1, 0.2, 0], "pistol", { r: 0.02 });
  } else {
    const grip = { f: -0.012, y: -0.03, rake: 0.36, len: 0.096, depth: 0.044 };
    b.side(fu, gripPts(grip), 0.03, 0, { bevel: 0.0045, segs: 2, smooth: 36 });
    gripHand(b, grip, 0.42);
    b.side(fu, [[-0.08, 0.012], [-0.36, 0.0, 0.006], [-0.365, -0.01], [-0.365, -0.105, 0.006], [-0.35, -0.11], [-0.2, -0.05], [-0.08, -0.028]], 0.036, 0, { bevel: 0.004, segs: 2, smooth: 34 });
  }
  const p0 = o.pumpF ?? 0.15, p1 = p0 + 0.13;
  b.part("pump", 0, -0.024, (p0 + p1) / 2);
  b.lathe(fu, [[0.0122, p0], [0.0175, p0 + 0.006, 1], [0.019, p0 + 0.02, 1], [0.019, p1 - 0.01, 1], [0.0165, p1]], 0, -0.024, 20, { sx: 1.12 });
  if (b.lod === 0) for (let i = 0; i < 6; i++) b.ring(fu, 0.0193, 0.0015, 0, -0.024, p0 + 0.03 + i * 0.016, 6, 22);
  foreHand(b, (p0 + p1) / 2, -0.024, 0.021);
  b.base();
}

R.r870 = (b) => {
  pumpGun(b, { barrel: 0.42, furn: "poly" });
  b.lathe("steel", [[0.012, 0.42], [0.014, 0.424], [0.014, 0.45], [0.0125, 0.455]], 0, 0.002, 16);
  for (let i = 0; i < 4; i++) b.box("steel", 0.004, 0.004, 0.012, Math.cos(i * PI / 2) * 0.012, 0.002 + Math.sin(i * PI / 2) * 0.012, 0.46, 0, 0, i * PI / 2);
  return { kind: "shotgun", scale: 1.28, style: "mag", cycle: "pump", cycleTime: 0.5, sightY: 0.0175, sightF: -0.06 };
};

R.stakeout = (b) => {
  pumpGun(b, { barrel: 0.48, furn: "wood", straight: true, shield: true, pumpF: 0.14 });
  b.side("steel", [[-0.06, 0.02], [-0.066, 0.032, 0.002], [-0.078, 0.036, 0.002], [-0.08, 0.03], [-0.07, 0.02]], 0.007, 0, { bevel: 0.0008 });
  b.box("steel", 0.006, 0.012, 0.02, 0, -0.012, 0.455);
  return { kind: "shotgun", scale: 1.26, style: "mag", cycle: "pump", cycleTime: 0.55, sightY: 0.0175, sightF: -0.06 };
};

R.m1216 = (b) => {
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.3, barrel: 0.4, optic: "dot", muzzle: "brake", handF: 0.22, tubeLen: 0.18 });
  b.part("cylinder", 0, -0.052, 0.2);
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i / 4) * TAU;
    b.cyl("poly", 0.0118, 0.0118, 0.24, Math.cos(a) * 0.0145, -0.052 + Math.sin(a) * 0.0145, 0.08, 16);
  }
  b.lathe("steel", [[0.004, 0.072], [0.03, 0.074], [0.03, 0.082], [0.004, 0.084]], 0, -0.052, 20);
  b.base();
  return { kind: "shotgun", scale: 1.28, style: "mag", sightY: sy, sightF: -0.02 };
};

/** break-action doubles: the barrels and forend hinge down at the front of the action */
function doubleGun(b, o) {
  const ou = !!o.overUnder;
  const rm = o.recv ?? "bright", fu = o.furn ?? "wood", bm = o.barrelMat ?? "blued";
  const w = ou ? 0.034 : 0.046;
  b.side(rm, [[-0.06, -0.034], [0.062, -0.034], [0.062, 0.012], [0.042, 0.02, 0.006], [-0.03, 0.02, 0.006], [-0.06, 0.004]], w, 0, { bevel: 0.002, segs: 2 });
  guard(b, rm, -0.02, 0.032, -0.034, -0.06, { w: 0.01, r: 0.008 });
  trigger(b, "steel", 0.012, -0.035, { h: 0.016 });
  if (!ou) trigger(b, "steel", -0.004, -0.035, { h: 0.016 });
  b.box("steel", 0.006, 0.004, 0.032, 0, 0.022, -0.04);
  b.side(fu, [[-0.055, 0.014], [-0.09, 0.008], [-0.37, -0.008, 0.008], [-0.376, -0.018], [-0.376, -0.118, 0.008], [-0.36, -0.124], [-0.2, -0.07, 0.02], [-0.1, -0.05, 0.01], [-0.055, -0.032]], 0.04, 0, { bevel: 0.004, segs: 2, smooth: 34 });
  b.anchor("gripR", 0, -0.026, -0.088, [0, -0.36, 0.93], [1, 0.2, 0], "pistol", { r: 0.02 });
  if (o.hammers) for (const sx of [-1, 1]) b.side("steel", [[-0.036, 0.012], [-0.044, 0.03, 0.002], [-0.056, 0.034, 0.002], [-0.058, 0.028], [-0.046, 0.012]], 0.006, sx * 0.012, { bevel: 0.0008 });
  b.part("barrels", 0, -0.022, 0.062);
  const bl = o.barrel ?? 0.5;
  const offs = ou ? [[0, 0.004], [0, -0.0195]] : [[-0.0122, 0], [0.0122, 0]];
  for (const [x, y] of offs) {
    b.cyl(bm, 0.0118, 0.0118, bl - 0.062, x, y, 0.062, 18);
    bore(b, bl, 0.0092, x, y);
  }
  b.box(bm, ou ? 0.008 : 0.01, 0.004, bl - 0.08, 0, ou ? 0.0175 : 0.0125, (bl + 0.08) / 2);
  b.sph("brass", 0.0022, 0, ou ? 0.0205 : 0.0158, bl - 0.008);
  b.side(fu, [[0.07, -0.034], [0.26, -0.034], [0.272, -0.024, 0.006], [0.26, -0.008], [0.07, -0.008]], w, 0, { bevel: 0.004, segs: 2, smooth: 34 });
  foreHand(b, 0.17, -0.024, 0.024);
  b.mark("muzzle", 0, 0, bl);
  b.base();
}

R.olympia = (b) => {
  doubleGun(b, { hammers: true, barrel: 0.52 });
  return { kind: "double", scale: 1.26, style: "mag", sightY: 0.0185, sightF: -0.04 };
};

R.krm262 = (b) => {
  doubleGun(b, { overUnder: true, recv: "steel", furn: "poly", barrelMat: "steel", barrel: 0.5 });
  rail(b, "steel", -0.03, 0.04, { y: 0.02 });
  return { kind: "double", scale: 1.26, style: "mag", sightY: 0.024, sightF: -0.04 };
};

/* ── rifles with glass ───────────────────────────────────────────────── */

R.dsr50 = (b) => {
  const { sy } = arCarbine(b, { hg: "mlok", hgEnd: 0.42, barrel: 0.6, optic: "scope", handF: 0.3, tubeLen: 0.22, stockMat: "poly" });
  b.cyl("steel", 0.0135, 0.0135, 0.18, 0, 0, 0.42, 18);
  brake(b, "steel", 0.652, 0.021, 0.09, 3, { square: true });
  bipod(b, 0.415, -0.03, { len: 0.18 });
  b.part("mag", 0, -0.04, 0.081);
  curvedMag(b, "steel", { fr: 0.05, ff: 0.112, y: -0.034, len: 0.09, curve: 0.004, w: 0.024, ribs: 0 });
  b.base();
  return { kind: "sniper", scale: 1.2, style: "mag", sightY: sy, sightF: -0.13, scope: true };
};

R.ballista = (b) => {
  const { sy } = arCarbine(b, { hg: "mlok", hgEnd: 0.4, barrel: 0.5, muzzle: "can", optic: "scope", handF: 0.29, gripMat: "polyOD", stockMat: "polyOD", tubeLen: 0.22 });
  b.part("mag", 0, -0.04, 0.081);
  curvedMag(b, "poly", { fr: 0.05, ff: 0.112, y: -0.034, len: 0.08, curve: 0.003, w: 0.024, ribs: 0 });
  b.base();
  return { kind: "sniper", scale: 1.2, style: "mag", sightY: sy, sightF: -0.13, scope: true };
};

R.xpr50 = (b) => {
  const { sy } = arCarbine(b, { hg: "quad", hgEnd: 0.4, barrel: 0.58, muzzle: "brake", optic: "scope", handF: 0.3, mat: "steel", tubeLen: 0.22 });
  b.cyl("steel", 0.014, 0.014, 0.16, 0, 0, 0.4, 18);
  brake(b, "steel", 0.632, 0.024, 0.08, 2, { square: true });
  bipod(b, 0.395, -0.03, { len: 0.2 });
  b.part("mag", 0, -0.04, 0.081);
  curvedMag(b, "steel", { fr: 0.048, ff: 0.116, y: -0.034, len: 0.12, curve: 0.004, w: 0.028, ribs: 2 });
  b.base();
  return { kind: "sniper", scale: 1.2, style: "mag", sightY: sy, sightF: -0.13, scope: true };
};

/* ── the launcher ────────────────────────────────────────────────────── */

R.rpg = (b) => {
  const t = "steel";
  b.lathe(t, [[0.021, -0.32], [0.021, 0.36], [0.024, 0.365], [0.024, 0.38]], 0, 0, 22);
  b.lathe(t, [[0.05, -0.47], [0.046, -0.46], [0.024, -0.36], [0.021, -0.32]], 0, 0, 22);
  b.lathe("woodRed", [[0.026, 0.03], [0.034, 0.04, 1], [0.035, 0.12, 1], [0.034, 0.2, 1], [0.026, 0.21]], 0, 0, 22);
  b.lathe("woodRed", [[0.026, -0.2], [0.033, -0.19, 1], [0.033, -0.08, 1], [0.026, -0.07]], 0, 0, 22);
  const grip = { f: -0.012, y: -0.026, rake: 0.3, len: 0.1, depth: 0.045 };
  b.side("woodRed", gripPts(grip), 0.03, 0, { bevel: 0.004, segs: 2, smooth: 36 });
  b.side(t, [[-0.03, -0.016], [0.04, -0.016], [0.04, -0.028], [-0.03, -0.028]], 0.024, 0, { bevel: 0.0015 });
  guard(b, t, -0.016, 0.034, -0.026, -0.05, { w: 0.01 });
  trigger(b, t, 0.008, -0.027);
  gripHand(b, grip, 0.42);
  b.box(t, 0.008, 0.022, 0.012, 0, 0.032, 0.0);
  b.box(t, 0.004, 0.026, 0.006, 0, 0.034, 0.3);
  b.box("alu", 0.026, 0.03, 0.09, -0.042, 0.022, -0.02);
  b.lathe("rubber", [[0.012, -0.085], [0.016, -0.08], [0.016, -0.065], [0.012, -0.062]], -0.042, 0.03, 16);
  b.mark("muzzle", 0, 0, 0.38);
  foreHand(b, 0.12, 0, 0.034, "tube");
  b.part("rocket", 0, 0, 0.38);
  b.lathe("olive", [[0.018, 0.37], [0.022, 0.4], [0.043, 0.47], [0.043, 0.52], [0.032, 0.6], [0.01, 0.7], [0.006, 0.73]], 0, 0, 24);
  b.lathe("steel", [[0.004, 0.73], [0.006, 0.74], [0.003, 0.76]], 0, 0, 12);
  b.base();
  return { kind: "launcher", scale: 1.1, style: "rocket", sightY: 0.046, sightF: 0.0 };
};

/* ── wonder weapons ──────────────────────────────────────────────────── */

function rayGrip(b, mat) {
  const grip = { f: -0.02, y: -0.016, rake: 0.4, len: 0.095, depth: 0.044, ridges: [0.35, 0.62, 0.85], bump: 0.003 };
  b.side("rubber", gripPts(grip), 0.032, 0, { bevel: 0.006, segs: 2, smooth: 40 });
  guard(b, mat, -0.016, 0.04, -0.016, -0.046, { w: 0.01, r: 0.01 });
  trigger(b, "chrome", 0.006, -0.018);
  gripHand(b, grip, 0.42);
  return grip;
}

R.raygun = (b) => {
  // the Arc Pistol: a bulb of a body, radiator fins over a glowing coil, an emitter dish
  const s = "blued";
  b.lathe(s, [[0.006, -0.07], [0.02, -0.062, 1], [0.03, -0.035, 1], [0.033, 0.0, 1], [0.028, 0.04, 1], [0.016, 0.07]], 0, 0.012, 24);
  for (const [f, r] of [[0.08, 0.03], [0.098, 0.027], [0.116, 0.024]]) b.lathe("chrome", [[0.008, f - 0.004], [r, f - 0.003], [r, f + 0.003], [0.008, f + 0.004]], 0, 0.012, 24);
  b.cyl("gGreen", 0.0085, 0.0085, 0.07, 0, 0.012, 0.07, 16);
  b.lathe("chrome", [[0.006, 0.13], [0.018, 0.14], [0.024, 0.155], [0.02, 0.158]], 0, 0.012, 24);
  b.sph("gGreen", 0.008, 0, 0.012, 0.147);
  const grip = rayGrip(b, s);
  cupHand(b, grip);
  b.box(s, 0.012, 0.008, 0.07, 0, 0.038, -0.01);
  b.box(s, 0.004, 0.012, 0.006, 0, 0.044, 0.12);
  b.mark("muzzle", 0, 0.012, 0.158);
  b.part("mag", 0, 0.048, -0.01);
  b.cyl("gGreen", 0.0072, 0.0072, 0.06, 0, 0.048, -0.04, 14);
  b.anchor("magHold", 0, 0.05, -0.01, [0.9, 0.3, 0], [-0.3, 0.9, 0], "pinch", { r: 0.008 });
  b.base();
  return { kind: "wonder", scale: 1.38, style: "mag", sightY: 0.05, sightF: -0.04, magOut: [0, 1, 0], magAway: [-0.1, 0.12, 0.04] };
};

R.raygun2 = (b) => {
  // the Arc Repeater: longer, three prongs round a violet core, a ring sight, a fore grip
  const s = "steel";
  b.lathe(s, [[0.008, -0.09], [0.024, -0.08, 1], [0.034, -0.04, 1], [0.036, 0.02, 1], [0.03, 0.08, 1], [0.02, 0.1]], 0, 0.012, 24);
  for (let i = 0; i < 4; i++) {
    const f = 0.11 + i * 0.022, r = 0.029 - i * 0.002;
    b.lathe("chrome", [[0.009, f - 0.004], [r, f - 0.003], [r, f + 0.003], [0.009, f + 0.004]], 0, 0.012, 24);
  }
  b.cyl("gPurple", 0.0095, 0.0095, 0.1, 0, 0.012, 0.1, 16);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    b.cyl("chrome", 0.0035, 0.0028, 0.05, Math.sin(a) * 0.016, 0.012 + Math.cos(a) * 0.016, 0.19, 10);
  }
  b.sph("gPurple", 0.009, 0, 0.012, 0.215);
  b.box(s, 0.006, 0.02, 0.01, 0, 0.056, 0.0);
  b.ring("gPurple", 0.008, 0.0012, 0, 0.068, 0.0, 6, 24);
  rayGrip(b, s);
  vgrip(b, "rubber", 0.07, -0.024, 0.06);
  b.mark("muzzle", 0, 0.012, 0.225);
  b.part("mag", -0.036, 0.012, -0.02);
  b.cyl("gPurple", 0.008, 0.008, 0.07, -0.036, 0.012, -0.055, 14);
  b.anchor("magHold", -0.036, 0.012, -0.02, [0.3, 0.2, 1], [-1, 0.2, 0], "pinch", { r: 0.008 });
  b.base();
  return { kind: "wonder", scale: 1.32, style: "mag", sightY: 0.068, sightF: 0.0, magOut: [-1, 0, 0], magAway: [-0.12, -0.1, 0.04] };
};

R.jetgun = (b) => {
  // the Wind Cannon: a hollow turbine shroud with a fan in its throat, a motor behind
  b.lathe("alu", [[0.058, 0.06], [0.072, 0.07, 1], [0.074, 0.2, 1], [0.068, 0.27], [0.06, 0.27], [0.062, 0.2, 1], [0.058, 0.07], [0.058, 0.06]], 0, 0.03, 32);
  b.lathe("gCyan", [[0.0575, 0.14, 1], [0.0575, 0.09, 1]], 0, 0.03, 32);
  b.lathe("steel", [[0.02, -0.12], [0.042, -0.11, 1], [0.046, -0.05, 1], [0.046, 0.04, 1], [0.05, 0.06]], 0, 0.03, 24);
  if (b.lod === 0) for (let i = 0; i < 5; i++) b.box("black", 0.0935, 0.012, 0.004, 0, 0.03, -0.09 + i * 0.018);
  b.ring("gCyan", 0.046, 0.003, 0, 0.03, 0.045, 8, 32);
  const grip = { f: -0.01, y: -0.014, rake: 0.3, len: 0.095, depth: 0.044 };
  b.side("rubber", gripPts(grip), 0.032, 0, { bevel: 0.006, segs: 2, smooth: 40 });
  guard(b, "steel", -0.014, 0.04, -0.014, -0.044, { w: 0.01 });
  trigger(b, "steel", 0.006, -0.016);
  gripHand(b, grip, 0.42);
  vgrip(b, "rubber", 0.2, -0.044, 0.07);
  b.box("steel", 0.006, 0.012, 0.012, 0, 0.11, 0.0);
  b.mark("muzzle", 0, 0.03, 0.27);
  b.part("fan", 0, 0.03, 0.16);
  b.lathe("steel", [[0.002, 0.15], [0.018, 0.152, 1], [0.02, 0.165, 1], [0.006, 0.178]], 0, 0.03, 18);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    b.box("chrome", 0.038, 0.003, 0.016, Math.cos(a) * 0.037, 0.03 + Math.sin(a) * 0.037, 0.163, 0, 0, a);
  }
  b.base();
  return { kind: "wonder", scale: 1.15, style: "vent", sightY: 0.117, sightF: 0.0 };
};

/* ── the knife ───────────────────────────────────────────────────────── */

/*
 * A bowie blade, lofted rather than extruded so it has a real grind: a flat
 * spine, a saber-ground flat with a fuller pressed into it, the primary bevel
 * running down to a narrow, bright secondary edge, a ricasso at the guard, a
 * clip point dipping concave toward the tip, and distal taper the whole way.
 * Three materials (flats, fuller, edge), each carrying an (edge, tip) weight
 * per vertex that the blood shader reads.
 */
function bladeGeos() {
  const L = 0.27;
  const spine = (f) => {
    if (f <= 0.155) return 0.0215;
    const u = (f - 0.155) / (L - 0.155);
    return 0.0215 * (1 - u) - 0.0045 * Math.sin(PI * u);
  };
  const edge = (f) => {
    if (f < 0.013) return -0.0186;
    if (f <= 0.17) return -0.0204 - 0.0019 * Math.sin(Math.min(1, (f - 0.013) / 0.157) * PI * 0.5);
    const u = (f - 0.17) / (L - 0.17);
    return -0.0223 * Math.pow(Math.cos(u * PI * 0.5), 0.8);
  };
  const fs = [-0.006, 0, 0.006, 0.0105, 0.0128, 0.0142, 0.017, 0.022, 0.027, 0.032, 0.038, 0.044];
  for (let f = 0.054; f < 0.15; f += 0.011) fs.push(f);
  for (let f = 0.15; f < 0.246; f += 0.008) fs.push(f);
  fs.push(0.25, 0.255, 0.259, 0.2625, 0.2652, 0.2675, 0.2692, L);
  const sec = fs.map((f) => {
    const fc = Math.max(0, f);
    const ys = spine(fc), ye = edge(fc), h = Math.max(ys - ye, 1e-5);
    const tip = clamp01(f / L);
    const ts = 0.0058 * (1 - 0.5 * tip * tip) * Math.sqrt(clamp01(h / 0.014));
    const gf = ease((f - 0.011) / 0.016);
    const te = mix(ts, 0.0011 * Math.min(1, h / 0.006), gf);
    const eb = mix(ts * 0.82, 0, gf);
    const ch = Math.min(0.0007, h * 0.08);
    let yg = ye + h * mix(0.9, 0.56, gf);
    const fa = ease((f - 0.028) / 0.012) * (1 - ease((f - 0.134) / 0.012));
    const d = 0.0013 * fa;
    let yfT = Math.min(ys - (ys - yg) * 0.17, ys - ch - 1e-5);
    let yfB = Math.min(ys - (ys - yg) * 0.62, yfT - 1e-5);
    yg = Math.min(yg, yfB - 1e-5);
    const ye2 = Math.max(ye + 1e-6, Math.min(ye + Math.min(0.0029, h * 0.3), yg - 1e-5));
    const P = [
      [0, ys], [ts * 0.36, ys], [ts * 0.5, ys - ch], [ts * 0.5, yfT],
      [ts * 0.5 - d, yfT - 0.0011 * fa], [ts * 0.5 - d, yfB + 0.0011 * fa], [ts * 0.5, yfB],
      [ts * 0.5, yg], [te * 0.5, ye2], [eb * 0.5, ye],
    ];
    return { f, P, ys, h };
  });
  const strip = (cols, wind) => {
    const S = sec.length, C = cols.length;
    const pos = new Float32Array(S * C * 3), bl = new Float32Array(S * C * 2);
    sec.forEach((s, i) => {
      cols.forEach(([c, sx], j) => {
        const [x, y] = s.P[c];
        const k = i * C + j;
        pos[k * 3] = x * sx;
        pos[k * 3 + 1] = y;
        pos[k * 3 + 2] = -s.f;
        bl[k * 2] = clamp01((s.ys - y) / s.h);
        bl[k * 2 + 1] = clamp01(s.f / L);
      });
    });
    const idx = [];
    for (let i = 0; i < S - 1; i++) {
      for (let j = 0; j < C - 1; j++) {
        const a = i * C + j, bq = a + 1, c = a + C + 1, d = a + C;
        if (wind > 0) idx.push(a, bq, c, a, c, d);
        else idx.push(a, c, bq, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aBlood", new THREE.BufferAttribute(bl, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.userData.keep = ["aBlood"];
    return g;
  };
  const sides = (list) => {
    const out = [];
    for (const sx of [1, -1]) out.push(strip(list.map((c) => [c, sx]), sx));
    return out;
  };
  return {
    blade: [...sides([0, 1, 2]), ...sides([2, 3]), ...sides([6, 7]), ...sides([7, 8])],
    fuller: sides([3, 4, 5, 6]),
    edge: [...sides([8, 9]), strip([[9, 1], [9, -1]], 1)],
  };
}

R.knife = (b) => {
  b.part("knife", 0, 0, -0.062);
  const bl = bladeGeos();
  for (const g of bl.blade) b.put("kBlade", g);
  for (const g of bl.fuller) b.put("kFuller", g);
  for (const g of bl.edge) b.put("kEdge", g);
  // crossguard with ball ends, a brass spacer, stacked-leather handle, steel pommel
  b.front("steel", rrect(0.0118, 0.066, 0.005, 0, -0.003), -0.0075, 0.0005, 0, 0, { bevel: 0.0012, segs: 2, smooth: 40 });
  b.sph("steel", 0.0068, 0, 0.0305, -0.0035, 1, 1, 0.85);
  b.sph("steel", 0.0068, 0, -0.0365, -0.0035, 1, 1, 0.85);
  b.lathe("brass", [[0.0126, -0.0118], [0.0141, -0.0112], [0.0141, -0.0082], [0.0126, -0.0075]], 0, 0, 22, { sx: 0.8 });
  const prof = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const swell = 0.0126 + 0.0024 * Math.sin(t * PI) * (0.7 + 0.3 * t);
    const ridge = 0.00075 * Math.cos(t * TAU * 8);
    prof.push([swell + ridge, -0.124 + t * 0.1125, 1]);
  }
  b.lathe("leather", prof, 0, 0, 20, { sx: 0.8 });
  b.lathe("steel", [[0.002, -0.1455], [0.0098, -0.1448, 1], [0.0146, -0.1405, 1], [0.0157, -0.133, 1], [0.0148, -0.1236]], 0, 0, 22, { sx: 0.82 });
  b.lathe("brass", [[0.0138, -0.1248], [0.0152, -0.1244], [0.0152, -0.1228], [0.0138, -0.1222]], 0, 0, 22, { sx: 0.82 });
  b.mark("muzzle", 0, 0, 0.27);
  b.anchor("gripR", 0, -0.002, -0.066, [0, -0.6, 0.8], [1, 0.25, 0], "fist", { r: 0.012 });
  b.base();
  return { kind: "knife", scale: 1.12, style: "none", sightY: 0, sightF: 0, rest: { knife: [0.36, 0, 0] } };
};

/* @@RECIPES@@ */

/* ══ arms ════════════════════════════════════════════════════════════════ */

/*
 * Two arms, one skeleton, three skinned meshes (sleeve, hand, accent) — so
 * both arms cost three draw calls however many fingers they have. Bones per
 * arm: shoulder → elbow → wrist, three per finger, three for the thumb.
 *
 * Every frame each hand is solved to a target: an anchor on the gun (or a
 * blend of two), giving a position and a hand orientation. The wrist is
 * placed so the grip preset's "object centre" lands on the anchor, then a
 * two-bone IK from a fixed shoulder (camera space) bends the elbow toward a
 * pole. If a target is out of reach the shoulder slides toward it rather
 * than the hand coming off the gun — the shoulder is off screen, the hand
 * is not.
 */
const ARM = { upper: 0.3, fore: 0.27 };
// right hand, metres. x: + toward the little finger, f: forward from the wrist joint
const FING = [
  { x: -0.0272, y: 0.0005, f: 0.087, len: [0.043, 0.026, 0.0205], r: 0.0094, spl: -0.08 },
  { x: -0.0088, y: 0.0012, f: 0.092, len: [0.047, 0.029, 0.021], r: 0.0097, spl: -0.015 },
  { x: 0.0097, y: 0.0005, f: 0.088, len: [0.044, 0.027, 0.0205], r: 0.0091, spl: 0.05 },
  { x: 0.0266, y: -0.0015, f: 0.078, len: [0.035, 0.021, 0.018], r: 0.0081, spl: 0.12 },
];
const THUMB = { x: -0.0215, y: -0.0085, f: 0.021, len: [0.04, 0.031, 0.025], r: [0.0128, 0.0106, 0.0097] };
const PALM = [
  [-0.03, 0.004], [0.027, 0.002], [0.039, 0.04], [0.037, 0.07], [0.031, 0.08], [0.018, 0.088], [-0.002, 0.094],
  [-0.019, 0.093], [-0.034, 0.086], [-0.04, 0.068], [-0.039, 0.04],
];

/*
 * Finger poses, degrees. f: [knuckle, middle, tip] for index → little;
 * t: thumb [swing across the palm, base, middle, tip]; c: where the gripped
 * object's centre sits in the closed hand (x toward the little finger, y up
 * out of the back, f forward from the wrist).
 */
const GRIPS = {
  pistol: { f: [[18, 34, 20], [66, 82, 42], [70, 84, 44], [74, 86, 46]], t: [16, 10, 18, 14], c: [-0.008, -0.031, 0.06] },
  fore: { f: [[34, 44, 26], [40, 48, 28], [44, 50, 28], [48, 52, 30]], t: [-8, 6, 10, 8], c: [0.0, -0.036, 0.066] },
  vert: { f: [[66, 80, 42], [72, 84, 44], [74, 86, 46], [76, 86, 46]], t: [20, 14, 20, 16], c: [0.006, -0.028, 0.064] },
  cup: { f: [[54, 60, 34], [58, 64, 36], [60, 66, 36], [62, 68, 38]], t: [-4, 6, 8, 8], c: [-0.006, -0.04, 0.058] },
  fist: { f: [[78, 96, 52], [84, 100, 54], [86, 100, 54], [88, 100, 56]], t: [34, 22, 34, 26], c: [0.006, -0.024, 0.058] },
  mag: { f: [[34, 46, 24], [40, 50, 26], [46, 52, 28], [52, 56, 30]], t: [30, 18, 16, 12], c: [0.0, -0.032, 0.062] },
  pinch: { f: [[30, 56, 40], [46, 70, 46], [62, 82, 50], [72, 88, 52]], t: [36, 22, 20, 18], c: [-0.022, -0.022, 0.096] },
  tube: { f: [[30, 38, 22], [34, 40, 24], [36, 42, 24], [40, 44, 26]], t: [-6, 4, 8, 6], c: [0.0, -0.05, 0.066] },
  open: { f: [[10, 14, 8], [12, 16, 8], [14, 16, 8], [18, 18, 10]], t: [6, 4, 6, 4], c: [0.0, -0.03, 0.062] },
};
const INDEX_OFF = [6, 10, 6];

// camera-space shoulder points and elbow poles; recipes may override
const SHOULDERS = { R: [0.23, -0.43, 0.1], L: [-0.15, -0.47, -0.1] };
const POLES = { R: [0.55, -1, 0.3], L: [-0.6, -1, 0.15] };
/*
 * Where the shoulders go down the sights. A shouldered gun has the right
 * shoulder tucked in behind the stock and the left one out wide and back,
 * with both elbows hanging down: the arms rise into the picture from below
 * rather than reaching across it. Left at the hip positions, the support arm
 * came in from the side at the height of the gun and lay straight across the
 * middle of the screen.
 */
const ADS_SHOULDERS = { R: [0.14, -0.34, 0.14], L: [-0.26, -0.44, 0.04] };
const ADS_POLES = { R: [0.3, -1, 0.15], L: [-0.25, -1, 0.05] };
const _adsV = new THREE.Vector3();

let ARM_MATS = null;
const LOOK = { glove: null };
const handMeshes = new Set();

function armMats() {
  if (ARM_MATS) return ARM_MATS;
  const T = textures();
  ARM_MATS = {
    sleeve: std({ color: 0x4a5a6a, roughness: 0.88, metalness: 0, normalMap: rep(T.fabricN, 70), normalScale: nscale(0.55) }),
    skin: phys({
      color: 0xc7a887, roughness: 0.56, metalness: 0, normalMap: rep(T.skinN, 60), normalScale: nscale(0.12),
      sheen: 0.18, sheenColor: new THREE.Color(0.8, 0.36, 0.28), sheenRoughness: 0.6,
    }),
    glove: std({ color: 0x1e2023, roughness: 0.74, metalness: 0, normalMap: rep(T.leatherN, 50), normalScale: nscale(0.5) }),
    accent: std({ color: 0x8a6a3a, roughness: 0.6, metalness: 0.1 }),
  };
  return ARM_MATS;
}

/**
 * The equipped skin's colours on the arms. `glove: null` shows bare hands;
 * `glow` lights the accent band (and barely the sleeve) the way the rarer
 * outfits glow on the body.
 */
export function setArmsLook(look = {}) {
  const A = armMats();
  if (look.skin != null) A.skin.color.setHex(look.skin);
  if (look.sleeve != null) A.sleeve.color.setHex(look.sleeve);
  if ("glove" in look) LOOK.glove = look.glove ?? null;
  if (LOOK.glove != null) A.glove.color.setHex(LOOK.glove);
  if (look.accent != null) A.accent.color.setHex(look.accent);
  if ("glow" in look) {
    A.accent.emissive.setHex(look.glow ?? 0);
    A.accent.emissiveIntensity = look.glow ? 2.2 : 0;
    A.sleeve.emissive.setHex(look.glow ?? 0);
    A.sleeve.emissiveIntensity = look.glow ? 0.05 : 0;
  }
  for (const m of handMeshes) m.material = LOOK.glove != null ? A.glove : A.skin;
}

const X_AXIS = new THREE.Vector3(1, 0, 0), Y_AXIS = new THREE.Vector3(0, 1, 0);
const _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _mb = new THREE.Matrix4();

/** a rotation whose -Z points along `fwd` and whose +Y leans toward `up` */
function basisQ(fwd, up, out) {
  _bz.copy(fwd).normalize().negate();
  _bx.crossVectors(up, _bz);
  if (_bx.lengthSq() < 1e-8) _bx.crossVectors(Math.abs(_bz.y) < 0.9 ? Y_AXIS : X_AXIS, _bz);
  _bx.normalize();
  _by.crossVectors(_bz, _bx);
  _mb.makeBasis(_bx, _by, _bz);
  return out.setFromRotationMatrix(_mb);
}

function thumbRest(s) {
  return basisQ(new THREE.Vector3(-0.55 * s, -0.28, -0.78), new THREE.Vector3(-0.8 * s, 0.58, 0.05), new THREE.Quaternion());
}

/** a capsule from a joint (z = 0) forward to the next (z = -len); `tip` ends round at -len */
function capsule(r, len, tip, seg = 10) {
  const h = Math.max(0.001, tip ? len - r : len);
  const g = new THREE.CapsuleGeometry(r, h, 3, seg);
  g.rotateX(-PI / 2);
  g.translate(0, 0, -h / 2);
  return g;
}

/** a sleeve: an open tube from z0 to z1 (z1 < z0) with a little fabric wobble */
function sleeveTube(r0, r1, z0, z1, seg, rows, wob, seed) {
  const len = z0 - z1;
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, rows, true);
  g.rotateX(-PI / 2);
  g.translate(0, 0, (z0 + z1) / 2);
  const p = g.attributes.position;
  const n = lattice(seg, rows + 1, rng(seed));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = (Math.atan2(y, x) / TAU + 1) % 1;
    const k = 1 + wob * (n(a * seg, ((z0 - z) / len) * rows) - 0.5);
    p.setXY(i, x * k, y * k);
  }
  g.computeVertexNormals();
  return g;
}

function armGeometry(side, index, out) {
  const { s, sh, el, wr, fingers, thumb } = side;
  const put = (list, g, bone, blend) => {
    if (g.index) {
      const n = g.toNonIndexed();
      g.dispose();
      g = n;
    }
    for (const k of Object.keys(g.attributes)) if (!KEEP.has(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const n = g.attributes.position.count, p = g.attributes.position.array;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const bi = index.get(bone), bj = blend ? index.get(blend.bone) : 0;
    for (let i = 0; i < n; i++) {
      si[i * 4] = bi;
      sw[i * 4] = 1;
      if (blend) {
        const w = blend.w(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
        if (w > 0) {
          si[i * 4 + 1] = bj;
          sw[i * 4] = 1 - w;
          sw[i * 4 + 1] = w;
        }
      }
    }
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    g.applyMatrix4(bone.matrixWorld);
    list.push(g);
  };
  const U = ARM.upper, F = ARM.fore;
  // upper arm and elbow
  const up = sleeveTube(0.062, 0.051, 0.07, -U, 16, 8, 0.07, 11 + s);
  put(out.sleeve, up, sh);
  const elbow = G.sphere(0.0505, 16, 10);
  elbow.translate(0, 0, -U);
  put(out.sleeve, elbow, sh);
  // forearm sleeve, bending half with the upper arm at the elbow
  const cuffZ = -(F - 0.088);
  const fore = sleeveTube(0.0515, 0.0452, 0.035, cuffZ, 16, 10, 0.06, 23 + s);
  put(out.sleeve, fore, el, { bone: sh, w: (x, y, z) => (z > -0.035 ? 0.5 * clamp01((z + 0.035) / 0.07) : 0) });
  const cuff = G.torus(0.0446, 0.0068, 8, 18);
  cuff.translate(0, 0, cuffZ);
  put(out.sleeve, cuff, el);
  const band = new THREE.CylinderGeometry(0.0478, 0.0478, 0.012, 18, 1, true);
  band.rotateX(-PI / 2);
  band.translate(0, 0, cuffZ + 0.022);
  put(out.accent, band, el);
  // bare forearm from the cuff to the wrist, flattening as it goes
  const arm = new THREE.CylinderGeometry(0.0272, 0.0355, F - 0.098, 16, 6, true);
  arm.rotateX(-PI / 2);
  arm.translate(0, 0, -(F + 0.098) / 2 - 0.002);
  arm.scale(1.16, 0.85, 1);
  put(out.hand, arm, el, { bone: wr, w: (x, y, z) => (z < -F + 0.04 ? 0.55 * clamp01((-F + 0.04 - z) / 0.04) : 0) });
  // the hand
  const wrist = G.sphere(1, 16, 10);
  wrist.scale(0.031, 0.0215, 0.028);
  wrist.translate(0, -0.001, -0.006);
  put(out.hand, wrist, wr, { bone: el, w: (x, y, z) => (z > -0.004 ? 0.4 : 0.15) });
  const palm = G.top(PALM.map(([x, f]) => [x * s, f]), 0.025, { bevel: 0.0078, segs: 2, curve: 3, smooth: 50 });
  palm.translate(0, -0.0025, 0);
  put(out.hand, palm, wr);
  const thenar = G.sphere(1, 14, 10);
  thenar.scale(0.0165, 0.0118, 0.031);
  thenar.rotateY(0.45 * s);
  thenar.translate(-0.0205 * s, -0.0095, -0.031);
  put(out.hand, thenar, wr);
  const heel = G.sphere(1, 12, 8);
  heel.scale(0.012, 0.0098, 0.03);
  heel.translate(0.025 * s, -0.0085, -0.045);
  put(out.hand, heel, wr);
  FING.forEach((Fd, k) => {
    const knuckle = G.sphere(Fd.r * 1.02, 12, 8);
    knuckle.translate(Fd.x * s, Fd.y + 0.0028, -(Fd.f - 0.002));
    put(out.hand, knuckle, wr);
    const rad = [Fd.r, Fd.r * 0.9, Fd.r * 0.84];
    for (let j = 0; j < 3; j++) {
      const g = capsule(rad[j], Fd.len[j], j === 2);
      g.scale(1.06, 0.9, 1);
      put(out.hand, g, fingers[k][j]);
    }
  });
  for (let j = 0; j < 3; j++) {
    const g = capsule(THUMB.r[j], THUMB.len[j], j === 2);
    g.scale(1.06, 0.92, 1);
    put(out.hand, g, thumb[j]);
  }
}

const _tm = new THREE.Matrix4(), _tm2 = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _loc = new THREE.Matrix4();
const _P = new THREE.Vector3(), _Q = new THREE.Quaternion(), _S = new THREE.Vector3(), _W = new THREE.Vector3();
const _E = new THREE.Vector3(), _sc = new THREE.Vector3(), _d = new THREE.Vector3(), _bend = new THREE.Vector3();
const _pole = new THREE.Vector3(), _hy = new THREE.Vector3(), _u = new THREE.Vector3();
const _Qu = new THREE.Quaternion(), _Qf = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const GP = { f: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], t: [0, 0, 0, 0], c: [0, 0, 0] };

/** a preset, or a blend of two, with the trigger finger optionally lifted off */
function gripPose(spec) {
  const a = GRIPS[spec.grip] ?? GRIPS.open;
  const b = GRIPS[spec.grip2] ?? a;
  const t = spec.grip2 ? clamp01(spec.mix ?? 0) : 0;
  for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) GP.f[k][j] = mix(a.f[k][j], b.f[k][j], t);
  for (let j = 0; j < 4; j++) GP.t[j] = mix(a.t[j], b.t[j], t);
  for (let j = 0; j < 3; j++) GP.c[j] = mix(a.c[j], b.c[j], t);
  const off = spec.indexOff ?? 0;
  if (off > 0) for (let j = 0; j < 3; j++) GP.f[0][j] = mix(GP.f[0][j], INDEX_OFF[j], off);
  if (spec.squeeze) GP.f[0][0] += spec.squeeze * 14;
  return GP;
}

function solveArm(side, S, W, pole, Qh) {
  const A = ARM.upper, B = ARM.fore;
  _d.subVectors(W, S);
  let d = _d.length();
  if (d < 1e-6) _d.set(0, 0, -1), (d = 1e-6);
  _d.divideScalar(d);
  const maxD = (A + B) * 0.975, minD = Math.abs(A - B) + 0.02;
  if (d > maxD) {
    S.copy(W).addScaledVector(_d, -maxD);
    d = maxD;
  } else if (d < minD) {
    S.copy(W).addScaledVector(_d, -minD);
    d = minD;
  }
  const cosA = Math.max(-1, Math.min(1, (A * A + d * d - B * B) / (2 * A * d)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  _bend.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_bend.lengthSq() < 1e-8) _bend.set(0, -1, 0).addScaledVector(_d, _d.y);
  _bend.normalize();
  _E.copy(S).addScaledVector(_d, A * cosA).addScaledVector(_bend, A * sinA);
  _hy.set(0, 1, 0).applyQuaternion(Qh);
  basisQ(_u.subVectors(_E, S), _hy, _Qu);
  basisQ(_u.subVectors(W, _E), _hy, _Qf);
  side.sh.position.copy(S);
  side.sh.quaternion.copy(_Qu);
  side.el.quaternion.copy(_Qu).invert().multiply(_Qf);
  side.wr.quaternion.copy(_Qf).invert().multiply(Qh);
}

function poseFingers(side, g) {
  side.fingers.forEach((ch, k) => {
    const a = g.f[k];
    ch[0].quaternion.copy(ch[0].userData.rest).multiply(_qa.setFromAxisAngle(X_AXIS, -a[0] * DEG));
    ch[1].quaternion.setFromAxisAngle(X_AXIS, -a[1] * DEG);
    ch[2].quaternion.setFromAxisAngle(X_AXIS, -a[2] * DEG);
  });
  const T = side.thumb, t = g.t;
  T[0].quaternion.copy(T[0].userData.rest)
    .multiply(_qa.setFromAxisAngle(Y_AXIS, -t[0] * DEG * side.s))
    .multiply(_qb.setFromAxisAngle(X_AXIS, -t[1] * DEG));
  T[1].quaternion.setFromAxisAngle(X_AXIS, -t[2] * DEG);
  T[2].quaternion.setFromAxisAngle(X_AXIS, -t[3] * DEG);
}

/**
 * Two arms on one skeleton. Parent `group` to the camera beside the weapon's
 * group (both at the camera's origin frame); `update(model, pose)` solves
 * both hands onto the model — `animateWeapon` calls it for you.
 */
export function buildArms() {
  const A = armMats();
  const group = new THREE.Group();
  group.name = "arms";
  const bones = [], index = new Map();
  const sides = {};
  for (const s of [1, -1]) {
    const key = s > 0 ? "R" : "L";
    const B = (n) => {
      const b = new THREE.Bone();
      b.name = `${key}_${n}`;
      index.set(b, bones.length);
      bones.push(b);
      return b;
    };
    const sh = B("shoulder"), el = B("elbow"), wr = B("wrist");
    sh.position.set(0.2 * s, -0.4, 0.05);
    sh.add(el);
    el.position.set(0, 0, -ARM.upper);
    el.add(wr);
    wr.position.set(0, 0, -ARM.fore);
    const fingers = FING.map((Fd, k) => {
      const b0 = B(`f${k}a`), b1 = B(`f${k}b`), b2 = B(`f${k}c`);
      b0.position.set(Fd.x * s, Fd.y, -Fd.f);
      b1.position.set(0, 0, -Fd.len[0]);
      b2.position.set(0, 0, -Fd.len[1]);
      wr.add(b0);
      b0.add(b1);
      b1.add(b2);
      b0.userData.rest = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -Fd.spl * s);
      b0.quaternion.copy(b0.userData.rest);
      return [b0, b1, b2];
    });
    const t0 = B("t0"), t1 = B("t1"), t2 = B("t2");
    t0.position.set(THUMB.x * s, THUMB.y, -THUMB.f);
    t1.position.set(0, 0, -THUMB.len[0]);
    t2.position.set(0, 0, -THUMB.len[1]);
    wr.add(t0);
    t0.add(t1);
    t1.add(t2);
    t0.userData.rest = thumbRest(s);
    t0.quaternion.copy(t0.userData.rest);
    group.add(sh);
    sides[key] = { s, key, sh, el, wr, fingers, thumb: [t0, t1, t2] };
  }
  group.updateMatrixWorld(true);
  const geo = { sleeve: [], hand: [], accent: [] };
  for (const side of Object.values(sides)) armGeometry(side, index, geo);
  const skeleton = new THREE.Skeleton(bones);
  const meshes = {};
  for (const [k, list] of Object.entries(geo)) {
    const g = mergeGeometries(list, false);
    for (const x of list) x.dispose();
    boxUV(g);
    const mesh = new THREE.SkinnedMesh(g, k === "hand" ? (LOOK.glove != null ? A.glove : A.skin) : A[k]);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.name = `arms-${k}`;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
    meshes[k] = mesh;
  }
  handMeshes.add(meshes.hand);

  function update(model, pose, ads = 0) {
    if (!model) {
      group.visible = false;
      return;
    }
    group.visible = true;
    group.scale.setScalar(model.scale);
    group.updateWorldMatrix(true, false);
    model.group.updateWorldMatrix(true, true);
    _inv.copy(group.matrixWorld).invert();
    _loc.copy(group.matrix).invert();
    const sh = model.shoulders ?? SHOULDERS;
    for (const key of ["R", "L"]) {
      const side = sides[key];
      const spec = pose ? pose[key] : defaultSpec(model, key);
      if (!spec || (!spec.obj && !spec.mat)) {
        side.sh.scale.setScalar(1e-4);
        continue;
      }
      side.sh.scale.setScalar(1);
      if (spec.obj) _tm.multiplyMatrices(_inv, spec.obj.matrixWorld);
      else _tm.multiplyMatrices(_inv, _tm2.multiplyMatrices(model.group.matrixWorld, spec.mat));
      _tm.decompose(_P, _Q, _sc);
      const g = gripPose(spec);
      _u.set(g.c[0] * side.s, g.c[1], -g.c[2]).applyQuaternion(_Q);
      _W.copy(_P).sub(_u);
      _S.fromArray(sh[key]).lerp(_adsV.fromArray(ADS_SHOULDERS[key]), ads).applyMatrix4(_loc);
      _pole.fromArray((model.poles ?? POLES)[key]).lerp(_adsV.fromArray(ADS_POLES[key]), ads).transformDirection(_loc);
      solveArm(side, _S, _W, _pole, _Q);
      poseFingers(side, g);
    }
  }
  return { group, update, sides, meshes, skeleton };
}

function defaultSpec(model, key) {
  const a = key === "R" ? model.gripR : model.gripL;
  return a ? { obj: a, grip: a.userData.grip } : null;
}

/* ══ animation ═══════════════════════════════════════════════════════════ */

const _ma = new THREE.Matrix4(), _mbm = new THREE.Matrix4();
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _qa2 = new THREE.Quaternion(), _qb2 = new THREE.Quaternion();
const _sa = new THREE.Vector3(), _eu = new THREE.Euler();

/** an object's matrix relative to the model's group, from fresh local matrices */
function relTo(obj, root, out) {
  out.copy(obj.matrix);
  for (let p = obj.parent; p && p !== root; p = p.parent) out.premultiply(p.matrix);
  return out;
}

/*
 * Hand targets are described during the frame and resolved at the end, once
 * the rig and the parts have moved — a blend computed from last frame's
 * matrices would leave the hand a frame behind the magazine it is holding.
 */
/** a hand halfway (t) between two others */
const between = (m, a, b, t) => (t <= 0 ? a : t >= 1 ? b : { lazy: 1, a, b, t });
/** a hand at a point in rig space, turned the way `like` is */
const at = (m, x, y, f, like, grip) => ({ lazy: 2, x, y, f, like, grip });
const spec = (obj, extra) => (obj ? { obj, grip: obj.userData.grip, ...extra } : null);

function specMatrix(model, s, out) {
  return s.obj ? relTo(s.obj, model.group, out) : out.copy(s.mat);
}

function resolve(model, s) {
  if (!s || !s.lazy) return s;
  let out;
  if (s.lazy === 2) {
    const like = resolve(model, s.like);
    specMatrix(model, like, _ma).decompose(_pa, _qa2, _sa);
    _pb.set(s.x, s.y, -s.f).applyMatrix4(model.rig.matrix);
    out = { mat: new THREE.Matrix4().compose(_pb, _qa2, _sa), grip: s.grip ?? like.grip, indexOff: like.indexOff };
  } else {
    const a = resolve(model, s.a), b = resolve(model, s.b);
    specMatrix(model, a, _ma).decompose(_pa, _qa2, _sa);
    specMatrix(model, b, _mbm).decompose(_pb, _qb2, _sa);
    const t = s.t;
    _pa.lerp(_pb, t);
    // an arc rather than a straight line, so a hand travelling between two
    // places on the gun lifts clear of it instead of sliding through it
    _pa.y += Math.sin(t * PI) * 0.02 * model.scale;
    _qa2.slerp(_qb2, t);
    out = {
      mat: new THREE.Matrix4().compose(_pa, _qa2, _sa),
      grip: a.grip, grip2: b.grip, mix: t,
      indexOff: mix(a.indexOff ?? 0, b.indexOff ?? 0, t),
    };
  }
  if (s.indexOff != null) out.indexOff = s.indexOff;
  if (s.squeeze != null) out.squeeze = s.squeeze;
  return out;
}

function resetParts(model) {
  for (const p of model.moving) {
    const r = p.userData.rest;
    p.position.copy(r.p);
    p.quaternion.copy(r.q);
    p.visible = !p.userData.hidden;
  }
}

/* reload choreographies — each gets t in 0..1, a rig pose to add to (P) and the hand specs (H) */

/** box magazine out and in, then the charging handle (if the gun has one) */
function reloadMag(m, t, P, H) {
  const mag = m.parts.mag;
  const tilt = hold(t, 0, 0.14, 0.84, 1);
  P.rz -= 0.4 * tilt;
  P.rx += 0.1 * tilt;
  P.x -= 0.012 * tilt;
  P.y += 0.02 * tilt;
  P.y += 0.004 * hold(t, 0.66, 0.68, 0.69, 0.73); // the slap that seats it
  if (mag) {
    const r = mag.userData.rest;
    let pull = 0, gone = 0;
    if (t < 0.12) pull = 0;
    else if (t < 0.24) pull = span(t, 0.12, 0.24);
    else if (t < 0.4) { pull = 1; gone = span(t, 0.24, 0.4); }
    else if (t < 0.56) { pull = 1; gone = 1 - span(t, 0.42, 0.56); }
    else if (t < 0.67) pull = 1 - span(t, 0.56, 0.67);
    mag.position.copy(r.p).addScaledVector(m.magOut, pull * m.magPull).addScaledVector(m.magAway, gone);
    mag.rotateZ(gone * 0.9);
    mag.rotateX(-gone * 0.4);
    mag.visible = !(t > 0.398 && t < 0.422);
  }
  const L = spec(m.gripL), hold_ = spec(m.anchors.magHold);
  if (!L) return;
  const pull = m.parts.handle && m.anchors.pull ? spec(m.anchors.pull) : null;
  if (!hold_) {
    H.L = between(m, L, at(m, -0.06, -0.3, 0.05, L, "mag"), hold(t, 0.05, 0.3, 0.55, 0.85));
    return;
  }
  if (t < 0.12) H.L = between(m, L, hold_, span(t, 0.0, 0.12));
  else if (t < 0.67) H.L = hold_;
  else if (pull) {
    if (t < 0.75) H.L = between(m, hold_, pull, span(t, 0.67, 0.75));
    else if (t < 0.88) H.L = pull;
    else H.L = between(m, pull, L, span(t, 0.88, 1));
    const hdl = m.parts.handle;
    hdl.position.z += m.handleTravel * span(t, 0.76, 0.84) * (1 - span(t, 0.855, 0.875));
  } else H.L = between(m, hold_, L, span(t, 0.67, 0.86));
  H.R.indexOff = 1;
}

/** semi-auto pistol: magazine drops free, a fresh one, then the slide is racked */
function reloadPistol(m, t, P, H) {
  const mag = m.parts.mag, slide = m.parts.slide;
  const tilt = hold(t, 0, 0.12, 0.86, 1);
  P.rz -= 0.3 * tilt;
  P.rx += 0.22 * tilt;
  P.y += 0.03 * tilt;
  P.x -= 0.02 * tilt;
  if (mag) {
    const r = mag.userData.rest;
    let off = 0;
    if (t < 0.08) off = 0;
    else if (t < 0.3) off = Math.pow(span(t, 0.08, 0.3), 2) * 0.32;
    else if (t < 0.4) off = 0.32;
    else if (t < 0.6) off = 0.32 * (1 - span(t, 0.4, 0.6)) + 0.012;
    else off = 0.012 * (1 - span(t, 0.6, 0.68));
    mag.position.copy(r.p).addScaledVector(m.magOut, off);
    mag.visible = !(t > 0.28 && t < 0.4);
  }
  if (slide) slide.position.z += 0.026 * span(t, 0.75, 0.8) * (1 - span(t, 0.82, 0.835));
  const L = spec(m.gripL), hold_ = spec(m.anchors.magHold), rack = spec(m.anchors.rack);
  if (!L) return;
  if (t < 0.3) H.L = between(m, L, at(m, -0.05, -0.3, 0.0, L, "mag"), span(t, 0.04, 0.3));
  else if (t < 0.4) H.L = at(m, -0.05, -0.3, 0.0, L, "mag");
  else if (t < 0.68) H.L = hold_ ?? L;
  else if (t < 0.75) H.L = between(m, hold_ ?? L, rack ?? L, span(t, 0.68, 0.75));
  else if (t < 0.83) H.L = rack ?? L;
  else H.L = between(m, rack ?? L, L, span(t, 0.83, 0.98));
  H.R.indexOff = 1;
}

/** the Wind Cannon cools rather than reloads: muzzle down, then back up */
function reloadVent(m, t, P) {
  P.rx -= 0.3 * hold(t, 0, 0.15, 0.85, 1);
  P.y -= 0.02 * hold(t, 0, 0.15, 0.85, 1);
}

const RELOADS = { mag: reloadMag, pistol: reloadPistol, vent: reloadVent, none: () => {} };

/** working a bolt or a pump after a shot: u is 0..1 through the cycle */
function cycleBolt(m, u, P, H) {
  const bolt = m.parts.bolt;
  if (!bolt) return;
  const lift = span(u, 0.14, 0.26) * (1 - span(u, 0.7, 0.8));
  const back = span(u, 0.28, 0.46) * (1 - span(u, 0.5, 0.66));
  bolt.rotateZ(lift * (m.boltLift ?? 1.05));
  bolt.position.z += back * (m.boltTravel ?? 0.09);
  P.rz += 0.08 * hold(u, 0, 0.2, 0.8, 1);
  const knob = spec(m.anchors.knob);
  if (knob) {
    const R0 = spec(m.gripR);
    if (u < 0.14) H.R = between(m, R0, knob, span(u, 0.0, 0.14));
    else if (u < 0.8) H.R = knob;
    else H.R = between(m, knob, R0, span(u, 0.8, 1));
  }
}

function cyclePump(m, u) {
  const pump = m.parts.pump;
  if (!pump) return;
  pump.position.z += (m.pumpTravel ?? 0.075) * span(u, 0.0, 0.42) * (1 - span(u, 0.5, 0.92));
}

/** inspect: roll the gun to show its right side, then swing it to show the left */
function inspectPose(t, P) {
  const a = hold(t, 0, 0.16, 0.42, 0.56);
  const b = hold(t, 0.44, 0.6, 0.84, 1);
  P.rz += 0.85 * a - 0.35 * b;
  P.ry += -0.25 * a + 0.75 * b;
  P.rx += 0.12 * a + 0.05 * b;
  P.x += -0.04 * a - 0.07 * b;
  P.y += 0.05 * a + 0.04 * b;
  P.z += 0.05 * a + 0.06 * b;
}

/**
 * Animate everything inside the model's group for this frame and pose the
 * arms onto it. Call once per frame after main.js has placed the group.
 *   state.reload   -1, or 0..1 through the reload
 *   state.fire     0..1 kick that decays after each shot (a rise = a shot)
 *   state.inspect  -1, or 0..1 through the inspect
 *   state.ads      0..1 down the sights
 *   state.sprint   0..1
 *   state.time     seconds, for idle motion and glows
 *   state.mag      optional rounds left; 0 hides an RPG's warhead
 */
export function animateWeapon(model, arms, state = {}, dt = 1 / 60) {
  if (!model) {
    arms?.update(null);
    return;
  }
  const a = model._a;
  const fire = clamp01(state.fire ?? 0);
  const reload = state.reload ?? -1;
  const inspect = state.inspect ?? -1;
  const sprint = clamp01(state.sprint ?? 0);
  const ads = clamp01(state.ads ?? 0);
  a.clock += dt;
  const time = state.time ?? a.clock;

  // a rise in the kick is a shot
  if (fire > a.lastFire + 0.12) {
    a.shots++;
    if (model.cycle) a.cycle = 0;
  }
  a.lastFire = fire;
  if (a.cycle >= 0) {
    a.cycle += dt / (model.cycleTime ?? 0.7);
    if (a.cycle >= 1 || reload >= 0) a.cycle = -1;
  }

  resetParts(model);
  const P = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
  const H = { R: spec(model.gripR), L: spec(model.gripL) };

  // blowback: back at the instant of the shot, home as the kick fades
  const blow = ease((fire - 0.42) / 0.5);
  if (model.parts.slide && model.style === "pistol") model.parts.slide.position.z += (model.slideTravel ?? 0.028) * blow;
  if (model.parts.bolt && !model.cycle) model.parts.bolt.position.z += (model.boltTravel ?? 0.03) * blow;
  if (H.R && fire > 0.6) H.R.squeeze = 1;

  if (reload >= 0) (RELOADS[model.style] ?? reloadMag)(model, clamp01(reload), P, H);
  else if (a.cycle >= 0) {
    if (model.cycle === "bolt") cycleBolt(model, a.cycle, P, H);
    else cyclePump(model, a.cycle);
  }
  if (inspect >= 0 && reload < 0) inspectPose(clamp01(inspect), P);

  // sprint: the muzzle drops and swings across the body
  const sp = sprint * (1 - ads);
  P.rx -= 0.42 * sp;
  P.ry += 0.62 * sp;
  P.rz += 0.38 * sp;
  P.x -= 0.03 * sp;
  P.y -= 0.03 * sp;
  if (sp > 0.3 && H.R) H.R.indexOff = Math.max(H.R.indexOff ?? 0, sp);
  if (H.R && (inspect >= 0 || reload >= 0)) H.R.indexOff = 1;

  // the Wind Cannon's fan idles, and screams while it fires
  if (model.parts.fan) {
    a.fan = (a.fan ?? 0) + dt * (2 + 45 * fire);
    model.parts.fan.rotation.z = a.fan;
  }
  // an RPG with nothing in it shows no warhead until the new one goes in
  if (model.parts.rocket) model.parts.rocket.visible = reload >= 0 ? reload > 0.5 : (state.mag ?? 1) > 0;
  // the glow of the wonder weapons breathes, and flares on a shot
  for (const g of model.glows) g.emissiveIntensity = g.userData.base * (0.85 + 0.15 * Math.sin(time * 3.1)) + fire * 2.5;

  const rig = model.rig;
  rig.position.set(P.x, P.y, -P.z);
  _eu.set(P.rx, P.ry, P.rz, "YXZ");
  rig.quaternion.setFromEuler(_eu);
  rig.updateMatrixWorld(true);
  H.R = resolve(model, H.R);
  H.L = resolve(model, H.L);
  arms?.update(model, H, ads);
}

/* ══ building ════════════════════════════════════════════════════════════ */

const ALL_PARTS = ["mag", "slide", "pump", "bolt", "cylinder"];

/**
 * A detailed first-person model of a weapon, with its moving parts, hand
 * anchors and the points main.js needs (muzzle, ejection port).
 */
export function buildWeaponModel(id) {
  const recipe = R[id] ?? R.pistol;
  const b = new Kit(0);
  const meta = recipe(b);
  const table = meta.kind === "knife" ? { ...mats(), ...knifeMats() } : mats();
  const { root, holders, calls, tris } = b.build(table, false);
  const rig = root;
  rig.name = "rig";
  rig.scale.setScalar(meta.scale);
  for (const [k, r] of Object.entries(meta.rest ?? {})) holders[k]?.rotation.set(r[0], r[1], r[2]);
  const group = new THREE.Group();
  group.name = `weapon:${id}`;
  group.add(rig);
  const parts = {};
  for (const k of ALL_PARTS) parts[k] = holders[k] ?? null;
  const moving = [];
  for (const [k, h] of Object.entries(holders)) {
    if (!k) continue;
    if (!(k in parts)) parts[k] = h;
    h.userData.rest = { p: h.position.clone(), q: h.quaternion.clone() };
    h.userData.hidden = !!meta.hidden?.includes(k);
    h.visible = !h.userData.hidden;
    moving.push(h);
  }
  const glows = [];
  const m = mats();
  rig.traverse((o) => {
    if (o.isMesh && o.material.userData.base && !glows.includes(o.material)) glows.push(o.material);
  });
  void m;
  const A = b.anchors;
  const s = meta.scale;
  const model = {
    id,
    kind: meta.kind,
    group,
    rig,
    scale: s,
    style: meta.style ?? "mag",
    cycle: meta.cycle ?? null,
    cycleTime: meta.cycleTime,
    muzzle: rig.getObjectByName("muzzle") ?? null,
    eject: rig.getObjectByName("eject") ?? null,
    gripR: A.gripR ?? null,
    gripL: A.gripL ?? null,
    sightY: (meta.sightY ?? 0) * s,
    sightZ: -(meta.sightF ?? 0) * s,
    scope: !!meta.scope,
    parts,
    anchors: A,
    moving,
    glows,
    shoulders: meta.shoulders ?? null,
    poles: meta.poles ?? null,
    magOut: new THREE.Vector3(...(meta.magOut ?? [0, -1, 0])).normalize(),
    magPull: meta.magPull ?? 0.075,
    magAway: new THREE.Vector3(...(meta.magAway ?? [-0.1, -0.32, 0.04])),
    handleTravel: meta.handleTravel ?? 0.055,
    boltTravel: meta.boltTravel,
    boltLift: meta.boltLift,
    slideTravel: meta.slideTravel,
    pumpTravel: meta.pumpTravel,
    calls,
    tris: Math.round(tris),
    _a: { clock: 0, lastFire: 0, shots: 0, cycle: -1 },
  };
  group.userData.model = model;
  return model;
}

/*
 * A cheaper version for third person and for guns lying on the ground: the
 * same recipe at a lower level of detail, every part merged, colours baked
 * into vertex colours so the whole gun is at most three draw calls (metal,
 * everything else, glow). Casts shadows.
 */
const WORLD_MATS = {};
function worldMats() {
  if (WORLD_MATS.metal) return WORLD_MATS;
  const T = textures();
  WORLD_MATS.metal = std({ vertexColors: true, metalness: 0.75, roughness: 0.45, normalMap: rep(T.grainN, 26), normalScale: nscale(0.3) });
  WORLD_MATS.other = std({ vertexColors: true, metalness: 0, roughness: 0.7, normalMap: rep(T.stipN, 24), normalScale: nscale(0.35) });
  WORLD_MATS.glow = std({ vertexColors: true, metalness: 0, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 1.4 });
  return WORLD_MATS;
}

export function buildWorldModel(id) {
  const recipe = R[id] ?? R.pistol;
  const b = new Kit(1);
  const meta = recipe(b);
  const table = meta.kind === "knife" ? { ...mats(), ...knifeMats() } : mats();
  const W = worldMats();
  const buckets = { metal: [], other: [], glow: [] };
  const col = new THREE.Color();
  for (const [name, p] of b.parts) {
    const r = meta.rest?.[name];
    _m4.identity();
    if (r) _m4.makeRotationFromEuler(_e.set(r[0], r[1], r[2])).premultiply(new THREE.Matrix4().makeTranslation(p.pivot.x, p.pivot.y, p.pivot.z)).multiply(new THREE.Matrix4().makeTranslation(-p.pivot.x, -p.pivot.y, -p.pivot.z));
    for (const [mk, list] of p.buckets) {
      const mat = table[mk];
      if (!mat || mat.transparent) continue;
      const glow = mat.emissiveIntensity > 0.5 && mat.emissive && mat.emissive.getHex() !== 0;
      const kind = glow ? "glow" : mat.metalness > 0.5 ? "metal" : "other";
      if (glow) col.copy(mat.emissive);
      else if (mk === "wood" || mk === "woodRed") col.setHex(mk === "wood" ? 0x5a3420 : 0x8a4a26);
      else col.copy(mat.color);
      for (const g0 of list) {
        const g = g0.clone();
        for (const k of Object.keys(g.attributes)) if (!KEEP.has(k)) g.deleteAttribute(k);
        if (r) g.applyMatrix4(_m4);
        const n = g.attributes.position.count;
        const c = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
        g.setAttribute("color", new THREE.BufferAttribute(c, 3));
        buckets[kind].push(g);
      }
    }
  }
  const group = new THREE.Group();
  group.name = `world:${id}`;
  for (const [k, list] of Object.entries(buckets)) {
    if (!list.length) continue;
    const g = mergeGeometries(list, false);
    for (const x of list) x.dispose();
    boxUV(g);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, W[k]);
    mesh.castShadow = k !== "glow";
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const p of b.parts.values()) for (const list of p.buckets.values()) for (const g of list) g.dispose();
  group.userData.kind = meta.kind;
  group.kind = meta.kind;
  return group;
}

/** k in 0..1: clean polished steel to soaked. The edge and point go first. */
export function setKnifeBlood(k) {
  BLOOD.value = clamp01(Number(k) || 0);
}

/* ── the Arc series ──────────────────────────────────────────────────── */

/*
 * Real guns rebuilt to fire charged rounds: each is the gun it is built on,
 * with glowing coils wound round the barrel and charge lines down the sides.
 * The coils sit just outside whatever the base gun has there, so they read
 * as fitted rather than painted on.
 */
function arcOf(baseId, glow, o) {
  return (b) => {
    const meta = R[baseId](b);
    b.base();
    const n = o.n ?? 4;
    for (let i = 0; i < n; i++) {
      const f = o.f0 + ((o.f1 - o.f0) * i) / Math.max(1, n - 1);
      b.ring(glow, o.R, 0.0017, 0, o.y ?? 0, f, 6, 26);
    }
    for (const sx of [-1, 1]) b.box(glow, 0.0013, 0.0019, o.sl, sx * o.sx, o.sy, o.sf);
    return meta;
  };
}

R.arcsmg = arcOf("msmc", "gCyan", { f0: 0.17, f1: 0.25, n: 3, R: 0.0165, sf: 0.04, sl: 0.12, sx: 0.0158, sy: -0.006 });
R.arcrifle = arcOf("type25", "gCyan", { f0: 0.32, f1: 0.42, n: 4, R: 0.013, sf: 0.04, sl: 0.16, sx: 0.0165, sy: -0.004 });
R.arcgunner = arcOf("hamr", "gPurple", { f0: 0.38, f1: 0.5, n: 5, R: 0.0165, sf: 0.08, sl: 0.22, sx: 0.0175, sy: -0.008 });
R.arcexploder = arcOf("rpg", "gOrange", { f0: -0.26, f1: 0.3, n: 6, R: 0.0262, sf: 0.0, sl: 0.5, sx: 0.0215, sy: 0.0 });
R.infinityarcer = arcOf("infinitysprayer", "gPurple", { f0: 0.4, f1: 0.5, n: 4, R: 0.0155, sf: 0.06, sl: 0.24, sx: 0.0235, sy: 0.004 });
