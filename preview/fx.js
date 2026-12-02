/*
 * A test bench for src/gfx/fx.js — a dark street at night, lit and graded the
 * way the game is (ACES, sRGB, bloom at 0.85, exponential fog), with a wall, a
 * concrete floor, a metal and a wooden crate, a brazier and a capsule
 * standing in for a zombie. Every effect fires on a loop.
 *
 * ?t=<seconds> freezes the scene at that moment instead: the clock is stepped
 * at a fixed 60 Hz from zero and Math.random is seeded, so the same URL always
 * draws the same frame — which is what screenshots need.
 */

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const params = new URLSearchParams(location.search);
const MODE = params.get("fx") ?? "all";
const FREEZE = params.has("t") ? Math.max(0, parseFloat(params.get("t"))) : null;
const CAM = params.get("cam") ?? (MODE === "muzzle" ? "fp" : MODE === "fire" ? "fire" : MODE === "casing" ? "floor" : "default");
const QUALITY = params.has("q") ? +params.get("q") : 2;

if (FREEZE !== null) {
  let s = (+(params.get("seed") ?? 7)) >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// imported after the seed, so texture painting and everything else is repeatable
const { createFx } = await import("../src/gfx/fx.js");

/* ── renderer, graded like the game ─────────────────────────────── */

// preserveDrawingBuffer: a frozen frame is drawn once, and a screenshot has to
// be able to read it back afterwards
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: FREEZE !== null });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1018);
scene.fog = new THREE.FogExp2(0x0a1018, 0.02);

const camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.1, 260);
scene.add(camera);

const target = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.5, 0.85));
composer.addPass(new OutputPass());
composer.setSize(innerWidth, innerHeight);

/* ── the set ────────────────────────────────────────────────────── */

scene.add(new THREE.HemisphereLight(0x3d5273, 0x0a0d12, 0.9));
const moon = new THREE.DirectionalLight(0xa8c0e0, 0.9);
moon.position.set(12, 24, -9);
moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024);
Object.assign(moon.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 80 });
moon.shadow.bias = -0.0012;
scene.add(moon);

const brazierAt = new THREE.Vector3(2.6, 1.1, -2.4);
const brazierLight = new THREE.PointLight(0xff7a2a, 2.6, 22, 2);
brazierLight.position.set(brazierAt.x, 1.6, brazierAt.z);
scene.add(brazierLight);

function concrete() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#5d5b57";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const k = 0.75 + Math.random() * 0.5;
    g.fillStyle = `rgba(${(93 * k) | 0},${(91 * k) | 0},${(87 * k) | 0},${Math.random() * 0.5})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  g.strokeStyle = "rgba(20,20,20,0.35)";
  g.lineWidth = 2;
  g.strokeRect(0, 0, 512, 512);
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    let x = Math.random() * 512;
    let y = Math.random() * 512;
    g.moveTo(x, y);
    for (let j = 0; j < 8; j++) {
      x += (Math.random() - 0.5) * 60;
      y += (Math.random() - 0.5) * 60;
      g.lineTo(x, y);
    }
    g.strokeStyle = "rgba(25,25,25,0.4)";
    g.lineWidth = 1;
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

const floorTex = concrete();
floorTex.repeat.set(12, 12);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.94 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const wallTex = concrete();
wallTex.repeat.set(4, 1.5);
const wall = new THREE.Mesh(new THREE.BoxGeometry(12, 3.6, 0.4), new THREE.MeshStandardMaterial({ map: wallTex, color: 0x8a8f98, roughness: 0.92 }));
wall.position.set(0, 1.8, -4.2);
wall.castShadow = wall.receiveShadow = true;
scene.add(wall);

const metal = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x55606c, metalness: 0.6, roughness: 0.45 }));
metal.position.set(-2.1, 0.5, -2.3);
metal.castShadow = metal.receiveShadow = true;
scene.add(metal);

const wood = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshStandardMaterial({ color: 0x6b4f2a, roughness: 0.85 }));
wood.position.set(-1.0, 0.45, -3.3);
wood.rotation.y = 0.3;
wood.castShadow = wood.receiveShadow = true;
scene.add(wood);

const skin = new THREE.MeshStandardMaterial({ color: 0x6f8f5c, roughness: 0.8 });
const zombie = new THREE.Group();
const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.9, 6, 14), skin);
body.position.y = 0.85;
const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), skin);
headMesh.position.y = 1.66;
zombie.add(body, headMesh);
zombie.position.set(0, 0, -1.6);
zombie.traverse((o) => (o.castShadow = true));
scene.add(zombie);

const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.45, 1.1, 16), new THREE.MeshStandardMaterial({ color: 0x3a2b22, roughness: 0.9 }));
barrel.position.set(brazierAt.x, 0.55, brazierAt.z);
barrel.castShadow = true;
scene.add(barrel);

/* ── cameras ────────────────────────────────────────────────────── */

const CAMS = {
  default: [0.6, 1.6, 3.0, 0, 1.1, -1.6],
  close: [0.9, 1.45, 0.4, 0, 1.25, -1.6],
  side: [3.4, 1.4, -0.6, 0, 1.1, -1.9],
  wide: [1.2, 2.6, 7.5, 0.4, 0.8, -2.2],
  fp: [0, 1.6, 2.2, 0, 1.45, -4.2],
  floor: [0.4, 1.5, 0.9, -0.2, 0.0, -1.6],
  fire: [1.4, 1.5, 0.2, 2.6, 1.45, -2.4],
  blast: [0.2, 1.7, 4.2, 1.0, 1.4, -3],
};
const cp = CAMS[CAM] ?? CAMS.default;
camera.position.set(cp[0], cp[1], cp[2]);
camera.lookAt(cp[3], cp[4], cp[5]);
camera.updateMatrixWorld();

/* ── the effects ────────────────────────────────────────────────── */

const made = performance.now();
const fx = createFx({ scene, camera, renderer, quality: QUALITY, sync: FREEZE !== null });
const buildMs = performance.now() - made;
await fx.ready;
const paintMs = performance.now() - made;
fx.groundAt = () => 0;
const brazier = MODE === "fire" || MODE === "all" || MODE === "explosion" ? fx.addFire(brazierAt, 1) : null;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const chest = V(0.05, 1.22, -1.32);
const head = V(0.02, 1.68, -1.44);
const dirTo = (from, to) => to.clone().sub(from).normalize();
const shotDir = (p) => dirTo(camera.position, p);
const jitter = (p, k) => p.clone().add(V((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k));

function gun(local) {
  return camera.localToWorld(local.clone());
}

function fireGun() {
  const fwd = camera.getWorldDirection(new THREE.Vector3());
  const tip = gun(V(0.26, -0.2, -1.1));
  fx.muzzle(tip, fwd, 1);
  // where it lands on the wall behind
  const aim = V((Math.random() - 0.5) * 1.6, 1.0 + Math.random() * 1.2, -4.0);
  fx.tracer(tip, aim);
  fx.impact(aim, V(0, 0, 1), "stone");
  const right = V(1, 0, 0).applyQuaternion(camera.quaternion);
  const vel = right.multiplyScalar(1.8 + Math.random() * 0.6).add(V(0, 2.2 + Math.random() * 0.6, 0));
  fx.casing(gun(V(0.3, -0.16, -0.62)), vel);
}

const SHOWS = {
  blood: { period: 1.2, at: [[0.0, () => fx.blood(chest, shotDir(chest), 8)]] },
  headshot: { period: 2.2, at: [[0.0, () => fx.blood(head, shotDir(head), 14, { headshot: true })]] },
  kill: {
    period: 4,
    at: [
      [0.0, () => fx.blood(chest, shotDir(chest), 18)],
      [0.0, () => fx.bleed(chest, 14)],
      [0.05, () => fx.decal(V(0.1, 0, -1.4), UP, 1.4, "blood")],
    ],
  },
  bleed: { period: 2, at: [[0.0, () => fx.bleed(V(0.28, 1.15, -1.45), 14)]] },
  explosion: { period: 5, at: [[0.0, () => fx.explosion(V(1.0, 0.15, -3.0), 4)]] },
  energy: {
    period: 3,
    at: [
      [0.0, () => fx.explosion(V(1.0, 0.5, -3.0), 3.5, 0x40ff80)],
      [1.5, () => fx.explosion(V(-0.8, 0.5, -3.0), 3.5, 0xb050ff)],
    ],
  },
  muzzle: { period: 1.6, at: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7].map((t) => [t, fireGun]) },
  tracer: {
    period: 0.8,
    at: [0, 0.1, 0.2, 0.3].map((t) => [
      t,
      () => {
        const from = V(7, 1.4, 1.5 - Math.random());
        const to = V(-3 + Math.random() * 3, 0.8 + Math.random() * 1.5, -4.0);
        fx.tracer(from, to);
        fx.muzzle(from, dirTo(from, to), 0.8);
        fx.impact(to, V(0, 0, 1), "stone");
      },
    ]),
  },
  casing: {
    period: 2,
    at: [0, 0.12, 0.24, 0.36, 0.48].map((t) => [
      t,
      () => fx.casing(V(0.2, 1.2, -0.6), V(1.6 + Math.random() * 0.6, 2.2 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4)),
    ]),
  },
  fire: { period: 10, at: [] },
  impact: {
    period: 2,
    at: [
      [0.0, () => fx.impact(V(-2.1, 0.7, -1.79), V(0, 0, 1), "metal")],
      [0.4, () => fx.impact(V(0.6, 1.4, -3.99), V(0, 0, 1), "stone")],
      [0.8, () => fx.impact(V(-0.85, 0.6, -2.86), V(0.3, 0, 0.95).normalize(), "wood")],
      [1.2, () => fx.impact(V(0.9, 0, -0.9), UP, "dirt")],
      [1.6, () => fx.impact(chest, shotDir(chest).negate(), "flesh")],
    ],
  },
  dirt: {
    period: 3,
    at: [
      [0.0, () => fx.dirt(V(0.9, 0.15, -1.2), 16)],
      [0.4, () => fx.dirt(V(0.9, 0.15, -1.2), 2)],
      [0.6, () => fx.dirt(V(0.9, 0.15, -1.2), 2)],
    ],
  },
  decals: {
    period: 100,
    at: [
      [
        0,
        () => {
          fx.decal(V(-0.4, 0, -1.2), UP, 1.4, "blood");
          fx.decal(V(0.8, 0, -0.6), UP, 0.6, "blood");
          fx.decal(V(-1.2, 0, -0.4), UP, 0.25, "blood");
          fx.decal(V(0.3, 0, 0.2), UP, 0.18, "blood");
          fx.decal(V(-0.3, 1.5, -3.99), V(0, 0, 1), 0.9, "blood");
          fx.decal(V(1.4, 1.1, -3.99), V(0, 0, 1), 0.2, "blood");
          for (let k = 0; k < 6; k++) fx.decal(V(0.6 + k * 0.22, 1.9 + (k % 2) * 0.2, -3.99), V(0, 0, 1), 0.12, "bullet");
          for (let k = 0; k < 3; k++) fx.impact(V(-2.3 + k * 0.25, 0.75, -1.79), V(0, 0, 1), "metal");
          fx.decal(V(1.8, 0, -1.4), UP, 2.0, "scorch");
          fx.decal(V(-0.6, 0, 0.6), UP, 0.9, "scorch");
        },
      ],
    ],
  },
};
SHOWS.all = {
  period: 6,
  at: [
    ...SHOWS.blood.at,
    [0.6, () => fx.blood(head, shotDir(head), 14, { headshot: true })],
    [1.2, () => fx.impact(V(-2.1, 0.7, -1.79), V(0, 0, 1), "metal")],
    [1.4, () => fx.impact(V(0.6, 1.4, -3.99), V(0, 0, 1), "stone")],
    [2.0, () => fx.explosion(V(1.6, 0.15, -3.2), 3.5)],
    [3.4, () => fx.dirt(V(0.9, 0.15, -1.2), 16)],
    [4.0, () => fx.explosion(V(-1.2, 0.6, -3.0), 3, 0x40ff80)],
    ...SHOWS.tracer.at.map(([t, f]) => [t + 4.6, f]),
  ],
};
const show = SHOWS[MODE] ?? SHOWS.all;

/* ── clock ──────────────────────────────────────────────────────── */

let clock = 0;
let fired = new Set();
function events(t0, t1) {
  // fire whatever falls in [t0, t1), on a loop of show.period
  const p = show.period;
  for (let k = 0; k < show.at.length; k++) {
    const [at, fn] = show.at[k];
    const cycle = Math.floor((t1 - at) / p);
    if (cycle < 0) continue;
    const when = at + cycle * p;
    const key = `${k}:${cycle}`;
    if (when < t1 && when >= t0 - 1e-9 && !fired.has(key)) {
      fired.add(key);
      fn();
    }
  }
}

const hud = document.getElementById("hud");
if (params.get("hud") === "0") hud.classList.add("hidden");
function readout(extra = "") {
  const s = fx.stats();
  hud.textContent = `fx=${MODE} cam=${CAM} q=${s.quality} t=${clock.toFixed(2)}s  build ${buildMs.toFixed(0)} ms, painted ${paintMs.toFixed(0)} ms
particles ${s.particles}/${s.particleCap}  decals ${s.decals}  casings ${s.casings}  chunks ${s.chunks}  fires ${s.fires}${extra}`;
}

/** Draw calls the effects add to a plain render of the scene. */
function drawCalls() {
  const rt = new THREE.WebGLRenderTarget(64, 64);
  renderer.setRenderTarget(rt);
  renderer.info.autoReset = false;
  const mine = scene.children.filter((o) => o.name?.startsWith("fx."));
  const vis = mine.map((o) => o.visible);
  renderer.info.reset();
  renderer.render(scene, camera);
  const withFx = renderer.info.render.calls;
  mine.forEach((o) => (o.visible = false));
  renderer.info.reset();
  renderer.render(scene, camera);
  const without = renderer.info.render.calls;
  mine.forEach((o, k) => (o.visible = vis[k]));
  renderer.info.autoReset = true;
  renderer.setRenderTarget(null);
  rt.dispose();
  return { withFx, without, fx: withFx - without };
}

window.__fx = fx;
window.__renderer = renderer;
window.__scene = scene;
window.__drawCalls = drawCalls;
/** Step the effects n frames with no new spawns, for allocation checks. */
window.__steps = (n) => {
  const t0 = performance.now();
  for (let k = 0; k < n; k++) fx.update(1 / 60, camera);
  return performance.now() - t0;
};
/** Step n frames while the show keeps firing. */
window.__run = (n) => {
  const t0 = performance.now();
  for (let k = 0; k < n; k++) {
    const t1 = clock + 1 / 60;
    events(clock, t1);
    clock = t1;
    fx.update(1 / 60, camera);
  }
  return performance.now() - t0;
};

if (FREEZE !== null) {
  const dt = 1 / 60;
  while (clock < FREEZE - 1e-9) {
    const t1 = Math.min(FREEZE, clock + dt);
    events(clock, t1);
    fx.update(t1 - clock, camera);
    clock = t1;
  }
  events(clock, clock + 1e-6);
  fx.update(1e-6, camera);
  composer.render();
  const calls = drawCalls();
  readout(`  draw calls: scene ${calls.without}, fx +${calls.fx}`);
  composer.render();
  window.__info = { ...fx.stats(), calls, buildMs: Math.round(buildMs), paintMs: Math.round(paintMs) };
  window.__ready = true;
} else {
  let last = performance.now();
  let acc = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t1 = clock + dt;
    events(clock, t1);
    clock = t1;
    if (brazier) brazier.setIntensity(0.85 + Math.sin(clock * 1.3) * 0.15);
    fx.update(dt, camera);
    composer.render();
    acc += dt;
    if (acc > 0.25) {
      acc = 0;
      readout();
    }
  });
  window.__ready = true;
}

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});
