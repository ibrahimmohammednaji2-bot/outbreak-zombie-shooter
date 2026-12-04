/*
 * The Special OP skins' bodies.
 *
 * A Special OP skin does not just repaint the operator, it turns you into the
 * character: a square sponge body, a starfish's pointed head, a squirrel's
 * glass dome and tail, a squid's great droopy head, a crab's claws and eye
 * stalks, a one-eyed genius, a second pair of arms, a shell, a visor and a
 * tail, a head of fire, a tiger's ears and claws. Every one is our own design
 * — these are original characters, not anyone else's.
 *
 * Built the way the rest of the gear is (humanoid.js, dressGear): rigid shapes
 * on the bones they ride, so they walk, crouch and aim with the body. A
 * character with a head of its own hides the human one by shrinking the head
 * bone to nothing, and wears its own on the neck instead.
 *
 * Positions below are written where they sit on a person standing in the
 * rest pose (metres, facing +Z, the character's left is +X) and converted to
 * the bone's own frame by `put`, so each piece can be read off a picture.
 */
import * as THREE from "three";

const mats = new Map();
/** One material per colour and finish, shared by every costume that uses it. */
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

const sph = (r, m, sx = 1, sy = 1, sz = 1, seg = 18) => {
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg - 6)), m);
  o.scale.set(sx, sy, sz);
  return o;
};
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const cone = (r, h, m, seg = 16) => new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m);
const cyl = (rTop, rBottom, h, m, seg = 14) => new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), m);
/** Part of a ring, for mouths and brows: `arc` radians of it, centred at the bottom. */
const arc = (R, r, a, m) => {
  const o = new THREE.Mesh(new THREE.TorusGeometry(R, r, 6, 20, a), m);
  o.rotation.z = Math.PI + (Math.PI - a) / 2; // the arc's middle hangs at the bottom: a smile
  return o;
};

// the hands, in the rest pose: the arms hang out at 0.62 rad from vertical
const ARM_DIR = { L: [Math.sin(0.62), -Math.cos(0.62)], R: [-Math.sin(0.62), -Math.cos(0.62)] };

const WHITE = 0xffffff;
const BLACK = 0x111111;

/** An eye looking forward: white, iris, pupil and a glint. */
function eye(at, r, iris, put, bone) {
  const [x, y, z] = at;
  put(bone, sph(r, mat(WHITE, { roughness: 0.25 })), [x, y, z]);
  put(bone, sph(r * 0.48, mat(iris, { roughness: 0.3 })), [x, y, z + r * 0.72]);
  put(bone, sph(r * 0.24, mat(BLACK, { roughness: 0.2 })), [x, y, z + r * 0.92]);
  put(bone, sph(r * 0.1, glow(WHITE, 1)), [x + r * 0.2, y + r * 0.22, z + r * 0.98]);
}

export const COSTUMES = {
  /* a square yellow sponge in a white shirt, a red tie and brown shorts */
  sponge({ put, hideHead }) {
    hideHead();
    const yellow = mat(0xf2df4b, { roughness: 0.92 });
    put("spine", box(0.56, 0.78, 0.3, yellow), [0, 1.38, 0.01]);
    // the holes all over a sponge
    const pore = mat(0xb9a532, { roughness: 1 });
    const pores = [[-0.19, 1.66, 0.04], [0.2, 1.25, 0.03], [-0.16, 1.2, 0.035], [0.17, 1.58, 0.03], [0.02, 1.71, 0.025], [-0.22, 1.43, 0.03], [0.22, 1.42, 0.028]];
    for (const [x, y, r] of pores) {
      const p = cyl(r, r, 0.012, pore);
      p.rotation.x = Math.PI / 2;
      put("spine", p, [x, y, 0.162]);
    }
    for (const [y, s] of [[1.6, 1], [1.3, -1], [1.5, -1]]) {
      const p = cyl(0.03, 0.03, 0.012, pore);
      p.rotation.z = Math.PI / 2;
      put("spine", p, [0.282 * s, y, 0]);
    }
    eye([-0.085, 1.56, 0.165], 0.066, 0x3a8de0, put, "spine");
    eye([0.085, 1.56, 0.165], 0.066, 0x3a8de0, put, "spine");
    // three lashes over each eye
    for (const s of [-1, 1]) {
      for (const k of [-1, 0, 1]) {
        const l = box(0.008, 0.04, 0.008, mat(BLACK));
        l.rotation.z = k * 0.4;
        put("spine", l, [0.085 * s + k * 0.03, 1.64, 0.18]);
      }
    }
    const nose = cyl(0.022, 0.026, 0.09, yellow);
    nose.rotation.x = Math.PI / 2;
    put("spine", nose, [0, 1.49, 0.2]);
    put("spine", arc(0.1, 0.012, 2.4, mat(0x7a1a1a)), [0, 1.44, 0.158]);
    for (const s of [-1, 1]) put("spine", box(0.03, 0.035, 0.01, mat(WHITE)), [0.018 * s, 1.355, 0.16]);
    for (const s of [-1, 1]) put("spine", sph(0.03, mat(0xff8f8f), 1, 1, 0.3), [0.17 * s, 1.43, 0.157]);
    // the shirt and shorts the sponge stands in
    put("hips", box(0.575, 0.07, 0.31, mat(WHITE, { roughness: 0.8 })), [0, 1.04, 0.01]);
    put("hips", box(0.58, 0.12, 0.315, mat(0x7a4a24, { roughness: 0.8 })), [0, 0.95, 0.01]);
    put("hips", box(0.05, 0.11, 0.01, mat(0xd8342c)), [0, 1.02, 0.17]);
    put("hips", box(0.06, 0.03, 0.012, mat(0xd8342c)), [0, 1.07, 0.172]);
  },

  /* a pink starfish: a pointed head, a round belly and flowered green shorts */
  starfish({ put, hideHead }) {
    hideHead();
    const pink = mat(0xf59ab8, { roughness: 0.75 });
    put("neck", cone(0.2, 0.46, pink, 24), [0, 1.72, 0]);
    put("neck", sph(0.05, pink), [0, 1.94, 0]);
    for (const s of [-1, 1]) {
      put("neck", sph(0.045, mat(WHITE, { roughness: 0.25 }), 0.9, 1.3, 0.6), [0.045 * s, 1.74, 0.088]);
      put("neck", sph(0.018, mat(BLACK)), [0.04 * s, 1.73, 0.112]);
      const brow = box(0.05, 0.008, 0.01, mat(BLACK));
      brow.rotation.z = -0.35 * s;
      put("neck", brow, [0.05 * s, 1.8, 0.08]);
    }
    put("neck", arc(0.05, 0.01, 2.6, mat(0x8a1f3a)), [0, 1.63, 0.15]);
    put("chest", sph(0.24, pink, 1.12, 1.05, 0.85), [0, 1.18, 0.03]);
    // the flowers on the shorts
    const petal = mat(0x8a5cc2);
    for (const [bone, x] of [["thighL", 0.11], ["thighR", -0.11]]) {
      put(bone, sph(0.03, petal, 1, 1, 0.4), [x, 0.82, 0.09]);
      put(bone, sph(0.025, petal, 1, 1, 0.4), [x * 0.8, 0.7, 0.09]);
    }
  },

  /* a squirrel in a white space suit: a glass dome with a flower on top, and a big tail */
  squirrel({ put }) {
    const fur = mat(0xa8743f, { roughness: 0.95 });
    const dome = mat(0xcfe8ff, { transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false });
    put("head", sph(0.25, dome, 1, 1, 1, 26), [0, 1.69, 0.01]);
    put("neck", new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 8, 28), mat(0xe8e8e8)), [0, 1.49, 0]).rotation.x = Math.PI / 2;
    // the flower on the dome
    const petal = mat(0xc88be0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      put("head", sph(0.028, petal), [Math.cos(a) * 0.04, 1.95, Math.sin(a) * 0.04]);
    }
    put("head", sph(0.022, mat(0xffd84a)), [0, 1.96, 0]);
    for (const s of [-1, 1]) {
      const ear = cone(0.03, 0.07, fur);
      ear.rotation.z = -0.3 * s;
      put("head", ear, [0.07 * s, 1.83, -0.01]);
    }
    for (const s of [-1, 1]) put("head", box(0.016, 0.026, 0.01, mat(WHITE)), [0.01 * s, 1.6, 0.108]);
    // the tail: a chain of puffs curling up behind
    const tail = [[0.95, -0.16, 0.07], [1.05, -0.29, 0.09], [1.22, -0.37, 0.11], [1.42, -0.37, 0.12], [1.6, -0.31, 0.12], [1.72, -0.21, 0.1]];
    for (const [y, z, r] of tail) put("hips", sph(r, fur, 1.1, 1, 1), [0, y, z]);
  },

  /* a grumpy teal squid: a tall head, a great droopy nose, heavy eyelids and two tentacles */
  squid({ put, hideHead }) {
    hideHead();
    const teal = mat(0x8fd0c0, { roughness: 0.7 });
    put("neck", sph(0.19, teal, 1, 1.38, 1.02, 22), [0, 1.8, 0]);
    const nose = cyl(0.03, 0.055, 0.23, teal);
    nose.rotation.x = 0.35;
    put("neck", nose, [0, 1.62, 0.21]);
    put("neck", sph(0.058, teal), [0, 1.52, 0.245]);
    for (const s of [-1, 1]) {
      put("neck", sph(0.05, mat(0xfff8e0, { roughness: 0.3 })), [0.07 * s, 1.79, 0.15]);
      put("neck", sph(0.018, mat(0xb22a2a)), [0.07 * s, 1.78, 0.195]);
      // the eyelids, half down: he is not impressed
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.054, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), teal);
      lid.rotation.x = 0.5;
      put("neck", lid, [0.07 * s, 1.79, 0.152]);
    }
    const frown = arc(0.05, 0.009, 2.2, mat(0x2a4a44));
    frown.rotation.z += Math.PI;
    put("neck", frown, [0, 1.52, 0.17]);
    // two tentacles hanging between the legs
    for (const s of [-1, 1]) {
      const t = cyl(0.04, 0.018, 0.62, teal);
      t.rotation.z = 0.12 * s;
      put("hips", t, [0.04 * s, 0.6, 0.05]);
    }
  },

  /* a red crab: a wide shell of a head, eyes on stalks and two great claws */
  crab({ put, hideHead }) {
    hideHead();
    const red = mat(0xd8382e, { roughness: 0.5 });
    put("neck", sph(0.2, red, 1.45, 0.78, 1, 22), [0, 1.62, 0.01]);
    for (const s of [-1, 1]) {
      const stalk = cyl(0.014, 0.018, 0.22, red);
      stalk.rotation.z = -0.18 * s;
      put("neck", stalk, [0.07 * s, 1.8, 0.05]);
      eye([0.09 * s, 1.92, 0.06], 0.05, 0x2a2a2a, put, "neck");
    }
    put("neck", arc(0.09, 0.012, 2.4, mat(0x5a0a0a)), [0, 1.6, 0.19]);
    // a claw on each hand: the big upper jaw and the smaller lower one, along the arm
    for (const side of ["L", "R"]) {
      const [dx, dy] = ARM_DIR[side];
      const angle = Math.atan2(dy, dx);
      const g = new THREE.Group();
      const upper = sph(0.1, red, 1.55, 0.62, 0.85);
      upper.position.y = 0.035;
      upper.rotation.z = 0.18;
      const lower = sph(0.085, red, 1.3, 0.5, 0.75);
      lower.position.y = -0.04;
      lower.rotation.z = -0.22;
      g.add(upper, lower);
      g.rotation.z = angle;
      const wrist = side === "L" ? [0.5075, 0.993, -0.008] : [-0.5075, 0.993, -0.008];
      put(`hand${side}`, g, [wrist[0] + dx * 0.13, wrist[1] + dy * 0.13, wrist[2] + 0.02]);
    }
  },

  /* a tiny green genius: a teardrop head, one great red eye, antennae and a scowl */
  tiny({ put, hideHead }) {
    hideHead();
    const green = mat(0x3aa356, { roughness: 0.7 });
    put("neck", sph(0.15, green, 1, 1.5, 1, 22), [0, 1.74, 0]);
    eye([0, 1.77, 0.1], 0.092, 0xd8242b, put, "neck");
    const brow = box(0.16, 0.022, 0.02, mat(0x1a3a1f));
    brow.rotation.z = 0.18;
    put("neck", brow, [0, 1.885, 0.13]);
    for (const s of [-1, 1]) {
      const a = cyl(0.006, 0.006, 0.16, mat(0x2a6a35));
      a.rotation.z = -0.35 * s;
      put("neck", a, [0.06 * s, 2.0, 0]);
      put("neck", sph(0.018, green), [0.088 * s, 2.075, 0]);
    }
    put("neck", arc(0.035, 0.008, 2.2, mat(0x143018)), [0, 1.6, 0.135]).rotation.z += Math.PI;
  },

  /* a red brawler with four arms, four eyes and a yellow belt */
  quad({ put }) {
    const red = mat(0xc8352e, { roughness: 0.6 });
    // the second pair of arms, under the first
    for (const s of [-1, 1]) {
      const up = cyl(0.058, 0.05, 0.27, red);
      up.rotation.z = 1.05 * s;
      put("chest", up, [0.27 * s, 1.24, 0.01]);
      const fore = cyl(0.05, 0.045, 0.25, red);
      fore.rotation.set(-0.7, 0, 0.35 * s);
      put("chest", fore, [0.39 * s, 1.1, 0.09]);
      put("chest", sph(0.055, red), [0.43 * s, 0.98, 0.18]);
    }
    // four eyes, two above two, in the same yellow
    for (const [y, x] of [[1.7, 0.036], [1.66, 0.04]]) {
      for (const s of [-1, 1]) put("head", sph(0.016, glow(0xffd84a, 1.4)), [x * s, y, 0.105]);
    }
    put("hips", new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 8, 26), mat(0xffe14a)), [0, 1.0, 0]).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) put("chest", sph(0.1, red, 1.1, 0.8, 0.6), [0.09 * s, 1.36, 0.1]);
  },

  /* a pale armoured roller: a great banded shell on the back, a crest and plated shoulders */
  cannon({ put }) {
    const shell = mat(0xf3c74a, { roughness: 0.35, metalness: 0.25 });
    const band = mat(0x2b2b2b, { roughness: 0.5 });
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), shell);
    back.rotation.x = -Math.PI / 2;
    put("chest", back, [0, 1.25, -0.1]);
    for (const k of [0.2, 0.45]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34 * Math.cos(k * 1.2), 0.016, 6, 30, Math.PI), band);
      ring.rotation.set(0, Math.PI / 2, Math.PI / 2);
      put("chest", ring, [0, 1.25, -0.1 - 0.34 * Math.sin(k * 1.2)]);
    }
    for (const s of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), shell);
      pad.rotation.z = -0.6 * s;
      put(s > 0 ? "armL" : "armR", pad, [0.2 * s, 1.45, -0.012]);
    }
    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), shell);
    put("head", crest, [0, 1.73, -0.01]);
    for (const s of [-1, 1]) put("head", sph(0.02, glow(0x8fd23a, 1.6)), [0.04 * s, 1.68, 0.105]);
    put("chest", sph(0.045, glow(0x8fd23a, 1.2), 1, 1, 0.3), [0, 1.32, 0.15]);
  },

  /* a speedster in a black visor helmet, with a striped tail */
  blur({ put }) {
    const black = mat(0x141414, { roughness: 0.2, metalness: 0.5 });
    const blue = mat(0x3b6ff0, { roughness: 0.3, metalness: 0.4 });
    put("head", sph(0.135, black, 1, 1, 1.35, 22), [0, 1.71, -0.04]);
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 20, 10, -Math.PI * 0.4, Math.PI * 0.8, Math.PI * 0.32, Math.PI * 0.36),
      mat(0x5fa0ff, { transparent: true, opacity: 0.75, roughness: 0.05, metalness: 0.6, emissive: 0x1a4aa8, emissiveIntensity: 0.8 }),
    );
    visor.scale.set(1.05, 1, 1.1);
    put("head", visor, [0, 1.69, 0.01]);
    for (const s of [-1, 1]) put("head", sph(0.017, glow(0x6ef06e, 2)), [0.035 * s, 1.69, 0.11]);
    for (const x of [-0.03, 0.03]) put("head", box(0.014, 0.012, 0.3, blue), [x, 1.84, -0.06]);
    // the tail, swept out behind and a little up
    for (let i = 0; i < 6; i++) {
      const seg = cyl(0.05 - i * 0.007, 0.055 - i * 0.007, 0.16, i % 2 ? blue : black);
      seg.rotation.x = 1.2 - i * 0.08;
      put("hips", seg, [0, 0.88 + i * 0.035, -0.17 - i * 0.14]);
    }
  },

  /* a head made of fire, and hands that burn */
  flame({ put, hideHead }) {
    hideHead();
    put("neck", sph(0.13, glow(0xff6a1a, 1.8)), [0, 1.68, 0.01]);
    // the flames: tall in the middle and swept back
    const tongues = [[0, 0.33, 0.07, 1.86, -0.02, 0xffb020], [0.07, 0.24, 0.055, 1.82, -0.04, 0xff7a1a], [-0.07, 0.24, 0.055, 1.82, -0.04, 0xff7a1a], [0.035, 0.2, 0.05, 1.8, 0.05, 0xffd040], [-0.035, 0.2, 0.05, 1.8, 0.05, 0xffd040], [0, 0.26, 0.06, 1.8, -0.1, 0xff5a10]];
    for (const [x, h, r, y, z, c] of tongues) {
      const f = cone(r, h, glow(c, 2.2), 10);
      f.rotation.x = -0.25;
      put("neck", f, [x, y + h / 2 - 0.05, z]);
    }
    for (const s of [-1, 1]) put("neck", box(0.04, 0.014, 0.01, glow(0xfff2b0, 3)), [0.045 * s, 1.7, 0.135]);
    for (const side of ["L", "R"]) {
      const [dx, dy] = ARM_DIR[side];
      const wrist = side === "L" ? [0.5075, 0.993, -0.008] : [-0.5075, 0.993, -0.008];
      put(`hand${side}`, sph(0.065, glow(0xff8a2a, 2)), [wrist[0] + dx * 0.09, wrist[1] + dy * 0.09, wrist[2]]);
      const f = cone(0.04, 0.14, glow(0xffc040, 2.4), 10);
      put(`hand${side}`, f, [wrist[0] + dx * 0.09, wrist[1] + dy * 0.09 + 0.09, wrist[2]]);
    }
    for (const s of [-1, 1]) {
      const f = cone(0.04, 0.16, glow(0xff7a1a, 2), 10);
      put(s > 0 ? "armL" : "armR", f, [0.2 * s, 1.55, -0.012]);
    }
  },

  /* a tiger: ears, stripes, a scowl and claws on both hands */
  claw({ put }) {
    const orange = mat(0xf08c2c, { roughness: 0.85 });
    const black = mat(0x1c1c1c, { roughness: 0.8 });
    for (const s of [-1, 1]) {
      const ear = cone(0.045, 0.08, orange);
      ear.rotation.z = -0.35 * s;
      put("head", ear, [0.075 * s, 1.81, -0.02]);
      const inner = cone(0.025, 0.05, mat(0xf6f6f6), 10);
      inner.rotation.z = -0.35 * s;
      put("head", inner, [0.074 * s, 1.805, -0.005]);
      const brow = box(0.05, 0.012, 0.012, black);
      brow.rotation.z = 0.4 * s;
      put("head", brow, [0.04 * s, 1.725, 0.11]);
    }
    // stripes: across the forearms and down the thighs
    for (const side of ["L", "R"]) {
      const s = side === "L" ? 1 : -1;
      for (const k of [0, 1]) {
        const st = box(0.012, 0.11, 0.1, black);
        st.rotation.z = 0.62 * s;
        put(`fore${side}`, st, [(0.4 + k * 0.06) * s, 1.15 - k * 0.08, 0.0]);
      }
      for (const y of [0.82, 0.68]) put(`thigh${side}`, box(0.13, 0.014, 0.13, black), [0.1 * s, y, 0]);
    }
    // claws: three from the knuckles and one back along the wrist
    for (const side of ["L", "R"]) {
      const [dx, dy] = ARM_DIR[side];
      const angle = Math.atan2(dy, dx) - Math.PI / 2;
      const wrist = side === "L" ? [0.5075, 0.993, -0.008] : [-0.5075, 0.993, -0.008];
      for (const off of [-0.025, 0, 0.025]) {
        const c = cone(0.012, 0.09, mat(0xf4efe2, { roughness: 0.3 }), 8);
        c.rotation.z = angle;
        put(`hand${side}`, c, [wrist[0] + dx * 0.2, wrist[1] + dy * 0.2, wrist[2] + off]);
      }
      const spike = cone(0.014, 0.11, mat(0xf4efe2, { roughness: 0.3 }), 8);
      spike.rotation.z = angle + Math.PI;
      put(`fore${side}`, spike, [wrist[0] - dx * 0.06, wrist[1] - dy * 0.06 + 0.02, wrist[2] - 0.04]);
    }
  },
};
