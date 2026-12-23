/*
 * Zombie Attack — game server.
 *
 * Deliberately dependency-free: Node's own http, crypto and fetch are enough.
 * Run it with `node server/server.js`.
 *
 * What it is for:
 *   • real accounts, so progress lives on the server rather than in a browser
 *   • entitlements, so a paid skin cannot be granted by editing the page
 *   • checkout + webhook, so money is confirmed by the payment company (Paddle
 *     or Stripe) and not by the client
 *
 * The rule that shapes all of it: never trust the browser. The game may ask
 * "what do I own?" but it may never say "I own this now".
 */

import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openStore } from "./store.js";
// the same offer of the day the shop shows, so the price charged is the price shown
import { aedToday } from "../src/offer.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/*
 * Where accounts and purchases live.
 *
 * Next to this file is right when you run it on your own machine, and WRONG
 * on a host. Railway, Render and Fly all give a container a disk that is
 * thrown away on every deploy and every restart — so a player could pay, the
 * server could restart an hour later, and their purchase would be gone with
 * no record that it ever happened. Money makes that unacceptable rather than
 * merely annoying.
 *
 * So the path is settable. Mount a persistent volume on the host and point
 * DATA_FILE at it:
 *
 *   Railway  → add a Volume, mount at /data, set DATA_FILE=/data/data.json
 *   Render   → add a Disk,   mount at /data, set DATA_FILE=/data/data.json
 *   Fly.io   → fly volumes create, mount at /data, same variable
 *
 * The server refuses to take payments without it — see the guard below.
 */
const DB_FILE = process.env.DATA_FILE
  ? path.resolve(process.env.DATA_FILE)
  : path.join(HERE, "data.json");

/*
 * Set this once you are satisfied the data really does survive a restart.
 * Until then the server will not start a checkout, because taking money it
 * might lose the record of is worse than not taking it.
 */
const STORAGE_IS_PERSISTENT = process.env.DATA_FILE || process.env.DATABASE_URL ? true : false;

/*
 * On Render with no database, the "file" is on a disk that is wiped every
 * time the free server sleeps — every account would vanish within the hour
 * and its name be free for anyone. So there, no accounts are made at all
 * until DATABASE_URL is filled in.
 */
const ACCOUNTS_SAFE = !(process.env.RENDER && !process.env.DATABASE_URL);

const PORT = process.env.PORT ?? 8787;
const STRIPE_SECRET = process.env.STRIPE_SECRET ?? "";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "";
const SITE_URL = process.env.SITE_URL ?? "http://localhost:4173";

/*
 * Paddle, for selling without a UAE trade licence.
 *
 * Stripe in the UAE only takes holders of a trade licence or freelancer
 * permit. Paddle is a merchant of record: it is the seller in law, it handles
 * the tax, and it pays out monthly to a bank or a Payoneer wallet — so one
 * adult with an ID can sell. Set PADDLE_API_KEY and it is the one used.
 *
 *   PADDLE_API_KEY         Developer tools → Authentication → API keys (secret)
 *   PADDLE_CLIENT_TOKEN    the same page, client-side token (public; sent to the page)
 *   PADDLE_WEBHOOK_SECRET  Developer tools → Notifications → the destination's secret key
 *   PADDLE_ENV             "sandbox" to test with fake cards, "production" for money
 *
 * Paddle has no AED, so prices are charged in US dollars at the dirham's peg:
 * the amount is the same, only the label differs.
 */
const PADDLE_API_KEY = process.env.PADDLE_API_KEY ?? "";
const PADDLE_CLIENT_TOKEN = process.env.PADDLE_CLIENT_TOKEN ?? "";
const PADDLE_WEBHOOK_SECRET = process.env.PADDLE_WEBHOOK_SECRET ?? "";
const PADDLE_ENV = process.env.PADDLE_ENV === "production" ? "production" : "sandbox";
const PADDLE_API =
  process.env.PADDLE_API_BASE ?? (PADDLE_ENV === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com");
const PROVIDER = String(process.env.PAY_PROVIDER ?? (PADDLE_API_KEY ? "paddle" : "stripe")).toLowerCase();
const AED_PER_USD = 3.6725; // the dirham is pegged to the dollar at this rate
/*
 * Paddle will not sell virtual currency or stored value, so coin packs and
 * counted revive tokens stay off until Paddle says yes in writing — then set
 * PADDLE_ALLOW_CURRENCY=1. Weapons, skins, VIP and the rest are one-off unlocks.
 */
const PADDLE_ALLOW_CURRENCY = process.env.PADDLE_ALLOW_CURRENCY === "1";
const isVirtualCurrency = (item) => item.startsWith("coins:") || /^pack:t\d+$/.test(item);

/** Why this server cannot take a payment right now, or null when it can. */
function notSellable() {
  if (PROVIDER === "paddle") {
    if (!PADDLE_API_KEY) return "No Paddle API key configured on the server yet.";
    if (!PADDLE_CLIENT_TOKEN) return "No Paddle client-side token configured on the server yet.";
    if (!PADDLE_WEBHOOK_SECRET) return "The Paddle webhook secret is not configured, so a payment could not be confirmed.";
  } else {
    if (!STRIPE_SECRET) return "No payment key configured on the server yet.";
    // a payment that can never be confirmed is a payment that can never be granted
    if (!STRIPE_WEBHOOK_SECRET) return "The Stripe webhook signing secret is not configured, so a payment could not be confirmed.";
  }
  /*
   * Refusing to sell rather than selling something we might lose the record
   * of. Without a mounted volume this container's disk is wiped on the next
   * deploy, taking every purchase with it.
   */
  if (!STORAGE_IS_PERSISTENT) {
    return "This server has no permanent storage, so a purchase could be lost. Mount a volume and set DATA_FILE before taking payments.";
  }
  return null;
}

// what real money buys, in fils/cents of AED
/*
 * Everything that can be bought with money, in fils, and what each one hands
 * over once Stripe says the money moved.
 *
 * The price is ALWAYS read from here and never from the request. The browser
 * sends an id and nothing else — send it a price and a player can ask to be
 * charged one fil for a 500 AED pack.
 *
 * `grant` says what arrives:
 *   entitlement  a thing you own for good, written into user.entitlements
 *   coins        a number added to the account's purse
 *
 * Keep the ids in step with the client — src/shop.js and src/starter.js name
 * the same things. A mismatch is refused rather than guessed at, so the worst
 * case is a button that will not sell rather than one that sells the wrong
 * item.
 */
const CATALOGUE = {
  // ── skins, by rarity: 25, 50 and 250 AED, the same as RARITIES in src/skins.js ──
  special: { fils: 2500, name: "Special skin", grant: { entitlement: "rarity:special" } },
  op: { fils: 5000, name: "OP skin", grant: { entitlement: "rarity:op" } },
  // the hundred with powers of their own; the Custom one is never sold
  specialop: { fils: 25000, name: "Special OP skin", grant: { entitlement: "rarity:specialop" } },

  // ── coins ──
  "coins:c1": { fils: 100, name: "10 coins", grant: { coins: 10 } },
  "coins:c5": { fils: 500, name: "55 coins", grant: { coins: 55 } },
  "coins:c10": { fils: 1000, name: "120 coins", grant: { coins: 120 } },
  "coins:c25": { fils: 2500, name: "325 coins", grant: { coins: 325 } },
  "coins:c50": { fils: 5000, name: "700 coins", grant: { coins: 700 } },
  "coins:c100": { fils: 10000, name: "1,500 coins", grant: { coins: 1500 } },
  "coins:c250": { fils: 25000, name: "4,250 coins", grant: { coins: 4250 } },
  "coins:c500": { fils: 50000, name: "10,000 coins", grant: { coins: 10000 } },

  // ── revive tokens ──
  ...Object.fromEntries(
    [
      ["t5", 5, 1000],
      ["t10", 10, 1500],
      ["t25", 25, 4000],
      ["t50", 50, 7500],
      ["t100", 100, 15000],
      ["t250", 250, 40000],
      ["t500", 500, 75000],
      ["t1000", 1000, 150000],
    ].map(([id, n, fils]) => [
      `pack:${id}`,
      { fils, name: `${n} revive tokens`, grant: { tokens: n } },
    ]),
  ),
  "pack:unlimited": { fils: 250000, name: "Unlimited tokens", grant: { entitlement: "tokens:unlimited" } },

  // ── starter weapons, and dropping in upgraded ──
  "gun:jetgun": { fils: 10000, name: "Wind Cannon", grant: { entitlement: "gun:jetgun" } },
  "gun:raygun2": { fils: 10000, name: "Arc Repeater", grant: { entitlement: "gun:raygun2" } },
  "gun:infinitysprayer": { fils: 50000, name: "Infinity Sprayer", grant: { entitlement: "gun:infinitysprayer" } },
  // the Arc series — these must match the prices in src/starter.js
  "gun:arcsmg": { fils: 50000, name: "Arc SMG", grant: { entitlement: "gun:arcsmg" } },
  "gun:arcrifle": { fils: 60000, name: "Arc Rifle", grant: { entitlement: "gun:arcrifle" } },
  "gun:arcgunner": { fils: 80000, name: "Arc Gunner", grant: { entitlement: "gun:arcgunner" } },
  "gun:arcexploder": { fils: 100000, name: "Arc Exploder", grant: { entitlement: "gun:arcexploder" } },
  "gun:infinityarcer": { fils: 150000, name: "Infinity Arcer", grant: { entitlement: "gun:infinityarcer" } },
  // must match UPGRADE_COST in src/starter.js
  upgrade: { fils: 100000, name: "Start upgraded", grant: { entitlement: "upgrade" } },

  // ── how many weapons you carry ──
  ...Object.fromEntries(
    [3, 4, 5, 6, 7, 8, 9, 10].map((n, i) => [
      `slots:${n}`,
      { fils: 10000 * 2 ** i, name: `Carry ${n} weapons`, grant: { entitlement: `slots:${n}` } },
    ]),
  ),

  // ── VIP ──
  ...Object.fromEntries(
    ["vip", "golden", "diamond", "amethyst", "emerald", "netherite", "enderite", "super", "immortal", "overpowered"].map(
      (id) => [`vip:${id}`, { fils: 250000, name: `${id} VIP`, grant: { entitlement: `vip:${id}` } }],
    ),
  ),
  "vip:infinity": { fils: 500000, name: "Infinity VIP", grant: { entitlement: "vip:infinity" } },
};

/*
 * The ladders. Each VIP tier and each carry tier may only be bought on top of
 * the one below it, so the server says so rather than trusting the page.
 */
const VIP_LADDER = ["vip", "golden", "diamond", "amethyst", "emerald", "netherite", "enderite", "super", "immortal", "overpowered", "infinity"];
function prerequisite(item) {
  if (item.startsWith("vip:")) {
    const i = VIP_LADDER.indexOf(item.slice(4));
    return i > 0 ? `vip:${VIP_LADDER[i - 1]}` : null;
  }
  if (item.startsWith("slots:")) {
    const n = Number(item.slice(6));
    return n > 3 ? `slots:${n - 1}` : null;
  }
  return null;
}

/*
 * Skins are sold by rarity, so the skin rides along — and has to be one of
 * that rarity. Ids are "<rarity>-<n>", made in src/skins.js: a hundred each
 * of Special and OP, a hundred and twelve Special OP. Without this an OP skin could be had at
 * the Special price by sending its id. The Special OP "custom" skin has no
 * number, so it can never be bought — the master code is the only way to it.
 */
const SKIN_COUNT = { special: 100, op: 100, specialop: 112 };
const isSkinItem = (item) => Object.hasOwn(SKIN_COUNT, String(item));
const SKIN_ID = /^(special|op|specialop)-([0-9]{1,3})$/;
function validSkinFor(item, skinId) {
  const m = SKIN_ID.exec(String(skinId ?? ""));
  return !!m && m[1] === item && Number(m[2]) < SKIN_COUNT[item];
}

/** What this item costs today, in fils, after the offer of the day. */
const filsToday = (entry) => Math.round(aedToday(entry.fils / 100) * 100);

/* ── storage ─────────────────────────────────────────────────────
 * A JSON file is plenty for a game this size and keeps the server
 * dependency-free. Swap for Postgres when it stops being enough.
 */
/*
 * The data lives in server/store.js: a Postgres database when DATABASE_URL is
 * set (Neon, for the free Render plan, whose disk does not survive a restart),
 * a JSON file otherwise. Everything is read from `db`, the copy in memory;
 * every change is written with store.put/insert/remove for the one row it
 * touched, and anything a player is told has been saved is only answered
 * once that write has finished.
 */
const store = await openStore({ databaseUrl: process.env.DATABASE_URL, file: DB_FILE });
const db = await store.load();

/** Store an order and the account it paid into. */
function persistOrder(orderId) {
  const o = db.orders[orderId];
  return Promise.all([store.put("orders", orderId, o), db.users[o.user] ? store.put("users", o.user, db.users[o.user]) : null]);
}

/*
 * Hand over what an order bought, once. Both webhooks end here, so the rules
 * cannot drift apart: `db.orders[orderId]` is the whole of the duplicate
 * protection — payment companies retry a webhook they did not get a 200 from,
 * and without it a retry would top the purse up twice for one payment. The
 * webhook stores it (persistOrder) before it answers, retry or not.
 */
function grantOrder(orderId, id, item, skinId) {
  const user = db.users[id];
  const entry = CATALOGUE[item];
  if (!user || !entry || db.orders[orderId]) return false;
  const isSkin = isSkinItem(item);
  // a skin is sold by rarity, so the one granted must be of that rarity
  if (isSkin && !validSkinFor(item, skinId)) {
    console.warn(`order ${orderId}: skin ${skinId} does not match ${item}`);
    return false;
  }
  db.orders[orderId] = { user: id, item, at: Date.now() };
  if (entry.grant.coins) user.coins = (user.coins ?? 0) + entry.grant.coins;
  if (entry.grant.tokens) user.tokens = (user.tokens ?? 0) + entry.grant.tokens;
  if (entry.grant.entitlement) {
    const owned = isSkin ? `skin:${skinId}` : entry.grant.entitlement;
    if (!user.entitlements.includes(owned)) user.entitlements.push(owned);
  }
  console.log(`granted ${entry.name} to ${id} (order ${orderId})`);
  return true;
}

/* ── names, sessions, progress, and brakes on abuse ──────────── */

/*
 * One name, one person, the world over. The id is the name folded the same
 * way on every device: one Unicode spelling (NFC), no spaces at the ends,
 * runs of spaces as one, any case.
 */
const cleanName = (name) => String(name ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
const accountId = (name) => cleanName(name).toLowerCase();

/** Why a name cannot be an account, or null. The game's sign-in box checks the same rules first. */
function nameProblem(name) {
  const n = cleanName(name);
  if (n.length < 2) return "A name needs at least 2 characters.";
  if (n.length > 64) return "A name can have at most 64 characters.";
  if (!/^[\p{L}\p{M}\p{N} ._@+'-]+$/u.test(n)) return "A name can only use letters, numbers, spaces and . _ - @ + '";
  return null;
}

function passwordProblem(password) {
  const p = String(password ?? "");
  if (p.length < 6) return "A password needs at least 6 characters.";
  if (p.length > 200) return "That password is too long.";
  return null;
}

/*
 * The game's save is one string the server never reads — it only keeps it,
 * and hands it back. 200 KB is many times a real one; the cap is what keeps
 * one script from filling the server's memory with junk.
 */
const MAX_PROGRESS = 200_000;
const progressBytes = (p) => (typeof p === "string" ? Buffer.byteLength(p) : 0);
function progressProblem(progress) {
  if (progress == null) return null;
  if (typeof progress !== "string") return "That is not a save.";
  if (progressBytes(progress) > MAX_PROGRESS) return "That save is too big.";
  return null;
}

// everything the accounts hold, roughly, so a flood of junk accounts is refused before it fills the memory
let storedBytes = Object.values(db.users).reduce((n, u) => n + progressBytes(u.progress), 0);
const STORED_LIMIT = 100_000_000;

/*
 * Who is asking. Render passes the player's address in X-Forwarded-For. A
 * client can put words of its own in front of it, so this is only ever used
 * to tell people apart for the brakes below, each of which has a second
 * limit that does not depend on it.
 */
const clientIp = (req) => String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() || req.socket.remoteAddress || "?";

/** A count over a window, per key. */
function counter(windowMs) {
  const m = new Map();
  const live = (k) => {
    const t = m.get(k);
    if (t && Date.now() - t.since < windowMs) return t;
    m.delete(k);
    return null;
  };
  return {
    count: (k) => live(k)?.count ?? 0,
    bump(k) {
      const t = live(k);
      if (t) t.count++;
      else m.set(k, { since: Date.now(), count: 1 });
    },
    clear: (k) => m.delete(k),
    prune() {
      for (const k of [...m.keys()]) live(k);
    },
  };
}

/*
 * Wrong passwords. Ten for one name from one place in ten minutes, and that
 * place has to wait — but only that place: a stranger guessing at your name
 * no longer locks YOU out. Behind it, a hundred an hour for one name from
 * anywhere at all, which is what stops a guesser who keeps changing where
 * they claim to be; and three hundred misses an hour from one place across
 * every name, which stops one password being tried against everybody.
 */
const missByPair = counter(10 * 60 * 1000);
const missByName = counter(60 * 60 * 1000);
const missByIp = counter(60 * 60 * 1000);
const loginLimited = (ip, id) => missByPair.count(`${ip}|${id}`) >= 10 || missByName.count(id) >= 100 || missByIp.count(ip) >= 300;

// new accounts: twenty an hour from one place (a classroom is one place), and two hundred an hour in all
const signupsByIp = counter(60 * 60 * 1000);
const signupsAll = counter(60 * 60 * 1000);
const signupLimited = (ip) => signupsByIp.count(ip) >= 20 || signupsAll.count("all") >= 200;

setInterval(() => {
  for (const c of [missByPair, missByName, missByIp, signupsByIp, signupsAll]) c.prune();
}, 10 * 60 * 1000).unref();

/* ── passwords ───────────────────────────────────────────────── */

/*
 * scrypt, run on Node's worker threads rather than the one that answers
 * requests — a sign-in costs a fifth of a second of CPU, and on a small
 * server doing that in line would hold up everybody else for it.
 */
const scrypt = (password, salt) =>
  new Promise((ok, fail) => crypto.scrypt(password, salt, 64, (e, key) => (e ? fail(e) : ok(key))));

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${(await scrypt(password, salt)).toString("hex")}`;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = String(stored ?? "").split(":");
  if (!salt || !hash) return false;
  const check = (await scrypt(password, salt)).toString("hex");
  return check.length === hash.length && crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(check));
}

/* ── http helpers ────────────────────────────────────────────── */

const send = (res, code, body) => {
  if (res.headersSent) return;
  const payload = JSON.stringify(body);
  res.writeHead(code, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
  });
  res.end(payload);
};

/** An error with the status it should be answered with. */
const refusal = (status, message) => Object.assign(new Error(message), { status });

/*
 * The request's body, up to `max` bytes. Anything longer is refused the
 * moment it passes the limit — not after it has all been held in memory —
 * and the rest is read and thrown away.
 */
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      fn(v);
    };
    req.on("data", (c) => {
      if (done) return;
      size += c.length;
      if (size > max) {
        chunks.length = 0;
        finish(reject, refusal(413, "That is too big."));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => finish(resolve, Buffer.concat(chunks)));
    req.on("error", () => finish(reject, refusal(400, "The request did not arrive.")));
    req.on("aborted", () => finish(reject, refusal(400, "The request did not arrive.")));
  });
}

const SMALL_BODY = 16_000;
// a save travels as JSON inside JSON, which can double its size
const PROGRESS_BODY = MAX_PROGRESS * 2 + 4_000;

function parseJson(buf) {
  try {
    const v = JSON.parse(buf.toString("utf8") || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {
    /* answered below */
  }
  throw refusal(400, "That is not a request this server understands.");
}

/*
 * Who a request's token belongs to. Read from memory, and from the database
 * when memory has not heard of it — while Render swaps one copy of the server
 * for the next, a player can be signed in by the old copy a moment before the
 * new one takes over.
 */
async function userFrom(req) {
  const token = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token || token.length > 100) return null;
  let id = db.sessions[token];
  if (id === undefined) {
    const there = await store.get("sessions", token).catch(() => null);
    if (typeof there !== "string") return null;
    id = db.sessions[token] = there;
  }
  let user = db.users[id];
  if (!user) {
    user = await store.get("users", id).catch(() => null);
    if (!user) return null;
    db.users[id] = user;
    storedBytes += progressBytes(user.progress);
  }
  return { id, name: id, user, token };
}

/** A new session for an account, stored before its token is handed out. */
async function openSession(id) {
  const token = crypto.randomUUID();
  db.sessions[token] = id;
  try {
    await store.put("sessions", token, id);
  } catch {
    delete db.sessions[token];
    throw refusal(503, "The game server could not save just now. Try again in a minute.");
  }
  return token;
}

/** The account's row as the database has it, if that is newer than memory's (see userFrom). */
async function freshest(id) {
  const there = await store.get("users", id).catch(() => null);
  const here = db.users[id];
  if (there && (!here || (there.rev ?? 0) > (here.rev ?? 0))) {
    storedBytes += progressBytes(there.progress) - progressBytes(here?.progress);
    db.users[id] = there;
  }
  return db.users[id] ?? null;
}

/** Change a user and store it; if the write fails, put memory back and answer 503. */
async function changeUser(id, change) {
  const user = db.users[id];
  const before = structuredClone(user);
  change(user);
  try {
    await store.put("users", id, user);
  } catch {
    for (const k of Object.keys(user)) delete user[k];
    Object.assign(user, before);
    throw refusal(503, "The game server could not save just now. It will try again.");
  }
}

/* ── routes ──────────────────────────────────────────────────── */

async function handle(req, res, url) {
  /*
   * ── accounts ──
   *
   * One name, one account, for the whole world: the name is the account's id
   * (any case, trimmed), and signing up refuses one that exists. The game
   * tells "no account by that name" (404) from "wrong password" (401) so it
   * can offer to make the account — and so a taken name is never silently
   * signed into. Progress — the game's own save, as one opaque string — comes
   * back with every login, which is how an account follows you to a new device.
   */
  if ((url.pathname === "/api/signup" || url.pathname === "/api/login") && !ACCOUNTS_SAFE) {
    return send(res, 503, { error: "The game server has no database set up yet, so accounts are switched off." });
  }

  if (url.pathname === "/api/signup" && req.method === "POST") {
    const { name, password, progress } = parseJson(await readBody(req, PROGRESS_BODY));
    // a new name may not be an email address: the game asks for none, and the privacy promises say so
    const bad =
      nameProblem(name) ??
      (String(name).includes("@") ? "Pick a game name, not an email address." : null) ??
      passwordProblem(password) ??
      progressProblem(progress);
    if (bad) return send(res, 400, { error: bad });
    const id = accountId(name);
    const ip = clientIp(req);
    if (signupLimited(ip)) return send(res, 429, { error: "Too many new accounts from here. Try again in an hour." });
    if (storedBytes > STORED_LIMIT) return send(res, 503, { error: "The game server is full right now. Try again later." });
    if (db.users[id]) return send(res, 409, { error: "That name is taken." });

    const user = {
      name: cleanName(name),
      password: await hashPassword(String(password)),
      wallet: { coins: 0, owned: [], equipped: null, code: { redeemed: false, active: false } },
      entitlements: [],
      created: Date.now(),
      // every save the account takes counts this up, so a device can tell a newer one from its own
      rev: 0,
    };
    if (typeof progress === "string") {
      user.progress = progress;
      user.progressAt = Date.now();
      user.rev = 1;
    }
    // two people asking for one name at the same moment: the first to get here has it
    if (db.users[id]) return send(res, 409, { error: "That name is taken." });
    db.users[id] = user;
    /*
     * And the database has the last word, not this copy of the server's memory:
     * while Render swaps one copy for the next, the other may have just made it.
     */
    let made;
    try {
      made = await store.insert("users", id, user);
    } catch {
      delete db.users[id];
      return send(res, 503, { error: "The game server could not save just now. Try again in a minute." });
    }
    if (!made) {
      const there = await store.get("users", id).catch(() => null);
      if (there) db.users[id] = there;
      else delete db.users[id];
      return send(res, 409, { error: "That name is taken." });
    }
    storedBytes += progressBytes(user.progress);
    signupsByIp.bump(ip);
    signupsAll.bump("all");
    const token = await openSession(id);
    return send(res, 200, { token, name: user.name, rev: user.rev });
  }

  if (url.pathname === "/api/login" && req.method === "POST") {
    const { name, password } = parseJson(await readBody(req, SMALL_BODY));
    const id = accountId(name);
    const ip = clientIp(req);
    if (loginLimited(ip, id)) return send(res, 429, { error: "Too many wrong passwords. Wait ten minutes and try again." });
    // not in memory may still be in the database (see userFrom)
    const user = db.users[id] ?? (await freshest(id));
    if (!user) {
      missByIp.bump(ip); // a run of names that do not exist is someone fishing
      return send(res, 404, { error: "There is no account with that name." });
    }
    if (!(await verifyPassword(String(password ?? ""), user.password))) {
      missByPair.bump(`${ip}|${id}`);
      missByName.bump(id);
      missByIp.bump(ip);
      return send(res, 401, { error: "Wrong password for that name." });
    }
    missByPair.clear(`${ip}|${id}`);
    const now = (await freshest(id)) ?? user;
    const token = await openSession(id);
    return send(res, 200, { token, name: now.name, progress: now.progress ?? null, rev: now.rev ?? 0 });
  }

  /*
   * The whole save, both ways: up while you play, down on a new device.
   *
   * Every save the server takes has a number, `rev`, one more than the last.
   * A device says which number its copy was built on (`base`); if the account
   * has moved on since — another device saved in between — the save is
   * refused with 409 and the newer copy, and the device decides what to keep.
   * Without that, whichever device saved last simply won, and a tablet left
   * open in a drawer for a week could wipe a week of play on the phone.
   */
  if (url.pathname === "/api/progress") {
    const auth = await userFrom(req);
    if (!auth) return send(res, 401, { error: "Sign in first." });
    if (req.method === "GET") {
      const user = (await freshest(auth.id)) ?? auth.user;
      return send(res, 200, { progress: user.progress ?? null, rev: user.rev ?? 0 });
    }
    if (req.method === "PUT") {
      const { progress, base } = parseJson(await readBody(req, PROGRESS_BODY));
      const bad = progress == null ? "That is not a save." : progressProblem(progress);
      if (bad) return send(res, 400, { error: bad });
      const user = auth.user;
      const rev = user.rev ?? 0;
      if (base !== rev) return send(res, 409, { error: "This account was saved from another device.", progress: user.progress ?? null, rev });
      const grow = progressBytes(progress) - progressBytes(user.progress);
      if (grow > 0 && storedBytes + grow > STORED_LIMIT) return send(res, 503, { error: "The game server is full right now." });
      await changeUser(auth.id, (u) => {
        u.progress = progress;
        u.progressAt = Date.now();
        u.rev = rev + 1;
      });
      storedBytes += grow;
      return send(res, 200, { ok: true, rev: user.rev });
    }
  }

  /*
   * Deleting an account, as Google Play requires of any app that makes them:
   * the account, its progress and every session it has open — gone from the
   * database first, and only then from memory, so a delete that fails is
   * answered as one and can simply be tried again. Its orders stay, as the
   * record of what was paid for.
   */
  if (url.pathname === "/api/account" && req.method === "DELETE") {
    const auth = await userFrom(req);
    if (!auth) return send(res, 401, { error: "Sign in first." });
    try {
      await store.remove("users", auth.id);
      await store.removeSessionsOf(auth.id);
    } catch {
      return send(res, 503, { error: "The game server could not delete it just now. Try again in a minute." });
    }
    storedBytes -= progressBytes(db.users[auth.id]?.progress);
    delete db.users[auth.id];
    for (const [t, who] of Object.entries(db.sessions)) if (who === auth.id) delete db.sessions[t];
    return send(res, 200, { deleted: true });
  }

  // ── progress ──
  if (url.pathname === "/api/save") {
    const auth = await userFrom(req);
    if (!auth) return send(res, 401, { error: "Sign in first." });

    if (req.method === "GET") {
      return send(res, 200, {
        wallet: auth.user.wallet,
        entitlements: auth.user.entitlements,
      });
    }

    if (req.method === "PUT") {
      const body = parseJson(await readBody(req, SMALL_BODY * 4));
      const w = body.wallet ?? {};
      // ids, not essays: anything else is somebody filling the database
      const isId = (s) => typeof s === "string" && /^[\w:.-]{1,64}$/.test(s);
      // Coins and owned skins come from the client, which the player controls,
      // so they are advisory. Entitlements never are — those only ever come
      // from a verified payment below.
      await changeUser(auth.id, (u) => {
        u.wallet = {
          coins: Math.max(0, Math.min(1e12, Number(w.coins) || 0)),
          owned: Array.isArray(w.owned) ? w.owned.filter(isId).slice(0, 500) : [],
          equipped: isId(w.equipped) ? w.equipped : null,
          code: { redeemed: !!w.code?.redeemed, active: !!w.code?.active },
        };
      });
      return send(res, 200, { ok: true });
    }
  }

  /*
   * What the account owns, and any coins or tokens bought since it last
   * asked — handed over once and zeroed in the same breath, so asking twice
   * cannot pay out one pack twice. The zero is stored before the credit is
   * handed over, or a restart could hand it over again.
   */
  if (url.pathname === "/api/claim" && req.method === "POST") {
    const auth = await userFrom(req);
    if (!auth) return send(res, 401, { error: "Sign in first." });
    const credit = { coins: auth.user.coins ?? 0, tokens: auth.user.tokens ?? 0 };
    if (credit.coins || credit.tokens) {
      await changeUser(auth.id, (u) => {
        u.coins = 0;
        u.tokens = 0;
      });
    }
    return send(res, 200, { entitlements: auth.user.entitlements, credit });
  }

  // ── checkout ──
  if (url.pathname === "/api/checkout" && req.method === "POST") {
    const auth = await userFrom(req);
    if (!auth) return send(res, 401, { error: "Sign in first." });
    const blocked = notSellable();
    if (blocked) return send(res, 501, { error: blocked });

    const { item, skinId } = parseJson(await readBody(req, SMALL_BODY));
    const entry = CATALOGUE[item];
    if (!entry) return send(res, 400, { error: "That is not for sale." });
    if (isSkinItem(item) && !validSkinFor(item, skinId)) {
      return send(res, 400, { error: "That skin is not sold at that price." });
    }
    const needs = prerequisite(item);
    if (needs && !auth.user.entitlements.includes(needs)) {
      return send(res, 400, { error: "Buy the tier below this one first." });
    }
    if (entry.grant.entitlement && auth.user.entitlements.includes(entry.grant.entitlement) && !isSkinItem(item)) {
      return send(res, 400, { error: "You already own that." });
    }

    const isSkin = isSkinItem(item);

    /*
     * Paddle: the server opens the transaction itself, with the price from the
     * table, and the page only shows Paddle's checkout for it. The transaction
     * is written down as pending, and the webhook grants nothing that is not
     * on that list — so a checkout someone opened on their own, with a cheap
     * price and our item's name in it, is never honoured.
     */
    if (PROVIDER === "paddle") {
      if (isVirtualCurrency(item) && !PADDLE_ALLOW_CURRENCY) {
        return send(res, 400, { error: "Coin and token packs cannot be bought with money yet. Weapons, skins and VIP can." });
      }
      const cents = Math.round(filsToday(entry) / AED_PER_USD);
      const r = await fetch(`${PADDLE_API}/transactions`, {
        method: "POST",
        headers: { authorization: `Bearer ${PADDLE_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              quantity: 1,
              price: {
                name: entry.name,
                description: `Zombie Attack — ${entry.name}`,
                unit_price: { amount: String(cents), currency_code: "USD" },
                product: { name: `Zombie Attack — ${entry.name}`, tax_category: "standard" },
              },
            },
          ],
          custom_data: { user: auth.name, item, skinId: isSkin ? String(skinId) : "" },
        }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok || !out.data?.id) return send(res, 502, { error: out.error?.detail ?? "Paddle refused." });
      db.pending[out.data.id] = { user: auth.id, item, skinId: isSkin ? String(skinId) : "", cents, at: Date.now() };
      // the webhook only honours a transaction it can find here, so it is stored before the checkout opens
      try {
        await store.put("pending", out.data.id, db.pending[out.data.id]);
      } catch {
        delete db.pending[out.data.id];
        return send(res, 503, { error: "The game server could not save just now. Try again in a minute." });
      }
      return send(res, 200, {
        paddle: { transactionId: out.data.id, token: PADDLE_CLIENT_TOKEN, environment: PADDLE_ENV },
      });
    }

    // Price is taken from the table above, never from the request — otherwise
    // a player could ask to pay one fil.
    const form = new URLSearchParams({
      mode: "payment",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "aed",
      "line_items[0][price_data][unit_amount]": String(filsToday(entry)),
      "line_items[0][price_data][product_data][name]": `Zombie Attack — ${entry.name}`,
      success_url: `${SITE_URL}/?paid=1`,
      cancel_url: `${SITE_URL}/?paid=0`,
      "metadata[user]": auth.name,
      "metadata[item]": item,
      // a skin is bought by rarity, so which one has to ride along
      "metadata[skinId]": isSkinItem(item) ? String(skinId) : "",
    });

    const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${STRIPE_SECRET}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form,
    });
    const session = await r.json();
    if (!r.ok) return send(res, 502, { error: session.error?.message ?? "Stripe refused." });

    return send(res, 200, { url: session.url });
  }

  // ── webhook: the only thing that may grant an entitlement ──
  if (url.pathname === "/api/webhook/stripe" && req.method === "POST") {
    const raw = await readBody(req, 1_000_000);

    /*
     * The signature is not optional. Without the secret there is no telling
     * Stripe from anybody else, and an unchecked webhook grants whatever it
     * is told to — so with no secret configured, nothing is granted at all.
     */
    if (!STRIPE_WEBHOOK_SECRET) {
      return send(res, 503, { error: "Webhook signing secret not configured." });
    }
    const header = String(req.headers["stripe-signature"] ?? "");
    const fields = header.split(",").map((p) => p.trim().split("="));
    const t = fields.find(([k]) => k === "t")?.[1];
    // Stripe may send several v1 signatures while a secret is being rolled
    const sigs = fields.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
    if (!t || !sigs.length) return send(res, 400, { error: "Bad signature." });
    // an old, replayed delivery is refused: five minutes is Stripe's own tolerance
    if (Math.abs(Date.now() / 1000 - Number(t)) > 300) {
      return send(res, 400, { error: "Stale signature." });
    }
    const expected = Buffer.from(
      crypto.createHmac("sha256", STRIPE_WEBHOOK_SECRET).update(`${t}.${raw.toString()}`).digest("hex"),
    );
    const good = sigs.some((v) => {
      const given = Buffer.from(v);
      return given.length === expected.length && crypto.timingSafeEqual(given, expected);
    });
    if (!good) return send(res, 400, { error: "Bad signature." });

    const event = parseJson(raw);
    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      if (s.payment_status === "paid") grantOrder(s.id, accountId(s.metadata?.user ?? ""), s.metadata?.item, s.metadata?.skinId);
      // only acknowledged once it is stored — a retry of one granted earlier included —
      // or the payment company sends it again
      if (db.orders[s.id]) await persistOrder(s.id);
    }
    return send(res, 200, { received: true });
  }

  // ── Paddle's webhook: the same rule, its own signature ──
  if (url.pathname === "/api/webhook/paddle" && req.method === "POST") {
    const raw = await readBody(req, 1_000_000);
    if (!PADDLE_WEBHOOK_SECRET) return send(res, 503, { error: "Webhook secret not configured." });
    /*
     * Paddle-Signature: ts=<unix seconds>;h1=<hex HMAC-SHA256 of "ts:body">.
     * More than one h1 can arrive while a secret is being rotated.
     */
    const fields = String(req.headers["paddle-signature"] ?? "")
      .split(";")
      .map((p) => p.trim().split("="));
    const ts = fields.find(([k]) => k === "ts")?.[1];
    const sigs = fields.filter(([k]) => k === "h1").map(([, v]) => v ?? "");
    if (!ts || !sigs.length) return send(res, 400, { error: "Bad signature." });
    if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return send(res, 400, { error: "Stale signature." });
    const expected = Buffer.from(crypto.createHmac("sha256", PADDLE_WEBHOOK_SECRET).update(`${ts}:${raw.toString()}`).digest("hex"));
    const good = sigs.some((v) => {
      const given = Buffer.from(v);
      return given.length === expected.length && crypto.timingSafeEqual(given, expected);
    });
    if (!good) return send(res, 400, { error: "Bad signature." });

    const event = parseJson(raw);
    if (event.event_type === "transaction.paid" || event.event_type === "transaction.completed") {
      const t = event.data ?? {};
      const pend = db.pending[t.id];
      const cd = t.custom_data ?? {};
      // only a transaction this server opened, unchanged, for the same account and item
      const price = t.items?.[0]?.price?.unit_price?.amount;
      const matches =
        pend && accountId(cd.user) === pend.user && cd.item === pend.item && (price === undefined || Number(price) === pend.cents);
      if (matches && (t.status === "paid" || t.status === "completed")) grantOrder(t.id, pend.user, pend.item, pend.skinId);
      if (db.orders[t.id]) {
        /*
         * Granted — now or on an earlier delivery whose write failed. Either
         * way it is stored before Paddle hears 200: a retry used to be
         * answered 200 straight away, and a purchase only ever in memory was
         * gone on the next restart.
         */
        await persistOrder(t.id);
        if (db.pending[t.id]) {
          await store.remove("pending", t.id);
          delete db.pending[t.id];
        }
      } else if (!pend) {
        console.warn(`paddle ${event.event_type} for ${t.id}: not a transaction this server opened, ignored`);
      }
    }
    return send(res, 200, { received: true });
  }

  if (url.pathname === "/api/health") {
    const paddle = PROVIDER === "paddle";
    return send(res, 200, {
      ok: true,
      users: Object.keys(db.users).length,
      provider: paddle ? `paddle (${PADDLE_ENV})` : "stripe",
      payments: (paddle ? PADDLE_API_KEY && PADDLE_CLIENT_TOKEN : STRIPE_SECRET) ? "configured" : "not configured",
      webhook: (paddle ? PADDLE_WEBHOOK_SECRET : STRIPE_WEBHOOK_SECRET) ? "configured" : "not configured - nothing can be granted",
      storage: STORAGE_IS_PERSISTENT ? `persistent (${store.kind})` : "EPHEMERAL - accounts and purchases would be lost",
      signups: ACCOUNTS_SAFE ? "on" : "off - set DATABASE_URL",
      accounts: Object.keys(db.users).length,
      sellable: notSellable() === null,
      why: notSellable(),
    });
  }

  send(res, 404, { error: "No such endpoint." });
}

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  /*
   * Parsed here, inside a try, against a fixed base. A request for "//" or
   * "//%zz" is not a URL at all, and parsing it unguarded threw outside every
   * handler — one such request, which scanners send all day, stopped the
   * whole server.
   */
  let url;
  try {
    url = new URL(req.url ?? "/", "http://localhost");
  } catch {
    return send(res, 400, { error: "Bad request." });
  }
  handle(req, res, url).catch((err) => {
    if (err?.status) {
      // a refusal with its own answer; a body cut off for being too big closes the connection
      if (err.status === 413) res.setHeader("connection", "close");
      return send(res, err.status, { error: err.message });
    }
    console.error(err);
    send(res, 500, { error: "Server error." });
  });
});

server.listen(PORT, () => {
  console.log(`Zombie Attack server on http://localhost:${PORT} — storage: ${store.kind}`);
  console.log(`payments: ${PROVIDER === "paddle" ? `paddle (${PADDLE_ENV})` : "stripe"} — ${notSellable() ?? "ready to sell"}`);
});

/*
 * Render stops the old copy with SIGTERM when a new one takes over. Finish
 * the writes already asked for before going — each of them was a player
 * being told "saved".
 */
process.on("SIGTERM", () => {
  server.close();
  store.idle().finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 8000).unref();
});

// a mistake somewhere must cost one request, never every account the server holds
process.on("unhandledRejection", (e) => console.error("unhandled rejection:", e));
