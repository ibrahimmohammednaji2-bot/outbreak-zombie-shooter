/*
 * The leaper: a runner that goes OVER things.
 *
 * Every zombie can hop a knee-high crate (updateZombies in main.js), and the
 * hopper bounds along open ground. The leaper is about walls. When a wall, a
 * fence, a car or a hedge stands between it and you, the others turn and look
 * for the way round; the leaper runs straight at it, crouches, and clears it in
 * one arc, landing on the far side with a thud.
 *
 * It never ends up inside anything. Before it commits it walks the whole arc
 * through the game's own collision (the same boxes, tops and bottoms everything
 * else collides with), sample by sample, and checks the spot it lands on has
 * room to stand and is on the map. If no arc is clean — a roof over the far
 * side, a building too tall, a wall right up against another — it does not
 * jump; it goes round like everyone else. In the air it follows exactly the arc
 * that was checked, not an integration that drifts at a low frame rate.
 *
 *   approach  to the take-off point, a couple of metres short of the wall
 *   crouch    a beat to gather itself — the warning, with a screech
 *   flight    the checked arc, legs tucked
 *   land      a thud, dust, a moment to straighten up; then it carries on
 */
import { E, V1, V2, rand, clamp, cue, inArena, targetOf, solidTop, floorAt, settleBody, poseAs } from "./enemy-world.js";

const VAULT = {
  every: 0.3, // seconds between looks for a wall worth clearing
  reach: 18, // only for a target this close
  scan: 12, // how far along the line it looks for the far side
  rise: 4.6, // the tallest thing it will go over, above its feet
  crouch: 0.34,
  land: 0.28,
  gravity: 26, // a little heavier than yours: a leap that snaps, not floats
  cooldown: 1.2,
  approachFor: 2.5, // the longest it will spend getting to its take-off point
};

const T = V2; // where it is going (scratch)

/** The leaper's frame. True when it has taken the frame over from updateZombies. */
export function leaperStep(z, dt, hordeK) {
  const v = z.vault;
  if (v) return vaultStep(z, v, dt);

  z.vaultCd = (z.vaultCd ?? rand(0.2, 0.8)) - dt;
  if (z.vaultCd > 0) return false;
  z.vaultCd = VAULT.every;
  if (z.crawler || !z.grounded || z.climbing || (z.leapT ?? 0) > 0) return false;
  if (hordeK <= 0 || (z.para ?? 0) > 0 || (z.stun ?? 0) > 0) return false;
  // the way it would walk is shut (main.js works that out a few times a second)
  if (!z.blocked) return false;
  if (!targetOf(T)) return false;

  const g = z.group.position;
  const dx = T.x - g.x;
  const dz = T.z - g.z;
  const dist = Math.hypot(dx, dz);
  if (dist > VAULT.reach || dist < 2.2) return false;
  // up onto a roof or a floor is the ordinary leap and climb, not this
  if (Math.abs(T.y - z.y) > 2.2) return false;

  const plan = findWall(z, dx / dist, dz / dist, dist);
  if (!plan) return false;
  z.vault = plan;
  return vaultStep(z, plan, 0);
}

/*
 * Walk the line toward the target: where the body first meets something solid,
 * how tall that is, and where the far side is clear again.
 */
function findWall(z, ux, uz, dist) {
  const g = z.group.position;
  const y0 = z.y;
  const r = z.radius;
  let wallAt = -1;
  let freeAt = -1;
  let top = y0;
  const lim = Math.min(VAULT.scan, dist + 1.5);
  for (let s = 0.3; s <= lim; s += 0.25) {
    const hit = solidTop(g.x + ux * s, g.z + uz * s, y0, r, 1.75);
    if (hit > -Infinity) {
      if (wallAt < 0) wallAt = s;
      top = Math.max(top, hit);
    } else if (wallAt >= 0) {
      freeAt = s;
      break;
    }
  }
  if (wallAt < 0 || freeAt < 0) return null;
  if (top - y0 > VAULT.rise) return null; // too tall: round it goes
  return {
    stage: "approach",
    t: 0,
    ux,
    uz,
    top,
    // measured along the line from where it stood when it saw the wall
    wallAt,
    freeAt,
    // how far short of the wall it takes off: further for a taller wall
    takeoff: clamp(1.1 + (top - y0) * 0.38, 1.3, 2.9),
    sx: g.x,
    sz: g.z,
  };
}

/* How far it has come along its line since it saw the wall. */
const along = (z, v) => (z.group.position.x - v.sx) * v.ux + (z.group.position.z - v.sz) * v.uz;

function vaultStep(z, v, dt) {
  const grp = z.group;
  const g = grp.position;
  // legs gone in the middle of it, or turned to your side: the arc is over, gravity has it
  if (z.crawler || z.friend) return letGo(z, v);
  v.t += dt;
  grp.rotation.y = Math.atan2(v.ux, v.uz);

  if (v.stage === "approach") {
    // something stopped it (a freeze, the beam): think again later
    if ((z.para ?? 0) > 0 || (z.frozenUntil ?? 0) > E.game.time) return letGo(z, v);
    const gone = along(z, v);
    const left = v.wallAt - v.takeoff - gone; // to the take-off point: ahead (+) or behind (-)
    if (Math.abs(left) <= 0.1) {
      // in place: can it actually make it from here?
      const arc = planArc(z, v, gone);
      if (!arc) {
        z.vault = null;
        z.vaultCd = 2.5; // no clean way over: round it goes, and it does not ask again at once
        return false;
      }
      Object.assign(v, arc, { stage: "crouch", t: 0 });
      cue("whoosh", g.x, z.y + 1, g.z);
      E.sfx.screech(V1.set(g.x, z.y + 1.5, g.z), (z.persona?.seed ?? 50) / 100);
      return pose(z, v, dt);
    }
    if (v.t > VAULT.approachFor) return letGo(z, v);
    // to the take-off point at a run — or a few steps back, if it is already too close
    const slow = (z.slowUntil ?? 0) > E.game.time ? 0.5 : 1;
    const speed = z.speed * slow * (left < 0 ? 0.55 : 1);
    const step = Math.sign(left) * Math.min(Math.abs(left), speed * dt);
    g.x += v.ux * step;
    g.z += v.uz * step;
    E.pushOut(g, z.radius, z.y);
    const h = E.half() - 1;
    g.x = clamp(g.x, -h, h);
    g.z = clamp(g.z, -h, h);
    // pushed off its line (a corner, a crate): not this wall after all
    if (Math.abs((g.x - v.sx) * v.uz - (g.z - v.sz) * v.ux) > 0.6) return letGo(z, v);
    z.phase += dt * speed * 3.4 * Math.sign(left);
    return pose(z, v, dt);
  }

  if (v.stage === "crouch") {
    if (v.t >= VAULT.crouch) {
      v.stage = "flight";
      v.t = 0;
      z.grounded = false;
      z.leapT = 0;
    }
    return pose(z, v, dt);
  }

  if (v.stage === "flight") {
    const t = Math.min(v.t, v.T);
    g.x = v.x0 + v.ux * v.vh * t;
    g.z = v.z0 + v.uz * v.vh * t;
    z.y = v.y0 + v.vy * t - 0.5 * VAULT.gravity * t * t;
    z.vy = v.vy - VAULT.gravity * t;
    if (v.t >= v.T) {
      // down, exactly where the arc was checked to end
      z.y = v.y1;
      z.vy = 0;
      z.grounded = true;
      v.stage = "land";
      v.t = 0;
      cue("thud", g.x, z.y, g.z);
      E.fx.dirt(V1.set(g.x, z.y + 0.05, g.z), 12);
      // its stuck-watch starts again from here, not from the far side of the wall
      z.lastX = g.x;
      z.lastZ = g.z;
      z.stuckFor = 0;
    }
    return pose(z, v, dt);
  }

  // landed: a moment to straighten up, then the ordinary chase again
  if (v.t >= VAULT.land) {
    z.vault = null;
    z.vaultCd = VAULT.cooldown;
    z.blocked = false;
    return false;
  }
  return pose(z, v, dt);
}

/* Let go: whatever height it is at, the ordinary fall takes it from here. */
function letGo(z, v) {
  z.vault = null;
  z.vaultCd = 1.5;
  if (v.stage === "flight") {
    z.grounded = false;
    z.leapT = 0;
  }
  return false;
}

/*
 * The arc from here to a spot past the wall.
 *
 * Over the stretch where the body is above the wall — from `a`, where its
 * front edge first reaches over the near face, to `b`, where its back edge
 * leaves the far one — the feet must stay above the top with room to spare. A
 * thrown arc is highest in the middle, so it is enough to be high enough at
 * both ends of that stretch, and that gives the shortest flight time that
 * works for a given landing spot. Landing spots further out make a flatter,
 * lower arc, so those are tried first; the first one whose every sample
 * through the game's own collision is clear wins.
 */
function planArc(z, v, gone) {
  const g = z.group.position;
  const y0 = z.y;
  const r = z.radius;
  const G = VAULT.gravity;
  const a = v.wallAt - gone - 0.2;
  const b = v.freeAt - gone - 0.2; // past the last sample that still overlapped
  if (a < 0.6 || b <= a) return null; // too close to the wall to get up in time
  const H = v.top + 0.35;
  for (const extra of [1.6, 2.4, 1.0, 3.2]) {
    const L = b + 0.2 + extra;
    if (L > VAULT.scan + 3) continue;
    const lx = g.x + v.ux * L;
    const lz = g.z + v.uz * L;
    if (!inArena(lx, lz, 1.5)) continue;
    // the floor over there, and room to stand on it
    const y1 = floorAt(lx, lz, r, y0 + 0.6);
    if (Math.abs(y1 - y0) > 1.2) continue;
    if (solidTop(lx, lz, y1, r + 0.1, 1.75) > -Infinity) continue;
    // y(s) = y0 + (y1 - y0) s/L + (G/2) s (L - s) (T/L)²: high enough at a and at b
    let T2 = 0;
    for (const s of [a, b]) {
      const need = H - y0 - ((y1 - y0) * s) / L;
      if (need > 0) T2 = Math.max(T2, (2 * L * L * need) / (G * s * (L - s)));
    }
    const Tf = Math.max(0.55, Math.sqrt(T2) * 1.04);
    const vh = L / Tf;
    const vy = (y1 - y0) / Tf + 0.5 * G * Tf;
    if ((vy * vy) / (2 * G) > VAULT.rise + 1.6) continue; // a leap, not a launch
    if (clearArc(g.x, g.z, y0, v.ux, v.uz, vh, vy, G, Tf, r)) return { x0: g.x, z0: g.z, y0, y1, vh, vy, T: Tf };
  }
  return null;
}

/* Every fifteen centimetres or so along the arc: is the body (legs tucked) clear of everything? */
function clearArc(x0, z0, y0, ux, uz, vh, vy, G, Tf, r) {
  const n = Math.ceil((Tf * Math.max(vh, Math.abs(vy))) / 0.15);
  for (let i = 1; i < n; i++) {
    const t = (i / n) * Tf;
    const x = x0 + ux * vh * t;
    const z = z0 + uz * vh * t;
    const y = y0 + vy * t - 0.5 * G * t * t;
    if (!inArena(x, z, 1)) return false;
    // the first and last moments are the floor it leaves and lands on
    const step = t < 0.08 || t > Tf - 0.08 ? E.STEP : 0.1;
    if (solidTop(x, z, y, r * 0.85, 1.55, step) > -Infinity) return false;
  }
  return true;
}

/* How it looks doing it: running at the wall, gathered low, tucked in the air, landing heavy. */
function pose(z, v, dt) {
  const grp = z.group;
  grp.position.y = z.y;
  const mode = v.stage === "flight" ? "air" : v.stage === "approach" ? "run" : "stand";
  settleBody(z, dt);
  poseAs(z, mode);
  const b = z.rig.bones;
  if (v.stage === "crouch" || v.stage === "land") {
    // sunk on its haunches: deepest at the end of the crouch, and as it lands
    const k = v.stage === "crouch" ? Math.min(1, v.t / VAULT.crouch) : 1 - Math.min(1, v.t / VAULT.land);
    b.hips.position.y -= 0.28 * k;
    b.thighL.rotation.x -= 1.05 * k;
    b.thighR.rotation.x -= 1.05 * k;
    b.shinL.rotation.x += 1.6 * k;
    b.shinR.rotation.x += 1.6 * k;
    b.footL.rotation.x -= 0.55 * k;
    b.footR.rotation.x -= 0.55 * k;
    b.spine.rotation.x += 0.45 * k;
    b.chest.rotation.x += 0.2 * k;
  } else if (v.stage === "flight") {
    // reaching for the far side
    b.spine.rotation.x += 0.25;
  }
  if (z.rig.blob) z.rig.blob.visible = v.stage !== "flight";
  return true;
}

/** A leaper killed in the air falls, rather than lying dead on nothing. */
export function leaperFalls(z, dt) {
  if (z.grounded !== false && !z.vault) return;
  z.vault = null;
  const floor = floorAt(z.group.position.x, z.group.position.z, z.radius, z.y);
  // a body does not go on rising once it is dead
  z.vy = Math.min(0, z.vy ?? 0) - VAULT.gravity * dt;
  z.y = Math.max(floor, z.y + z.vy * dt);
  if (z.y <= floor + 0.001) {
    z.y = floor;
    z.vy = 0;
    z.grounded = true;
  }
}
