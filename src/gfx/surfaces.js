/*
 * What the world is made of.
 *
 * Every surface gets a real PBR set — albedo, a normal map and an
 * occlusion/roughness/metalness map — and none of them is a file. They are
 * painted on the GPU at startup, one tileable procedural shader per material,
 * into render targets that are then used as ordinary textures with mipmaps.
 * A thousand-pixel set takes a fraction of a millisecond to bake and nothing
 * to download.
 *
 * The maps are still written as coloured boxes. `materialFor` decides what a
 * prop is made of from its colour and shape — greys become concrete or metal,
 * browns become planks or bark, the house palettes become plaster and roof —
 * and the colour then tints the texture, so every map keeps the look it was
 * designed with and gains a surface.
 */

import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const BAKE = /* glsl */ `
uniform int uKind;
uniform int uOut;
uniform float uTexel;
varying vec2 vUv;

float hh(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hh2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
// value noise that wraps every 'per' cells, so the texture tiles
float pn(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hh(mod(i, per));
  float b = hh(mod(i + vec2(1, 0), per));
  float c = hh(mod(i + vec2(0, 1), per));
  float d = hh(mod(i + vec2(1, 1), per));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, vec2 per, int oct) {
  float s = 0.0, a = 0.5, n = 0.0;
  vec2 p = uv * per;
  for (int i = 0; i < 7; i++) {
    if (i >= oct) break;
    s += a * pn(p, per);
    n += a;
    p *= 2.0;
    per *= 2.0;
    a *= 0.5;
  }
  return s / n;
}
// cellular noise that wraps: x = nearest, y = second nearest, z = cell id
vec3 vor(vec2 uv, vec2 per) {
  vec2 p = uv * per;
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 c = mod(i + g, per);
      vec2 o = hh2(c);
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; id = hh(c + 7.0); }
      else if (d < d2) d2 = d;
    }
  return vec3(d1, d2, id);
}

/* Each material: height h, albedo a, roughness r, occlusion o, metal m. */
void surf(vec2 uv, out float h, out vec3 a, out float r, out float o, out float m) {
  m = 0.0;
  o = 1.0;
  if (uKind == 0) { // concrete, board-formed
    float n = fbm(uv, vec2(8.0), 6);
    float pores = smoothstep(0.78, 0.9, pn(uv * 180.0, vec2(180.0)));
    float stain = fbm(uv + 3.1, vec2(3.0), 4);
    float seam = 1.0 - smoothstep(0.0, 0.006, abs(fract(uv.y * 5.0) - 0.5) - 0.494);
    vec3 cr = vor(uv, vec2(5.0));
    float crack = (1.0 - smoothstep(0.0, 0.02, cr.y - cr.x)) * step(0.62, fbm(uv + 9.0, vec2(4.0), 3));
    h = n * 0.5 - pores * 0.3 - seam * 0.4 - crack * 0.6;
    a = vec3(0.86) * (0.82 + 0.3 * n) * (1.0 - 0.22 * smoothstep(0.45, 0.8, stain)) * (1.0 - pores * 0.35) * (1.0 - crack * 0.5);
    a *= mix(vec3(1.0), vec3(0.96, 1.0, 0.94), smoothstep(0.5, 0.8, stain));
    r = 0.88 + 0.1 * n;
    o = 1.0 - crack * 0.6 - pores * 0.3 - seam * 0.3;
  } else if (uKind == 1) { // plaster, rough-cast and peeling
    float n = fbm(uv, vec2(10.0), 6);
    float grit = pn(uv * 260.0, vec2(260.0));
    float peel = smoothstep(0.58, 0.6, fbm(uv + 1.7, vec2(4.0), 5));
    float edge = smoothstep(0.55, 0.58, fbm(uv + 1.7, vec2(4.0), 5)) - peel;
    h = n * 0.35 + grit * 0.25 - peel * 0.5 + edge * 0.3;
    a = vec3(0.9) * (0.86 + 0.22 * n) * mix(1.0, 0.62, peel);
    a *= mix(vec3(1.0), vec3(0.92, 0.88, 0.82), smoothstep(0.4, 0.8, fbm(uv * vec2(1.0, 0.25), vec2(3.0, 1.0), 4)));
    r = 0.9;
    o = 1.0 - peel * 0.25 - edge * 0.2;
  } else if (uKind == 2) { // brick
    vec2 g = vec2(uv.x * 18.0, uv.y * 52.0);
    float row = floor(g.y);
    g.x += mod(row, 2.0) * 0.5;
    vec2 cell = floor(g);
    vec2 f = fract(g);
    vec2 e = min(f, 1.0 - f) * vec2(0.225, 0.077);
    float mortar = 1.0 - smoothstep(0.004, 0.007, min(e.x, e.y));
    float id = hh(mod(cell, vec2(18.0, 52.0)));
    float chip = smoothstep(0.65, 0.8, pn(uv * vec2(300.0, 300.0), vec2(300.0)));
    float n = fbm(uv, vec2(16.0), 5);
    h = (1.0 - mortar) * (0.7 + 0.2 * n - chip * 0.3) + mortar * 0.15 * n;
    a = mix(vec3(0.9) * (0.7 + 0.45 * id) * (0.85 + 0.25 * n), vec3(1.05, 1.02, 0.95), mortar);
    a *= 1.0 - chip * 0.2;
    r = mix(0.82, 0.95, mortar);
    o = 1.0 - mortar * 0.45;
  } else if (uKind == 3) { // planks
    float bw = 22.0;
    float y = uv.y * bw;
    float board = floor(y);
    float fy = fract(y);
    float seam = 1.0 - smoothstep(0.0, 0.05, min(fy, 1.0 - fy));
    float off = hh(vec2(board, 3.0));
    float joint = 1.0 - smoothstep(0.0, 0.004, abs(fract(uv.x * 2.0 + off) - 0.5) - 0.497);
    float grain = fbm(vec2(uv.x * 0.5 + off, uv.y * 8.0 + board * 0.37), vec2(2.0, 176.0), 5);
    float rings = sin((grain * 30.0 + fy * 5.0)) * 0.5 + 0.5;
    float knot = smoothstep(0.08, 0.0, length((fract(vec2(uv.x * 3.0 + off * 7.0, y)) - 0.5) * vec2(2.5, 1.0))) * step(0.8, hh(vec2(board, 9.0)));
    h = 0.6 + rings * 0.2 - seam * 0.7 - joint * 0.5 - knot * 0.2;
    float tone = 0.72 + 0.35 * off;
    a = vec3(0.95) * tone * (0.78 + 0.25 * rings) * (1.0 - knot * 0.5) * (1.0 - seam * 0.6);
    r = 0.72 + 0.15 * grain;
    o = 1.0 - seam * 0.6 - joint * 0.4;
  } else if (uKind == 4) { // bark
    float n = fbm(vec2(uv.x, uv.y * 0.25), vec2(12.0, 3.0), 6);
    float ridge = 1.0 - abs(pn(vec2(uv.x * 26.0 + n * 3.0, uv.y * 4.0), vec2(26.0, 4.0)) * 2.0 - 1.0);
    float fis = smoothstep(0.75, 1.0, ridge);
    float moss = smoothstep(0.62, 0.75, fbm(uv + 5.0, vec2(4.0), 4));
    h = 1.0 - fis + n * 0.3;
    a = vec3(0.85) * (0.55 + 0.6 * (1.0 - fis)) * (0.85 + 0.3 * n);
    a = mix(a, vec3(0.62, 0.75, 0.45), moss * 0.5);
    r = 0.95;
    o = 1.0 - fis * 0.7;
  } else if (uKind == 5) { // rock
    vec3 v = vor(uv, vec2(6.0));
    float facet = v.x;
    float n = fbm(uv, vec2(8.0), 6);
    float lichen = smoothstep(0.66, 0.72, fbm(uv + 2.0, vec2(6.0), 5));
    h = 1.0 - facet * 0.6 + n * 0.5;
    a = vec3(0.88) * (0.7 + 0.35 * n + 0.15 * v.z) * mix(1.0, 1.25, lichen);
    a *= mix(vec3(1.0), vec3(0.95, 1.05, 0.85), lichen);
    r = 0.82 - lichen * 0.1;
    o = 0.7 + 0.3 * (1.0 - smoothstep(0.7, 1.0, v.y - v.x < 0.05 ? 1.0 : 0.0));
  } else if (uKind == 6) { // painted metal, worn through and rusting
    float n = fbm(uv, vec2(6.0), 5);
    float scratch = smoothstep(0.985, 1.0, pn(vec2(uv.x * 600.0, uv.y * 8.0), vec2(600.0, 8.0))) * step(0.5, n);
    float rust = smoothstep(0.55, 0.7, fbm(vec2(uv.x * 2.0, uv.y * 0.6 + n * 0.2), vec2(6.0, 2.0), 5));
    float drip = smoothstep(0.6, 0.9, fbm(vec2(uv.x * 4.0, uv.y * 0.2), vec2(24.0, 1.0), 3)) * smoothstep(0.3, 0.6, n);
    float bare = max(scratch, smoothstep(0.75, 0.8, n));
    rust = max(rust, drip * 0.8);
    h = 0.5 + n * 0.2 - scratch * 0.3 + rust * 0.4 * pn(uv * 200.0, vec2(200.0));
    a = vec3(0.9) * (0.88 + 0.15 * n);
    a = mix(a, vec3(1.15, 1.15, 1.2), bare * (1.0 - rust));
    a = mix(a, vec3(0.95, 0.52, 0.28), rust);
    r = mix(mix(0.45, 0.35, bare), 0.92, rust);
    m = bare * (1.0 - rust);
    o = 1.0 - rust * 0.15;
  } else if (uKind == 7) { // earth: soil, grit, pebbles, leaf litter
    float n = fbm(uv, vec2(8.0), 7);
    vec3 v = vor(uv, vec2(40.0));
    float pebble = (1.0 - smoothstep(0.18, 0.34, v.x)) * step(0.7, v.z);
    vec3 lv = vor(uv + 0.37, vec2(26.0));
    float leaf = (1.0 - smoothstep(0.25, 0.4, lv.x)) * step(0.62, lv.z);
    float grit = pn(uv * 300.0, vec2(300.0));
    h = n * 0.6 + pebble * 0.5 + leaf * 0.15 + grit * 0.15;
    a = vec3(0.78, 0.74, 0.7) * (0.45 + 0.45 * n) * (0.9 + 0.2 * grit);
    a = mix(a, vec3(0.95) * (0.6 + 0.4 * v.z), pebble);
    a = mix(a, vec3(0.9, 0.7, 0.45) * (0.6 + 0.5 * lv.z), leaf * 0.75);
    r = 0.93 - pebble * 0.15;
    o = 0.75 + 0.25 * n;
  } else if (uKind == 8) { // asphalt, cracked and patched
    float n = fbm(uv, vec2(8.0), 5);
    float agg = pn(uv * 420.0, vec2(420.0));
    vec3 cr = vor(uv, vec2(4.0));
    float crack = (1.0 - smoothstep(0.0, 0.012, cr.y - cr.x)) * step(0.55, fbm(uv + 4.0, vec2(3.0), 3));
    float patchy = smoothstep(0.62, 0.64, fbm(uv + 8.0, vec2(3.0), 4));
    h = agg * 0.4 + n * 0.3 - crack * 0.8;
    a = vec3(0.8) * (0.7 + 0.35 * agg) * (0.85 + 0.25 * n) * mix(1.0, 0.75, patchy) * (1.0 - crack * 0.6);
    r = mix(0.9, 0.8, patchy);
    o = 1.0 - crack * 0.7;
  } else { // roof shingles
    vec2 g = vec2(uv.x * 16.0, uv.y * 24.0);
    float row = floor(g.y);
    g.x += hh(vec2(row, 1.0)) * 0.6;
    vec2 f = fract(g);
    float id = hh(mod(floor(g), vec2(16.0, 24.0)));
    float lip = smoothstep(0.0, 0.12, f.y);
    float gap = 1.0 - smoothstep(0.0, 0.03, min(f.x, 1.0 - f.x));
    float n = fbm(uv, vec2(12.0), 5);
    h = lip * 0.8 - gap * 0.6 + n * 0.2 + (1.0 - f.y) * 0.3;
    a = vec3(0.9) * (0.68 + 0.4 * id) * (0.85 + 0.25 * n) * (1.0 - gap * 0.5) * (0.75 + 0.25 * lip);
    r = 0.88;
    o = 0.65 + 0.35 * lip;
  }
}

void main() {
  float h, r, o, m;
  vec3 a;
  surf(vUv, h, a, r, o, m);
  if (uOut == 0) {
    gl_FragColor = vec4(clamp(a, 0.0, 1.0), 1.0);
  } else if (uOut == 1) {
    float h1, h2, h3, h4, r2, o2, m2;
    vec3 a2;
    surf(fract(vUv + vec2(uTexel, 0.0)), h1, a2, r2, o2, m2);
    surf(fract(vUv - vec2(uTexel, 0.0)), h2, a2, r2, o2, m2);
    surf(fract(vUv + vec2(0.0, uTexel)), h3, a2, r2, o2, m2);
    surf(fract(vUv - vec2(0.0, uTexel)), h4, a2, r2, o2, m2);
    vec3 n = normalize(vec3((h2 - h1) * 3.0, (h4 - h3) * 3.0, 1.0));
    gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
  } else {
    gl_FragColor = vec4(clamp(o, 0.0, 1.0), clamp(r, 0.04, 1.0), clamp(m, 0.0, 1.0), 1.0);
  }
}
`;

export const KINDS = ["concrete", "plaster", "brick", "planks", "bark", "rock", "metal", "earth", "asphalt", "roof"];

const sets = new Map();
let bakedSize = 0;

/*
 * Every material this module hands out, so a re-bake can move them onto the
 * new textures. A disposed material drops out of the list by itself.
 */
const TEX_SLOTS = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"];
const made = new Set();
function track(m) {
  made.add(m);
  m.addEventListener("dispose", () => made.delete(m));
  return m;
}

/**
 * Bake every material once. Re-baking at a new size (the graphics level
 * changed) makes new textures and moves every material onto them —
 * this module's own, and any in `roots` that borrowed the textures — before
 * the old ones are freed.
 *
 * The old textures used to be freed with materials still holding them, and a
 * freed texture draws black: switching to Low from the settings turned the
 * houses, the walls and the ground pitch black, and the material cache kept
 * them black for every run after. (Resizing the old targets in place instead
 * crashed the tab on this machine's Intel GPU.)
 */
export function bakeSurfaces(renderer, size = 1024, roots = []) {
  if (bakedSize === size && sets.size) return sets;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uKind: { value: 0 }, uOut: { value: 0 }, uTexel: { value: 1 / size } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: BAKE,
  });
  const quad = new FullScreenQuad(mat);
  const prev = renderer.getRenderTarget();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const swap = new Map(); // old texture → its replacement
  const retire = [];
  KINDS.forEach((name, kind) => {
    const old = sets.get(name);
    const out = [];
    for (let o = 0; o < 3; o++) {
      const rt = new THREE.WebGLRenderTarget(size, size, {
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        colorSpace: o === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace,
        anisotropy: aniso,
      });
      mat.uniforms.uKind.value = kind;
      mat.uniforms.uOut.value = o;
      renderer.setRenderTarget(rt);
      quad.render(renderer);
      out.push(rt);
    }
    const set = { map: out[0].texture, normalMap: out[1].texture, orm: out[2].texture, targets: out };
    if (old) {
      swap.set(old.map, set.map);
      swap.set(old.normalMap, set.normalMap);
      swap.set(old.orm, set.orm);
      retire.push(...old.targets);
      Object.assign(old, set);
    } else sets.set(name, set);
  });
  renderer.setRenderTarget(prev);
  quad.dispose();
  mat.dispose();
  if (swap.size) {
    const repoint = (m) => {
      if (!m) return;
      for (const k of TEX_SLOTS) {
        const t = m[k];
        if (t && swap.has(t)) m[k] = swap.get(t);
      }
    };
    for (const m of made) repoint(m);
    // the cache hands materials out again after a map change has disposed them,
    // so they leave the list above while still in use
    for (const m of cacheMats.values()) repoint(m);
    for (const root of roots) {
      root?.traverse?.((o) => {
        if (Array.isArray(o.material)) o.material.forEach(repoint);
        else repoint(o.material);
      });
    }
    // only now that nothing holds them
    for (const t of retire) t.dispose();
  }
  bakedSize = size;
  return sets;
}

/* ── which material a coloured box is ───────────────────────────── */

const known = new Map();
/** Map palettes that have a definite meaning. */
export function teach(hexes, kind) {
  for (const h of hexes) known.set(h, kind);
}

const hsl = { h: 0, s: 0, l: 0 };
const tmp = new THREE.Color();

/**
 * Guess a surface from a prop's colour and shape. Greys are concrete when
 * light and metal when dark, browns are planks (or bark, on a cylinder),
 * reds are brick, greens are mossy rock.
 */
export function kindFor(hex, shape = "box") {
  if (known.has(hex)) return known.get(hex);
  tmp.setHex(hex).getHSL(hsl, THREE.SRGBColorSpace);
  const hue = hsl.h * 360;
  if (hsl.s < 0.12) {
    if (hsl.l < 0.2) return shape === "cyl" ? "metal" : "asphalt";
    if (hsl.l < 0.32) return "metal";
    return "concrete";
  }
  if (hue < 18 || hue > 340) return hsl.s > 0.35 ? "brick" : "plaster";
  if (hue < 50) return shape === "cyl" ? "bark" : hsl.l < 0.3 ? "planks" : hsl.s > 0.4 ? "planks" : "plaster";
  if (hue < 75) return "plaster";
  if (hue < 170) return "rock";
  return "metal";
}

/** World-scale tiling: a box face spans its own metres, and a tile is this many. */
export const TILE_METRES = { concrete: 4, plaster: 4, brick: 4, planks: 4, bark: 2, rock: 3, metal: 3, earth: 4, asphalt: 6, roof: 4 };

const cacheMats = new Map();

/*
 * Super Low: the materials the game had before the baked surfaces — flat
 * Lambert in the prop's colour over a grey grain with a darker border, which
 * is what let one block be told from the next. Set before a map is built.
 */
let retro = false;
export function setRetroSurfaces(on) {
  retro = !!on;
}
let grainTex = null;
function grainTexture() {
  if (grainTex) return grainTex;
  const size = 128; // it is grain, not a photograph
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const k = 200 + Math.random() * 55;
    g.fillStyle = `rgba(${k | 0},${k | 0},${k | 0},0.5)`;
    g.fillRect(Math.random() * size, Math.random() * size, 1.6, 1.6);
  }
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * size;
    g.strokeStyle = `rgba(150,150,150,${0.06 + Math.random() * 0.12})`;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + (Math.random() - 0.5) * 12, size);
    g.stroke();
  }
  const grad = g.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, "rgba(255,255,255,0.10)");
  grad.addColorStop(1, "rgba(0,0,0,0.10)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  g.strokeStyle = "rgba(0,0,0,0.34)";
  g.lineWidth = 4;
  g.strokeRect(0, 0, size, size);
  g.strokeStyle = "rgba(0,0,0,0.13)";
  g.lineWidth = 2;
  g.strokeRect(3, 3, size - 6, size - 6);
  grainTex = new THREE.CanvasTexture(c);
  grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping;
  grainTex.colorSpace = THREE.SRGBColorSpace;
  return grainTex;
}

/**
 * A material for a prop colour. Shared by every prop of that colour, so a
 * merged map still draws in a handful of calls.
 */
export function materialFor(hex, shape = "box", opts = {}) {
  const kind = opts.kind ?? kindFor(hex, shape);
  const key = `${hex}:${kind}:${opts.vertexColors ? 1 : 0}:${retro ? 1 : 0}`;
  let m = cacheMats.get(key);
  if (m) return m;
  if (retro) {
    m = new THREE.MeshLambertMaterial({ color: hex, map: grainTexture(), vertexColors: !!opts.vertexColors });
    m.userData.kind = kind; // still metal, wood or stone to a bullet
    cacheMats.set(key, m);
    return m;
  }
  const set = sets.get(kind);
  m = new THREE.MeshStandardMaterial({
    color: hex,
    map: set?.map ?? null,
    normalMap: set?.normalMap ?? null,
    roughnessMap: set?.orm ?? null,
    metalnessMap: set?.orm ?? null,
    aoMap: set?.orm ?? null,
    roughness: 1,
    metalness: 1,
    aoMapIntensity: 0.85,
    vertexColors: !!opts.vertexColors,
    envMapIntensity: kind === "metal" ? 1 : 0.6,
  });
  m.normalScale.set(1, -1).multiplyScalar(kind === "bark" || kind === "rock" ? 1.4 : 1);
  m.userData.kind = kind;
  cacheMats.set(key, m);
  return track(m);
}

export function clearMaterialCache() {
  for (const m of cacheMats.values()) m.dispose();
  cacheMats.clear();
}

/* ── the ground ──────────────────────────────────────────────────── */

const GROUND_HEAD = /* glsl */ `
varying vec3 vGW;
uniform float uWet;
uniform vec3 uMoss;
uniform float uMossAmt;
float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y);
}
float gf(vec2 p) { return gn(p) * 0.5 + gn(p * 2.1 + 3.7) * 0.3 + gn(p * 4.3 + 9.1) * 0.2; }
`;

/**
 * The floor of a map: earth or asphalt at world scale, broken up at a larger
 * scale so the tiling never shows, mossy in places, with puddles where the
 * ground dips — puddles that are near-mirrors and so show the sky, the moon
 * and the fires.
 */
export function groundKind(hex) {
  new THREE.Color(hex).getHSL(hsl, THREE.SRGBColorSpace);
  return hsl.s < 0.1 ? "asphalt" : "earth";
}

/**
 * The floor's plane, its UVs already counted in tiles. A render target's
 * texture cannot be cloned to give it a repeat of its own, so the repeat is
 * baked into the geometry instead.
 */
export function groundGeometry(half, kind) {
  const g = new THREE.PlaneGeometry(half * 2, half * 2, 1, 1);
  const rep = (half * 2) / TILE_METRES[kind];
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep, uv.getY(i) * rep);
  return g;
}

export function groundMaterial(hex, half, opts = {}) {
  const kind = opts.kind ?? groundKind(hex);
  const set = sets.get(kind);
  const m = new THREE.MeshStandardMaterial({
    color: hex,
    map: set?.map ?? null,
    normalMap: set?.normalMap ?? null,
    roughnessMap: set?.orm ?? null,
    aoMap: set?.orm ?? null,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 1,
  });
  // asphalt is smooth to the eye; a strong normal map makes it read as water
  const ns = kind === "asphalt" ? 0.45 : 1.3;
  m.normalScale.set(ns, -ns);
  const uniforms = {
    uWet: { value: opts.wet ?? 0.5 },
    uMoss: { value: new THREE.Color(opts.moss ?? 0x3a4a26) },
    uMossAmt: { value: opts.mossAmt ?? (kind === "earth" ? 0.55 : 0) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + GROUND_HEAD)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float macro = gf(vGW.xz * 0.045);
        float macro2 = gf(vGW.xz * 0.17 + 5.0);
        diffuseColor.rgb *= 0.7 + 0.55 * macro;
        float mossy = smoothstep(0.45, 0.7, gf(vGW.xz * 0.11 + 2.0)) * uMossAmt;
        diffuseColor.rgb = mix(diffuseColor.rgb, uMoss * (0.6 + 0.6 * macro2), mossy * 0.7);
        float puddle = smoothstep(0.66, 0.7, gf(vGW.xz * 0.075 + 11.0) * 0.75 + macro2 * 0.25) * uWet;
        float damp = smoothstep(0.55, 0.68, gf(vGW.xz * 0.075 + 11.0) * 0.75 + macro2 * 0.25) * uWet;
        diffuseColor.rgb *= mix(1.0, 0.55, damp);
        diffuseColor.rgb *= mix(1.0, 0.4, puddle);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.55, damp);
        roughnessFactor = mix(roughnessFactor, 0.03, puddle);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        normal = normalize(mix(normal, normalize(vNormal), puddle * 0.95));`,
      );
  };
  m.customProgramCacheKey = () => "ground-v1";
  m.userData.uniforms = uniforms;
  return track(m);
}
