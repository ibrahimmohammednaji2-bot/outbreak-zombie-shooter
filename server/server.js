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
const STORAGE_IS_PERSISTENT = process.env.DATA_FILE ? true : false;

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
  // ── skins, by rarity ──
  special: { fils: 1000, name: "Special skin", grant: { entitlement: "rarity:special" } },
  op: { fils: 2000, name: "OP skin", grant: { entitlement: "rarity:op" } },
  // the eleven with powers of their own; the Custom one is never sold
  specialop: { fils: 10000, name: "Special OP skin", grant: { entitlement: "rarity:specialop" } },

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
 * that rarity. Ids are "<rarity>-<n>", made in src/skins.js: twenty each of
 * Special and OP, eleven Special OP. Without this an OP skin could be had at
 * the Special price by sending its id. The Special OP "custom" skin has no
 * number, so it can never be bought — the master code is the only way to it.
 */
const SKIN_COUNT = { special: 20, op: 20, specialop: 11 };
const isSkinItem = (item) => Object.hasOwn(SKIN_COUNT, String(item));
const SKIN_ID = /^(special|op|specialop)-([0-9]{1,2})$/;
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
function load() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return { users: {}, sessions: {}, orders: {}, pending: {} };
  }
}

function save(db) {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE); // atomic, so a crash cannot half-write it
}

let db = load();
// files written before Paddle have no list of payments waiting to be confirmed
db.orders ??= {};
db.pending ??= {};

/*
 * Hand over what an order bought, once. Both webhooks end here, so the rules
 * cannot drift apart: `db.orders[orderId]` is the whole of the duplicate
 * protection — payment companies retry a webhook they did not get a 200 from,
 * and without it a retry would top the purse up twice for one payment.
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
  save(db);
  console.log(`granted ${entry.name} to ${id} (order ${orderId})`);
  return true;
}

/* ── passwords ───────────────────────────────────────────────── */

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const check = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(check));
}

/* ── http helpers ────────────────────────────────────────────── */

const send = (res, code, body) => {
  const payload = JSON.stringify(body);
  res.writeHead(code, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
  });
  res.end(payload);
};

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

function userFrom(req) {
  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const name = db.sessions[token];
  return name ? { name, user: db.users[name] } : null;
}

/* ── routes ──────────────────────────────────────────────────── */

async function handle(req, res, url) {
  // ── accounts ──
  if (url.pathname === "/api/signup" && req.method === "POST") {
    const { name, password } = JSON.parse(await readBody(req));
    const id = String(name ?? "").trim().toLowerCase();
    if (!id || !password || password.length < 6) {
      return send(res, 400, { error: "Name and a password of six or more characters." });
    }
    if (db.users[id]) return send(res, 409, { error: "That name is taken." });

    db.users[id] = {
      name: String(name).trim(),
      password: hashPassword(password),
      wallet: { coins: 0, owned: [], equipped: null, code: { redeemed: false, active: false } },
      entitlements: [],
      created: Date.now(),
    };
    const token = crypto.randomUUID();
    db.sessions[token] = id;
    save(db);
    return send(res, 200, { token, name: db.users[id].name });
  }

  if (url.pathname === "/api/login" && req.method === "POST") {
    const { name, password } = JSON.parse(await readBody(req));
    const id = String(name ?? "").trim().toLowerCase();
    const user = db.users[id];
    if (!user || !verifyPassword(password ?? "", user.password)) {
      return send(res, 401, { error: "Wrong name or password." });
    }
    const token = crypto.randomUUID();
    db.sessions[token] = id;
    save(db);
    return send(res, 200, { token, name: user.name });
  }

  // ── progress ──
  if (url.pathname === "/api/save") {
    const auth = userFrom(req);
    if (!auth) return send(res, 401, { error: "Sign in first." });

    if (req.method === "GET") {
      return send(res, 200, {
        wallet: auth.user.wallet,
        entitlements: auth.user.entitlements,
      });
    }

    if (req.method === "PUT") {
      const body = JSON.parse(await readBody(req));
      const w = body.wallet ?? {};
      // Coins and owned skins come from the client, which the player controls,
      // so they are advisory. Entitlements never are — those only ever come
      // from a verified payment below.
      auth.user.wallet = {
        coins: Math.max(0, Number(w.coins) || 0),
        owned: Array.isArray(w.owned) ? w.owned.slice(0, 500) : [],
        equipped: typeof w.equipped === "string" ? w.equipped : null,
        code: { redeemed: !!w.code?.redeemed, active: !!w.code?.active },
      };
      save(db);
      return send(res, 200, { ok: true });
    }
  }

  /*
   * What the account owns, and any coins or tokens bought since it last
   * asked — handed over once and zeroed in the same breath, so asking twice
   * cannot pay out one pack twice.
   */
  if (url.pathname === "/api/claim" && req.method === "POST") {
    const auth = userFrom(req);
    if (!auth) return send(res, 401, { error: "Sign in first." });
    const credit = { coins: auth.user.coins ?? 0, tokens: auth.user.tokens ?? 0 };
    auth.user.coins = 0;
    auth.user.tokens = 0;
    save(db);
    return send(res, 200, { entitlements: auth.user.entitlements, credit });
  }

  // ── checkout ──
  if (url.pathname === "/api/checkout" && req.method === "POST") {
    const auth = userFrom(req);
    if (!auth) return send(res, 401, { error: "Sign in first." });
    const blocked = notSellable();
    if (blocked) return send(res, 501, { error: blocked });

    const { item, skinId } = JSON.parse(await readBody(req));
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
      db.pending[out.data.id] = { user: auth.name, item, skinId: isSkin ? String(skinId) : "", cents, at: Date.now() };
      save(db);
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
    const raw = await readBody(req);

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

    const event = JSON.parse(raw.toString());
    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      if (s.payment_status === "paid") grantOrder(s.id, String(s.metadata?.user ?? ""), s.metadata?.item, s.metadata?.skinId);
    }
    return send(res, 200, { received: true });
  }

  // ── Paddle's webhook: the same rule, its own signature ──
  if (url.pathname === "/api/webhook/paddle" && req.method === "POST") {
    const raw = await readBody(req);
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

    const event = JSON.parse(raw.toString());
    if (event.event_type === "transaction.paid" || event.event_type === "transaction.completed") {
      const t = event.data ?? {};
      const pend = db.pending[t.id];
      const cd = t.custom_data ?? {};
      // only a transaction this server opened, unchanged, for the same account and item
      const price = t.items?.[0]?.price?.unit_price?.amount;
      const matches =
        pend && cd.user === pend.user && cd.item === pend.item && (price === undefined || Number(price) === pend.cents);
      if (matches && (t.status === "paid" || t.status === "completed")) {
        if (grantOrder(t.id, pend.user, pend.item, pend.skinId)) {
          delete db.pending[t.id];
          save(db);
        }
      } else if (!pend && !db.orders[t.id]) {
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
      storage: STORAGE_IS_PERSISTENT ? `persistent (${DB_FILE})` : "EPHEMERAL - purchases would be lost",
      sellable: notSellable() === null,
      why: notSellable(),
    });
  }

  send(res, 404, { error: "No such endpoint." });
}

http
  .createServer((req, res) => {
    if (req.method === "OPTIONS") return send(res, 204, {});
    const url = new URL(req.url, `http://${req.headers.host}`);
    handle(req, res, url).catch((err) => {
      console.error(err);
      send(res, 500, { error: "Server error." });
    });
  })
  .listen(PORT, () => {
    console.log(`Zombie Attack server on http://localhost:${PORT}`);
    console.log(`payments: ${PROVIDER === "paddle" ? `paddle (${PADDLE_ENV})` : "stripe"} — ${notSellable() ?? "ready to sell"}`);
  });
