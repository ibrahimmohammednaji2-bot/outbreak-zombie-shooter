/*
 * The shop: tokens, the daily freebie, and the offer that rotates each day.
 *
 * A token buys you one revive after dying, three at most in a single game.
 * Tokens are bought with coins or with real money — and the real-money side
 * cannot work until there is a payment provider and a server to verify it, so
 * those prices are shown and refused rather than faked.
 */

import { account, signedIn } from "./account.js";
// the offer of the day lives where the payment server can read it too
import { today, toMoney, offerOfTheDay, namedDealIndex, aedToday } from "./offer.js";
export { offerOfTheDay, namedDealIndex };

/*
 * One shop record per account, not per device.
 *
 * This was a single key, so everything in it — the daily reward, the tokens,
 * which VIP tiers were held — belonged to the browser rather than to whoever
 * was signed into it. Take the daily on one account and every other account
 * on that machine had already taken it; buy tokens on one and spend them on
 * another. The wallet had been per-profile all along, so coins and skins
 * followed you correctly and the shop did not, which is the sort of split that
 * reads as "the reward is broken".
 *
 * A guest has no profile to key off, so they keep the old device-wide record.
 * That is also what makes the migration below possible.
 */
const GUEST_KEY = "za:shop";
const MIGRATED = "za:shop:moved";
const shopKey = () => (signedIn() ? `za:shop:${account.name.trim().toLowerCase()}` : GUEST_KEY);
/** Revives a game allows with no VIP tier. See `maxRevives`. */
export const BASE_REVIVES = 3;

/** Coin prices. Only the single token is buyable with coins. */
export const TOKEN_PACKS = [
  // the single token is sold for coins only — there is no money price for it
  { id: "t1", tokens: 1, coins: 100 },
  { id: "t5", tokens: 5, aed: 10 },
  { id: "t10", tokens: 10, aed: 15 },
  { id: "t25", tokens: 25, aed: 40 },
  { id: "t50", tokens: 50, aed: 75 },
  { id: "t100", tokens: 100, aed: 150 },
  { id: "t250", tokens: 250, aed: 400 },
  { id: "t500", tokens: 500, aed: 750 },
  { id: "t1000", tokens: 1000, aed: 1500 },
  { id: "unlimited", tokens: Infinity, aed: 2500, name: "Unlimited" },
];

/*
 * VIP — how many revives a single game will allow.
 *
 * Each tier needs the one below it bought first, so the ladder is climbed
 * rather than skipped: Golden is no use to somebody who never bought VIP.
 * `requires` is checked by `vipLocked`.
 *
 * These are real-money prices, so this build refuses them the same way it
 * refuses the token packs — the price is what they would cost. The master
 * code grants all three, which is the only way to actually hold one here.
 */
/*
 * Eleven rungs, each needing the one below it, and every one of them 2500 —
 * except Infinity, which is twice that because it is the end of the ladder
 * and there is nothing after it to sell.
 *
 * Written as a list and zipped into `requires` below rather than each entry
 * naming its own predecessor: eleven hand-written `requires` strings is
 * eleven chances to point one at the wrong rung, and a ladder with a wrong
 * rung is one you cannot climb past.
 */
const VIP_LADDER = [
  ["vip", "VIP", 10],
  ["golden", "Golden VIP", 25],
  ["diamond", "Diamond VIP", 50],
  ["amethyst", "Amethyst VIP", 100],
  ["emerald", "Emerald VIP", 250],
  ["netherite", "Netherite VIP", 500],
  ["enderite", "Enderite VIP", 1000],
  ["super", "Super VIP", 2500],
  ["immortal", "Immortal VIP", 5000],
  ["overpowered", "Overpowered VIP", 10000],
  ["infinity", "Infinity VIP", Infinity],
];

export const VIP_TIERS = VIP_LADDER.map(([id, name, revives], i) => ({
  id,
  name,
  revives,
  aed: revives === Infinity ? 5000 : 2500,
  requires: i === 0 ? null : VIP_LADDER[i - 1][0],
}));

export const vipById = (id) => VIP_TIERS.find((t) => t.id === id) ?? null;

/*
 * The top rung really is Infinity, so every place that prints a revive count
 * has to expect it — "Infinity REVIVES A GAME" and "Infinity LEFT" is what
 * you get for printing a number straight out.
 */
export const formatRevives = (n) => (Number.isFinite(n) ? String(n) : "∞");

/** What rotates. One is chosen per day from the date itself. */
/*
 * What is on today. One is picked from the date, so everybody sees the same
 * thing and it changes at midnight without anybody having to run anything.
 *
 * Three shapes of deal:
 *   cut       a percentage off everything — usually ten, sometimes twenty-five,
 *             rarely half
 *   named     one particular skin at one particular price
 *   bogo      buy one and something a rung down the ladder comes with it
 *
 * The rarity ladder for bogo: an OP brings a Special, a Special brings a
 * Legendary, and so on down. Nothing brings something of its own rank, so a
 * deal can never pay for itself.
 */
const BOGO_LADDER = {
  op: "special",
  special: "legendary",
  legendary: "epic",
  epic: "rare",
  rare: "uncommon",
  uncommon: "common",
};


/** The rarity a bogo deal pays out for a given purchase. */
export const bogoReward = (rarityId) => BOGO_LADDER[rarityId] ?? null;


const BLANK = {
  tokens: 0,
  unlimited: false,
  vip: [],
  vipFromCode: false,
  // the coin road
  roadDay: "", // the last day its coins were taken
  roadStreak: 0, // days in a row, as of roadDay
  playDay: "", // which day playSecs belongs to
  playSecs: 0,
  // every second ever played, never reset: when two devices have both moved one
  // account on, the copy that has been played more is the one kept
  lifeSecs: 0,
  welcomed: false, // the 100-coin present, given once
};

/*
 * Anyone playing before this change has tokens and a daily sitting in the old
 * device-wide record. The first account to sign in inherits it, once — after
 * which the device record is marked as moved and every later account starts
 * with its own clean slate and its own daily.
 *
 * Handing it to every account instead would be the original bug wearing a
 * different hat: each new account would inherit a `roadDay` of today and
 * be told the reward had already been claimed.
 */
function inherited() {
  try {
    if (localStorage.getItem(MIGRATED) === "1") return null;
    const old = localStorage.getItem(GUEST_KEY);
    if (!old) return null;
    localStorage.setItem(MIGRATED, "1");
    return JSON.parse(old);
  } catch {
    return null;
  }
}

function read() {
  try {
    const mine = localStorage.getItem(shopKey());
    // nothing of this account's own yet: take the device's, if it is still going
    const source = mine ?? (signedIn() ? JSON.stringify(inherited() ?? {}) : null);
    const raw = JSON.parse(source ?? "{}");
    return {
      tokens: Number.isFinite(raw.tokens) ? raw.tokens : 0,
      /*
       * Bought and lent are kept apart: switching the master code off takes
       * back the code's unlimited tokens and must never touch a bought pack.
       * A save from before the split could only have got it from the code.
       */
      unlimited: raw.unlimited === true && raw.unlimitedFromCode !== undefined,
      unlimitedFromCode: raw.unlimitedFromCode === true || (raw.unlimited === true && raw.unlimitedFromCode === undefined),
      roadDay: typeof raw.roadDay === "string" ? raw.roadDay : "",
      roadStreak: Number.isFinite(Number(raw.roadStreak)) ? Math.max(0, Math.floor(Number(raw.roadStreak))) : 0,
      playDay: typeof raw.playDay === "string" ? raw.playDay : "",
      playSecs: Number.isFinite(Number(raw.playSecs)) ? Math.max(0, Number(raw.playSecs)) : 0,
      lifeSecs: Number.isFinite(Number(raw.lifeSecs)) ? Math.max(0, Number(raw.lifeSecs)) : 0,
      welcomed: raw.welcomed === true,
      // only ids this build still knows about; a renamed tier is dropped
      vip: Array.isArray(raw.vip) ? raw.vip.filter((id) => vipById(id) !== null) : [],
      vipFromCode: raw.vipFromCode === true,
    };
  } catch {
    return { ...BLANK, vip: [] };
  }
}

export const shop = read();

/*
 * Re-read for whoever is signed in now. Called on the way in and the way out,
 * the same way the wallet is reloaded — without it the shop on screen still
 * belongs to the account you just left.
 */
export function reloadShop() {
  Object.assign(shop, read());
}

/* ── coins for money ─────────────────────────────────────────── */

/*
 * Ten coins to the dirham, and the bigger the handful the better the rate.
 *
 * The bonus is the whole point of the ladder: a dirham buys ten coins flat,
 * and every step up buys them cheaper, so five hundred dirhams buys twice the
 * coins per dirham that one does. The percentages are written out rather than
 * derived so the numbers stay round — nobody wants to be sold 312.5 coins.
 *
 * Real money, so this build shows the price and refuses it, the same as the
 * token packs, the premium weapons and the VIP tiers. Unlike those, the master
 * code does NOT hand these over: coins are something you spend, not something
 * you own, and a code that printed them would make every coin price in the
 * game meaningless.
 */
export const COINS_PER_AED = 10;

export const COIN_PACKS = [
  { id: "c1", aed: 1, coins: 10, bonus: 0 },
  { id: "c5", aed: 5, coins: 55, bonus: 10 },
  { id: "c10", aed: 10, coins: 120, bonus: 20 },
  { id: "c25", aed: 25, coins: 325, bonus: 30 },
  { id: "c50", aed: 50, coins: 700, bonus: 40 },
  { id: "c100", aed: 100, coins: 1500, bonus: 50 },
  { id: "c250", aed: 250, coins: 4250, bonus: 70 },
  { id: "c500", aed: 500, coins: 10000, bonus: 100 },
];

/** What a pack would cost today, with any percentage-off offer applied. */
export function coinPackPrice(pack) {
  const offer = offerOfTheDay();
  if (offer.kind !== "cut") return pack.aed;
  return toMoney(pack.aed * (1 - offer.pct / 100));
}

/** Coins per dirham, so the ladder can show what the bonus is actually worth. */
export const rateOf = (pack) => pack.coins / pack.aed;

/** Always "real-money" here. Nothing in this build can take a payment. */
export function buyCoins() {
  return "real-money";
}

/* ── the coin road ───────────────────────────────────────────── */

/*
 * A streak, not a lottery.
 *
 * The daily reward used to be a roll: ten coins most days, a hundred one time
 * in a hundred. That rewards opening the game, which you were going to do
 * anyway. The road rewards keeping a run of days going — the same 25 every
 * day, and a payout at the end of each week, month and year you do not break.
 *
 * And it has to be earned on the day: fifteen minutes of actually playing
 * before the day's coins can be taken. Without that it pays for launching the
 * game and closing it again, which is what the roll did.
 *
 * Everything here reads `shop` and `saveShop`, both declared above — these are
 * only ever called from a click or the game loop, long after the module has
 * finished being evaluated.
 */
export const ROAD_DAILY = 25;
export const ROAD_WEEK = 50;
export const ROAD_MONTH = 200;
export const ROAD_YEAR = 2500;

/** Seconds of play needed before the day's coins can be taken. */
export const ROAD_PLAY_NEEDED = 15 * 60;

/** Given once per account, the first time it signs in. */
export const WELCOME_COINS = 100;

const DAY_MS = 86400000;
const dayBefore = (iso) =>
  new Date(new Date(`${iso}T00:00:00Z`).getTime() - DAY_MS).toISOString().slice(0, 10);

/*
 * What day `n` of a streak pays. The milestones repeat rather than firing
 * once: a road you can only finish is a road that stops being a reason to come
 * back the day after you finish it.
 */
export function roadPayout(n) {
  const parts = [{ what: "day", coins: ROAD_DAILY }];
  if (n > 0 && n % 7 === 0) parts.push({ what: "week", coins: ROAD_WEEK });
  if (n > 0 && n % 30 === 0) parts.push({ what: "month", coins: ROAD_MONTH });
  if (n > 0 && n % 365 === 0) parts.push({ what: "year", coins: ROAD_YEAR });
  return { parts, total: parts.reduce((s, p) => s + p.coins, 0) };
}

/** Seconds played today. Yesterday's total does not count towards today. */
export const playedToday = () => (shop.playDay === today() ? shop.playSecs : 0);

export const roadPlayLeft = () => Math.max(0, ROAD_PLAY_NEEDED - playedToday());

export const roadTakenToday = () => shop.roadDay === today();

export const roadReady = () => !roadTakenToday() && roadPlayLeft() <= 0;

/** What the streak becomes if it is claimed now — 1 again if a day was missed. */
export function nextStreak() {
  if (!shop.roadDay) return 1;
  return shop.roadDay === dayBefore(today()) ? (shop.roadStreak || 0) + 1 : 1;
}

/** Add play time. Takes the frame delta; writes about twice a minute. */
export function addPlayTime(seconds) {
  const d = today();
  if (shop.playDay !== d) {
    shop.playDay = d;
    shop.playSecs = 0;
  }
  const before = shop.playSecs;
  shop.playSecs += seconds;
  shop.lifeSecs = (shop.lifeSecs || 0) + seconds;
  // saving every frame would be sixty localStorage writes a second
  if (Math.floor(shop.playSecs / 30) !== Math.floor(before / 30)) saveShop();
}

/** Take the day's coins. Returns what it paid, or null if it cannot. */
export function claimRoad() {
  if (!roadReady()) return null;
  const streak = nextStreak();
  const payout = roadPayout(streak);
  shop.roadDay = today();
  shop.roadStreak = streak;
  saveShop();
  return { ...payout, streak };
}

/** The one-off present for a new account. Returns the coins, or 0. */
export function claimWelcome() {
  if (shop.welcomed) return 0;
  shop.welcomed = true;
  saveShop();
  return WELCOME_COINS;
}

export function saveShop() {
  try {
    localStorage.setItem(shopKey(), JSON.stringify(shop));
  } catch {
    /* private browsing */
  }
}

/** A stable pick for the day, so everyone sees the same offer. */
/*
 * The day's offer, weighted — a straight modulo over the list would make half
 * price as common as ten percent off, and half price is meant to be a day you
 * remember.
 */



const anyUnlimited = () => shop.unlimited || shop.unlimitedFromCode;
export const tokenCount = () => (anyUnlimited() ? Infinity : shop.tokens);
export const hasToken = () => anyUnlimited() || shop.tokens > 0;

export function spendToken() {
  if (anyUnlimited()) return true;
  if (shop.tokens <= 0) return false;
  shop.tokens--;
  saveShop();
  return true;
}

/** The master code's grant. A bought Unlimited pack sets `shop.unlimited` instead. */
export function grantUnlimited() {
  shop.unlimitedFromCode = true;
  saveShop();
}

/*
 * The master code can be switched off, and switching it off has to take back
 * everything it gave — the skins already follow it, and the tokens have to as
 * well. Anything bought or earned is untouched; only the code's own grant is
 * withdrawn.
 */
export function revokeUnlimited() {
  shop.unlimitedFromCode = false;
  saveShop();
}

/* ── VIP ─────────────────────────────────────────────────────────── */

/** Do you hold this tier — bought, or granted by the master code? */
export const hasVip = (id) => shop.vipFromCode || shop.vip.includes(id);

/** The tier above the ones you hold is locked until its prerequisite is met. */
export const vipLocked = (tier) => tier.requires !== null && !hasVip(tier.requires);

/** The highest tier you hold, or null. */
export function vipHeld() {
  let best = null;
  for (const t of VIP_TIERS) if (hasVip(t.id) && (!best || t.revives > best.revives)) best = t;
  return best;
}

/** How many revives this game allows. Three without VIP. */
export function maxRevives() {
  return vipHeld()?.revives ?? BASE_REVIVES;
}

/** Returns "real-money", "locked", or "owned". Nothing here is buyable yet. */
export function buyVip(tier) {
  if (hasVip(tier.id)) return "owned";
  if (vipLocked(tier)) return "locked";
  return "real-money";
}

/** The master code hands over all three tiers; switching it off takes them back. */
export function grantVipFromCode() {
  shop.vipFromCode = true;
  saveShop();
}

export function revokeVipFromCode() {
  shop.vipFromCode = false;
  saveShop();
}

/* ── prices ──────────────────────────────────────────────────────── */

/*
 * Money keeps its fractions.
 *
 * Ten tokens are 15, and ten percent off 15 is 13.50 — not 13. The old code
 * floored every discount to a whole unit, which quietly pocketed up to one
 * whole currency unit of the deal on every pack and got worse the rounder the
 * price was. Rounded to the hundredth, which is as fine as money goes.
 */

/** A money amount as text: 13.5 rather than 13.50, and 2 rather than 2.00. */
export const formatAed = (n) => String(toMoney(n));

/** Real-money price after today's offer is taken into account. */
export function priceOf(pack) {
  if (!pack.aed) return null; // sold for coins only
  const offer = offerOfTheDay();
  if (offer.kind !== "cut") return pack.aed;
  return toMoney(pack.aed * (1 - offer.pct / 100));
}

/** The same, for a VIP tier. */
export function vipPriceOf(tier) {
  const offer = offerOfTheDay();
  if (offer.kind !== "cut") return tier.aed;
  return toMoney(tier.aed * (1 - offer.pct / 100));
}

/*
 * The coin price, discounted the same way.
 *
 * A percentage-off day used to cut the AED prices and leave the coin price
 * alone — and the single token at 100 coins is the only pack anybody can
 * actually buy in this build, since real money is refused. So the one
 * purchasable thing in the shop was the one thing the discount never reached.
 *
 * Returns null for a pack that has no coin price at all.
 */
export function coinPriceOf(pack) {
  if (!pack.coins) return null;
  const offer = offerOfTheDay();
  if (offer.kind !== "cut") return pack.coins;
  return Math.max(1, Math.floor(pack.coins * (1 - offer.pct / 100)));
}

/** Returns "ok", "poor" or "real-money". */
export function buyPack(pack, wallet, saveWallet) {
  if (pack.coins) {
    // charge today's price, not the list price
    const price = coinPriceOf(pack);
    if (wallet.coins < price) return "poor";
    wallet.coins -= price;
    shop.tokens += pack.tokens;
    saveWallet();
    saveShop();
    return "ok";
  }
  return "real-money";
}
