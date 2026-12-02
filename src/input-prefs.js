/*
 * How you want to control the game: how fast the view turns, and how the gun
 * decides to fire. Saved in this browser as `za:controls`, like the graphics
 * preset is saved as `za:gfx`.
 *
 * Two fire modes, one or the other:
 *   normal     hold to fire, hold the right button (or AIM on a tablet) for the sights
 *   autoaim    firing brings the sights up by itself, and they stay up for a
 *              moment after the trigger is let go
 *
 * And Auto Shoot, a switch that goes with either: the gun fires on its own
 * whenever a zombie is under the crosshair, in reach and not behind cover —
 * and with Auto Aim as well, those shots bring the sights up too.
 */

const KEY = "za:controls";

export const FIRE_MODES = [
  { id: "normal", name: "Normal", blurb: "Hold to fire. Right click, or AIM, for the sights." },
  { id: "autoaim", name: "Auto Aim", blurb: "Start shooting and the sights come up on their own." },
];

/** The sensitivity slider's ends and its step: a multiplier on how far the view turns. */
export const SENS = { min: 0.2, max: 3, step: 0.05, def: 1 };

const clampSens = (v) => Math.min(SENS.max, Math.max(SENS.min, Number.isFinite(v) ? v : SENS.def));

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw) {
      /*
       * Two earlier shapes are carried over rather than dropped: Auto Shoot was
       * once a fire mode of its own, and for a moment Auto Aim was the switch.
       * Whatever someone had chosen, they keep.
       */
      const aim = raw.fireMode === "autoaim" || raw.autoAim === true;
      return {
        sens: clampSens(Number(raw.sens)),
        fireMode: aim ? "autoaim" : "normal",
        autoShoot: raw.autoShoot === true || raw.fireMode === "autoshoot",
      };
    }
  } catch {
    /* unreadable: defaults */
  }
  return { sens: SENS.def, fireMode: "normal", autoShoot: false };
}

export const inputPrefs = read();

export function setSensitivity(v) {
  inputPrefs.sens = clampSens(Number(v));
  saveInputPrefs();
}

export function setFireMode(id) {
  if (FIRE_MODES.some((m) => m.id === id)) inputPrefs.fireMode = id;
  saveInputPrefs();
}

export function setAutoShoot(on) {
  inputPrefs.autoShoot = !!on;
  saveInputPrefs();
}

export function saveInputPrefs() {
  try {
    localStorage.setItem(KEY, JSON.stringify(inputPrefs));
  } catch {
    /* storage refused: the choice lasts until the page closes */
  }
}
