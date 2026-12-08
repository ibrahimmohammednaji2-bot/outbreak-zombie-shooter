/*
 * Skins, their powers, and the store.
 *
 * Seven rarities, twenty skins each. A skin repaints the operator and changes
 * what they are actually wearing — helmets, hoods, masks, plating, packs,
 * capes — and carries one power on a sixty second cooldown.
 *
 * And an eighth, Special OP: eleven hand-made skins (HEROES, below) that
 * carry a power of their own on top of the E one — always on, or on Z — plus
 * the Custom skin, whose E power is whatever you type, unlocked only by the
 * master code. What those powers do in a fight is main.js's ("Special OP
 * abilities"); here is only who they are and what they cost.
 */

import { readSave, writeSave, restoreLast } from "./account.js";
// shop.js imports nothing, so the dependency only ever runs this way.
import { offerOfTheDay, namedDealIndex, bogoReward } from "./shop.js";
import { aedToday } from "./offer.js";
import { FREE_FOR_EVERYONE } from "./free.js";

export const RARITIES = [
  { id: "common", label: "COMMON", colour: "#9aa0a6", cost: 50, currency: "coins", sat: 0.16, light: 0.4 },
  { id: "uncommon", label: "UNCOMMON", colour: "#5fd77a", cost: 100, currency: "coins", sat: 0.3, light: 0.4 },
  { id: "rare", label: "RARE", colour: "#4aa3ff", cost: 250, currency: "coins", sat: 0.46, light: 0.42 },
  { id: "epic", label: "EPIC", colour: "#b46bff", cost: 500, currency: "coins", sat: 0.58, light: 0.44 },
  { id: "legendary", label: "LEGENDARY", colour: "#ffa63d", cost: 1000, currency: "coins", sat: 0.7, light: 0.48 },
  { id: "special", label: "SPECIAL", colour: "#ff5fd2", cost: 10, currency: "aed", sat: 0.82, light: 0.52 },
  { id: "op", label: "OP", colour: "#ff3b3b", cost: 20, currency: "aed", sat: 0.95, light: 0.55 },
  { id: "specialop", label: "SPECIAL OP", colour: "#38e8ff", cost: 100, currency: "aed", sat: 1, light: 0.55 },
];

export const rarityOf = (id) => RARITIES.find((r) => r.id === id) ?? RARITIES[0];

/* ── powers ──────────────────────────────────────────────────── */

/*
 * Twenty kinds of effect, and every skin's power is a *pair* of them.
 *
 * One effect per skin cannot work: twenty skins to a rarity and nowhere near
 * twenty effects that suit a Common means the same one comes round again and
 * again, and the second Common heal is just the first one with a bigger
 * number. Pairing fixes it — eight gentle effects already make twenty-eight
 * distinct combinations, and each pair plays differently from every other
 * because it is two things happening at once, not one thing turned up.
 *
 * No two skins in the game are given the same pair.
 */
const EFFECTS = {
  heal:      { amount: (t) => 25 + t * 12,   dur: () => 0,            text: (a) => `restores ${a} health` },
  regen:     { amount: (t) => 3 + t * 1.1,   dur: (t) => 8 + t * 1.2, text: (a, d) => `heals ${a} health a second for ${d}s` },
  sprint:    { amount: (t) => 1.4 + t * 0.1, dur: (t) => 6 + t * 1.2, text: (a, d) => `moves you ${a.toFixed(2)}× faster for ${d}s` },
  steady:    { amount: () => 0,              dur: (t) => 6 + t * 1.4, text: (a, d) => `no spread and no recoil for ${d}s` },
  ammo:      { amount: () => 0,              dur: (t) => 5 + t * 1.2, text: (a, d) => `endless ammunition and no reloads for ${d}s` },
  refill:    { amount: () => 0,              dur: () => 0,            text: () => `fills every gun you are carrying` },
  damage:    { amount: (t) => 1.4 + t * 0.14, dur: (t) => 6 + t * 1.2, text: (a, d) => `every shot hits ${a.toFixed(2)}× harder for ${d}s` },
  frenzy:    { amount: (t) => 1.3 + t * 0.1, dur: (t) => 5 + t * 1.1, text: (a, d) => `fires ${a.toFixed(2)}× faster for ${d}s` },
  slowfield: { amount: (t) => Math.max(0.1, 0.6 - t * 0.045), dur: (t) => 6 + t * 1.2, text: (a, d) => `drags the horde down to ${Math.round(a * 100)}% speed for ${d}s` },
  freeze:    { amount: () => 0,              dur: (t) => 3 + t * 0.7, text: (a, d) => `freezes every zombie solid for ${d}s` },
  shock:     { amount: (t) => 70 + t * 22,   dur: () => 0,            text: (a) => `hurls nearby zombies back for ${a} damage` },
  blast:     { amount: (t) => 110 + t * 34,  dur: () => 0,            text: (a) => `blows everything within twenty paces apart for ${a} damage` },
  cloak:     { amount: () => 0,              dur: (t) => 5 + t * 1.1, text: (a, d) => `they lose track of you entirely for ${d}s` },
  decoy:     { amount: () => 0,              dur: (t) => 6 + t * 1.3, text: (a, d) => `leaves something they would rather chase for ${d}s` },
  shield:    { amount: () => 0,              dur: (t) => 4 + t * 0.9, text: (a, d) => `you take no damage at all for ${d}s` },
  armour:    { amount: (t) => Math.min(0.85, 0.4 + t * 0.03), dur: (t) => 7 + t * 1.3, text: (a, d) => `takes ${Math.round(a * 100)}% off everything that hits you for ${d}s` },
  vamp:      { amount: (t) => 5 + t * 2,     dur: (t) => 8 + t * 1.5, text: (a, d) => `every kill heals you ${a} health for ${d}s` },
  thorns:    { amount: (t) => 40 + t * 18,   dur: (t) => 8 + t * 1.4, text: (a, d) => `anything that claws you takes ${a} back for ${d}s` },
  points:    { amount: () => 0,              dur: (t) => 10 + t * 2,  text: (a, d) => `doubles every point you earn for ${d}s` },
  nuke:      { amount: () => 400,            dur: () => 0,            text: () => `kills every zombie on the map, for 400 points` },
};

const FRACTIONAL = new Set(["sprint", "damage", "slowfield", "frenzy", "armour", "regen"]);

/*
 * What each rarity may draw on, and how many effects its skins combine. The
 * lists grow and get nastier as you climb; the top three rarities take three
 * effects at once rather than two, which is both why they feel like a step up
 * and how there is room for every one of the hundred and forty to be unlike
 * all the others.
 */
const EFFECT_POOLS = {
  common: ["heal", "sprint", "steady", "regen", "refill", "points", "thorns", "shock"],
  uncommon: ["heal", "sprint", "steady", "regen", "refill", "points", "thorns", "shock", "vamp", "decoy", "armour"],
  rare: ["sprint", "steady", "regen", "refill", "points", "thorns", "shock", "vamp", "decoy", "armour", "ammo", "damage", "frenzy"],
  epic: ["heal", "sprint", "steady", "regen", "points", "thorns", "vamp", "decoy", "armour", "ammo", "damage", "frenzy", "cloak", "slowfield", "blast"],
  legendary: ["freeze", "shield", "slowfield", "cloak", "damage", "blast", "armour", "frenzy", "ammo", "vamp", "decoy", "regen"],
  special: ["freeze", "shield", "cloak", "damage", "ammo", "blast", "armour", "slowfield", "frenzy", "vamp", "points", "decoy"],
  op: ["nuke", "shield", "freeze", "damage", "vamp", "blast", "armour", "cloak", "ammo", "frenzy", "slowfield", "steady", "regen"],
};

// how many effects a rarity's powers combine
const COMBINE = { common: 2, uncommon: 2, rare: 2, epic: 2, legendary: 3, special: 3, op: 3 };

// 20 × 10 = 200 names, more than the 140 skins need
const PW_A = ["Surge", "Pulse", "Rush", "Veil", "Bulwark", "Cinder", "Frost", "Echo", "Rift", "Vault", "Ward", "Hunger", "Sable", "Tempest", "Halo", "Ash", "Kindle", "Umbra", "Torrent", "Zenith"];
const PW_B = ["Protocol", "Doctrine", "Reflex", "Cascade", "Instinct", "Gambit", "Overdrive", "Resolve", "Bloom", "Cycle"];

/** Every combination of `size` effects a pool can make, in a fixed order. */
function combosOf(pool, size) {
  if (size === 1) return pool.map((e) => [e]);
  const out = [];
  for (let i = 0; i <= pool.length - size; i++) {
    for (const rest of combosOf(pool.slice(i + 1), size - 1)) out.push([pool[i], ...rest]);
  }
  return out;
}

const takenCombos = new Set();
const comboKey = (c) => [...c].sort().join("+");

/** "a", "a and b", "a, b and c" — read out loud rather than machine-listed. */
const sentence = (bits) =>
  bits.length < 2 ? bits[0] : `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}`;

function buildPart(effect, tier) {
  const spec = EFFECTS[effect];
  const raw = spec.amount(tier);
  return {
    effect,
    amount: FRACTIONAL.has(effect) ? Number(raw.toFixed(2)) : Math.round(raw),
    dur: Math.round(spec.dur(tier)),
  };
}

function makePower(index, rarityIndex, slot) {
  const rarity = RARITIES[rarityIndex].id;
  const combos = combosOf(EFFECT_POOLS[rarity], COMBINE[rarity]);

  // Walk the pool's combinations from a slot-dependent start until one nobody
  // else has is found. Each pool is sized so this always lands.
  let chosen = null;
  for (let n = 0; n < combos.length; n++) {
    const cand = combos[(slot * 7 + n) % combos.length];
    if (takenCombos.has(comboKey(cand))) continue;
    chosen = cand;
    break;
  }
  chosen ??= combos[slot % combos.length]; // should never happen; stay standing
  takenCombos.add(comboKey(chosen));

  const tier = rarityIndex * 2.2 + (slot % 5) * 0.6; // 0..~16, drives the numbers
  const parts = chosen.map((e) => buildPart(e, tier));
  const dur = Math.max(...parts.map((p) => p.dur));

  return {
    parts,
    dur,
    name: `${PW_A[index % PW_A.length]} ${PW_B[Math.floor(index / PW_A.length) % PW_B.length]}`,
    desc: `${sentence(parts.map((p) => EFFECTS[p.effect].text(p.amount, p.dur)))}.`
      .replace(/^./, (c) => c.toUpperCase()),
  };
}

/* ── gear ────────────────────────────────────────────────────── */

export const GEAR = ["helmet", "hood", "mask", "goggles", "pauldrons", "pack", "cape", "coat", "plate", "scarf"];

// what each rarity tends to be issued, low tiers plainer than high ones
const GEAR_POOLS = {
  common: [[], ["scarf"], ["pack"], ["hood"]],
  uncommon: [["hood"], ["pack", "scarf"], ["goggles"], ["mask"]],
  rare: [["helmet"], ["mask", "pack"], ["goggles", "coat"], ["pauldrons"]],
  epic: [["helmet", "pauldrons"], ["hood", "coat"], ["mask", "plate"], ["goggles", "pack", "scarf"]],
  legendary: [["helmet", "plate", "pauldrons"], ["hood", "cape"], ["mask", "plate", "pack"], ["helmet", "cape", "coat"]],
  special: [["mask", "plate", "pack"], ["hood", "cape", "goggles"], ["helmet", "pauldrons", "coat"], ["mask", "cape"]],
  op: [["helmet", "plate", "pauldrons", "cape"], ["hood", "cape", "plate", "mask"], ["helmet", "pack", "coat", "goggles"], ["mask", "plate", "cape", "pauldrons"]],
};

/* ── naming ──────────────────────────────────────────────────── */

const PREFIX = {
  common: ["Recruit", "Survivor", "Drifter", "Labourer", "Hiker", "Ranger", "Courier", "Digger", "Farmhand", "Watchman", "Trapper", "Fisher", "Miner", "Porter", "Scout", "Runner", "Tinker", "Warder", "Sifter", "Roamer"],
  uncommon: ["Ash", "Pine", "Moss", "Fern", "Slate", "Copper", "Bramble", "Thistle", "Willow", "Cedar", "Basalt", "Flint", "Clay", "Birch", "Reed", "Hollow", "Bracken", "Marsh", "Grove", "Quarry"],
  rare: ["Cobalt", "Onyx", "Frost", "Storm", "Iron", "Steel", "Azure", "Glacier", "Tempest", "Harbour", "Signal", "Beacon", "Anchor", "Current", "Sable", "Argent", "Winter", "Tide", "Pillar", "Meridian"],
  epic: ["Void", "Wraith", "Crimson", "Nether", "Obsidian", "Umbra", "Phantom", "Revenant", "Eclipse", "Vesper", "Nocturne", "Cinder", "Malice", "Hex", "Shroud", "Grim", "Dusk", "Rift", "Spectre", "Abyss"],
  legendary: ["Solar", "Ashen", "Gilded", "Radiant", "Warden", "Sovereign", "Aurelian", "Emberlord", "Dawnbreak", "Titan", "Halcyon", "Regent", "Pyre", "Vanguard", "Zenith", "Highborn", "Sunspear", "Immortal", "Colossus", "Paragon"],
  special: ["Hazmat", "Neon", "Chrome", "Vapor", "Prism", "Static", "Nitro", "Pixel", "Synth", "Laser", "Cyber", "Glitch", "Retro", "Volt", "Plasma", "Holo", "Circuit", "Arcade", "Nova", "Flux"],
  op: ["Patient Zero", "Apex", "Omega", "Singularity", "Doomsayer", "Worldbreaker", "Endbringer", "Annihilus", "Cataclysm", "Final", "Godhand", "Ruinous", "Sovereign Zero", "Ascendant", "Harbinger", "Oblivion", "Absolute", "Eternal", "Zenith Prime", "Nemesis"],
};

const SUFFIX = ["", "", "Runner", "Warden", "Hunter", "Reaper", "Guard", "Scout", "Marshal", "Vanguard", "Stalker", "Sentinel", "Raider", "Nomad", "Watcher", "Breaker", "Herald", "Keeper", "Seeker", "Wolf"];

/* ── colour ──────────────────────────────────────────────────── */

function hslHex(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c);
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

const SKIN_TONES = [0xc7a887, 0xb08a63, 0x8d6a49, 0x6b4c33, 0xdcbb9a, 0xe2c8a8];

function rngFrom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/* ── the catalogue ───────────────────────────────────────────── */

function build() {
  const out = [];
  let index = 0;
  RARITIES.filter((r) => r.id !== "specialop").forEach((r, ri) => {
    const rnd = rngFrom(1000 + ri * 977);
    for (let i = 0; i < 20; i++, index++) {
      const hue = (i * 360) / 20 + ri * 13;
      const primary = hslHex(hue, r.sat, r.light);
      const secondary = hslHex((hue + 22) % 360, r.sat * 0.75, r.light * 0.68);
      const accent = hslHex((hue + 190) % 360, Math.min(1, r.sat + 0.2), Math.min(0.72, r.light + 0.2));
      const tone = SKIN_TONES[(i + ri) % SKIN_TONES.length];

      const suffix = SUFFIX[(i * 7 + ri) % SUFFIX.length];
      const name = `${PREFIX[r.id][i]}${suffix ? " " + suffix : ""}`;

      out.push({
        id: `${r.id}-${i}`,
        name,
        rarity: r.id,
        skin: ri === 6 && i % 4 === 0 ? 0x7f9b63 : tone, // a few OP skins are turned
        primary,
        secondary,
        accent,
        gear: GEAR_POOLS[r.id][i % GEAR_POOLS[r.id].length],
        // every skin has a power of its own, the starter's included
        power: makePower(index, ri, i),
        glow: ri >= 4 ? hslHex(hue, r.sat, 0.12 + (ri - 4) * 0.05) : 0,
        free: ri === 0 && i === 0, // the Recruit you start with
      });
    }
  });
  return [...out, ...buildHeroes()];
}

/* ── Special OP ──────────────────────────────────────────────── */

/*
 * A hand-made power: a name and a list of [effect, amount, seconds], read out
 * the same way the generated ones are.
 */
function fixedPower(name, list) {
  const parts = list.map(([effect, amount, dur]) => ({ effect, amount, dur }));
  return {
    parts,
    dur: Math.max(...parts.map((p) => p.dur)),
    name,
    desc: `${sentence(parts.map((p) => EFFECTS[p.effect].text(p.amount, p.dur)))}.`.replace(/^./, (c) => c.toUpperCase()),
  };
}

/*
 * The eleven. Their E powers are the strongest in the game on purpose — four
 * effects each (Jackpot five), at numbers no generated skin reaches: blasts of
 * 4000 to 8000, ×3 to ×6 damage, shields and freezes of up to 25 seconds. On
 * top of that each has its special.
 * `hero` is the key main.js reads to give each its own power;
 * `ability` is that power's name and what it does, and `z` is whether it is
 * pressed on Z or simply always on. Ids run specialop-0 to specialop-10,
 * which is what the payment server checks a purchase against.
 */
const HEROES = [
  {
    hero: "sponge", costume: "sponge", look: { glove: null, sleeve: 0.28, trousers: 0.3 }, name: "Squishy Sponge", skin: 0xf2df4b, primary: 0xf4f4f4, secondary: 0x7a4a24, accent: 0xd8342c, gear: [],
    ability: { name: "Squishy", z: false, text: "Takes 50% less damage from everything." },
    power: fixedPower("Bubble Barrier", [["shield", 0, 25], ["blast", 5000, 0], ["regen", 50, 25], ["thorns", 1000, 25]]),
  },
  {
    hero: "starfish", costume: "starfish", look: { glove: null, sleeve: 0, trousers: 0.45 }, name: "Starfish Pal", skin: 0xf59ab8, primary: 0xf59ab8, secondary: 0x8fd46b, accent: 0xff7fb0, gear: [],
    ability: { name: "Ice Cream Ray", z: true, text: "Z fires an ice cream ray that hits as hard as the Arc Repeater. One ray per press — holding Z does not keep firing." },
    power: fixedPower("Belly Flop", [["blast", 8000, 0], ["freeze", 0, 15], ["damage", 5, 25], ["vamp", 50, 25]]),
  },
  {
    hero: "squirrel", costume: "squirrel", look: { glove: 0xf2f2f2 }, name: "Space Squirrel", skin: 0xa8743f, primary: 0xf2f2f2, secondary: 0xe6e6e6, accent: 0xc88be0, gear: [],
    ability: { name: "Rocket Rescue", z: false, text: "When a hit would leave you on 1 health, you blast up into the sky and come crashing back down in an explosion. Once a round." },
    power: fixedPower("Karate Chop", [["damage", 6, 25], ["sprint", 3, 25], ["frenzy", 3, 25], ["shield", 0, 10]]),
  },
  {
    hero: "squid", costume: "squid", look: { glove: null, sleeve: 0.3 }, name: "Grumpy Squid", skin: 0x8fd0c0, primary: 0xb0733d, secondary: 0x8fd0c0, accent: 0x8fd0c0, gear: [],
    ability: { name: "Terrible Singing", z: true, text: "Z starts you singing and Z again stops. While you sing you cannot move, and every zombie near you takes 250 damage a second." },
    power: fixedPower("Clarinet Solo", [["freeze", 0, 25], ["blast", 5000, 0], ["points", 0, 40], ["armour", 0.8, 25]]),
  },
  {
    hero: "crab", costume: "crab", look: { glove: null, sleeve: 0.35 }, name: "Money Crab", skin: 0xd8382e, primary: 0x6eb6e8, secondary: 0x5c3b25, accent: 0xffd23a, gear: [],
    ability: { name: "Money Ray", z: true, text: "Z fires a money ray. A zombie it hits joins your side and fights for you until the round ends. Each round you get rays for a third of its zombies." },
    power: fixedPower("Jackpot", [["points", 0, 60], ["refill", 0, 0], ["ammo", 0, 40], ["vamp", 150, 40], ["damage", 3, 40]]),
  },
  {
    hero: "tiny", costume: "tiny", look: { glove: null }, name: "Tiny Genius", skin: 0x3aa356, primary: 0x2c8a46, secondary: 0x1c5a2c, accent: 0xe0352b, gear: [],
    ability: { name: "Random Machine", z: true, text: "Z pulls out a random machine, one of five: a Laser Turret that zaps the nearest zombies for 15 seconds, an Ice Box that freezes every zombie near you for 8 seconds, a Zombie Magnet you throw that pulls the whole horde onto itself and then blows up, a Rocket Box that fires 8 homing rockets, or a Fix-It Station that gives you full health and ammo and halves the damage you take for 12 seconds. A new machine every 20 seconds." },
    power: fixedPower("Evil Plan", [["cloak", 0, 30], ["decoy", 0, 30], ["damage", 5, 30], ["shield", 0, 10]]),
  },
  {
    hero: "quad", costume: "quad", look: { glove: null, sleeve: 0 }, name: "Quad Brawler", skin: 0xc8352e, primary: 0x1d1d1d, secondary: 0x1d1d1d, accent: 0xffe14a, gear: [],
    ability: { name: "Four Arms", z: false, text: "You hold two guns and left click fires both at once, right click aims, you use two knives at once, and do 50% more damage to everything." },
    power: fixedPower("Ground Pound", [["blast", 8000, 0], ["armour", 0.9, 30], ["damage", 4, 30], ["frenzy", 2, 30]]),
  },
  {
    hero: "cannon", costume: "cannon", look: { glove: null }, name: "Cannonball", skin: 0xf1e9d4, primary: 0xf3c74a, secondary: 0x2b2b2b, accent: 0x8fd23a, gear: [],
    ability: { name: "Roll Out", z: true, text: "Z curls you into a ball and rolls you for 10 seconds: every zombie you touch dies, and nothing can hurt you. Once a round." },
    power: fixedPower("Armour Up", [["shield", 0, 20], ["armour", 0.9, 30], ["thorns", 3000, 30], ["blast", 4000, 0]]),
  },
  {
    hero: "blur", costume: "blur", look: { glove: 0x161616 }, name: "Blur", skin: 0x1c2c5e, primary: 0x161616, secondary: 0x161616, accent: 0x6ef06e, gear: [],
    ability: { name: "Super Speed", z: false, text: "You move three times as fast as normal." },
    power: fixedPower("Time Blur", [["slowfield", 0.05, 30], ["frenzy", 5, 30], ["steady", 0, 30], ["damage", 3, 30]]),
  },
  {
    hero: "flame", costume: "flame", look: { glove: null, sleeve: 0 }, name: "Flame Head", skin: 0xff6b1c, primary: 0xc33a1c, secondary: 0x5c1d0c, accent: 0xffd64a, glow: 0x4a1600, gear: [],
    ability: { name: "Fireball", z: true, text: "Z throws a fireball that hits as hard as the Arc Repeater. When it hits, you run 50% faster for 10 seconds and the zombies it hit slow to half speed for 10." },
    power: fixedPower("Supernova", [["nuke", 400, 0], ["damage", 4, 25], ["thorns", 2000, 25], ["shield", 0, 10]]),
  },
  {
    hero: "claw", costume: "claw", look: { glove: null, sleeve: 0 }, name: "Claw Tiger", skin: 0xf08c2c, primary: 0xf6f6f6, secondary: 0x2a2a2a, accent: 0x2a2a2a, gear: [],
    ability: { name: "Claws", z: false, text: "Your knife is a claw that does 50 times the damage of a normal knife: one hit kills any zombie up to wave 50." },
    power: fixedPower("Rampage", [["vamp", 150, 30], ["damage", 5, 30], ["sprint", 2.5, 30], ["armour", 0.8, 30]]),
  },
];

function buildHeroes() {
  const out = HEROES.map((h, i) => ({
    id: `specialop-${i}`,
    rarity: "specialop",
    glow: h.glow ?? 0x103040,
    free: false,
    ...h,
  }));
  /*
   * Custom: the only skin money cannot buy. Its E power is read out of
   * whatever you typed, every time it is asked for, so changing the words
   * changes the power on the next press.
   */
  out.push({
    id: "specialop-custom",
    hero: "custom",
    rarity: "specialop",
    codeOnly: true,
    name: "Custom",
    skin: 0xe8c9a6,
    primary: 0x7a5cff,
    secondary: 0x2b1f5c,
    accent: 0x38e8ff,
    glow: 0x281860,
    gear: ["cape", "mask"],
    free: false,
    ability: { name: "Your Own Power", z: false, text: "Type any power you like and E does it. Unlocked only by the master code." },
    get power() {
      return powerFromText(wallet.custom);
    },
  });
  return out;
}

/* ── Custom: a power from words ──────────────────────────────── */

/*
 * What you type is read for the game's own power words, in English or in
 * Arabic, and every effect it names is put into the power — "freeze them and
 * heal me 100 for 20 seconds" is a freeze, a heal of a hundred and twenty
 * seconds of each. Anything it does not recognise it leaves out; nothing it
 * does not recognise can happen. The phrases go longest-first and each is
 * struck out once read, so "no damage" is a shield and not also extra damage.
 */
const POWER_WORDS = [
  ["nuke", /\b(nuke|kill (all|every\w*|them all)|wipe (out|them))\b|نووي|اقتل (الكل|كل|الجميع)|إبادة|ابادة/g],
  ["shield", /\b(invincib\w*|immortal|god ?mode|shield|no damage|untouchable|cannot (be )?hurt)\b|درع|حماية|خلود|خالد|مناعة|لا يموت/g],
  ["armour", /\b(armou?r\w*|less damage|tough\w*|tank)\b|دروع|صلابة|ضرر أقل/g],
  ["frenzy", /\b(fire ?rate|shoot\w* faster|faster shoot\w*|rapid ?fire|machine ?gun)\b|إطلاق أسرع|اطلاق اسرع|سرعة الإطلاق/g],
  ["ammo", /\b((infinite|unlimited|endless) ?(ammo|bullets)|no reload\w*)\b|ذخيرة لا ?نهائية|بلا تذخير/g],
  ["refill", /\b(refill\w*|fill (my |the |all )?guns?|full ammo|reload all)\b|املأ|تعبئة/g],
  ["points", /\b(double points|points?|score|money|cash)\b|نقاط|نقود|فلوس|مال/g],
  ["regen", /\b(regen\w*|heal(ing)? over time|recover\w*)\b|تجدد|تجديد/g],
  ["freeze", /\b(freez\w*|frozen|ice|stop (them|zombies))\b|تجميد|جمد|جليد|ثلج/g],
  ["slowfield", /\b(slow\w*)\b|إبطاء|ابطاء|بطء|بطيء/g],
  ["blast", /\b(explo\w*|blast|boom|bomb\w*|nuclear)\b|انفجار|تفجير|فجر|قنبلة|بوم/g],
  ["shock", /\b(push\w*|knock\w*|shock\w*|shove)\b|دفع|ادفع|صدمة/g],
  ["cloak", /\b(invisib\w*|hid(e|den|ing)|cloak|stealth)\b|اختفاء|اختفي|مخفي|خفي/g],
  ["decoy", /\b(decoy|distract\w*|bait)\b|طعم|إلهاء|الهاء/g],
  ["vamp", /\b(vampir\w*|life ?steal|steal (life|health)|drain\w*)\b|مصاص|امتصاص/g],
  ["thorns", /\b(thorns?|spikes?|reflect\w*)\b|أشواك|شوك|انعكاس/g],
  ["damage", /\b(damage|strong\w*|hard\w*|powerful|strength|one ?shot)\b|ضرر|قوة|أقوى|اقوى/g],
  ["steady", /\b(steady|no recoil|accura\w*|aim\w*)\b|ثبات|دقة|بلا ارتداد/g],
  ["sprint", /\b(speed\w*|fast\w*|run\w*|quick\w*|sprint\w*)\b|سرعة|أسرع|اسرع|ركض|سريع/g],
  ["heal", /\b(heal\w*|health|hp|life|medic\w*)\b|شفاء|صحة|علاج|حياة|اشفني/g],
];

// what an effect is set to when the words name it but give no number
const CUSTOM_DEFAULT = {
  heal: 150, regen: 12, sprint: 2, steady: 0, ammo: 0, refill: 0, damage: 2.5, frenzy: 2, slowfield: 0.2,
  freeze: 0, shock: 600, blast: 1200, cloak: 0, decoy: 0, shield: 0, armour: 0.75, vamp: 25, thorns: 300, points: 0, nuke: 400,
};
// and the most the words may ask for
const CUSTOM_MAX = { heal: 1000, regen: 100, sprint: 4, damage: 10, frenzy: 5, shock: 5000, blast: 10000, vamp: 500, thorns: 5000 };
const CUSTOM_MAX_PARTS = 6;

/** A power from what was typed, or null when it names nothing the game can do. */
export function powerFromText(raw) {
  // Arabic digits read as ordinary ones
  let text = ` ${String(raw ?? "")} `
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    // the short vowels and the shadda: "جمّدهم" has to read as "جمدهم"
    .replace(/[\u064B-\u0652\u0670]/g, "")
    .toLowerCase();
  if (!text.trim()) return null;

  const num = (re) => {
    const m = re.exec(text);
    if (!m) return null;
    text = text.replace(m[0], " ");
    return Number(m[1]);
  };
  const secs = num(/(\d+(?:\.\d+)?)\s*(?:s\b|secs?\b|seconds?\b|ثوان[يٍ]?|ثانية|ث\b)/);
  const times = num(/(\d+(?:\.\d+)?)\s*(?:x\b|×|times\b|مرات|ضعف)/);
  const pct = num(/(\d+(?:\.\d+)?)\s*(?:%|percent\b|بالمئة|بالمائة)/);
  const plain = num(/(\d+(?:\.\d+)?)/);

  const found = [];
  for (const [effect, re] of POWER_WORDS) {
    re.lastIndex = 0;
    if (!re.test(text)) continue;
    re.lastIndex = 0;
    text = text.replace(re, " ");
    if (!found.includes(effect)) found.push(effect);
    if (found.length >= CUSTOM_MAX_PARTS) break;
  }
  if (!found.length) return null;

  const dur = Math.min(120, Math.max(3, Math.round(secs ?? 15)));
  const parts = found.map((effect) => {
    let amount = CUSTOM_DEFAULT[effect];
    if (["sprint", "damage", "frenzy"].includes(effect) && times) amount = times;
    if (["heal", "regen", "shock", "blast", "vamp", "thorns"].includes(effect) && plain) amount = plain;
    if (effect === "armour" && pct) amount = Math.min(0.95, pct / 100);
    if (effect === "slowfield" && pct) amount = Math.max(0.05, 1 - pct / 100);
    if (CUSTOM_MAX[effect]) amount = Math.min(CUSTOM_MAX[effect], amount);
    if (FRACTIONAL.has(effect)) amount = Number(amount.toFixed(2));
    else amount = Math.round(amount);
    const instant = ["heal", "refill", "shock", "blast", "nuke"].includes(effect);
    return { effect, amount, dur: instant ? 0 : dur };
  });
  return {
    parts,
    dur: Math.max(...parts.map((p) => p.dur)),
    name: "Custom Power",
    desc: `${sentence(parts.map((p) => EFFECTS[p.effect].text(p.amount, p.dur)))}.`.replace(/^./, (c) => c.toUpperCase()),
  };
}

export const SKINS = build();
export const skinById = (id) => SKINS.find((s) => s.id === id) ?? SKINS[0];

/* ── wallet and wardrobe ─────────────────────────────────────── */

export const COINS_PER_WAVE = 10;

function normalise(raw) {
  const r = raw ?? {};
  const w = {
    coins: Number.isFinite(r.coins) ? r.coins : 0,
    owned: Array.isArray(r.owned) ? r.owned.filter((id) => typeof id === "string") : [],
    equipped: typeof r.equipped === "string" ? r.equipped : SKINS[0].id,
    code: { redeemed: r.code?.redeemed === true, active: r.code?.active === true },
    // the words the Custom skin's power is read from
    custom: typeof r.custom === "string" ? r.custom.slice(0, 200) : "",
  };
  if (!w.owned.includes(SKINS[0].id)) w.owned.push(SKINS[0].id);
  if (!SKINS.some((s) => s.id === w.equipped)) w.equipped = SKINS[0].id;
  return w;
}

// Signed in, this is loaded from your profile. As a guest it starts empty and
// is never written anywhere.
restoreLast();
export const wallet = normalise(readSave());

export function saveWallet() {
  return writeSave(wallet); // false while signed out
}

/** Swap in the progress belonging to whoever just signed in. */
export function reloadWallet() {
  Object.assign(wallet, normalise(readSave()));
  dropUnowned();
}

/** Keep what a guest earned and write it into the profile they just made. */
export function keepCurrentProgress() {
  saveWallet();
}

/** Wipe the in-memory run — used when signing out. */
export function resetWallet() {
  Object.assign(wallet, normalise(null));
}

/*
 * Everything the master code lends — on for one player while their code is,
 * and for every player while src/free.js says everything is free.
 */
export const everythingUnlocked = () => FREE_FOR_EVERYONE || wallet.code.active;

// The redeem code is an override rather than a purchase, so switching it
// off hands everything back.
export const owns = (id) => everythingUnlocked() || wallet.owned.includes(id);
// and on load, a skin worn but no longer yours is taken off (see dropUnowned)
dropUnowned();
export const boughtOutright = (id) => wallet.owned.includes(id);

export function earnCoins(n) {
  wallet.coins += n;
  saveWallet();
}

/*
 * Today's offer, applied to skins.
 *
 * Every one of the five offers now changes something here. Two of them used to
 * change nothing at all: priceOfSkin did not exist, so "One skin, one price"
 * named a skin and then charged full price for it, and bogoReward was imported
 * and never once called, so "Buy one, get one" gave out nothing. The banner
 * announced a deal on those days and the shop behaved as though there were
 * none, which is the offer "not working".
 *
 * None of this needs clicking. The offer comes from the date, so it is already
 * in force the moment the shop is opened.
 */

/*
 * The one skin today's "named" deal is on.
 *
 * Drawn only from the skins that can actually be bought with coins. Picking
 * across every skin would land on a Special or an OP about a fifth of the
 * time, and those are real-money rarities the build refuses to sell — so the
 * deal would again be a banner advertising something that cannot happen.
 */
const dealableSkins = () => SKINS.filter((s) => rarityOf(s.rarity).currency === "coins");

export const namedSkin = () => {
  const pool = dealableSkins();
  return pool[namedDealIndex(pool.length)] ?? SKINS[0];
};

/** How much the named deal takes off that skin. */
const NAMED_CUT = 0.5;

/** What `skin` costs today, in coins, after the offer. */
export function priceOfSkin(skin) {
  const r = rarityOf(skin.rarity);
  // Money skins take a percentage day's cut too, to the fil — the server
  // works the price out the same way (src/offer.js), so this is what is charged.
  if (r.currency !== "coins") return aedToday(r.cost);

  const offer = offerOfTheDay();
  // never round a price up: a discount that costs more is not a discount
  if (offer.kind === "cut") {
    return Math.max(1, Math.floor(r.cost * (1 - offer.pct / 100)));
  }
  if (offer.kind === "named" && skin.id === namedSkin().id) {
    return Math.max(1, Math.floor(r.cost * NAMED_CUT));
  }
  // A bogo day leaves prices alone; its deal is the second skin, below.
  return r.cost;
}

/** True when `skin` is cheaper today than it normally is. */
export const isDiscounted = (skin) => priceOfSkin(skin) < rarityOf(skin.rarity).cost;

/*
 * Which free skin a "buy one, get one" day throws in — drawn at random from
 * the rung below, out of the ones you do not already own.
 *
 * The pick has to be remembered rather than rolled fresh on every call, and
 * that is not a nicety. bogoGiftFor is asked three times for a single
 * purchase: once to tell you what is coming, once by buy() to actually grant
 * it, and once more to name it in the message afterwards. Rolling each time
 * would promise one skin, hand over a second and congratulate you on a third.
 *
 * The entry is dropped once the purchase goes through, so the next buy rolls
 * again, and it is ignored if the remembered skin is no longer in the pool —
 * which is what happens if you go and buy that skin yourself in the meantime.
 */
const pendingGift = new Map();

export function bogoGiftFor(skin) {
  if (offerOfTheDay().kind !== "bogo") return null;
  const rung = bogoReward(skin.rarity);
  if (!rung) return null;

  const pool = SKINS.filter((s) => s.rarity === rung && !wallet.owned.includes(s.id));
  if (pool.length === 0) return null;

  const remembered = pendingGift.get(skin.id);
  const stillAvailable = pool.find((s) => s.id === remembered);
  if (stillAvailable) return stillAvailable;

  const pick = pool[Math.floor(Math.random() * pool.length)];
  pendingGift.set(skin.id, pick.id);
  return pick;
}

/** Forget the remembered pick, so the next purchase rolls a fresh one. */
export const clearBogoGift = (skinId) => void pendingGift.delete(skinId);

/** Returns "ok", "poor", "real-money", or "code-only". */
export function buy(skin) {
  if (owns(skin.id)) return "ok";
  if (skin.codeOnly) return "code-only";
  const r = rarityOf(skin.rarity);
  if (r.currency === "aed") return "real-money";
  const price = priceOfSkin(skin);
  if (wallet.coins < price) return "poor";

  /*
   * Work out the gift before the purchase is recorded. bogoGiftFor skips what
   * you already own, and the bought skin is about to join that list — a gift
   * of the same rarity would then be filtered out by the thing we just bought.
   * It cannot happen today (no rung equals its own rarity) but a change to the
   * ladder should not quietly stop the gift arriving.
   */
  const gift = bogoGiftFor(skin);

  wallet.coins -= price;
  wallet.owned.push(skin.id);
  // the second skin arrives on its own; there is nothing to claim
  if (gift) wallet.owned.push(gift.id);
  // this purchase is done with its pick; a later one rolls again
  clearBogoGift(skin.id);
  saveWallet();
  return "ok";
}

/** Marks the code as entered and switches it on. */
export function redeemCode() {
  wallet.code.redeemed = true;
  wallet.code.active = true;
  saveWallet();
  return SKINS.length;
}

/** Flips the code on or off once it has been entered. */
export function setCodeActive(on) {
  wallet.code.active = !!on;
  // an equipped skin you no longer own falls back to the starter
  dropUnowned();
  saveWallet();
}

/*
 * A skin worn but no longer yours — the code switched off, or free-for-all
 * over — goes back to the starter. Checked on load as well, or the end of a
 * free weekend would leave everyone still wearing what they never got.
 */
export function dropUnowned() {
  if (!owns(wallet.equipped)) wallet.equipped = SKINS[0].id;
}

export function equip(skin) {
  if (!owns(skin.id)) return false;
  wallet.equipped = skin.id;
  saveWallet();
  return true;
}
