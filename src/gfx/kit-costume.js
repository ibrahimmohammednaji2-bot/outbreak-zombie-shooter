/*
 * The bodies of the Special OP skins built from parts: the eighty-nine in
 * src/kit-heroes.js and the twelve originals in src/original-heroes.js. A
 * recipe names a head, eyes, something on top, something on the back, a tail,
 * something on the arms, something on the chest, the legs and any extras, and
 * this puts those pieces on the bones they ride — the same way the eleven
 * hand-made costumes do (costumes.js), so they walk, crouch and aim with the
 * body.
 *
 * Positions are written where they sit on a person standing in the rest pose
 * (metres, facing +Z, the character's left is +X) and `put` converts them to
 * the bone's own frame. The head bone's middle is at about y 1.71.
 *
 * Colours come from the skin: `c` the body, `p` and `s` the darker two, `a`
 * the glow.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const mats = new Map();
function mat(hex, opts = {}) {
  const key = `${hex}|${JSON.stringify(opts)}`;
  if (!mats.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6, ...opts });
    if (opts.emissive != null) m.emissiveIntensity = opts.emissiveIntensity ?? 1.6;
    mats.set(key, m);
  }
  return mats.get(key);
}
const glow = (hex, k = 1.8) => mat(hex, { emissive: hex, emissiveIntensity: k, roughness: 0.4 });

const geoCache = new Map();
/** Geometries are shared too: eighty-nine characters, many of them wearing the same shapes. */
const geo = (key, make) => {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
};
const mesh = (g, m) => new THREE.Mesh(g, m);
const sph = (r, m, sx = 1, sy = 1, sz = 1, seg = 18) => {
  const o = mesh(geo(`s${r}|${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(8, seg - 6))), m);
  o.scale.set(sx, sy, sz);
  return o;
};
const box = (w, h, d, m) => mesh(geo(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)), m);
const cone = (r, h, m, seg = 12) => mesh(geo(`c${r}|${h}|${seg}`, () => new THREE.ConeGeometry(r, h, seg)), m);
const cyl = (rt, rb, h, m, seg = 12) => mesh(geo(`y${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), m);
const gem = (r, m, detail = 0) => mesh(geo(`g${r}|${detail}`, () => new THREE.OctahedronGeometry(r, detail)), m);
const lump = (r, m) => mesh(geo(`d${r}`, () => new THREE.DodecahedronGeometry(r, 0)), m);

// the arms hang out at 0.62 rad from vertical in the rest pose
const ARM_DIR = { L: [Math.sin(0.62), -Math.cos(0.62)], R: [-Math.sin(0.62), -Math.cos(0.62)] };
const WRIST = { L: [0.5075, 0.993, -0.008], R: [-0.5075, 0.993, -0.008] };
const along = (side, k) => {
  const [dx, dy] = ARM_DIR[side];
  const w = WRIST[side];
  return [w[0] + dx * k, w[1] + dy * k, w[2]];
};
const armAngle = (side) => Math.atan2(ARM_DIR[side][1], ARM_DIR[side][0]) - Math.PI / 2;

const HY = 1.71; // the middle of the head

/*
 * Heads. Each returns the radius of the face, so eyes and horns know where
 * its surface is. Any head but "human" replaces the person's own.
 */
const HEADS = {
  human: () => 0.12,
  dome: ({ add, c }) => {
    add(sph(0.17, mat(c, { roughness: 0.45 }), 1, 1.15, 1, 22), [0, HY + 0.04, -0.01]);
    return 0.16;
  },
  crystal: ({ add, c, a }) => {
    const g = gem(0.17, mat(c, { roughness: 0.15, metalness: 0.3, flatShading: true, emissive: a, emissiveIntensity: 0.25 }), 0);
    g.scale.set(1, 1.25, 1);
    add(g, [0, HY + 0.03, 0]);
    return 0.13;
  },
  skull: ({ add, c, s }) => {
    add(sph(0.13, mat(c, { roughness: 0.7 }), 1, 1.2, 1.1), [0, HY, 0]);
    add(box(0.12, 0.05, 0.1, mat(c, { roughness: 0.7 })), [0, HY - 0.12, 0.04]);
    for (const x of [-0.045, 0.045]) add(sph(0.035, mat(s, { roughness: 0.9 })), [x, HY + 0.01, 0.115]);
    return 0.135;
  },
  bug: ({ add, c, a }) => {
    add(sph(0.13, mat(c, { roughness: 0.4, metalness: 0.2 })), [0, HY, 0]);
    // the great compound eyes, one each side
    for (const x of [-0.08, 0.08]) add(sph(0.07, mat(a, { roughness: 0.15, metalness: 0.4, emissive: a, emissiveIntensity: 0.6 })), [x, HY + 0.02, 0.07]);
    for (const x of [-0.03, 0.03]) {
      const m = cone(0.012, 0.07, mat(0x1a1a1a), 6);
      m.rotation.x = Math.PI * 0.85;
      add(m, [x, HY - 0.09, 0.1]);
    }
    return 0.13;
  },
  fish: ({ add, c, s }) => {
    add(sph(0.13, mat(c, { roughness: 0.35, metalness: 0.15 }), 1, 0.95, 1.4), [0, HY, 0.02]);
    add(box(0.14, 0.012, 0.06, mat(s)), [0, HY - 0.06, 0.17]); // the mouth
    const fin = cone(0.05, 0.14, mat(s, { roughness: 0.5 }), 3);
    fin.scale.set(0.25, 1, 1);
    add(fin, [0, HY + 0.15, -0.02]);
    return 0.15;
  },
  beast: ({ add, c, s }) => {
    add(sph(0.13, mat(c, { roughness: 0.85 })), [0, HY + 0.01, 0]);
    add(sph(0.065, mat(c, { roughness: 0.85 }), 1, 0.8, 1.4), [0, HY - 0.04, 0.13]); // the snout
    add(sph(0.022, mat(0x111111, { roughness: 0.3 })), [0, HY - 0.02, 0.215]);
    add(box(0.07, 0.008, 0.01, mat(s)), [0, HY - 0.08, 0.17]);
    return 0.13;
  },
  robot: ({ add, c, a }) => {
    add(box(0.25, 0.24, 0.25, mat(c, { roughness: 0.3, metalness: 0.7 })), [0, HY, 0]);
    add(box(0.2, 0.06, 0.02, mat(0x111111, { roughness: 0.2, metalness: 0.5 })), [0, HY + 0.02, 0.126]);
    add(box(0.18, 0.03, 0.03, glow(a, 1.4)), [0, HY - 0.08, 0.12]);
    return 0.125;
  },
  slime: ({ add, c }) => {
    const goo = mat(c, { roughness: 0.15, transparent: true, opacity: 0.82, emissive: c, emissiveIntensity: 0.25 });
    add(sph(0.16, goo, 1, 1.05, 1, 20), [0, HY + 0.01, 0]);
    for (const [x, y, z, r] of [[0.11, HY - 0.12, 0.05, 0.04], [-0.09, HY - 0.14, 0.07, 0.035], [0.02, HY - 0.16, 0.1, 0.03]]) add(sph(r, goo), [x, y, z]);
    return 0.15;
  },
  ghost: ({ add, c }) => {
    const pale = mat(c, { roughness: 0.3, transparent: true, opacity: 0.8, emissive: c, emissiveIntensity: 0.35 });
    add(sph(0.15, pale, 1, 1.2, 1, 20), [0, HY + 0.02, 0]);
    for (const x of [-0.05, 0.05]) add(sph(0.035, mat(0x0a0a14), 0.8, 1.3, 0.5), [x, HY + 0.02, 0.13]);
    return 0.14;
  },
  dino: ({ add, c, s }) => {
    add(sph(0.12, mat(c, { roughness: 0.7 })), [0, HY + 0.02, -0.02]);
    add(sph(0.085, mat(c, { roughness: 0.7 }), 1, 0.75, 1.7), [0, HY - 0.03, 0.12]);
    for (const x of [-0.04, -0.013, 0.013, 0.04]) {
      const t = cone(0.009, 0.03, mat(0xf4efe2), 5);
      t.rotation.x = Math.PI;
      add(t, [x, HY - 0.075, 0.2]);
    }
    for (let i = 0; i < 4; i++) add(cone(0.022, 0.06, mat(s), 4), [0, HY + 0.13 - i * 0.01, 0.02 - i * 0.07]);
    return 0.13;
  },
  rock: ({ add, c }) => {
    const stone = mat(c, { roughness: 0.95, flatShading: true });
    add(lump(0.16, stone), [0, HY + 0.02, 0]);
    add(lump(0.06, stone), [0.12, HY + 0.1, -0.03]);
    add(lump(0.05, stone), [-0.11, HY - 0.06, 0.04]);
    return 0.15;
  },
  bird: ({ add, c, s }) => {
    add(sph(0.125, mat(c, { roughness: 0.8 })), [0, HY + 0.01, 0]);
    const beak = cone(0.04, 0.12, mat(0xf0b020, { roughness: 0.4 }), 10);
    beak.rotation.x = Math.PI / 2;
    add(beak, [0, HY - 0.02, 0.17]);
    add(box(0.16, 0.02, 0.1, mat(s)), [0, HY + 0.05, 0.08]);
    return 0.125;
  },
  eye: ({ add, c, a }) => {
    add(sph(0.16, mat(c, { roughness: 0.6 })), [0, HY + 0.02, 0]);
    add(sph(0.1, mat(0xffffff, { roughness: 0.2 })), [0, HY + 0.02, 0.09]);
    add(sph(0.05, glow(a, 1.6)), [0, HY + 0.02, 0.17]);
    add(sph(0.025, mat(0x050505)), [0, HY + 0.02, 0.21]);
    // more eyes, all round the head
    for (const [x, y, z] of [[0.13, HY + 0.08, 0.04], [-0.13, HY + 0.08, 0.04], [0.1, HY - 0.08, 0.1], [-0.1, HY - 0.08, 0.1], [0, HY + 0.15, 0.06], [0.15, HY - 0.02, -0.04], [-0.15, HY - 0.02, -0.04]]) {
      add(sph(0.025, glow(a, 1.4)), [x, y, z]);
    }
    return 0.16;
  },
  plant: ({ add, c, s }) => {
    add(sph(0.15, mat(c, { roughness: 0.75 }), 1, 1, 1, 20), [0, HY + 0.01, 0]);
    for (const k of [0, 1, 2, 3]) {
      const leaf = sph(0.07, mat(s, { roughness: 0.7 }), 1.6, 0.3, 0.8);
      leaf.rotation.set(0.3, (k * Math.PI) / 2, 0.5);
      add(leaf, [Math.cos((k * Math.PI) / 2) * 0.07, HY + 0.15, Math.sin((k * Math.PI) / 2) * 0.07]);
    }
    return 0.15;
  },
  frog: ({ add, c, s }) => {
    add(sph(0.14, mat(c, { roughness: 0.35 }), 1.35, 0.8, 1.05), [0, HY - 0.01, 0.01]);
    add(box(0.2, 0.01, 0.02, mat(s)), [0, HY - 0.06, 0.15]);
    // the eyes sit up on top, in bumps of skin
    for (const x of [-0.09, 0.09]) add(sph(0.055, mat(c, { roughness: 0.35 })), [x, HY + 0.1, 0.05]);
    return 0.12;
  },
  star: ({ add, c, a }) => {
    add(sph(0.16, mat(c, { roughness: 0.3, metalness: 0.3 }), 1, 1.1, 1, 22), [0, HY + 0.02, 0]);
    // the stars in it
    for (let i = 0; i < 18; i++) {
      const t = i * 2.4;
      const y = ((i % 7) / 6) * 0.26 - 0.13;
      const r = Math.sqrt(Math.max(0.001, 0.16 * 0.16 - y * y)) * 1.01;
      add(sph(0.008 + (i % 3) * 0.003, glow(a, 2.5)), [Math.cos(t) * r, HY + 0.02 + y, Math.sin(t) * r]);
    }
    return 0.16;
  },
};

/** Glowing eyes on the front of the head: one, two, three or four of them. */
function eyes(add, n, colour, r, human) {
  const z = (human ? 0.11 : r * 0.9) + 0.005;
  const y = HY + (human ? -0.005 : 0.02);
  const at = n === 1 ? [[0, y]] : n === 2 ? [[-0.045, y], [0.045, y]] : n === 3 ? [[-0.05, y], [0.05, y], [0, y + 0.06]] : [[-0.045, y], [0.045, y], [-0.03, y + 0.055], [0.03, y + 0.055]];
  const size = n === 1 ? 0.034 : 0.022;
  for (const [x, yy] of at) add(sph(size, glow(colour, 2.4)), [x, yy, z - Math.abs(x) * 0.25]);
}

const TOPS = {
  pair: (add, { s }, r) => {
    for (const x of [-1, 1]) {
      const h = cone(0.03, 0.14, mat(s, { roughness: 0.5 }), 10);
      h.rotation.z = -0.45 * x;
      add(h, [0.07 * x, HY + r + 0.03, -0.01]);
    }
  },
  crown: (add, { a }, r) => {
    for (let i = 0; i < 5; i++) {
      const t = (i / 5) * Math.PI * 2;
      add(cone(0.02, 0.08, glow(a, 1.5), 6), [Math.cos(t) * 0.07, HY + r + 0.02, Math.sin(t) * 0.07]);
    }
  },
  antennae: (add, { s, a }, r) => {
    for (const x of [-1, 1]) {
      const st = cyl(0.006, 0.006, 0.16, mat(s));
      st.rotation.z = -0.3 * x;
      add(st, [0.05 * x, HY + r + 0.06, 0.02]);
      add(sph(0.018, glow(a, 2)), [0.075 * x, HY + r + 0.14, 0.02]);
    }
  },
  ears: (add, { c, s }, r) => {
    for (const x of [-1, 1]) {
      const e = cone(0.045, 0.1, mat(c, { roughness: 0.85 }), 8);
      e.rotation.z = -0.3 * x;
      add(e, [0.08 * x, HY + r + 0.02, -0.02]);
      const inner = cone(0.025, 0.06, mat(s), 8);
      inner.rotation.z = -0.3 * x;
      add(inner, [0.079 * x, HY + r + 0.015, -0.005]);
    }
  },
  bolts: (add) => {
    for (const x of [-1, 1]) {
      const b = cyl(0.018, 0.018, 0.07, mat(0x8a8f96, { metalness: 0.8, roughness: 0.3 }));
      b.rotation.z = Math.PI / 2;
      add(b, [0.15 * x, HY - 0.07, 0]);
    }
  },
  horn: (add, { s }, r) => {
    const h = cone(0.035, 0.14, mat(0xe8e0c8, { roughness: 0.4 }), 10);
    h.rotation.x = 0.6;
    add(h, [0, HY + 0.02, r + 0.06]);
    add(cone(0.02, 0.06, mat(s), 8), [0, HY + r, 0.04]);
  },
  crest: (add, { a }, r) => {
    for (let i = 0; i < 5; i++) add(cone(0.02, 0.07 - i * 0.008, glow(a, 1.2), 4), [0, HY + r + 0.015, 0.06 - i * 0.05]);
  },
};

const BACKS = {
  wings: (add, { a }) => {
    const film = mat(a, { roughness: 0.1, transparent: true, opacity: 0.45, emissive: a, emissiveIntensity: 0.4, side: THREE.DoubleSide });
    for (const x of [-1, 1]) {
      for (const [y, rz, len] of [[1.42, 0.5, 0.36], [1.24, 0.9, 0.26]]) {
        const w = sph(len / 2, film, 1, 0.38, 0.05);
        w.rotation.z = rz * x;
        add(w, [x * (0.12 + len * 0.42), y + 0.06, -0.16]);
      }
    }
  },
  batwings: (add, { s }) => {
    const skin = mat(s, { roughness: 0.6, side: THREE.DoubleSide });
    for (const x of [-1, 1]) {
      const w = cone(0.22, 0.5, skin, 3);
      w.scale.set(1, 1, 0.08);
      w.rotation.z = (Math.PI / 2 + 0.35) * x;
      add(w, [x * 0.34, 1.4, -0.16]);
    }
  },
  spikes: (add, { s }) => {
    for (let i = 0; i < 5; i++) {
      const sp = cone(0.035, 0.12, mat(s, { roughness: 0.5 }), 6);
      sp.rotation.x = -1.2;
      add(sp, [0, 1.52 - i * 0.12, -0.16 - (i % 2) * 0.01]);
    }
  },
  fins: (add, { s }) => {
    const fin = cone(0.12, 0.3, mat(s, { roughness: 0.4 }), 3);
    fin.scale.set(0.15, 1, 1);
    fin.rotation.x = -0.5;
    add(fin, [0, 1.42, -0.2]);
    for (const x of [-1, 1]) {
      const f = cone(0.05, 0.14, mat(s), 3);
      f.scale.set(0.2, 1, 1);
      f.rotation.z = 1.2 * x;
      add(f, [0.24 * x, 1.2, -0.08]);
    }
  },
  crystals: (add, { c, a }) => {
    const m = mat(c, { roughness: 0.1, metalness: 0.3, flatShading: true, emissive: a, emissiveIntensity: 0.5 });
    for (const [x, y, z, r, rz] of [[0.16, 1.55, -0.12, 0.07, -0.4], [-0.16, 1.55, -0.12, 0.07, 0.4], [0, 1.45, -0.18, 0.09, 0], [0.09, 1.28, -0.17, 0.05, -0.2], [-0.09, 1.3, -0.17, 0.05, 0.2]]) {
      const g = gem(r, m, 0);
      g.scale.set(0.6, 1.6, 0.6);
      g.rotation.z = rz;
      add(g, [x, y, z]);
    }
  },
  jets: (add, { s, a }) => {
    for (const x of [-1, 1]) {
      add(cyl(0.06, 0.07, 0.3, mat(s, { metalness: 0.7, roughness: 0.3 })), [0.1 * x, 1.32, -0.2]);
      add(cone(0.05, 0.12, glow(a, 2.4), 10), [0.1 * x, 1.12, -0.2]).rotation.x = Math.PI;
    }
  },
  shell: (add, { s }) => {
    const sh = mesh(geo("shell", () => new THREE.SphereGeometry(0.3, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), mat(s, { roughness: 0.4, metalness: 0.2 }));
    sh.rotation.x = -Math.PI / 2;
    add(sh, [0, 1.25, -0.1]);
  },
  cape: (add, { p }) => {
    const cape = box(0.46, 0.9, 0.02, mat(p, { roughness: 0.7, side: THREE.DoubleSide }));
    cape.rotation.x = 0.12;
    add(cape, [0, 1.02, -0.2]);
  },
};

/*
 * Tails: segments laid end to end along a line going back from the hips. A
 * cylinder stands along its own Y, so each is tipped about X until Y points
 * down the line — backwards is -Z, which is a NEGATIVE turn. Tipped the other
 * way they stand across the line, and a tail reads as a row of slats.
 */
const along3 = (dy, dz) => -Math.atan2(-dz, dy);
const TAILS = {
  long: (add, { c }) => {
    for (let i = 0; i < 7; i++) {
      const seg = cyl(0.045 - i * 0.005, 0.05 - i * 0.005, 0.15, mat(c, { roughness: 0.8 }));
      // rising as it goes, so each segment tips a little less than the last
      const dy = 0.03 + i * 0.012;
      seg.rotation.x = along3(dy, -0.12);
      add(seg, [0, 0.86 + i * 0.03 + i * i * 0.006, -0.16 - i * 0.12]);
    }
  },
  fish: (add, { c, s }) => {
    for (let i = 0; i < 4; i++) {
      const seg = cyl(0.05 - i * 0.008, 0.055 - i * 0.008, 0.14, mat(c, { roughness: 0.4 }));
      seg.rotation.x = along3(-0.02, -0.12);
      add(seg, [0, 0.82 - i * 0.02, -0.16 - i * 0.12]);
    }
    const fin = cone(0.12, 0.18, mat(s), 3);
    fin.scale.set(1, 1, 0.15);
    fin.rotation.x = -1.6;
    add(fin, [0, 0.74, -0.7]);
  },
  spiked: (add, { c, s }) => {
    for (let i = 0; i < 6; i++) {
      const seg = cyl(0.05 - i * 0.006, 0.055 - i * 0.006, 0.15, mat(c, { roughness: 0.8 }));
      seg.rotation.x = along3(0.02, -0.13);
      add(seg, [0, 0.84 + i * 0.02, -0.16 - i * 0.13]);
      const sp = cone(0.02, 0.07, mat(s), 5);
      add(sp, [0, 0.9 + i * 0.02, -0.16 - i * 0.13]);
    }
  },
};

const ARMS = {
  crystals: (put, { c, a }) => {
    const m = mat(c, { roughness: 0.1, metalness: 0.3, flatShading: true, emissive: a, emissiveIntensity: 0.5 });
    for (const side of ["L", "R"]) {
      const s = side === "L" ? 1 : -1;
      const g = gem(0.06, m, 0);
      g.scale.set(0.6, 1.5, 0.6);
      g.rotation.z = -0.6 * s;
      put(`arm${side}`, g, [0.22 * s, 1.53, -0.01]);
      const g2 = gem(0.045, m, 0);
      g2.scale.set(0.6, 1.6, 0.6);
      put(`fore${side}`, g2, along(side, -0.12));
    }
  },
  claws: (put) => {
    for (const side of ["L", "R"]) {
      for (const off of [-0.025, 0, 0.025]) {
        const c = cone(0.012, 0.09, mat(0xf4efe2, { roughness: 0.3 }), 6);
        c.rotation.z = armAngle(side);
        const [x, y, z] = along(side, 0.2);
        put(`hand${side}`, c, [x, y, z + off]);
      }
    }
  },
  blades: (put, { a }) => {
    for (const side of ["L", "R"]) {
      const b = box(0.012, 0.34, 0.06, mat(0xd8e0e8, { metalness: 0.9, roughness: 0.15, emissive: a, emissiveIntensity: 0.15 }));
      b.rotation.z = armAngle(side);
      const [x, y, z] = along(side, -0.05);
      put(`fore${side}`, b, [x, y, z - 0.05]);
    }
  },
  spikes: (put, { s }) => {
    for (const side of ["L", "R"]) {
      for (const k of [-0.2, -0.08]) {
        const sp = cone(0.025, 0.08, mat(s), 6);
        sp.rotation.x = -Math.PI / 2;
        const [x, y, z] = along(side, k);
        put(`fore${side}`, sp, [x, y, z - 0.06]);
      }
    }
  },
  fists: (put, { c }) => {
    for (const side of ["L", "R"]) put(`hand${side}`, sph(0.085, mat(c, { roughness: 0.75 })), along(side, 0.1));
  },
  drills: (put) => {
    for (const side of ["L", "R"]) {
      const d = cone(0.06, 0.24, mat(0xb8bcc4, { metalness: 0.85, roughness: 0.25 }), 10);
      d.rotation.z = armAngle(side);
      put(`hand${side}`, d, along(side, 0.2));
    }
  },
  glow: (put, { a }) => {
    for (const side of ["L", "R"]) put(`hand${side}`, sph(0.06, glow(a, 2.2)), along(side, 0.09));
  },
};

const CHESTS = {
  emblem: (add, { a }) => {
    const e = cyl(0.06, 0.06, 0.01, glow(a, 2), 20);
    e.rotation.x = Math.PI / 2;
    add(e, [0, 1.34, 0.155]);
  },
  core: (add, { a }) => add(sph(0.075, glow(a, 2.6), 1, 1, 0.55), [0, 1.3, 0.14]),
  armor: (add, { s }) => add(box(0.36, 0.34, 0.06, mat(s, { metalness: 0.7, roughness: 0.3 })), [0, 1.32, 0.13]),
  ribs: (add, { s }) => {
    for (let i = 0; i < 4; i++) add(box(0.26 - i * 0.02, 0.016, 0.02, mat(s)), [0, 1.42 - i * 0.06, 0.15]);
  },
};

/* ══════════════ the twelve originals (src/original-heroes.js) ══════════════
 *
 * Their parts, added to the tables above under names nobody else uses, plus
 * two tables of their own: LEGS, and EXTRAS for whatever is not worn on one
 * place — bees round the head, lights round the body, a beard. Parts that
 * ride several bones are handed `put` as well as the slot's own helper.
 * `t` is a recipe's extra colour (`tint`), for a scarf or a sash.
 *
 * A few parts move: a key that turns, a clock whose hands go round, bees and
 * wisps that circle, a scarf that flutters, and a lantern and strings that
 * hang straight down whatever the hand holding them is doing. They do it in
 * onBeforeRender, from the clock, so nothing anywhere else has to drive them
 * and nothing is allocated while they move.
 */
const tor = (R, r, m, rs = 8, ts = 24, arc = Math.PI * 2) =>
  mesh(geo(`t${R}|${r}|${rs}|${ts}|${arc}`, () => new THREE.TorusGeometry(R, r, rs, ts, arc)), m);
/** The top `frac` of a sphere: a dome, a cap, a pauldron. */
const dome = (r, m, frac = 0.5, seg = 18) =>
  mesh(geo(`h${r}|${frac}|${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg / 2)), 0, Math.PI * 2, 0, Math.PI * frac)), m);
/** An open tube or cone — a skirt, a veil, a collar — or a part of one (theta from the front, +Z, round towards +X). */
const tube = (rt, rb, h, m, seg = 16, ts = 0, tl = Math.PI * 2) =>
  mesh(geo(`o${rt}|${rb}|${h}|${seg}|${ts}|${tl}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, true, ts, tl)), m);
/** A toothed gear, flat in its own XY plane, `depth` thick. */
const gearGeo = (R, teeth, depth) =>
  geo(`gear${R}|${teeth}|${depth}`, () => {
    const s = new THREE.Shape();
    const step = (Math.PI * 2) / teeth;
    for (let i = 0; i < teeth; i++) {
      const a = i * step;
      for (const [r, k] of [[R * 0.8, 0], [R, 0.18], [R, 0.42], [R * 0.8, 0.6]]) {
        const x = Math.cos(a + k * step) * r;
        const y = Math.sin(a + k * step) * r;
        if (i === 0 && k === 0) s.moveTo(x, y);
        else s.lineTo(x, y);
      }
    }
    s.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, R * 0.3, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 });
    g.translate(0, 0, -depth / 2);
    return g;
  });
/** A thin line, `len` long, hanging down from its own top: strings. */
const thread = (len, m, r = 0.005) => mesh(geo(`th${len}|${r}`, () => new THREE.CylinderGeometry(r, r, len, 4).translate(0, -len / 2, 0)), m);
/** A jagged crack, `len` long, standing along its own Y: three bars bent at random-looking angles, one mesh. */
const crack = (len, m) =>
  mesh(
    geo(`crack${len}`, () => {
      const pts = [[0, 0.5], [0.16, 0.18], [-0.12, -0.16], [0.08, -0.5]].map(([x, y]) => [x * len, y * len]);
      const bars = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        const l = Math.hypot(x1 - x0, y1 - y0);
        bars.push(new THREE.BoxGeometry(0.017, l + 0.012, 0.017).rotateZ(-Math.atan2(x1 - x0, y1 - y0)).translate((x0 + x1) / 2, (y0 + y1) / 2, 0));
      }
      return mergeGeometries(bars);
    }),
    m,
  );

const now = () => performance.now() / 1000;
const _hq = new THREE.Quaternion();
const _hp = new THREE.Vector3();
const _hs = new THREE.Vector3();
/**
 * Keep `obj` hanging straight down from where it was put, whatever the bone
 * it rides is doing (a hand on a rifle turns every way). `driver`, one of its
 * meshes, does the work as it is drawn; the turn shows from the next frame.
 */
function hang(obj, driver) {
  driver.onBeforeRender = () => {
    if (!obj.parent) return;
    obj.parent.matrixWorld.decompose(_hp, _hq, _hs);
    obj.quaternion.copy(_hq).invert();
  };
}
/** Things whose parts are groups: the shadow is cast part by part. */
const shadows = (g) => {
  g.traverse((o) => {
    if (o.isMesh && !o.material.transparent && !o.material.emissive?.getHex()) o.castShadow = true;
  });
  return g;
};

Object.assign(HEADS, {
  /* Magma Golem: a craggy boulder for a head, deep-set ember eyes under a heavy brow, lava in the cracks */
  magma: ({ add, c, a }) => {
    const stone = mat(c, { roughness: 0.95, flatShading: true });
    const lava = glow(a, 2.6);
    add(lump(0.16, stone), [0, HY - 0.02, 0]);
    const top = lump(0.1, stone);
    top.rotation.set(0.4, 0.3, 0.2);
    add(top, [0.06, HY + 0.1, -0.05]);
    const side = lump(0.085, stone);
    side.rotation.set(0.9, 0.1, 0.5);
    add(side, [-0.1, HY + 0.07, -0.03]);
    const brow = box(0.25, 0.05, 0.09, stone);
    brow.rotation.x = 0.2;
    add(brow, [0, HY + 0.065, 0.1]);
    for (const [x, y, z, rz, len] of [[0.07, HY + 0.13, 0.085, 0.5, 0.13], [-0.09, HY - 0.05, 0.11, -0.7, 0.11]]) {
      const k = crack(len, lava);
      k.rotation.z = rz;
      add(k, [x, y, z]);
    }
    add(box(0.11, 0.018, 0.02, lava), [0, HY - 0.095, 0.13]); // a mouth like a furnace door
    return 0.14;
  },

  /* Clockwork Knight: a brass great helm, a T of light for a visor, gears for ears, a crest */
  knight: ({ add, c, s, a }) => {
    const brass = mat(c, { roughness: 0.3, metalness: 0.85 });
    const dark = mat(s, { roughness: 0.45, metalness: 0.7 });
    add(cyl(0.135, 0.142, 0.2, brass, 20), [0, HY - 0.02, 0]);
    add(dome(0.135, brass, 0.5, 20), [0, HY + 0.08, 0]);
    add(box(0.2, 0.075, 0.03, dark), [0, HY + 0.01, 0.13]);
    add(box(0.17, 0.018, 0.02, glow(a, 2.6)), [0, HY + 0.02, 0.146]);
    add(box(0.022, 0.085, 0.02, glow(a, 2.6)), [0, HY - 0.025, 0.146]);
    for (const x of [-1, 1]) {
      const g = mesh(gearGeo(0.065, 10, 0.022), dark);
      g.rotation.y = Math.PI / 2;
      add(g, [0.145 * x, HY, 0]);
      // turning, one each way
      g.onBeforeRender = () => (g.rotation.z = now() * 1.6 * x);
    }
    add(box(0.022, 0.08, 0.22, brass), [0, HY + 0.2, -0.01]);
    return 0.14;
  },

  /* Lantern Seeker: a deep hood drawn up to a point, with nothing in it but dark — and two green eyes */
  hood: ({ add, p }) => {
    const cloth = mat(p, { roughness: 0.92, side: THREE.DoubleSide });
    const shell = mesh(
      geo("hood", () => {
        const g = new THREE.SphereGeometry(0.165, 22, 16, Math.PI / 2 + 0.7, Math.PI * 2 - 1.4, 0, Math.PI * 0.82);
        // the crown pulled up and back into the hood's point
        const pa = g.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const y = pa.getY(i);
          if (y <= 0.04) continue;
          const k = (y - 0.04) / 0.125;
          pa.setY(i, y + k * k * 0.1);
          pa.setZ(i, pa.getZ(i) - k * k * 0.12);
        }
        g.computeVertexNormals();
        return g;
      }),
      cloth,
    );
    shell.scale.set(1.05, 1.1, 1.1);
    add(shell, [0, HY + 0.01, -0.01]);
    add(sph(0.1, mat(0x040505, { roughness: 1 })), [0, HY - 0.01, -0.005]);
    return 0.115;
  },

  /* Neon Racer: a sleek helmet, a dark visor with a line of light under it, a stripe over the top */
  racer: ({ add, c, a }) => {
    const shell = mat(c, { roughness: 0.16, metalness: 0.7 });
    add(sph(0.15, shell, 0.95, 0.95, 1.12, 22), [0, HY + 0.01, -0.01]);
    const visor = mesh(
      geo("racerVisor", () => new THREE.SphereGeometry(0.152, 24, 8, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.36, Math.PI * 0.26)),
      mat(0x04060b, { roughness: 0.04, metalness: 0.95, emissive: a, emissiveIntensity: 0.18 }),
    );
    visor.scale.set(0.97, 0.97, 1.14);
    add(visor, [0, HY + 0.01, -0.005]);
    const line = tor(0.148, 0.006, glow(a, 2.4), 4, 24, Math.PI * 0.76);
    line.rotation.set(Math.PI / 2, 0, Math.PI * 0.12);
    line.scale.set(0.98, 1.16, 1);
    add(line, [0, HY - 0.052, -0.006]);
    const stripe = tor(0.152, 0.008, glow(a, 2.4), 4, 20, Math.PI * 0.82);
    stripe.rotation.set(0, Math.PI / 2, Math.PI * 0.12);
    stripe.scale.set(1.12, 0.96, 1);
    add(stripe, [0, HY + 0.012, -0.01]);
    const fin = box(0.012, 0.05, 0.1, shell);
    fin.rotation.x = 0.5;
    add(fin, [0, HY + 0.12, -0.13]);
    return 0.15;
  },

  /* Crystal Guardian: a dark helm, a slit of light, a crown of crystal growing up and back out of it */
  crystalhelm: ({ add, c, s, a }) => {
    // the helm itself cut in facets like the crystals, so it reads as one with them
    const plate = mat(s, { roughness: 0.3, metalness: 0.75, flatShading: true });
    const crystal = mat(c, { roughness: 0.1, metalness: 0.3, flatShading: true, emissive: a, emissiveIntensity: 0.65 });
    const helm = gem(0.15, plate, 1);
    helm.scale.set(0.95, 1.1, 1.05);
    add(helm, [0, HY + 0.01, -0.005]);
    add(box(0.15, 0.024, 0.03, glow(a, 2.6)), [0, HY + 0.015, 0.14]);
    for (const [x, y, z, r, rx, rz] of [
      [0, HY + 0.2, -0.03, 0.06, -0.25, 0], [0.075, HY + 0.17, -0.04, 0.045, -0.3, -0.45], [-0.075, HY + 0.17, -0.04, 0.045, -0.3, 0.45],
      [0.12, HY + 0.09, -0.06, 0.035, -0.4, -1], [-0.12, HY + 0.09, -0.06, 0.035, -0.4, 1],
    ]) {
      const g = gem(r, crystal);
      g.scale.set(0.55, 2.2, 0.55);
      g.rotation.set(rx, 0, rz);
      add(g, [x, y, z]);
    }
    return 0.14;
  },

  /* Puppeteer: a smooth porcelain mask — dark eyes, a painted smile, one glowing tear — under a very tall hat */
  puppeteer: ({ add, c, s, a }) => {
    const porcelain = mat(c, { roughness: 0.2, metalness: 0.05 });
    add(sph(0.13, porcelain, 0.95, 1.18, 1, 22), [0, HY, 0]);
    for (const x of [-1, 1]) {
      const hole = sph(0.033, mat(0x0a0608, { roughness: 0.9 }), 1.25, 0.78, 0.5);
      hole.rotation.z = 0.35 * x;
      add(hole, [0.047 * x, HY + 0.025, 0.112]);
      add(sph(0.011, glow(a, 2.6)), [0.047 * x, HY + 0.025, 0.128]);
    }
    const smile = tor(0.048, 0.006, mat(0x0a0608, { roughness: 0.9 }), 4, 16, Math.PI * 0.62);
    smile.rotation.z = Math.PI + Math.PI * 0.19;
    add(smile, [0, HY - 0.035, 0.112]);
    add(sph(0.011, glow(a, 2.6), 1, 1.5, 0.6), [-0.05, HY - 0.02, 0.122]);
    const silk = mat(s, { roughness: 0.35, metalness: 0.25 });
    add(cyl(0.1, 0.094, 0.34, silk, 20), [0, HY + 0.3, -0.01]);
    add(cyl(0.18, 0.18, 0.014, silk, 26), [0, HY + 0.135, -0.01]);
    add(cyl(0.101, 0.1, 0.045, glow(a, 1.4), 20), [0, HY + 0.17, -0.01]);
    return 0.12;
  },

  /* Scrap Robot: a dented box of a head, mismatched, one big glowing eye, an aerial bent sideways */
  scrapbot: ({ add, c, s, a }) => {
    const metal = mat(c, { roughness: 0.5, metalness: 0.75 });
    const rust = mat(0x8a4a22, { roughness: 0.85, metalness: 0.35 });
    const dark = mat(s, { roughness: 0.5, metalness: 0.6 });
    const head = box(0.24, 0.2, 0.22, metal);
    head.rotation.z = 0.06;
    add(head, [0, HY, 0]);
    const patch = box(0.1, 0.08, 0.012, rust);
    patch.rotation.z = -0.25;
    add(patch, [-0.07, HY + 0.055, 0.113]);
    const socket = cyl(0.075, 0.075, 0.04, dark, 20);
    socket.rotation.x = Math.PI / 2;
    add(socket, [0.03, HY, 0.118]);
    const lens = cyl(0.06, 0.06, 0.02, glow(a, 3), 20);
    lens.rotation.x = Math.PI / 2;
    add(lens, [0.03, HY, 0.133]);
    add(sph(0.022, mat(0x050505, { roughness: 0.2 }), 1, 1, 0.4), [0.03, HY, 0.143]);
    const aerial = cyl(0.006, 0.006, 0.16, dark, 6);
    aerial.rotation.z = 0.35;
    add(aerial, [0.07, HY + 0.17, -0.02]);
    add(sph(0.018, glow(a, 2.2)), [0.097, HY + 0.245, -0.02]);
    for (const x of [-1, 1]) {
      const bolt = cyl(0.02, 0.02, 0.05, rust, 8);
      bolt.rotation.z = Math.PI / 2;
      add(bolt, [0.135 * x, HY - 0.03, 0]);
    }
    add(box(0.1, 0.03, 0.012, dark), [-0.035, HY - 0.07, 0.113]);
    return 0.11;
  },
});

Object.assign(TOPS, {
  /* Storm Kite: a leather flying cap with ear flaps, goggles pushed up on the forehead */
  pilot: (add, { a }) => {
    const leather = mat(0x5a3a22, { roughness: 0.72 });
    const capG = dome(0.125, leather, 0.56, 18);
    capG.scale.set(1.02, 0.98, 1.1);
    add(capG, [0, 1.735, -0.01]);
    for (const x of [-1, 1]) {
      const flap = box(0.03, 0.1, 0.07, leather);
      flap.rotation.z = 0.12 * x;
      add(flap, [0.118 * x, 1.66, -0.005]);
    }
    const strap = tor(0.122, 0.011, mat(0x2a2a2a, { roughness: 0.8 }), 6, 28);
    strap.rotation.x = Math.PI / 2 - 0.3;
    add(strap, [0, 1.78, -0.012]);
    const rim = mat(0xb08a4a, { metalness: 0.85, roughness: 0.3 });
    for (const x of [-1, 1]) {
      const ring = cyl(0.034, 0.034, 0.03, rim, 14);
      ring.rotation.x = Math.PI / 2 - 0.55;
      add(ring, [0.043 * x, 1.8, 0.098]);
      const lens = cyl(0.027, 0.027, 0.034, glow(a, 1.5), 14);
      lens.rotation.x = Math.PI / 2 - 0.55;
      add(lens, [0.043 * x, 1.8, 0.101]);
    }
  },

  /* Frost Chef: a tall chef's hat, its band frosted over, icicles hanging off the front */
  chefhat: (add, { a }) => {
    const white = mat(0xf8fbff, { roughness: 0.85 });
    const frost = mat(0xd4f0ff, { roughness: 0.3, emissive: a, emissiveIntensity: 0.18 });
    add(cyl(0.108, 0.102, 0.06, frost, 20), [0, 1.8, -0.005]);
    add(cyl(0.125, 0.106, 0.15, white, 20), [0, 1.9, -0.005]);
    add(sph(0.132, white, 1, 0.55, 1, 20), [0, 1.98, -0.005]);
    for (const [x, z] of [[0.085, 0.06], [-0.085, 0.06], [0, -0.1]]) add(sph(0.05, white, 1, 0.8, 1, 14), [x, 1.99, z - 0.005]);
    // icicles hanging off the frosted band
    for (const x of [-0.06, 0, 0.06]) {
      const ice = cone(0.011, 0.035 + Math.abs(x) * 0.15, glow(a, 1.2), 5);
      ice.rotation.x = Math.PI;
      add(ice, [x, 1.758, 0.1]);
    }
  },

  /* Beekeeper: a round hat with a wide brim, and the veil hanging from it to the shoulders */
  beehat: (add) => {
    const straw = mat(0xf2ecd8, { roughness: 0.85 });
    add(dome(0.13, straw, 0.5, 18), [0, 1.775, -0.005]);
    add(cyl(0.25, 0.25, 0.012, straw, 26), [0, 1.775, -0.005]);
    add(cyl(0.133, 0.133, 0.03, mat(0x1a1408, { roughness: 0.6 }), 18), [0, 1.792, -0.005]);
    add(tube(0.24, 0.19, 0.3, mat(0x1c1e1c, { roughness: 1, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }), 22), [0, 1.62, -0.005]);
  },

  /* Sand Nomad: a loose hood of the robe's cloth, dark sand goggles over the eyes, a scarf over nose and mouth */
  nomad: (add, { p, t, a }, r, put) => {
    const cloth = mat(p, { roughness: 0.95, side: THREE.DoubleSide });
    // the hood, its crown falling back to a soft point, and a cowl of the same cloth over the shoulders
    const hood = mesh(
      geo("nomadHood", () => {
        const g = new THREE.SphereGeometry(0.15, 20, 14, Math.PI / 2 + 0.85, Math.PI * 2 - 1.7, 0, Math.PI * 0.76);
        const pa = g.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const y = pa.getY(i);
          if (y <= 0.03) continue;
          const k = (y - 0.03) / 0.12;
          pa.setY(i, y + k * k * 0.035);
          pa.setZ(i, pa.getZ(i) - k * k * 0.1);
        }
        g.computeVertexNormals();
        return g;
      }),
      cloth,
    );
    hood.scale.set(1.1, 1.12, 1.14);
    add(hood, [0, 1.735, -0.02]);
    put("chest", tube(0.11, 0.25, 0.19, cloth, 18, 0.55, Math.PI * 2 - 1.1), [0, 1.5, -0.01]);
    const strap = tor(0.118, 0.012, mat(0x3a2a1a, { roughness: 0.8 }), 6, 28);
    strap.rotation.x = Math.PI / 2;
    add(strap, [0, 1.718, -0.005]);
    for (const x of [-1, 1]) {
      const lens = cyl(0.027, 0.027, 0.026, mat(0x2a1a0a, { roughness: 0.08, metalness: 0.6, emissive: a, emissiveIntensity: 0.45 }), 14);
      lens.rotation.x = Math.PI / 2;
      add(lens, [0.039 * x, 1.718, 0.108]);
    }
    const veil = mesh(geo("nomadVeil", () => new THREE.SphereGeometry(0.13, 18, 8, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.5, Math.PI * 0.33)), mat(t, { roughness: 0.9, side: THREE.DoubleSide }));
    veil.scale.set(1, 1, 1.05);
    add(veil, [0, 1.695, 0.004]);
  },

  /* Storm Captain: a three-cornered hat, one corner forward, edged in gold */
  tricorn: (add, { a }) => {
    const felt = mat(0x18181e, { roughness: 0.8, side: THREE.DoubleSide });
    add(cyl(0.1, 0.112, 0.07, felt, 16), [0, 1.8, -0.01]);
    add(dome(0.1, felt, 0.5, 16), [0, 1.835, -0.01]);
    // the brim, turned up steeply on three sides — a three-sided cone, one corner forward and dipping
    const brim = new THREE.Group();
    brim.add(tube(0.235, 0.118, 0.16, felt, 3));
    const trim = tor(0.233, 0.012, mat(a, { metalness: 0.85, roughness: 0.28 }), 4, 3);
    trim.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    trim.position.y = 0.08;
    brim.add(trim);
    brim.rotation.x = 0.14;
    brim.children[0].castShadow = true;
    add(brim, [0, 1.795, -0.01]);
  },
});

Object.assign(BACKS, {
  /* Storm Kite: a great diamond kite on the back, its sail split in two colours, lightning crackling across it */
  kite: (add, { p, a }) => {
    const g = new THREE.Group();
    const W = 0.36;
    const UP = 0.52;
    const DOWN = 0.42;
    const pale = 0xc4d8e8;
    // two of the four panels in each colour, crosswise, the way a kite is sewn
    const panels = (k) =>
      geo(`kitePanels${k}`, () => {
        const q = k
          ? [0, 0, 0, 0, UP, 0, -W, 0, 0, 0, 0, 0, W, 0, 0, 0, -DOWN, 0]
          : [0, 0, 0, W, 0, 0, 0, UP, 0, 0, 0, 0, 0, -DOWN, 0, -W, 0, 0];
        const b = new THREE.BufferGeometry();
        b.setAttribute("position", new THREE.Float32BufferAttribute(q, 3));
        b.computeVertexNormals();
        return b;
      });
    g.add(mesh(panels(0), mat(p, { roughness: 0.7, side: THREE.DoubleSide })));
    g.add(mesh(panels(1), mat(pale, { roughness: 0.7, side: THREE.DoubleSide })));
    const spar = mat(0x2a2218, { roughness: 0.6 });
    const upright = cyl(0.012, 0.012, UP + DOWN, spar, 6);
    upright.position.y = (UP - DOWN) / 2;
    g.add(upright);
    const cross = cyl(0.012, 0.012, W * 2, spar, 6);
    cross.rotation.z = Math.PI / 2;
    g.add(cross);
    // the lightning: one zigzag on each face, flickering the way a spark does
    const bolt = mat(a, { emissive: a, emissiveIntensity: 3, roughness: 0.4, side: THREE.DoubleSide, name: "kite-bolt" });
    const zig = geo("kiteBolt", () => {
      const pts = [[-0.255, 0.068], [-0.1, 0.17], [-0.042, 0.017], [0.085, 0.136], [0.136, -0.051], [0.034, -0.187]];
      const v = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        const l = Math.hypot(x1 - x0, y1 - y0);
        const nx = (-(y1 - y0) / l) * 0.014;
        const ny = ((x1 - x0) / l) * 0.014;
        v.push(x0 - nx, y0 - ny, 0, x1 - nx, y1 - ny, 0, x1 + nx, y1 + ny, 0, x0 - nx, y0 - ny, 0, x1 + nx, y1 + ny, 0, x0 + nx, y0 + ny, 0);
      }
      const b = new THREE.BufferGeometry();
      b.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      b.computeVertexNormals();
      return b;
    });
    for (const z of [0.012, -0.012]) {
      const b = mesh(zig, bolt);
      b.position.z = z;
      g.add(b);
    }
    g.children[g.children.length - 1].onBeforeRender = () => {
      const t = now();
      bolt.emissiveIntensity = Math.sin(t * 37) + Math.sin(t * 61) > 0.7 ? 5 : 1.4 + Math.sin(t * 9);
    };
    // the tail: a string with bows on it
    const string = thread(0.55, spar, 0.004);
    string.position.y = -DOWN;
    string.rotation.x = 0.35;
    g.add(string);
    for (let i = 0; i < 3; i++) {
      const bow = box(0.06, 0.06, 0.01, mat(i % 2 ? pale : p, { roughness: 0.7, side: THREE.DoubleSide }));
      bow.rotation.z = Math.PI / 4;
      bow.position.set(0, -DOWN - 0.15 - i * 0.15, -0.055 - i * 0.055);
      g.add(bow);
    }
    // strapped on across the back, leaning away from it and tipped to one side
    g.rotation.set(-0.42, 0, 0.32);
    add(shadows(g), [0.08, 1.4, -0.34]);
  },

  /* Frost Chef: a frying pan of clear ice, slung on the back with its handle up over the shoulder */
  icepan: (add, { a }) => {
    const ice = mat(0xbfeaff, { roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.88, emissive: a, emissiveIntensity: 0.35 });
    const g = new THREE.Group();
    const pan = cyl(0.17, 0.15, 0.035, ice, 24);
    pan.rotation.x = Math.PI / 2;
    g.add(pan);
    g.add(tor(0.168, 0.014, ice, 6, 28));
    const handle = box(0.035, 0.28, 0.025, mat(0x8fd8ff, { roughness: 0.4, emissive: a, emissiveIntensity: 0.25, side: THREE.DoubleSide }));
    handle.position.set(0, 0.31, 0);
    g.add(handle);
    for (const [x, y] of [[0.1, 0.1], [-0.08, -0.12]]) {
      const shard = gem(0.035, glow(a, 1.2));
      shard.scale.set(0.6, 1.4, 0.6);
      shard.position.set(x, y, -0.03);
      g.add(shard);
    }
    g.rotation.z = 0.55;
    add(g, [0.02, 1.28, -0.2]);
    // and the strap that holds it, across the chest
    const strap = box(0.04, 0.5, 0.012, mat(0x5a6a7a, { roughness: 0.7 }));
    strap.rotation.z = -0.6;
    add(strap, [0.0, 1.3, 0.163]);
  },

  /* Clockwork Knight: the key in his back, turning the whole time the way a wound-up toy's does */
  windkey: (add, { c }) => {
    const brass = mat(c, { roughness: 0.3, metalness: 0.85 });
    const shaft = cyl(0.025, 0.025, 0.2, brass, 10);
    shaft.rotation.x = Math.PI / 2;
    add(shaft, [0, 1.3, -0.24]);
    const key = new THREE.Group();
    for (const x of [-1, 1]) {
      const loop = tor(0.075, 0.022, brass, 8, 20);
      loop.rotation.x = Math.PI / 2;
      loop.position.x = 0.085 * x;
      key.add(loop);
    }
    const hub = cyl(0.035, 0.035, 0.05, brass, 10);
    hub.rotation.x = Math.PI / 2;
    key.add(hub);
    key.children[0].onBeforeRender = () => (key.rotation.z = now() * 1.8);
    add(shadows(key), [0, 1.3, -0.35]);
  },

  /* Lantern Seeker: a long cloak round his back from the shoulders to the ground, in folds, ragged at the hem */
  cloak: (add, { p }) => {
    const cloth = mat(p, { roughness: 0.92, side: THREE.DoubleSide });
    const H = 1.36;
    const g = geo("cloak", () => {
      // the back half of a flared cone (theta runs from the front, +Z, round towards +X)
      const cg = new THREE.CylinderGeometry(0.2, 0.44, H, 30, 8, true, Math.PI * 0.55, Math.PI * 0.9);
      const pa = cg.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i);
        const y = pa.getY(i);
        const z = pa.getZ(i);
        const t = (H / 2 - y) / H; // 0 at the shoulders, 1 at the hem
        // folds, deeper towards the hem
        const a = Math.atan2(x, z);
        const k = 1 + Math.sin(a * 11) * 0.06 * (0.25 + t);
        pa.setX(i, x * k);
        pa.setZ(i, z * k * 0.9);
        // the hem torn into points
        if (t > 0.99) pa.setY(i, y + (Math.round(a * 4.8) % 2 ? 0.08 : 0));
      }
      cg.computeVertexNormals();
      return cg;
    });
    add(mesh(g, cloth), [0, 1.46 - H / 2, -0.02]);
  },

  /* Neon Racer: a slim power pack, two exhausts glowing */
  spoiler: (add, { c, a }) => {
    const shell = mat(c, { roughness: 0.16, metalness: 0.7 });
    add(box(0.22, 0.3, 0.07, shell), [0, 1.3, -0.17]);
    for (const x of [-1, 1]) {
      const ex = tor(0.03, 0.011, glow(a, 2.6), 6, 16);
      add(ex, [0.065 * x, 1.17, -0.208]);
    }
    const fin = box(0.26, 0.02, 0.09, shell);
    fin.rotation.x = -0.3;
    add(fin, [0, 1.47, -0.2]);
  },

  /* Sand Nomad: a long scarf wound at the neck, its two ends streaming behind and fluttering */
  longscarf: (add, { t }) => {
    const cloth = mat(t, { roughness: 0.9, side: THREE.DoubleSide });
    // its two ends come out from under the cowl, each in two lengths, the outer one trailing further behind, both blowing
    for (const [x, rz, ph] of [[0.05, 0.32, 0], [-0.04, -0.28, 1.7]]) {
      const inner = new THREE.Group();
      const a1 = box(0.09, 0.36, 0.012, cloth);
      a1.position.y = -0.18;
      inner.add(a1);
      const outer = new THREE.Group();
      outer.position.y = -0.36;
      inner.add(outer);
      const a2 = box(0.085, 0.34, 0.012, cloth);
      a2.position.y = -0.17;
      outer.add(a2);
      a1.castShadow = a2.castShadow = true;
      inner.rotation.set(1.15, 0, rz);
      outer.rotation.x = -0.35;
      a1.onBeforeRender = () => {
        const t = now() * 4.2 + ph;
        inner.rotation.x = 1.15 + 0.08 * Math.sin(t);
        outer.rotation.x = -0.35 + 0.16 * Math.sin(t - 0.9);
      };
      add(inner, [x, 1.46, -0.17]);
    }
  },

  /* Scrap Robot: an old engine on his back, two pipes for exhausts, a gear going round */
  engine: (add, { c, s, a }) => {
    const metal = mat(c, { roughness: 0.5, metalness: 0.75 });
    const dark = mat(s, { roughness: 0.5, metalness: 0.6 });
    add(box(0.26, 0.22, 0.12, dark), [0, 1.32, -0.25]);
    for (const x of [-1, 1]) {
      const pipe = cyl(0.03, 0.035, 0.26, metal, 10);
      pipe.rotation.z = 0.15 * x;
      add(pipe, [0.085 * x, 1.5, -0.27]);
    }
    add(sph(0.03, glow(a, 1.6)), [0, 1.36, -0.315]);
    const g = mesh(gearGeo(0.08, 9, 0.025), metal);
    g.onBeforeRender = () => (g.rotation.z = now() * 1.3);
    add(g, [-0.07, 1.24, -0.318]);
  },
});

Object.assign(ARMS, {
  /* Magma Golem: rock forearms and fists, lava glowing in a crack down each arm */
  boulders: (put, { c, a }) => {
    const stone = mat(c, { roughness: 0.95, flatShading: true });
    for (const side of ["L", "R"]) {
      const s = side === "L" ? 1 : -1;
      const fore = lump(0.1, stone);
      fore.scale.set(1, 1.45, 1);
      fore.rotation.z = armAngle(side);
      put(`fore${side}`, fore, along(side, -0.12));
      const fist = lump(0.115, stone);
      fist.rotation.set(0.5, 0.3 * s, 0.2);
      put(`hand${side}`, fist, along(side, 0.09));
      const [x, y] = along(side, -0.12);
      const k = crack(0.17, glow(a, 2.6));
      k.rotation.z = armAngle(side) + 0.2 * s;
      put(`fore${side}`, k, [x, y, 0.09]);
    }
  },

  /* Clockwork Knight: a shield shaped like a gear on the left forearm, slowly turning */
  gearshield: (put, { c, s, a }) => {
    const brass = mat(c, { roughness: 0.3, metalness: 0.85 });
    const g = new THREE.Group();
    // dark iron, so it stands out against the brass of him
    const big = mesh(gearGeo(0.23, 12, 0.035), mat(s, { roughness: 0.45, metalness: 0.7 }));
    big.onBeforeRender = () => (big.rotation.z = -now() * 0.5);
    g.add(big);
    const boss = cyl(0.075, 0.085, 0.05, brass, 14);
    boss.rotation.x = Math.PI / 2;
    g.add(boss);
    const rim = tor(0.135, 0.012, glow(a, 2.2), 4, 28);
    rim.position.z = 0.02;
    g.add(rim);
    const core = sph(0.03, glow(a, 2.2));
    core.position.z = 0.03;
    g.add(core);
    // facing out from the arm: up and out, square to the forearm
    g.rotation.set(0, Math.PI / 2, 0.62, "ZYX");
    const [x, y, z] = along("L", -0.13);
    put("foreL", shadows(g), [x + Math.cos(0.62) * 0.06, y + Math.sin(0.62) * 0.06, z]);
  },

  /* Lantern Seeker: a lantern of iron and green glass in the left hand, always hanging straight */
  lantern: (put, { a }) => {
    const iron = mat(0x2a2620, { roughness: 0.55, metalness: 0.7 });
    const g = new THREE.Group();
    const handle = tor(0.03, 0.006, iron, 4, 12);
    handle.position.y = -0.03;
    g.add(handle);
    const top = cone(0.07, 0.06, iron, 8);
    top.position.y = -0.085;
    g.add(top);
    const glass = cyl(0.055, 0.055, 0.13, mat(a, { transparent: true, opacity: 0.35, roughness: 0.05, emissive: a, emissiveIntensity: 0.6, depthWrite: false }), 12);
    glass.position.y = -0.18;
    g.add(glass);
    const flame = sph(0.034, glow(a, 4), 1, 1.5, 1, 12);
    flame.position.y = -0.18;
    g.add(flame);
    const base = cyl(0.065, 0.06, 0.025, iron, 10);
    base.position.y = -0.26;
    g.add(base);
    for (let i = 0; i < 4; i++) {
      const bar = cyl(0.005, 0.005, 0.15, iron, 4);
      bar.position.set(Math.cos((i * Math.PI) / 2 + 0.785) * 0.057, -0.18, Math.sin((i * Math.PI) / 2 + 0.785) * 0.057);
      g.add(bar);
    }
    hang(g, flame);
    put("handL", shadows(g), along("L", 0.17));
  },

  /* Neon Racer: lines of light down the outside of each arm, a ring of it at the wrist */
  neon: (put, { a }) => {
    const line = glow(a, 2.4);
    for (const side of ["L", "R"]) {
      const s = side === "L" ? 1 : -1;
      const out = [Math.cos(0.62) * s, Math.sin(0.62)];
      for (const [bone, k, len] of [[`arm${side}`, -0.4, 0.24], [`fore${side}`, -0.13, 0.22]]) {
        const l = box(0.012, len, 0.012, line);
        l.rotation.z = armAngle(side);
        const [x, y, z] = along(side, k);
        put(bone, l, [x + out[0] * 0.052, y + out[1] * 0.052, z]);
      }
      const band = tor(0.046, 0.008, line, 4, 16);
      band.rotation.set(-Math.PI / 2, 0, armAngle(side), "ZYX");
      put(`fore${side}`, band, along(side, -0.02));
    }
  },

  /* Beekeeper: the smoker in the left hand: a tin can, a spout, leather bellows, a wisp of smoke */
  smoker: (put) => {
    const tin = mat(0xb8bcc2, { roughness: 0.35, metalness: 0.85 });
    const g = new THREE.Group();
    const can = cyl(0.055, 0.055, 0.16, tin, 14);
    can.position.set(0.07, -0.08, 0);
    g.add(can);
    const lid = cone(0.056, 0.07, tin, 14);
    lid.position.set(0.07, 0.035, 0);
    g.add(lid);
    const bellows = box(0.03, 0.13, 0.085, mat(0x7a4a2a, { roughness: 0.8 }));
    bellows.position.set(0, -0.08, 0);
    g.add(bellows);
    const smoke = mat(0xdadada, { transparent: true, opacity: 0.4, depthWrite: false, roughness: 1 });
    for (const [x, y, r] of [[0.08, 0.1, 0.035], [0.1, 0.16, 0.045]]) {
      const puff = sph(r, smoke);
      puff.position.set(x, y, 0);
      g.add(puff);
    }
    hang(g, can);
    put("handL", shadows(g), along("L", 0.15));
  },

  /* Crystal Guardian: crystal shards along the outside of each forearm */
  shards: (put, { c, a }) => {
    const crystal = mat(c, { roughness: 0.1, metalness: 0.3, flatShading: true, emissive: a, emissiveIntensity: 0.65 });
    for (const side of ["L", "R"]) {
      const s = side === "L" ? 1 : -1;
      for (const [k, r, tilt] of [[-0.18, 0.05, 0.5], [-0.06, 0.04, 0.8]]) {
        const g = gem(r, crystal);
        g.scale.set(0.55, 1.8, 0.55);
        g.rotation.z = armAngle(side) + Math.PI - tilt * s;
        const [x, y, z] = along(side, k);
        put(`fore${side}`, g, [x + Math.cos(0.62) * s * 0.05, y + Math.sin(0.62) * 0.05, z]);
      }
    }
  },

  /* Puppeteer: glowing strings hanging from the fingers of both hands */
  strings: (put, { a }) => {
    const line = glow(a, 2.6);
    for (const side of ["L", "R"]) {
      const g = new THREE.Group();
      for (const [dx, len] of [[-0.03, 0.55], [0, 0.68], [0.03, 0.5]]) {
        const st = thread(len, line);
        st.position.x = dx;
        g.add(st);
      }
      const bead = sph(0.014, line);
      bead.position.y = -0.68;
      g.add(bead);
      hang(g, g.children[0]);
      put(`hand${side}`, g, along(side, 0.17));
    }
  },

  /* Storm Captain: a ship's cannon where the left forearm was, a gold band round it */
  cannon: (put, { a }) => {
    const bronze = mat(0x8a6a3a, { roughness: 0.35, metalness: 0.85 });
    const gold = mat(a, { metalness: 0.85, roughness: 0.28 });
    const ang = armAngle("L");
    const barrel = cyl(0.064, 0.082, 0.42, bronze, 16);
    barrel.rotation.z = ang;
    put("foreL", barrel, along("L", -0.05));
    for (const [k, R, r] of [[0.16, 0.066, 0.02], [-0.12, 0.084, 0.013]]) {
      const ring = tor(R, r, gold, 8, 18);
      ring.rotation.set(-Math.PI / 2, 0, ang, "ZYX");
      put("foreL", ring, along("L", k));
    }
    const bore = cyl(0.045, 0.045, 0.01, mat(0x050505, { roughness: 1 }), 12);
    bore.rotation.z = ang;
    put("foreL", bore, along("L", 0.163));
  },

  /* Scrap Robot: a pincer for a left hand, a piston for a right forearm, an old tyre on the shoulder */
  junk: (put, { c }) => {
    const metal = mat(c, { roughness: 0.5, metalness: 0.75 });
    const rust = mat(0x8a4a22, { roughness: 0.85, metalness: 0.35 });
    for (const k of [-1, 1]) {
      const jaw = cone(0.03, 0.17, metal, 6);
      jaw.rotation.z = armAngle("L") + 0.32 * k;
      const [x, y, z] = along("L", 0.13);
      put("handL", jaw, [x, y, z + 0.035 * k]);
    }
    const piston = cyl(0.052, 0.052, 0.2, rust, 10);
    piston.rotation.z = armAngle("R");
    put("foreR", piston, along("R", -0.14));
    const rod = cyl(0.022, 0.022, 0.14, metal, 8);
    rod.rotation.z = armAngle("R");
    put("foreR", rod, along("R", -0.01));
    // round the top of the arm, the arm through it
    const tyre = tor(0.085, 0.036, mat(0x161616, { roughness: 0.95 }), 8, 18);
    tyre.rotation.set(-Math.PI / 2, 0, armAngle("R"), "ZYX");
    put("armR", tyre, along("R", -0.46));
  },
});

Object.assign(CHESTS, {
  /* Magma Golem: the body is a boulder — chest, back, belly and shoulders — with lava in its cracks */
  boulder: (add, { c, a }, put) => {
    const stone = mat(c, { roughness: 0.95, flatShading: true });
    const lava = glow(a, 2.6);
    const front = lump(0.23, stone);
    front.scale.set(1.3, 1.05, 0.88);
    add(front, [0, 1.33, 0.02]);
    const back = lump(0.22, stone);
    back.scale.set(1.25, 1.05, 0.85);
    back.rotation.y = 0.6;
    add(back, [0, 1.38, -0.09]);
    for (const x of [-1, 1]) {
      const sh = lump(0.145, stone);
      sh.rotation.set(0.3 * x, 0.5, 0.2);
      put(x > 0 ? "armL" : "armR", sh, [0.23 * x, 1.49, -0.02]);
    }
    const belly = lump(0.17, stone);
    belly.scale.set(1.22, 0.92, 0.88);
    put("spine", belly, [0, 1.08, 0.03]);
    // the cracks the heat shows through, front and back, and a heart of it glowing in the middle
    for (const [x, y, z, rz, len] of [[-0.09, 1.4, 0.2, 0.4, 0.2], [0.08, 1.28, 0.205, -0.6, 0.19], [0.02, 1.17, 0.19, 0.2, 0.13], [-0.07, 1.42, -0.27, -0.3, 0.2], [0.09, 1.3, -0.26, 0.5, 0.17]]) {
      const k = crack(len, lava);
      k.rotation.z = rz;
      add(k, [x, y, z]);
    }
    add(sph(0.05, glow(a, 3.2)), [0, 1.31, 0.19]);
  },

  /* Storm Kite: a white flying scarf, one end streaming back over the shoulder */
  flightscarf: (add, col, put) => {
    const silk = mat(0xf4f0e6, { roughness: 0.7, side: THREE.DoubleSide });
    const wrap = tor(0.08, 0.03, silk, 8, 20);
    wrap.rotation.x = Math.PI / 2;
    wrap.scale.set(1, 0.85, 1);
    put("neck", wrap, [0, 1.52, 0]);
    // its end hangs down the back, short of the kite, fluttering
    const pivot = new THREE.Group();
    const end = box(0.08, 0.3, 0.012, silk);
    end.position.y = -0.15;
    end.castShadow = true;
    pivot.add(end);
    pivot.rotation.set(0.35, 0, -0.25);
    end.onBeforeRender = () => (pivot.rotation.x = 0.35 + 0.08 * Math.sin(now() * 5));
    add(pivot, [0.07, 1.49, -0.1]);
  },

  /* Frost Chef: a frosted apron — bib and skirt — tied at the waist, the jacket's buttons either side */
  apron: (add, { a }, put) => {
    const cloth = mat(0xe2f5ff, { roughness: 0.75, emissive: 0x9fdfff, emissiveIntensity: 0.1, side: THREE.DoubleSide });
    const trim = mat(0x8fd8ff, { roughness: 0.4, emissive: a, emissiveIntensity: 0.25, side: THREE.DoubleSide });
    add(box(0.24, 0.24, 0.016, cloth), [0, 1.28, 0.152]);
    // the skirt wraps round the front of the legs, down to the knees, frost along its hem
    put("hips", tube(0.175, 0.24, 0.44, cloth, 14, -1.15, 2.3), [0, 0.79, 0.0]);
    put("hips", tube(0.241, 0.241, 0.03, trim, 14, -1.15, 2.3), [0, 0.582, 0.0]);
    const tie = tor(0.168, 0.012, trim, 6, 28);
    tie.rotation.x = Math.PI / 2;
    tie.scale.set(1, 0.72, 1);
    put("hips", tie, [0, 1.005, 0]);
    const stud = mat(0xcfd8e0, { metalness: 0.6, roughness: 0.3 });
    for (const x of [-0.145, 0.145]) for (const y of [1.36, 1.24]) add(sph(0.014, stud), [x, y, 0.13]);
  },

  /* Clockwork Knight: a brass breastplate with a clock in it — its hands going round — and pauldrons */
  brass: (add, { c, s, a }, put) => {
    const brass = mat(c, { roughness: 0.3, metalness: 0.85 });
    const dark = mat(s, { roughness: 0.45, metalness: 0.7 });
    add(sph(0.2, brass, 1.05, 1, 0.62, 20), [0, 1.3, 0.04]);
    add(sph(0.2, brass, 1.05, 1, 0.6, 20), [0, 1.32, -0.05]); // and a backplate, where the key goes in
    const face = cyl(0.075, 0.075, 0.012, mat(0xf2e6c8, { roughness: 0.6 }), 24);
    face.rotation.x = Math.PI / 2;
    add(face, [0, 1.32, 0.17]);
    add(tor(0.078, 0.01, dark, 6, 28), [0, 1.32, 0.174]);
    for (const [len, speed, m] of [[0.045, 0.16, dark], [0.065, 1.05, glow(a, 2.2)]]) {
      const pivot = new THREE.Group();
      const hand = box(0.012, len, 0.006, m);
      hand.position.y = len / 2;
      pivot.add(hand);
      hand.onBeforeRender = () => (pivot.rotation.z = -now() * speed);
      add(pivot, [0, 1.32, 0.18]);
    }
    for (const x of [-1, 1]) {
      const pd = dome(0.1, brass, 0.5, 14);
      pd.scale.set(1, 0.75, 1.05);
      pd.rotation.z = -0.55 * x;
      put(x > 0 ? "armL" : "armR", pd, [0.2 * x, 1.46, -0.012]);
      add(sph(0.014, dark), [0.13 * x, 1.42, 0.128]);
      add(sph(0.014, dark), [0.13 * x, 1.2, 0.128]);
    }
  },

  /* Neon Racer: the suit traced with light — a V down the chest, a belt of it, a line down the back */
  neon: (add, { a }, put) => {
    const line = glow(a, 2.4);
    for (const x of [-1, 1]) {
      const v = box(0.012, 0.24, 0.012, line);
      v.rotation.z = 0.55 * x;
      add(v, [0.075 * x, 1.36, 0.138]);
      const side = box(0.012, 0.3, 0.012, line);
      put("spine", side, [0.165 * x, 1.18, 0.0]);
    }
    add(box(0.012, 0.36, 0.012, line), [0, 1.3, -0.135]);
    const belt = tor(0.165, 0.008, line, 4, 28);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1, 0.72, 1);
    put("hips", belt, [0, 1.0, 0]);
  },

  /* Beekeeper: the suit's zip, a belt, and a pouch on it */
  beesuit: (add, col, put) => {
    add(box(0.014, 0.42, 0.01, mat(0xb8bcc2, { roughness: 0.35, metalness: 0.85 })), [0, 1.27, 0.14]);
    const belt = tor(0.168, 0.02, mat(0x7a4a2a, { roughness: 0.8 }), 6, 24);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1, 0.72, 1);
    put("hips", belt, [0, 1.0, 0]);
    put("hips", box(0.09, 0.1, 0.04, mat(0x7a4a2a, { roughness: 0.8 })), [0.13, 0.94, 0.1]);
  },

  /* Sand Nomad: a long robe from the waist to the shins, a sash in the scarf's colour, its ends hanging */
  robe: (add, { p, t }, put) => {
    put("hips", tube(0.19, 0.3, 0.68, mat(p, { roughness: 0.95, side: THREE.DoubleSide }), 20), [0, 0.68, 0]);
    const sash = mat(t, { roughness: 0.88, side: THREE.DoubleSide });
    const belt = tor(0.172, 0.03, sash, 8, 24);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1, 0.72, 1);
    put("hips", belt, [0, 1.0, 0]);
    const end = box(0.07, 0.24, 0.014, sash);
    end.rotation.z = 0.22;
    put("hips", end, [0.1, 0.87, 0.135]);
    // a satchel on a strap across him
    const strap = box(0.035, 0.55, 0.012, mat(0x5a3a1e, { roughness: 0.8 }));
    strap.rotation.z = 0.62;
    add(strap, [0, 1.25, 0.15]);
    put("hips", box(0.16, 0.13, 0.06, mat(0x6a4426, { roughness: 0.8 })), [-0.17, 0.95, 0.04]);
  },

  /* Crystal Guardian: a dark breastplate with a great crystal set in it, clusters of crystal for pauldrons */
  crystalplate: (add, { c, s, a }, put) => {
    const plate = mat(s, { roughness: 0.3, metalness: 0.75, flatShading: true });
    const crystal = mat(c, { roughness: 0.1, metalness: 0.3, flatShading: true, emissive: a, emissiveIntensity: 0.65 });
    add(sph(0.2, plate, 1.05, 1, 0.62, 9), [0, 1.3, 0.04]);
    const heart = gem(0.075, mat(c, { roughness: 0.08, metalness: 0.3, flatShading: true, emissive: a, emissiveIntensity: 1.5 }));
    heart.scale.set(0.8, 1.3, 0.5);
    add(heart, [0, 1.3, 0.165]);
    for (const side of ["L", "R"]) {
      const x = side === "L" ? 1 : -1;
      for (const [dx, dy, r, rz] of [[0, 0.04, 0.065, -0.45], [0.06, -0.01, 0.048, -0.95], [-0.04, 0.0, 0.04, 0.1]]) {
        const g = gem(r, crystal);
        g.scale.set(0.6, 1.8, 0.6);
        g.rotation.z = rz * x;
        put(`arm${side}`, g, [(0.2 + dx) * x, 1.49 + dy, -0.01]);
      }
    }
  },

  /* Puppeteer: a tailcoat — the tails hang behind to the knees — a high collar, lapels, a bow in his colour */
  tailcoat: (add, { p, a }, put) => {
    const coat = mat(p, { roughness: 0.6, side: THREE.DoubleSide });
    for (const x of [-1, 1]) {
      const tail = box(0.13, 0.56, 0.014, coat);
      tail.rotation.set(0.14, 0, 0.06 * x);
      put("hips", tail, [0.075 * x, 0.72, -0.15]);
      const lapel = box(0.05, 0.2, 0.012, mat(0x0a0608, { roughness: 0.9 }));
      lapel.rotation.z = 0.25 * x;
      add(lapel, [0.06 * x, 1.36, 0.135]);
      const bow = cone(0.035, 0.06, glow(a, 1.4), 4);
      bow.rotation.z = (Math.PI / 2) * x;
      add(bow, [0.03 * x, 1.465, 0.118]);
    }
    put("neck", tube(0.085, 0.112, 0.1, coat, 16), [0, 1.53, -0.01]);
    for (const y of [1.22, 1.14]) add(sph(0.013, glow(a, 1.4)), [0, y, 0.14]);
  },

  /* Storm Captain: a long sea coat open at the front, gold down its edges and on the shoulders, a broad belt */
  seacoat: (add, { p, a }, put) => {
    const coat = mat(p, { roughness: 0.7, side: THREE.DoubleSide });
    const gold = mat(a, { metalness: 0.85, roughness: 0.28 });
    put("hips", tube(0.19, 0.29, 0.6, coat, 18, 0.45, Math.PI * 2 - 0.9), [0, 0.72, 0]);
    for (const x of [-1, 1]) {
      const edge = box(0.035, 0.32, 0.012, gold);
      edge.rotation.z = 0.12 * x;
      add(edge, [0.075 * x, 1.3, 0.14]);
      const ep = dome(0.075, gold, 0.5, 12);
      ep.scale.set(1.25, 0.5, 1);
      ep.rotation.z = -0.45 * x;
      put(x > 0 ? "armL" : "armR", ep, [0.2 * x, 1.468, -0.012]);
      for (const y of [1.36, 1.25]) add(sph(0.013, gold), [0.04 * x, y, 0.142]);
    }
    const belt = tor(0.17, 0.022, mat(0x2a1a10, { roughness: 0.7 }), 6, 24);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1, 0.72, 1);
    put("hips", belt, [0, 1.0, 0]);
    put("hips", box(0.06, 0.05, 0.014, gold), [0, 1.0, 0.13]);
  },

  /* Scrap Robot: an old drum for a chest, hooped, a plate bolted on crooked, a gauge glowing */
  scrap: (add, { c, s, a }) => {
    const metal = mat(c, { roughness: 0.5, metalness: 0.75 });
    const rust = mat(0x8a4a22, { roughness: 0.85, metalness: 0.35 });
    const dark = mat(s, { roughness: 0.5, metalness: 0.6 });
    add(cyl(0.19, 0.175, 0.36, rust, 18), [0, 1.28, 0]);
    for (const y of [1.17, 1.39]) {
      const hoop = tor(0.19, 0.012, dark, 6, 24);
      hoop.rotation.x = Math.PI / 2;
      add(hoop, [0, y, 0]);
    }
    const plate = box(0.15, 0.12, 0.02, metal);
    plate.rotation.z = 0.16;
    add(plate, [0.06, 1.32, 0.185]);
    const gauge = cyl(0.042, 0.042, 0.02, dark, 14);
    gauge.rotation.x = Math.PI / 2;
    add(gauge, [-0.085, 1.22, 0.182]);
    const dial = cyl(0.033, 0.033, 0.01, glow(a, 1.8), 14);
    dial.rotation.x = Math.PI / 2;
    add(dial, [-0.085, 1.22, 0.194]);
  },
});

/* Legs: whatever is worn from the hips down. */
const LEGS = {
  rock: (put, { c, a }) => {
    const stone = mat(c, { roughness: 0.95, flatShading: true });
    for (const [side, x] of [["L", 1], ["R", -1]]) {
      const thigh = lump(0.12, stone);
      thigh.scale.set(1, 1.5, 1);
      put(`thigh${side}`, thigh, [0.1 * x, 0.76, 0.01]);
      const shin = lump(0.095, stone);
      shin.scale.set(1, 1.6, 1);
      put(`shin${side}`, shin, [0.104 * x, 0.3, 0.02]);
      const k = crack(0.16, glow(a, 2.6));
      k.rotation.z = 0.3 * x;
      put(`thigh${side}`, k, [0.1 * x, 0.76, 0.125]);
    }
  },
  greaves: (put, { c }) => {
    const brass = mat(c, { roughness: 0.3, metalness: 0.85 });
    for (const [side, x] of [["L", 1], ["R", -1]]) {
      put(`shin${side}`, cyl(0.068, 0.06, 0.28, brass, 14), [0.104 * x, 0.3, 0.01]);
      const knee = dome(0.065, brass, 0.5, 12);
      knee.rotation.x = Math.PI / 2;
      put(`shin${side}`, knee, [0.101 * x, 0.52, 0.04]);
    }
  },
  neon: (put, { a }) => {
    const line = glow(a, 2.4);
    for (const [side, x] of [["L", 1], ["R", -1]]) {
      put(`thigh${side}`, box(0.012, 0.34, 0.012, line), [0.175 * x, 0.74, 0.0]);
      put(`shin${side}`, box(0.012, 0.34, 0.012, line), [0.155 * x, 0.3, 0.012]);
    }
  },
  crystal: (put, { c, a }) => {
    const crystal = mat(c, { roughness: 0.1, metalness: 0.3, flatShading: true, emissive: a, emissiveIntensity: 0.65 });
    for (const [side, x] of [["L", 1], ["R", -1]]) {
      const g = gem(0.05, crystal);
      g.scale.set(0.6, 1.6, 0.6);
      g.rotation.x = 0.5;
      put(`shin${side}`, g, [0.101 * x, 0.53, 0.07]);
    }
  },
  boots: (put) => {
    const leather = mat(0x2a1a10, { roughness: 0.6, metalness: 0.1 });
    for (const [side, x] of [["L", 1], ["R", -1]]) {
      put(`shin${side}`, cyl(0.066, 0.06, 0.34, leather, 14), [0.104 * x, 0.26, 0.0]);
      put(`shin${side}`, cyl(0.082, 0.07, 0.07, leather, 14), [0.102 * x, 0.45, 0.0]);
    }
  },
  pipes: (put, { c }) => {
    const metal = mat(c, { roughness: 0.5, metalness: 0.75 });
    put("shinR", cyl(0.07, 0.07, 0.3, metal, 12), [-0.104, 0.3, 0.01]);
    for (const y of [0.2, 0.4]) {
      const ring = tor(0.072, 0.012, mat(0x8a4a22, { roughness: 0.85, metalness: 0.35 }), 6, 16);
      ring.rotation.x = Math.PI / 2;
      put("shinR", ring, [-0.104, y, 0.01]);
    }
    put("thighL", tor(0.085, 0.02, metal, 6, 16), [0.096, 0.75, 0]).rotation.x = Math.PI / 2;
  },
};

/* Extras: anything not worn on one place. `add` is the head's own helper. */
const EXTRAS = {
  /* Frost Chef: a curled moustache */
  mustache: (put, col, add) => {
    const hair = mat(0x3a2414, { roughness: 0.9 });
    for (const x of [-1, 1]) {
      const m = tor(0.022, 0.008, hair, 5, 10, Math.PI * 1.2);
      m.rotation.set(0, 0, x > 0 ? -0.4 : Math.PI + 0.4);
      add(m, [0.028 * x, 1.648, 0.112]);
    }
  },
  /* Storm Captain: a big grey beard */
  beard: (put, col, add) => {
    const hair = mat(0x4a4540, { roughness: 1 });
    add(sph(0.075, hair, 1.25, 1, 0.75, 14), [0, 1.6, 0.07]);
    add(sph(0.052, hair, 1.1, 1.25, 0.8, 12), [0, 1.545, 0.08]);
    for (const x of [-1, 1]) {
      const m = sph(0.03, hair, 1.6, 0.7, 0.8, 10);
      m.rotation.z = -0.3 * x;
      add(m, [0.035 * x, 1.65, 0.105]);
    }
  },
  /* Beekeeper: bees, circling the head */
  bees: (put) => {
    const body = mat(0xffc21a, { roughness: 0.5 });
    const band = mat(0x1a1408, { roughness: 0.6 });
    const wing = mat(0xffffff, { transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.2 });
    const swarm = new THREE.Group();
    const bees = [];
    const lift = [-0.12, 0.1, -0.02, 0.16];
    for (let i = 0; i < 4; i++) {
      const bee = new THREE.Group();
      bee.add(sph(0.03, body, 1, 0.9, 1.45, 10));
      bee.add(sph(0.0305, band, 1.02, 0.92, 0.45, 10));
      const w = sph(0.028, wing, 1.6, 0.22, 0.9, 8);
      w.position.y = 0.025;
      bee.add(w);
      const a = (i / 4) * Math.PI * 2 + i * 0.4;
      const r = 0.42 + (i % 2) * 0.1;
      bee.position.set(Math.cos(a) * r, lift[i], Math.sin(a) * r);
      bee.rotation.y = -a;
      swarm.add(bee);
      bees.push(bee);
    }
    bees[0].children[0].onBeforeRender = () => {
      const t = now();
      swarm.rotation.y = t * 1.7;
      for (let i = 0; i < bees.length; i++) bees[i].position.y = lift[i] + Math.sin(t * 4 + i * 1.7) * 0.07;
    };
    put("neck", swarm, [0, 1.74, 0]);
  },
  /* Lantern Seeker: three little lights drifting round him */
  wisps: (put, { a }) => {
    const g = new THREE.Group();
    const lights = [];
    for (let i = 0; i < 3; i++) {
      const w = sph(0.032, glow(a, 3.4), 1, 1, 1, 10);
      w.position.set(Math.cos(i * 2.1) * 0.48, 0, Math.sin(i * 2.1) * 0.48);
      g.add(w);
      lights.push(w);
    }
    lights[0].onBeforeRender = () => {
      const t = now();
      g.rotation.y = t * 0.8;
      for (let i = 0; i < lights.length; i++) lights[i].position.y = Math.sin(t * 1.7 + i * 2) * 0.14;
    };
    put("hips", g, [0, 1.25, 0]);
  },
};

/**
 * Dress a body by recipe. `skin` gives the colours; `put` and `hideHead` are
 * the same two the hand-made costumes are given (humanoid.js dressGear).
 */
export function buildKit(recipe, skin, { put, hideHead }) {
  const col = { c: skin.skin, p: skin.primary, s: skin.secondary, a: skin.accent, t: recipe.tint ?? skin.secondary };
  const head = recipe.head ?? "human";
  const human = head === "human";
  if (!human) hideHead();
  // everything on the head rides the neck when the person's own head is gone, so it can never shrink with it
  const headBone = human ? "head" : "neck";
  const add = (m, at) => put(headBone, m, at);
  const r = (HEADS[head] ?? HEADS.human)({ add, ...col });
  const [n, eyeColour] = recipe.eyes ?? [2, col.a];
  if (n > 0 && head !== "eye") eyes(add, n, eyeColour, r, human);
  if (recipe.horns && TOPS[recipe.horns]) TOPS[recipe.horns](add, col, r, put);
  const onChest = (m, at) => put("chest", m, at);
  if (recipe.back && BACKS[recipe.back]) BACKS[recipe.back](onChest, col, put);
  if (recipe.tail && TAILS[recipe.tail]) TAILS[recipe.tail]((m, at) => put("hips", m, at), col);
  if (recipe.arms && ARMS[recipe.arms]) ARMS[recipe.arms](put, col);
  if (recipe.chest && CHESTS[recipe.chest]) CHESTS[recipe.chest](onChest, col, put);
  if (recipe.legs && LEGS[recipe.legs]) LEGS[recipe.legs](put, col);
  for (const x of recipe.extras ?? []) EXTRAS[x]?.(put, col, add);
}
