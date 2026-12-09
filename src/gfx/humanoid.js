/*
 * People, sculpted rather than assembled.
 *
 * Every character in the game — zombies, the prisoner, your own body in
 * third person and the figure on the main screen — comes out of this
 * file, and none of them is built from boxes any more.
 *
 * A body is written down the way a sculptor roughs one out: ellipsoids for the
 * ribcage, pelvis, skull and muscle masses, tapered capsules for the limbs,
 * blended into each other with a smooth minimum so the shoulder flows into the
 * arm instead of meeting it at a seam. That signed distance field is sampled
 * on a grid and turned into one watertight mesh (surface nets), the vertices
 * are pulled back onto the true surface, and each one is skinned to the
 * skeleton by its distance from the nearest bones. Fingers, teeth, eyes and
 * the bones under the skin are too small for the grid and are added as real
 * geometry, skinned rigidly.
 *
 * What it looks like is decided in the shader, not the mesh. The skin, the
 * clothes, how they are torn, the blood, the veins and every wound are worked
 * out per pixel from the vertex's position in the rest pose — so one generated
 * body serves every zombie of its build, and no two of them look alike.
 * Wounds are holes: the shader discards the skin over them, and what you see
 * through the hole is the inside of the body (drawn as meat) and whatever
 * bone was modelled underneath. A missing forearm is the forearm not being
 * drawn, with the end of the humerus left sticking out.
 *
 * A body is two skinned meshes sharing one skeleton, split at the waist, so
 * the knife can take one apart without anything being rebuilt.
 */

import * as THREE from "three";
import { COSTUMES } from "./costumes.js";
import { buildKit } from "./kit-costume.js";

/* ═══════════════════════════ the skeleton ═══════════════════════════ */

/*
 * Rest pose, in metres. Faces +Z, so the character's own left is +X. Arms hang
 * in an A-pose, out from the body, which keeps them clear of the ribs while
 * the field is blended — an arm sculpted against the side fuses to it.
 */
const ARM_SPREAD = 0.62; // radians out from vertical
const UPPER = 0.29;
const FORE = 0.265;
const HAND = 0.19;

function armJoints(side) {
  const dx = Math.sin(ARM_SPREAD) * side;
  const dy = -Math.cos(ARM_SPREAD);
  const sh = [0.185 * side, 1.445, -0.012];
  const el = [sh[0] + dx * UPPER, sh[1] + dy * UPPER, sh[2]];
  const wr = [el[0] + dx * FORE, el[1] + dy * FORE, el[2] + 0.004];
  const tip = [wr[0] + dx * HAND, wr[1] + dy * HAND, wr[2] + 0.006];
  return { sh, el, wr, tip, dir: [dx, dy, 0] };
}
const AL = armJoints(1);
const AR = armJoints(-1);

/* name, parent, absolute rest position, tip (for leaf bones) */
const BONE_DEFS = [
  ["root", null, [0, 0, 0]],
  ["hips", "root", [0, 0.975, 0]],
  ["spine", "hips", [0, 1.1, -0.004]],
  ["chest", "spine", [0, 1.28, -0.01]],
  ["neck", "chest", [0, 1.49, -0.014]],
  ["head", "neck", [0, 1.6, -0.004], [0, 1.83, 0.0]],
  ["jaw", "head", [0, 1.646, 0.022], [0, 1.566, 0.1]],
  ["clavL", "chest", [0.03, 1.455, 0.0]],
  ["armL", "clavL", AL.sh],
  ["foreL", "armL", AL.el],
  ["handL", "foreL", AL.wr, AL.tip],
  ["clavR", "chest", [-0.03, 1.455, 0.0]],
  ["armR", "clavR", AR.sh],
  ["foreR", "armR", AR.el],
  ["handR", "foreR", AR.wr, AR.tip],
  ["thighL", "hips", [0.092, 0.945, 0.0]],
  ["shinL", "thighL", [0.101, 0.52, 0.012]],
  ["footL", "shinL", [0.107, 0.088, -0.014], [0.112, 0.03, 0.15]],
  ["thighR", "hips", [-0.092, 0.945, 0.0]],
  ["shinR", "thighR", [-0.101, 0.52, 0.012]],
  ["footR", "shinR", [-0.107, 0.088, -0.014], [-0.112, 0.03, 0.15]],
];
const BONE_INDEX = Object.fromEntries(BONE_DEFS.map((b, i) => [b[0], i]));
const B = BONE_INDEX;
const MAIN_CHILD = {
  root: "hips", hips: "spine", spine: "chest", chest: "neck", neck: "head",
  clavL: "armL", armL: "foreL", foreL: "handL",
  clavR: "armR", armR: "foreR", foreR: "handR",
  thighL: "shinL", shinL: "footL", thighR: "shinR", shinR: "footR",
};

/* Segment each bone covers, for weighting: joint to its main child, or tip. */
const SEGMENTS = BONE_DEFS.map(([name, , at, tip]) => {
  const child = MAIN_CHILD[name];
  const end = tip ?? (child ? BONE_DEFS[B[child]][2] : at);
  return { a: at, b: end };
});
const PARENT = BONE_DEFS.map(([, p]) => (p ? B[p] : -1));
const CHILDREN = BONE_DEFS.map((_, i) => BONE_DEFS.map((d, j) => (PARENT[j] === i ? j : -1)).filter((j) => j >= 0));

/* What each vertex belongs to — read by the shader to decide skin or cloth. */
export const PART = {
  torso: 0, head: 1, neck: 2, armL: 3, armR: 4, handL: 5, handR: 6,
  legL: 7, legR: 8, footL: 9, footR: 10, eye: 11, teeth: 12, ribs: 13, guts: 14, meat: 15,
  stubL: 16, stubR: 17,
};

/* ═══════════════════════════ the sculpt ═══════════════════════════ */

/*
 * A primitive is an ellipsoid (optionally turned), a sphere, or a round cone —
 * a capsule whose two ends may differ in radius. `k` is how softly it blends
 * into what is already there. `sub` carves instead of adding.
 */
const ell = (c, r, bone, part, k = 0.03, rot = null) => ({ t: 0, c, r, bone, part, k, rot });
const rc = (a, b, r1, r2, bone, part, k = 0.02) => ({ t: 1, a, b, r1, r2, bone, part, k });
const carve = (c, r, k = 0.008) => ({ t: 2, c, r, k, sub: true });

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** A rotation turning +Y onto a limb's direction, as a row-major 3×3. */
function rotY(dir) {
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(...dir).normalize(),
  );
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
  const e = m.elements; // column-major
  // world → local is the transpose
  return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]];
}

/**
 * The body plan for one build. `p` shapes it: bulk (overall breadth), belly,
 * gaunt (how wasted the limbs are), muscle, and slender for narrower frames.
 */
function sculpt(p) {
  const bulk = p.bulk ?? 1;
  const belly = p.belly ?? 0;
  const g = 1 - (p.gaunt ?? 0) * 0.28; // limb thickness
  const mus = p.muscle ?? 0;
  const sl = p.slender ?? 0;
  const W = bulk * (1 - sl * 0.1);
  const list = [];

  // ── trunk ──
  list.push(ell([0, 0.965, -0.006], [0.162 * W, 0.11, 0.112 * W], "hips", PART.torso, 0.05));
  list.push(ell([0.066, 0.915, -0.058], [0.082 * W, 0.088, 0.068 * W], "hips", PART.torso, 0.05));
  list.push(ell([-0.066, 0.915, -0.058], [0.082 * W, 0.088, 0.068 * W], "hips", PART.torso, 0.05));
  list.push(ell([0, 1.1, 0.004], [0.138 * W, 0.105, 0.098 * W], "spine", PART.torso, 0.07));
  if (belly > 0) {
    list.push(ell([0, 1.07, 0.04 + belly * 0.04], [0.15 * W * (1 + belly * 0.35), 0.13 + belly * 0.03, 0.1 + belly * 0.1], "spine", PART.torso, 0.08));
  }
  list.push(ell([0, 1.29, -0.008], [0.162 * W * (1 + mus * 0.06), 0.172, 0.112 * W], "chest", PART.torso, 0.07));
  for (const s of [1, -1]) {
    // pectorals, a little proud of the ribcage
    list.push(ell([0.068 * s * W, 1.335, 0.058], [0.082 * W * (1 + mus * 0.15), 0.062, 0.05 + mus * 0.012], "chest", PART.torso, 0.04));
    // lats, so the back tapers to the waist
    list.push(ell([0.115 * s * W, 1.25, -0.03], [0.06 * W, 0.12, 0.07], "chest", PART.torso, 0.05));
  }
  // trapezius and the top of the shoulders
  list.push(ell([0, 1.43, -0.03], [0.148 * W * (1 + mus * 0.08), 0.062, 0.078], "chest", PART.torso, 0.05));
  // the spine running down the back
  list.push(rc([0, 1.44, -0.085], [0, 1.0, -0.085], 0.018, 0.018, "spine", PART.torso, 0.05));

  // ── neck and head ──
  list.push(rc([0, 1.43, -0.016], [0, 1.6, 0.0], 0.06 * g + 0.004, 0.05, "neck", PART.neck, 0.04));
  list.push(ell([0, 1.716, -0.006], [0.082, 0.1, 0.099], "head", PART.head, 0.02)); // cranium
  list.push(ell([0, 1.668, 0.04], [0.066, 0.07, 0.066], "head", PART.head, 0.025)); // face
  list.push(ell([0, 1.722, 0.074], [0.064, 0.022, 0.024], "head", PART.head, 0.015)); // brow ridge
  for (const s of [1, -1]) {
    list.push(ell([0.047 * s, 1.678, 0.068], [0.022, 0.018, 0.022], "head", PART.head, 0.012)); // cheekbone
    list.push(ell([0.083 * s, 1.68, -0.002], [0.011, 0.03, 0.02], "head", PART.head, 0.008)); // ear
  }
  list.push(ell([0, 1.608, 0.052], [0.056, 0.038, 0.056], "jaw", PART.head, 0.02)); // jaw
  list.push(ell([0, 1.585, 0.088], [0.025, 0.02, 0.02], "jaw", PART.head, 0.015)); // chin
  list.push(rc([0, 1.712, 0.098], [0, 1.672, 0.11], 0.009, 0.013, "head", PART.head, 0.01)); // nose
  // the eye sockets and the mouth are cut in
  for (const s of [1, -1]) list.push(carve([0.033 * s, 1.698, 0.093], 0.02, 0.01));
  list.push(carve([0, 1.628, 0.104], 0.02, 0.012));

  // ── arms ──
  for (const [side, A, sfx] of [[1, AL, "L"], [-1, AR, "R"]]) {
    const partA = side > 0 ? PART.armL : PART.armR;
    const partH = side > 0 ? PART.handL : PART.handR;
    const rot = rotY(A.dir.map((v) => -v)); // local +Y runs up the arm
    // deltoid, capping the shoulder
    list.push(ell(add3(A.sh, [0.012 * side, 0.0, 0]), [0.06 * W, 0.074, 0.066], "arm" + sfx, partA, 0.04, rot));
    list.push(rc(A.sh, A.el, 0.05 * g * (1 + mus * 0.12), 0.037 * g, "arm" + sfx, partA, 0.03));
    // biceps and triceps
    list.push(ell(lerp3(A.sh, A.el, 0.5), [0.045 * g * (1 + mus * 0.25), 0.1, 0.05 * g * (1 + mus * 0.2)], "arm" + sfx, partA, 0.03, rot));
    list.push(rc(A.el, A.wr, 0.039 * g, 0.025, "fore" + sfx, partA, 0.025));
    list.push(ell(lerp3(A.el, A.wr, 0.25), [0.041 * g, 0.08, 0.037 * g], "fore" + sfx, partA, 0.03, rot));
    // the palm; the fingers are real geometry, below
    const palm = lerp3(A.wr, A.tip, 0.28);
    list.push(ell(palm, [0.017, 0.05, 0.042], "hand" + sfx, partH, 0.02, rot));
  }

  // ── legs ──
  for (const [side, sfx] of [[1, "L"], [-1, "R"]]) {
    const hip = BONE_DEFS[B["thigh" + sfx]][2];
    const knee = BONE_DEFS[B["shin" + sfx]][2];
    const ankle = BONE_DEFS[B["foot" + sfx]][2];
    const toe = BONE_DEFS[B["foot" + sfx]][3];
    const pl = side > 0 ? PART.legL : PART.legR;
    const pf = side > 0 ? PART.footL : PART.footR;
    list.push(rc(hip, knee, 0.083 * g * bulk ** 0.5, 0.052 * g, "thigh" + sfx, pl, 0.05));
    list.push(ell(lerp3(hip, knee, 0.38), [0.07 * g * bulk ** 0.5, 0.15, 0.072 * g], "thigh" + sfx, pl, 0.04)); // quads
    list.push(ell(knee, [0.05, 0.05, 0.05], "shin" + sfx, pl, 0.03));
    list.push(rc(knee, ankle, 0.05 * g, 0.033, "shin" + sfx, pl, 0.03));
    list.push(ell(add3(lerp3(knee, ankle, 0.3), [0, 0, -0.024]), [0.045 * g, 0.1, 0.045 * g], "shin" + sfx, pl, 0.03)); // calf
    list.push(ell(add3(ankle, [0, -0.035, -0.022]), [0.034, 0.03, 0.04], "foot" + sfx, pf, 0.02)); // heel
    list.push(rc(add3(ankle, [0, -0.03, 0.0]), add3(toe, [0, -0.002, -0.02]), 0.036, 0.028, "foot" + sfx, pf, 0.03));
    list.push(ell(add3(toe, [0, 0, -0.025]), [0.042, 0.022, 0.04], "foot" + sfx, pf, 0.02));
  }
  return list;
}

/* Signed distance of one primitive at (x, y, z). */
function primDist(q, x, y, z) {
  if (q.t === 0 || q.t === 2) {
    let px = x - q.c[0];
    let py = y - q.c[1];
    let pz = z - q.c[2];
    if (q.rot) {
      const m = q.rot;
      const lx = m[0] * px + m[1] * py + m[2] * pz;
      const ly = m[3] * px + m[4] * py + m[5] * pz;
      const lz = m[6] * px + m[7] * py + m[8] * pz;
      px = lx;
      py = ly;
      pz = lz;
    }
    if (q.t === 2) return Math.sqrt(px * px + py * py + pz * pz) - q.r;
    const rx = q.r[0];
    const ry = q.r[1];
    const rz = q.r[2];
    const ax = px / rx;
    const ay = py / ry;
    const az = pz / rz;
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = ax / rx;
    const by = ay / ry;
    const bz = az / rz;
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
  }
  // round cone, after Inigo Quilez
  const bax = q.b[0] - q.a[0];
  const bay = q.b[1] - q.a[1];
  const baz = q.b[2] - q.a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = q.r1 - q.r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pax = x - q.a[0];
  const pay = y - q.a[1];
  const paz = z - q.a[2];
  const yy = pax * bax + pay * bay + paz * baz;
  const zz = yy - l2;
  const xvx = pax * l2 - bax * yy;
  const xvy = pay * l2 - bay * yy;
  const xvz = paz * l2 - baz * yy;
  const x2 = xvx * xvx + xvy * xvy + xvz * xvz;
  const y2 = yy * yy * l2;
  const z2 = zz * zz * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - q.r2;
  if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - q.r1;
  return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - q.r1;
}

/* How far a primitive reaches, for bounding the grid work. */
function primBounds(q) {
  if (q.t === 1) {
    const r = Math.max(q.r1, q.r2);
    return [
      Math.min(q.a[0], q.b[0]) - r, Math.min(q.a[1], q.b[1]) - r, Math.min(q.a[2], q.b[2]) - r,
      Math.max(q.a[0], q.b[0]) + r, Math.max(q.a[1], q.b[1]) + r, Math.max(q.a[2], q.b[2]) + r,
    ];
  }
  const r = q.t === 2 ? q.r : Math.max(...q.r);
  return [q.c[0] - r, q.c[1] - r, q.c[2] - r, q.c[0] + r, q.c[1] + r, q.c[2] + r];
}

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

/* ═══════════════════════════ meshing ═══════════════════════════ */

/**
 * Sample the field and extract a surface. Each primitive only touches the
 * grid cells it can reach, so the cost goes with the body's volume rather than
 * the bounding box's.
 */
function polygonize(prims, h) {
  const x0 = -0.72;
  const y0 = -0.03;
  const z0 = -0.22;
  const nx = Math.ceil(1.44 / h) + 1;
  const ny = Math.ceil(1.9 / h) + 1;
  const nz = Math.ceil(0.56 / h) + 1;
  const sxy = nx * ny;
  const BIG = 1;
  const N = nx * ny * nz;
  const field = new Float32Array(N).fill(BIG);
  // which primitive's surface is nearest each node — that is the bone a
  // vertex there is skinned to, and the part the shader paints it as
  const nearest = new Float32Array(N).fill(BIG);
  const label = new Uint8Array(N).fill(255);

  for (let qi = 0; qi < prims.length; qi++) {
    const q = prims[qi];
    const pad = q.k + h * 2.5;
    const [ax, ay, az, bx, by, bz] = primBounds(q);
    const i0 = Math.max(0, Math.floor((ax - pad - x0) / h));
    const i1 = Math.min(nx - 1, Math.ceil((bx + pad - x0) / h));
    const j0 = Math.max(0, Math.floor((ay - pad - y0) / h));
    const j1 = Math.min(ny - 1, Math.ceil((by + pad - y0) / h));
    const k0 = Math.max(0, Math.floor((az - pad - z0) / h));
    const k1 = Math.min(nz - 1, Math.ceil((bz + pad - z0) / h));
    for (let k = k0; k <= k1; k++) {
      const z = z0 + k * h;
      for (let j = j0; j <= j1; j++) {
        const y = y0 + j * h;
        let idx = i0 + j * nx + k * sxy;
        if (q.sub) {
          for (let i = i0; i <= i1; i++, idx++) field[idx] = smax(field[idx], -primDist(q, x0 + i * h, y, z), q.k);
          continue;
        }
        for (let i = i0; i <= i1; i++, idx++) {
          const d = primDist(q, x0 + i * h, y, z);
          field[idx] = smin(field[idx], d, q.k);
          const ad = d < 0 ? -d : d;
          if (ad < nearest[idx]) {
            nearest[idx] = ad;
            label[idx] = qi;
          }
        }
      }
    }
  }

  // ── surface nets ──
  const vidx = new Int32Array(N).fill(-1);
  const pos = [];
  const owner = [];
  const tris = [];
  const corner = new Int32Array([0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1]);
  const OX = [0, 1, 0, 1, 0, 1, 0, 1];
  const OY = [0, 0, 1, 1, 0, 0, 1, 1];
  const OZ = [0, 0, 0, 0, 1, 1, 1, 1];
  const EA = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3];
  const EB = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      let base = j * nx + k * sxy;
      for (let i = 0; i < nx - 1; i++, base++) {
        // most of the box is far outside anything: a quick test first
        if (field[base] === BIG && field[base + sxy + nx + 1] === BIG) continue;
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const f = field[base + corner[c]];
          v[c] = f;
          if (f < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (let e = 0; e < 12; e++) {
          const a = EA[e];
          const b = EB[e];
          if ((v[a] < 0) === (v[b] < 0)) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += OX[a] + (OX[b] - OX[a]) * t;
          sy += OY[a] + (OY[b] - OY[a]) * t;
          sz += OZ[a] + (OZ[b] - OZ[a]) * t;
          n++;
        }
        vidx[base] = pos.length / 3;
        pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
        // the owner of the corner nearest the surface
        let best = 0;
        let bv = Infinity;
        for (let c = 0; c < 8; c++) {
          const lbl = label[base + corner[c]];
          const av = v[c] < 0 ? -v[c] : v[c];
          if (lbl !== 255 && av < bv) {
            bv = av;
            best = lbl;
          }
        }
        owner.push(best);
      }
    }
  }
  // a quad for every grid edge the surface crosses
  // edges along +x, +y, +z from each node, and the two axes across them
  const STEP = [1, nx, sxy];
  const DU = [nx, sxy, 1];
  const DV = [sxy, 1, nx];
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      let base = 1 + j * nx + k * sxy;
      for (let i = 1; i < nx - 1; i++, base++) {
        if (vidx[base] < 0) continue;
        const inside = field[base] < 0;
        for (let ax = 0; ax < 3; ax++) {
          const step = STEP[ax];
          const du = DU[ax];
          const dv = DV[ax];
          if (inside === field[base + step] < 0) continue;
          // the four cells sharing this edge
          const a = vidx[base];
          const b = vidx[base - du];
          const c = vidx[base - du - dv];
          const d = vidx[base - dv];
          if (a < 0 || b < 0 || c < 0 || d < 0) continue;
          if (inside) tris.push(a, b, c, a, c, d);
          else tris.push(a, c, b, a, d, c);
        }
      }
    }
  }

  const sample = (x, y, z) => {
    const fx = (x - x0) / h;
    const fy = (y - y0) / h;
    const fz = (z - z0) / h;
    const i = Math.min(nx - 2, Math.max(0, Math.floor(fx)));
    const j = Math.min(ny - 2, Math.max(0, Math.floor(fy)));
    const k = Math.min(nz - 2, Math.max(0, Math.floor(fz)));
    const tx = fx - i;
    const ty = fy - j;
    const tz = fz - k;
    const b0 = i + j * nx + k * sxy;
    const c00 = field[b0] * (1 - tx) + field[b0 + 1] * tx;
    const c10 = field[b0 + nx] * (1 - tx) + field[b0 + nx + 1] * tx;
    const c01 = field[b0 + sxy] * (1 - tx) + field[b0 + sxy + 1] * tx;
    const c11 = field[b0 + sxy + nx] * (1 - tx) + field[b0 + sxy + nx + 1] * tx;
    return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
  };

  return { pos, tris, sample, owner };
}

/*
 * Pull the vertices back onto the surface and smooth out the grid's terracing.
 * One pass of Taubin smoothing (shrink then re-inflate, so the body keeps its
 * volume) and a projection along the field's gradient onto the zero set.
 */
function relax(pos, tris, sample, h) {
  const n = pos.length / 3;
  const nbr = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t];
    const b = tris[t + 1];
    const c = tris[t + 2];
    nbr[a].add(b).add(c);
    nbr[b].add(a).add(c);
    nbr[c].add(a).add(b);
  }
  const next = new Float32Array(pos.length);
  const smooth = (lambda) => {
    for (let i = 0; i < n; i++) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      const set = nbr[i];
      for (const j of set) {
        sx += pos[j * 3];
        sy += pos[j * 3 + 1];
        sz += pos[j * 3 + 2];
      }
      const m = set.size || 1;
      next[i * 3] = pos[i * 3] + lambda * (sx / m - pos[i * 3]);
      next[i * 3 + 1] = pos[i * 3 + 1] + lambda * (sy / m - pos[i * 3 + 1]);
      next[i * 3 + 2] = pos[i * 3 + 2] + lambda * (sz / m - pos[i * 3 + 2]);
    }
    for (let i = 0; i < pos.length; i++) pos[i] = next[i];
  };
  const e = h * 0.5;
  const project = () => {
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      const z = pos[i * 3 + 2];
      const d = sample(x, y, z);
      const gx = sample(x + e, y, z) - sample(x - e, y, z);
      const gy = sample(x, y + e, z) - sample(x, y - e, z);
      const gz = sample(x, y, z + e) - sample(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) / (2 * e) || 1;
      const s = d / (gl * gl * 2 * e);
      pos[i * 3] = x - gx * s * 0.9;
      pos[i * 3 + 1] = y - gy * s * 0.9;
      pos[i * 3 + 2] = z - gz * s * 0.9;
    }
  };
  smooth(0.5);
  smooth(-0.53);
  project();
  smooth(0.4);
  project();
}

/* ═══════════════════════════ skinning ═══════════════════════════ */

function segDist(px, py, pz, s) {
  const ax = s.a[0];
  const ay = s.a[1];
  const az = s.a[2];
  const bx = s.b[0] - ax;
  const by = s.b[1] - ay;
  const bz = s.b[2] - az;
  const l2 = bx * bx + by * by + bz * bz;
  let t = l2 > 0 ? ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = px - (ax + bx * t);
  const dy = py - (ay + by * t);
  const dz = pz - (az + bz * t);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Weights from distance to the bones around the one the vertex is sculpted
 * on: that bone, its parent and its children. Limiting the candidates is what
 * stops a thigh taking weight from the other leg it happens to be near.
 */
function weigh(x, y, z, bone, out) {
  const cand = [bone];
  if (PARENT[bone] > 0) cand.push(PARENT[bone]);
  for (const c of CHILDREN[bone]) cand.push(c);
  const w = [];
  for (const b of cand) {
    const d = segDist(x, y, z, SEGMENTS[b]) + 0.012;
    w.push([b, 1 / (d * d * d * d)]);
  }
  /*
   * The jaw is a hinge across the face, not a bone with a reach: everything
   * under the line of the mouth and in front of the ears goes with it, and
   * nothing above.
   */
  const jawI = cand.indexOf(B.jaw);
  if (bone === B.head || bone === B.jaw) {
    const below = THREE.MathUtils.smoothstep(1.632 - y, -0.008, 0.012);
    const front = THREE.MathUtils.smoothstep(z, -0.02, 0.03);
    const jw = below * front;
    out.length = 0;
    out.push([B.head, 1 - jw]);
    if (jw > 0) out.push([B.jaw, jw]);
    if (y < 1.6) {
      const nk = THREE.MathUtils.smoothstep(1.6 - y, 0, 0.03) * (1 - front);
      out[0][1] *= 1 - nk;
      out.push([B.neck, nk]);
    }
    return out;
  }
  if (jawI >= 0) w.splice(jawI, 1);
  w.sort((a, b) => b[1] - a[1]);
  out.length = 0;
  let sum = 0;
  for (let i = 0; i < Math.min(4, w.length); i++) {
    out.push(w[i]);
    sum += w[i][1];
  }
  for (const o of out) o[1] /= sum;
  return out;
}

/* ═══════════════════════════ small parts ═══════════════════════════ */

/*
 * Geometry too fine for the grid, positioned in the rest pose and handed over
 * with the bone it rides on and the part the shader should paint it as.
 */
function details(p) {
  const out = [];
  const put = (geo, m, bone, part) => {
    geo.applyMatrix4(m);
    out.push({ geo, bone, part });
  };
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const S = new THREE.Vector3();
  const P = new THREE.Vector3();

  // eyes, deep in the sockets
  for (const s of [1, -1]) {
    put(new THREE.SphereGeometry(0.0118, 12, 9), M.makeTranslation(0.033 * s, 1.698, 0.0795), B.head, PART.eye);
  }

  // teeth: upper on the skull, lower on the jaw, a little uneven
  for (let i = 0; i < 8; i++) {
    const a = (i / 7 - 0.5) * 1.5;
    for (const [y, bone] of [[1.637, B.head], [1.619, B.jaw]]) {
      if (Math.random() < 0.12) continue; // some are gone
      const geo = new THREE.BoxGeometry(0.0066, 0.008 + Math.random() * 0.004, 0.005);
      P.set(Math.sin(a) * 0.022, y + (Math.random() - 0.5) * 0.002, 0.081 + Math.cos(a) * 0.011);
      Q.setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.3, a, (Math.random() - 0.5) * 0.3));
      put(geo, M.compose(P, Q, S.set(1, 1, 1)), bone, PART.teeth);
    }
  }

  // fingers: four and a thumb, curled into claws
  for (const [side, A, hb] of [[1, AL, B.handL], [-1, AR, B.handR]]) {
    const part = side > 0 ? PART.handL : PART.handR;
    const along = new THREE.Vector3(...A.dir).normalize();
    const across = new THREE.Vector3(0, 0, 1);
    const knuckles = new THREE.Vector3(...lerp3(A.wr, A.tip, 0.5));
    for (let f = 0; f < 4; f++) {
      const off = (f - 1.5) * 0.019;
      const len = [0.07, 0.08, 0.076, 0.062][f] * (p.claws ? 1.1 : 1);
      const start = knuckles.clone().addScaledVector(across, off);
      // a finger is three bones; draw it as two capsules bent at the middle
      const bend = new THREE.Vector3().copy(along).applyAxisAngle(new THREE.Vector3(side, 0, 0).cross(along).normalize(), 0.35);
      const mid = start.clone().addScaledVector(along, len * 0.5);
      const end = mid.clone().addScaledVector(bend, len * 0.5);
      for (const [a, b, r] of [[start, mid, 0.0085], [mid, end, 0.0072]]) {
        const geo = new THREE.CapsuleGeometry(r, a.distanceTo(b), 2, 6);
        Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        P.copy(a).add(b).multiplyScalar(0.5);
        put(geo, M.compose(P, Q, S.set(1, 1, 1)), hb, part);
      }
    }
    // the thumb, off the side of the palm and forward
    const tb = new THREE.Vector3(...lerp3(A.wr, A.tip, 0.18)).add(new THREE.Vector3(0, 0, 0.022));
    const te = tb.clone().addScaledVector(along, 0.05).add(new THREE.Vector3(0, 0, 0.022));
    const geo = new THREE.CapsuleGeometry(0.0095, tb.distanceTo(te), 2, 6);
    Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), te.clone().sub(tb).normalize());
    P.copy(tb).add(te).multiplyScalar(0.5);
    put(geo, M.compose(P, Q, S.set(1, 1, 1)), hb, part);

    // the end of the humerus, hidden inside the elbow until the forearm is gone
    const el = new THREE.Vector3(...A.el);
    const stubEnd = el.clone().addScaledVector(along, 0.075);
    const bone = new THREE.CapsuleGeometry(0.011, el.distanceTo(stubEnd), 2, 6);
    Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
    P.copy(el).add(stubEnd).multiplyScalar(0.5);
    put(bone, M.compose(P, Q, S.set(1, 1, 1)), side > 0 ? B.armL : B.armR, side > 0 ? PART.stubL : PART.stubR);
    const knob = new THREE.SphereGeometry(0.016, 8, 6);
    put(knob, M.makeTranslation(stubEnd.x, stubEnd.y, stubEnd.z), side > 0 ? B.armL : B.armR, side > 0 ? PART.stubL : PART.stubR);
  }

  // ribs, just under the skin on both sides — seen only through a wound
  for (const s of [1, -1]) {
    for (let r = 0; r < 5; r++) {
      const y = 1.36 - r * 0.042;
      const geo = new THREE.TorusGeometry(0.135 - r * 0.004, 0.0065, 4, 14, 1.3);
      Q.setFromEuler(new THREE.Euler(Math.PI / 2 + 0.25, 0, s > 0 ? -0.15 : Math.PI - 1.45));
      P.set(0, y, -0.012);
      S.set(1, 1, 0.78);
      put(geo, M.compose(P, Q, S), B.chest, PART.ribs);
    }
  }

  // guts, coiled behind the belly
  for (let c = 0; c < 5; c++) {
    const geo = new THREE.TorusGeometry(0.03, 0.013, 6, 10);
    P.set((c % 3 - 1) * 0.035, 1.03 + Math.floor(c / 3) * 0.04, 0.045);
    Q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, 0));
    put(geo, M.compose(P, Q, S.set(1, 1, 1)), B.spine, PART.guts);
  }

  // the two faces of a cut through the waist, inside the body until it happens
  for (const [y, bone] of [[1.035, B.spine], [1.025, B.hips]]) {
    const geo = new THREE.CircleGeometry(1, 18);
    geo.rotateX(bone === B.spine ? Math.PI / 2 : -Math.PI / 2);
    put(geo, M.compose(P.set(0, y, 0.0), Q.identity(), S.set(0.118 * (p.bulk ?? 1), 1, 0.08 * (p.bulk ?? 1) + (p.belly ?? 0) * 0.03)), bone, PART.meat);
  }
  return out;
}

/* ═══════════════════════════ assembling a body ═══════════════════════════ */

const LOWER_BONES = new Set([B.root, B.hips, B.thighL, B.shinL, B.footL, B.thighR, B.shinR, B.footR]);

/**
 * Generate one build: two geometries (upper and lower body) in the rest pose,
 * with skin weights, the rest position and the part of every vertex.
 */
function generate(p, h) {
  const prims = sculpt(p);
  const { pos, tris, sample, owner } = polygonize(prims, h);
  relax(pos, tris, sample, h);

  const n = pos.length / 3;
  const verts = []; // { x, y, z, w: [[bone, w]...], part, lt }
  const wtmp = [];
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    // the primitive whose surface this vertex came from
    const best = prims[owner[i]];
    const bone = B[best.bone];
    weigh(x, y, z, bone, wtmp);
    verts.push({ x, y, z, w: wtmp.map((e) => [e[0], e[1]]), part: best.part, lt: limbT(best.part, x, y, z) });
  }

  // the small parts join the same buffers
  const extraTris = [];
  for (const d of details(p)) {
    const g = d.geo.index ? d.geo : d.geo;
    const ip = g.attributes.position;
    const start = verts.length;
    for (let i = 0; i < ip.count; i++) {
      verts.push({
        x: ip.getX(i), y: ip.getY(i), z: ip.getZ(i),
        w: [[d.bone, 1]],
        part: d.part,
        lt: limbT(d.part, ip.getX(i), ip.getY(i), ip.getZ(i)),
      });
    }
    const idx = g.index ? g.index.array : [...Array(ip.count).keys()];
    for (let i = 0; i < idx.length; i++) extraTris.push(start + idx[i]);
    g.dispose();
  }
  const all = tris.concat(extraTris);

  // split at the waist, by which side of it each triangle's weight lies
  const lowerW = (v) => v.w.reduce((s, [b, w]) => s + (LOWER_BONES.has(b) ? w : 0), 0);
  const halves = { upper: [], lower: [] };
  for (let t = 0; t < all.length; t += 3) {
    const a = verts[all[t]];
    const b = verts[all[t + 1]];
    const c = verts[all[t + 2]];
    const low = (lowerW(a) + lowerW(b) + lowerW(c)) / 3;
    (low > 0.5 ? halves.lower : halves.upper).push(all[t], all[t + 1], all[t + 2]);
  }
  return {
    upper: buildHalf(verts, halves.upper, false),
    lower: buildHalf(verts, halves.lower, true),
    verts: n,
  };
}

/** How far along its limb a point is: 0 at the shoulder or hip, 1 at the end. */
function limbT(part, x, y, z) {
  let s = null;
  if (part === PART.armL || part === PART.handL) s = [AL.sh, AL.tip];
  else if (part === PART.armR || part === PART.handR) s = [AR.sh, AR.tip];
  else if (part === PART.legL || part === PART.footL) s = [BONE_DEFS[B.thighL][2], BONE_DEFS[B.footL][2]];
  else if (part === PART.legR || part === PART.footR) s = [BONE_DEFS[B.thighR][2], BONE_DEFS[B.footR][2]];
  if (!s) return 0;
  const [a, b] = s;
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  return Math.max(0, Math.min(1.2, ((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / l2));
}

function buildHalf(verts, tris, lower) {
  const map = new Map();
  const P = [];
  const I = [];
  const W = [];
  const info = [];
  const cutI = [];
  const out = [];
  for (const t of tris) {
    let j = map.get(t);
    if (j === undefined) {
      j = P.length / 3;
      map.set(t, j);
      const v = verts[t];
      P.push(v.x, v.y, v.z);
      const w = v.w.slice(0, 4);
      while (w.length < 4) w.push([0, 0]);
      I.push(w[0][0], w[1][0], w[2][0], w[3][0]);
      W.push(w[0][1], w[1][1], w[2][1], w[3][1]);
      info.push(v.part, v.lt);
      /*
       * Where this vertex's weight goes once the body is in two pieces. A
       * vertex at the waist leans on both sides of the cut; after it, each
       * half may only lean on its own bones, or it stretches back across the
       * gap to the half it left behind.
       */
      const ci = [];
      for (const [b] of w) {
        if (lower) ci.push(LOWER_BONES.has(b) ? b : B.hips);
        else ci.push(LOWER_BONES.has(b) ? B.spine : b);
      }
      cutI.push(...ci);
    }
    out.push(j);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("aRest", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("aInfo", new THREE.Float32BufferAttribute(info, 2));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(I, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(W, 4));
  geo.setIndex(out);
  geo.computeVertexNormals();
  geo.userData.cutSkinIndex = new THREE.Uint16BufferAttribute(cutI, 4);
  return geo;
}

/* Builds are generated once and kept. */
const BUILDS = {
  lean: { bulk: 0.97, gaunt: 0.55 },
  heavy: { bulk: 1.22, belly: 1, gaunt: 0.05 },
  slim: { bulk: 0.9, gaunt: 0.4, slender: 1 },
  brute: { bulk: 1.28, muscle: 1, gaunt: 0, claws: true },
  soldier: { bulk: 1.04, muscle: 0.6, gaunt: 0 },
};
const cache = new Map();
let gridSize = 0.014;

/** Coarser grids mean fewer triangles: set from the graphics quality. */
export function setDetail(quality) {
  const h = [0.019, 0.016, 0.014, 0.012][quality] ?? 0.014;
  if (h !== gridSize) {
    gridSize = h;
    for (const g of cache.values()) {
      g.upper.dispose();
      g.lower.dispose();
    }
    cache.clear();
  }
}

export function buildGeometry(build) {
  const key = `${build}:${gridSize}`;
  let g = cache.get(key);
  if (!g) {
    g = generate(BUILDS[build] ?? BUILDS.lean, gridSize);
    cache.set(key, g);
  }
  return g;
}

/** Generate the builds ahead of time, one per call, so no spawn waits on one. */
export function warm(builds = ["lean", "heavy", "slim", "brute", "soldier"]) {
  for (const b of builds) {
    if (!cache.has(`${b}:${gridSize}`)) {
      buildGeometry(b);
      return false;
    }
  }
  return true;
}

/* ═══════════════════════════ the skin shader ═══════════════════════════ */

const NOISE = /* glsl */ `
float hhash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hhash(i), hhash(i + vec3(1,0,0)), f.x),
                 mix(hhash(i + vec3(0,1,0)), hhash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hhash(i + vec3(0,0,1)), hhash(i + vec3(1,0,1)), f.x),
                 mix(hhash(i + vec3(0,1,1)), hhash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.07 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
  return s / 0.875;
}
float bayer4(vec2 c) {
  vec2 p = mod(floor(c), 4.0);
  float i = p.x + p.y * 4.0;
  // 4×4 ordered dither, spelled out because GLSL ES 3 has no const arrays of this kind on every driver
  float m = 0.0;
  if (i < 0.5) m = 0.0; else if (i < 1.5) m = 8.0; else if (i < 2.5) m = 2.0; else if (i < 3.5) m = 10.0;
  else if (i < 4.5) m = 12.0; else if (i < 5.5) m = 4.0; else if (i < 6.5) m = 14.0; else if (i < 7.5) m = 6.0;
  else if (i < 8.5) m = 3.0; else if (i < 9.5) m = 11.0; else if (i < 10.5) m = 1.0; else if (i < 11.5) m = 9.0;
  else if (i < 12.5) m = 15.0; else if (i < 13.5) m = 7.0; else if (i < 14.5) m = 13.0; else m = 5.0;
  return (m + 0.5) / 16.0;
}
`;

const FRAG_HEAD = /* glsl */ `
uniform vec3 uSkin;
uniform vec3 uShirt;
uniform vec3 uPants;
uniform vec3 uShoe;
uniform vec3 uGlove;
uniform vec4 uHair;    // colour, and how much of it is left
uniform vec4 uCloth;   // shirt hem height, sleeve length, trouser length, shoes on
uniform vec4 uWound;   // ribs side, arm missing side, scalped, gut
uniform vec4 uLook;    // zombie (0 or 1), seed, tear, blood
uniform vec3 uEye;
uniform vec3 uIris;
uniform float uFlash;
uniform vec3 uShock;   // the crackle of a body held in the Wind Cannon's beam
uniform float uOpacity;
uniform float uLegs;    // 1 once a blast has taken the legs off at the thigh
varying vec3 vRest;
flat varying float vPart;
varying float vLt;
${NOISE}
vec3 hPerturb(vec3 pos, vec3 n, float h, float scale, float fd) {
  vec3 sx = dFdx(pos);
  vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec2 dh = vec2(dFdx(h), dFdy(h)) * scale;
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - g);
}
float isPart(float p, float id) { return step(abs(p - id), 0.1); }
`;

/*
 * Everything about the surface, worked out once at the top of main() so the
 * later hooks — colour, roughness, normal, emission — can read the results.
 *
 * Part ids: 0 torso, 1 head, 2 neck, 3/4 arm L/R, 5/6 hand L/R, 7/8 leg L/R,
 * 9/10 foot L/R, 11 eye, 12 teeth, 13 ribs, 14 guts, 15 the cut, 16/17 the
 * bone left when the left/right forearm is gone.
 */
const FRAG_MAIN = /* glsl */ `
  vec3 P = vRest;
  float part = vPart;
  float lt = vLt;
  float zomb = uLook.x;
  float seed = uLook.y;
  vec3 sp = P + vec3(seed * 3.7, seed * 1.3, seed * 2.1);

  if (uOpacity < 0.999 && bayer4(gl_FragCoord.xy) > uOpacity) discard;

  // what is under the skin only exists where a wound has opened onto it
  if (isPart(part, 13.0) > 0.5 && (abs(uWound.x) < 0.5 || P.x * uWound.x < 0.0)) discard;
  if (isPart(part, 14.0) > 0.5 && uWound.w < 0.5) discard;
  if (isPart(part, 16.0) > 0.5 && uWound.y < 0.5) discard;
  if (isPart(part, 17.0) > 0.5 && uWound.y > -0.5) discard;

  float isArmL = isPart(part, 3.0) + isPart(part, 5.0);
  float isArmR = isPart(part, 4.0) + isPart(part, 6.0);
  float tear = vnoise(sp * 14.0);

  // ── wounds are holes ──
  float rim = 0.0;
  if (part < 10.5) {
    if ((uWound.y > 0.5 && isArmL > 0.5) || (uWound.y < -0.5 && isArmR > 0.5)) {
      float cut = 0.555 + (tear - 0.5) * 0.06;
      if (lt > cut) discard;
      rim = max(rim, smoothstep(cut - 0.1, cut, lt));
    }
    // legs blown off: both go at mid-thigh, ragged, the stump edged in blood
    if (uLegs > 0.5 && part > 6.5) {
      float cut = 0.26 + (tear - 0.5) * 0.07;
      if (lt > cut) discard;
      rim = max(rim, smoothstep(cut - 0.09, cut, lt));
    }
    if (abs(uWound.x) > 0.5 && part < 0.5) {
      vec3 c = vec3(0.118 * uWound.x, 1.27, 0.055);
      float e = length((P - c) / vec3(0.05, 0.07, 0.075)) + (tear - 0.5) * 0.45;
      if (e < 1.0) discard;
      rim = max(rim, 1.0 - smoothstep(1.0, 1.6, e));
    }
    if (uWound.w > 0.5 && part < 0.5) {
      vec3 c = vec3(0.02, 1.06, 0.12);
      float e = length((P - c) / vec3(0.065, 0.05, 0.09)) + (tear - 0.5) * 0.4;
      if (e < 1.0) discard;
      rim = max(rim, 1.0 - smoothstep(1.0, 1.7, e));
    }
  }

  vec3 zCol = vec3(1.0);
  float zRough = 0.8;
  float zBump = 0.0;
  float zBumpK = 0.0;
  vec3 zEmit = vec3(0.0);

  if (!gl_FrontFacing) {
    // the inside of the body, seen through every wound and the cut — dark,
    // because almost no light gets in there
    float m = fbm3(sp * 22.0);
    zCol = mix(vec3(0.05, 0.004, 0.005), vec3(0.17, 0.02, 0.02), m);
    zRough = 0.32;
    zBump = m;
    zBumpK = 0.003;
  } else if (isPart(part, 15.0) > 0.5) {
    // the face of the cut: meat, with the spine showing pale in the middle
    float m = fbm3(sp * 26.0);
    zCol = mix(vec3(0.18, 0.015, 0.015), vec3(0.42, 0.07, 0.06), m);
    float spine = 1.0 - smoothstep(0.012, 0.02, length(P.xz - vec2(0.0, -0.07)));
    zCol = mix(zCol, vec3(0.62, 0.55, 0.45), spine);
    zRough = 0.22;
    zBump = m;
    zBumpK = 0.004;
  } else if (isPart(part, 14.0) > 0.5) {
    float m = fbm3(sp * 30.0);
    zCol = mix(vec3(0.26, 0.06, 0.06), vec3(0.5, 0.17, 0.15), m);
    zRough = 0.18;
    zBump = m;
    zBumpK = 0.003;
  } else if (part > 12.5) {
    // bone: ribs, the stub of a humerus
    float m = fbm3(sp * 40.0);
    zCol = mix(vec3(0.5, 0.44, 0.34), vec3(0.7, 0.64, 0.52), m);
    zCol = mix(zCol, vec3(0.22, 0.02, 0.02), smoothstep(0.5, 0.8, vnoise(sp * 60.0)) * 0.85);
    zRough = 0.45;
    zBump = m;
    zBumpK = 0.0015;
  } else if (isPart(part, 12.0) > 0.5) {
    float m = vnoise(sp * 300.0);
    zCol = mix(vec3(0.5, 0.45, 0.33), vec3(0.24, 0.18, 0.09), m * zomb);
    zRough = 0.35;
  } else if (isPart(part, 11.0) > 0.5) {
    // an eye: clouded over on the dead, with whatever light is left in the iris
    vec3 ec = vec3(sign(P.x) * 0.033, 1.698, 0.083);
    vec3 ed = normalize(P - ec);
    float iris = smoothstep(0.84, 0.9, ed.z);
    float pupil = smoothstep(0.955, 0.97, ed.z) * (1.0 - zomb * 0.7);
    vec3 sclera = mix(vec3(0.62, 0.6, 0.52), vec3(0.42, 0.08, 0.06), smoothstep(0.55, 0.85, vnoise(sp * 300.0)) * zomb * 0.7);
    sclera = mix(sclera, sclera * vec3(0.85, 0.82, 0.6), zomb);
    zCol = mix(sclera, uIris, iris);
    zCol = mix(zCol, vec3(0.01), pupil);
    zRough = 0.06;
    zEmit = uEye * iris;
  } else {
    // ── skin, unless something is covering it ──
    float mott = fbm3(sp * 9.0);
    float fine = vnoise(sp * 80.0);
    vec3 skin = uSkin * (0.8 + 0.4 * mott);
    float h = fine * 0.35;
    if (zomb > 0.5) {
      // blotched, bruised and rotting
      float yel = smoothstep(0.5, 0.75, fbm3(sp * 4.0 + 3.0));
      skin = mix(skin, skin * vec3(1.08, 1.0, 0.7), yel * 0.6);
      float bruise = smoothstep(0.56, 0.8, fbm3(sp * 3.5 + 11.0));
      skin = mix(skin, vec3(0.2, 0.14, 0.17), bruise * 0.6);
      float rot = smoothstep(0.66, 0.8, fbm3(sp * 6.0 + 5.0));
      skin = mix(skin, vec3(0.1, 0.075, 0.045), rot * 0.85);
      zRough = mix(0.74, 0.34, rot);
      // veins, in patches, dark under the surface
      float vmask = smoothstep(0.52, 0.72, fbm3(sp * 2.6 + 31.0));
      float v1 = 1.0 - smoothstep(0.0, 0.03, abs(vnoise(sp * vec3(26.0, 14.0, 26.0)) - 0.5));
      float v2 = 1.0 - smoothstep(0.0, 0.025, abs(vnoise(sp * vec3(52.0, 30.0, 52.0) + 7.0) - 0.5));
      float vein = max(v1, v2 * 0.7) * vmask;
      skin = mix(skin, vec3(0.16, 0.11, 0.19) * (0.6 + 0.4 * mott), vein * 0.5);
      h += vein * 0.5 + rot * 0.5 + bruise * 0.2;
      if (isPart(part, 1.0) > 0.5) {
        // sunken and dark round the eyes, and the lips gone dark
        float eyeD = min(length(P - vec3(0.033, 1.698, 0.088)), length(P - vec3(-0.033, 1.698, 0.088)));
        skin *= mix(0.3, 1.0, smoothstep(0.012, 0.042, eyeD));
        float mouthD = length((P - vec3(0.0, 1.628, 0.1)) / vec3(1.0, 1.4, 1.0));
        skin = mix(vec3(0.16, 0.05, 0.05), skin, smoothstep(0.018, 0.034, mouthD));
        // the nose going first
        float noseD = length(P - vec3(0.0, 1.676, 0.112));
        skin *= mix(0.45, 1.0, smoothstep(0.008, 0.024, noseD));
      }
      // the fingertips and toes go black first; feet are filthy
      if (isArmL + isArmR > 0.5 && lt > 0.8) skin *= mix(1.0, 0.35, smoothstep(0.8, 0.95, lt));
      if (part > 6.5 && part < 10.5 && (part > 8.5 || lt > 0.78)) skin = mix(skin * 0.5, vec3(0.1, 0.08, 0.05), 0.4);
    } else {
      zRough = 0.58;
      h = fine * 0.12;
    }

    // ── hair: what is left of it ──
    if (isPart(part, 1.0) > 0.5 && uHair.a > 0.0) {
      float hl = 1.742 - (0.08 - clamp(P.z, -0.1, 0.08)) * 0.55 + (tear - 0.5) * 0.012;
      float tuft = smoothstep(1.0 - uHair.a - 0.12, 1.0 - uHair.a + 0.12, fbm3(sp * 4.0 + 17.0));
      float onScalp = smoothstep(hl, hl + 0.006, P.y);
      float hair = onScalp * tuft;
      float ang = atan(P.x, P.z);
      float strand = vnoise(vec3(ang * 70.0, P.y * 30.0, seed));
      float strand2 = vnoise(vec3(ang * 160.0, P.y * 60.0, seed + 3.0));
      vec3 hcol = uHair.rgb * (0.3 + 0.6 * strand * (0.6 + 0.4 * strand2)) * (1.0 - 0.4 * zomb);
      skin = mix(skin, hcol, hair);
      zRough = mix(zRough, 0.82, hair);
      h = mix(h, strand * 0.7 + strand2 * 0.3, hair);
    }

    // ── clothes ──
    float shirt = 0.0, pants = 0.0, shoe = 0.0, glove = 0.0;
    float hem = uCloth.x + (tear - 0.5) * 0.07;
    if (part < 0.5) {
      if (P.y > hem && P.y < 1.475 + (tear - 0.5) * 0.02) shirt = 1.0;
      if (P.y < 1.02 + (tear - 0.5) * 0.025 * zomb) pants = 1.0;
    }
    if (isPart(part, 2.0) > 0.5 && P.y < 1.46 && P.y > hem) shirt = 1.0;
    if ((isPart(part, 3.0) + isPart(part, 4.0)) > 0.5 && lt < uCloth.y + (tear - 0.5) * 0.14 * zomb) shirt = 1.0;
    if ((isPart(part, 7.0) + isPart(part, 8.0)) > 0.5 && lt < uCloth.z + (tear - 0.5) * 0.14 * zomb) pants = 1.0;
    if ((isPart(part, 9.0) + isPart(part, 10.0)) > 0.5 && uCloth.w > 0.5) shoe = 1.0;
    if ((isPart(part, 7.0) + isPart(part, 8.0)) > 0.5 && uCloth.w > 0.5 && lt > 0.93) shoe = 1.0;
    if ((isPart(part, 5.0) + isPart(part, 6.0)) > 0.5 && uGlove.r >= 0.0 && zomb < 0.5) glove = 1.0;

    // holes worn and torn through the cloth, frayed at the edges
    float holes = fbm3(sp * 5.5 + 7.0);
    float holeT = 0.78 - uLook.z * 0.2;
    float hole = smoothstep(holeT, holeT + 0.02, holes) * zomb;
    float fray = smoothstep(holeT - 0.05, holeT, holes) * (1.0 - hole) * zomb;
    float clothed = max(shirt, pants) * (1.0 - hole);

    vec3 cloth = shirt > 0.5 ? uShirt : uPants;
    float weave = vnoise(sp * 260.0);
    float folds = fbm3(sp * vec3(7.0, 2.5, 7.0) + 2.0);
    vec3 fab = cloth * (0.72 + 0.22 * weave + 0.3 * folds);
    // grime: worse low down and round the holes
    float grime = fbm3(sp * 4.0 + 1.0) * zomb;
    fab = mix(fab, fab * vec3(0.42, 0.37, 0.3), grime * 0.75 + fray * 0.7);
    fab = mix(fab, vec3(0.08, 0.06, 0.04), smoothstep(0.75, 0.25, P.y) * 0.5 * zomb);

    zCol = mix(skin, fab, clothed);
    zRough = mix(zRough, 0.93, clothed);
    h = mix(h, weave * 0.25 + folds * 0.9, clothed);

    if (shoe > 0.5) {
      zCol = uShoe * (0.75 + 0.3 * fine);
      zRough = 0.55;
      h = fine * 0.2;
    }
    if (glove > 0.5) {
      zCol = uGlove * (0.8 + 0.3 * fine);
      zRough = 0.7;
    }

    // ── blood ──
    float blood = 0.0;
    if (zomb > 0.5) {
      // runs down the chin, the throat and the front, in separate streams
      float run1 = vnoise(vec3(P.x * 70.0, P.y * 5.0 + seed, P.z * 70.0));
      float run2 = vnoise(vec3(P.x * 20.0, P.y * 1.5, P.z * 20.0) + seed + 4.0);
      float front = smoothstep(0.0, 0.06, P.z);
      float underMouth = smoothstep(1.64, 1.58, P.y) * smoothstep(0.95, 1.3, P.y);
      blood = max(blood, smoothstep(0.62, 0.8, run1) * smoothstep(0.45, 0.62, run2) * front * underMouth * (0.4 + uLook.w));
      // round the mouth itself
      if (isPart(part, 1.0) > 0.5) blood = max(blood, (1.0 - smoothstep(0.02, 0.055, length(P - vec3(0.0, 1.622, 0.1)))) * 0.95);
      // old stains and spatter
      blood = max(blood, smoothstep(0.72, 0.86, fbm3(sp * 7.0 + 21.0)) * uLook.w);
      // the hands are what they eat with
      if (isArmL + isArmR > 0.5 && lt > 0.7) blood = max(blood, smoothstep(0.4, 0.62, vnoise(sp * 18.0)) * 0.9);
    }
    blood = max(blood, rim);
    // dried blood is nearly black; fresh is a deep red, and wet
    vec3 bCol = mix(vec3(0.06, 0.004, 0.004), vec3(0.25, 0.015, 0.012), vnoise(sp * 50.0) * (0.4 + rim * 0.6));
    zCol = mix(zCol, bCol, clamp(blood, 0.0, 1.0));
    zRough = mix(zRough, mix(0.5, 0.18, rim), blood);
    zBump = h;
    zBumpK = mix(0.0011, 0.0016, clothed);
  }
  zEmit += vec3(uFlash * 0.85, uFlash * 0.04, 0.0);
  // energy crawling over it in veins, brightest where the noise ridges
  if (uShock.b > 0.0) {
    float crawl = 1.0 - abs(vnoise(sp * 34.0) * 2.0 - 1.0);
    zEmit += uShock * (0.25 + 1.1 * pow(crawl, 6.0));
  }
`;

function makeMaterial() {
  const uniforms = {
    uSkin: { value: new THREE.Color(0x8a9a78) },
    uShirt: { value: new THREE.Color(0xa69b85) },
    uPants: { value: new THREE.Color(0x3d342a) },
    uShoe: { value: new THREE.Color(0x221d18) },
    uGlove: { value: new THREE.Color(-1, -1, -1) },
    uHair: { value: new THREE.Vector4(0.1, 0.08, 0.06, 0) },
    uIris: { value: new THREE.Color(0.3, 0.2, 0.1) },
    uCloth: { value: new THREE.Vector4(1.03, 0.4, 0.8, 0) },
    uWound: { value: new THREE.Vector4(0, 0, 0, 0) },
    uLook: { value: new THREE.Vector4(1, 0, 0.5, 0.5) },
    uEye: { value: new THREE.Color(0, 0, 0) },
    uFlash: { value: 0 },
    uShock: { value: new THREE.Color(0, 0, 0) },
    uOpacity: { value: 1 },
    uLegs: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7, metalness: 0 });
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec3 aRest;\nattribute vec2 aInfo;\nvarying vec3 vRest;\nflat varying float vPart;\nvarying float vLt;",
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = aRest;\nvPart = aInfo.x;\nvLt = aInfo.y;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FRAG_HEAD)
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + FRAG_MAIN)
      .replace("#include <map_fragment>", "diffuseColor.rgb = zCol;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = zRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = 0.0;")
      .replace(
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\nif (zBumpK > 0.0) normal = hPerturb(-vViewPosition, normal, zBump, zBumpK, faceDirection);",
      )
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += zEmit;");
  };
  mat.customProgramCacheKey = () => "humanoid-v4";
  return mat;
}

/* ═══════════════════════════ a character ═══════════════════════════ */

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();

/*
 * A contact shadow: a soft dark pool under the feet. The shadow map gives a
 * body its cast shadow, and the ambient occlusion pass darkens where it meets
 * the ground on the higher settings — but without either, a figure floats.
 */
let blobTex = null;
function blobTexture() {
  if (blobTex) return blobTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size * 2 - 1;
      const dy = (y + 0.5) / size * 2 - 1;
      const r = Math.sqrt(dx * dx + dy * dy);
      const a = Math.max(0, 1 - r);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
      data[i + 3] = Math.round(255 * a * a * 0.85);
    }
  }
  blobTex = new THREE.DataTexture(data, size, size);
  blobTex.needsUpdate = true;
  return blobTex;
}
const BLOB_GEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let blobMat = null;

/** Hit volumes, carried on bones and never drawn. */
const HITBOX_MAT = new THREE.MeshBasicMaterial({ visible: false });
const HB_HEAD = new THREE.SphereGeometry(0.125, 8, 6);
const HB_CHEST = new THREE.BoxGeometry(0.44, 0.4, 0.3);
const HB_PELVIS = new THREE.BoxGeometry(0.38, 0.26, 0.28);
const HB_THIGH = new THREE.BoxGeometry(0.17, 0.44, 0.18);
const HB_SHIN = new THREE.BoxGeometry(0.13, 0.42, 0.14);

/* ═══════════════════════ Super Low: the old block zombie ═══════════════════════ */

/*
 * The zombie the game had before the sculpted bodies: boxes, balls and
 * tapered limbs, flat-lit, with glowing eyes and torn clothes — the same
 * pieces, at the same sizes, as the original `buildZombie`. Built on this
 * file's skeleton so `anim.js` moves it exactly as it moves the sculpted
 * ones, and given the same rig, so hitboxes, the knife's cut, the crawl and
 * every uniform the game sets all work. About fifteen hundred triangles,
 * where a sculpted body is fifteen to forty thousand.
 *
 * Every piece is rigid on one bone, so the two halves need no re-weighting
 * when the body is cut: a piece on a lower bone is in the lower half.
 */
const BLOCK_LOOK = {
  finisher: { skin: 0x6f7a68, shirt: 0x14161a, pants: 0x0d0f12 },
  fat: { skin: 0x8aa06b, shirt: 0x9a8f6a, pants: 0x4a4030 },
  bigdude: { skin: 0x6f8f5c, shirt: 0x5a4a3a, pants: 0x33291f },
  reviver: { skin: 0x93a173, shirt: 0x6a3f5a, pants: 0x38243a },
  marksman: { skin: 0x74855f, shirt: 0x3f4a34, pants: 0x2e3626 },
  hopper: { skin: 0x7f9b63, shirt: 0x4a5a3a, pants: 0x2f3a26 },
};
const BLOCK_TONES = [0x7f9b63, 0x8aa06b, 0x6f8f5c, 0x93a173];
const BLOCK_SHIRTS = [0xcfc3a4, 0xbdb191, 0xd6cdb2, 0xc2b79b];
const BLOCK_PANTS = [0x4a3b2e, 0x554438, 0x3f342a];
const BLOCK = { blood: 0x6e1a16, dark: 0x141a10, teeth: 0xd8d2bc, bone: 0xbdb49a, eye: 0xfff4c0 };

const UNIT = {
  box: new THREE.BoxGeometry(1, 1, 1),
  ball: new THREE.SphereGeometry(0.5, 10, 7),
  limb: new THREE.CylinderGeometry(0.42, 0.5, 1, 7),
};

/* Rotting skin, drawn once: mottling, dark patches and veins on white, so the colour shows through. */
let rotTex = null;
function rotTexture() {
  if (rotTex) return rotTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  x.fillStyle = "#fff";
  x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(${(90 + Math.random() * 90) | 0},${(100 + Math.random() * 70) | 0},70,${0.05 + Math.random() * 0.12})`;
    x.beginPath();
    x.arc(Math.random() * 128, Math.random() * 128, 3 + Math.random() * 13, 0, 7);
    x.fill();
  }
  for (let i = 0; i < 26; i++) {
    x.fillStyle = `rgba(60,50,35,${0.16 + Math.random() * 0.2})`;
    x.beginPath();
    x.arc(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 7, 0, 7);
    x.fill();
  }
  x.strokeStyle = "rgba(70,60,80,0.3)";
  for (let i = 0; i < 22; i++) {
    let px = Math.random() * 128;
    let py = Math.random() * 128;
    x.lineWidth = 0.4 + Math.random() * 0.8;
    x.beginPath();
    x.moveTo(px, py);
    for (let k = 0; k < 4; k++) {
      px += (Math.random() - 0.5) * 22;
      py += (Math.random() - 0.5) * 22;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  rotTex = new THREE.CanvasTexture(c);
  rotTex.colorSpace = THREE.SRGBColorSpace;
  rotTex.wrapS = rotTex.wrapT = THREE.RepeatWrapping;
  return rotTex;
}

const _bm = new THREE.Matrix4();
const _bq = new THREE.Quaternion();
const _bp = new THREE.Vector3();
const _bs = new THREE.Vector3();
const _bd = new THREE.Vector3();
const _bc = new THREE.Color();
const Y_UP = new THREE.Vector3(0, 1, 0);

function buildBlocky(opts = {}) {
  const kind = opts.kind;
  const special = BLOCK_LOOK[kind];
  const pickB = (a) => a[(Math.random() * a.length) | 0];
  const skin = special?.skin ?? pickB(BLOCK_TONES);
  const shirt = special?.shirt ?? pickB(BLOCK_SHIRTS);
  const pants = special?.pants ?? pickB(BLOCK_PANTS);

  const halves = { upper: [], lower: [] };
  /** One piece: a unit shape, placed by a matrix, rigid on one bone. */
  const put = (shape, matrix, bone, colour, extra = {}) => {
    const b = B[bone];
    (LOWER_BONES.has(b) ? halves.lower : halves.upper).push({ shape, matrix: matrix.clone(), bone: b, colour, leg: extra.leg ?? 0, emit: extra.emit ?? 0 });
  };
  /** A piece at a point, axis-aligned. */
  const at = (shape, c, size, bone, colour, extra) => {
    _bm.compose(_bp.set(c[0], c[1], c[2]), _bq.identity(), _bs.set(size[0], size[1], size[2]));
    put(shape, _bm, bone, colour, extra);
  };
  /** A piece stretched from a to b, `w` across and `d` deep. */
  const seg = (shape, a, b, w, d, bone, colour, extra) => {
    _bd.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = _bd.length();
    _bq.setFromUnitVectors(Y_UP, _bd.normalize());
    _bm.compose(_bp.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _bq, _bs.set(w, len, d));
    put(shape, _bm, bone, colour, extra);
  };
  const lerpP = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const J = (name) => BONE_DEFS[B[name]][2];

  // ── legs: trousers to mid-shin, then bare green and bare feet ──
  for (const s of ["L", "R"]) {
    const hip = J("thigh" + s);
    const knee = J("shin" + s);
    const ankle = J("foot" + s);
    const toe = BONE_DEFS[B["foot" + s]][3];
    at("ball", hip, [0.28, 0.26, 0.28], "thigh" + s, pants);
    seg("limb", hip, knee, 0.27, 0.29, "thigh" + s, pants);
    at("ball", knee, [0.23, 0.2, 0.23], "shin" + s, pants, { leg: 1 });
    const hem = lerpP(knee, ankle, 0.5);
    seg("limb", knee, hem, 0.22, 0.24, "shin" + s, pants, { leg: 1 });
    at("box", hem, [0.23, 0.07, 0.25], "shin" + s, pants, { leg: 1 }); // the torn hem
    seg("limb", hem, lerpP(knee, ankle, 0.95), 0.2, 0.21, "shin" + s, skin, { leg: 1 }); // bare shin
    at("box", [ankle[0], 0.05, (ankle[2] + toe[2]) / 2], [0.2, 0.1, 0.32], "foot" + s, skin, { leg: 1 });
    at("box", [toe[0], 0.04, toe[2] + 0.04], [0.18, 0.05, 0.07], "foot" + s, skin, { leg: 1 }); // toes
  }

  // ── the body, from the hips up ──
  at("box", [0, 0.93, 0], [0.46, 0.2, 0.3], "hips", pants);
  at("box", [0, 0.95, 0], [0.5, 0.12, 0.3], "spine", skin); // the exposed midriff
  at("box", [0, 0.99, 0], [0.64, 0.09, 0.37], "spine", shirt); // torn hem
  at("box", [-0.2, 0.93, 0], [0.18, 0.1, 0.37], "spine", shirt);
  at("box", [0.18, 0.92, 0], [0.16, 0.08, 0.37], "spine", shirt);
  at("box", [0, 1.1, 0], [0.58, 0.24, 0.34], "spine", shirt);
  at("box", [0, 1.32, 0], [0.62, 0.3, 0.36], "chest", shirt);
  at("box", [0, 1.44, 0], [0.68, 0.13, 0.37], "chest", shirt); // shoulders
  at("box", [0, 1.53, 0], [0.2, 0.12, 0.2], "neck", skin);
  // bloodstains down the front
  at("box", [-0.13, 1.3, 0.185], [0.16, 0.13, 0.02], "chest", BLOCK.blood);
  at("box", [0.16, 1.12, 0.175], [0.11, 0.09, 0.02], "spine", BLOCK.blood);
  at("box", [0.1, 1.42, 0.19], [0.13, 0.1, 0.02], "chest", BLOCK.blood);

  // ── the head: sockets, glowing eyes, an open mouth and a hanging jaw ──
  at("ball", [0, 1.71, 0.01], [0.36, 0.4, 0.35], "head", skin);
  at("box", [0, 1.775, 0.16], [0.33, 0.065, 0.06], "head", skin); // brow ridge
  for (const sx of [-1, 1]) {
    at("box", [0.087 * sx, 1.73, 0.16], [0.1, 0.09, 0.05], "head", BLOCK.dark);
    at("box", [0.087 * sx, 1.73, 0.182], [0.06, 0.055, 0.03], "head", BLOCK.eye, { emit: 1 });
  }
  at("box", [0, 1.635, 0.15], [0.19, 0.12, 0.05], "head", BLOCK.dark); // open mouth
  at("box", [0, 1.685, 0.165], [0.17, 0.025, 0.03], "head", BLOCK.teeth);
  at("box", [0, 1.6, 0.11], [0.22, 0.09, 0.17], "jaw", skin); // the hanging jaw
  at("box", [0, 1.617, 0.165], [0.17, 0.025, 0.03], "jaw", BLOCK.teeth);

  // ── one wound each for the ordinary dead; the specials are left whole ──
  const hurt = special ? -1 : Math.floor(Math.random() * 5);
  const lostArm = hurt === 1 ? (Math.random() < 0.5 ? "L" : "R") : null;

  // ── arms ──
  for (const s of ["L", "R"]) {
    const A = s === "L" ? AL : AR;
    at("ball", A.sh, [0.2, 0.19, 0.2], "arm" + s, shirt);
    seg("box", A.sh, lerpP(A.sh, A.el, 0.32), 0.19, 0.19, "arm" + s, shirt); // torn sleeve
    seg("limb", A.sh, A.el, 0.17, 0.17, "arm" + s, skin);
    if (lostArm === s) {
      // gone below the elbow, the bone left sticking out
      at("box", A.el, [0.16, 0.06, 0.16], "fore" + s, BLOCK.blood);
      seg("limb", A.el, lerpP(A.el, A.wr, 0.45), 0.06, 0.06, "fore" + s, BLOCK.bone);
      continue;
    }
    at("ball", A.el, [0.15, 0.14, 0.15], "fore" + s, skin);
    seg("limb", A.el, A.wr, 0.15, 0.15, "fore" + s, skin);
    seg("box", A.wr, lerpP(A.wr, A.tip, 0.55), 0.15, 0.1, "hand" + s, skin); // palm
    seg("box", lerpP(A.wr, A.tip, 0.5), A.tip, 0.13, 0.05, "hand" + s, skin); // fingers
  }

  if (hurt === 0) {
    // ribs through a hole in the side
    const sd = Math.random() < 0.5 ? -1 : 1;
    at("box", [0.16 * sd, 1.26, 0.18], [0.2, 0.24, 0.03], "chest", BLOCK.blood);
    for (let r = 0; r < 3; r++) at("box", [0.16 * sd, 1.18 + r * 0.07, 0.196], [0.17, 0.028, 0.02], "chest", BLOCK.bone);
  } else if (hurt === 2) {
    // scalped, skull showing above the brow
    at("box", [0, 1.86, 0], [0.3, 0.12, 0.28], "head", BLOCK.bone);
    at("box", [0, 1.8, 0.14], [0.24, 0.04, 0.06], "head", BLOCK.blood);
  } else if (hurt === 3) {
    // a gut wound, and what has run down from it
    at("box", [0.04, 1.04, 0.18], [0.22, 0.18, 0.03], "spine", BLOCK.blood);
    at("box", [0.04, 0.89, 0.17], [0.09, 0.3, 0.02], "hips", BLOCK.blood);
  }

  const build = (list) => {
    let nv = 0;
    let ni = 0;
    for (const p of list) {
      const g = UNIT[p.shape];
      nv += g.attributes.position.count;
      ni += g.index.count;
    }
    const P = new Float32Array(nv * 3);
    const N = new Float32Array(nv * 3);
    const U = new Float32Array(nv * 2);
    const C = new Float32Array(nv * 3);
    const SI = new Uint16Array(nv * 4);
    const SW = new Float32Array(nv * 4);
    const LEG = new Float32Array(nv);
    const EM = new Float32Array(nv);
    const I = new Uint32Array(ni);
    let v = 0;
    let i = 0;
    const nm = new THREE.Matrix3();
    const tv = new THREE.Vector3();
    for (const p of list) {
      const g = UNIT[p.shape];
      const pos = g.attributes.position;
      const nor = g.attributes.normal;
      const uv = g.attributes.uv;
      nm.getNormalMatrix(p.matrix);
      _bc.setHex(p.colour, THREE.SRGBColorSpace);
      const base = v;
      for (let k = 0; k < pos.count; k++, v++) {
        tv.fromBufferAttribute(pos, k).applyMatrix4(p.matrix);
        P.set([tv.x, tv.y, tv.z], v * 3);
        tv.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize();
        N.set([tv.x, tv.y, tv.z], v * 3);
        U.set([uv.getX(k), uv.getY(k)], v * 2);
        C.set([_bc.r, _bc.g, _bc.b], v * 3);
        SI[v * 4] = p.bone;
        SW[v * 4] = 1;
        LEG[v] = p.leg;
        EM[v] = p.emit;
      }
      for (let k = 0; k < g.index.count; k++) I[i++] = base + g.index.getX(k);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(SI, 4));
    geo.setAttribute("skinWeight", new THREE.BufferAttribute(SW, 4));
    geo.setAttribute("aLeg", new THREE.BufferAttribute(LEG, 1));
    geo.setAttribute("aEmit", new THREE.BufferAttribute(EM, 1));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    // every piece is on its own bone already, so cutting the body changes nothing
    geo.userData.cutSkinIndex = geo.attributes.skinIndex;
    return geo;
  };
  return { upper: build(halves.upper), lower: build(halves.lower) };
}

/* The block zombie's one material: flat Lambert, the rot texture, and the four effects the game drives. */
function blockyMaterial() {
  const uniforms = {
    uFlash: { value: 0 },
    uOpacity: { value: 1 },
    uShock: { value: new THREE.Color(0, 0, 0) },
    uLegs: { value: 0 },
  };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: rotTexture() });
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aLeg;\nattribute float aEmit;\nvarying float vLeg;\nvarying float vEmit;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLeg = aLeg;\nvEmit = aEmit;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uFlash;\nuniform float uOpacity;\nuniform vec3 uShock;\nuniform float uLegs;\nvarying float vLeg;\nvarying float vEmit;",
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        // a crawler has no shins or feet any more
        if (uLegs > 0.5 && vLeg > 0.5) discard;
        // the Marksman half there, and the Wind Cannon's ash fading out
        if (uOpacity < 0.999 && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > uOpacity) discard;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vEmit * 2.5 + vec3(0.9, 0.08, 0.06) * uFlash + uShock;",
      );
  };
  mat.customProgramCacheKey = () => "blocky-v1";
  return mat;
}

/**
 * One character: a skeleton, the two halves of the body skinned to it, its own
 * material, and invisible hitboxes riding on the bones.
 *
 * opts: build ("lean" | "heavy" | "slim" | "brute" | "soldier"), look (colours
 * and the zombie flags), shadow, blocky ({ kind } for Super Low's block zombie).
 */
export function createHumanoid(opts = {}) {
  const build = opts.build ?? "lean";
  const blocky = !!opts.blocky;
  // a block zombie's pieces are coloured per zombie, so its geometry is its own
  const geo = blocky ? buildBlocky(opts.blocky) : buildGeometry(build);
  const group = new THREE.Group();
  const bones = BONE_DEFS.map(([name]) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });
  BONE_DEFS.forEach(([, parent, at], i) => {
    if (parent) {
      const p = BONE_DEFS[B[parent]][2];
      bones[i].position.set(at[0] - p[0], at[1] - p[1], at[2] - p[2]);
      bones[B[parent]].add(bones[i]);
    } else bones[i].position.set(...at);
  });
  group.add(bones[0]);
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const mat = blocky ? blockyMaterial() : makeMaterial();
  const meshes = {};
  for (const half of ["upper", "lower"]) {
    const m = new THREE.SkinnedMesh(geo[half], mat);
    m.bind(skeleton, new THREE.Matrix4());
    m.castShadow = opts.shadow !== false;
    m.receiveShadow = true;
    // the skeleton, not the mesh, says where the body is, and a cut half flies
    // off on its own — so bound it generously rather than per pose
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
    if (blocky) m.userData.ownGeometry = true;
    group.add(m);
    meshes[half] = m;
  }

  const bone = Object.fromEntries(bones.map((b) => [b.name, b]));
  const rest = bones.map((b) => b.position.clone());

  let blob = null;
  if (opts.blob !== false) {
    blobMat ??= new THREE.MeshBasicMaterial({
      map: blobTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      fog: true,
    });
    blob = new THREE.Mesh(BLOB_GEO, blobMat);
    blob.scale.set(0.95, 1, 0.75);
    blob.position.y = 0.015;
    blob.renderOrder = 1;
    blob.raycast = () => {};
    group.add(blob);
  }

  const hitboxes = [];
  const hb = (geoH, at, b, isHead = false) => {
    const m = new THREE.Mesh(geoH, HITBOX_MAT);
    m.position.set(...at);
    m.userData.isHead = isHead;
    bone[b].add(m);
    hitboxes.push(m);
    return m;
  };
  const head = hb(HB_HEAD, [0, 0.1, 0.02], "head", true);
  const torso = hb(HB_CHEST, [0, 0.12, 0], "chest");
  hb(HB_PELVIS, [0, -0.02, -0.01], "hips");
  for (const s of ["L", "R"]) {
    hb(HB_THIGH, [0, -0.21, 0.005], "thigh" + s);
    hb(HB_SHIN, [0, -0.21, -0.01], "shin" + s);
  }

  const rig = {
    group,
    bones: bone,
    skeleton,
    meshes,
    material: mat,
    uniforms: mat.userData.uniforms,
    hitboxes,
    head,
    torso,
    rest,
    blob,
    build,
    blocky,
    gear: [],
    halved: false,
    topHalf: null,
    /* Put every bone back to the rest pose, before a new pose is laid on. */
    reset() {
      for (let i = 0; i < bones.length; i++) {
        bones[i].position.copy(rest[i]);
        bones[i].quaternion.identity();
      }
    },
    /**
     * Point a two-bone chain at a target with its middle joint bent towards
     * `pole`. Everything in world space; the chain's parent must be current.
     */
    reach(side, target, pole) {
      const a = side > 0 ? bone.armL : bone.armR;
      const b = side > 0 ? bone.foreL : bone.foreR;
      const c = side > 0 ? bone.handL : bone.handR;
      solveTwoBone(a, b, c, target, pole);
    },
    /** Take the body apart at the waist. Returns the free-flying top half. */
    cut(scene) {
      if (rig.halved) return rig.topHalf;
      rig.halved = true;
      const top = new THREE.Group();
      bone.spine.getWorldPosition(top.position);
      bone.spine.getWorldQuaternion(top.quaternion);
      scene.add(top);
      top.updateMatrixWorld(true);
      top.attach(bone.spine);
      for (const half of ["upper", "lower"]) {
        const m = meshes[half];
        // share the big buffers; only the bone indices differ once it is cut
        const g2 = new THREE.BufferGeometry();
        for (const k of Object.keys(m.geometry.attributes)) g2.setAttribute(k, m.geometry.attributes[k]);
        g2.setIndex(m.geometry.index);
        g2.setAttribute("skinIndex", m.geometry.userData.cutSkinIndex);
        m.geometry = g2;
        m.userData.ownGeometry = true;
      }
      meshes.upper.frustumCulled = false;
      rig.topHalf = top;
      return top;
    },
    dispose() {
      mat.dispose();
      for (const m of Object.values(meshes)) if (m.userData.ownGeometry) m.geometry.dispose();
      for (const g of rig.gear) g.traverse((o) => o.isMesh && o.material?.dispose?.());
      if (rig.topHalf?.parent) rig.topHalf.parent.remove(rig.topHalf);
      skeleton.dispose();
    },
  };
  if (opts.look && !blocky) applyLook(rig, opts.look);
  return rig;
}

function solveTwoBone(a, b, c, target, pole) {
  const la = b.position.length();
  const lb = c.position.length();
  const S = a.getWorldPosition(new THREE.Vector3());
  const toT = _v.copy(target).sub(S);
  let d = toT.length();
  d = Math.min(Math.max(d, Math.abs(la - lb) + 1e-3), (la + lb) * 0.999);
  const u = toT.normalize();
  const cosA = (la * la + d * d - lb * lb) / (2 * la * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const v = _w.copy(pole).addScaledVector(u, -pole.dot(u));
  if (v.lengthSq() < 1e-8) v.set(0, -1, 0).addScaledVector(u, u.y);
  v.normalize();
  const E = new THREE.Vector3().copy(S).addScaledVector(u, la * cosA).addScaledVector(v, la * sinA);
  const T = new THREE.Vector3().copy(S).addScaledVector(u, d);

  // upper: rotate its rest direction onto S→E, in its parent's frame
  aimBone(a, b.position, E.clone().sub(S));
  a.updateMatrixWorld(true);
  aimBone(b, c.position, T.sub(E));
  b.updateMatrixWorld(true);
}

/** Turn `bone` so that its child, at local `childPos`, points along `worldDir`. */
function aimBone(bone, childPos, worldDir) {
  bone.parent.getWorldQuaternion(_q).invert();
  const local = worldDir.normalize().applyQuaternion(_q);
  bone.quaternion.setFromUnitVectors(_v.copy(childPos).normalize(), local);
}

/* ═══════════════════════════ looks ═══════════════════════════ */

const ZOMBIE_SKINS = [0x7e8c6c, 0x87906f, 0x737f62, 0x8b8a72, 0x6f7a66, 0x958f78, 0x7a8670];
const ZOMBIE_SHIRTS = [0x9c9078, 0x6e6450, 0x5a6470, 0x7a3c34, 0x445046, 0xb0a68e, 0x3c3c44, 0x8a7a5a];
const ZOMBIE_PANTS = [0x3a3128, 0x2e3440, 0x4a4234, 0x2a2622, 0x3c4a5a, 0x55483a];
const ZOMBIE_HAIR = [0x1a1410, 0x2a1d14, 0x3d2c1e, 0x4a4540, 0x6b5a3e, 0x121212, 0x5a3a22];

const pickOf = (arr) => arr[(Math.random() * arr.length) | 0];

/**
 * Dress a zombie at random. `kind` lets the special ones keep the colours that
 * tell you what they are from across the map; `whole` keeps a boss intact.
 */
export function zombieLook(kind) {
  const special = {
    finisher: { skin: 0x6f7468, shirt: 0x15171b, pants: 0x0f1114, eye: 0xff3b2a, shoes: 1 },
    bigdude: { skin: 0x6c7a58, shirt: 0x4a3a2c, pants: 0x2c241c, eye: 0xffb030 },
    reviver: { skin: 0x9aa27a, shirt: 0x6a3f5a, pants: 0x38243a, eye: 0xd060ff },
    marksman: { skin: 0x707e5c, shirt: 0x3f4a34, pants: 0x2e3626, eye: 0x60ff9a, shoes: 1 },
    hopper: { skin: 0x7f9163, shirt: 0x4a5a3a, pants: 0x2f3a26, eye: 0xfff0a0 },
  }[kind];
  const look = {
    zombie: 1,
    skin: special?.skin ?? pickOf(ZOMBIE_SKINS),
    shirt: special?.shirt ?? pickOf(ZOMBIE_SHIRTS),
    pants: special?.pants ?? pickOf(ZOMBIE_PANTS),
    shoe: 0x1e1a16,
    shoes: special?.shoes ?? (Math.random() < 0.5 ? 1 : 0),
    hem: 1.0 + Math.random() * 0.14,
    sleeve: [0.05, 0.32, 0.45, 0.7][(Math.random() * 4) | 0],
    trousers: 0.55 + Math.random() * 0.45,
    tear: Math.random(),
    blood: 0.25 + Math.random() * 0.75,
    seed: Math.random() * 10,
    eye: special?.eye ?? 0xffe9a0,
    eyeGlow: 0.9 + Math.random() * 0.9,
    iris: special?.eye ?? 0xd9d2a8,
    hair: pickOf(ZOMBIE_HAIR),
    hairLeft: Math.random() < 0.2 ? 0 : 0.3 + Math.random() * 0.6,
    wounds: [0, 0, 0, 0],
  };
  /*
   * One injury each, drawn at random, so a crowd stops being a row of copies.
   * Bosses stay whole: you need to know a Big Dude by his outline across a
   * field, and a missing arm changes the outline that tells you to run.
   */
  if (!special) {
    const r = Math.random();
    const side = Math.random() < 0.5 ? 1 : -1;
    if (r < 0.2) look.wounds[0] = side; // ribs through the side
    else if (r < 0.38) look.wounds[1] = side; // forearm gone, bone out
    else if (r < 0.54) look.wounds[2] = 1; // scalped
    else if (r < 0.7) look.wounds[3] = 1; // gut wound
    if (Math.random() < 0.15) look.wounds[2] = 1;
  }
  return look;
}

export function applyLook(rig, look) {
  const u = rig.uniforms;
  u.uSkin.value.setHex(look.skin ?? 0xc7a887);
  u.uShirt.value.setHex(look.shirt ?? 0x4a5a6a);
  u.uPants.value.setHex(look.pants ?? 0x2c3340);
  u.uShoe.value.setHex(look.shoe ?? 0x1e2028);
  if (look.glove != null) u.uGlove.value.setHex(look.glove);
  else u.uGlove.value.setRGB(-1, -1, -1);
  u.uCloth.value.set(look.hem ?? 1.02, look.sleeve ?? 1.0, look.trousers ?? 1.0, look.shoes ?? 1);
  const w = look.wounds ?? [0, 0, 0, 0];
  u.uWound.value.set(w[0], w[1], w[2], w[3]);
  u.uLook.value.set(look.zombie ? 1 : 0, look.seed ?? 0, look.tear ?? 0, look.blood ?? 0);
  u.uEye.value.setHex(look.eye ?? 0x000000).multiplyScalar(look.eyeGlow ?? (look.zombie ? 1.2 : 0));
  if (!look.zombie) u.uEye.value.setRGB(0, 0, 0);
  u.uIris.value.setHex(look.iris ?? (look.zombie ? 0xd9d2a8 : 0x4a3220));
  const hair = new THREE.Color(look.hair ?? 0x1a1410);
  u.uHair.value.set(hair.r, hair.g, hair.b, look.hairLeft ?? (look.zombie ? 0.5 : 1));
  rig.look = look;
}

/* ═══════════════════════════ gear ═══════════════════════════ */

/*
 * What a skin is wearing on top of the body. Rigid pieces on the bones they
 * sit on; smooth shapes and real materials, coloured from the skin.
 */
export function dressGear(rig, skin) {
  for (const g of rig.gear) g.removeFromParent();
  rig.gear.length = 0;
  // a costume may have hidden the head; the next skin gets it back
  rig.bones.head.scale.setScalar(1);
  const gear = skin.gear ?? [];
  const prim = new THREE.MeshStandardMaterial({ color: skin.primary ?? 0x4a5a6a, roughness: 0.78 });
  const sec = new THREE.MeshStandardMaterial({ color: skin.secondary ?? 0x2c3340, roughness: 0.6, metalness: 0.2 });
  const acc = new THREE.MeshStandardMaterial({ color: skin.accent ?? 0x1e2028, roughness: 0.35, metalness: 0.65 });
  if (skin.glow) {
    for (const m of [prim, acc]) {
      m.emissive.setHex(skin.glow);
      m.emissiveIntensity = 0.55;
    }
  }
  const lens = new THREE.MeshStandardMaterial({
    color: 0x101418, roughness: 0.08, metalness: 0.4,
    emissive: skin.glow ?? 0x2a6aff, emissiveIntensity: skin.glow ? 2.5 : 0.8,
  });
  const add = (bone, mesh) => {
    mesh.castShadow = true;
    rig.bones[bone].add(mesh);
    rig.gear.push(mesh);
    return mesh;
  };
  // head bone origin sits at (0, 1.6, -0.004) in the rest pose
  const H = (x, y, z) => [x, y - 1.6, z + 0.004];
  for (const name of gear) {
    if (name === "helmet") {
      const g = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), sec);
      shell.scale.set(1, 0.95, 1.08);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.009, 6, 24), acc);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -0.018;
      rim.scale.set(1, 1.1, 1);
      const nvg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.03), acc);
      nvg.position.set(0, 0.03, 0.115);
      g.add(shell, rim, nvg);
      g.position.set(...H(0, 1.735, -0.004));
      add("head", g);
    } else if (name === "hood") {
      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.68), prim);
      hood.scale.set(1.02, 1.05, 1.12);
      hood.rotation.x = -0.25;
      hood.position.set(...H(0, 1.71, -0.02));
      add("head", hood);
      const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.16, 16, 1, true), prim);
      drape.position.set(0, -0.02, -0.03);
      drape.material.side = THREE.DoubleSide;
      add("neck", drape);
    } else if (name === "mask") {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.085, 18, 10, -Math.PI * 0.55, Math.PI * 1.1, Math.PI * 0.42, Math.PI * 0.4), sec);
      m.scale.set(1, 1.1, 1.18);
      m.position.set(...H(0, 1.665, 0.03));
      add("head", m);
      for (const s of [1, -1]) {
        const f = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12), acc);
        f.rotation.set(Math.PI / 2, 0, 0.5 * s);
        f.position.set(...H(0.045 * s, 1.625, 0.11));
        add("head", f);
      }
    } else if (name === "goggles") {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.008, 6, 28), acc);
      band.rotation.x = Math.PI / 2;
      band.position.set(...H(0, 1.7, 0.0));
      band.scale.set(1, 1.12, 1);
      add("head", band);
      for (const s of [1, -1]) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.022, 16), lens);
        l.rotation.x = Math.PI / 2;
        l.position.set(...H(0.034 * s, 1.7, 0.1));
        add("head", l);
      }
    } else if (name === "pauldrons") {
      for (const [s, b] of [[1, "armL"], [-1, "armR"]]) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), acc);
        p.scale.set(1, 0.8, 1.05);
        p.rotation.z = -0.5 * s;
        p.position.set(0.012 * s, 0.02, 0);
        add(b, p);
      }
    } else if (name === "pack") {
      const pk = new THREE.Mesh(roundedBox(0.3, 0.38, 0.15, 0.04), sec);
      pk.position.set(0, 0.05, -0.17);
      add("chest", pk);
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 12), prim);
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 0.26, -0.17);
      add("chest", roll);
    } else if (name === "cape") {
      const geo = new THREE.PlaneGeometry(0.5, 1.05, 6, 10);
      geo.translate(0, -0.52, 0);
      const pa = geo.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i);
        const y = pa.getY(i);
        pa.setZ(i, -Math.cos((x / 0.25) * 1.2) * 0.06 - y * y * 0.05);
      }
      geo.computeVertexNormals();
      const c = new THREE.Mesh(geo, prim.clone());
      c.material.side = THREE.DoubleSide;
      c.position.set(0, 0.17, -0.13);
      c.userData.cape = true;
      add("chest", c);
    } else if (name === "coat") {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.26, 0.5, 18, 1, true), prim.clone());
      skirt.material.side = THREE.DoubleSide;
      skirt.position.set(0, -0.22, 0);
      add("hips", skirt);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 0.08, 16, 1, true), prim);
      collar.material.side = THREE.DoubleSide;
      collar.position.set(0, 0.0, 0.0);
      add("neck", collar);
    } else if (name === "plate") {
      const pl = new THREE.Mesh(roundedBox(0.3, 0.3, 0.06, 0.02), acc);
      pl.position.set(0, 0.06, 0.12);
      add("chest", pl);
      const back = new THREE.Mesh(roundedBox(0.3, 0.3, 0.05, 0.02), acc);
      back.position.set(0, 0.06, -0.135);
      add("chest", back);
    } else if (name === "scarf") {
      const s = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.03, 8, 20), prim);
      s.rotation.x = Math.PI / 2;
      s.position.set(0, 0.03, 0.005);
      s.scale.set(1, 1, 0.7);
      add("neck", s);
      const tail = new THREE.Mesh(roundedBox(0.07, 0.26, 0.02, 0.008), prim);
      tail.position.set(0.04, -0.1, 0.09);
      tail.rotation.z = 0.15;
      add("chest", tail);
    }
  }

  /*
   * A Special OP skin: the character's own body on top (src/gfx/costumes.js).
   * Its pieces are placed where they sit on a person in the rest pose, so
   * `put` takes the bone's own rest position off before adding them.
   */
  // a hand-made costume by name, or a recipe for one built from parts (kit-costume.js)
  const costume =
    skin.costume && (typeof skin.costume === "object" ? (api) => buildKit(skin.costume, skin, api) : COSTUMES[skin.costume]);
  if (costume) {
    costume({
      put(bone, mesh, at) {
        const o = BONE_DEFS[B[bone]][2];
        mesh.position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]);
        add(bone, mesh);
        // glass throws no shadow
        if (mesh.material?.transparent) mesh.castShadow = false;
        return mesh;
      },
      hideHead() {
        rig.bones.head.scale.setScalar(0.001);
      },
    });
  }
}

function roundedBox(w, h, d, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - r, bevelEnabled: true, bevelSize: r * 0.6, bevelThickness: r * 0.5, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -(d - r) / 2);
  return g;
}

export { BONE_DEFS, B as BONE };
