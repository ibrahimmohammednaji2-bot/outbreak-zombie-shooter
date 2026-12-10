/*
 * Where a feature keeps what a player has done — missions, medals, records.
 *
 * One small JSON object per player, under `za:feat:<name>` for a profile and
 * `za:feat` for a guest, beside the wallet, the shop and the bank. It is part
 * of the player's progress (account.js collectProgress/applyProgress), so it
 * goes up with an online account and comes back down on another device, and
 * removing a profile removes it.
 *
 * Each feature owns one key in that object and nothing else in it. Values
 * must be plain JSON, and small: the whole progress has a 200 KB limit.
 */
import { account } from "./account.js";

export const featureKey = (name = account.name) => (name ? `za:feat:${name.trim().toLowerCase()}` : "za:feat");

function readAll() {
  try {
    const all = JSON.parse(localStorage.getItem(featureKey()) ?? "{}");
    return all && typeof all === "object" && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

/** What this feature saved for the current player, or `fallback`. */
export function readFeature(id, fallback = null) {
  const v = readAll()[id];
  return v === undefined ? fallback : structuredClone(v);
}

/** Save this feature's state for the current player. */
export function writeFeature(id, value) {
  try {
    const all = readAll();
    all[id] = value;
    localStorage.setItem(featureKey(), JSON.stringify(all));
  } catch {
    /* storage refused (private mode, full): the feature carries on in memory */
  }
}
