/*
 * What happens in a fight, said once, heard by whoever cares.
 *
 * main.js announces the moments that features around it want to know about —
 * a kill, a shot, a wave cleared, a run over — and the features (missions,
 * medals, vibration, the boss bar, …) listen, without main.js having to know
 * they exist. A listener must be quick and must never break the frame: one
 * that throws is reported and skipped.
 *
 * EVENTS (name → what comes with it)
 *   run:start     { mapId, startWave, coached }   a fresh run (START GAME or TRY AGAIN), not a resume
 *   run:end       { wave, kills, mapId, won }     died, or won the whole thing
 *   wave:start    { wave }
 *   wave:clear    { wave }
 *   zombie:kill   { kind, head, knifed, weaponId, wave, mapId }
 *   shot          { weaponId }
 *   player:hurt   { amount, hp, maxHp, by }
 *   points:spent  { amount }                      points went down: a box, a wall gun, a door, a perk…
 *   power         {}                              the skin's E power went off
 *   ability       {}                              the skin's Z ability went off
 *   lobby         {}                              back on the main screen
 *   boss:spawn    { boss, wave }                  a wave's boss came up (src/enemy-boss.js)
 *   boss:kill     { boss, wave }                  …and went down; its zombie:kill came first
 *
 * And one registry the menus read, so a feature can add to the settings panel
 * (shown on the main screen and in the pause menu) without editing it. The
 * main screen's slot for feature buttons is #lobby-extras in index.html.
 */

const handlers = new Map();

/** Listen for an event. Returns a function that stops listening. */
export function on(name, fn) {
  if (!handlers.has(name)) handlers.set(name, new Set());
  handlers.get(name).add(fn);
  return () => handlers.get(name)?.delete(fn);
}

/** Say that something happened. */
export function emit(name, data = {}) {
  const list = handlers.get(name);
  if (!list || list.size === 0) return;
  for (const fn of [...list]) {
    try {
      fn(data);
    } catch (e) {
      console.error(`a listener for "${name}" failed:`, e);
    }
  }
}

/*
 * A block of the settings panel: `html()` returns its markup (re-read every
 * time the panel is drawn, so it can show the current state), and
 * `click(el)` handles a press inside it — true if it was its button. After a
 * press that returns true, the panel is drawn again.
 */
const settingsBlocks = [];
export function addSettings(block) {
  settingsBlocks.push(block);
}
export const extraSettingsHtml = () =>
  settingsBlocks
    .map((b) => {
      try {
        return b.html();
      } catch (e) {
        console.error("a settings block failed to draw:", e);
        return "";
      }
    })
    .join("");
export function extraSettingsClick(el) {
  return settingsBlocks.some((b) => {
    try {
      return !!b.click?.(el);
    } catch (e) {
      console.error("a settings block failed on a press:", e);
      return false;
    }
  });
}
