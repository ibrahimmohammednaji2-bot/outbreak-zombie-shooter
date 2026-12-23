/*
 * Boss waves.
 *
 * Every tenth wave one of three bosses joins it — the Ash Giant on 10, 40, 70…,
 * the Bone King on 20, 50, 80…, the Scrap Brute on 30, 60, 90… — climbing out
 * of the ground a little way from you once the first few of the wave are up.
 * It is one of the wave: the count of what is left includes it, and the wave
 * does not end until it is dead.
 *
 * Each has the same three moves on a timer, and leans on one of them:
 *
 *   ground slam  it rears up with both fists over its head while a red circle
 *                fills in round its feet; when the circle is full it brings
 *                them down, and anyone inside is hurt and thrown clear
 *   roar         it throws its head back and bellows, and a few more of the
 *                dead come up out of the ground round it
 *   charge       it lowers its head and paws the ground while a red lane is
 *                drawn from its feet toward you; then it runs the lane. Step
 *                out of it. A charge that ends in a wall leaves it dazed, with
 *                its back to you
 *
 * Every move is warned three ways — a wind-up you can see, a sound, and a mark
 * on the ground — and the name of the move shows on its health bar.
 *
 * What one blow can do to it is capped (`BOSS.blow`), so an instant-kill
 * round, a Money Crab friend, the Rocket Box or a Ray Gun before wave 15 cannot
 * drop it at a stroke; and the things that simply "kill anything" (a nuke, a
 * revive clearing the crowd, the prisoner, a roll) take a share instead
 * (`shrugsOffKill` in src/enemies.js). It cannot be turned by the money ray.
 *
 * When it dies: points, coins the way a wave pays them (three waves' worth),
 * "BOSS DEFEATED" where its health bar was, and emit("boss:kill").
 */
import { emit } from "./events.js";
import { E, V1, rand, clamp, cue, inArena, solidTop, floorAt, knockPlayer, hurtYou, settleBody, poseAs } from "./enemy-world.js";
import { makeDangerRing, makeLane } from "./enemy-look.js";
import { clearAcid } from "./enemy-acid.js";

/*
 * The three, in turn. `likes` weighs the moves; `glow` is the colour that
 * crawls in veins over its skin (the same uniform the Wind Cannon's crackle
 * uses); `plate` is how much of a round from the front its armour lets through.
 */
export const BOSSES = [
  { id: "ashgiant", name: "THE ASH GIANT", short: "ASH GIANT", likes: { slam: 3, roar: 1, charge: 2 }, glow: [0.42, 0.13, 0.015], mark: 0xff4a1a },
  { id: "boneking", name: "THE BONE KING", short: "BONE KING", likes: { slam: 2, roar: 3, charge: 1 }, glow: [0.13, 0.05, 0.22], mark: 0xd040ff },
  { id: "scrapbrute", name: "THE SCRAP BRUTE", short: "SCRAP BRUTE", likes: { slam: 1, roar: 1, charge: 3 }, glow: null, mark: 0xff3a2a, plate: 0.5 },
];
const BY_ID = Object.fromEntries(BOSSES.map((b) => [b.id, b]));
export const isBossKind = (kind) => kind in BY_ID;
export const plateShare = (kind) => BY_ID[kind]?.plate ?? 1;

export const BOSS = {
  every: 10, // a boss joins every tenth wave
  after: 3, // this many of the wave come up before it
  firstMove: 2.5, // seconds after it is out of the ground before its first move
  gap: [3.4, 5.2], // seconds between moves
  blow: 0.05, // the most of its health any one blow can take
  instaBlow: 0.02, // what an instant-kill round takes, at most
  powerShare: 0.2, // the most a hero's powers (Z moves, machines, songs) take in a burst,
  powerWindow: 10, // and the seconds it takes them to be allowed that much again (enemies.js powerTaken)
  shrug: 0.06, // what a "kills anything" takes instead of its life
  shrugEvery: 0.75, // and no more often than this
  radius: 0.8, // for walking: it fits through a doorway the Big Dude cannot
  points: (wave) => Math.min(6000, 2000 + wave * 50),
  // three waves' worth of the coins a cleared wave pays on this difficulty
  coins: (diff) => 3 * (diff?.coins ?? E.COINS_PER_WAVE),
};
// `throw` is the speed you are thrown at: about four metres for a slam at its feet
const SLAM = { reach: 6.5, radius: 6.5, wind: 1.1, fall: 0.14, after: 0.75, dmg: 45, throw: 18, lift: 6.5 };
const ROAR = { wind: 0.7, dur: 1.5, every: 14, calls: 3 };
const CHARGE = { min: 7, max: 26, wind: 1.2, speed: 13, dmg: 55, after: 0.5, daze: 1.8, len: 24, width: 2.6, throw: 17, lift: 6 };

export const isBossWave = (wave) => wave >= BOSS.every && wave % BOSS.every === 0;
export const bossFor = (wave) => BOSSES[(Math.floor(wave / BOSS.every) - 1) % BOSSES.length];

const bosses = []; // the ones this run has had: alive, or dead and not yet tidied away
let owed = null; // the boss the current wave still has to send: { kind, wave, seen }

/* ── the wave's boss: owed when the wave starts, sent once a few of it are up ── */

/** A wave has started: if it is a boss wave, the boss is one more of it. */
export function bossWaveStarts(wave) {
  owed = null;
  if (!isBossWave(wave)) return;
  owed = { kind: bossFor(wave).id, wave, seen: 0 };
  E.game.toSpawn += 1;
}

/** Asked by spawnZombie: is this spawn the boss? Never later than the wave's last spawn. */
export function nextBossKind(wave) {
  if (!owed || owed.wave !== wave) return null;
  owed.seen++;
  if (owed.seen <= BOSS.after && E.game.toSpawn > 1) return null;
  const kind = owed.kind;
  owed = null;
  return kind;
}

export const bossOwed = () => (owed ? { ...owed } : null);

/** A boss has just been made by spawnZombie: its own state, and somewhere near you to come up. */
export function bossSpawned(z) {
  const def = BY_ID[z.kind];
  z.waveBoss = true;
  z.radius = BOSS.radius;
  // a heavy walk, arms hanging (src/gfx/anim.js)
  z.persona.big = true;
  z.persona.arms = 2;
  z.persona.hunch = 0.32;
  z.ai = {
    def,
    attack: null,
    next: E.game.time + E.RISE_TIME + BOSS.firstMove,
    roarAt: E.game.time,
    daze: 0,
    killAt: -99,
    rewarded: false,
    ring: null,
    pulse: null,
    lane: null,
    stomp: 0,
  };
  comeUpNear(z, 16, 28);
  bosses.push(z);
  // the short name: the banner is half the screen wide, and the full one is on the bar
  E.banner(def.short, 2800);
  E.toast("A BOSS — KILL IT TO END THE WAVE");
  cue("boss");
  emit("boss:spawn", { boss: def.id, wave: E.game.wave });
}

/*
 * Out of the ground somewhere you will see it: clear of walls, on the open
 * floor, on the map, off the bus and out of any lava — or, if nowhere near you
 * will do, where spawnZombie already put it, out on the edge.
 */
function comeUpNear(z, near, far) {
  const p = E.player.pos;
  for (let i = 0; i < 48; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = rand(near, far);
    const x = p.x + Math.cos(a) * d;
    const zz = p.z + Math.sin(a) * d;
    if (!inArena(x, zz, 4)) continue;
    // room to stand, by the obstacle grid (the whole list is a couple of thousand boxes)
    if (solidTop(x, zz, 0, 1.2, 1.5) > -Infinity) continue;
    if (floorAt(x, zz, 1, 0.5) > 0.3) continue;
    if (E.inLava(x, zz) || E.onBus(x, zz)) continue;
    z.group.position.x = x;
    z.group.position.z = zz;
    z.lastX = x;
    z.lastZ = zz;
    break;
  }
  const g = z.group.position;
  E.fx.dirt(V1.set(g.x, 0.15, g.z), 24);
  E.sfx.dig(V1.set(g.x, 0.3, g.z));
}

/* ── its frame ── */

/** The boss's frame. True when it has taken the frame over from updateZombies. */
export function bossStep(z, dt, hordeK) {
  const ai = z.ai;
  if (!ai) return false;
  // frozen solid: whatever it was doing waits. The Wind Cannon's beam only slows
  // its walk — something this size pushes through the wind, or one weapon would
  // hold it helpless for the whole fight
  const stopped = hordeK <= 0 || (z.frozenUntil ?? 0) > E.game.time;
  if (ai.attack) return stopped ? false : runMove(z, ai, dt);
  if (ai.daze > 0) {
    if (stopped) return false;
    ai.daze -= dt;
    return pose(z, dt, "stand", -1, dazed);
  }
  if (stopped || z.crawler || !z.grounded || z.climbing || (z.leapT ?? 0) > 0) return false;
  if (E.game.time < ai.next) return false;
  const move = chooseMove(z, ai);
  if (!move) {
    ai.next = E.game.time + 0.6;
    return false;
  }
  ai.attack = move;
  startMove(z, ai, move);
  return runMove(z, ai, 0);
}

/* Which move, if any: what is in reach, weighted by what this boss likes. */
function chooseMove(z, ai) {
  if (E.hidden() || E.lure() || !E.player.alive || E.tutHolding()) return null;
  const g = z.group.position;
  const p = E.player.pos;
  const dx = p.x - g.x;
  const dz = p.z - g.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const dy = p.y - z.y;
  if (dist > 42) return null;
  const w = ai.def.likes;
  const opts = [];
  if (w.slam > 0 && dist <= SLAM.reach && Math.abs(dy) < 2.5) opts.push(["slam", w.slam * 2]);
  const len = Math.min(dist + 4, CHARGE.len);
  if (w.charge > 0 && dist >= CHARGE.min && dist <= CHARGE.max && Math.abs(dy) < 1.2 && laneClear(g, dx / dist, dz / dist, len, z.y)) opts.push(["charge", w.charge]);
  if (w.roar > 0 && E.game.time - ai.roarAt > ROAR.every && room() >= 2) opts.push(["roar", w.roar]);
  if (!opts.length) return null;
  let r = Math.random() * opts.reduce((n, o) => n + o[1], 0);
  let kind = opts[0][0];
  for (const [k, wt] of opts) {
    r -= wt;
    if (r <= 0) {
      kind = k;
      break;
    }
  }
  if (kind === "charge") return { kind, t: 0, ux: dx / dist, uz: dz / dist, len, run: 0, hit: false, ran: false };
  if (kind === "slam") return { kind, t: 0, hit: false };
  return { kind, t: 0, sounded: false, called: false };
}

/* Nothing in the way of a charge, all the way down the lane, and the lane on the map. */
function laneClear(g, ux, uz, len, y) {
  if (!inArena(g.x + ux * len, g.z + uz * len, 2)) return false;
  return !E.pathBlocked(g.x, g.z, ux, uz, y, BOSS.radius, len);
}

const room = () => E.MAX_LIVE - E.liveCount();

function marks(z, ai) {
  if (ai.ring) return;
  ai.ring = makeDangerRing(ai.def.mark);
  ai.pulse = makeDangerRing(0xffe0a0);
  ai.lane = makeLane(ai.def.mark);
  E.scene.add(ai.ring.group, ai.pulse.group, ai.lane);
}

function startMove(z, ai, m) {
  marks(z, ai);
  const g = z.group.position;
  if (m.kind === "slam") {
    ai.ring.group.position.set(g.x, z.y + 0.06, g.z);
    ai.ring.edge.scale.setScalar(SLAM.radius);
    ai.ring.disc.scale.setScalar(0.01);
    ai.ring.group.visible = true;
    E.sfx.growl(V1.set(g.x, z.y + 3, g.z), 0.05);
  } else if (m.kind === "roar") {
    E.sfx.growl(V1.set(g.x, z.y + 3, g.z), 0.02);
  } else {
    z.group.rotation.y = Math.atan2(m.ux, m.uz);
    ai.lane.position.set(g.x, z.y + 0.07, g.z);
    ai.lane.rotation.y = Math.atan2(m.ux, m.uz);
    ai.lane.scale.set(CHARGE.width, 1, m.len);
    ai.lane.material.map.repeat.set(1, m.len / CHARGE.width);
    ai.lane.visible = true;
    E.sfx.screech(V1.set(g.x, z.y + 3, g.z), 0.03);
    E.sfx.dig(V1.set(g.x, z.y + 0.2, g.z));
  }
}

function endMove(z, ai) {
  ai.attack = null;
  ai.next = E.game.time + rand(BOSS.gap[0], BOSS.gap[1]);
  if (ai.ring) {
    ai.ring.group.visible = false;
    ai.lane.visible = false;
  }
}

function runMove(z, ai, dt) {
  const m = ai.attack;
  m.t += dt;
  if (m.kind === "slam") return slam(z, ai, m, dt);
  if (m.kind === "roar") return roar(z, ai, m, dt);
  return charge(z, ai, m, dt);
}

/* ── the ground slam ── */

function slam(z, ai, m, dt) {
  const g = z.group.position;
  const k = Math.min(1, m.t / SLAM.wind);
  // the circle fills in as the fists go up; it flickers faster as it closes
  if (!m.hit) {
    ai.ring.disc.scale.setScalar(Math.max(0.01, SLAM.radius * k));
    ai.ring.edge.material.opacity = 0.55 + 0.4 * Math.abs(Math.sin(m.t * (8 + k * 18)));
    ai.ring.disc.material.opacity = 0.1 + 0.16 * k;
  }
  if (!m.hit && m.t >= SLAM.wind + SLAM.fall) {
    m.hit = true;
    slamLands(z, ai);
  }
  // the shockwave rolling out from it
  if (m.hit) {
    const s = Math.min(1, (m.t - SLAM.wind - SLAM.fall) / 0.35);
    ai.pulse.group.visible = s < 1;
    ai.pulse.group.position.set(g.x, z.y + 0.08, g.z);
    ai.pulse.edge.scale.setScalar(1 + s * SLAM.radius);
    ai.pulse.edge.material.opacity = 0.9 * (1 - s);
    ai.pulse.disc.material.opacity = 0.25 * (1 - s);
    ai.pulse.disc.scale.setScalar(1 + s * SLAM.radius);
  }
  if (m.t >= SLAM.wind + SLAM.fall + SLAM.after) endMove(z, ai);
  // fists up while the circle fills, down through it, then a heavy straightening
  const a = m.t < SLAM.wind ? 0.33 * k : m.t < SLAM.wind + SLAM.fall ? 0.33 + 0.3 * ((m.t - SLAM.wind) / SLAM.fall) : 0.63 + 0.37 * Math.min(1, (m.t - SLAM.wind - SLAM.fall) / SLAM.after);
  const lean = m.t < SLAM.wind ? -0.3 * k : m.hit ? 0.35 * (1 - Math.min(1, (m.t - SLAM.wind - SLAM.fall) / SLAM.after)) : 0.35;
  return pose(z, dt, "stand", a, leaning, lean);
}

/* Reared back (a negative lean) or bent forward over its fists. */
function leaning(b, lean) {
  b.spine.rotation.x += lean;
  b.chest.rotation.x += lean * 0.6;
}

function slamLands(z, ai) {
  const g = z.group.position;
  ai.ring.group.visible = false;
  E.sfx.explosion(V1.set(g.x, z.y + 0.5, g.z));
  cue("thud", g.x, z.y, g.z);
  E.fx.dirt(V1.set(g.x, z.y + 0.1, g.z), 28);
  E.fx.explosion(V1.set(g.x, z.y + 0.2, g.z), 1.6, 0xffd8a8);
  const p = E.player;
  const dx = p.pos.x - g.x;
  const dz = p.pos.z - g.z;
  const d = Math.hypot(dx, dz);
  if (p.alive && d < SLAM.radius && Math.abs(p.pos.y - z.y) < 2.4) {
    const near = d < SLAM.radius * 0.5 ? 1 : 0.6;
    if (hurtYou(SLAM.dmg * near * (E.game.diff?.damage ?? 1), ZLABEL(z))) {
      knockPlayer(dx || 0.01, dz, SLAM.throw * (1 - (d / SLAM.radius) * 0.45), SLAM.lift);
    }
  }
  // your zombie friends are in this too
  for (const f of E.zombies) {
    if (!f.friend || f.dying > 0) continue;
    if (Math.hypot(f.group.position.x - g.x, f.group.position.z - g.z) < SLAM.radius) E.hurtFriend(f, f.maxHp * 0.6);
  }
}

/* ── the roar ── */

function roar(z, ai, m, dt) {
  const g = z.group.position;
  if (!m.sounded && m.t >= ROAR.wind) {
    m.sounded = true;
    cue("roar", g.x, z.y + 3.5, g.z);
  }
  if (!m.called && m.t >= ROAR.wind + 0.35) {
    m.called = true;
    callUp(z);
  }
  // a pale ring rolling out with the sound
  if (m.sounded) {
    const s = Math.min(1, (m.t - ROAR.wind) / 0.9);
    ai.pulse.group.visible = s < 1;
    ai.pulse.group.position.set(g.x, z.y + 0.08, g.z);
    ai.pulse.edge.scale.setScalar(1 + s * 16);
    ai.pulse.edge.material.opacity = 0.7 * (1 - s);
    ai.pulse.disc.material.opacity = 0;
  }
  if (m.t >= ROAR.wind + ROAR.dur) {
    ai.roarAt = E.game.time;
    endMove(z, ai);
  }
  // breath gathered with the head down, then thrown back, arms out, mouth wide
  const gather = Math.min(1, m.t / ROAR.wind);
  const out = m.t < ROAR.wind ? 0 : Math.min(1, (m.t - ROAR.wind) / 0.2) * (1 - Math.max(0, (m.t - ROAR.wind - ROAR.dur + 0.3) / 0.3));
  return pose(z, dt, "stand", m.t < ROAR.wind ? -1 : 0.3, roaring, gather, out);
}

function roaring(b, gather, out) {
  b.spine.rotation.x += 0.3 * gather * (1 - out) - 0.25 * out;
  b.chest.rotation.x += 0.2 * gather * (1 - out) - 0.3 * out;
  b.neck.rotation.x -= 0.55 * out;
  b.head.rotation.x -= 0.5 * out + Math.sin(E.game.time * 40) * 0.03 * out;
  b.jaw.rotation.x = Math.max(b.jaw.rotation.x, 0.95 * out);
}

/* A few more of the dead, up out of the ground round it: as many as the crowd has room for. */
function callUp(z) {
  const g = z.group.position;
  const insane = E.game.diff?.id === "insane";
  const n = Math.min(ROAR.calls + (insane ? 1 : 0), room());
  const p = E.player.pos;
  for (let i = 0; i < n; i++) {
    for (let tries = 0; tries < 14; tries++) {
      const a = Math.random() * Math.PI * 2;
      const d = rand(3.5, 7.5);
      const x = g.x + Math.cos(a) * d;
      const zz = g.z + Math.sin(a) * d;
      if (!inArena(x, zz, 3) || solidTop(x, zz, 0, 0.9, 1.5) > -Infinity || floorAt(x, zz, 0.5, 0.5) > 0.3) continue;
      if (Math.hypot(x - p.x, zz - p.z) < 4 || E.inLava(x, zz)) continue;
      const m = E.spawnZombie(E.game.wave, E.rollKind());
      m.group.position.x = x;
      m.group.position.z = zz;
      m.lastX = x;
      m.lastZ = zz;
      E.fx.dirt(V1.set(x, 0.15, zz), 14);
      E.sfx.dig(V1.set(x, 0.3, zz));
      break;
    }
  }
  E.syncHud();
}

/* ── the charge ── */

function charge(z, ai, m, dt) {
  const grp = z.group;
  const g = grp.position;
  grp.rotation.y = Math.atan2(m.ux, m.uz);
  if (m.t < CHARGE.wind) {
    // the lane: chevrons crawling toward you, faster as it is about to go
    const k = m.t / CHARGE.wind;
    ai.lane.material.map.offset.y += dt * (1 + k * 4);
    ai.lane.material.opacity = 0.45 + 0.4 * Math.abs(Math.sin(m.t * (6 + k * 14)));
    if (m.t > 0.55 && !m.pawed) {
      m.pawed = true;
      E.sfx.dig(V1.set(g.x, z.y + 0.2, g.z));
    }
    return pose(z, dt, "stand", -1, pawing, k, m.t);
  }
  if (!m.ran) {
    m.ran = true;
    cue("whoosh", g.x, z.y + 1, g.z);
  }
  const slow = (z.slowUntil ?? 0) > E.game.time ? 0.5 : 1;
  const step = CHARGE.speed * slow * dt;
  const bx = g.x;
  const bz = g.z;
  g.x += m.ux * step;
  g.z += m.uz * step;
  E.pushOut(g, z.radius, z.y);
  const moved = (g.x - bx) * m.ux + (g.z - bz) * m.uz;
  const h = E.half() - 1.5;
  const wall = (step > 0.001 && moved < step * 0.4) || Math.abs(g.x) > h || Math.abs(g.z) > h;
  g.x = clamp(g.x, -h, h);
  g.z = clamp(g.z, -h, h);
  m.run += Math.max(0, moved);
  z.y = floorAt(g.x, g.z, z.radius, z.y + E.STEP);
  z.phase += dt * 16;
  // the lane shortens behind it as it runs
  ai.lane.position.set(g.x, z.y + 0.07, g.z);
  ai.lane.scale.z = Math.max(0.01, m.len - m.run);
  ai.stomp -= dt;
  if (ai.stomp <= 0) {
    ai.stomp = 0.2;
    E.sfx.shuffle(V1.set(g.x, z.y + 0.1, g.z), true);
  }
  // you, if you are still in the way: in the lane as it was drawn, give or take your own width
  const p = E.player;
  if (!m.hit && p.alive) {
    const dx = p.pos.x - g.x;
    const dz = p.pos.z - g.z;
    if (Math.hypot(dx, dz) < CHARGE.width / 2 + E.PLAYER_R && Math.abs(p.pos.y - z.y) < 2.2) {
      m.hit = true;
      if (hurtYou(CHARGE.dmg * (E.game.diff?.damage ?? 1), ZLABEL(z))) {
        // thrown forward and off to whichever side of the lane you were on
        const side = Math.sign(dx * m.uz - dz * m.ux) || 1;
        knockPlayer(m.ux + m.uz * side * 0.9, m.uz - m.ux * side * 0.9, CHARGE.throw, CHARGE.lift);
      }
    }
  }
  for (const f of E.zombies) {
    if (!f.friend || f.dying > 0 || f.chargedBy === m) continue;
    if (Math.hypot(f.group.position.x - g.x, f.group.position.z - g.z) < z.radius + 1) {
      f.chargedBy = m;
      E.hurtFriend(f, f.maxHp * 0.6);
    }
  }
  if (wall) {
    // straight into it: dazed, and facing the wall
    cue("thud", g.x, z.y, g.z);
    E.fx.dirt(V1.set(g.x + m.ux * z.radius, z.y + 1.2, g.z + m.uz * z.radius), 16);
    ai.daze = CHARGE.daze;
    endMove(z, ai);
    ai.next = E.game.time + CHARGE.daze + rand(1.5, 2.5);
  } else if (m.run >= m.len) endMove(z, ai);
  // the stuck-watch counts from where the charge left it
  z.lastX = g.x;
  z.lastZ = g.z;
  z.stuckFor = 0;
  return pose(z, dt, "run", -1, charging);
}

const ZLABEL = (z) => E.label(z.kind);

/* ── how it looks ── */

/* Head down, weight back, one foot raking the ground. */
function pawing(b, k, t) {
  b.hips.position.y -= 0.12 * k;
  b.spine.rotation.x += 0.5 * k;
  b.chest.rotation.x += 0.2 * k;
  b.neck.rotation.x -= 0.4 * k;
  b.thighR.rotation.x += Math.sin(t * 11) * 0.45 * k;
  b.shinR.rotation.x += 0.4 * k;
}

function charging(b) {
  b.spine.rotation.x += 0.35;
  b.neck.rotation.x -= 0.3;
}

function dazed(b) {
  const t = E.game.time;
  b.neck.rotation.x += 0.35;
  b.head.rotation.z += Math.sin(t * 6.5) * 0.4;
  b.head.rotation.x += 0.2 + Math.sin(t * 4.1) * 0.15;
  b.spine.rotation.z += Math.sin(t * 3.2) * 0.1;
}

/* Pose it through anim.js, then lay a move's own bend on top: `tweak(bones, p1, p2)`. No allocation. */
function pose(z, dt, mode, attack, tweak, p1 = 0, p2 = 0) {
  z.group.position.y = z.y;
  settleBody(z, dt);
  poseAs(z, mode, attack, z.flash * 0.5);
  if (tweak) tweak(z.rig.bones, p1, p2);
  if (z.rig.blob) z.rig.blob.visible = true;
  return true;
}

/* ── after a revive, and every frame ── */

/** You got back up: the boss backs off and comes up again a way off, and you are not standing in acid. */
export function bossesAfterRevive() {
  const p = E.player.pos;
  for (const z of bosses) {
    if (!(z.dying <= 0) || !E.zombies.includes(z) || !z.ai) continue;
    if (z.ai.attack) endMove(z, z.ai);
    z.ai.daze = 0;
    z.ai.next = E.game.time + E.RISE_TIME + 3;
    if (Math.hypot(z.group.position.x - p.x, z.group.position.z - p.z) < 18) {
      comeUpNear(z, 20, 30);
      z.y = -E.BURIED;
      z.vy = 0;
      z.grounded = true;
      z.climbing = false;
      z.leapT = 0;
      z.rising = E.RISE_TIME * 0.6;
      z.stuckFor = 0;
      z.group.position.y = z.y;
    }
  }
  clearAcid(p.x, p.z, 6);
}

/** Every frame of play: the veins glowing, the bar, the reward when one falls. */
export function updateBosses(dt) {
  for (let i = bosses.length - 1; i >= 0; i--) {
    const z = bosses[i];
    // gone from the world (a reset, or the body faded): its marks go with it
    if (!E.zombies.includes(z)) {
      dropMarks(z);
      bosses.splice(i, 1);
      continue;
    }
    if (z.dying > 0 || z.friend) continue;
    const def = z.ai?.def;
    const u = z.rig.uniforms.uShock.value;
    // only when nothing else is lighting it up (a freeze, a slow, the beam)
    if (def?.glow && u.r + u.g + u.b === 0) {
      // brighter while it is winding something up
      const busy = z.ai.attack ? 1.8 : 1;
      const k = (0.75 + 0.25 * Math.sin(E.game.time * 2.6 + i)) * busy;
      u.setRGB(def.glow[0] * k, def.glow[1] * k, def.glow[2] * k);
    }
  }
  updateBar(dt);
}

function dropMarks(z) {
  const ai = z.ai;
  if (!ai?.ring) return;
  for (const o of [ai.ring.group, ai.pulse.group, ai.lane]) {
    E.scene.remove(o);
    o.traverse((m) => {
      if (m.material) {
        m.material.map?.dispose?.();
        m.material.dispose();
      }
    });
  }
  ai.ring = ai.pulse = ai.lane = null;
}

/** It fell: pay out, say so, and tell whoever is listening. */
export function bossKilled(kind) {
  const z = bosses.find((b) => b.kind === kind && b.dying > 0 && !b.ai.rewarded);
  if (!z) return;
  const ai = z.ai;
  ai.rewarded = true;
  if (ai.attack) endMove(z, ai);
  ai.daze = 0;
  if (ai.pulse) ai.pulse.group.visible = false;
  const pts = BOSS.points(E.game.wave);
  const coins = BOSS.coins(E.game.diff);
  E.game.points += pts;
  E.earnCoins(coins);
  E.syncHud();
  const g = z.group.position;
  cue("fall", g.x, z.y + 1, g.z);
  E.sfx.unlock(); // the chime the game plays for something won
  showDefeat(pts, coins);
  emit("boss:kill", { boss: ai.def.id, wave: E.game.wave });
}

/** Everything back to nothing: a new run, or the main screen. */
export function resetBosses() {
  for (const z of bosses) dropMarks(z);
  bosses.length = 0;
  owed = null;
  hideBar();
}

export const bossList = () => bosses;

/* ── the health bar, and "BOSS DEFEATED" in its place ── */

const bar = { el: null, name: null, act: null, fill: null, lag: null, shown: null, frac: -1, actText: null, acc: 1, doneUntil: 0, done: null };

function makeBar() {
  if (bar.el) return;
  const hud = document.getElementById("hud");
  if (!hud) return;
  const el = document.createElement("div");
  el.id = "boss-bar";
  el.className = "hidden";
  el.innerHTML = `
    <div class="bb-head"><span class="bb-name"></span><span class="bb-act"></span></div>
    <div class="bb-track"><div class="bb-lag"></div><div class="bb-fill"></div></div>`;
  hud.appendChild(el);
  const done = document.createElement("div");
  done.id = "boss-done";
  done.className = "hidden";
  done.innerHTML = `<div class="bd-title">BOSS DEFEATED</div><div class="bd-pay"></div>`;
  hud.appendChild(done);
  bar.el = el;
  bar.name = el.querySelector(".bb-name");
  bar.act = el.querySelector(".bb-act");
  bar.fill = el.querySelector(".bb-fill");
  bar.lag = el.querySelector(".bb-lag");
  bar.done = done;
}

const ACT = { slam: "GROUND SLAM!", roar: "ROAR!", charge: "CHARGE!" };

function updateBar(dt) {
  bar.acc += dt;
  if (bar.acc < 0.1) return; // ten times a second is plenty for a bar (project-context.md, the HUD budget)
  bar.acc = 0;
  makeBar();
  if (!bar.el) return;
  // the coach card is at the top while the tutorial runs: go under it, never over it
  const coach = document.getElementById("coach");
  const below = coach && !coach.classList.contains("hidden") ? Math.round(coach.getBoundingClientRect().bottom + 8) : null;
  const top = below == null ? "" : `${below}px`;
  if (bar.el.style.top !== top) {
    bar.el.style.top = top;
    bar.done.style.top = top;
  }

  const showingDone = E.game.time < bar.doneUntil;
  bar.done.classList.toggle("hidden", !showingDone);
  const z = showingDone ? null : bosses.find((b) => !(b.dying > 0) && !b.friend && b.rising <= 0.6);
  if (!z) {
    bar.el.classList.add("hidden");
    bar.shown = null;
    return;
  }
  if (bar.shown !== z) {
    bar.shown = z;
    bar.name.textContent = z.ai.def.name;
    bar.frac = -1;
  }
  bar.el.classList.remove("hidden");
  const frac = clamp(z.hp / z.maxHp, 0, 1);
  if (Math.abs(frac - bar.frac) > 0.001) {
    bar.frac = frac;
    bar.fill.style.transform = `scaleX(${frac.toFixed(4)})`;
    bar.lag.style.transform = `scaleX(${frac.toFixed(4)})`;
  }
  const act = z.ai.attack ? ACT[z.ai.attack.kind] : z.ai.daze > 0 ? "STUNNED" : "";
  if (act !== bar.actText) {
    bar.actText = act;
    bar.act.textContent = act;
  }
}

function showDefeat(pts, coins) {
  makeBar();
  if (!bar.el) return;
  bar.done.querySelector(".bd-pay").textContent = `+${pts} POINTS · +${coins} COINS`;
  bar.doneUntil = E.game.time + 4;
  bar.acc = 1; // now, not on the next tick
  bar.done.classList.remove("hidden");
  bar.el.classList.add("hidden");
  bar.shown = null;
}

function hideBar() {
  if (!bar.el) return;
  bar.el.classList.add("hidden");
  bar.done.classList.add("hidden");
  bar.shown = null;
  bar.doneUntil = 0;
}
