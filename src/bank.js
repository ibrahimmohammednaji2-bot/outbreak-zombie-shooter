/*
 * The bank: points that survive dying.
 *
 * Points are gone the moment a run ends. What is in the bank is not, so a good
 * run can pay for the next one's Juggernaut before the first zombie is up. You
 * can only ever take out what you put in — this stores a number, it does not
 * make one.
 */

import { account, signedIn } from "./account.js";

const KEY = "za:bank";
/*
 * Each account banks for itself: switching profile on the same device switches
 * the balance with it. A guest keeps the device's own record. A new account
 * starts at nothing rather than inheriting the device's points, or one bank
 * could be copied into every account made on it.
 */
const keyNow = () => (signedIn() ? `${KEY}:${account.name.trim().toLowerCase()}` : KEY);

/*
 * No ceiling on what can be stored.
 *
 * There was a 200,000 cap here, and it did not refuse a deposit — it took the
 * points and then clamped the total, so anything paid in above the line simply
 * vanished, and the toast cheerfully reported the clamped figure as though
 * nothing had gone. That was survivable when a good run was a few thousand
 * points; it is not now that a run can start on wave 10,000 with five million.
 *
 * What is left is not a game limit but an arithmetic one. Past
 * Number.MAX_SAFE_INTEGER a JavaScript number stops being able to count by
 * ones: the balance would silently stop responding to deposits, which is the
 * same disappearing-points bug wearing a different hat. Nine quadrillion is
 * not a ceiling anybody will meet — it is the point where the number would
 * stop being true.
 */
const CAP = Number.MAX_SAFE_INTEGER;

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(keyNow()) ?? "{}");
    const points = Number(raw.points);
    return { points: Number.isFinite(points) ? Math.max(0, Math.min(CAP, Math.round(points))) : 0 };
  } catch {
    return { points: 0 };
  }
}

export const bank = read();

export function saveBank() {
  bank.points = Math.max(0, Math.min(CAP, Math.round(bank.points)));
  try {
    localStorage.setItem(keyNow(), JSON.stringify(bank));
  } catch {
    /* private browsing */
  }
}

/** Swap in the balance of whoever is signed in now. */
export function reloadBank() {
  Object.assign(bank, read());
}

export function clearBank() {
  bank.points = 0;
  saveBank();
}
