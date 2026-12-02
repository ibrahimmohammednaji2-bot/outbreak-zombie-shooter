import * as THREE from "three";
import { createHumanoid, zombieLook, applyLook, dressGear, setDetail } from "../src/gfx/humanoid.js";
import { poseZombie, poseSoldier, rollPersona } from "../src/gfx/anim.js";

const q = new URLSearchParams(location.search);
const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = +(q.get("exp") ?? 1.1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.fog = new THREE.FogExp2(0x0b1220, 0.03);

// a dim night environment for reflections and fill
const envScene = new THREE.Scene();
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(10, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {},
    vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader: "varying vec3 d; void main(){ float h = d.y; vec3 c = mix(vec3(0.02,0.025,0.03), vec3(0.06,0.09,0.16), smoothstep(-0.2,0.6,h)); c += vec3(0.5,0.6,0.8)*pow(max(0.0,dot(d, normalize(vec3(0.5,0.6,-0.6)))),64.0)*4.0; gl_FragColor = vec4(c,1.0);}",
  }),
);
envScene.add(sky);
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(envScene, 0.04).texture;
scene.environmentIntensity = +(q.get("env") ?? 1);

scene.add(new THREE.HemisphereLight(0x5a6e96, 0x14100c, +(q.get("hemi") ?? 0.6)));
const moon = new THREE.DirectionalLight(0xb8c8ff, +(q.get("moon") ?? 2.2));
moon.position.set(4, 8, 5);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 30 });
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.02;
scene.add(moon);
const fire = new THREE.PointLight(0xff8a3a, +(q.get("fire") ?? 8), 12, 2);
fire.position.set(-2.5, 1.2, 2.5);
scene.add(fire);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const detail = +(q.get("q") ?? 2);
setDetail(detail);
const t0 = performance.now();
const people = [];
const mode = q.get("mode") ?? "line";
const builds = ["lean", "heavy", "slim", "brute", "lean"];
const kinds = ["walker", "fat", "runner", "bigdude", "walker"];
for (let i = 0; i < (mode === "one" ? 1 : 5); i++) {
  const kind = q.get("kind") ?? kinds[i];
  const build = q.get("build") ?? builds[i];
  const rig = createHumanoid({ build, look: zombieLook(kind) });
  if (q.get("wound")) {
    const w = q.get("wound").split(",").map(Number);
    rig.look.wounds = w;
    applyLook(rig, rig.look);
  }
  rig.group.position.set(mode === "one" ? 0 : (i - 2) * 1.25, 0, 0);
  if (kind === "bigdude") rig.group.scale.setScalar(1.45);
  scene.add(rig.group);
  people.push({ rig, kind, persona: rollPersona(kind), phase: i * 1.3 });
}
let soldier = null;
if (q.get("soldier")) {
  soldier = createHumanoid({ build: "soldier", look: { skin: 0xc7a887, shirt: 0x35506e, pants: 0x2c3340, shoe: 0x1e2028, glove: 0x222222, hem: 0.9, sleeve: 1, trousers: 1, shoes: 1 } });
  dressGear(soldier, { primary: 0x35506e, secondary: 0x2c3340, accent: 0x1e2028, gear: (q.get("gear") ?? "helmet,pack").split(",") });
  soldier.group.position.set(0, 0, 1.5);
  scene.add(soldier.group);
}
const genMs = performance.now() - t0;

const camera = new THREE.PerspectiveCamera(+(q.get("fov") ?? 40), innerWidth / innerHeight, 0.05, 100);
const cd = +(q.get("dist") ?? 6.5);
const ca = +(q.get("yaw") ?? 0);
const cy = +(q.get("cy") ?? 1.2);
camera.position.set(Math.sin(ca) * cd, cy + 0.3, Math.cos(ca) * cd);
camera.lookAt(0, +(q.get("ly") ?? 1.0), 0);

const anim = q.get("anim") ?? "walk";
const T = +(q.get("t") ?? 0.4);
function pose(time) {
  for (const p of people) {
    const s = { mode: anim, phase: p.phase + time * 4, kind: p.kind, attack: -1, flinch: 0, rise: T, die: T };
    if (anim === "attack") {
      s.mode = "walk";
      s.attack = T;
    }
    poseZombie(p.rig, s, p.persona, time);
  }
  if (soldier) poseSoldier(soldier, { speed: +(q.get("sspeed") ?? 0), phase: time * 6, idle: true }, time);
}
pose(T);
renderer.render(scene, camera);
const tris = renderer.info.render.triangles;
document.getElementById("info").textContent = `gen ${genMs.toFixed(0)} ms · tris ${tris} · calls ${renderer.info.render.calls}`;
window.__ready = true;
window.__info = { genMs, tris, calls: renderer.info.render.calls };
if (q.get("live")) {
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    pose(clock.getElapsedTime());
    renderer.render(scene, camera);
  });
}
