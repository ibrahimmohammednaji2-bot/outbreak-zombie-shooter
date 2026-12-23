/*
 * Special OP, the other eighty-nine.
 *
 * The first eleven (skins.js HEROES) each have a body and a power written by
 * hand. These are built from parts instead, so there can be a hundred of them
 * without a hundred bodies and a hundred powers to keep working:
 *
 *   costume   a recipe for the character's body: a head, eyes, horns or ears,
 *             wings or fins, a tail, claws or crystals, in the skin's colours.
 *             Built by buildKit in src/gfx/costumes.js.
 *   kit       what the character does. `z` is the list of moves one press of
 *             Z sets off together, chosen for what that character is — a moth
 *             freezes, a frog swallows, a clock stops time — and `passive` is
 *             what it is all the time, if anything. Played by main.js (search
 *             "the kit powers").
 *   power     the E power: a name and the effect it is known for. The other
 *             four effects are drawn by skins.js so no two skins in the game
 *             share a combination.
 *
 * They are overpowered on purpose: Special OP is the top of the game.
 *
 * Every one of these is an original character. They are inspired by the kinds
 * of heroes cartoons are full of — crystal giants, ice moths, ghosts, slime,
 * fish-men, magnet robots — but the names and the looks are this game's own.
 *
 * Damage is measured in "zombies' health": what a plain walker can take on
 * the wave you are on, so a power is as good on wave 40 as on wave 4.
 */

/** Tiny Genius's machines, by id, as one particular one is named in a description. */
export const MACHINE_NAME = { turret: "Laser Turret", ice: "Ice Box", magnet: "Zombie Magnet", rockets: "Rocket Box", fixit: "Fix-It Station" };

/* ── the moves one Z press can set off, in words (the last twelve kinds came with src/original-heroes.js) ── */

export const STEP_TEXT = {
  nova: (s) => `blasts everything within ${s.r} m for ${s.m}× a zombie's health`,
  beam: (s) => `fires a beam through everything in its path for ${s.m}× a zombie's health`,
  fan: (s) => (s.spread >= 360 ? `fires ${s.n} beams all around you, ${s.m}× a zombie's health each` : `fires ${s.n} beams in a fan, ${s.m}× a zombie's health each`),
  bolt: (s) => `chains lightning through the ${s.n} nearest zombies, ${s.m}× a zombie's health each`,
  storm: (s) => `calls a lightning storm on the zombies within ${s.r} m for ${s.t} seconds, ${s.m}× a zombie's health a strike`,
  freeze: (s) => `freezes every zombie within ${s.r} m for ${s.t} seconds`,
  timestop: (s) => `stops time: every zombie on the map is frozen for ${s.t} seconds`,
  quake: (s) => `slams the ground for ${s.m}× a zombie's health within ${s.r} m and stuns them for ${s.t} seconds`,
  pulse: (s) => `sends out ${s.n} shock waves ${s.r} m wide, ${s.m}× a zombie's health each`,
  lift: (s) => `throws every zombie within ${s.r} m into the air and slams them down for ${s.m}× a zombie's health`,
  web: (s) => `webs every zombie within ${s.r} m together and holds them for ${s.t} seconds`,
  vortex: (s) => `opens a black hole that drags in everything within ${s.r} m and crushes it`,
  dash: (s) => `charges you at ${s.s}× speed for ${s.t} seconds, killing everything you touch`,
  teleport: (s) => `blinks you ${s.d} m ahead and explodes for ${s.m}× a zombie's health`,
  spin: (s) => `spins you for ${s.t} seconds: nothing can hurt you and everything within ${s.r} m takes ${s.dps} a second`,
  shield: (s) => `nothing can hurt you for ${s.t} seconds`,
  giant: (s) => `makes you a giant for ${s.t} seconds with ${s.d}× damage and half the damage taken`,
  rage: (s) => `sends you berserk for ${s.t} seconds with ${s.d}× damage and ${s.s}× speed`,
  heal: (s) => `heals you to full and takes ${s.pct}% off every hit for ${s.t} seconds`,
  vanish: (s) => `makes the zombies lose track of you for ${s.t} seconds`,
  summon: (s) => `turns the ${s.n} nearest zombies to your side`,
  mindall: (s) => `turns every zombie within ${s.r} m to your side`,
  machine: (s) => `sets down a ${MACHINE_NAME[s.machine]}`,
  army: (s) => `sets down ${s.n} ${MACHINE_NAME[s.machine]}s around you`,
  volley: (s) => `fires ${s.n} homing rockets`,
  meteor: (s) => `drops ${s.n} meteors on the zombies around you`,
  zone: (s) => `leaves a ${s.r} m pool of ${s.what} for ${s.t} seconds that burns for ${s.dps} a second`,
  swallow: (s) => `swallows the ${s.n} nearest zombies whole and heals you ${s.h} for each`,
  drain: (s) => `drains the ${s.n} nearest zombies for ${s.m}× a zombie's health each and heals you as much`,
  boulder: (s) => `rolls ${s.n} boulders that flatten everything in their way`,
  // the moves the twelve originals brought (src/original-heroes.js)
  ring: (s) => `raises a ring of ${s.n} pools of ${s.what} ${s.r} m round you for ${s.t} seconds, each burning for ${s.dps} a second`,
  chain: (s) => `sends lightning leaping from zombie to zombie through ${s.n} of them, ${s.m}× a zombie's health each`,
  lob: (s) => `throws ${s.what} ${s.d} m ahead that splashes every zombie within ${s.r} m for ${s.m}× a zombie's health and freezes them for ${s.t} seconds`,
  clockstop: (s) => `stops the clock for every zombie within ${s.r} m for ${s.t} seconds, then hits them all at once for ${s.m}× a zombie's health`,
  wisps: (s) => `sends out ${s.n} ghost lights that hunt zombies down and burn each one they reach for ${s.m}× a zombie's health`,
  trail: (s) => `leaves a wall of light behind you for ${s.t} seconds that stays ${s.life} seconds and burns every zombie touching it for ${s.dps} a second`,
  swarm: (s) => `lets loose a swarm of bees for ${s.t} seconds that chases the zombies and stings everything in it for ${s.dps} a second`,
  whirlwind: (s) => `whips up a whirlwind ahead of you for ${s.t} seconds that drags in every zombie within ${s.r} m and grinds them for ${s.dps} a second`,
  spikes: (s) => `bursts a line of ${s.n} crystal spikes out of the ground ${s.d} m ahead, each throwing the zombies on it up for ${s.m}× a zombie's health`,
  tangle: (s) => `ties every zombie within ${s.r} m to your strings, drags them into one knot for ${s.m}× a zombie's health and holds them for ${s.t} seconds`,
  anchor: (s) => `drops a giant anchor ${s.d} m ahead that crushes every zombie within ${s.r} m for ${s.m}× a zombie's health and stuns them for ${s.t} seconds`,
  junk: (s) => `builds a turret out of scrap that fires ${s.rate} shots a second at the nearest zombies for ${s.t} seconds, ${s.m}× a zombie's health each`,
};

/* ── what a character is all the time, in words ── */

export const PASSIVE_TEXT = {
  speed: (p) => `You move ${p.s} times as fast as normal.`,
  tough: (p) => `You take ${p.pct}% less damage from everything.`,
  strong: (p) => `Every hit you land does ${p.d} times the damage.`,
  knife: (p) => `Your knife does ${p.k} times the damage of a normal knife.`,
  regen: (p) => `You heal ${p.h} health every second, all the time.`,
  vampire: (p) => `Every zombie you kill heals you ${p.h} health.`,
  aura: (p) => `Every zombie within ${p.r} metres of you takes ${p.dps} damage a second.`,
};

/*
 * What the skin panel and the HUD show for a kit. Written as parts joined
 * with " · " — the passive, then "Z:" and each move, then how often — because
 * that is how the Arabic layer reads a line of parts, one part at a time.
 */
export function kitAbility(kit) {
  const parts = [];
  if (kit.passive) parts.push(PASSIVE_TEXT[kit.passive.kind](kit.passive));
  if (kit.z?.length) {
    const steps = kit.z.map((s) => STEP_TEXT[s.k](s));
    parts.push(`Z: ${steps[0]}`, ...steps.slice(1), `every ${kit.cd} seconds`);
  }
  return { name: kit.name, z: !!kit.z?.length, text: parts.join(" · ") };
}

/* ── the eighty-nine ── */

/*
 * H(name, [skin, primary, secondary, accent], costume, kit, [E power, its signature effect])
 *   skin is the body, primary and secondary the clothes the base model still
 *   shows, accent the glow of eyes and crystals.
 * kit: { name, cd, z: [moves], passive? }
 */
const H = (name, c, costume, kit, power) => ({ name, colours: c, costume, kit, power });
// the always-on part, short
const P = (kind, v) => ({ kind, ...v });

export const KIT_HEROES = [
  // ── crystal, rock and metal ──
  H("Crystal Crag", [0x4fd8a0, 0x2a8a6a, 0x16483a, 0x9fffe0], { head: "crystal", eyes: [2, 0x9fffe0], back: "crystals", arms: "crystals" },
    { name: "Crystal Storm", cd: 9, color: 0x9fffe0, passive: P("tough", { pct: 50 }), z: [{ k: "fan", n: 7, m: 12, spread: 50 }, { k: "shield", t: 4 }] }, ["Diamond Storm", "thorns"]),
  H("Prism Rock", [0x8e5bd8, 0x3a2470, 0x1c1238, 0xff7bf0], { head: "crystal", eyes: [1, 0xffd0ff], horns: "crown", arms: "glow", chest: "core" },
    { name: "Rainbow Burst", cd: 10, color: 0xff7bf0, z: [{ k: "fan", n: 12, m: 10, spread: 360 }, { k: "freeze", r: 12, t: 4 }] }, ["Spectrum Overload", "damage"]),
  H("Gravity Rock", [0x6b5a4a, 0x3a3028, 0x1e1914, 0xb06bff], { head: "rock", eyes: [2, 0xb06bff], back: "crystals", chest: "core" },
    { name: "Gravity Slam", cd: 12, color: 0xb06bff, passive: P("tough", { pct: 40 }), z: [{ k: "lift", r: 16, m: 15 }, { k: "vortex", r: 18 }] }, ["Heavy World", "slowfield"]),
  H("Lava Golem", [0x3c2a24, 0x2a1d18, 0x150e0b, 0xff6a1a], { head: "rock", eyes: [2, 0xffa040], arms: "fists", chest: "core" },
    { name: "Volcano", cd: 12, color: 0xff6a1a, passive: P("aura", { r: 4, dps: 1500 }), z: [{ k: "meteor", n: 16 }, { k: "zone", r: 10, t: 8, dps: 2000, what: "lava" }] }, ["Eruption", "blast"]),
  H("Iron Colossus", [0x8a8f96, 0x4a4f56, 0x2a2e33, 0x6fd8ff], { head: "robot", eyes: [2, 0x6fd8ff], arms: "fists", chest: "armor" },
    { name: "Iron Fortress", cd: 12, color: 0x6fd8ff, passive: P("tough", { pct: 75 }), z: [{ k: "shield", t: 8 }, { k: "quake", r: 14, m: 12, t: 4 }] }, ["Steel Wall", "armour"]),
  H("Gold Golem", [0xe6b830, 0xa8801c, 0x5c440c, 0xfff2a0], { head: "rock", eyes: [2, 0xfff2a0], arms: "fists", horns: "crown" },
    { name: "Midas Crush", cd: 12, color: 0xfff2a0, passive: P("strong", { d: 3 }), z: [{ k: "quake", r: 12, m: 20, t: 3 }, { k: "rage", t: 10, d: 3, s: 1.5 }] }, ["Midas Touch", "points"]),
  H("Block Buddy", [0xe8423a, 0x2a6ae8, 0xf0c82a, 0x2ae86a], { head: "robot", eyes: [2, 0xffffff], back: "spikes", arms: "fists" },
    { name: "Brick Army", cd: 14, color: 0xf0c82a, z: [{ k: "army", n: 3, machine: "turret" }, { k: "shield", t: 5 }] }, ["Building Blocks", "shield"]),
  H("Magnet Head", [0x9aa4b0, 0xc8302a, 0x2a3040, 0xff4040], { head: "robot", eyes: [1, 0xff4040], horns: "pair", chest: "emblem" },
    { name: "Mega Magnet", cd: 12, color: 0xff4040, z: [{ k: "machine", machine: "magnet" }, { k: "web", r: 20, t: 5 }] }, ["Polar Pull", "decoy"]),

  // ── fire, ice, water and weather ──
  H("Frost Moth", [0x4a7ed8, 0x22407a, 0x10203c, 0xbfeeff], { head: "bug", eyes: [2, 0x9ffcff], horns: "antennae", back: "wings", tail: "long" },
    { name: "Absolute Freeze", cd: 12, color: 0xbfeeff, passive: P("speed", { s: 1.6 }), z: [{ k: "freeze", r: 30, t: 12 }, { k: "pulse", n: 3, r: 15, m: 6 }] }, ["Absolute Zero", "freeze"]),
  H("Ice Dragon", [0x9fd8f0, 0x4a8ab0, 0x22485c, 0xffffff], { head: "dino", eyes: [2, 0x2affff], back: "batwings", tail: "spiked", horns: "pair" },
    { name: "Frost Breath", cd: 10, color: 0xd8f8ff, z: [{ k: "fan", n: 9, m: 10, spread: 60 }, { k: "freeze", r: 20, t: 10 }] }, ["Blizzard", "slowfield"]),
  H("Snow Brute", [0xf2f6f8, 0x9ab0c0, 0x5a6a78, 0x6fc8ff], { head: "beast", eyes: [2, 0x6fc8ff], horns: "ears", arms: "fists" },
    { name: "Avalanche", cd: 11, color: 0xdff6ff, passive: P("tough", { pct: 60 }), z: [{ k: "lift", r: 14, m: 15 }, { k: "freeze", r: 14, t: 6 }] }, ["Snowstorm", "freeze"]),
  H("Bog Blaze", [0x4a6a2a, 0x2a3a18, 0x1a2410, 0xff8a20], { head: "plant", eyes: [2, 0xffd040], arms: "glow", back: "spikes" },
    { name: "Marsh Gas", cd: 10, color: 0xff8a20, passive: P("regen", { h: 10 }), z: [{ k: "zone", r: 12, t: 10, dps: 2500, what: "burning marsh gas" }, { k: "nova", r: 12, m: 10 }] }, ["Methane Burst", "regen"]),
  H("Dragon Pup", [0xd83a2a, 0x7a1c14, 0x3c0e0a, 0xffb020], { head: "dino", eyes: [2, 0xffe040], back: "batwings", tail: "spiked", horns: "pair" },
    { name: "Dragon Fury", cd: 12, color: 0xff6a10, z: [{ k: "fan", n: 5, m: 15, spread: 40 }, { k: "meteor", n: 8 }, { k: "rage", t: 8, d: 2, s: 1.3 }] }, ["Dragon Rage", "frenzy"]),
  H("Tide Shell", [0x2a8a9a, 0x1a4a5a, 0x0c252c, 0x6ff0ff], { head: "fish", eyes: [2, 0x6ff0ff], back: "shell", arms: "blades" },
    { name: "Riptide", cd: 10, color: 0x6ff0ff, passive: P("tough", { pct: 40 }), z: [{ k: "pulse", n: 4, r: 16, m: 8 }, { k: "shield", t: 3 }] }, ["Tidal Wave", "shock"]),
  H("Cloud Spirit", [0xe8f0ff, 0xb0c4e8, 0x6a7ea0, 0x9fd8ff], { head: "ghost", eyes: [2, 0x2a6aff], back: "wings", chest: "emblem" },
    { name: "Thunderhead", cd: 14, color: 0x9fd8ff, passive: P("regen", { h: 15 }), z: [{ k: "storm", t: 8, m: 10, r: 25 }, { k: "heal", pct: 70, t: 10 }] }, ["Rain Dance", "regen"]),
  H("Thunder Bird", [0xf0d020, 0x2a2a6a, 0x14143a, 0xfff8a0], { head: "bird", eyes: [2, 0x6fd8ff], back: "wings", tail: "long" },
    { name: "Thunder Storm", cd: 12, color: 0xfff8a0, passive: P("speed", { s: 1.5 }), z: [{ k: "storm", t: 10, m: 15, r: 30 }, { k: "bolt", n: 15, m: 10 }] }, ["Storm Front", "frenzy"]),
  H("Tornado Kid", [0xa8b8c8, 0x5a6a7a, 0x2a333c, 0xe0f0ff], { head: "ghost", eyes: [2, 0xe0f0ff], back: "cape", horns: "crest" },
    { name: "Twister", cd: 12, color: 0xe0f0ff, z: [{ k: "spin", t: 6, r: 6, dps: 4000 }, { k: "vortex", r: 20 }] }, ["Cyclone", "sprint"]),
  H("Volt Squid", [0x3a2a8a, 0x1c144a, 0x0e0a24, 0x40fff0], { head: "slime", eyes: [2, 0x40fff0], tail: "long", arms: "glow" },
    { name: "Static Grip", cd: 10, color: 0x40fff0, z: [{ k: "bolt", n: 20, m: 8 }, { k: "web", r: 16, t: 4 }] }, ["Overcharge", "shock"]),

  // ── beasts ──
  H("Sniff Hound", [0xe8782a, 0x7a3c14, 0x3a1c0a, 0xffd0a0], { head: "beast", eyes: [0, 0], back: "spikes", tail: "long", arms: "claws" },
    { name: "Pack Pounce", cd: 12, color: 0xffd0a0, passive: P("vampire", { h: 30 }), z: [{ k: "dash", s: 3.5, t: 5 }, { k: "summon", n: 6 }] }, ["Pack Hunter", "vamp"]),
  H("Howl Wolf", [0x5a6a9a, 0x2a3450, 0x151a28, 0x8fd8ff], { head: "beast", eyes: [2, 0x8fd8ff], horns: "ears", tail: "long", arms: "claws" },
    { name: "Alpha Howl", cd: 12, color: 0x8fd8ff, z: [{ k: "pulse", n: 3, r: 18, m: 10 }, { k: "freeze", r: 18, t: 4 }, { k: "rage", t: 8, d: 2, s: 1.5 }] }, ["Moon Howl", "shock"]),
  H("Moon Wolf", [0xc0c8d8, 0x5a6070, 0x2a2e36, 0xfff2c0], { head: "beast", eyes: [2, 0xfff2c0], horns: "ears", tail: "long", arms: "claws" },
    { name: "Werewolf", cd: 15, color: 0xfff2c0, passive: P("strong", { d: 3 }), z: [{ k: "giant", t: 12, d: 4 }, { k: "spin", t: 4, r: 5, dps: 3000 }] }, ["Lunar Fury", "damage"]),
  H("Web Ape", [0x2a3a8a, 0x101a40, 0x080d20, 0x40ff80], { head: "beast", eyes: [4, 0x40ff80], tail: "long", arms: "claws" },
    { name: "Web Swing", cd: 11, color: 0xf0fff0, passive: P("speed", { s: 1.5 }), z: [{ k: "web", r: 24, t: 8 }, { k: "teleport", d: 12, m: 10, r: 8 }] }, ["Web Trap", "freeze"]),
  H("Zap Yeti", [0xf8f8f8, 0x8a9aa8, 0x404a54, 0x40c8ff], { head: "beast", eyes: [2, 0x40c8ff], horns: "ears", arms: "fists", chest: "emblem" },
    { name: "Thunder Clap", cd: 10, color: 0x40c8ff, passive: P("tough", { pct: 50 }), z: [{ k: "quake", r: 14, m: 12, t: 4 }, { k: "bolt", n: 12, m: 10 }] }, ["Blizzard Bolt", "steady"]),
  H("Night Bat", [0x2a1c3a, 0x14101e, 0x0a0810, 0xff2a4a], { head: "beast", eyes: [2, 0xff2a4a], horns: "ears", back: "batwings" },
    { name: "Blood Feast", cd: 12, color: 0xff2a4a, passive: P("vampire", { h: 40 }), z: [{ k: "drain", n: 10, m: 10 }, { k: "vanish", t: 5 }] }, ["Blood Moon", "vamp"]),
  H("Dash Panther", [0x1a1a24, 0x2a2a3a, 0x101018, 0x40a0ff], { head: "beast", eyes: [2, 0x40a0ff], horns: "ears", tail: "long", arms: "claws" },
    { name: "Panther Strike", cd: 10, color: 0x40a0ff, passive: P("speed", { s: 2.5 }), z: [{ k: "dash", s: 4, t: 6 }, { k: "teleport", d: 15, m: 15, r: 8 }] }, ["Shadow Sprint", "sprint"]),
  H("Spark Fox", [0xf08a2a, 0xf8f0e8, 0x6a3a14, 0xffe060], { head: "beast", eyes: [2, 0xffe060], horns: "ears", tail: "long" },
    { name: "Fox Fire", cd: 10, color: 0xffe060, passive: P("speed", { s: 2 }), z: [{ k: "zone", r: 8, t: 8, dps: 2500, what: "fox fire" }, { k: "fan", n: 6, m: 10, spread: 360 }] }, ["Wildfire", "frenzy"]),
  H("Sand Sphinx", [0xe0b870, 0x8a6a30, 0x4a3818, 0x40e0ff], { head: "beast", eyes: [2, 0x40e0ff], horns: "crown", back: "wings", tail: "long" },
    { name: "Sand Tomb", cd: 12, color: 0xf0d090, z: [{ k: "vortex", r: 22 }, { k: "freeze", r: 22, t: 8 }] }, ["Desert Curse", "cloak"]),
  H("Quantum Cat", [0x7a3ad8, 0x2a1450, 0x140a28, 0x40fff8], { head: "beast", eyes: [2, 0x40fff8], horns: "ears", tail: "long" },
    { name: "Quantum Jump", cd: 9, color: 0x40fff8, z: [{ k: "teleport", d: 18, m: 20, r: 10 }, { k: "vanish", t: 8 }] }, ["Blink Jump", "cloak"]),
  H("Rock Rhino", [0x8a8a86, 0x4a4a46, 0x262624, 0xffd040], { head: "beast", eyes: [2, 0xffd040], horns: "horn", arms: "fists", chest: "armor" },
    { name: "Rhino Charge", cd: 10, color: 0xffd040, passive: P("tough", { pct: 60 }), z: [{ k: "dash", s: 4, t: 6 }, { k: "quake", r: 10, m: 15, t: 3 }] }, ["Rhino Rush", "armour"]),
  H("Magma Mole", [0x6a3a2a, 0x3a1e14, 0x1c0e0a, 0xff7a20], { head: "beast", eyes: [2, 0xff7a20], arms: "drills" },
    { name: "Eruption Dig", cd: 12, color: 0xff7a20, z: [{ k: "quake", r: 16, m: 15, t: 4 }, { k: "zone", r: 12, t: 8, dps: 2500, what: "lava" }] }, ["Fault Line", "blast"]),
  H("Drill Mole", [0xc8a040, 0x5a4a20, 0x2c2410, 0xffe080], { head: "robot", eyes: [2, 0xffe080], arms: "drills", chest: "armor" },
    { name: "Earth Drill", cd: 10, color: 0xffd060, z: [{ k: "teleport", d: 15, m: 15, r: 10 }, { k: "lift", r: 12, m: 15 }] }, ["Earth Breaker", "shock"]),

  // ── bugs ──
  H("Buzz Stinger", [0x8ac82a, 0x3a5a14, 0x1c2c0a, 0xffe040], { head: "bug", eyes: [4, 0x40ff40], horns: "antennae", back: "wings", tail: "spiked" },
    { name: "Stink Swarm", cd: 12, color: 0xa0ff40, passive: P("speed", { s: 1.5 }), z: [{ k: "zone", r: 12, t: 10, dps: 2000, what: "stink gas" }, { k: "summon", n: 4 }] }, ["Swarm", "slowfield"]),
  H("Munch Beetle", [0x3a8a3a, 0x1c4a1c, 0x0e250e, 0xffd040], { head: "bug", eyes: [2, 0xffd040], horns: "horn", back: "shell" },
    { name: "Big Bite", cd: 10, color: 0xffd040, passive: P("vampire", { h: 25 }), z: [{ k: "swallow", n: 8, r: 8, h: 15 }, { k: "rage", t: 8, d: 3, s: 1.2 }] }, ["Feeding Frenzy", "regen"]),
  H("Roll Bug", [0x2a6ad8, 0x14306a, 0x0a1835, 0xff9a20], { head: "bug", eyes: [2, 0xff9a20], back: "shell" },
    { name: "Strike Ball", cd: 9, color: 0xff9a20, passive: P("tough", { pct: 40 }), z: [{ k: "boulder", n: 3 }, { k: "nova", r: 8, m: 10 }] }, ["Bowling Strike", "blast"]),
  H("Mega Mantis", [0x6ad83a, 0x2a5a14, 0x152c0a, 0xffff60], { head: "bug", eyes: [2, 0xffff60], horns: "antennae", arms: "blades", back: "wings" },
    { name: "Scythe Storm", cd: 11, color: 0xffff60, passive: P("knife", { k: 100 }), z: [{ k: "spin", t: 6, r: 5, dps: 5000 }, { k: "dash", s: 3, t: 3 }] }, ["Praying Strike", "damage"]),
  H("Honey Buzz", [0xf0c020, 0x3a2a10, 0x1c1408, 0xffffff], { head: "bug", eyes: [2, 0x2a2a2a], horns: "antennae", back: "wings", tail: "spiked" },
    { name: "Killer Bees", cd: 12, color: 0xffd040, z: [{ k: "volley", n: 20 }, { k: "summon", n: 6 }] }, ["Hive Mind", "points"]),
  H("Mecha Moth", [0x9a9aa8, 0x4a4a58, 0x24242c, 0xff40a0], { head: "bug", eyes: [2, 0xff40a0], horns: "antennae", back: "wings", chest: "core" },
    { name: "Missile Swarm", cd: 12, color: 0xff40a0, passive: P("speed", { s: 1.5 }), z: [{ k: "volley", n: 24 }, { k: "vanish", t: 4 }] }, ["Dust Bomb", "decoy"]),
  H("Shell Brain", [0xe8a07a, 0x8a4a3a, 0x45251c, 0x60c0ff], { head: "dome", eyes: [4, 0x60c0ff], back: "shell", arms: "claws" },
    { name: "Brain Blast", cd: 14, color: 0x60c0ff, passive: P("tough", { pct: 40 }), z: [{ k: "bolt", n: 25, m: 10 }, { k: "mindall", r: 10 }] }, ["Big Idea", "steady"]),

  // ── sea ──
  H("Deep Jaw", [0x5a8aa8, 0x2a4a5c, 0x15252e, 0xffe060], { head: "fish", eyes: [2, 0xffe060], back: "fins", tail: "fish", arms: "claws" },
    { name: "Shark Frenzy", cd: 11, color: 0xffe060, passive: P("vampire", { h: 30 }), z: [{ k: "dash", s: 3.5, t: 5 }, { k: "swallow", n: 10, r: 6, h: 15 }] }, ["Feeding Time", "vamp"]),
  H("Sky Ray", [0xd82a3a, 0x6a141c, 0x350a0e, 0x40ff80], { head: "fish", eyes: [2, 0x40ff80], back: "wings", tail: "long" },
    { name: "Neuro Strike", cd: 11, color: 0x40ff80, passive: P("speed", { s: 1.8 }), z: [{ k: "volley", n: 16 }, { k: "freeze", r: 20, t: 6 }] }, ["Sky Dive", "sprint"]),
  H("Coral Knight", [0xf07a8a, 0x8a3a4a, 0x451d25, 0x80fff0], { head: "fish", eyes: [2, 0x80fff0], back: "crystals", chest: "armor" },
    { name: "Coral Reef", cd: 13, color: 0xff9aa8, passive: P("tough", { pct: 70 }), z: [{ k: "shield", t: 8 }, { k: "zone", r: 10, t: 10, dps: 3000, what: "coral spikes" }] }, ["Reef Guard", "armour"]),
  H("Bubble Fish", [0xf0a030, 0xf8f8f8, 0x8a5a18, 0x80d8ff], { head: "fish", eyes: [2, 0x2a2a2a], back: "fins", tail: "fish" },
    { name: "Bubble Trap", cd: 12, color: 0x80d8ff, passive: P("regen", { h: 12 }), z: [{ k: "web", r: 20, t: 6 }, { k: "shield", t: 6 }] }, ["Bubble Bath", "heal"]),
  H("Jolt Jelly", [0x40a0ff, 0x2050a0, 0x102850, 0xc0f0ff], { head: "ghost", eyes: [2, 0xc0f0ff], tail: "long", arms: "glow" },
    { name: "Jellyfish Storm", cd: 12, color: 0xc0f0ff, passive: P("aura", { r: 4, dps: 2000 }), z: [{ k: "storm", t: 8, m: 12, r: 20 }, { k: "freeze", r: 15, t: 5 }] }, ["Electric Sea", "thorns"]),
  H("Spin Top", [0x3a8a5a, 0x1c4a2c, 0x0e2516, 0xa0ffc0], { head: "dome", eyes: [2, 0xa0ffc0], back: "shell" },
    { name: "Top Spin", cd: 10, color: 0xa0ffc0, passive: P("speed", { s: 1.8 }), z: [{ k: "spin", t: 8, r: 6, dps: 4000 }, { k: "boulder", n: 1 }] }, ["Whirlwind", "frenzy"]),
  H("Turbo Turtle", [0x4a8a3a, 0x8a5a2a, 0x452c14, 0xffe040], { head: "dino", eyes: [2, 0xffe040], back: "shell" },
    { name: "Shell Rocket", cd: 11, color: 0xffe040, passive: P("tough", { pct: 70 }), z: [{ k: "dash", s: 4, t: 6 }, { k: "quake", r: 10, m: 12, t: 3 }] }, ["Hard Shell", "shield"]),

  // ── slime and goo ──
  H("Gloop Blob", [0x6af03a, 0x3a8a1c, 0x1c450e, 0xd0ff60], { head: "slime", eyes: [2, 0x1a1a1a], arms: "glow" },
    { name: "Goo Flood", cd: 12, color: 0xd0ff60, passive: P("tough", { pct: 60 }), z: [{ k: "zone", r: 14, t: 10, dps: 2500, what: "acid goo" }, { k: "freeze", r: 14, t: 6 }] }, ["Acid Bath", "thorns"]),
  H("Circuit Goo", [0x1a1a1a, 0x2a2a2a, 0x101010, 0x40ff60], { head: "slime", eyes: [1, 0x40ff60], chest: "emblem", arms: "glow" },
    { name: "Tech Takeover", cd: 15, color: 0x40ff60, z: [{ k: "army", n: 3, machine: "turret" }, { k: "mindall", r: 12 }] }, ["System Upgrade", "ammo"]),
  H("Gulp Gobbler", [0x4a7a2a, 0x2a4a14, 0x15250a, 0xa0ff40], { head: "frog", eyes: [4, 0xa0ff40] },
    { name: "Bottomless Gulp", cd: 11, color: 0xa0ff40, passive: P("vampire", { h: 30 }), z: [{ k: "swallow", n: 15, r: 10, h: 20 }, { k: "nova", r: 10, m: 15 }] }, ["Mega Gulp", "heal"]),
  H("Candy Golem", [0xff8ad8, 0xff4aa8, 0x8a2a5a, 0xffffff], { head: "slime", eyes: [2, 0x2a2a2a], arms: "fists" },
    { name: "Sugar Rush", cd: 14, color: 0xff8ad8, passive: P("regen", { h: 15 }), z: [{ k: "heal", pct: 70, t: 10 }, { k: "rage", t: 10, d: 3, s: 1.6 }] }, ["Sweet Tooth", "sprint"]),
  H("Jelly Bean", [0xd83a8a, 0x6a1c45, 0x350e22, 0xffe0f0], { head: "slime", eyes: [2, 0xffffff] },
    { name: "Jelly Bounce", cd: 12, color: 0xffe0f0, passive: P("tough", { pct: 50 }), z: [{ k: "lift", r: 16, m: 12 }, { k: "heal", pct: 60, t: 8 }] }, ["Jelly Wall", "armour"]),
  H("Gas Bag", [0x8a9a3a, 0x4a5014, 0x25280a, 0xe0ff40], { head: "slime", eyes: [2, 0xe0ff40], chest: "ribs" },
    { name: "Toxic Cloud", cd: 12, color: 0xc0ff30, z: [{ k: "zone", r: 14, t: 12, dps: 3000, what: "toxic gas" }, { k: "pulse", n: 3, r: 10, m: 8 }] }, ["Stink Bomb", "decoy"]),

  // ── ghosts, mummies and spooky ──
  H("Pale Phantom", [0xd8d8e0, 0x4a4a5a, 0x202028, 0x6a2aff], { head: "ghost", eyes: [1, 0x6a2aff], chest: "ribs", back: "cape" },
    { name: "Haunt", cd: 12, color: 0x6a2aff, passive: P("speed", { s: 1.5 }), z: [{ k: "vanish", t: 12 }, { k: "drain", n: 8, m: 15 }] }, ["Haunting", "cloak"]),
  H("Wrap Mummy", [0xe8dcb8, 0x8a7a58, 0x45392a, 0xffe040], { head: "skull", eyes: [1, 0xffe040], chest: "ribs" },
    { name: "Mummy's Curse", cd: 12, color: 0xf0e8c8, passive: P("tough", { pct: 50 }), z: [{ k: "web", r: 22, t: 10 }, { k: "drain", n: 6, m: 12 }] }, ["Ancient Curse", "freeze"]),
  H("Grim Mask", [0x3a2a2a, 0x1c1414, 0x0e0a0a, 0xff3a2a], { head: "skull", eyes: [2, 0xff3a2a], horns: "pair", back: "cape" },
    { name: "Terror", cd: 13, color: 0xff6040, z: [{ k: "freeze", r: 25, t: 8 }, { k: "summon", n: 6 }] }, ["Nightmare", "slowfield"]),
  H("Pirate Ghost", [0xa0e8d8, 0x2a4a45, 0x152522, 0x40ffd0], { head: "ghost", eyes: [2, 0x40ffd0], back: "cape", arms: "blades" },
    { name: "Ghost Ship", cd: 15, color: 0x40ffd0, z: [{ k: "summon", n: 10 }, { k: "meteor", n: 10 }] }, ["Cursed Gold", "points"]),
  H("Hex Witch", [0x8a3ad8, 0x2a1450, 0x150a28, 0x60ff60], { head: "human", eyes: [2, 0x60ff60], horns: "pair", back: "cape" },
    { name: "Hex Storm", cd: 15, color: 0x60ff60, passive: P("regen", { h: 10 }), z: [{ k: "mindall", r: 14 }, { k: "bolt", n: 15, m: 10 }] }, ["Witching Hour", "decoy"]),
  H("Ghost Knight", [0xb8c8d8, 0x3a4a5a, 0x1c252e, 0x60e0ff], { head: "robot", eyes: [1, 0x60e0ff], back: "cape", chest: "armor" },
    { name: "Spectral Charge", cd: 12, color: 0x60e0ff, passive: P("aura", { r: 5, dps: 2500 }), z: [{ k: "dash", s: 3.5, t: 5 }, { k: "shield", t: 5 }] }, ["Spectral Guard", "shield"]),
  H("Bolt Brute", [0x5a8a6a, 0x2a3a30, 0x151d18, 0x80ffff], { head: "skull", eyes: [2, 0x80ffff], horns: "bolts", arms: "fists" },
    { name: "Monster Lightning", cd: 12, color: 0x80ffff, passive: P("strong", { d: 2.5 }), z: [{ k: "storm", t: 8, m: 15, r: 25 }, { k: "quake", r: 12, m: 15, t: 3 }] }, ["Monster Mash", "armour"]),
  H("Shadow Imp", [0x2a1a3a, 0x140a1c, 0x0a050e, 0xff40ff], { head: "skull", eyes: [2, 0xff40ff], horns: "pair", tail: "spiked" },
    { name: "Shadow Hop", cd: 9, color: 0xff40ff, passive: P("speed", { s: 2 }), z: [{ k: "teleport", d: 15, m: 15, r: 8 }, { k: "vanish", t: 6 }] }, ["Dark Mischief", "cloak"]),
  H("Pumpkin Punk", [0xf07a1a, 0x2a1a0a, 0x150d05, 0xffd040], { head: "plant", eyes: [2, 0xffd040], back: "cape" },
    { name: "Pumpkin Patch", cd: 12, color: 0xff8a20, z: [{ k: "meteor", n: 14 }, { k: "zone", r: 8, t: 8, dps: 2000, what: "pumpkin fire" }] }, ["Trick or Treat", "points"]),

  // ── plants ──
  H("Vine Lash", [0x3a8a2a, 0x1c4a14, 0x0e250a, 0xffe040], { head: "plant", eyes: [1, 0xffe040], arms: "spikes", back: "spikes" },
    { name: "Strangle Vines", cd: 12, color: 0x80e040, passive: P("regen", { h: 10 }), z: [{ k: "web", r: 22, t: 8 }, { k: "zone", r: 12, t: 8, dps: 2500, what: "thorny vines" }] }, ["Overgrowth", "regen"]),
  H("Mushroom Max", [0xd83a3a, 0xf8f0e0, 0x6a1c1c, 0xffffff], { head: "plant", eyes: [2, 0x2a2a2a] },
    { name: "Spore Burst", cd: 12, color: 0xffffff, passive: P("regen", { h: 20 }), z: [{ k: "pulse", n: 3, r: 14, m: 8 }, { k: "heal", pct: 60, t: 8 }] }, ["Spore Cloud", "heal"]),
  H("Thorn Beast", [0x5a7a2a, 0x2a3a14, 0x151d0a, 0xff4040], { head: "beast", eyes: [2, 0xff4040], back: "spikes", arms: "spikes" },
    { name: "Bramble Burst", cd: 11, color: 0xff4040, passive: P("aura", { r: 5, dps: 3000 }), z: [{ k: "fan", n: 16, m: 8, spread: 360 }, { k: "shield", t: 4 }] }, ["Bramble Wall", "thorns"]),

  // ── dinosaurs and giants ──
  H("Dino Mite", [0x8a6a3a, 0x4a3a1c, 0x251d0e, 0xffd060], { head: "dino", eyes: [2, 0xffd060], back: "spikes", tail: "spiked", arms: "fists" },
    { name: "Dino Stomp", cd: 15, color: 0xffd060, z: [{ k: "giant", t: 15, d: 4 }, { k: "quake", r: 16, m: 20, t: 4 }] }, ["Stomp", "blast"]),
  H("Robo Rex", [0x8a9aa8, 0x3a4a58, 0x1c252c, 0xff3030], { head: "dino", eyes: [2, 0xff3030], back: "jets", tail: "spiked" },
    { name: "Rex Barrage", cd: 13, color: 0xff3030, z: [{ k: "volley", n: 30 }, { k: "rage", t: 8, d: 2, s: 1.3 }] }, ["Mecha Roar", "frenzy"]),
  H("Ptero Jet", [0xd88a3a, 0x6a3a14, 0x351d0a, 0x40e0ff], { head: "dino", eyes: [2, 0x40e0ff], back: "batwings", horns: "crest" },
    { name: "Sky Drop", cd: 12, color: 0x40e0ff, passive: P("speed", { s: 1.8 }), z: [{ k: "teleport", d: 20, m: 20, r: 12 }, { k: "meteor", n: 8 }] }, ["Dive Bomb", "blast"]),
  H("Rubber Rex", [0x3ad88a, 0x1c6a45, 0x0e3522, 0xffff60], { head: "dino", eyes: [2, 0xffff60], tail: "long" },
    { name: "Bounce House", cd: 14, color: 0xffff60, passive: P("tough", { pct: 50 }), z: [{ k: "lift", r: 18, m: 15 }, { k: "giant", t: 10, d: 3 }] }, ["Rubber Band", "thorns"]),
  H("Titan Tower", [0xe8e8f0, 0xd83a3a, 0x2a2a3a, 0x40c0ff], { head: "dome", eyes: [2, 0x40c0ff], horns: "crest", chest: "emblem", arms: "fists" },
    { name: "Way Up High", cd: 18, color: 0x40c0ff, z: [{ k: "giant", t: 20, d: 6 }, { k: "quake", r: 20, m: 25, t: 5 }] }, ["Cosmic Punch", "blast"]),
  H("Galaxy Giant", [0x1a1a4a, 0x0a0a2a, 0x050515, 0xffffff], { head: "star", eyes: [2, 0xffffff], chest: "core", arms: "glow" },
    { name: "Star Size", cd: 18, color: 0xffffff, z: [{ k: "giant", t: 15, d: 5 }, { k: "meteor", n: 20 }] }, ["Big Bang", "nuke"]),

  // ── robots and tech ──
  H("Core Suit", [0x8a3a2a, 0x4a1c14, 0x250e0a, 0xff4020], { head: "robot", eyes: [1, 0xff4020], chest: "core", arms: "fists" },
    { name: "Meltdown", cd: 14, color: 0xff4020, passive: P("aura", { r: 4, dps: 2000 }), z: [{ k: "nova", r: 20, m: 20 }, { k: "zone", r: 14, t: 10, dps: 2500, what: "radiation" }] }, ["Radiation", "damage"]),
  H("Atom Smash", [0x40e060, 0x1c6a2a, 0x0e3515, 0xffff40], { head: "robot", eyes: [2, 0xffff40], chest: "core", horns: "crest" },
    { name: "Fusion", cd: 13, color: 0xffff40, z: [{ k: "pulse", n: 4, r: 20, m: 15 }] }, ["Chain Reaction", "shock"]),
  H("Tick Tock", [0xc88a3a, 0x6a4a1c, 0x35250e, 0x40e0ff], { head: "robot", eyes: [1, 0x40e0ff], horns: "crest", chest: "emblem" },
    { name: "Time Stop", cd: 18, color: 0x40e0ff, z: [{ k: "timestop", t: 10 }, { k: "rage", t: 10, d: 3, s: 1.5 }] }, ["Rewind", "steady"]),
  H("Plug Volt", [0x2a2a3a, 0x14141e, 0x0a0a10, 0x40a0ff], { head: "robot", eyes: [1, 0x40a0ff], horns: "antennae", tail: "long" },
    { name: "Live Wire", cd: 13, color: 0x40a0ff, passive: P("speed", { s: 1.4 }), z: [{ k: "bolt", n: 30, m: 12 }, { k: "storm", t: 6, m: 10, r: 25 }] }, ["Power Surge", "ammo"]),
  H("Gear Gremlin", [0xd83a2a, 0x6a1c14, 0x350e0a, 0xffd040], { head: "dome", eyes: [2, 0xffd040], horns: "ears", chest: "emblem" },
    { name: "Junk Army", cd: 15, color: 0xffd040, z: [{ k: "army", n: 4, machine: "rockets" }, { k: "volley", n: 10 }] }, ["Spare Parts", "refill"]),
  H("Toy Soldier", [0x3a6a3a, 0x2a4a2a, 0x152515, 0xffd040], { head: "robot", eyes: [2, 0x2a2a2a], chest: "armor" },
    { name: "Wind-Up Army", cd: 15, color: 0xffd040, z: [{ k: "army", n: 4, machine: "turret" }, { k: "summon", n: 4 }] }, ["Toy Army", "ammo"]),
  H("Glitch Bot", [0x2a2a2a, 0x4a1c6a, 0x250e35, 0x40ffe0], { head: "robot", eyes: [2, 0x40ffe0], chest: "emblem", horns: "antennae" },
    { name: "Blue Screen", cd: 15, color: 0xff40e0, z: [{ k: "timestop", t: 6 }, { k: "bolt", n: 20, m: 10 }] }, ["System Crash", "slowfield"]),
  H("Solar Knight", [0xf0c830, 0xa8801c, 0x5c440c, 0xffffe0], { head: "robot", eyes: [1, 0xffffe0], back: "cape", chest: "core" },
    { name: "Solar Lance", cd: 11, color: 0xffffa0, passive: P("strong", { d: 2.5 }), z: [{ k: "fan", n: 5, m: 25, spread: 30 }, { k: "shield", t: 4 }] }, ["Solar Flare", "blast"]),
  H("Star Knight", [0x2a4ad8, 0x14256a, 0x0a1235, 0xffffff], { head: "robot", eyes: [1, 0xffffff], back: "cape", chest: "armor" },
    { name: "Starfall", cd: 12, color: 0xa0c0ff, passive: P("tough", { pct: 60 }), z: [{ k: "fan", n: 12, m: 12, spread: 360 }, { k: "shield", t: 6 }] }, ["Constellation", "thorns"]),
  H("Nano Wing", [0x2a8a2a, 0x1c3a1c, 0x0e1d0e, 0x80ff80], { head: "bug", eyes: [2, 0x80ff80], back: "wings", horns: "antennae" },
    { name: "Nano Cloud", cd: 11, color: 0x80ff80, passive: P("speed", { s: 2.2 }), z: [{ k: "volley", n: 18 }, { k: "dash", s: 3, t: 4 }] }, ["Nano Swarm", "frenzy"]),
  H("Echo Box", [0xf0f0f0, 0x8a8a9a, 0x45454d, 0x40c0ff], { head: "robot", eyes: [2, 0x40c0ff], chest: "emblem" },
    { name: "Echo Waves", cd: 11, color: 0x80d0ff, z: [{ k: "pulse", n: 5, r: 16, m: 8 }, { k: "freeze", r: 16, t: 4 }] }, ["Echo Chamber", "frenzy"]),

  // ── space and cosmic ──
  H("Star Void", [0x0a0a1a, 0x050510, 0x020208, 0xffffff], { head: "star", eyes: [2, 0xffffff], horns: "pair", chest: "core" },
    { name: "Black Hole", cd: 18, color: 0xd0d0ff, z: [{ k: "vortex", r: 30 }, { k: "timestop", t: 5 }] }, ["Reality Bend", "nuke"]),
  H("Comet Kid", [0x3a3ad8, 0x1c1c6a, 0x0e0e35, 0xffa040], { head: "star", eyes: [2, 0xffa040], back: "jets" },
    { name: "Comet Shower", cd: 12, color: 0xffa040, passive: P("speed", { s: 1.6 }), z: [{ k: "meteor", n: 24 }] }, ["Shooting Star", "sprint"]),
  H("Cosmic Owl", [0x6a3a8a, 0x351c45, 0x1a0e22, 0xffe040], { head: "bird", eyes: [2, 0xffe040], back: "wings", horns: "crest" },
    { name: "All-Seeing", cd: 11, color: 0xffe040, z: [{ k: "fan", n: 9, m: 12, spread: 120 }, { k: "bolt", n: 12, m: 10 }] }, ["Night Watch", "steady"]),
  H("Hundred Eyes", [0xf0a8c8, 0x8a4a6a, 0x452535, 0x40ff80], { head: "eye", eyes: [0, 0x40ff80], chest: "ribs" },
    { name: "Hundred Rays", cd: 11, color: 0x40ff80, z: [{ k: "fan", n: 20, m: 10, spread: 360 }] }, ["Watchful Gaze", "steady"]),
  H("Copy Kid", [0xf0f0f0, 0x1a1a1a, 0x0e0e0e, 0x40a0ff], { head: "dome", eyes: [1, 0x40a0ff], horns: "antennae" },
    { name: "Clone Army", cd: 14, color: 0x40a0ff, z: [{ k: "summon", n: 12 }, { k: "shield", t: 3 }] }, ["Double Trouble", "decoy"]),
  H("Dome Martian", [0x6ad86a, 0x3a3a8a, 0x1c1c45, 0xff4040], { head: "dome", eyes: [2, 0xff4040], horns: "antennae", chest: "emblem" },
    { name: "Mind Control", cd: 18, color: 0xff4040, z: [{ k: "mindall", r: 20 }, { k: "vanish", t: 4 }] }, ["Invasion", "cloak"]),

  // ── birds, frogs and the rest ──
  H("Storm Talon", [0xa83a2a, 0xf0e0c8, 0x5a1c14, 0xffd040], { head: "bird", eyes: [2, 0xffd040], back: "wings", arms: "claws" },
    { name: "Talon Dive", cd: 12, color: 0xffd040, passive: P("speed", { s: 1.8 }), z: [{ k: "teleport", d: 18, m: 20, r: 10 }, { k: "storm", t: 5, m: 10, r: 20 }] }, ["Sky Strike", "damage"]),
  H("Bull Frog", [0x6a8a2a, 0x3a4a14, 0x1d250a, 0xffe040], { head: "frog", eyes: [2, 0xffe040], arms: "fists" },
    { name: "Belly Slam", cd: 11, color: 0xc0ff60, passive: P("tough", { pct: 40 }), z: [{ k: "lift", r: 16, m: 15 }, { k: "quake", r: 12, m: 10, t: 3 }] }, ["Swamp Stomp", "armour"]),
  H("Ninja Frog", [0x1a3a2a, 0x0a1a14, 0x050d0a, 0xff2a2a], { head: "frog", eyes: [2, 0xff2a2a], back: "cape", arms: "blades" },
    { name: "Ninja Vanish", cd: 10, color: 0xff2a2a, passive: P("speed", { s: 1.8 }), z: [{ k: "vanish", t: 8 }, { k: "fan", n: 8, m: 12, spread: 90 }] }, ["Shadow Strike", "damage"]),
];

/*
 * Z for the hand-made eleven that had only an always-on power. The other six
 * have a Z of their own in main.js (the ray, the money ray, the fireball, the
 * song, the machine and the roll), only turned up.
 */
export const HERO_Z = {
  sponge: { name: "Bubble Storm", cd: 12, color: 0x9fe8ff, z: [{ k: "pulse", n: 3, r: 12, m: 10 }, { k: "shield", t: 5 }] },
  squirrel: { name: "Acorn Rocket", cd: 12, color: 0xc88be0, z: [{ k: "teleport", d: 16, m: 15, r: 10 }, { k: "volley", n: 10 }] },
  quad: { name: "Quad Pound", cd: 12, color: 0xffe14a, z: [{ k: "quake", r: 16, m: 20, t: 4 }, { k: "rage", t: 10, d: 2, s: 1.3 }] },
  blur: { name: "Time Dash", cd: 15, color: 0x6ef06e, z: [{ k: "timestop", t: 5 }, { k: "dash", s: 3, t: 5 }] },
  claw: { name: "Claw Cyclone", cd: 12, color: 0xf08c2c, z: [{ k: "spin", t: 6, r: 5, dps: 4000 }, { k: "rage", t: 8, d: 3, s: 1.5 }] },
};
