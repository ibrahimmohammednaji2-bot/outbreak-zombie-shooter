/*
 * The offer of the day, and what it does to a price.
 *
 * Shared, word for word, by the shop in the browser and the payment server —
 * which is the only way the price the shop shows can be the price Stripe is
 * asked to charge. It imports nothing and touches no browser API, so Node can
 * load it as it is.
 *
 * The day is the UTC date, so it turns over at the same instant for every
 * player and for the server.
 */

export const OFFERS = [
  { id: "cut10", kind: "cut", pct: 10, weight: 46, name: "10% off", detail: "Everything in the shop, today only." },
  { id: "cut25", kind: "cut", pct: 25, weight: 30, name: "25% off", detail: "Everything in the shop, today only." },
  { id: "cut50", kind: "cut", pct: 50, weight: 6, name: "Half price", detail: "Everything in the shop. This does not come round often." },
  { id: "named", kind: "named", weight: 10, name: "One skin, one price", detail: "Today's skin, and only today's." },
  { id: "bogo", kind: "bogo", weight: 8, name: "Buy one, get one", detail: "Buy a skin and one a rung below it comes with it." },
];

export const today = () => new Date().toISOString().slice(0, 10);

/** Money to the fil, never more: 15 AED at 10% off is 13.5, not 13 and not 13.50000001. */
export const toMoney = (n) => Math.round(n * 100) / 100;

/*
 * The day's offer, weighted — a straight modulo over the list would make half
 * price as common as ten percent off, and half price is meant to be a day you
 * remember.
 */
export function offerOfTheDay(d = today()) {
  let sum = 0;
  for (let i = 0; i < d.length; i++) sum += d.charCodeAt(i) * (i + 7);
  const total = OFFERS.reduce((n, o) => n + o.weight, 0);
  let r = sum % total;
  for (const o of OFFERS) {
    r -= o.weight;
    if (r < 0) return o;
  }
  return OFFERS[0];
}

/** Which skin today's named deal is on, chosen the same stable way. */
export function namedDealIndex(count, d = today()) {
  let sum = 0;
  for (let i = 0; i < d.length; i++) sum += d.charCodeAt(i) * (i + 3);
  return sum % Math.max(1, count);
}

/**
 * What a real-money item costs today, in AED. A percentage day takes its cut
 * off everything sold for money; the named deal and buy-one-get-one are skin
 * deals on coin skins and leave money prices alone.
 */
export function aedToday(aed, d = today()) {
  const offer = offerOfTheDay(d);
  if (offer.kind !== "cut") return toMoney(aed);
  return toMoney(aed * (1 - offer.pct / 100));
}

/** The same cut for a coin price. Coins are whole, and a discount never rounds up. */
export function coinsToday(coins, d = today()) {
  const offer = offerOfTheDay(d);
  if (offer.kind !== "cut") return coins;
  return Math.max(1, Math.floor(coins * (1 - offer.pct / 100)));
}
