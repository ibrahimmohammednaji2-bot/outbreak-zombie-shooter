/*
 * The bodies of the eighty-nine Special OP skins built from parts
 * (src/kit-heroes.js). A recipe names a head, eyes, something on top, something
 * on the back, a tail, something on the arms and something on the chest, and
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

/**
 * Dress a body by recipe. `skin` gives the colours; `put` and `hideHead` are
 * the same two the hand-made costumes are given (humanoid.js dressGear).
 */
export function buildKit(recipe, skin, { put, hideHead }) {
  const col = { c: skin.skin, p: skin.primary, s: skin.secondary, a: skin.accent };
  const head = recipe.head ?? "human";
  const human = head === "human";
  if (!human) hideHead();
  // everything on the head rides the neck when the person's own head is gone, so it can never shrink with it
  const headBone = human ? "head" : "neck";
  const add = (m, at) => put(headBone, m, at);
  const r = (HEADS[head] ?? HEADS.human)({ add, ...col });
  const [n, eyeColour] = recipe.eyes ?? [2, col.a];
  if (n > 0 && head !== "eye") eyes(add, n, eyeColour, r, human);
  if (recipe.horns && TOPS[recipe.horns]) TOPS[recipe.horns](add, col, r);
  const onChest = (m, at) => put("chest", m, at);
  if (recipe.back && BACKS[recipe.back]) BACKS[recipe.back](onChest, col);
  if (recipe.tail && TAILS[recipe.tail]) TAILS[recipe.tail]((m, at) => put("hips", m, at), col);
  if (recipe.arms && ARMS[recipe.arms]) ARMS[recipe.arms](put, col);
  if (recipe.chest && CHESTS[recipe.chest]) CHESTS[recipe.chest](onChest, col);
}
