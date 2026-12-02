/*
 * What Stripe says was bought, laid onto this device.
 *
 * The browser never grants itself anything paid for. The server learns of a
 * purchase only from Stripe's signed webhook; this asks the server what the
 * account owns and copies that into the local save. Entitlements are a list,
 * so applying them twice changes nothing. Coins and tokens bought are a
 * balance the server hands over once — `/api/claim` zeroes it as it answers —
 * so a refresh cannot pay out a pack twice.
 */

import { wallet, saveWallet, earnCoins } from "./skins.js";
import { shop, saveShop } from "./shop.js";
import { starter, saveStarter } from "./starter.js";

/** Lay a server answer — `{ entitlements, credit }` — onto the local save. Returns what was new. */
export function applyPurchases(data) {
  const got = [];
  if (!data) return got;
  for (const e of Array.isArray(data.entitlements) ? data.entitlements : []) {
    const [kind, id] = String(e).split(":");
    if (kind === "skin" && id && !wallet.owned.includes(id)) {
      wallet.owned.push(id);
      got.push(e);
    } else if (kind === "tokens" && id === "unlimited" && !shop.unlimited) {
      shop.unlimited = true;
      got.push(e);
    } else if (kind === "gun" && id && !starter.owned.includes(id)) {
      starter.owned.push(id);
      got.push(e);
    } else if (kind === "upgrade" && !starter.upgraded) {
      starter.upgraded = true;
      got.push(e);
    } else if (kind === "slots" && Number(id) > starter.slots) {
      starter.slots = Number(id);
      got.push(e);
    } else if (kind === "vip" && id && !shop.vip.includes(id)) {
      shop.vip.push(id);
      got.push(e);
    }
  }
  const coins = Math.max(0, Math.floor(Number(data.credit?.coins) || 0));
  const tokens = Math.max(0, Math.floor(Number(data.credit?.tokens) || 0));
  if (coins) {
    earnCoins(coins);
    got.push(`coins:${coins}`);
  }
  if (tokens) {
    shop.tokens += tokens;
    got.push(`tokens:${tokens}`);
  }
  if (got.length) {
    saveWallet();
    saveShop();
    saveStarter();
  }
  return got;
}
