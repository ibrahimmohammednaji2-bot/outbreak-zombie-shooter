/*
 * The spitter, and its acid.
 *
 * Not a sniper. The Marksman hangs back at the treeline and a bullet either
 * finds you or does not; the spitter comes to the middle distance — ten to
 * fourteen metres, close enough to see its throat swell — stops there while it
 * can see you, and lobs. The glob flies a slow, visible arc and a green ring on
 * the ground says where it will come down, so it is dodged by moving, not by
 * luck. Where it lands it leaves a small burning puddle for a few seconds, and
 * standing in that hurts. Come at it and it gives ground; get right on top of
 * it and it claws like the rest.
 *
 * Globs and puddles are pooled (eight of each, made the first time one is
 * spat), so a crowd of spitters costs no garbage and no new materials mid-fight.
 */
import { E, V1, rand, clamp, cue, inArena, targetOf, pointInSolid, floorAt, hurtYou, settleBody, lineClear, poseAs } from "./enemy-world.js";
import { makeGlob, makeMarker, makePuddle, ACID_COLOUR } from "./enemy-look.js";
import * as THREE from "three";

const SPIT = {
  hold: 14, // stops coming once it is this close and can see you
  backOff: 9.5, // and gives a little ground inside this
  melee: 3.2, // closer than this it claws like any other
  range: 17, // the farthest it will lob from
  every: [3.4, 4.8], // seconds between globs
  windup: 0.6, // rearing back, the sac swelling: the warning
  gravity: 15, // a floaty lob, slow enough to read
  hit: 18, // a glob straight on you
};
const ACID = {
  radius: 1.5,
  life: 5.5,
  tick: 0.45, // how often standing in it burns
  burn: 7, // per tick
};
const POOL = 8;

const globs = [];
const puddles = [];
let acidCd = 0;

function pools() {
  if (globs.length) return;
  for (let i = 0; i < POOL; i++) {
    const g = { on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, mesh: makeGlob(), mark: makeMarker(), markT: 0 };
    E.scene.add(g.mesh, g.mark);
    globs.push(g);
    const p = { on: false, x: 0, y: 0, z: 0, age: 0, mesh: makePuddle() };
    E.scene.add(p.mesh);
    puddles.push(p);
  }
}

const AIM = new THREE.Vector3();

/** The spitter's frame. True when it has taken the frame over from updateZombies. */
export function spitterStep(z, dt, hordeK) {
  const s = (z.spit ??= { cd: rand(1.5, 3), wind: 0, see: false, look: 0 });
  const grp = z.group;
  const g = grp.position;
  // frozen, held in the beam, or after a decoy: none of its business now
  if (hordeK <= 0 || (z.para ?? 0) > 0 || (z.frozenUntil ?? 0) > E.game.time || E.lure() || !targetOf(AIM) || !E.player.alive) {
    s.wind = 0;
    return false;
  }
  const dx = AIM.x - g.x;
  const dz = AIM.z - g.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const ux = dx / dist;
  const uz = dz / dist;
  s.cd -= dt;

  // can it see you? A few times a second: nothing taller than a car between the two of you
  s.look -= dt;
  if (s.look <= 0) {
    s.look = rand(0.22, 0.32);
    s.see = dist <= SPIT.range && Math.abs(AIM.y - z.y) < 5 && lineClear(g.x, g.z, ux, uz, dist - 0.6, z.y, 1.3, 2.6);
  }

  // rearing back with a mouthful: it lets go at the end of the wind-up
  if (s.wind > 0) {
    s.wind -= dt;
    grp.rotation.y = Math.atan2(ux, uz);
    if (s.wind <= 0) launch(z, dist);
    return pose(z, dt, "stand", 1 - Math.max(0, s.wind) / SPIT.windup);
  }
  if (s.see && s.cd <= 0 && dist > SPIT.melee && z.grounded && !z.climbing && (z.leapT ?? 0) <= 0) {
    s.wind = SPIT.windup;
    s.cd = rand(SPIT.every[0], SPIT.every[1]);
    cue("gurgle", g.x, z.y + 1.5, g.z);
    grp.rotation.y = Math.atan2(ux, uz);
    return pose(z, dt, "stand", 0);
  }

  // keeping its distance: only while it can see you, on its feet, in the middle distance
  if (z.crawler || !s.see || dist > SPIT.hold || dist <= SPIT.melee || !z.grounded || z.climbing || (z.leapT ?? 0) > 0) return false;
  grp.rotation.y = Math.atan2(ux, uz);
  if (dist < SPIT.backOff) {
    // a step back, if there is level ground behind it to step onto
    const slow = (z.slowUntil ?? 0) > E.game.time ? 0.5 : 1;
    const step = z.speed * 0.6 * slow * dt;
    const nx = g.x - ux * step;
    const nz = g.z - uz * step;
    const floor = floorAt(nx, nz, z.radius, z.y + 0.3);
    if (Math.abs(floor - z.y) < 0.3 && inArena(nx, nz, 1.5) && !E.pathBlocked(g.x, g.z, -ux, -uz, z.y, z.radius, 1.2)) {
      g.x = nx;
      g.z = nz;
      E.pushOut(g, z.radius, z.y);
      z.y = floor;
      z.phase -= dt * z.speed * 0.6 * slow * 3.4;
      return pose(z, dt, "walk", -1);
    }
  }
  return pose(z, dt, "stand", -1);
}

/* How it looks: standing its ground, backing off, and rearing back to spit. */
function pose(z, dt, mode, spit) {
  z.group.position.y = z.y;
  settleBody(z, dt);
  poseAs(z, mode);
  if (spit >= 0) {
    // back it goes, mouth opening, then it all comes forward at once
    const b = z.rig.bones;
    const k = spit < 0.85 ? Math.sin((spit / 0.85) * Math.PI * 0.5) : 1 - (spit - 0.85) / 0.15;
    b.spine.rotation.x -= 0.22 * k;
    b.chest.rotation.x -= 0.3 * k;
    b.neck.rotation.x -= 0.35 * k;
    b.head.rotation.x -= 0.3 * k;
    b.jaw.rotation.x = Math.max(b.jaw.rotation.x, 0.15 + 0.55 * k);
  }
  swell(z, spit >= 0 ? spit : -1);
  if (z.rig.blob) z.rig.blob.visible = true;
  return true;
}

/* The throat sac: a slow throb, swelling hard before a glob. */
export function swell(z, k) {
  const sac = z.parts?.sac;
  if (!sac) return;
  const base = sac.userData.base;
  const throb = 1 + 0.06 * Math.sin(E.game.time * 3 + (z.persona?.seed ?? 0));
  const s = k >= 0 ? 1 + 0.75 * Math.sin(Math.min(1, k) * Math.PI * 0.5) : throb;
  sac.scale.set(base.x * s, base.y * s, base.z * s);
}

/* Off it goes: from the mouth, in an arc to your feet — a little ahead of where you are heading. */
function launch(z, dist) {
  pools();
  const gl = globs.find((x) => !x.on) ?? globs.reduce((a, b) => (a.life < b.life ? a : b));
  const p = E.player;
  const scale = z.group.scale.y;
  z.rig.bones.head.getWorldPosition(V1);
  const ry = z.group.rotation.y;
  V1.x += Math.sin(ry) * 0.22 * scale;
  V1.z += Math.cos(ry) * 0.22 * scale;
  V1.y -= 0.06 * scale;
  const flight = clamp(0.8 + dist * 0.045, 0.85, 1.55);
  const ax = p.pos.x + p.vel.x * flight * 0.45;
  const az = p.pos.z + p.vel.z * flight * 0.45;
  // on the bus the deck is the floor, and the obstacle grid knows nothing about it
  const ay = E.riding() ? p.pos.y : floorAt(ax, az, 0.2, p.pos.y + 0.3);
  const G = SPIT.gravity;
  gl.pos.copy(V1);
  gl.vel.set((ax - V1.x) / flight, (ay - V1.y) / flight + 0.5 * G * flight, (az - V1.z) / flight);
  gl.life = flight + 1.5;
  gl.on = true;
  gl.mesh.position.copy(V1);
  gl.mesh.visible = true;
  gl.markT = flight;
  gl.mark.position.set(ax, ay + 0.05, az);
  gl.mark.visible = !E.riding();
  cue("spit", V1.x, V1.y, V1.z);
}

/* Did a glob, here, just hit you? */
function onYou(pos) {
  const p = E.player;
  if (!p.alive) return false;
  const dx = pos.x - p.pos.x;
  const dz = pos.z - p.pos.z;
  return dx * dx + dz * dz < 0.5 * 0.5 && pos.y > p.pos.y - 0.1 && pos.y < p.pos.y + 1.85;
}

function retire(gl) {
  gl.on = false;
  gl.mesh.visible = false;
  gl.mark.visible = false;
}

function splash(gl, direct) {
  const at = gl.pos;
  const p = E.player;
  if (direct) hurtYou(SPIT.hit * (E.game.diff?.damage ?? 1), "a spitter");
  E.fx.explosion(V1.set(at.x, at.y + 0.05, at.z), 0.85, ACID_COLOUR);
  cue("splat", at.x, at.y, at.z);
  // a puddle where it came down — under you, if it was you it came down on
  if (direct) {
    if (!E.riding()) addPuddle(p.pos.x, floorAt(p.pos.x, p.pos.z, 0.3, p.pos.y + 0.3), p.pos.z);
  } else addPuddle(at.x, floorAt(at.x, at.z, 0.3, at.y + 0.3), at.z);
  retire(gl);
}

function addPuddle(x, y, z) {
  pools();
  const pd = puddles.find((q) => !q.on) ?? puddles.reduce((a, b) => (a.age > b.age ? a : b));
  pd.on = true;
  pd.x = x;
  pd.y = y;
  pd.z = z;
  pd.age = 0;
  pd.mesh.position.set(x, y + 0.035, z);
  pd.mesh.rotation.y = Math.random() * Math.PI * 2;
  pd.mesh.scale.setScalar(0.2);
  pd.mesh.visible = true;
}

/** Every frame of play: the globs in the air, and the puddles burning. */
export function updateAcid(dt) {
  if (!globs.length) return;
  const G = SPIT.gravity;
  for (const gl of globs) {
    if (!gl.on) continue;
    gl.life -= dt;
    gl.vel.y -= G * dt;
    // in short steps, so a quick glob cannot skip through a thin wall, or past you
    const n = Math.max(1, Math.ceil((gl.vel.length() * dt) / 0.22));
    const h = dt / n;
    let done = false;
    for (let i = 0; i < n && !done; i++) {
      gl.pos.addScaledVector(gl.vel, h);
      if (onYou(gl.pos)) {
        splash(gl, true);
        done = true;
      } else if (pointInSolid(gl.pos.x, gl.pos.y, gl.pos.z)) {
        gl.pos.addScaledVector(gl.vel, -h * 0.6); // back out of the wall before it bursts
        splash(gl, false);
        done = true;
      } else if (gl.pos.y <= floorAt(gl.pos.x, gl.pos.z, 0.05, gl.pos.y + 0.2)) {
        splash(gl, false);
        done = true;
      } else if (!inArena(gl.pos.x, gl.pos.z, 0.5) || gl.life <= 0) {
        retire(gl);
        done = true;
      }
    }
    if (done) continue;
    gl.mesh.position.copy(gl.pos);
    // it wobbles as it goes, and the ring where it will land pulses faster as it comes
    const w = 1 + 0.15 * Math.sin(gl.life * 30);
    gl.mesh.scale.set(w, 2 - w, w);
    gl.markT -= dt;
    const urgency = 1 - clamp(gl.markT / 1.5, 0, 1);
    gl.mark.material.opacity = 0.35 + 0.35 * Math.abs(Math.sin(E.game.time * (6 + urgency * 14)));
    gl.mark.scale.setScalar(1.15 - 0.3 * urgency);
  }

  acidCd = Math.max(0, acidCd - dt);
  const p = E.player;
  for (const pd of puddles) {
    if (!pd.on) continue;
    pd.age += dt;
    if (pd.age >= ACID.life) {
      pd.on = false;
      pd.mesh.visible = false;
      continue;
    }
    const grow = Math.min(1, pd.age / 0.25);
    const fade = pd.age > ACID.life - 0.8 ? (ACID.life - pd.age) / 0.8 : 1;
    pd.mesh.scale.setScalar((0.25 + 0.75 * grow) * ACID.radius * 0.5);
    pd.mesh.material.opacity = (0.78 + 0.12 * Math.sin(pd.age * 9)) * fade;
    // stood in: it burns, a few times a second, and it hisses
    if (acidCd <= 0 && p.alive && grow > 0.6 && fade > 0.35 && Math.abs(p.pos.y - pd.y) < 0.6) {
      const dx = p.pos.x - pd.x;
      const dz = p.pos.z - pd.z;
      if (dx * dx + dz * dz < (ACID.radius * 0.92) ** 2) {
        acidCd = ACID.tick;
        hurtYou(ACID.burn * (E.game.diff?.damage ?? 1), "a spitter's acid");
        cue("sizzle", p.pos.x, p.pos.y + 0.2, p.pos.z);
      }
    }
  }
}

/** Clear the acid away round a point (a revive), or everywhere. */
export function clearAcid(x = null, z = null, r = Infinity) {
  for (const gl of globs) if (gl.on && (x == null || Math.hypot(gl.pos.x - x, gl.pos.z - z) < r)) retire(gl);
  for (const pd of puddles) {
    if (!pd.on || (x != null && Math.hypot(pd.x - x, pd.z - z) >= r)) continue;
    pd.on = false;
    pd.mesh.visible = false;
  }
  acidCd = 0;
}

/** For the tests: what is in the air and on the ground. */
export const acidState = () => ({
  globs: globs.filter((g) => g.on).map((g) => ({ x: g.pos.x, y: g.pos.y, z: g.pos.z })),
  puddles: puddles.filter((p) => p.on).map((p) => ({ x: p.x, y: p.y, z: p.z, age: p.age })),
});

/** For the tests: put a puddle down here. */
export const puddleAt = (x, y, z) => addPuddle(x, y, z);
