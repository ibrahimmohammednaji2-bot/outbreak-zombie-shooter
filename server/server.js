/*
 * Zombie Attack — game server.
 *
 * Deliberately dependency-free: Node's own http, crypto and fetch are enough.
 * Run it with `node server/server.js`.
 *
 * What it is for:
 *   • real accounts, so progress lives on the server rather than in a browser
 *   • entitlements, so a paid skin cannot be granted by editing the page
 *   • checkout + webhook, so money is confirmed by Stripe and not by the client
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
  upgrade: { fils: 10000, name: "Start upgraded", grant: { entitlement: "upgrade" } },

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
 * that rarity. Ids are "<rarity>-<0..19>", made in src/skins.js. Without this
 * an OP skin could be had at the Special price by sending its id.
 */
const SKIN_ID = /^(special|op)-([0-9]{1,2})$/;
function validSkinFor(item, skinId) {
  const m = SKIN_ID.exec(String(skinId ?? ""));
  return !!m && m[1] === item && Number(m[2]) < 20;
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
    return { users: {}, sessions: {}, orders: {} };
  }
}

function save(db) {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE); // atomic, so a crash cannot half-write it
}

let db = load();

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
    if (!STRIPE_SECRET) {
      return send(res, 501, {
        error: "No payment key configured on the server yet.",
      });
    }
    // a payment that can never be confirmed is a payment that can never be
    // granted: without the webhook secret, do not take the money
    if (!STRIPE_WEBHOOK_SECRET) {
      return send(res, 501, {
        error: "The Stripe webhook signing secret is not configured, so a payment could not be confirmed.",
      });
    }
    /*
     * Refusing to sell rather than selling something we might lose the record
     * of. Without a mounted volume this container's disk is wiped on the next
     * deploy, taking every purchase with it.
     */
    if (!STORAGE_IS_PERSISTENT) {
      return send(res, 501, {
        error:
          "This server has no permanent storage, so a purchase could be lost. " +
          "Mount a volume and set DATA_FILE before taking payments.",
      });
    }

    const { item, skinId } = JSON.parse(await readBody(req));
    const entry = CATALOGUE[item];
    if (!entry) return send(res, 400, { error: "That is not for sale." });
    if ((item === "special" || item === "op") && !validSkinFor(item, skinId)) {
      return send(res, 400, { error: "That skin is not sold at that price." });
    }
    const needs = prerequisite(item);
    if (needs && !auth.user.entitlements.includes(needs)) {
      return send(res, 400, { error: "Buy the tier below this one first." });
    }
    if (entry.grant.entitlement && auth.user.entitlements.includes(entry.grant.entitlement) && !(item === "special" || item === "op")) {
      return send(res, 400, { error: "You already own that." });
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
      "metadata[skinId]": item === "special" || item === "op" ? String(skinId) : "",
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
      const id = String(s.metadata?.user ?? "");
      const user = db.users[id];
      const entry = CATALOGUE[s.metadata?.item];
      /*
       * `!db.orders[s.id]` is the whole of the duplicate protection, and it
       * matters more now that coins are on the list: Stripe retries a webhook
       * it did not get a 200 from, and without this a retry would top the
       * purse up twice for one payment.
       */
      if (user && entry && s.payment_status === "paid" && !db.orders[s.id]) {
        db.orders[s.id] = { user: id, item: s.metadata.item, at: Date.now() };

        if (entry.grant.coins) {
          user.coins = (user.coins ?? 0) + entry.grant.coins;
        }
        if (entry.grant.tokens) {
          user.tokens = (user.tokens ?? 0) + entry.grant.tokens;
        }
        if (entry.grant.entitlement) {
          /*
           * A skin is sold by rarity, so the thing granted is the particular
           * skin that was being looked at, not the rarity itself. Everything
           * else grants the id in the table.
           */
          const isSkin = s.metadata.item === "special" || s.metadata.item === "op";
          // checked again here: the metadata came back from Stripe, but it was
          // written by the checkout request, and a skin must match its rarity
          if (isSkin && !validSkinFor(s.metadata.item, s.metadata.skinId)) {
            console.warn(`order ${s.id}: skin ${s.metadata.skinId} does not match ${s.metadata.item}`);
            save(db);
            return send(res, 200, { received: true });
          }
          const owned = isSkin ? `skin:${s.metadata.skinId}` : entry.grant.entitlement;
          if (!user.entitlements.includes(owned)) user.entitlements.push(owned);
        }

        save(db);
        console.log(`granted ${entry.name} to ${id}`);
      }
    }
    return send(res, 200, { received: true });
  }

  if (url.pathname === "/api/health") {
    return send(res, 200, {
      ok: true,
      users: Object.keys(db.users).length,
      payments: STRIPE_SECRET ? "configured" : "not configured",
      webhook: STRIPE_WEBHOOK_SECRET ? "configured" : "not configured - nothing can be granted",
      storage: STORAGE_IS_PERSISTENT ? `persistent (${DB_FILE})` : "EPHEMERAL - purchases would be lost",
      sellable: Boolean(STRIPE_SECRET && STRIPE_WEBHOOK_SECRET && STORAGE_IS_PERSISTENT),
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
    console.log(`payments: ${STRIPE_SECRET ? "configured" : "NOT configured"}`);
  });
