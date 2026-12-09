/*
 * Where the game is running: the website, or the Android app from Google Play.
 *
 * The Play app is a Trusted Web Activity — Chrome showing this same website
 * full screen — and it opens it at `?source=play` (twa-manifest.json in
 * android/). Android also hands it an `android-app://` referrer. Either is
 * enough, and the answer is kept for the session so a reload inside the app
 * still knows.
 *
 * It matters for one thing: Google Play allows only its own billing for
 * anything bought inside an app, so the Play version sells nothing for money.
 */
const KEY = "za:play-app";

function detect() {
  try {
    const source = new URLSearchParams(location.search).get("source");
    if (source === "play" || document.referrer.startsWith("android-app://io.github.ibrahimmohammednaji2bot.zombieattack")) {
      sessionStorage.setItem(KEY, "1");
      return true;
    }
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false; // no storage: the website it is
  }
}

export const IN_PLAY_APP = detect();
