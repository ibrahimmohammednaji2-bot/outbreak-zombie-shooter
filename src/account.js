/*
 * Profiles on this device.
 *
 * A profile is a named save slot in this browser. Signed in, progress is
 * written to that slot and survives closing the tab. Signed out, you are a
 * guest and nothing is written at all — the run is lost when the page goes.
 *
 * With the game's server switched on (src/pay.js), a profile is also the
 * device's copy of a world-wide account: collectProgress/applyProgress move
 * the whole save to and from the server, and syncState remembers which of the
 * server's versions this device last agreed with. Without it, this file is
 * the whole of what an account is.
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
  /*
   * Remembered now, not on the first save: an account opened on a new device
   * that then closes before anything changes would otherwise come back signed
   * out, with its token left behind for a guest.
   */
  try {
    localStorage.setItem(LAST_KEY, clean);
  } catch {
    /* storage unavailable */
  }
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
    for (const prefix of ["za:shop:", "za:bank:", "za:starter:", "za:feat:", "za:backup:", SYNC_PREFIX]) localStorage.removeItem(prefix + lower);
    localStorage.setItem(PROFILE_LIST, JSON.stringify(readList().filter((n) => !same(n))));
    const last = localStorage.getItem(LAST_KEY);
    if (last && same(last)) localStorage.removeItem(LAST_KEY);
  } catch {
    return false;
  }
  if (account.name && same(account.name)) account.name = null;
  return true;
}

/*
 * Everything that is one player's progress, as a single string: the wallet's
 * save and the three others kept beside it under the same name. This is what
 * goes up to the world-wide account and comes back down on another device.
 */
const progressKeys = (name) => {
  const lower = name.trim().toLowerCase();
  // za:feat:<name> is src/feature-store.js: missions, medals and the like
  return [saveKey(name), `za:shop:${lower}`, `za:bank:${lower}`, `za:starter:${lower}`, `za:feat:${lower}`];
};
const KEY_PART = ["save", "shop", "bank", "starter", "feat"];

export function collectProgress(name) {
  const out = { v: 1 };
  try {
    progressKeys(name).forEach((k, i) => {
      const raw = localStorage.getItem(k);
      if (raw !== null) out[KEY_PART[i]] = raw;
    });
  } catch {
    /* storage unavailable */
  }
  return JSON.stringify(out);
}

/*
 * Lay a downloaded save onto this device, under that name — all of it, and
 * only it. A part the account does not have is removed here too: leaving it
 * would mix whatever this device once kept under the same name into the
 * account, and the next save would carry the mix up to every device.
 */
export function applyProgress(name, progress) {
  let data;
  try {
    data = JSON.parse(progress);
  } catch {
    return false;
  }
  if (!data || data.v !== 1) return false;
  try {
    progressKeys(name).forEach((k, i) => {
      const raw = data[KEY_PART[i]];
      if (typeof raw === "string") localStorage.setItem(k, raw);
      else localStorage.removeItem(k);
    });
    rememberProfile(name);
  } catch {
    return false;
  }
  return true;
}

/*
 * A profile of the same name that was on this device before the account came
 * down onto it — maybe the same person's, maybe a sibling's on a shared iPad.
 * One copy is put aside under its own key rather than lost without trace.
 */
export function backupProfile(name) {
  try {
    localStorage.setItem(`za:backup:${name.trim().toLowerCase()}`, collectProgress(name));
  } catch {
    /* storage full or unavailable: nothing to be done */
  }
}

/*
 * What this device last agreed with the world-wide account: the server's
 * version number (`rev`) and the exact save that version held (`copy`). A save
 * that still equals `copy` has nothing new to send; one that differs has. A
 * device that has never synced this name has rev -1.
 */
const SYNC_PREFIX = "za:sync:";
export function syncState(name) {
  try {
    const s = JSON.parse(localStorage.getItem(SYNC_PREFIX + name.trim().toLowerCase()) ?? "null");
    if (s && Number.isInteger(s.rev)) return { rev: s.rev, copy: typeof s.copy === "string" ? s.copy : null };
  } catch {
    /* unreadable: as if never synced */
  }
  return { rev: -1, copy: null };
}
export function setSyncState(name, state) {
  try {
    localStorage.setItem(SYNC_PREFIX + name.trim().toLowerCase(), JSON.stringify(state));
  } catch {
    /* storage unavailable */
  }
}

/** Seconds ever played in a save, from its shop record — how two copies of one account are told apart. */
export function playedIn(progress) {
  try {
    const shop = JSON.parse(JSON.parse(progress).shop ?? "{}");
    return Number(shop.lifeSecs) || 0;
  } catch {
    return 0;
  }
}

export function signOut() {
  account.name = null;
  try {
    localStorage.removeItem(LAST_KEY);
  } catch {
    /* storage unavailable */
  }
}
