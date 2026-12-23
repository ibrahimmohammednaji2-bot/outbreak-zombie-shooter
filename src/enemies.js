/*
 * New enemies: three new kinds of zombie, and a boss every tenth wave.
 *
 *   the plated zombie  steel strapped over its front. A round that hits it from
 *                      in front glances off in sparks and does a fifth of its
 *                      damage; from the side or behind, a blast, or the knife,
 *                      the full amount. It is heavy and turns slowly, so you
 *                      can get round it. Rare, from wave 6.
 *   the leaper         runs, and goes over a wall rather than round it
 *                      (src/enemy-leaper.js). From wave 4.
 *   the spitter        stops in the middle distance and lobs acid that leaves
 *                      a burning puddle (src/enemy-acid.js). From wave 5.
 *   the bosses         one joins every tenth wave (src/enemy-boss.js).
 *
 * They are ordinary zombies everywhere else — the same body, the same list,
 * the same `killZombie` — so a kill of one goes out on "zombie:kill" with its
 * kind, the minimap shows it, a blast can take its legs, a Money Crab friend
 * can fight it. main.js reaches in at a handful of places, each one line and
 * each marked "src/enemies.js":
 *
 *   ZOMBIE_TYPES / ZOMBIE_BUILD   ...NEW_KINDS, ...NEW_BUILDS
 *   rollKind                      kindChance: a new kind from its wave, rare at first
 *   spawnZombie                   nextKind (the wave's boss), onSpawned
 *   updateZombies                 specialStep: a leap, a spit, a boss's move takes the frame
 *   damageZombie / hurtQuietly    hitTaken: the armour, and a boss's cap on one blow
 *   killZombie                    shrugsOffKill: a boss is not dropped by a "kill anything"
 *   makeFriend                    a boss will not be turned
 *   the frame                     updateEnemies: acid, the bosses, the knock-back
 *
 * The engine pieces this needs are handed over once by `wireEnemies` (see
 * src/enemy-world.js for why it is a function).
 */
import { on } from "./events.js";
import { addArabic } from "./i18n.js";
import { E, setWorld, world, V1, V3, cue, turnToward, updateKnock, resetKnock } from "./enemy-world.js";
import { dressKind } from "./enemy-look.js";
import { leaperStep, leaperFalls } from "./enemy-leaper.js";
import { spitterStep, swell, updateAcid, clearAcid, acidState, puddleAt } from "./enemy-acid.js";
import {
  BOSSES,
  BOSS,
  isBossKind,
  isBossWave,
  bossFor,
  plateShare,
  bossWaveStarts,
  nextBossKind,
  bossOwed,
  bossSpawned,
  bossStep,
  bossesAfterRevive,
  updateBosses,
  bossKilled,
  resetBosses,
  bossList,
} from "./enemy-boss.js";
import "./enemies.css";

/*
 * The roster, merged into ZOMBIE_TYPES in main.js. Speeds and health are the
 * same absolute numbers as the rest; the wave multiplies health. `from` is the
 * first wave a kind can come on; its chance then climbs to full over RAMP
 * waves, so the first waves are exactly as they were and a new kind is a
 * surprise before it is a regular. The bosses have no chance: they are sent for.
 */
export const NEW_KINDS = {
  armoured: { chance: 0.022, from: 6, hp: 130, speed: 1.45, dmg: 40, scale: 1.06, label: "a plated zombie" },
  leaper: { chance: 0.03, from: 4, hp: 80, speed: 4.2, dmg: 33, scale: 0.95, label: "a leaper" },
  spitter: { chance: 0.026, from: 5, hp: 90, speed: 1.6, dmg: 25, scale: 1, label: "a spitter" },
  ashgiant: { chance: 0, hp: 1400, speed: 1.5, dmg: 70, scale: 2.4, label: "the Ash Giant", boss: true, dot: "#ff3df0", dotSize: 5.5 },
  boneking: { chance: 0, hp: 1400, speed: 1.5, dmg: 70, scale: 2.4, label: "the Bone King", boss: true, dot: "#ff3df0", dotSize: 5.5 },
  scrapbrute: { chance: 0, hp: 1250, speed: 1.55, dmg: 70, scale: 2.35, label: "the Scrap Brute", boss: true, dot: "#ff3df0", dotSize: 5.5 },
};

/* Which body each is sculpted from (src/gfx/humanoid.js). */
export const NEW_BUILDS = {
  armoured: "brute",
  leaper: "slim",
  spitter: "lean",
  ashgiant: "brute",
  boneking: "brute",
  scrapbrute: "brute",
};

const RAMP = 5; // waves over which a new kind comes up to its full chance

/** How likely a kind is on this wave: 0 before its first wave, then climbing to its chance. */
export const kindChance = (t, wave) =>
  !t.chance ? 0 : !t.from ? t.chance : wave < t.from ? 0 : t.chance * Math.min(1, (wave - t.from + 1) / RAMP);

const ARMOUR = {
  share: 0.2, // what gets through the plates from in front
  front: 0.5, // cos of the half-angle that counts as in front: 60° either side of its nose
  turn: 1.05, // radians a second it can turn: run round it and it cannot keep its front on you
};

/** main.js hands over the engine's pieces (see src/enemy-world.js). */
export function wireEnemies(fn) {
  setWorld(fn);
}

/** Asked by spawnZombie before it rolls a kind: is this one the wave's boss? */
export function nextKind(wave) {
  world();
  return nextBossKind(wave);
}

/** A zombie has just been made: if it is one of the new kinds, dress it and give it its state. */
export function onSpawned(z) {
  if (!(z.kind in NEW_KINDS)) return;
  world();
  z.special = true;
  z.parts = dressKind(z);
  z.heading = z.group.rotation.y;
  if (z.kind === "leaper") z.persona.fast = true; // a runner's stride (src/gfx/anim.js)
  if (isBossKind(z.kind)) bossSpawned(z);
}

/** A new kind's own move takes the frame: true means updateZombies leaves it alone this frame. */
export function specialStep(z, dt, hordeK) {
  // a revive since the last frame: the boss backs off before it gets to move, not after
  if (z.waveBoss) afterRevive();
  if (z.kind === "leaper") return leaperStep(z, dt, hordeK);
  if (z.kind === "spitter") return spitterStep(z, dt, hordeK);
  if (z.waveBoss) return bossStep(z, dt, hordeK);
  return false;
}

/*
 * How much of a blow lands. `dmg` is what it would do to anything else; `dir`
 * the way the round was travelling (null for damage with no direction, like a
 * song or a burning hole); `insta` an instant-kill round.
 *
 * The plates: in front, a share, and sparks instead of blood (main.js reads
 * `z.glanced`). Not the knife, not a blast from above, not an instant kill.
 * A boss: never more than a twentieth of it in one blow, and a fiftieth for an
 * instant-kill round.
 */
export function hitTaken(z, dmg, dir, point, insta) {
  z.glanced = false;
  if (!z.special) return dmg;
  const share = z.kind === "armoured" ? ARMOUR.share : plateShare(z.kind);
  if (share < 1 && !insta && !z.knifed && dir && inFront(z, dir)) {
    z.glanced = true;
    sparks(point, dir);
    dmg *= share;
  }
  if (z.waveBoss) dmg = Math.min(dmg, z.maxHp * (insta ? BOSS.instaBlow : BOSS.blow));
  // the Wind Cannon marks a body for ash before its blow lands; one the plates or the cap kept alive is not ash
  if (z.dust && z.hp - dmg > 0) z.dust = false;
  return dmg;
}

/*
 * A hero's powers on a boss — every Z move, a machine, a song, a pool, a swarm:
 * all the damage main.js's hurtQuietly does. Each blow is already capped by
 * hitTaken, but a move that lands forty blows (twelve ghost lights, a swarm of
 * bees) would still take a whole boss in one press. So a boss also keeps a
 * tally of what powers have taken from it, which drains away over
 * BOSS.powerWindow seconds; they can take BOSS.powerShare of its health in a
 * burst, and no more than that share per window for as long as they keep at it.
 * Guns are not counted: shooting it is the fight.
 */
export function powerTaken(z, dmg) {
  if (!z.waveBoss || !(dmg > 0)) return dmg;
  const now = E.game.time;
  const cap = z.maxHp * BOSS.powerShare;
  const since = Math.max(0, now - (z.powerAt ?? now));
  z.powerAt = now;
  z.powerTally = Math.max(0, (z.powerTally ?? 0) - (cap * since) / BOSS.powerWindow);
  const take = Math.max(0, Math.min(dmg, cap - z.powerTally));
  z.powerTally += take;
  return take;
}

/* Was the round going into its face? By the angle between its facing and the round's way. */
function inFront(z, dir) {
  const h = Math.hypot(dir.x, dir.z);
  if (h < 0.35) return false; // from overhead, or a blast: round the plates
  const ry = z.group.rotation.y;
  return (Math.sin(ry) * dir.x + Math.cos(ry) * dir.z) / h < -ARMOUR.front;
}

/* Sparks off the plate, back the way the round came and off to one side, and a ring of steel. */
let tingAt = -1;
function sparks(point, dir) {
  if (!point) return;
  V3.set(-dir.x + (Math.random() - 0.5) * 1.1, 0.35 + Math.random() * 0.6, -dir.z + (Math.random() - 0.5) * 1.1).normalize();
  V1.copy(point).addScaledVector(V3, 2 + Math.random() * 1.5);
  E.fx.tracer(point, V1, 0xffd28a);
  E.fx.muzzle(point, V3, 0.3, 0xffb860);
  if (E.game.time - tingAt > 0.08 || E.game.time < tingAt) {
    tingAt = E.game.time;
    cue("ting", point.x, point.y, point.z);
  }
}

/*
 * killZombie on a boss that still has health is something that kills anything
 * — a nuke, a revive clearing the crowd, the prisoner's fists, a charge or a
 * roll. A boss takes a share of its health from it instead, no more often than
 * BOSS.shrugEvery, and only goes down if that was the last of it.
 */
export function shrugsOffKill(z) {
  if (!z.waveBoss || !(z.hp > 0) || !z.ai) return false;
  if (E.game.time - z.ai.killAt >= BOSS.shrugEvery || E.game.time < z.ai.killAt) {
    z.ai.killAt = E.game.time;
    // a power's doing (a nuke, a roll, a charge, a boulder), so it counts against what powers may take
    z.hp -= powerTaken(z, z.maxHp * BOSS.shrug);
    z.flash = 1;
    if (z.hp <= 0) {
      z.hp = 0;
      return false; // that was the last of it
    }
  }
  return true;
}

let seenRevives = 0;

/* Got back up with a token: give you room to breathe. Asked by the boss's own step (so it
   moves away before it can swing) and every frame after updateZombies (for a boss that
   is not stepping, under a freeze or still climbing out). */
function afterRevive() {
  if (E.game.revivesUsed === seenRevives) return;
  if (E.game.revivesUsed > seenRevives) bossesAfterRevive();
  seenRevives = E.game.revivesUsed;
}

/** Every frame of play, after updateZombies. */
export function updateEnemies(dt) {
  world();
  afterRevive();
  const stopAll = E.frozenAll();
  for (const z of E.zombies) {
    if (!z.special) continue;
    if (z.dying > 0) {
      // one killed in mid-air comes down
      if (z.kind === "leaper") leaperFalls(z, dt);
      continue;
    }
    if (z.friend) {
      z.vault = null;
      continue;
    }
    // what it was wearing below the knee went with its legs
    if (z.crawler && z.parts && !z.parts.legsGone) legsGone(z);
    if (z.kind === "armoured") turnSlowly(z, dt, stopAll);
    else if (z.kind === "spitter" && !(z.spit?.wind > 0)) swell(z, -1);
  }
  updateAcid(dt);
  updateBosses(dt);
  updateKnock(dt);
}

/* The plated zombie's facing lags behind where it wants to go: get round it and its back is yours. */
function turnSlowly(z, dt, stopAll) {
  const want = z.group.rotation.y;
  if (z.heading == null || z.rising > 0) {
    z.heading = want;
    return;
  }
  const stuck = stopAll || (z.frozenUntil ?? 0) > E.game.time || (z.para ?? 0) > 0;
  const rate = stuck ? 0 : ARMOUR.turn * ((z.slowUntil ?? 0) > E.game.time ? 0.5 : 1);
  z.heading = turnToward(z.heading, want, rate * dt);
  z.group.rotation.y = z.heading;
}

/* A blast took its legs from mid-thigh: the plates on them went too (the shader only hides the body). */
function legsGone(z) {
  z.parts.legsGone = true;
  for (const b of ["thighL", "thighR", "shinL", "shinR", "footL", "footR"]) {
    for (const c of z.rig.bones[b].children) if (c.userData.deco) c.visible = false;
  }
}

/* ── run, wave and screen ── */

function resetAll() {
  resetBosses();
  clearAcid();
  resetKnock();
  seenRevives = E.game.revivesUsed ?? 0;
}

on("wave:start", ({ wave }) => {
  world();
  // resetGame starts the clock again before it starts the first wave: a fresh run
  if (E.game.time < 0.001) resetAll();
  bossWaveStarts(wave);
});
on("lobby", () => {
  if (E.ready) resetAll();
});
on("zombie:kill", (d) => {
  if (isBossKind(d.kind)) bossKilled(d.kind);
});

/* ── for the tests (window.__probe.enemies, development only) ── */

export const enemyTools = {
  NEW_KINDS,
  BOSSES,
  BOSS,
  kindChance,
  isBossWave,
  bossFor,
  bossOwed,
  bosses: bossList,
  acid: acidState,
  puddleAt,
  hitTaken,
  /** One of a kind, `dist` metres in front of you (or at `at`), already out of the ground unless `rise`. */
  spawn(kind, { dist = 9, at = null, rise = false } = {}) {
    world();
    const z = E.spawnZombie(E.game.wave || 1, kind);
    const p = E.player.pos;
    let x;
    let zz;
    if (at) [x, zz] = at;
    else {
      E.camera.getWorldDirection(V1);
      V1.y = 0;
      V1.normalize();
      x = p.x + V1.x * dist;
      zz = p.z + V1.z * dist;
    }
    z.group.position.set(x, rise ? z.y : 0, zz);
    z.lastX = x;
    z.lastZ = zz;
    if (!rise) {
      z.rising = 0;
      z.y = 0;
    }
    return z;
  },
  /** Start wave n (a boss wave by default) with the boss already owed. */
  bossWave(n = 10) {
    world();
    E.game.prep = 0;
    E.startWave(n);
    return bossOwed();
  },
};

/* ── Arabic: every word a player can see from here ── */
addArabic(
  {
    // who killed you
    "a plated zombie": "زومبي مدرّع",
    "a leaper": "زومبي وثّاب",
    "a spitter": "زومبي بصّاق",
    "a spitter's acid": "حمض الزومبي البصّاق",
    "the Ash Giant": "عملاق الرماد",
    "the Bone King": "ملك العظام",
    "the Scrap Brute": "وحش الخردة",
    // and on the banner as it comes up
    "ASH GIANT": "عملاق الرماد",
    "BONE KING": "ملك العظام",
    "SCRAP BRUTE": "وحش الخردة",
    // the bosses' own moment
    "A BOSS — KILL IT TO END THE WAVE": "زعيم — اقتله لتنتهي الموجة",
    "BOSS DEFEATED": "هُزم الزعيم",
    "GROUND SLAM!": "ضربة أرضية!",
    "ROAR!": "زئير!",
    "CHARGE!": "اندفاع!",
    STUNNED: "مترنّح",
    "THE BOSS CANNOT BE TURNED": "لا يمكن تحويل الزعيم",
  },
  [["+{#} POINTS · +{#} COINS", "+{} نقطة · +{} عملة"]],
);
