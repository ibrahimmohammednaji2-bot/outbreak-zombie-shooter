/*
 * How the people in humanoid.js move.
 *
 * Every pose is built from nothing each frame: the skeleton goes back to rest,
 * the legs, pelvis and spine are set by hand, the world matrices are brought
 * up to date, and then the arms are put where they should be by inverse
 * kinematics — a hand reaching for you, hanging loose, clawing at the earth,
 * or on the grip of a gun. Arms by target rather than by angle, because a
 * reach is a place, and the angles that get there change with every hunch.
 *
 * Nothing in here knows about the game. A zombie hands over what it is doing
 * (walking, rising, dying, swinging) and its persona — the things about the
 * way it moves that are its own — and gets a posed skeleton back.
 */

import * as THREE from "three";

const TAU = Math.PI * 2;
const S = new THREE.Vector3();
const T = new THREE.Vector3();
const F = new THREE.Vector3();
const U = new THREE.Vector3();
const R = new THREE.Vector3();
const POLE = new THREE.Vector3();
const Q = new THREE.Quaternion();
const PIV = new THREE.Vector3();
const OFF = new THREE.Vector3();

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** The quirks of one zombie's gait, rolled once when it spawns. */
export function rollPersona(kind) {
  const r = Math.random;
  return {
    seed: r() * 100,
    hunch: 0.18 + r() * 0.3,
    // 0 both arms out in front, 1 one up one hanging, 2 both hanging loose
    arms: kind === "bigdude" ? 2 : r() < 0.55 ? 0 : r() < 0.6 ? 1 : 2,
    armSide: r() < 0.5 ? 1 : -1,
    limp: r() < 0.3 ? 0.4 + r() * 0.5 : 0,
    limpSide: r() < 0.5 ? 1 : -1,
    tilt: (r() - 0.5) * 0.5,
    jaw: 0.08 + r() * 0.22,
    jawSkew: (r() - 0.5) * 0.18,
    stride: 0.85 + r() * 0.3,
    reachH: (r() - 0.5) * 0.12,
    fallDir: r() < 0.68 ? -1 : 1, // most go over backwards, away from the shot
    fallLean: (r() - 0.5) * 0.9,
    fallTwist: (r() - 0.5) * 1.6,
    armFling: [(r() - 0.5) * 0.5, (r() - 0.5) * 0.5],
  };
}

/* ── pieces of a pose ──────────────────────────────────────────── */

function frame(rig) {
  // the character's own axes in the world: forward, up and its left
  rig.group.getWorldQuaternion(Q);
  F.set(0, 0, 1).applyQuaternion(Q);
  U.set(0, 1, 0).applyQuaternion(Q);
  R.set(1, 0, 0).applyQuaternion(Q);
}

/**
 * One leg through a step. `ph` is where the leg is in its cycle; it swings
 * forward while cos(ph) > 0. The knee folds through the swing and the foot is
 * kept roughly flat to the ground.
 */
function leg(b, side, ph, amp, knee, bias = 0) {
  const th = side > 0 ? b.thighL : b.thighR;
  const sh = side > 0 ? b.shinL : b.shinR;
  const ft = side > 0 ? b.footL : b.footR;
  const sw = Math.sin(ph);
  const c = Math.cos(ph);
  const tx = -sw * amp - 0.04 + bias;
  const kx = 0.08 + Math.pow(Math.max(0, c), 1.4) * knee;
  th.rotation.x = tx;
  sh.rotation.x = kx;
  ft.rotation.x = -(tx + kx) * 0.85 + (sw > 0.6 ? (sw - 0.6) * 0.6 : 0);
}

function arm(rig, side, target, pole) {
  rig.reach(side, target, pole);
}

/** The world position of a shoulder, into S. */
function shoulder(rig, side) {
  (side > 0 ? rig.bones.armL : rig.bones.armR).getWorldPosition(S);
  return S;
}

/* ── zombies ───────────────────────────────────────────────────── */

/**
 * s: { mode: "walk"|"run"|"rise"|"air"|"climb"|"die"|"stand",
 *      phase, rise (0..1 out of the ground), die (seconds since death),
 *      attack (0..1 through a swing, or -1), flinch (0..1), flinchSide,
 *      kind, halved, crawler (its legs are gone: every mode is the crawl) }
 */
export function poseZombie(rig, s, ps, time) {
  const b = rig.bones;
  rig.reset();
  const kind = s.kind;
  // a persona can ask for either gait too: the leaper runs, a wave boss lumbers (src/enemies.js)
  const big = kind === "bigdude" || kind === "fat" || !!ps.big;
  const fast = kind === "runner" || kind === "finisher" || !!ps.fast;
  const t = time + ps.seed;

  if (s.crawler) return crawlPose(rig, s, ps, t);
  if (s.mode === "die") return dyingPose(rig, s, ps, t);

  // ── trunk and legs ──
  let hunch = ps.hunch + (fast ? 0.32 : 0) + (kind === "bigdude" ? 0.12 : 0);
  const p = s.phase;
  if (s.mode === "walk" || s.mode === "run" || s.mode === "stand") {
    const moving = s.mode !== "stand";
    const amp = (fast ? 0.78 : big ? 0.34 : 0.42) * ps.stride * (moving ? 1 : 0.08);
    const knee = fast ? 1.35 : big ? 0.55 : 0.72;
    const limpL = ps.limp && ps.limpSide > 0 ? 1 - ps.limp * 0.55 : 1;
    const limpR = ps.limp && ps.limpSide < 0 ? 1 - ps.limp * 0.55 : 1;
    leg(b, 1, p, amp * limpL, knee * limpL);
    leg(b, -1, p + Math.PI, amp * limpR, knee * limpR);
    const sp = Math.sin(p);
    const cp = Math.cos(p);
    // the weight goes side to side over whichever foot is down, the pelvis
    // turning with the leg that swings
    const roll = big ? 0.12 : 0.07;
    b.hips.position.x += -cp * (big ? 0.045 : 0.028);
    b.hips.position.y -= Math.abs(sp) * (fast ? 0.05 : 0.03) + (ps.limp ? Math.max(0, -cp * ps.limpSide) * ps.limp * 0.05 : 0);
    b.hips.rotation.z = cp * roll;
    b.hips.rotation.y = sp * (fast ? 0.16 : 0.12);
    // the shoulders roll half a step behind and against the hips
    b.spine.rotation.set(hunch * 0.45, -sp * 0.09, -cp * 0.035);
    b.chest.rotation.set(hunch * 0.5, -sp * 0.07, -cp * roll * 0.6);
    if (fast) b.hips.rotation.x = 0.12;
  } else if (s.mode === "rise") {
    // clawing up out of the ground: bent double, legs scrabbling
    hunch = 0.9 - s.rise * 0.4;
    b.spine.rotation.x = hunch * 0.5;
    b.chest.rotation.x = hunch * 0.55;
    b.hips.rotation.x = 0.35 * (1 - s.rise);
    const k = Math.sin(t * 9);
    for (const side of [1, -1]) {
      const th = side > 0 ? b.thighL : b.thighR;
      const sh = side > 0 ? b.shinL : b.shinR;
      th.rotation.x = -0.9 + k * 0.35 * side;
      sh.rotation.x = 1.3 - k * 0.3 * side;
    }
  } else if (s.mode === "air") {
    for (const side of [1, -1]) {
      (side > 0 ? b.thighL : b.thighR).rotation.x = -0.85;
      (side > 0 ? b.shinL : b.shinR).rotation.x = 1.15;
    }
    b.spine.rotation.x = hunch * 0.3;
    b.chest.rotation.x = hunch * 0.3;
  } else if (s.mode === "climb") {
    const k = Math.sin(t * 6);
    for (const side of [1, -1]) {
      (side > 0 ? b.thighL : b.thighR).rotation.x = -0.6 - k * 0.45 * side;
      (side > 0 ? b.shinL : b.shinR).rotation.x = 0.9 + k * 0.4 * side;
    }
    b.spine.rotation.x = -0.05;
  }

  // ── neck, head and jaw ──
  b.neck.rotation.set(-hunch * 0.55, 0, 0);
  b.head.rotation.set(
    -hunch * 0.25 + Math.sin(t * 1.3) * 0.05,
    Math.sin(t * 0.47) * 0.16,
    ps.tilt + Math.sin(t * 0.8) * 0.07,
  );
  b.jaw.rotation.set(ps.jaw + Math.max(0, Math.sin(t * 2.1)) * 0.14, ps.jawSkew, ps.jawSkew * 0.5);
  if (s.mode === "rise") {
    b.neck.rotation.x = -0.45;
    b.jaw.rotation.x = 0.45;
  }

  // a hit knocks the top of it back and to one side
  if (s.flinch > 0) {
    const f = s.flinch;
    const side = s.flinchSide ?? 1;
    b.spine.rotation.x -= f * 0.3;
    b.chest.rotation.x -= f * 0.25;
    b.chest.rotation.z += f * 0.22 * side;
    b.head.rotation.x -= f * 0.45;
    b.head.rotation.z += f * 0.3 * side;
  }

  // ── a swing at you: up, then down and through, mouth open for the bite ──
  let swing = 0;
  let wind = 0;
  if (s.attack >= 0) {
    const a = s.attack;
    wind = smooth(a / 0.35) * (1 - smooth((a - 0.35) / 0.15));
    swing = smooth((a - 0.32) / 0.25) * (1 - smooth((a - 0.75) / 0.25));
    b.spine.rotation.x += swing * 0.35 - wind * 0.15;
    b.chest.rotation.x += swing * 0.25;
    b.neck.rotation.x += swing * 0.3;
    b.jaw.rotation.x = Math.max(b.jaw.rotation.x, 0.2 + (wind + swing) * 0.4);
  }

  rig.group.updateMatrixWorld(true);
  frame(rig);

  // ── arms ──
  const swingP = s.mode === "walk" || s.mode === "run" ? p : t * 1.2;
  for (const side of [1, -1]) {
    shoulder(rig, side);
    const i = side > 0 ? 0 : 1;
    const loose = Math.sin(swingP + (side > 0 ? 0 : Math.PI) + 0.9);
    if (s.mode === "rise") {
      // reaching up for the surface, then shoving against it
      const k = Math.sin(t * 9 + i * 2);
      if (s.rise < 0.55) {
        T.copy(S).addScaledVector(U, 0.5 + k * 0.1).addScaledVector(F, 0.22).addScaledVector(R, side * 0.12);
      } else {
        T.copy(S).addScaledVector(F, 0.32).addScaledVector(R, side * 0.18);
        T.y = Math.max(0.03, T.y - 0.6);
      }
      POLE.copy(R).multiplyScalar(side).addScaledVector(U, -0.5);
    } else if (s.mode === "climb") {
      const k = Math.sin(t * 6 + i * Math.PI);
      T.copy(S).addScaledVector(U, 0.38 + k * 0.14).addScaledVector(F, 0.25).addScaledVector(R, side * 0.08);
      POLE.copy(R).multiplyScalar(side).addScaledVector(U, -1);
    } else if (fast) {
      // pumping, elbows bent, the way something runs that wants you badly
      T.copy(S).addScaledVector(U, -0.32 + Math.max(0, loose) * 0.18).addScaledVector(F, 0.1 + loose * 0.28).addScaledVector(R, side * 0.08);
      POLE.copy(F).multiplyScalar(-1).addScaledVector(U, -0.3);
    } else {
      const style = ps.arms === 1 ? (side === ps.armSide ? 0 : 2) : ps.arms;
      if (style === 0) {
        // out in front, fingers spread — the classic reach
        T.copy(S)
          .addScaledVector(F, 0.5 + loose * 0.04)
          .addScaledVector(U, -0.06 + ps.reachH + Math.sin(swingP * 0.5 + i) * 0.04)
          .addScaledVector(R, -side * 0.02);
        POLE.copy(U).multiplyScalar(-1).addScaledVector(R, side * 0.6);
      } else {
        // hanging, swinging on nothing
        T.copy(S)
          .addScaledVector(U, big ? -0.5 : -0.52)
          .addScaledVector(F, 0.06 + loose * 0.13 * ps.stride)
          .addScaledVector(R, side * (big ? 0.2 : 0.08));
        POLE.copy(F).multiplyScalar(-0.4).addScaledVector(R, side);
      }
      if (kind === "marksman") {
        // shouldering a rifle that is not there: one hand at the cheek, one out
        T.copy(S).addScaledVector(F, side > 0 ? 0.45 : 0.2).addScaledVector(U, 0.02).addScaledVector(R, -side * (side > 0 ? 0.12 : 0.04));
        POLE.copy(U).multiplyScalar(-1);
      }
    }
    if (s.attack >= 0) {
      // the claw: up past the head, then down through where you are standing
      T.copy(S)
        .addScaledVector(F, 0.22 + swing * 0.42)
        .addScaledVector(U, 0.28 * wind + 0.12 - swing * 0.5)
        .addScaledVector(R, -side * swing * 0.12);
      POLE.copy(U).multiplyScalar(-1).addScaledVector(R, side);
    }
    arm(rig, side, T, POLE);
    const hand = side > 0 ? b.handL : b.handR;
    hand.rotation.set(0.25 + loose * 0.1, 0, side * -0.2);
  }
}

/*
 * Going down like something that was standing: the knees give first, so it
 * sinks before it tips; the topple runs on an eased curve, slow to start and
 * fast to land; each one leans and twists its own way; and it settles with a
 * last small bounce. The arms are left behind by the fall and splay out on
 * the ground.
 */
function dyingPose(rig, s, ps, t) {
  const b = rig.bones;
  const d = s.die;
  const buckle = smooth(d / 0.32);
  const topple = clamp01((d - 0.2) / 0.85);
  const e = topple * topple * (3 - 2 * topple);
  const settle = d > 1.05 ? Math.sin((d - 1.05) * 26) * Math.exp(-(d - 1.05) * 7) * 0.05 : 0;
  const dir = ps.fallDir;

  // knees fold, then straighten out again as the body goes over
  const fold = buckle * (1 - e * 0.75);
  for (const side of [1, -1]) {
    const lean = side > 0 ? 1 : 0.8;
    (side > 0 ? b.thighL : b.thighR).rotation.set(-0.95 * fold * lean + (dir < 0 ? -0.15 : 0.1) * e, 0, side * 0.12 * e);
    (side > 0 ? b.shinL : b.shinR).rotation.x = 1.55 * fold * lean + 0.12 * e;
    (side > 0 ? b.footL : b.footR).rotation.x = -0.5 * fold + 0.4 * e;
  }
  b.hips.position.y -= 0.3 * fold;
  // the body slumps as the legs go
  b.spine.rotation.x = 0.28 * buckle * (1 - e) + (dir > 0 ? 0.15 : -0.12) * e;
  b.chest.rotation.x = 0.22 * buckle * (1 - e);
  b.neck.rotation.x = 0.35 * buckle - 0.5 * e * (dir < 0 ? 1 : 0.2);
  b.head.rotation.set(0.3 * buckle * (1 - e), ps.fallTwist * 0.3 * e, ps.fallLean * 0.5 * e);
  b.jaw.rotation.x = ps.jaw + 0.35 * e;

  // the whole body tips about its feet
  if (!s.halved || true) {
    const root = b.root;
    const ang = (Math.PI * 0.5 * e + settle) * (dir < 0 ? -1 : 1);
    Q.setFromEuler(new THREE.Euler(ang, ps.fallTwist * e, ps.fallLean * 0.35 * e));
    root.quaternion.copy(Q);
    PIV.set(0, 0.02, dir < 0 ? -0.08 : 0.16);
    OFF.copy(PIV).applyQuaternion(Q);
    root.position.copy(PIV).sub(OFF);
    root.position.y += 0.12 * e;
  }

  rig.group.updateMatrixWorld(true);
  // arms: limp as it buckles, then flung out and lying where they land
  b.root.getWorldQuaternion(Q);
  F.set(0, 0, 1).applyQuaternion(Q);
  U.set(0, 1, 0).applyQuaternion(Q);
  R.set(1, 0, 0).applyQuaternion(Q);
  for (const side of [1, -1]) {
    shoulder(rig, side);
    const fl = ps.armFling[side > 0 ? 0 : 1];
    T.copy(S)
      .addScaledVector(U, -0.5 * (1 - e) + (0.1 + fl * 0.4) * e)
      .addScaledVector(F, 0.08 * (1 - e) + 0.12 * e * -dir)
      .addScaledVector(R, side * (0.1 + 0.36 * e));
    POLE.copy(F).multiplyScalar(-dir).addScaledVector(R, side * 0.5);
    rig.reach(side, T, POLE);
  }
}

/*
 * Legs gone and still coming. It lies on its front with the chest propped up,
 * and hauls itself along by the arms: one hand reaches out ahead and digs in
 * while the other drags back under the shoulder, then they trade, the
 * shoulders turning into each reach and the body surging a little with every
 * pull. The head stays up, on you. What is left of the legs trails behind.
 *
 * The hips are set back from the group's origin so the length of the body
 * lies across where it is, not out in front of it. Dying, it just goes flat.
 */
function crawlPose(rig, s, ps, t) {
  const b = rig.bones;
  const dead = s.mode === "die" ? smooth(s.die / 0.6) : 0;
  const live = 1 - dead;
  const moving = s.mode === "walk" || s.mode === "run";
  // standing still it goes on clawing at the ground, only slower
  const p = moving ? s.phase : t * 1.4;
  const sp = Math.sin(p);
  const big = s.kind === "fat" || s.kind === "bigdude";
  const surge = Math.max(0, Math.sin(p * 2)) * 0.05 * live;

  // flat on its front, propped on its elbows
  b.hips.position.set(0, (big ? 0.24 : 0.18) - dead * 0.04, -0.36 + surge);
  b.hips.rotation.set(1.42 + dead * 0.1, 0, sp * 0.07 * live);
  b.spine.rotation.set(-(0.13 + 0.05 * Math.abs(sp)) * live, sp * 0.1 * live, 0);
  b.chest.rotation.set(-0.1 * live, sp * 0.15 * live, -sp * 0.05 * live);
  // the stumps, dragging and twitching
  for (const side of [1, -1]) {
    (side > 0 ? b.thighL : b.thighR).rotation.set(0.08 + Math.sin(p * 1.3 + side) * 0.1 * live, 0, side * 0.2);
  }
  // head up and on you; dead, it drops onto the ground
  b.neck.rotation.set(-0.75 * live + 0.2 * dead, 0, 0);
  b.head.rotation.set(
    -0.55 * live + 0.25 * dead + Math.sin(t * 1.3) * 0.05 * live,
    Math.sin(t * 0.47) * 0.18 * live + ps.fallTwist * 0.4 * dead,
    ps.tilt * 0.5 * live + ps.fallLean * 0.7 * dead,
  );
  b.jaw.rotation.set(ps.jaw + Math.max(0, Math.sin(t * 2.1)) * 0.18 * live + 0.3 * dead, ps.jawSkew, 0);

  if (s.flinch > 0 && live > 0) {
    const side = s.flinchSide ?? 1;
    b.chest.rotation.z += s.flinch * 0.25 * side;
    b.head.rotation.x -= s.flinch * 0.3;
  }

  // a swing at your ankles: the chest rears up, then it lunges and bites
  let swing = 0;
  let wind = 0;
  if (s.attack >= 0 && live > 0) {
    const a = s.attack;
    wind = smooth(a / 0.35) * (1 - smooth((a - 0.35) / 0.15));
    swing = smooth((a - 0.32) / 0.25) * (1 - smooth((a - 0.75) / 0.25));
    b.spine.rotation.x -= wind * 0.35 - swing * 0.1;
    b.jaw.rotation.x = Math.max(b.jaw.rotation.x, 0.2 + (wind + swing) * 0.4);
  }

  rig.group.updateMatrixWorld(true);
  frame(rig);
  rig.group.getWorldPosition(OFF);
  const ground = OFF.y + 0.04;

  for (const side of [1, -1]) {
    shoulder(rig, side);
    const ph = p + (side > 0 ? 0 : Math.PI);
    // the hand comes back while it is planted (sin > 0) and goes out lifted
    const out = 0.2 + 0.17 * Math.cos(ph);
    const lift = Math.max(0, -Math.sin(ph)) * 0.15;
    T.copy(S).addScaledVector(F, out).addScaledVector(R, side * 0.17);
    T.y = ground + lift;
    if (swing > 0 || wind > 0) {
      T.copy(S).addScaledVector(F, 0.28 + swing * 0.3).addScaledVector(R, side * 0.08);
      T.y = ground + 0.1 + wind * 0.32 - swing * 0.08;
    }
    if (dead > 0) {
      // flung out to the side, lying where they land
      PIV.copy(S).addScaledVector(F, 0.12 + ps.armFling[side > 0 ? 0 : 1] * 0.2).addScaledVector(R, side * 0.42);
      PIV.y = ground;
      T.lerp(PIV, dead);
    }
    // elbows out and up, the way you would pull yourself along a floor
    POLE.copy(R).multiplyScalar(side).addScaledVector(U, 0.7).addScaledVector(F, -0.25);
    rig.reach(side, T, POLE);
    (side > 0 ? b.handL : b.handR).rotation.set(0.45 * live, 0, side * -0.25);
  }
}

/* ── people with guns ──────────────────────────────────────────── */

/**
 * An operator: idle, walking or running, crouched or not, holding a gun at
 * the ready. `gun` is an Object3D under the rig's group whose world matrix
 * says where the weapon is; the hands go to points on it.
 *
 * s: { speed (m/s), strafe (-1..1), crouch (0..1), phase, aimPitch, gun,
 *      gripR, gripL (Vector3, gun-local), idle (lobby breathing), dead }
 */
export function poseSoldier(rig, s, time) {
  const b = rig.bones;
  rig.reset();
  const run = clamp01((s.speed ?? 0) / 6);
  const walk = clamp01((s.speed ?? 0) / 1.5);
  const p = s.phase ?? 0;
  const crouch = s.crouch ?? 0;
  const amp = 0.42 * walk + 0.25 * run;
  const knee = 0.65 + 0.7 * run;
  leg(b, 1, p, amp, knee, -crouch * 0.9);
  leg(b, -1, p + Math.PI, amp, knee, -crouch * 0.9);
  if (crouch > 0) {
    for (const side of [1, -1]) {
      (side > 0 ? b.shinL : b.shinR).rotation.x += crouch * 1.4;
      (side > 0 ? b.footL : b.footR).rotation.x -= crouch * 0.5;
    }
    b.hips.position.y -= crouch * 0.32;
  }
  if (s.strafe) {
    const k = Math.sin(p) * Math.abs(s.strafe) * 0.3;
    b.thighL.rotation.z += k;
    b.thighR.rotation.z += k;
  }
  const sp = Math.sin(p);
  const cp = Math.cos(p);
  b.hips.position.y -= Math.abs(sp) * 0.025 * walk;
  b.hips.rotation.y = sp * 0.1 * walk;
  b.hips.rotation.z = cp * 0.04 * walk;
  const breathe = Math.sin(time * 1.6) * 0.012;
  b.spine.rotation.set(0.06 + run * 0.2 + crouch * 0.2, -sp * 0.06 * walk - 0.28, 0);
  b.chest.rotation.set(breathe, -sp * 0.05 * walk - 0.2, -cp * 0.02 * walk);
  b.neck.rotation.set(-0.05 - run * 0.15, 0.24, 0);
  b.head.rotation.set((s.aimPitch ?? 0) * 0.5, 0.2, 0);
  if (s.idle) {
    // the lobby: weight shifting, looking about, breathing
    b.hips.position.x += Math.sin(time * 0.55) * 0.02;
    b.hips.rotation.z = Math.sin(time * 0.55) * 0.03;
    b.head.rotation.y = 0.2 + Math.sin(time * 0.37) * 0.35;
    b.head.rotation.x = Math.sin(time * 0.29) * 0.08;
    b.thighL.rotation.z = 0.06;
    b.thighR.rotation.z = -0.06;
  }
  if (s.dead) {
    b.root.rotation.x = -Math.PI / 2;
    b.root.position.set(0, 0.14, 0);
  }

  rig.group.updateMatrixWorld(true);
  frame(rig);
  if (s.gun) {
    s.gun.updateMatrixWorld(true);
    T.copy(s.gripR ?? OFF.set(0, 0, 0)).applyMatrix4(s.gun.matrixWorld);
    POLE.copy(U).multiplyScalar(-1).addScaledVector(R, -1).addScaledVector(F, -0.3);
    rig.reach(-1, T, POLE);
    T.copy(s.gripL ?? OFF.set(0, 0, -0.3)).applyMatrix4(s.gun.matrixWorld);
    POLE.copy(U).multiplyScalar(-1).addScaledVector(R, 0.6);
    rig.reach(1, T, POLE);
    b.handR.rotation.set(0, 0, 0.3);
    b.handL.rotation.set(0.3, 0, -0.5);
  } else {
    for (const side of [1, -1]) {
      shoulder(rig, side);
      T.copy(S).addScaledVector(U, -0.55).addScaledVector(F, Math.sin(p + (side > 0 ? Math.PI : 0)) * 0.15 * walk).addScaledVector(R, side * 0.1);
      POLE.copy(F).multiplyScalar(-0.5).addScaledVector(R, side);
      rig.reach(side, T, POLE);
    }
  }
}

export { TAU };
