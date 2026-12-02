/*
 * Dev-only preview for src/gfx/guns.js. Vite serves it at /preview/guns.html;
 * production builds never see it.
 *
 *   /preview/guns.html                      every weapon, side on, in a grid
 *   /preview/guns.html?grid=world           the same grid, world models
 *   /preview/guns.html?id=m27               first person, with arms
 *     &ads=1                                down the sights
 *     &anim=reload|inspect|fire|sprint&t=0.5  one frozen frame of an animation
 *     &blood=0.8                            the knife, bloodied
 *     &view=side|front|top|orbit&yaw=&pitch=&dist=   look at the rig from outside
 *     &world=1                              the world model instead
 *     &look=gloved|bare|glow                arm looks
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import {
  buildWeaponModel,
  buildArms,
  animateWeapon,
  setArmsLook,
  setKnifeBlood,
  buildWorldModel,
} from "../src/gfx/guns.js";

const IDS = [
  "pistol", "knife", "jetgun", "rpg", "raygun", "raygun2", "mtar", "type25", "m27", "scarh",
  "swat556", "faldsw", "smr", "msmc", "mp7", "pdw57", "skorpion", "chicom", "vectork10",
  "peacekeeper", "infinitysprayer", "lsat", "qbb", "hamr", "mk48", "r870", "s12", "m1216",
  "krm262", "olympia", "stakeout", "dsr50", "ballista", "xpr50", "fiveseven", "tac45", "b23r",
  "kap40", "executioner",
];

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const stats = { builds: [], errors: [], nan: [], ok: false };
window.__stats = stats;
addEventListener("error", (e) => stats.errors.push(String(e.message)));
addEventListener("unhandledrejection", (e) => stats.errors.push(String(e.reason)));

const W = innerWidth, H = innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();

/* a night sky, both as the backdrop and (through PMREM) as the reflections */
function skyScene() {
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(50, 48, 24);
  const col = [];
  const p = geo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 50;
    const x = p.getX(i) / 50;
    const z = p.getZ(i) / 50;
    if (y > 0) c.setRGB(0.012 + 0.03 * (1 - y), 0.018 + 0.035 * (1 - y), 0.04 + 0.05 * (1 - y));
    else c.setRGB(0.012, 0.012, 0.014);
    // a warm smudge low on one horizon: fires somewhere
    const warm = Math.max(0, 1 - Math.hypot(x - 0.7, y - 0.05, z + 0.6) * 2.2);
    c.r += warm * 0.22;
    c.g += warm * 0.09;
    c.b += warm * 0.02;
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 16, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.4, 2.8) }),
  );
  moon.position.set(24, 30, -22);
  s.add(moon);
  return s;
}
const pmrem = new THREE.PMREMGenerator(renderer);
const sky = skyScene();
scene.environment = pmrem.fromScene(sky, 0.04).texture;
scene.background = new THREE.Color(0x070a10);
scene.fog = new THREE.FogExp2(0x070a10, 0.035);

scene.add(new THREE.HemisphereLight(0x3d5273, 0x0a0d12, 0.9));
if (q.get('studio') === '1') {
  // daylight-ish, for judging shapes; the default is the game's night
  scene.add(new THREE.HemisphereLight(0xdfe6ee, 0x2a2622, 0.6));
  const k = new THREE.DirectionalLight(0xffffff, 1.3);
  k.position.set(-3, 5, 4);
  scene.add(k);
  scene.background = new THREE.Color(0x3a3f46);
  scene.environment = pmrem.fromScene(new (await import('three/addons/environments/RoomEnvironment.js')).RoomEnvironment(), 0.04).texture;
}
const moon = new THREE.DirectionalLight(0xa8c0e0, num("moon", 1.0));
moon.position.set(14, 22, -10);
scene.add(moon);

const camera = new THREE.PerspectiveCamera(76, W / H, 0.1, 260);
scene.add(camera);

const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }),
);
let viewCam = camera;
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
if (q.get("studio") !== "1") composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.42, 0.5, 0.85));
composer.addPass(new OutputPass());

const looks = {
  default: { skin: 0xc7a887, sleeve: 0x4a5a6a, glove: null, accent: 0x8a6a3a, glow: null },
  gloved: { skin: 0xc7a887, sleeve: 0x39402f, glove: 0x1d1f22, accent: 0x6b5a3a, glow: null },
  dark: { skin: 0x6b4a33, sleeve: 0x2a2d33, glove: null, accent: 0xb0392f, glow: null },
  glow: { skin: 0xa8846a, sleeve: 0x1b1d2a, glove: 0x15161c, accent: 0x3a3fff, glow: 0x3a6bff },
};
setArmsLook(looks[q.get("look") ?? "default"] ?? looks.default);
setKnifeBlood(num("blood", 0));

function checkNaN(id, root) {
  let bad = 0;
  root.traverse((o) => {
    if (!o.geometry) return;
    const a = o.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) { bad++; break; }
    const n = o.geometry.attributes.normal?.array;
    if (n) for (let i = 0; i < n.length; i++) if (!Number.isFinite(n[i])) { bad++; break; }
  });
  if (bad) stats.nan.push(id);
}

function build(id, world) {
  const t0 = performance.now();
  let m;
  try {
    m = world ? buildWorldModel(id) : buildWeaponModel(id);
  } catch (e) {
    stats.errors.push(`${id}: ${e.message}\n${e.stack}`);
    return null;
  }
  const ms = performance.now() - t0;
  const root = world ? m : m.group;
  let calls = 0, tris = 0;
  root.traverse((o) => {
    if (o.isMesh) {
      calls++;
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    }
  });
  checkNaN(id, root);
  stats.builds.push({ id, ms: +ms.toFixed(2), calls, tris: Math.round(tris), kind: m.kind });
  return m;
}

const labels = document.getElementById("labels");
const hud = document.getElementById("hud");

function gridMode(world) {
  const cols = 6;
  const cellW = 1.35, cellH = 0.6;
  const rows = Math.ceil(IDS.length / cols);
  const halfW = (cols * cellW) / 2, halfH = (rows * cellH) / 2 + 0.05;
  const aspect = W / H;
  const view = Math.max(halfW / aspect, halfH);
  const cam = new THREE.OrthographicCamera(-view * aspect, view * aspect, view, -view, 0.1, 50);
  cam.position.set(0, 0, 10);
  viewCam = cam;
  renderPass.camera = cam;
  scene.fog = null;
  const key = new THREE.DirectionalLight(0xdfe8ff, 1.1);
  key.position.set(-2, 3, 6);
  scene.add(key);
  const warm = new THREE.PointLight(0xff9a50, 18, 0, 2);
  warm.position.set(3, -1, 3);
  scene.add(warm);
  IDS.forEach((id, i) => {
    const m = build(id, world);
    if (!m) return;
    const root = world ? m : m.group;
    const holder = new THREE.Group();
    holder.add(root);
    root.rotation.y = -Math.PI / 2; // right side to camera, muzzle pointing right
    holder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const fit = Math.min(1, (cellW * 0.92) / size.x, (cellH * 0.8) / size.y);
    holder.scale.setScalar(fit);
    const cx = -halfW + cellW * (i % cols) + cellW / 2;
    const cy = halfH - cellH * Math.floor(i / cols) - cellH / 2 + 0.04;
    holder.position.set(cx - centre.x * fit, cy - centre.y * fit, 0);
    scene.add(holder);
    const el = document.createElement("span");
    const px = ((cx + view * aspect) / (2 * view * aspect)) * W;
    const py = ((view - (cy - cellH * 0.42)) / (2 * view)) * H;
    el.style.left = `${px}px`;
    el.style.top = `${py}px`;
    el.textContent = `${id} · ${m.kind ?? "world"}`;
    labels.appendChild(el);
  });
}

function fpMode(id) {
  const world = q.get("world") === "1";
  // a little world to stand in
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.7;
  scene.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.92 });
  for (const [x, z, w, d] of [[0, -9, 30, 1], [-7, -4, 1, 12], [6, -6, 4, 4]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), wallMat);
    wall.position.set(x, 0.3, z);
    scene.add(wall);
  }
  const warm = new THREE.PointLight(0xff9a50, q.get("studio") === "1" ? 0 : num("warm", 9), 14, 2);
  warm.position.set(1.6, 0.4, -1.8);
  scene.add(warm);

  const m = build(id, world);
  if (!m) return;
  if (world) {
    m.position.set(0, -0.35, -1.1);
    m.rotation.y = -Math.PI / 2 + 0.3;
    scene.add(m);
    return;
  }
  const arms = buildArms();
  camera.add(m.group);
  camera.add(arms.group);
  const ads = num("ads", 0);
  m.group.position.set(0.26 * (1 - ads), -0.24 * (1 - ads) - (m.sightY ?? 0) * ads, -0.5 + 0.16 * ads);

  const anim = q.get("anim");
  const t = num("t", 0.5);
  const state = { reload: -1, fire: 0, inspect: -1, ads, sprint: 0, time: 1 };
  const dt = 1 / 60;
  animateWeapon(m, arms, state, dt);
  if (anim === "reload") state.reload = t;
  if (anim === "inspect") state.inspect = t;
  if (anim === "sprint") state.sprint = t;
  if (anim === "fire") {
    // one shot, then let it play out for t seconds
    state.fire = 1;
    animateWeapon(m, arms, state, dt);
    for (let s = 0; s < t; s += dt) {
      state.fire = Math.max(0, state.fire - dt * 5);
      state.time += dt;
      animateWeapon(m, arms, state, dt);
    }
  } else {
    animateWeapon(m, arms, state, dt);
    animateWeapon(m, arms, state, dt);
  }

  for (const k of (q.get("hide") ?? "").split(",")) if (arms.sides[k]) arms.sides[k].sh.scale.setScalar(1e-4);
  if (q.get("hide") === "gun") m.rig.traverse((o) => { if (o.isMesh) o.visible = false; });
  const view = q.get("view");
  if (view) {
    const ext = new THREE.PerspectiveCamera(num("fov", 35), W / H, 0.01, 50);
    const target = new THREE.Vector3(num("tx", 0.18), num("ty", -0.3), num("tz", -0.55));
    const dist = num("dist", 1.4);
    let yaw = { side: 90, front: 0, top: 0, orbit: num("yaw", 60) }[view] ?? 60;
    let pitch = { side: 0, front: 0, top: 89, orbit: num("pitch", 20) }[view] ?? 20;
    if (q.has("yaw")) yaw = num("yaw", yaw);
    if (q.has("pitch")) pitch = num("pitch", pitch);
    const yr = (yaw * Math.PI) / 180, pr = (pitch * Math.PI) / 180;
    ext.position.set(
      target.x + Math.sin(yr) * Math.cos(pr) * dist,
      target.y + Math.sin(pr) * dist,
      target.z + Math.cos(yr) * Math.cos(pr) * dist,
    );
    ext.lookAt(target);
    viewCam = ext;
    renderPass.camera = ext;
    scene.fog = null;
    const key = new THREE.DirectionalLight(0xdfe8ff, 0.8);
    key.position.copy(ext.position).add(new THREE.Vector3(0, 2, 0));
    scene.add(key);
  }
  hud.textContent = `${id}  ${m.kind}  scale ${m.scale}  sightY ${m.sightY?.toFixed(3)}  ${anim ?? ""} ${anim ? t : ""}`;
}

if (q.has("id")) fpMode(q.get("id"));
else gridMode(q.get("grid") === "world");

// build every id once more so the timing table covers all of them in fp mode too
if (q.get("time") === "all") {
  stats.builds.length = 0;
  for (const id of IDS) build(id, false);
  for (const id of IDS) build(id, true);
}

requestAnimationFrame(() => {
  try {
    composer.render();
    if (q.get("raw") === "1") renderer.render(scene, viewCam);
  } catch (e) {
    stats.errors.push(`render: ${e.message}`);
  }
  stats.ok = true;
  window.__ready = true;
});
