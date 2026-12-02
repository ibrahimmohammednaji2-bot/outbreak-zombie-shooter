/*
 * Local profiles.
 *
 * There is no server behind this game, so an account is a named save slot in
 * this browser rather than a real login. Signed in, progress is written to
 * that slot and survives closing the tab. Signed out, you are a guest and
 * nothing is written at all — the run is lost when the page goes.
 *
 * Real accounts that follow you between devices need a backend with auth and
 * a database. This is deliberately not pretending to be that.
 */

const LAST_KEY = "outbreak:lastUser";
const PROFILE_LIST = "outbreak:profiles";
const saveKey = (name) => `outbreak:save:${name.trim().toLowerCase()}`;

export const account = { name: null }; // null means guest

export const signedIn = () => account.name !== null;

function readList() {
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE_LIST) ?? "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export const profiles = () => readList();

function rememberProfile(name) {
  const list = readList();
  if (!list.some((n) => n.toLowerCase() === name.toLowerCase())) list.push(name);
  try {
    localStorage.setItem(PROFILE_LIST, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}

export function readSave() {
  if (!signedIn()) return null;
  try {
    return JSON.parse(localStorage.getItem(saveKey(account.name)) ?? "null");
  } catch {
    return null;
  }
}

export function writeSave(data) {
  if (!signedIn()) return false; // guests are never written to disk
  try {
    localStorage.setItem(saveKey(account.name), JSON.stringify(data));
    localStorage.setItem(LAST_KEY, account.name);
    return true;
  } catch {
    return false;
  }
}

/** True if this name already has a save. */
export function profileExists(name) {
  try {
    return localStorage.getItem(saveKey(name)) !== null;
  } catch {
    return false;
  }
}

/** Sign the last used profile back in, so returning players stay signed in. */
export function restoreLast() {
  try {
    const name = localStorage.getItem(LAST_KEY);
    if (name) account.name = name;
  } catch {
    /* storage unavailable */
  }
  return account.name;
}

/*
 * 18 was plenty when this only took a nickname. It is not enough for an
 * address: "someone.with.a.long.name@example.com" would be cut to
 * "someone.with.a.lon", and any two addresses sharing their first eighteen
 * characters would then be handed the same save slot and overwrite each
 * other. 64 covers any address anyone actually has.
 */
/* ── passwords ───────────────────────────────────────────────── */

/*
 * A password on a save slot.
 *
 * WHAT THIS DOES: stops somebody else sitting at this browser from typing
 * your address and walking into your coins, skins and weapons.
 *
 * WHAT IT DOES NOT DO: protect anything from someone who wants in. The hash
 * lives in this browser's localStorage next to the save it guards — anyone who
 * opens the devtools can replace it, or skip it and read the save directly.
 * Real protection needs a server that holds the hash and refuses to hand the
 * save over, and this game is a static page with no server behind it.
 *
 * So it is salted and hashed rather than stored in the clear — not because
 * that makes it secure here, but because people reuse passwords, and writing
 * somebody's real password into a text file on their disk would be a worse
 * thing to do than not asking for one at all.
 */
const passKey = (name) => `outbreak:pass:${name.trim().toLowerCase()}`;

const bytesToHex = (buf) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hashWith(salt, password) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bytesToHex(digest);
}

/** Is this profile locked? */
export function hasPassword(name) {
  try {
    return localStorage.getItem(passKey(name)) !== null;
  } catch {
    return false;
  }
}

export async function setPassword(name, password) {
  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await hashWith(salt, password);
  try {
    localStorage.setItem(passKey(name), JSON.stringify({ salt, hash }));
    return true;
  } catch {
    return false;
  }
}

/** True if `password` opens `name`. An unlocked profile opens to anything. */
export async function checkPassword(name, password) {
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(passKey(name)) ?? "null");
  } catch {
    stored = null;
  }
  if (!stored?.salt || !stored?.hash) return true;
  const got = await hashWith(stored.salt, password);
  /*
   * Compared character by character over the whole string rather than with
   * ===, which stops as soon as two differ. That timing difference is a real
   * way to learn a hash one character at a time; it costs nothing to not
   * leave it lying around, even somewhere it could not be used.
   */
  if (got.length !== stored.hash.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ stored.hash.charCodeAt(i);
  return diff === 0;
}

/** The shortest password this will accept. */
export const MIN_PASSWORD = 4;

export function signIn(name) {
  const clean = name.trim().slice(0, 64);
  if (!clean) return false;
  account.name = clean;
  rememberProfile(clean);
  return true;
}

/*
 * Remove a profile and everything belonging to it.
 *
 * Three keys, and missing one would be worse than missing all three: leave the
 * password behind and a new profile with that address is locked by a password
 * nobody set; leave the save behind and "deleting" it only hid it from the
 * list. Signing out of it too, if it is the one in use, so the game is not
 * left pointing at a save that no longer exists.
 */
export function deleteProfile(name) {
  const clean = name.trim();
  if (!clean) return false;
  const same = (a) => a.trim().toLowerCase() === clean.toLowerCase();
  try {
    localStorage.removeItem(saveKey(clean));
    localStorage.removeItem(passKey(clean));
    // and everything else kept under the name: tokens, VIP and the coin road,
    // the bank, the starter guns — or making the name again brings them back
    const lower = clean.toLowerCase();
    for (const prefix of ["za:shop:", "za:bank:", "za:starter:"]) localStorage.removeItem(prefix + lower);
    localStorage.setItem(PROFILE_LIST, JSON.stringify(readList().filter((n) => !same(n))));
    const last = localStorage.getItem(LAST_KEY);
    if (last && same(last)) localStorage.removeItem(LAST_KEY);
  } catch {
    return false;
  }
  if (account.name && same(account.name)) account.name = null;
  return true;
}

export function signOut() {
  account.name = null;
  try {
    localStorage.removeItem(LAST_KEY);
  } catch {
    /* storage unavailable */
  }
}
