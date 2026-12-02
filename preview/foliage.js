/*
 * Dev preview for src/gfx/foliage.js — a 60 m patch of night forest lit the
 * way the game is: WebGL2, ACES filmic, sRGB out, a dim PMREM night sky as the
 * environment, a cool moon casting PCF shadows, hemisphere fill, two fires and
 * exponential fog. Trunks here are stand-ins built exactly the way buildMap
 * builds them (a tapered unit cylinder, centred, tilted by `lean`, merged).
 *
 * /preview/foliage.html?q=2&view=ground   (see the html for the other knobs)
 * With ?still=N it renders N frames, measures draw calls, and publishes the
 * numbers on window.__foliageStats for the screenshot script.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createFoliage, wind } from "../src/gfx/foliage.js";

const params = new URLSearchParams(location.search);
const num = (k, d) => {
  const v = parseFloat(params.get(k));
  return Number.isFinite(v) ? v : d;
};
let quality = Math.max(0, Math.min(3, Math.round(num("q", 2))));
const VIEW = params.get("view") ?? "ground";
const STILL = Math.round(num("still", 0));
if (STILL) document.body.classList.add("still");
if (params.has("wind")) wind.strength = num("wind", wind.strength);
wind.time = num("t", 0);

const HALF = 30;
const SKY = 0x0d1710;
const hud = document.getElementById("hud");

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261130);
const pick = (arr) => arr[Math.min(arr.length - 1, (rnd() * arr.length) | 0)];

// ── renderer, scene, light ────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = num("exp", 1.35);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.1, 260);

const moon = new THREE.DirectionalLight(0xa8c0e0, num("moon", 1.6));
moon.position.set(30, 55, -34);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 180 });
moon.shadow.camera.updateProjectionMatrix();
moon.shadow.bias = -0.0005;
moon.shadow.normalBias = 0.03;
scene.add(moon, moon.target);
scene.add(new THREE.HemisphereLight(0x3d5273, 0x0a0d12, 0.8));

scene.background = skyTexture();
scene.fog = new THREE.FogExp2(SKY, num("fog", 0.02));
scene.environment = nightEnvironment();
scene.environmentIntensity = 0.5;

function skyTexture() {
  const c = document.createElement("canvas");
  c.width = 2;
  c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, "#060b12");
  grd.addColorStop(0.62, "#0e1818");
  grd.addColorStop(1, "#0d1710");
  g.fillStyle = grd;
  g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function nightEnvironment() {
  const env = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const top = new THREE.Color(0.06, 0.09, 0.16), mid = new THREE.Color(0.03, 0.045, 0.04), low = new THREE.Color(0.01, 0.01, 0.008);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 10;
    if (y > 0) c.copy(mid).lerp(top, Math.sqrt(y));
    else c.copy(mid).lerp(low, Math.min(1, -y * 3));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 0.8, 1.0) }));
  glow.position.copy(moon.position).normalize().multiplyScalar(9);
  env.add(glow);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.04);
  pmrem.dispose();
  return rt.texture;
}

// ── the forest floor ──────────────────────────────────────────────
function dirtTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  const r = mulberry32(99);
  g.fillStyle = "#2a2219";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const x = r() * 512, y = r() * 512, s = 18 + r() * 60;
    const grd = g.createRadialGradient(x, y, 0, x, y, s);
    const tone = r() < 0.5 ? `rgba(18,14,10,${0.35 + r() * 0.3})` : `rgba(${52 + r() * 20},${46 + r() * 16},${30 + r() * 10},${0.25 + r() * 0.25})`;
    grd.addColorStop(0, tone);
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) g.fillRect(x - s + ox, y - s + oy, s * 2, s * 2);
  }
  for (let i = 0; i < 9000; i++) {
    const k = 0.6 + r() * 0.9;
    g.fillStyle = `rgba(${(58 * k) | 0},${(48 * k) | 0},${(34 * k) | 0},${0.35 + r() * 0.5})`;
    g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2);
  }
  // leaf litter and moss
  for (let i = 0; i < 1400; i++) {
    const moss = r() < 0.35;
    g.fillStyle = moss ? `rgba(${40 + r() * 16},${54 + r() * 20},${28 + r() * 8},0.55)` : `rgba(${70 + r() * 40},${48 + r() * 24},${26 + r() * 10},0.6)`;
    g.save();
    g.translate(r() * 512, r() * 512);
    g.rotate(r() * Math.PI);
    g.beginPath();
    g.ellipse(0, 0, 2 + r() * 4, 1 + r() * 2, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(40, 40);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ map: dirtTexture(), roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// a track across the patch, and two fires
const pathZ = (x) => Math.sin(x * 0.11) * 6 + 7;
const onPath = (x, z) => Math.abs(z - pathZ(x)) < 1.25;
const FIRES = [
  [-4, 2],
  [11, -13],
];
for (const [x, z] of FIRES) {
  const light = new THREE.PointLight(0xff8a3c, 26, 26, 2);
  light.position.set(x, 0.9, z);
  scene.add(light);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 7), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
  flame.position.set(x, 0.5, z);
  scene.add(flame);
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.18), new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 1 }));
    log.position.set(x, 0.1, z);
    log.rotation.y = (i / 3) * Math.PI;
    log.castShadow = true;
    scene.add(log);
  }
}

// ── trees and bushes, scattered the way main.js scatters them ─────
const CANOPY = [0x2f4a2b, 0x375733, 0x27401f, 0x3d5c34, 0x33502c, 0x2a4726];
const TRUNK = [0x3d2f22, 0x463527, 0x33281d, 0x4a3a2a];
const trees = [];
function plant(x, z, s) {
  if (Math.abs(x) > HALF - 1 || Math.abs(z) > HALF - 1) return;
  if (Math.hypot(x, z) < 8 || Math.abs(z - pathZ(x)) < 2.4) return;
  if (FIRES.some(([fx, fz]) => Math.hypot(x - fx, z - fz) < 4)) return;
  if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.3 * s + 0.6)) return;
  trees.push({ x, z, y: 0, height: 3.4 * s, radius: 2.4 * s, lean: (rnd() - 0.5) * 0.16, colour: pick(CANOPY), trunk: pick(TRUNK) });
}
for (let c = 0; c < 10; c++) {
  const a = rnd() * Math.PI * 2, d = 11 + rnd() * 17;
  const cx = Math.cos(a) * d, cz = Math.sin(a) * d;
  const n = 4 + ((rnd() * 6) | 0);
  for (let i = 0; i < n; i++) {
    const ta = rnd() * Math.PI * 2, td = rnd() * 8;
    plant(cx + Math.cos(ta) * td, cz + Math.sin(ta) * td, 0.7 + rnd() * 0.95);
  }
}
for (let i = 0; i < 34; i++) plant((rnd() - 0.5) * HALF * 2, (rnd() - 0.5) * HALF * 2, 0.6 + rnd() * 0.7);

{
  const unit = new THREE.CylinderGeometry(0.62, 1, 1, 8);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const parts = trees.map((t) => {
    const g = unit.clone();
    const rb = 0.44 * (t.height / 3.4);
    m.compose(new THREE.Vector3(t.x, t.height / 2, t.z), q.setFromEuler(e.set(0, 0, t.lean)), new THREE.Vector3(rb, t.height, rb));
    g.applyMatrix4(m);
    const c = new THREE.Color(t.trunk);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  });
  const trunks = new THREE.Mesh(mergeGeometries(parts, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  trunks.castShadow = trunks.receiveShadow = true;
  scene.add(trunks);
}

const BUSH = [0x2f4a2b, 0x3a5530, 0x2c4527, 0x41592f];
const bushes = [];
for (let i = 0; i < 46; i++) {
  const x = (rnd() - 0.5) * HALF * 1.9, z = (rnd() - 0.5) * HALF * 1.9;
  if (Math.hypot(x, z) < 4.5 || Math.abs(z - pathZ(x)) < 1.9) continue;
  if (FIRES.some(([fx, fz]) => Math.hypot(x - fx, z - fz) < 3)) continue;
  if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.9)) continue;
  bushes.push({ x, z, radius: 0.5 + rnd() * 0.9, colour: pick(BUSH) });
}

const grass = {
  colour: 0x4a5a32,
  density: 1,
  avoid: (x, z) => onPath(x, z) || FIRES.some(([fx, fz]) => (x - fx) ** 2 + (z - fz) ** 2 < 2.6),
};

let foliage = createFoliage({ scene, renderer, half: HALF, quality, trees, bushes, grass });
scene.add(foliage.group);
// ?a2c=0|1 overrides the quality's alpha-to-coverage, for comparing leaf edges
if (params.has("a2c")) {
  foliage.group.traverse((o) => {
    if (o.name === "foliage.leaves") {
      o.material.alphaToCoverage = params.get("a2c") === "1";
      o.material.needsUpdate = true;
    }
  });
}
window.__foliage = foliage;
window.__renderer = renderer;

// ── camera ────────────────────────────────────────────────────────
const look = { yaw: 0, pitch: 0 };
function aim(pos, target) {
  camera.position.set(...pos);
  const d = new THREE.Vector3(...target).sub(camera.position).normalize();
  look.yaw = Math.atan2(-d.x, -d.z);
  look.pitch = Math.asin(d.y);
}
function biggestNear(r) {
  let best = trees[0];
  for (const t of trees) if (Math.hypot(t.x, t.z) < r && t.radius > (best?.radius ?? 0)) best = t;
  return best;
}
const VIEWS = {
  ground: () => aim([3, 1.7, -5], [-3, 2.4, 28]), // away from the moon: lit canopies
  toward: () => aim([-2, 1.7, 7], [9, 5.5, -28]), // into the moon: backlit leaves
  up: () => {
    const t = biggestNear(16);
    aim([t.x + 1.3, 1.6, t.z + 1.0], [t.x - 0.3, t.height + t.radius * 1.4, t.z - 0.5]);
  },
  over: () => aim([0, 15, 31], [0, 0, -4]),
  // straight down on the shadow of a crown: the moon is high to +x/-z, so it falls to -x/+z
  shadow: () => {
    const t = biggestNear(16);
    const s = t.height / 3.4;
    aim([t.x - 2.6 * s, 9 * s, t.z + 6 * s], [t.x - 3 * s, 0, t.z + 3.4 * s]);
  },
  grass: () => aim([1.5, 0.8, -2.5], [-4, 0.35, 3]),
};
(VIEWS[VIEW] ?? VIEWS.ground)();

const keys = new Set();
addEventListener("keydown", (e) => {
  keys.add(e.code);
  const n = "0123".indexOf(e.key);
  if (n >= 0) {
    quality = n;
    foliage.setQuality(n);
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));
let drag = null;
addEventListener("pointerdown", (e) => (drag = [e.clientX, e.clientY]));
addEventListener("pointerup", () => (drag = null));
addEventListener("pointermove", (e) => {
  if (!drag) return;
  look.yaw -= (e.clientX - drag[0]) * 0.004;
  look.pitch = Math.max(-1.5, Math.min(1.5, look.pitch - (e.clientY - drag[1]) * 0.004));
  drag = [e.clientX, e.clientY];
});
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ── loop, and the numbers ─────────────────────────────────────────
function measure() {
  const info = renderer.info.render;
  const snap = () => {
    renderer.render(scene, camera);
    return { calls: info.calls, triangles: info.triangles };
  };
  const all = snap();
  foliage.group.visible = false;
  const none = snap();
  foliage.group.visible = true;
  const casters = [];
  foliage.group.traverse((o) => {
    if (o.isMesh && o.castShadow) {
      casters.push(o);
      o.castShadow = false;
    }
  });
  const unshadowed = snap();
  for (const o of casters) o.castShadow = true;

  // ?diff=1 — does the wind move anything? Two frames 0.4 s of wind apart, pixels compared.
  let windDiff;
  if (params.has("diff")) {
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const grab = () => {
      renderer.render(scene, camera);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    const a = grab();
    wind.update(0.4);
    foliage.update(0, camera);
    const b = grab();
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) changed++;
    }
    windDiff = { changedPixels: changed, fraction: +(changed / (w * h)).toFixed(4) };
  }

  // ?cycle=1 — every quality level, then dispose: no errors, and nothing left on the GPU
  let cycle;
  if (params.has("cycle")) {
    const before = { ...renderer.info.memory };
    const seen = [];
    for (const lvl of [0, 3, 1, quality]) {
      foliage.setQuality(lvl);
      foliage.update(1 / 60, camera);
      renderer.render(scene, camera);
      seen.push({ q: lvl, calls: renderer.info.render.calls, tufts: foliage.stats.grass.tufts, clumps: foliage.stats.canopy.clumps, ms: +foliage.stats.ms.total.toFixed(1) });
    }
    foliage.dispose();
    renderer.render(scene, camera);
    const disposed = { ...renderer.info.memory };
    foliage = createFoliage({ scene, renderer, half: HALF, quality, trees, bushes, grass });
    scene.add(foliage.group);
    window.__foliage = foliage;
    foliage.update(1 / 60, camera);
    cycle = { before, disposed, seen, groupGone: !scene.children.some((c) => c.name === "foliage" && c !== foliage.group) };
  }
  snap(); // leave the full frame on screen
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  // what the GPU actually rasterises: renderer.info counts the blades the shader collapses too
  const g = foliage.stats.grass;
  let grassDrawn = 0, tuftsDrawn = 0, grassTris = 0;
  foliage.group.traverse((o) => {
    if (o.name === "foliage.grass" && o.visible && frustum.intersectsObject(o)) {
      grassDrawn++;
      tuftsDrawn += o.count;
      const m = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) {
        const d = Math.hypot(m[i * 16 + 12] - camera.position.x, m[i * 16 + 14] - camera.position.z);
        grassTris += d > g.far ? 0 : d > g.lodAt ? g.bladesPerFarTuft * 3 : g.bladesPerTuft * 3;
      }
    }
  });
  return {
    quality,
    view: VIEW,
    totalCalls: all.calls,
    sceneCallsWithoutFoliage: none.calls,
    foliageCalls: all.calls - none.calls,
    foliageShadowCalls: all.calls - unshadowed.calls,
    foliageTriangles: all.triangles - none.triangles,
    grassChunksDrawn: grassDrawn,
    tuftsDrawn,
    grassTrianglesRasterised: grassTris,
    programs: renderer.info.programs.length,
    foliagePrograms: renderer.info.programs.filter((p) => p.cacheKey.includes("foliage-")).map((p) => p.cacheKey.match(/foliage-[a-z-]+-\d(-std|-lam)?/)?.[0]),
    windDiff,
    cycle,
    ...foliage.stats,
  };
}

// ?view=atlas: the painted leaf atlas itself, alpha-tested over a checker
let atlasView = null;
if (VIEW === "atlas") {
  const leaves = foliage.group.getObjectByName("foliage.leaves");
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    g.fillStyle = (i + j) % 2 ? "#202428" : "#33383d";
    g.fillRect(i * 8, j * 8, 8, 8);
  }
  const checker = new THREE.CanvasTexture(c);
  checker.magFilter = THREE.NearestFilter;
  const s = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  cam.position.z = 1;
  checker.colorSpace = THREE.SRGBColorSpace;
  const aspect = innerWidth / innerHeight;
  const quad = (mat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 / aspect, 2), mat);
    s.add(m);
    return m;
  };
  quad(new THREE.MeshBasicMaterial({ map: checker }));
  const tex = leaves.material.map;
  quad(new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, color: new THREE.Color(0x6f8a52) })).position.z = 0.2;
  atlasView = { scene: s, camera: cam };
}

let frames = 0;
let last = performance.now();
let hudAt = 0;
const fwd = new THREE.Vector3(), side = new THREE.Vector3();
function frame() {
  const t = performance.now();
  const dt = STILL ? 1 / 60 : Math.min(0.05, (t - last) / 1000);
  last = t;
  camera.rotation.set(look.pitch, look.yaw, 0, "YXZ");
  const speed = (keys.has("ShiftLeft") ? 14 : 5) * dt;
  camera.getWorldDirection(fwd);
  side.crossVectors(fwd, camera.up).normalize();
  if (keys.has("KeyW")) camera.position.addScaledVector(fwd, speed);
  if (keys.has("KeyS")) camera.position.addScaledVector(fwd, -speed);
  if (keys.has("KeyD")) camera.position.addScaledVector(side, speed);
  if (keys.has("KeyA")) camera.position.addScaledVector(side, -speed);
  if (keys.has("KeyE")) camera.position.y += speed;
  if (keys.has("KeyQ")) camera.position.y = Math.max(0.3, camera.position.y - speed);
  camera.updateMatrixWorld();
  foliage.update(dt, camera);
  if (atlasView) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.render(atlasView.scene, atlasView.camera);
    if (STILL && ++frames >= STILL) window.__foliageStats = { view: "atlas", ms: foliage.stats.ms };
    else requestAnimationFrame(frame);
    return;
  }
  renderer.render(scene, camera);
  frames++;
  if (!STILL && t - hudAt > 500) {
    hudAt = t;
    const s = foliage.stats;
    hud.textContent =
      `q${quality}  calls ${renderer.info.render.calls}  tris ${(renderer.info.render.triangles / 1000).toFixed(0)}k\n` +
      `grass ${s.grass.tufts} tufts / ${s.grass.chunks} chunks   leaves ${s.canopy.clumps} clumps   ${s.ms.total.toFixed(1)} ms\n` +
      `drag to look · WASD QE · 0-3 quality`;
  }
  if (STILL && frames >= STILL) {
    try {
      window.__foliageStats = measure();
    } catch (err) {
      window.__foliageStats = { error: String(err?.stack ?? err) };
    }
    return;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
