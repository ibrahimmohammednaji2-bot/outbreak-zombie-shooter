/*
 * Graphics quality: four presets, chosen once per device and kept.
 *
 * Everything that costs frame time reads its budget from here — resolution,
 * shadows, the post-processing chain, how much grass grows and how finely the
 * bodies are sculpted — so the one setting is the one place a tablet and a
 * gaming laptop part ways.
 */

export const QUALITY_NAMES = ["Low", "Medium", "High", "Ultra"];

export const PRESETS = [
  // Low: drawn straight to the screen, no post chain at all
  { pixelRatio: 0.85, maxDpr: 1, shadowSize: 1024, softShadows: false, post: false, msaa: 0, ao: false, rays: false, fogNoise: false, dof: false, bloom: false, grain: true, grass: 0, body: 0, texture: 256, lights: 4 },
  { pixelRatio: 1, maxDpr: 1, shadowSize: 2048, softShadows: false, post: true, msaa: 2, ao: false, rays: false, fogNoise: true, dof: true, bloom: true, grain: true, grass: 1, body: 1, texture: 512, lights: 6 },
  { pixelRatio: 1, maxDpr: 1.5, shadowSize: 2048, softShadows: true, post: true, msaa: 4, ao: true, rays: true, fogNoise: true, dof: true, bloom: true, grain: true, grass: 2, body: 2, texture: 1024, lights: 7 },
  { pixelRatio: 1, maxDpr: 2, shadowSize: 4096, softShadows: true, post: true, msaa: 4, ao: true, rays: true, fogNoise: true, dof: true, bloom: true, grain: true, grass: 3, body: 3, texture: 1024, lights: 8 },
];

const KEY = "za:gfx";

function guess() {
  const touch = matchMedia?.("(pointer: coarse)")?.matches || "ontouchstart" in window;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (touch) return 1;
  return cores >= 8 ? 2 : 1;
}

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && Number.isInteger(raw.level) && raw.level >= 0 && raw.level <= 3) return raw;
  } catch {
    /* unreadable: fall back to a guess */
  }
  return { level: guess(), motionBlur: false };
}

export const gfx = read();

export function saveGfx() {
  try {
    localStorage.setItem(KEY, JSON.stringify(gfx));
  } catch {
    /* storage refused — the choice just will not survive a reload */
  }
}

/*
 * The preset for the chosen level. A saved `texture` or `msaa` overrides the
 * preset's own — used by the headless checks, where software WebGL would take
 * minutes to bake thousand-pixel textures a real GPU makes in milliseconds.
 */
export const preset = () => {
  const p = PRESETS[gfx.level] ?? PRESETS[2];
  return { ...p, texture: gfx.texture ?? p.texture, msaa: gfx.msaa ?? p.msaa };
};
