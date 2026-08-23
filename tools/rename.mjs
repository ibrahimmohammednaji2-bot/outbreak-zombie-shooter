/*
 * A one-off rename of anything that borrows a name from somebody else's game.
 *
 * The code is original — the engine, the collision, the zombies, the bus, the
 * shop — but a lot of the *names* came straight from Black Ops 2, and names
 * are the part that gets a game taken down. This changes what a player reads
 * and leaves the ids alone: they are internal handles, never shown, and moving
 * them would ripple through the maps, the tests and everybody's saved data for
 * no gain at all.
 *
 * Run: node tools/rename.mjs
 */

import fs from "node:fs";

const MAPS = {
  Nuketown: "Backlot",
  Hijacked: "Sea Change",
  Slums: "Barrio",
  Standoff: "Border",
  Raid: "Hillcrest",
  Express: "Terminus",
  Plaza: "Lagoon",
  Yemen: "Old Quarter",
  Turbine: "Windrow",
  Cargo: "Dockside",
  Aftermath: "Ashfall",
  Overflow: "Highwater",
  Drone: "Canopy",
  Meltdown: "Coolant",
  Downhill: "Whiteout",
  Hydro: "Spillway",
  Mirage: "Duneshadow",
  Magma: "Cinderfall",
  "Buried Town": "Deepwell",
};

const WEAPONS = {
  MTAR: "Kestrel",
  "Type-25": "Type Nine",
  M27: "Warden",
  "SCAR-H": "Ridgeback",
  "SWAT-556": "Triplet",
  "FAL DSW": "Marksman DS",
  SMR: "Longshot",
  MSMC: "Hornet",
  MP7: "Whipcrack",
  "PDW-57": "Drumfire",
  "Skorpion EVO": "Sting",
  "Chicom CQB": "Trident",
  "Vector K10": "Sawtooth",
  Peacekeeper: "Crossbreed",
  LSAT: "Anvil",
  "QBB LSW": "Quickstep",
  HAMR: "Hammerhead",
  Mk48: "Sledge",
  "R870 MCS": "Breacher",
  S12: "Autoshell",
  M1216: "Roundhouse",
  "KRM-262": "Twinbore",
  Olympia: "Sidebyside",
  Stakeout: "Trenchgun",
  "DSR-50": "Longrifle",
  Ballista: "Hushed",
  "XPR-50": "Marksman X",
  "Five-Seven": "Sidearm F",
  "TAC-45": "Heavy .45",
  B23R: "Burstfire",
  "KAP-40": "Spitfire",
  Executioner: "Handcannon",
  "Double Barrel": "Twinbarrel",
  "Ray Gun Mk 2": "Arc Repeater",
  "Ray Gun": "Arc Pistol",
  "Jet Gun": "Wind Cannon",
};

const REST = {
  Juggernaut: "Ironhide",
  "Speed Cola": "Quickhands",
  "Double Tap": "Heavy Rounds",
  "Stamin-Up": "Longlegs",
  "Pack-a-Punch": "The Upgrader",
  "PACK-A-PUNCH": "THE UPGRADER",
  "Mystery Box": "Supply Crate",
  "MYSTERY BOX": "SUPPLY CRATE",
  "mystery box": "supply crate",
  "mystery boxes": "supply crates",
  Turbine: "Generator",
  TURBINE: "GENERATOR",
  "Care Package": "Supply Drop",
  "CARE PACKAGE": "SUPPLY DROP",
  Warthog: "Strafing Run",
  "WARTHOG INBOUND": "STRAFING RUN INBOUND",
};

// longest first, so "Ray Gun Mk 2" is taken before "Ray Gun"
const pairs = Object.entries({ ...MAPS, ...WEAPONS, ...REST }).sort(
  (a, b) => b[0].length - a[0].length,
);

const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let total = 0;
for (const file of ["src/main.js", "src/mp.js", "src/shop.js", "index.html"]) {
  let text = fs.readFileSync(file, "utf8");
  for (const [from, to] of pairs) {
    // only where it reads as a word, so an id like "raygun2" is untouched
    const re = new RegExp(`\\b${escape(from)}\\b`, "g");
    const hits = (text.match(re) || []).length;
    if (!hits) continue;
    text = text.replace(re, to);
    total += hits;
  }
  fs.writeFileSync(file, text);
}
console.log(`renamed ${total} occurrences`);
