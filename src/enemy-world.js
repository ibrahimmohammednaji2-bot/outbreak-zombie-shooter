/*
 * The pieces of the engine the new enemies use (src/enemies.js and the
 * enemy-*.js files beside it), and a few small helpers built on them.
 *
 * main.js hands them over once, as a function (`wireEnemies(() => ({ … }))`),
 * and the function is only called the first time anything here needs it — by
 * then every declaration in main.js exists, so where the call sits in that
 * file cannot trip over a `const` that is not made yet (project-context.md,
 * "Load order").
 *
 * Nothing in here allocates per frame: the scratch vectors are reused.
 */
import * as THREE from "three";
import { playCue } from "./audio.js";
import { poseZombie } from "./gfx/anim.js";

/** The engine, once wired: the wireEnemies call in main.js lists what is in it. */
export const E = { ready: false };
let make = null;

export function setWorld(fn) {
  make = fn;
  E.ready = false;
}

/** Make sure the engine's pieces are in E. Cheap after the first call. */
export function world() {
  if (!E.ready && make) {
    Object.assign(E, make());
    E.ready = true;
  }
  return E;
}

/* ── scratch ── */
export const V1 = new THREE.Vector3();
export const V2 = new THREE.Vector3();
export const V3 = new THREE.Vector3();
const SOUND_AT = new THREE.Vector3();

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** A sound from the new enemies, from a place in the world (or flat, with no place). */
export function cue(kind, x, y, z) {
  if (x == null) return playCue(null, kind);
  SOUND_AT.set(x, y, z);
  playCue(SOUND_AT, kind);
}

/** The arena's half width, inset by `pad`: inside it is on the map. */
export const inArena = (x, z, pad = 1) => {
  const h = E.half() - pad;
  return x > -h && x < h && z > -h && z < h;
};

/*
 * Whom a zombie is after right now: you, the decoy while it lasts, or nobody
 * when you are hidden (the cloak power, a vanishing kit). Written into `out`.
 */
export function targetOf(out) {
  if (E.hidden()) return null;
  const lure = E.lure();
  if (lure) return out.set(lure.x, E.player.pos.y, lure.z);
  if (!E.player.alive) return null;
  return out.copy(E.player.pos);
}

/*
 * The top of the tallest solid box a body of `radius` would be inside, standing
 * with its feet at `feetY` and `height` tall — or -Infinity when it is clear.
 * The same rules as the game's own collision: anything at or under the feet
 * (plus a step) is floor, anything wholly over the head is a ceiling to walk
 * under.
 */
export function solidTop(x, z, feetY, radius, height, step = E.STEP) {
  let top = -Infinity;
  SOLID_AT.set(x, 0, z);
  for (const o of E.near(x, z)) {
    if (o.top <= feetY + step) continue;
    if (o.bottom >= feetY + height) continue;
    if (E.overlapsBox(SOLID_AT, radius, o)) top = Math.max(top, o.top);
  }
  return top;
}
const SOLID_AT = new THREE.Vector3();

/*
 * Nothing solid across a line between two heights above the feet — what a lob
 * has to clear. Sampled every quarter metre: pathBlocked steps 1.2 m, which is
 * right for a body half a metre wide and would let a thin line slip straight
 * through a house wall between two samples (project-context.md, Collision).
 */
export function lineClear(x, z, ux, uz, len, feetY, from, to, r = 0.12) {
  for (let s = 0.4; s < len; s += 0.25) {
    if (solidTop(x + ux * s, z + uz * s, feetY + from, r, to - from, 0) > -Infinity) return false;
  }
  return true;
}

/** Is this point inside anything solid? For a small thing in flight, like a glob of acid. */
export function pointInSolid(x, y, z, r = 0.06) {
  SOLID_AT.set(x, 0, z);
  for (const o of E.near(x, z)) {
    if (y <= o.bottom || y >= o.top) continue;
    if (E.overlapsBox(SOLID_AT, r, o)) return true;
  }
  return false;
}

/** The floor under a point: the highest surface at or below `feetY`. */
export function floorAt(x, z, radius, feetY) {
  SOLID_AT.set(x, 0, z);
  return E.groundHeightAt(SOLID_AT, radius, feetY);
}

/*
 * Knocked back: a boss's slam or charge throws you a few metres, over half a
 * second, through the game's own collision so it never puts you in a wall or
 * off the map. Not while riding the bus — that would throw you through its side.
 */
// eased out over T seconds, it carries you speed * T / 2 metres
const knock = { vx: 0, vz: 0, t: 0, T: 0.45 };

export function knockPlayer(dx, dz, speed, lift) {
  if (E.riding()) return;
  const d = Math.hypot(dx, dz) || 1;
  knock.vx = (dx / d) * speed;
  knock.vz = (dz / d) * speed;
  knock.t = knock.T;
  E.player.vy = Math.max(E.player.vy, lift);
  E.player.grounded = false;
}

export function updateKnock(dt) {
  if (knock.t <= 0) return;
  const p = E.player;
  if (!p.alive || E.riding()) {
    knock.t = 0;
    return;
  }
  const k = knock.t / knock.T; // strongest at the start, easing out
  p.pos.x += knock.vx * k * dt;
  p.pos.z += knock.vz * k * dt;
  E.pushOut(p.pos, E.PLAYER_R, p.pos.y);
  const lim = E.half() - 0.8;
  p.pos.x = clamp(p.pos.x, -lim, lim);
  p.pos.z = clamp(p.pos.z, -lim, lim);
  knock.t -= dt;
}

export function resetKnock() {
  knock.t = 0;
}

/** Damage to you that knows whether it landed (a shield, a roll and the rest can stop it). */
export function hurtYou(amount, by) {
  const before = E.player.hp;
  E.hurtPlayer(amount, by);
  return E.player.hp < before;
}

/*
 * What updateZombies does to a body at the end of its frame, for a frame one of
 * the new kinds has taken over: the red of a hit fading, and the glow of a slow.
 */
export function settleBody(z, dt) {
  if (z.flash > 0) {
    z.flash = Math.max(0, z.flash - dt * 5);
    z.rig.uniforms.uFlash.value = z.flash;
  }
  const u = z.rig.uniforms.uShock.value;
  if ((z.slowUntil ?? 0) > E.game.time) u.setRGB(1, 0.42, 0.08).multiplyScalar(0.45);
  else u.setRGB(0, 0, 0);
}

/*
 * Pose one of the new kinds through src/gfx/anim.js, for a frame it has taken
 * over, reusing one state object rather than making one a frame. A body whose
 * legs a blast took is posed crawling whatever it is doing.
 */
const PS = { mode: "stand", phase: 0, kind: "", attack: -1, flinch: 0, flinchSide: 1, crawler: false };
export function poseAs(z, mode, attack = -1, flinch = z.flash) {
  PS.mode = mode;
  PS.phase = z.phase;
  PS.kind = z.kind;
  PS.attack = attack;
  PS.flinch = flinch;
  PS.flinchSide = z.flinchSide ?? 1;
  PS.crawler = !!z.crawler;
  poseZombie(z.rig, PS, z.persona, E.game.time);
}

/** Turn an angle toward another by at most `step`, the short way round. */
export function turnToward(from, to, step) {
  let d = to - from;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return from + clamp(d, -step, step);
}
