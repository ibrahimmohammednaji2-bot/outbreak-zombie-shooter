/*
 * Taking an actual payment.
 *
 * Everything priced in AED in this game routes through here. The browser never
 * says what anything costs — it sends an item id, the server looks the price up
 * in its own table, and the payment company (Paddle, or Stripe) is what
 * decides whether money moved. That order
 * matters: if the page could name a price, a player could ask to be charged one
 * fil, and if the page could say "paid", a player could say it without paying.
 *
 * Nothing here can work until the server is somewhere the internet can reach
 * it, because Stripe has to be able to call the webhook back. Until SERVER is
 * set, `ready()` is false and every button says what is missing instead of
 * pretending to sell something.
 */

import { IN_PLAY_APP } from "./platform.js";

/*
 * WHERE THE SERVER LIVES
 *
 * Empty until it is hosted. Put the public URL here — no trailing slash —
 * once `server/server.js` is running somewhere like Railway, Render or Fly:
 *
 *   const SERVER = "https://zombie-attack.up.railway.app";
 *
 * A tunnel from this PC is fine for a test and not fine for money: the address
 * changes, and Stripe's webhook has to reach the same place every time.
 */
/*
 * Set at build time rather than written in here: the GitHub Pages workflow
 * passes the repository variable PAY_SERVER through as VITE_PAY_SERVER, so
 * switching payments on is a setting in GitHub, not an edit to this file.
 * Empty means no server, and every money button says so.
 */
const SERVER = String(import.meta.env.VITE_PAY_SERVER ?? "").trim().replace(/\/+$/, "");

/** Where the account token is kept once the server has issued one. */
const TOKEN_KEY = "za:token";

export const paymentsConfigured = () => SERVER.length > 0;

export const token = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export function setToken(t) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Signed in to the SERVER — which is not the same as signed in locally. */
export const payReady = () => paymentsConfigured() && token() !== null;

/**
 * Why a purchase cannot happen yet, in a sentence, or null when it can.
 * Separated from the attempt so a button can explain itself before being
 * pressed rather than only after.
 */
export function payBlockedBecause() {
  // Google Play allows only its own billing inside an app, so the Play version sells nothing for money
  if (IN_PLAY_APP) return "The Play Store version has no purchases with money.";
  if (!paymentsConfigured()) {
    return "Payments are not switched on yet — the game needs its server hosted and its address set in src/pay.js.";
  }
  if (!token()) {
    return "Sign in to your game account first — a purchase has to be attached to one.";
  }
  return null;
}

/*
 * Paddle's checkout opens over the game rather than on a page of its own. Its
 * script is only fetched the first time someone actually buys something.
 */
let paddleLoading = null;
let paddleToken = null;
function loadPaddle() {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  paddleLoading ??= new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    s.onload = () => ok(window.Paddle);
    s.onerror = () => {
      paddleLoading = null;
      fail(new Error("paddle.js did not load"));
    };
    document.head.appendChild(s);
  });
  return paddleLoading;
}

async function openPaddle({ transactionId, token, environment }) {
  const Paddle = await loadPaddle();
  if (paddleToken !== token) {
    if (environment !== "production") Paddle.Environment.set("sandbox");
    Paddle.Initialize({
      token,
      // a finished checkout is only a reason to go and ask: what was bought
      // still comes from the server, which only hears it from Paddle
      eventCallback: (ev) => {
        if (ev?.name === "checkout.completed") dispatchEvent(new CustomEvent("za:paid"));
      },
    });
    paddleToken = token;
  }
  Paddle.Checkout.open({ transactionId });
}

/**
 * Start a payment. Returns an error string, or null once the checkout is
 * showing — over the game for Paddle, or on Stripe's own page.
 */
export async function startCheckout(item, extra = {}) {
  const blocked = payBlockedBecause();
  if (blocked) return blocked;

  try {
    const r = await fetch(`${SERVER}/api/checkout`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token()}` },
      // the id and nothing else: the price is the server's business
      body: JSON.stringify({ item, ...extra }),
    });
    const out = await r.json();
    if (r.ok && out.paddle) {
      await openPaddle(out.paddle);
      return null;
    }
    if (!r.ok || !out.url) return out.error ?? "The payment could not be started.";
    location.href = out.url;
    return null;
  } catch {
    return "Could not reach the payment server.";
  }
}

/**
 * Stripe sends the player back with ?paid=1. The flag is only a hint to go and
 * ask — it is NOT proof, and nothing is granted from it. What was actually
 * bought arrives from the server, which only learned it from Stripe.
 */
export function returnedFromCheckout() {
  const p = new URLSearchParams(location.search);
  if (!p.has("paid")) return null;
  const paid = p.get("paid") === "1";
  // tidy the address bar so a refresh does not look like a second purchase
  history.replaceState(null, "", location.pathname + location.hash);
  return paid;
}

/** What the account owns according to the server. Never according to us. */
export async function fetchEntitlements() {
  if (!payReady()) return null;
  try {
    const r = await fetch(`${SERVER}/api/save`, {
      headers: { authorization: `Bearer ${token()}` },
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/*
 * Signing in to the server, so a purchase has an account to land on. The game
 * keeps its own profiles on the device; when a server is configured, the same
 * name and password also open (or create) the account there.
 */
export async function connectAccount(name, password) {
  if (!paymentsConfigured()) return null;
  const body = JSON.stringify({ name, password });
  const headers = { "content-type": "application/json" };
  try {
    let r = await fetch(`${SERVER}/api/login`, { method: "POST", headers, body });
    if (r.status === 401) r = await fetch(`${SERVER}/api/signup`, { method: "POST", headers, body });
    const out = await r.json();
    if (r.ok && out.token) {
      setToken(out.token);
      return null;
    }
    return out.error ?? "Could not sign in to the game server.";
  } catch {
    return "Could not reach the game server.";
  }
}

/* ── accounts, for the whole world ─────────────────────────────
 *
 * With the server configured, an account is the server's: one name for one
 * person everywhere, the password checked there, and the progress kept there
 * so it follows you to another device. Without it, the game falls back to the
 * profiles kept on this device (account.js).
 *
 * The server is on Render's free plan, which sleeps after fifteen minutes
 * with nobody playing and takes up to a minute to wake, so these wait that
 * long before giving up.
 */
export const accountsOnline = paymentsConfigured;

/*
 * The same name rules the server keeps, checked here first so a name it would
 * refuse is caught before the wait for a sleeping server. See nameProblem in
 * server/server.js — the two must agree.
 */
export const cleanName = (name) => String(name ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
export function onlineNameProblem(name) {
  const n = cleanName(name);
  if (n.length < 2) return "A name needs at least 2 characters.";
  if (n.length > 64) return "A name can have at most 64 characters.";
  if (!/^[\p{L}\p{M}\p{N} ._@+'-]+$/u.test(n)) return "A name can only use letters, numbers, spaces and . _ - @ + '";
  return null;
}

const WAKE_WAIT = 90_000;
/*
 * A request sent with keepalive is allowed to finish after the page has gone
 * — but browsers refuse one whose body is over 64 KB outright, so a big save
 * goes as an ordinary request, which still usually lands on a tab switch.
 */
const KEEPALIVE_MAX = 60_000;

/**
 * One request to the server. `tok` is the session to send — given explicitly,
 * so a request started for one account can never go out carrying the token
 * of whoever signed in after it. `signal` lets the sign-in panel give up.
 */
async function call(path, { method = "GET", body, tok = null, keepalive = false, signal } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), WAKE_WAIT);
  const giveUp = () => ctl.abort();
  signal?.addEventListener("abort", giveUp);
  const payload = body ? JSON.stringify(body) : undefined;
  try {
    const r = await fetch(`${SERVER}${path}`, {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(tok ? { authorization: `Bearer ${tok}` } : {}),
      },
      body: payload,
      signal: ctl.signal,
      keepalive: keepalive && (payload?.length ?? 0) < KEEPALIVE_MAX,
    });
    const out = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok, ...out };
  } catch {
    if (signal?.aborted) return { status: -1, ok: false, error: "Cancelled." };
    return { status: 0, ok: false, error: "Could not reach the game server. Check the internet and try again." };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", giveUp);
  }
}

/** What went wrong, as a word the sign-in screen can act on. */
const reason = (r) =>
  r.ok
    ? null
    : r.status === 404
      ? "missing"
      : r.status === 401
        ? "wrong"
        : r.status === 409
          ? "taken"
          : r.status === 429
            ? "slow"
            : r.status === 400
              ? "bad"
              : r.status <= 0
                ? "offline"
                : "error";

/*
 * Sign in to the world-wide account: { ok, token, name, progress, rev } or
 * { ok: false, why, error }. The token is handed back, not stored — the game
 * keeps it only if the player is still waiting for this sign-in when it lands.
 */
export async function onlineLogin(name, password, signal) {
  const r = await call("/api/login", { method: "POST", body: { name, password }, signal });
  return { ...r, why: reason(r) };
}

/** Make the account, carrying this device's progress up with it: { ok, token, name, rev }. */
export async function onlineSignup(name, password, progress, signal) {
  const r = await call("/api/signup", { method: "POST", body: { name, password, progress }, signal });
  return { ...r, why: reason(r) };
}

/*
 * Send the save up, built on the server's version `base`. 200 gives the new
 * version; 409 means another device saved in between and hands back its copy
 * (`progress`, `rev`). `keepalive` lets it finish while the page is closing.
 */
export async function pushProgress(progress, base, { keepalive = false, tok = token() } = {}) {
  if (!paymentsConfigured() || !tok) return { ok: false, why: "signedout" };
  const r = await call("/api/progress", { method: "PUT", body: { progress, base }, tok, keepalive });
  return { ...r, why: reason(r) };
}

/** The account's save as the server has it: { ok, progress, rev }. */
export async function pullProgress(tok = token()) {
  if (!paymentsConfigured() || !tok) return { ok: false, why: "signedout" };
  const r = await call("/api/progress", { tok });
  return { ...r, why: reason(r) };
}

/** Delete the account this token belongs to, for good. */
export async function deleteOnlineAccount(tok = token()) {
  if (!paymentsConfigured() || !tok) return { ok: false, why: "signedout" };
  const r = await call("/api/account", { method: "DELETE", tok });
  return { ...r, why: reason(r) };
}

/** Collect what has been bought: the entitlement list and any new coins or tokens. */
export async function claimPurchases() {
  if (!payReady()) return null;
  try {
    const r = await fetch(`${SERVER}/api/claim`, {
      method: "POST",
      headers: { authorization: `Bearer ${token()}` },
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}
