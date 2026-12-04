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
