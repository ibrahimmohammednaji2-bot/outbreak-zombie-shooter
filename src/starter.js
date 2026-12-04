/*
 * What you start a run holding.
 *
 * Every run used to begin with two pistols, which is the whole reason the
 * first few waves play the same way every time. This lets coins buy that
 * opening instead: a gun is bought once and is yours for good, and the two
 * slots you drop in with are picked from whatever you own.
 *
 * Prices are not in here by accident. The starter pistol is free because a run
 * has to be possible with no coins at all; everything else is priced off how
 * much of the early game it hands you, so the guns that trivialise wave one
 * cost the most. The three the player asked for by name — the Wind Cannon, the
 * Arc Repeater and the Infinity Sprayer — are set outright rather than derived.
 *
 * Only ids live here, never weapon stats: WEAPONS is main.js's and this must
 * not end up as a second, disagreeing copy of it.
 */

import { wallet, everythingUnlocked } from "./skins.js";
import { account, signedIn } from "./account.js";
import { aedToday, coinsToday } from "./offer.js";

const KEY = "za:starter";
// per account, like the wallet and the bank; a guest keeps the device's record
const keyNow = () => (signedIn() ? `${KEY}:${account.name.trim().toLowerCase()}` : KEY);

/** Free, always owned, and the reason a broke player can still play. */
export const FREE_GUN = "pistol";

/** Every automatic — the "machine guns", all one flat price. */
const MACHINE_GUNS = [
  "mtar", "type25", "m27", "scarh", // assault
  "msmc", "mp7", "pdw57", "skorpion", "vectork10", "peacekeeper", // submachine
  "lsat", "qbb", "hamr", "mk48", // light machine
  "kap40", "s12", // the automatic sidearm and the automatic shotgun
];

const SIDEARMS = ["fiveseven", "tac45", "b23r", "executioner"];
const SEMI_RIFLES = ["swat556", "faldsw", "smr", "chicom"];
const SHOTGUNS = ["r870", "m1216", "krm262", "olympia", "stakeout"];
const SNIPERS = ["dsr50", "ballista", "xpr50"];

/*
 * Two currencies, and which one a gun is in matters more than its number.
 *
 * Coins are earned by playing, so a coin price is a grind you can finish: weak
 * costs little, strong costs more, and a sniper is most of a night's coins.
 *
 * The three at the top are real money, and this build has no payment provider
 * behind it — so they are shown, priced and refused, exactly the way the
 * premium skins and the token packs are. They are not simulated as buyable.
 * The master code is the only thing that hands them over here.
 */
const PRICES = {
  [FREE_GUN]: { coins: 0 },
  raygun: { coins: 800 },
  rpg: { coins: 900 },
  jetgun: { aed: 100 }, // Wind Cannon
  raygun2: { aed: 100 }, // Arc Repeater — the Ray Gun Mark 2
  infinitysprayer: { aed: 500 },
  // the Arc series: real money only, from 500 AED, dearer the stronger it is
  arcsmg: { aed: 500 },
  arcrifle: { aed: 600 },
  arcgunner: { aed: 800 },
  arcexploder: { aed: 1000 },
  infinityarcer: { aed: 1500 },
};
for (const id of SIDEARMS) PRICES[id] = { coins: 150 };
for (const id of SEMI_RIFLES) PRICES[id] = { coins: 300 };
for (const id of SHOTGUNS) PRICES[id] = { coins: 350 };
for (const id of MACHINE_GUNS) PRICES[id] = { coins: 400 };
for (const id of SNIPERS) PRICES[id] = { coins: 600 };

/**
 * What a gun costs today — the number only, after the offer of the day. Null
 * if it is not offered at all. Coins stay whole; money keeps its fils.
 */
export const gunPrice = (id) => {
  const p = PRICES[id];
  if (!p) return null;
  if (p.aed) return aedToday(p.aed);
  return p.coins ? coinsToday(p.coins) : p.coins;
};

/** The price before any offer, for showing what was cut. */
export const gunListPrice = (id) => {
  const p = PRICES[id];
  return p ? p.aed ?? p.coins : null;
};

/** "free", "coins" or "aed". What the number above is denominated in. */
export const gunCurrency = (id) => {
  const p = PRICES[id];
  if (!p) return null;
  if (p.aed) return "aed";
  return p.coins > 0 ? "coins" : "free";
};

/** Real money, so this build will not sell it. */
export const isRealMoney = (id) => gunCurrency(id) === "aed";

/** Offered in the picker at all. The knife is always yours, so it is not. */
export const isStarterGun = (id) => id in PRICES;

/*
 * Dropping in already through the Upgrader. Real money, like the money
 * weapons above, and priced with the dearest of them — it doubles whatever
 * you brought rather than handing you one more thing to bring. The server's
 * "upgrade" entry in server/server.js must say the same.
 */
export const UPGRADE_COST = 1000;
export const UPGRADE_CURRENCY = "aed";
/** The upgrade's price today. */
export const upgradePrice = () => aedToday(UPGRADE_COST);

/*
 * How many weapons you can carry at once.
 *
 * Two to begin with — the pair every run has always started with. Each step
 * up doubles the one before it, and has to be bought after it: you cannot
 * reach for ten and skip the eight. That ladder is the whole shape of the
 * price list, so it is written as one rather than eight loose numbers.
 *
 * Real money, like the upgrade and the three premium weapons, so this build
 * shows the price and refuses it. The master code lends all of them.
 */
export const BASE_SLOTS = 2;
export const MAX_SLOTS = 10;

export const SLOT_TIERS = [3, 4, 5, 6, 7, 8, 9, 10].map((slots, i) => ({
  slots,
  aed: 100 * 2 ** i, // 100, 200, 400 … 12800
}));

export const slotTier = (n) => SLOT_TIERS.find((t) => t.slots === n) ?? null;
/** A carry tier's price today. */
export const slotPrice = (t) => aedToday(t.aed);

/** Only ever obtained here — it is not in the box, on a wall or in a class. */
export const STARTER_ONLY = new Set(["infinitysprayer", "arcsmg", "arcrifle", "arcgunner", "arcexploder", "infinityarcer"]);

const blank = () => ({
  owned: [FREE_GUN],
  // one pick per possible slot, so growing the bag never has to resize this
  picks: Array.from({ length: MAX_SLOTS }, () => FREE_GUN),
  upgraded: false,
  slots: BASE_SLOTS,
});

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(keyNow()) ?? "{}");
    const owned = Array.isArray(raw.owned) ? raw.owned.filter(isStarterGun) : [];
    if (!owned.includes(FREE_GUN)) owned.push(FREE_GUN);
    const picks = Array.isArray(raw.picks) ? raw.picks.slice(0, MAX_SLOTS) : [];
    while (picks.length < MAX_SLOTS) picks.push(FREE_GUN);
    const slots = Number(raw.slots);
    return {
      owned,
      // a pick this build no longer offers falls back rather than crashing
      picks: picks.map((id) => (isStarterGun(id) ? id : FREE_GUN)),
      upgraded: raw.upgraded === true,
      // a stored count outside what this build offers is clamped, not trusted
      slots: Number.isFinite(slots) ? Math.min(MAX_SLOTS, Math.max(BASE_SLOTS, slots)) : BASE_SLOTS,
    };
  } catch {
    return blank();
  }
}

export const starter = read();

/** Swap in the starter weapons of whoever is signed in now. */
export function reloadStarter() {
  Object.assign(starter, read());
}

export function saveStarter() {
  try {
    localStorage.setItem(keyNow(), JSON.stringify(starter));
  } catch {
    /* private browsing */
  }
}

/*
 * The master code unlocks all of it, the same way it unlocks every skin — and
 * switching the code off hands it all back except what was actually bought.
 */
export const ownsGun = (id) =>
  id === FREE_GUN || everythingUnlocked() || starter.owned.includes(id);

export const boughtGun = (id) => starter.owned.includes(id);

/** Is the upgrade yours — bought, or lent by the code? */
export const hasUpgrade = () => everythingUnlocked() || starter.upgraded;

/** Returns "ok", "poor", "real-money", or "owned". */
export function buyGun(id, saveWallet) {
  if (!isStarterGun(id)) return "owned";
  if (ownsGun(id)) return "owned";
  // refused rather than faked: there is no payment provider behind this build
  if (isRealMoney(id)) return "real-money";
  const price = gunPrice(id);
  if (wallet.coins < price) return "poor";
  wallet.coins -= price;
  starter.owned.push(id);
  saveWallet();
  saveStarter();
  return "ok";
}

/** Returns "real-money" or "owned". Nothing here is buyable in this build. */
export function buyUpgrade() {
  if (hasUpgrade()) return "owned";
  // priced and refused, not simulated — only the master code grants it
  return "real-money";
}

/* ── how many you can carry ──────────────────────────────────── */

/** Slots you can actually use: all ten while the code is on. */
export const maxSlots = () => (everythingUnlocked() ? MAX_SLOTS : starter.slots);

/** You own this many slots outright, code or no code. */
export const boughtSlots = () => starter.slots;

/** Held already — bought, or lent by the code. */
export const hasSlotTier = (n) => maxSlots() >= n;

/**
 * Locked until the step below it is held. Ten is not reachable from two; the
 * eight has to be bought first, which is what makes it a ladder rather than a
 * menu.
 */
export const slotLocked = (n) => n > maxSlots() + 1;

/** Returns "real-money", "locked" or "owned". Nothing here is buyable yet. */
export function buySlotTier(n) {
  if (!slotTier(n)) return "owned";
  if (hasSlotTier(n)) return "owned";
  if (slotLocked(n)) return "locked";
  return "real-money";
}

/*
 * Put `id` in a slot. A gun you do not own cannot be picked, and neither can a
 * slot you cannot carry — a pick that is quietly ignored is worse than one
 * that is refused.
 */
export function setPick(slot, id) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= maxSlots()) return false;
  if (!ownsGun(id)) return false;
  starter.picks[slot] = id;
  saveStarter();
  return true;
}

/** What slot `n` drops in with, falling back if the code was switched off. */
export const pickFor = (n) => {
  const id = starter.picks[n] ?? FREE_GUN;
  return ownsGun(id) ? id : FREE_GUN;
};
