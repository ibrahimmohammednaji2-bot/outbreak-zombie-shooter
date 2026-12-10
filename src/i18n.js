/*
 * English or Arabic.
 *
 * The game writes its text in English, in a great many places — templates,
 * toasts, banners, prompts, labels — and rewriting every one of them to look a
 * key up would be thousands of edits that each could break a screen. So the
 * translation happens on the page instead: everything the game puts on screen
 * passes through here, and in Arabic each piece of English is swapped for its
 * Arabic as it appears. Switching back to English puts the original text back.
 *
 * The table is in i18n-ar.js: whole phrases, and patterns for text built from
 * parts ("NEED {} MORE POINTS"), whose holes are translated too when they hold
 * something the table knows, like a weapon's name. Anything not in the table
 * stays in English rather than showing something wrong.
 *
 * Arabic reads right to left and its letters join, so in Arabic the page gets
 * lang="ar" (style.css turns the wide letter-spacing off, which would pull the
 * letters apart) and the text-heavy screens read right to left.
 */
import { AR_EXACT, AR_PATTERNS } from "./i18n-ar.js";

const KEY = "za:lang";
export const LANGS = [
  { id: "en", name: "English" },
  { id: "ar", name: "العربية" },
];

function readLang() {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "ar" || v === "en") return v;
  } catch {
    /* storage unavailable */
  }
  return "en";
}
export let lang = readLang();

/* ── the table ─────────────────────────────────────────────────── */

const norm = (s) => s.replace(/\s+/g, " ").trim().toUpperCase();
const exact = new Map(Object.entries(AR_EXACT).map(([en, ar]) => [norm(en), ar]));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// the most specific patterns first, so "WAVE {} CLEARED" wins over "WAVE {}"
// "{#}" is a hole for a number only, so "…for {#}s" cannot swallow the next
// sentence the way a free "{}" would ("for 7s and doubles … for 11s")
const compile = ([en, ar]) => {
  const re = en
    .split(/(\{#?\})/)
    .map((p) => (p === "{}" ? "(.*?)" : p === "{#}" ? "([-+]?\\d[\\d.,]*)" : escapeRe(p.replace(/\s+/g, " ")).replace(/ /g, "\\s+")))
    .join("");
  return { re: new RegExp(`^${re}$`, "i"), ar, weight: en.replace(/\{#?\}/g, "").length };
};
const patterns = AR_PATTERNS.map(compile).sort((a, b) => b.weight - a.weight);

/*
 * A feature's own Arabic, kept in the feature's own file rather than in the
 * one big table, so features never edit the same lines. Same rules as
 * i18n-ar.js: exact keys ignore case and spacing; a pattern's "{}" is a hole.
 * Call it when the module loads, before anything it draws is on screen.
 */
export function addArabic(exactTable = {}, patternTable = []) {
  for (const [en, ar] of Object.entries(exactTable)) exact.set(norm(en), ar);
  if (patternTable.length) {
    patterns.push(...patternTable.map(compile));
    patterns.sort((a, b) => b.weight - a.weight);
  }
  memo.clear();
}

// The HUD rewrites the same few strings many times a second, and an unknown
// line full of commas and "and"s is worth a dozen milliseconds of searching,
// so every answer is kept (the cache is dropped when it grows large)
const memo = new Map();

/** Arabic for a piece of English, or null when the table does not know it. */
export function translate(text, depth = 0) {
  const s = text.replace(/\s+/g, " ").trim();
  if (!s || !/[A-Za-z]/.test(s)) return null;
  const hit = exact.get(s.toUpperCase());
  if (hit !== undefined) return hit;
  if (depth > 5) return null;
  const key = `${depth} ${s}`;
  if (memo.has(key)) return memo.get(key);
  if (memo.size > 20000) memo.clear();
  const out = search(s, depth);
  memo.set(key, out);
  return out;
}

function search(s, depth) {
  for (const p of patterns) {
    const m = p.re.exec(s);
    if (!m) continue;
    const holes = m.slice(1).map((g) => translate(g, depth + 1));
    let next = 0;
    // {} takes the holes in order; {1}, {2}… pick one, for Arabic word order
    return p.ar.replace(/\{(\d?)\}/g, (_, d) => {
      const i = d ? Number(d) : ++next;
      return holes[i - 1] ?? m[i] ?? "";
    });
  }
  /*
   * A line of parts first — "Z: fires 7 beams in a fan, 12× each · nothing
   * can hurt you for 4 seconds" — before any comma inside one of the parts is
   * taken for a list and cuts the line in the wrong place.
   */
  if (s.includes(" · ")) {
    const pieces = s.split(" · ");
    const out = pieces.map((p) => translate(p, depth + 1));
    if (out.some((x) => x !== null)) return pieces.map((p, i) => out[i] ?? p).join(" · ");
  }
  // a list: "a, b and c" — every part must be known, or it is not this. A part
  // may hold a comma of its own ("kills every zombie on the map, for 400
  // points"), so neighbouring pieces are tried joined back together as well
  const parts = s.split(", ");
  if (parts.length > 1 && parts.length <= 8) {
    const list = (from) => {
      if (from === parts.length) return [];
      for (let to = parts.length; to > from; to--) {
        if (from === 0 && to === parts.length) continue; // that is s itself
        const t = translate(parts.slice(from, to).join(", "), depth + 1);
        const rest = t === null ? null : list(to);
        if (rest) return [t, ...rest];
      }
      return null;
    };
    const out = list(0);
    if (out) return out.join("، ");
  }
  // "a and b", both known. Each "and" is tried in turn, because a part can hold
  // one of its own: "no spread and no recoil for 7s and fills every gun"
  for (const m of s.matchAll(/\s+and\s+/gi)) {
    const a = translate(s.slice(0, m.index), depth + 1);
    if (a === null) continue;
    const b = translate(s.slice(m.index + m[0].length), depth + 1);
    if (b !== null) return `${a} و${b}`;
  }
  // a full stop or a trailing dash in the way: "COMMON —", "…for 6s."
  const tail = /^(.*?[^\s—:·.!?])([\s—:·.!?]+)$/.exec(s);
  if (tail) {
    const t = translate(tail[1], depth + 1);
    if (t !== null) return t + tail[2];
  }
  // a number in front of a name: "1 Pistol"
  const lead = /^([\d.,:+×x%-]+\s+)(.+)$/.exec(s);
  if (lead) {
    const t = translate(lead[2], depth + 1);
    if (t !== null) return lead[1] + t;
  }
  // a line made of parts — "Zombies · Forest · NORMAL" — goes part by part
  for (const sep of [" · ", " — "]) {
    if (!s.includes(sep)) continue;
    const pieces = s.split(sep);
    const out = pieces.map((p) => translate(p, depth + 1));
    if (out.some((x) => x !== null)) return pieces.map((p, i) => out[i] ?? p).join(sep);
  }
  return null;
}

/* ── the page ──────────────────────────────────────────────────── */

const original = new WeakMap(); // text node → the English it held
const written = new WeakMap(); // text node → the Arabic this wrote into it
const ATTRS = ["placeholder", "title", "aria-label"];
// never translated: what people type, and anything marked as a name or a code
const skip = (el) => !el || el.closest("script, style, textarea, input, [data-no-tr], [contenteditable]");

function doText(node) {
  const v = node.nodeValue;
  if (written.get(node) === v) return; // our own write coming back round
  if (!/[A-Za-z]/.test(v) || skip(node.parentElement)) return;
  const out = translate(v);
  original.set(node, v);
  if (out === null) return;
  const nv = v.match(/^\s*/)[0] + out + v.match(/\s*$/)[0];
  written.set(node, nv);
  node.nodeValue = nv;
}

function doAttrs(el) {
  // an input's hint is translated; what is typed in it never is
  if (!el || el.closest("[data-no-tr]")) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v || el.getAttribute(`data-tr-${a}`) === v) continue;
    const out = translate(v);
    if (out === null) continue;
    el.setAttribute(`data-en-${a}`, v);
    el.setAttribute(`data-tr-${a}`, out);
    el.setAttribute(a, out);
  }
}

function doTree(root) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  doAttrs(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n);
    else doAttrs(n);
  }
}

let titleEn = null;
const observer = new MutationObserver((records) => {
  for (const r of records) {
    if (r.type === "characterData") doText(r.target);
    else if (r.type === "attributes") doAttrs(r.target);
    else for (const n of r.addedNodes) doTree(n);
  }
});

function toArabic() {
  document.documentElement.lang = "ar";
  doTree(document.body);
  titleEn ??= document.title;
  document.title = translate(titleEn) ?? titleEn;
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

function toEnglish() {
  observer.disconnect();
  document.documentElement.lang = "en";
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (original.has(n) && written.get(n) === n.nodeValue) n.nodeValue = original.get(n);
  }
  for (const a of ATTRS) {
    for (const el of document.querySelectorAll(`[data-en-${a}]`)) {
      if (el.getAttribute(a) === el.getAttribute(`data-tr-${a}`)) el.setAttribute(a, el.getAttribute(`data-en-${a}`));
      el.removeAttribute(`data-en-${a}`);
      el.removeAttribute(`data-tr-${a}`);
    }
  }
  if (titleEn) document.title = titleEn;
}

/** Switch language, now and for next time. */
export function setLang(next) {
  next = next === "ar" ? "ar" : "en";
  if (next === lang && document.documentElement.lang === next) return;
  lang = next;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* storage refused: it lasts until the page closes */
  }
  if (lang === "ar") toArabic();
  else toEnglish();
}

/** Called once the page is built: picks up the saved choice. */
export function startI18n() {
  if (lang === "ar") toArabic();
}
