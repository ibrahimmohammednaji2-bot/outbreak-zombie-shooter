/*
 * Signing in with Google or Apple.
 *
 * Both are wired up for real — the code below is the actual flow, not a
 * placeholder — but neither can work until an id is filled in just below,
 * because an OAuth client is registered to a person and a domain and cannot be
 * invented here. Until then `configured()` is false and the buttons say
 * exactly what is missing rather than pretending to sign anybody in.
 *
 * WHAT THIS IS AND IS NOT
 *
 * Google's token is read in the browser to get your address. That identifies
 * you to your own browser, which is all this game needs — it is NOT
 * authentication. The signature is never checked, so anyone who can open the
 * devtools can claim to be anyone. That is fine for a save slot and would be
 * nowhere near enough to put a purchase behind, which is why the master code
 * and real-money items do not touch this.
 *
 * Progress still lives in this browser either way: following you to another
 * device needs a server and a database, and this game is a static page.
 */

/*
 * TO TURN GOOGLE ON
 *   1. console.cloud.google.com → APIs & Services → Credentials
 *   2. Create credentials → OAuth client ID → Web application
 *   3. Authorised JavaScript origins: the site's own origin, e.g.
 *        https://ibrahimmohammednaji2-bot.github.io
 *      and http://localhost:5175 while developing
 *   4. Paste the client id here. It is not a secret; it ships in the page.
 */
const GOOGLE_CLIENT_ID = "";

/*
 * TO TURN APPLE ON — this one costs money
 *   Sign in with Apple needs a paid Apple Developer account, a Services ID
 *   and a domain Apple has verified. Paste the Services ID here once you have
 *   one, and set the return URL to this site.
 */
const APPLE_CLIENT_ID = "";
const APPLE_REDIRECT = "";

export const googleConfigured = () => GOOGLE_CLIENT_ID.length > 0;
export const appleConfigured = () => APPLE_CLIENT_ID.length > 0 && APPLE_REDIRECT.length > 0;

/** What a provider still needs, in a sentence, or null when it is ready. */
export function missingFor(provider) {
  if (provider === "google") {
    return googleConfigured()
      ? null
      : "Google sign-in needs an OAuth client ID from the Google Cloud console, " +
          "with this site listed as an authorised origin. Add it in src/sso.js.";
  }
  return appleConfigured()
    ? null
    : "Apple sign-in needs a paid Apple Developer account, a Services ID and a " +
        "domain Apple has verified. Add those in src/sso.js.";
}

/* ── loading their scripts, once each ─────────────────────────── */

const loaded = new Map();

function loadScript(key, src) {
  if (loaded.has(key)) return loaded.get(key);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error("offline"));
    document.head.appendChild(s);
  });
  loaded.set(key, p);
  return p;
}

/*
 * The middle part of a JWT, which is plain base64url JSON. Reading it is not
 * verifying it — see the note at the top of this file.
 */
function readClaims(jwt) {
  const body = jwt.split(".")[1];
  const padded = body.replace(/-/g, "+").replace(/_/g, "/");
  const text = atob(padded);
  // the address may be non-ASCII, so decode it as UTF-8 rather than latin-1
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/* ── Google ───────────────────────────────────────────────────── */

export async function signInWithGoogle() {
  if (!googleConfigured()) throw new Error("not-configured");
  await loadScript("google", "https://accounts.google.com/gsi/client");
  const gid = window.google?.accounts?.id;
  if (!gid) throw new Error("offline");

  return new Promise((resolve, reject) => {
    gid.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (res) => {
        try {
          const c = readClaims(res.credential);
          resolve({ provider: "google", id: c.sub, email: c.email, name: c.name || c.email });
        } catch {
          reject(new Error("bad-token"));
        }
      },
    });
    /*
     * The One Tap prompt declines to show for all sorts of ordinary reasons —
     * a previous dismissal, a blocked third-party cookie — and if that is not
     * caught the promise simply never settles and the button sits there
     * spinning for ever.
     */
    gid.prompt((n) => {
      if (n?.isNotDisplayed?.() || n?.isSkippedMoment?.()) reject(new Error("dismissed"));
    });
  });
}

/* ── Apple ────────────────────────────────────────────────────── */

export async function signInWithApple() {
  if (!appleConfigured()) throw new Error("not-configured");
  await loadScript(
    "apple",
    "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js",
  );
  const auth = window.AppleID?.auth;
  if (!auth) throw new Error("offline");

  auth.init({
    clientId: APPLE_CLIENT_ID,
    scope: "name email",
    redirectURI: APPLE_REDIRECT,
    usePopup: true,
  });

  const res = await auth.signIn();
  const token = res?.authorization?.id_token;
  if (!token) throw new Error("bad-token");
  const c = readClaims(token);
  /*
   * Apple hands over the name once, on the very first sign-in, and never
   * again — so the address is the only thing that can be relied on to label
   * the save slot on every later visit.
   */
  const name = res.user?.name
    ? [res.user.name.firstName, res.user.name.lastName].filter(Boolean).join(" ")
    : null;
  return { provider: "apple", id: c.sub, email: c.email ?? "", name: name || c.email || "Apple user" };
}

/** A tidy label for a save slot, from whatever the provider gave back. */
export const slotNameFor = (acct) => (acct.email || acct.name || acct.id).slice(0, 40);
