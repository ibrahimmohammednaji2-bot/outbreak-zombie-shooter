/*
 * What the new enemies look like: colours, and the pieces bolted onto their
 * bones — the plated zombie's armour, the leaper's spines, the spitter's
 * swollen throat, and the three bosses — plus the warning marks a boss and a
 * spitter put on the ground, and the acid itself.
 *
 * Everything here is made once and shared: a hundred plated zombies use the
 * same three plate shapes and the same rusty steel. None of it is handed to
 * the rig's own `gear` list, so `rig.dispose()` never frees something another
 * zombie is still wearing. Pieces are written in rest-pose coordinates, like
 * the costumes in src/gfx/costumes.js, and `put` takes the bone's own rest
 * position off.
 *
 * No lights anywhere: what glows does it through an emissive colour and the
 * bloom pass (project-context.md, "Never add a light during play").
 */
import * as THREE from "three";
import { applyLook, BONE_DEFS, BONE } from "./gfx/humanoid.js";

/* ── colours: who is who across a street ── */
export const LOOKS = {
  // rust-grey steel over a dark, heavy body; orange eyes behind the visor
  armoured: { skin: 0x6d7760, shirt: 0x2c2a26, pants: 0x23211d, eye: 0xffa030 },
  // ashen blue-grey, dark rags, cyan eyes
  leaper: { skin: 0x8e9aa6, shirt: 0x1d3238, pants: 0x14171a, eye: 0x52f2ff, shoes: 0 },
  // sickly yellow-green, stained, acid-green eyes
  spitter: { skin: 0x9ba45c, shirt: 0x4e5a28, pants: 0x2f301c, eye: 0xb4ff3a },
  // the bosses
  ashgiant: { skin: 0x3b3532, shirt: 0x221d1a, pants: 0x161210, eye: 0xff8a1e },
  boneking: { skin: 0xc9c1aa, shirt: 0x3b2d48, pants: 0x22192a, eye: 0xc97dff },
  scrapbrute: { skin: 0x5f6e4c, shirt: 0x3a2f25, pants: 0x241e18, eye: 0xffd23a },
};

/* ── shared materials, made the first time they are needed ── */
let M = null;
function mats() {
  if (M) return M;
  M = {
    // not very metallic: with no sky to reflect at night, real metal reads as black
    steel: new THREE.MeshStandardMaterial({ color: 0xa89a86, metalness: 0.3, roughness: 0.5 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x6e6254, metalness: 0.3, roughness: 0.55 }),
    strap: new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.85 }),
    slit: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa030).multiplyScalar(2.4) }),
    bone: new THREE.MeshStandardMaterial({ color: 0xdcd2b6, roughness: 0.55 }),
    acid: new THREE.MeshStandardMaterial({ color: 0x4f7a10, emissive: 0x8fff2a, emissiveIntensity: 0.55, roughness: 0.25 }),
    ember: new THREE.MeshStandardMaterial({ color: 0x2a1a12, emissive: 0xff6a1a, emissiveIntensity: 0.9, roughness: 0.8 }),
  };
  return M;
}

/* ── shapes ── */

/*
 * A plate that wraps round the body instead of standing off it like a tray: a
 * box bent round a cylinder of radius `R`, its front face outward.
 */
function curvedPlate(w, h, d, R) {
  const g = new THREE.BoxGeometry(w, h, d, 8, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const a = x / R;
    const r = R + z;
    p.setX(i, r * Math.sin(a));
    p.setZ(i, r * Math.cos(a) - R);
  }
  g.computeVertexNormals();
  return g;
}

let G = null;
function geos() {
  if (G) return G;
  G = {
    chest: curvedPlate(0.34, 0.3, 0.035, 0.2),
    belly: curvedPlate(0.3, 0.16, 0.03, 0.19),
    thigh: curvedPlate(0.13, 0.25, 0.025, 0.09),
    shin: curvedPlate(0.1, 0.3, 0.025, 0.065),
    visor: curvedPlate(0.15, 0.12, 0.025, 0.085),
    pauldron: new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45),
    box: new THREE.BoxGeometry(1, 1, 1),
    spike: new THREE.ConeGeometry(1, 1, 7),
    ball: new THREE.SphereGeometry(1, 14, 10),
    rock: new THREE.DodecahedronGeometry(1, 0),
    bucket: new THREE.CylinderGeometry(0.1, 0.112, 0.15, 14),
  };
  return G;
}

/*
 * Place a piece on a bone, given where it sits on a body in the rest pose. Only
 * the big pieces throw a shadow: every caster is one more draw in the shadow
 * pass, and a rivet-sized shadow is not worth that on a phone.
 */
function put(rig, bone, mesh, at, shadow = false) {
  const o = BONE_DEFS[BONE[bone]][2];
  mesh.position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]);
  mesh.castShadow = shadow;
  mesh.raycast = () => {}; // bullets go to the hitboxes, not the decoration
  mesh.userData.deco = true;
  rig.bones[bone].add(mesh);
  return mesh;
}

const mesh = (g, m) => new THREE.Mesh(g, m);

/* ── the pieces, per kind ── */

function armour(rig, big = false) {
  const g = geos();
  const m = mats();
  const plate = big ? m.steelDark : m.steel;
  const chest = put(rig, "chest", mesh(g.chest, plate), [0, 1.33, 0.152], true);
  chest.rotation.x = -0.06;
  put(rig, "spine", mesh(g.belly, plate), [0, 1.1, 0.146], true);
  for (const s of [1, -1]) {
    const pd = put(rig, s > 0 ? "armL" : "armR", mesh(g.pauldron, plate), [0.2 * s, 1.47, -0.012]);
    pd.scale.set(1.1, 0.8, 1.15);
    pd.rotation.z = -0.55 * s;
    const th = put(rig, s > 0 ? "thighL" : "thighR", mesh(g.thigh, plate), [0.095 * s, 0.73, 0.082]);
    th.rotation.x = 0.04;
    const sh = put(rig, s > 0 ? "shinL" : "shinR", mesh(g.shin, plate), [0.103 * s, 0.31, 0.064]);
    sh.rotation.x = -0.03;
  }
  // the back is open: only the straps that hold the front on
  for (const y of [1.36, 1.2]) {
    const st = put(rig, "chest", mesh(g.box, m.strap), [0, y, -0.128]);
    st.scale.set(0.36, 0.035, 0.02);
  }
  for (const s of [1, -1]) {
    const st = put(rig, "chest", mesh(g.box, m.strap), [0.11 * s, 1.36, -0.02]);
    st.scale.set(0.035, 0.32, 0.25);
  }
  return plate;
}

function visor(rig) {
  const g = geos();
  const m = mats();
  put(rig, "head", mesh(g.visor, m.steel), [0, 1.69, 0.108]);
  const slit = put(rig, "head", mesh(g.box, m.slit), [0, 1.703, 0.124], false);
  slit.scale.set(0.095, 0.013, 0.01);
}

function spines(rig, n, from, to, size, bone = "chest") {
  const g = geos();
  const m = mats();
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) : 0;
    const y = from + (to - from) * k;
    const b = y > 1.2 ? bone : "spine";
    const s = put(rig, b, mesh(g.spike, m.bone), [0, y, -0.1 - size * 0.25]);
    s.scale.set(size * 0.22, size, size * 0.22);
    s.rotation.x = -1.15; // back, and a little up
  }
}

function leaperPieces(rig) {
  const g = geos();
  const m = mats();
  spines(rig, 4, 1.44, 1.06, 0.22);
  // a long spur off the back of each forearm
  for (const s of [1, -1]) {
    const sp = put(rig, s > 0 ? "foreL" : "foreR", mesh(g.spike, m.bone), [0.36 * s, 1.2, -0.06]);
    sp.scale.set(0.03, 0.22, 0.03);
    sp.rotation.set(-1.9, 0, 0.6 * s);
  }
}

function spitterPieces(rig) {
  const g = geos();
  const m = mats();
  // the sac under the jaw: it swells before every glob (src/enemy-acid.js)
  const sac = put(rig, "neck", mesh(g.ball, m.acid), [0, 1.54, 0.07], false);
  sac.scale.set(0.072, 0.062, 0.068);
  sac.userData.base = sac.scale.clone();
  // blisters across the shoulders and the back
  for (const [x, y, z, r] of [[0.1, 1.42, -0.07, 0.035], [-0.12, 1.39, -0.06, 0.03], [0.04, 1.3, -0.1, 0.028], [-0.05, 1.22, -0.1, 0.032], [0.13, 1.25, -0.05, 0.022]]) {
    const b = put(rig, "chest", mesh(g.ball, m.acid), [x, y, z], false);
    b.scale.setScalar(r);
  }
  // and what drips off its chin
  const drip = put(rig, "jaw", mesh(g.spike, m.acid), [0, 1.57, 0.085], false);
  drip.scale.set(0.012, 0.07, 0.012);
  drip.rotation.x = Math.PI;
  return sac;
}

function ashPieces(rig) {
  const g = geos();
  const m = mats();
  // smouldering lumps grown into its shoulders, back and forearms
  for (const [b, x, y, z, r] of [
    ["armL", 0.2, 1.5, -0.03, 0.06], ["armR", -0.2, 1.5, -0.03, 0.065],
    ["chest", 0.06, 1.4, -0.12, 0.055], ["chest", -0.08, 1.32, -0.13, 0.05], ["spine", 0.02, 1.12, -0.12, 0.045],
    ["foreL", 0.4, 1.15, -0.03, 0.035], ["foreR", -0.4, 1.15, -0.03, 0.035],
  ]) {
    const rk = put(rig, b, mesh(g.rock, m.ember), [x, y, z], true);
    rk.scale.setScalar(r);
    rk.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  }
}

function bonePieces(rig) {
  const g = geos();
  const m = mats();
  // a crown that grew out of the skull
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const c = put(rig, "head", mesh(g.spike, m.bone), [Math.sin(a) * 0.075, 1.79, Math.cos(a) * 0.075 - 0.01]);
    const tall = i % 2 ? 0.05 : 0.08;
    c.scale.set(0.014, tall, 0.014);
    c.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
  }
  // horns of bone through the shoulders, and a ridge down the back
  for (const s of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      const c = put(rig, s > 0 ? "armL" : "armR", mesh(g.spike, m.bone), [0.19 * s + 0.03 * s * i, 1.5, -0.05 + i * 0.045]);
      c.scale.set(0.022, 0.13 - i * 0.025, 0.022);
      c.rotation.set(-0.3, 0, -0.5 * s);
    }
  }
  spines(rig, 5, 1.44, 1.02, 0.16);
}

function scrapPieces(rig) {
  const g = geos();
  const m = mats();
  armour(rig, true);
  // a bucket for a helmet, with a slit cut in it
  put(rig, "head", mesh(g.bucket, m.steelDark), [0, 1.75, -0.005], true);
  const slit = put(rig, "head", mesh(g.box, m.slit), [0, 1.71, 0.108], false);
  slit.scale.set(0.11, 0.016, 0.01);
}

/*
 * Dress a freshly made zombie of one of the new kinds. Returns the pieces the
 * behaviour wants to move afterwards (the spitter's sac).
 */
export function dressKind(z) {
  const rig = z.rig;
  if (!rig) return {};
  const look = LOOKS[z.kind];
  // the sculpted body's colours live in its shader; the block zombie's are baked into it
  if (look && !rig.blocky && rig.look) {
    applyLook(rig, {
      ...rig.look,
      ...look,
      iris: look.eye,
      eyeGlow: 1.6,
      // the new kinds stay whole, like the old specials, so their outline reads
      wounds: [0, 0, 0, 0],
    });
  }
  const out = {};
  if (z.kind === "armoured") {
    armour(rig);
    visor(rig);
  } else if (z.kind === "leaper") leaperPieces(rig);
  else if (z.kind === "spitter") out.sac = spitterPieces(rig);
  else if (z.kind === "ashgiant") ashPieces(rig);
  else if (z.kind === "boneking") bonePieces(rig);
  else if (z.kind === "scrapbrute") scrapPieces(rig);
  return out;
}

/* ── marks on the ground ── */

const flat = (geo) => geo.rotateX(-Math.PI / 2);
const additive = (colour, opacity) =>
  new THREE.MeshBasicMaterial({
    color: colour,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });

let DISC = null;
let EDGE = null;
function ringGeos() {
  DISC ??= flat(new THREE.CircleGeometry(1, 48));
  EDGE ??= flat(new THREE.RingGeometry(0.9, 1, 64));
  return { disc: DISC, edge: EDGE };
}

/*
 * A danger circle: a faint disc with a bright edge, scaled to the reach of
 * whatever is coming. A boss's slam grows it from its feet; its roar sends a
 * thin one rolling outward.
 */
export function makeDangerRing(colour = 0xff3a2a) {
  const { disc, edge } = ringGeos();
  const group = new THREE.Group();
  const d = new THREE.Mesh(disc, additive(colour, 0.16));
  const e = new THREE.Mesh(edge, additive(colour, 0.85));
  for (const m of [d, e]) {
    m.renderOrder = 4;
    m.raycast = () => {};
    m.frustumCulled = false;
    group.add(m);
  }
  group.visible = false;
  return { group, disc: d, edge: e };
}

/* Chevrons, painted once, for the lane a charge will run down. */
let laneTex = null;
function laneTexture() {
  if (laneTex) return laneTex;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const x = c.getContext("2d");
  x.clearRect(0, 0, 64, 64);
  x.fillStyle = "rgba(255,255,255,0.18)";
  x.fillRect(0, 0, 64, 64);
  x.strokeStyle = "#fff";
  x.lineWidth = 9;
  x.lineCap = "round";
  x.beginPath();
  x.moveTo(10, 22);
  x.lineTo(32, 44);
  x.lineTo(54, 22);
  x.stroke();
  // the edges of the lane, solid
  x.fillStyle = "#fff";
  x.fillRect(0, 0, 4, 64);
  x.fillRect(60, 0, 4, 64);
  laneTex = new THREE.CanvasTexture(c);
  laneTex.wrapT = THREE.RepeatWrapping;
  return laneTex;
}

/*
 * The lane a charge will run down: a strip on the ground from the boss's feet
 * along the way it is facing, `scale.z` long. Its chevrons crawl forward.
 */
export function makeLane(colour = 0xff3a2a) {
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  const mat = additive(colour, 0.7);
  mat.map = laneTexture().clone();
  mat.map.needsUpdate = true;
  mat.map.wrapT = THREE.RepeatWrapping;
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 4;
  m.raycast = () => {};
  m.frustumCulled = false;
  m.visible = false;
  return m;
}

/* ── acid ── */

const ACID = 0x9dff3a;
let globGeo = null;
let globMat = null;
export function makeGlob() {
  globGeo ??= new THREE.SphereGeometry(0.15, 10, 8);
  // brighter than white, so the bloom catches it in flight
  globMat ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(ACID).multiplyScalar(2.2) });
  const m = new THREE.Mesh(globGeo, globMat);
  m.raycast = () => {};
  m.visible = false;
  return m;
}

/* Where a glob will come down, so it can be stepped away from. */
let markGeo = null;
export function makeMarker() {
  markGeo ??= flat(new THREE.RingGeometry(0.55, 0.72, 28));
  const m = new THREE.Mesh(markGeo, additive(ACID, 0.6));
  m.renderOrder = 4;
  m.raycast = () => {};
  m.visible = false;
  return m;
}

/* A splash of acid, painted once: a ragged green pool with a brighter rim and bubbles. */
let splatTex = null;
function splatTexture() {
  if (splatTex) return splatTex;
  const S = 128;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(170,255,70,0.95)");
  g.addColorStop(0.55, "rgba(120,230,40,0.85)");
  g.addColorStop(0.82, "rgba(200,255,120,0.9)");
  g.addColorStop(1, "rgba(120,230,40,0)");
  // a ragged outline: a ring of lobes
  x.fillStyle = g;
  x.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = S * (0.36 + Math.random() * 0.12);
    const px = S / 2 + Math.cos(a) * r;
    const py = S / 2 + Math.sin(a) * r;
    if (i === 0) x.moveTo(px, py);
    else x.lineTo(px, py);
  }
  x.closePath();
  x.fill();
  // splashes thrown clear of it
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = S * (0.38 + Math.random() * 0.08);
    x.beginPath();
    x.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 2 + Math.random() * 4, 0, 7);
    x.fill();
  }
  // bubbles
  x.strokeStyle = "rgba(230,255,190,0.9)";
  x.lineWidth = 1.5;
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * S * 0.3;
    x.beginPath();
    x.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 1.5 + Math.random() * 3.5, 0, 7);
    x.stroke();
  }
  splatTex = new THREE.CanvasTexture(c);
  splatTex.colorSpace = THREE.SRGBColorSpace;
  return splatTex;
}

let puddleGeo = null;
export function makePuddle() {
  puddleGeo ??= flat(new THREE.PlaneGeometry(2, 2));
  const mat = new THREE.MeshBasicMaterial({
    map: splatTexture(),
    color: new THREE.Color(1.25, 1.25, 1.25),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    fog: true,
  });
  const m = new THREE.Mesh(puddleGeo, mat);
  m.renderOrder = 2;
  m.raycast = () => {};
  m.visible = false;
  return m;
}

export const ACID_COLOUR = ACID;
