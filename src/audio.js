/*
 * Every sound in the game, synthesised — there are still no audio files.
 *
 * A gunshot is not one noise but several, and that is most of why the old
 * ones sounded like beeps: the supersonic crack (a few milliseconds of hiss),
 * the body of the muzzle blast (filtered noise whose colour is the calibre),
 * the thump you feel (a sine dropping in pitch), the action cycling a moment
 * later, and the echo coming back off the trees. Each weapon class mixes those
 * differently. Energy weapons, the launcher and the Wind Cannon's beam are
 * their own instruments.
 *
 * Zombies are voices: a rough buzz through vocal-tract formants, with a
 * rattle in it, placed in 3D at the body making it so you can hear where one
 * is coming from — and they shuffle. The night has wind, crickets and the odd
 * owl. There is no music: the game is meant to sound like the place it is.
 *
 * Nothing can make a sound before the page has had a gesture; `unlock()` is
 * called from the first click, and every call before that is silently dropped.
 */

const KEY = "za:audio";
function readPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw) return { sfx: raw.sfx !== false };
  } catch {
    /* unreadable: defaults */
  }
  return { sfx: true };
}
export const audioPrefs = readPrefs();
export function saveAudioPrefs() {
  try {
    localStorage.setItem(KEY, JSON.stringify(audioPrefs));
  } catch {
    /* storage refused */
  }
  applyPrefs();
}

const A = {
  ctx: null,
  master: null,
  sfx: null,
  amb: null,
  verb: null,
  noise: null,
  brown: null,
  beam: null,
  beamAt: 0,
  ambient: null,
};

const rnd = (a, b) => a + Math.random() * (b - a);

function makeNoise(ctx, secs) {
  const n = Math.floor(ctx.sampleRate * secs);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function makeBrown(ctx, secs) {
  const n = Math.floor(ctx.sampleRate * secs);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = last * 3.5;
  }
  return b;
}

/* A reverb tail: two channels of noise dying away, darker as it goes. */
function makeVerb(ctx, secs) {
  const n = Math.floor(ctx.sampleRate * secs);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      lp += (Math.random() * 2 - 1 - lp) * (0.6 - 0.5 * t);
      d[i] = lp * Math.pow(1 - t, 3.2);
    }
  }
  return b;
}

function applyPrefs() {
  if (!A.ctx) return;
  const t = A.ctx.currentTime;
  A.sfx.gain.setTargetAtTime(audioPrefs.sfx ? 1 : 0, t, 0.05);
  A.amb.gain.setTargetAtTime(audioPrefs.sfx ? 1 : 0, t, 0.2);
}

/** Create or wake the audio context. Must be called from a user gesture first. */
export function unlockAudio() {
  if (A.ctx) {
    if (A.ctx.state === "suspended") A.ctx.resume();
    return A.ctx;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  A.ctx = ctx;
  A.master = ctx.createGain();
  A.master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 10;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.18;
  A.master.connect(comp).connect(ctx.destination);
  A.sfx = ctx.createGain();
  A.amb = ctx.createGain();
  A.sfx.connect(A.master);
  A.amb.connect(A.master);
  A.verb = ctx.createConvolver();
  A.verb.buffer = makeVerb(ctx, 2.4);
  const verbOut = ctx.createGain();
  verbOut.gain.value = 0.55;
  A.verb.connect(verbOut).connect(A.sfx);
  A.noise = makeNoise(ctx, 2.5);
  A.brown = makeBrown(ctx, 5);
  applyPrefs();
  return ctx;
}

const live = () => !!A.ctx && A.ctx.state !== "closed";

/* ── building blocks ───────────────────────────────────────────── */

/** Where a sound goes: through a 3D panner at `pos`, or straight out. Plus a reverb send. */
function outlet(pos, send = 0.2) {
  const ctx = A.ctx;
  const g = ctx.createGain();
  if (pos) {
    const p = ctx.createPanner();
    p.panningModel = "equalpower";
    p.distanceModel = "inverse";
    p.refDistance = 2.5;
    p.maxDistance = 90;
    p.rolloffFactor = 1.1;
    if (p.positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y;
      p.positionZ.value = pos.z;
    } else p.setPosition(pos.x, pos.y, pos.z);
    g.connect(p).connect(A.sfx);
  } else g.connect(A.sfx);
  if (send > 0) {
    const s = ctx.createGain();
    s.gain.value = send;
    g.connect(s).connect(A.verb);
  }
  return g;
}

function envelope(param, t, attack, peak, hold, decay) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  if (hold > 0) param.setValueAtTime(Math.max(0.0002, peak), t + attack + hold);
  param.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
}

/** A slice of noise through a filter into `dest`, shaped by an envelope. */
function hiss(dest, t, dur, type, freq, q, peak, attack = 0.001, freqTo = null) {
  const ctx = A.ctx;
  const src = ctx.createBufferSource();
  src.buffer = A.noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  envelope(g.gain, t, attack, peak, 0, dur);
  src.connect(f).connect(g).connect(dest);
  src.start(t, Math.random() * 2, dur + attack + 0.05);
}

/** An oscillator sliding from f0 to f1 into `dest`. */
function sweep(dest, t, dur, type, f0, f1, peak, attack = 0.002) {
  const ctx = A.ctx;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  const g = ctx.createGain();
  envelope(g.gain, t, attack, peak, 0, dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + attack + dur + 0.05);
}

/* ── guns ──────────────────────────────────────────────────────── */

const GUNS = {
  pistol: { crack: 5200, crackG: 0.7, body: 2300, bodyG: 0.75, bodyDur: 0.1, thump: 160, thumpG: 0.5, thumpDur: 0.08, tail: 0.35, mech: 0.6 },
  revolver: { crack: 4600, crackG: 0.9, body: 1700, bodyG: 1.0, bodyDur: 0.18, thump: 110, thumpG: 0.75, thumpDur: 0.12, tail: 0.6, mech: 0 },
  smg: { crack: 4800, crackG: 0.55, body: 2000, bodyG: 0.6, bodyDur: 0.08, thump: 140, thumpG: 0.4, thumpDur: 0.06, tail: 0.3, mech: 0.45 },
  rifle: { crack: 4300, crackG: 0.8, body: 1500, bodyG: 0.85, bodyDur: 0.13, thump: 105, thumpG: 0.6, thumpDur: 0.09, tail: 0.5, mech: 0.45 },
  lmg: { crack: 3900, crackG: 0.8, body: 1200, bodyG: 0.95, bodyDur: 0.15, thump: 88, thumpG: 0.7, thumpDur: 0.11, tail: 0.55, mech: 0.55 },
  shotgun: { crack: 3100, crackG: 0.6, body: 950, bodyG: 1.1, bodyDur: 0.28, thump: 72, thumpG: 0.95, thumpDur: 0.17, tail: 0.85, mech: 0 },
  sniper: { crack: 6200, crackG: 1.1, body: 1350, bodyG: 1.0, bodyDur: 0.2, thump: 78, thumpG: 0.9, thumpDur: 0.15, tail: 1.3, mech: 0 },
};

const SNIPERS = new Set(["dsr50", "ballista", "xpr50"]);
const PISTOLS = new Set(["pistol", "fiveseven", "tac45", "b23r", "kap40"]);

/** Which instrument a weapon is. */
export function soundKind(w) {
  if (!w) return "rifle";
  if (w.wind) return "beam";
  if (w.projectile) return w.id === "raygun" || w.id === "raygun2" ? "energy" : "launcher";
  if (w.pellets > 1) return "shotgun";
  if (w.id === "executioner") return "revolver";
  if (SNIPERS.has(w.id)) return "sniper";
  if (PISTOLS.has(w.id)) return "pistol";
  if (w.mag >= 75 || w.infinite) return "lmg";
  if (w.rpm <= 0.07 && w.mag <= 45) return "smg";
  return "rifle";
}

function gunshot(dest, t, p, vol, pitch) {
  // the crack: a few milliseconds of bright hiss
  hiss(dest, t, 0.02, "highpass", p.crack * pitch, 0.7, p.crackG * vol, 0.0005);
  // the body of the blast, its colour falling as it goes
  hiss(dest, t, p.bodyDur, "lowpass", p.body * 1.6 * pitch, 0.9, p.bodyG * vol, 0.0015, p.body * 0.45 * pitch);
  // the thump in the chest
  sweep(dest, t, p.thumpDur, "sine", p.thump * pitch, p.thump * 0.4 * pitch, p.thumpG * vol, 0.001);
  // the action cycling, a beat later
  if (p.mech) hiss(dest, t + rnd(0.045, 0.06), 0.022, "bandpass", 3400, 5, 0.13 * p.mech * vol);
  // and the echo coming back off whatever is out there
  hiss(dest, t + rnd(0.16, 0.28), 0.22 * p.tail + 0.1, "lowpass", 650, 0.7, 0.1 * p.tail * vol, 0.01);
}

function energyShot(dest, t, w, vol) {
  const purple = w.id === "raygun2";
  sweep(dest, t, 0.16, "sawtooth", purple ? 1900 : 1500, purple ? 420 : 300, 0.28 * vol);
  sweep(dest, t, 0.2, "square", purple ? 950 : 760, purple ? 140 : 120, 0.12 * vol);
  sweep(dest, t, 0.12, "sine", 220, 60, 0.4 * vol);
  hiss(dest, t, 0.06, "highpass", 5000, 1, 0.12 * vol);
}

function rocketShot(dest, t, vol) {
  hiss(dest, t, 0.05, "highpass", 3000, 0.7, 0.6 * vol, 0.001);
  sweep(dest, t, 0.25, "sine", 90, 40, 0.8 * vol);
  // the motor, a rising roar going away
  hiss(dest, t + 0.02, 0.75, "bandpass", 500, 1.2, 0.45 * vol, 0.03, 1900);
}

function arcZap(dest, t, vol) {
  sweep(dest, t, 0.09, "sawtooth", 1100, 240, 0.12 * vol);
  hiss(dest, t, 0.05, "bandpass", 6500, 3, 0.1 * vol);
}

/** The player's own gun: in your head, not placed in the world. */
export function playShot(w) {
  if (!live()) return;
  const kind = soundKind(w);
  if (kind === "beam") return playBeam();
  const t = A.ctx.currentTime;
  const vol = Math.min(1.2, (w.volume ?? 0.6) * 1.15);
  const dest = outlet(null, kind === "sniper" ? 0.45 : 0.28);
  if (kind === "energy") energyShot(dest, t, w, vol);
  else if (kind === "launcher") rocketShot(dest, t, vol);
  else gunshot(dest, t, GUNS[kind], vol, rnd(0.95, 1.05));
  if (w.blast) arcZap(dest, t, vol);
}

/** Somebody else's gun, out there: the Marksman's rifle. */
export function playShotAt(pos, kind = "rifle", vol = 0.7) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const dest = outlet(pos, 0.35);
  gunshot(dest, t, GUNS[kind] ?? GUNS.rifle, vol, rnd(0.93, 1.03));
}

/*
 * The Wind Cannon's beam is a held note, not a series of shots: a buzzing,
 * wavering hum that starts when the trigger goes down and fades when it is
 * let go. Each call keeps it alive a moment longer.
 */
function playBeam() {
  const ctx = A.ctx;
  const t = ctx.currentTime;
  A.beamAt = t;
  if (A.beam) return;
  const g = outlet(null, 0.2);
  const vca = ctx.createGain();
  vca.gain.setValueAtTime(0.0001, t);
  vca.gain.exponentialRampToValueAtTime(0.32, t + 0.08);
  vca.connect(g);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 900;
  bp.Q.value = 1.4;
  bp.connect(vca);
  const oscs = [];
  for (const [type, f] of [["sawtooth", 110], ["sawtooth", 111.5], ["square", 221]]) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const og = ctx.createGain();
    og.gain.value = type === "square" ? 0.25 : 0.4;
    o.connect(og).connect(bp);
    o.start(t);
    oscs.push(o);
  }
  const hissSrc = ctx.createBufferSource();
  hissSrc.buffer = A.noise;
  hissSrc.loop = true;
  const hf = ctx.createBiquadFilter();
  hf.type = "highpass";
  hf.frequency.value = 2500;
  const hg = ctx.createGain();
  hg.gain.value = 0.35;
  hissSrc.connect(hf).connect(hg).connect(vca);
  hissSrc.start(t);
  // the waver: a tremolo, and the filter breathing
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 13;
  const lg = ctx.createGain();
  lg.gain.value = 0.1;
  lfo.connect(lg).connect(vca.gain);
  lfo.start(t);
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.value = 0.7;
  const lg2 = ctx.createGain();
  lg2.gain.value = 400;
  lfo2.connect(lg2).connect(bp.frequency);
  lfo2.start(t);
  A.beam = { vca, stop: [...oscs, hissSrc, lfo, lfo2] };
}

function tickBeam() {
  if (!A.beam || !live()) return;
  const t = A.ctx.currentTime;
  if (t - A.beamAt < 0.14) return;
  const b = A.beam;
  A.beam = null;
  b.vca.gain.cancelScheduledValues(t);
  b.vca.gain.setValueAtTime(Math.max(0.0002, b.vca.gain.value), t);
  b.vca.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  for (const s of b.stop) s.stop(t + 0.22);
}

/* ── bodies ────────────────────────────────────────────────────── */

/*
 * A zombie's voice: a rough, low buzz through three formants of a throat that
 * no longer works properly, a rattle on the amplitude, sliding down as the
 * breath runs out. `seed` is the zombie's own, so each keeps its voice.
 */
export function playZombieVoice(pos, seed = Math.random(), type = "growl") {
  if (!live()) return;
  const ctx = A.ctx;
  const t = ctx.currentTime;
  const s = (seed * 9.73) % 1;
  const dur = type === "growl" ? rnd(0.8, 1.5) : type === "screech" ? rnd(0.35, 0.55) : rnd(0.9, 1.3);
  const f0 = (62 + s * 48) * (type === "screech" ? 2.3 : type === "death" ? 1.25 : 1);
  const vol = type === "screech" ? 0.55 : type === "death" ? 0.5 : 0.42;
  const dest = outlet(pos, 0.3);
  const vca = ctx.createGain();
  envelope(vca.gain, t, type === "screech" ? 0.03 : 0.12, vol, dur * 0.45, dur * 0.5);
  vca.connect(dest);
  // formants: an "uhh" for a groan, an "aah" for a screech
  const forms = type === "screech" ? [[750, 7], [1250, 9], [2600, 11]] : [[480 + s * 120, 6], [980 + s * 160, 8], [2400, 10]];
  const mix = ctx.createGain();
  mix.gain.value = 1;
  for (const [f, q] of forms) {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = f;
    bp.Q.value = q;
    mix.connect(bp).connect(vca);
  }
  for (const [mul, gain] of [[1, 0.55], [1.012, 0.45]]) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(f0 * mul, t);
    o.frequency.exponentialRampToValueAtTime(f0 * mul * (type === "death" ? 0.55 : 0.78), t + dur);
    const og = ctx.createGain();
    og.gain.value = gain * 3;
    o.connect(og).connect(mix);
    o.start(t);
    o.stop(t + dur + 0.2);
    // a wobble in the pitch, the way a voice wobbles
    const vib = ctx.createOscillator();
    vib.frequency.value = rnd(4, 7);
    const vg = ctx.createGain();
    vg.gain.value = f0 * 0.05;
    vib.connect(vg).connect(o.frequency);
    vib.start(t);
    vib.stop(t + dur + 0.2);
  }
  // breath through the same throat
  const br = ctx.createBufferSource();
  br.buffer = A.noise;
  const bf = ctx.createBiquadFilter();
  bf.type = "bandpass";
  bf.frequency.value = 1300;
  bf.Q.value = 1.2;
  const bg = ctx.createGain();
  bg.gain.value = type === "screech" ? 0.6 : 0.4;
  br.connect(bf).connect(bg).connect(vca);
  br.start(t, Math.random() * 2, dur + 0.3);
  // the rattle
  const rat = ctx.createOscillator();
  rat.frequency.value = rnd(16, 26);
  const rg = ctx.createGain();
  rg.gain.value = vol * 0.45;
  rat.connect(rg).connect(vca.gain);
  rat.start(t);
  rat.stop(t + dur + 0.2);
}

/** A dragging step. */
export function playShuffle(pos, heavy = false) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const dest = outlet(pos, 0.08);
  hiss(dest, t, heavy ? 0.13 : 0.09, "lowpass", heavy ? 380 : 620, 0.8, heavy ? 0.5 : 0.32, 0.004);
  hiss(dest, t + 0.02, 0.12, "bandpass", 1800, 1.5, 0.08, 0.02);
  if (heavy) sweep(dest, t, 0.12, "sine", 70, 40, 0.4);
}

/** Your own feet. */
export function playStep(running = false) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const dest = outlet(null, 0.04);
  hiss(dest, t, 0.06, "lowpass", rnd(700, 1000), 0.8, running ? 0.2 : 0.13, 0.002);
  sweep(dest, t, 0.05, "sine", 110, 60, running ? 0.12 : 0.07);
}

export function playFlesh(pos, head = false) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const dest = outlet(pos, 0.1);
  hiss(dest, t, 0.07, "lowpass", 520, 1, 0.5, 0.001);
  hiss(dest, t + 0.005, 0.05, "bandpass", 1100, 3, 0.25);
  if (head) {
    // the crunch of a headshot, and the ping you learn to listen for
    hiss(dest, t, 0.03, "highpass", 3000, 1, 0.5, 0.0005);
    sweep(outlet(null, 0), t, 0.09, "sine", 1600, 900, 0.14);
  }
}

export function playExplosion(pos) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const dest = outlet(pos, 0.55);
  hiss(dest, t, 0.02, "highpass", 2500, 0.7, 0.9, 0.0005);
  hiss(dest, t, 1.4, "lowpass", 900, 0.7, 1.2, 0.004, 70);
  sweep(dest, t, 0.9, "sine", 70, 24, 1.2, 0.003);
  for (let i = 0; i < 6; i++) hiss(dest, t + rnd(0.08, 0.6), 0.04, "highpass", 4000, 1, 0.08, 0.001);
}

/*
 * The Special OP skins' own powers. Built from the same two parts as the
 * rest — a sweep and a burst of filtered noise — so they sit in the mix with
 * the guns rather than on top of them. `note` takes a frequency: Grumpy
 * Squid's singing picks one at a time, a little out of tune on purpose.
 */
export function playHero(kind, arg = 0) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const d = outlet(null, 0.2);
  if (kind === "icecream") {
    // a sweet, wobbly zap
    sweep(d, t, 0.22, "sine", 1400, 520, 0.22);
    sweep(d, t + 0.03, 0.2, "triangle", 2100, 900, 0.12);
    hiss(d, t, 0.15, "bandpass", 5000, 2, 0.15, 0.001, 2500);
  } else if (kind === "money") {
    // a till: the zap, then the bell
    sweep(d, t, 0.12, "square", 900, 300, 0.08);
    sweep(d, t + 0.08, 0.35, "sine", 1568, 1568, 0.18);
    sweep(d, t + 0.12, 0.4, "sine", 2093, 2093, 0.14);
    hiss(d, t + 0.06, 0.08, "highpass", 6000, 1, 0.12);
  } else if (kind === "note") {
    // a clarinet that has seen better days: reedy, a touch sour
    sweep(d, t, 0.34, "square", arg, arg * 0.985, 0.06, 0.03);
    sweep(d, t, 0.34, "triangle", arg * 1.006, arg * 0.99, 0.08, 0.03);
  } else if (kind === "gulp") {
    sweep(d, t, 0.12, "sine", 300, 120, 0.3);
    sweep(d, t + 0.16, 0.12, "sine", 280, 110, 0.3);
    sweep(d, t + 0.4, 0.9, "sawtooth", 80, 400, 0.12, 0.05);
  } else if (kind === "roll") {
    hiss(d, t, 0.32, "lowpass", 260, 0.8, 0.35, 0.01, 120);
    sweep(d, t, 0.3, "sine", 55, 45, 0.3);
  } else if (kind === "fireball") {
    hiss(d, t, 0.45, "bandpass", 700, 0.9, 0.5, 0.01, 2400);
    sweep(d, t, 0.3, "sawtooth", 160, 60, 0.12);
  } else if (kind === "rocket") {
    hiss(d, t, 0.9, "bandpass", 500, 0.8, 0.6, 0.02, 3000);
    sweep(d, t, 0.8, "sawtooth", 90, 900, 0.1, 0.05);
  } else if (kind === "friend") {
    sweep(d, t, 0.15, "sine", 523, 523, 0.16);
    sweep(d, t + 0.12, 0.25, "sine", 784, 784, 0.16);
  } else if (kind === "machine") {
    // Tiny Genius pulls one out of nowhere: a ratchet, a clank, a pop
    for (let i = 0; i < 3; i++) hiss(d, t + i * 0.05, 0.03, "bandpass", 2400 - i * 300, 3, 0.2, 0.001);
    sweep(d, t + 0.16, 0.1, "square", 180, 90, 0.12);
    sweep(d, t + 0.22, 0.18, "sine", 420, 980, 0.16);
  } else if (kind === "zap") {
    // the Laser Turret
    sweep(d, t, 0.09, "sawtooth", 1900, 380, 0.05);
    hiss(d, t, 0.05, "highpass", 5000, 1, 0.06, 0.001);
  } else if (kind === "freeze") {
    // the Ice Box: a cold shimmer
    sweep(d, t, 0.7, "sine", 2300, 3400, 0.07, 0.02);
    sweep(d, t + 0.05, 0.6, "triangle", 1750, 2600, 0.06, 0.02);
    hiss(d, t, 0.8, "highpass", 7000, 1, 0.12, 0.05, 9000);
  } else if (kind === "beep") {
    // the Zombie Magnet counting down
    sweep(d, t, 0.06, "sine", 1320, 1320, 0.09);
  } else if (kind === "launch") {
    // a rocket out of the Rocket Box
    hiss(d, t, 0.25, "bandpass", 1300, 0.9, 0.3, 0.005, 2600);
    sweep(d, t, 0.2, "sawtooth", 260, 1100, 0.05);
  } else if (kind === "heal") {
    // the Fix-It Station: a rising chime
    sweep(d, t, 0.22, "sine", 523, 523, 0.14);
    sweep(d, t + 0.1, 0.24, "sine", 659, 659, 0.14);
    sweep(d, t + 0.2, 0.4, "sine", 1046, 1046, 0.14);
  }
}

/** A smaller crack of energy, for an Arc round bursting. */
export function playArcBurst(pos) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const dest = outlet(pos, 0.25);
  hiss(dest, t, 0.18, "bandpass", 1800, 1.1, 0.45, 0.002, 600);
  sweep(dest, t, 0.14, "sawtooth", 900, 140, 0.14);
}

export function playDig(pos) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const dest = outlet(pos, 0.15);
  hiss(dest, t, 0.6, "lowpass", 320, 0.8, 0.5, 0.03, 140);
  for (let i = 0; i < 5; i++) hiss(dest, t + rnd(0.05, 0.5), 0.05, "bandpass", rnd(900, 1800), 2, 0.12, 0.002);
}

/*
 * The new enemies (src/enemies.js and the enemy-*.js files): a round glancing
 * off armour, acid spat, landing and burning, a leap and its landing, and a
 * boss — its roar, its arrival and its fall. Built from the same two parts as
 * everything else, so they sit in the mix rather than on top of it.
 */
export function playCue(pos, kind) {
  if (!live()) return;
  const ctx = A.ctx;
  const t = ctx.currentTime;
  if (kind === "ting") {
    // a ricochet off steel: a click, and a ring that dies fast
    const d = outlet(pos, 0.15);
    hiss(d, t, 0.025, "highpass", 4200, 1, 0.35, 0.0005);
    sweep(d, t, 0.22, "sine", rnd(2300, 2700), rnd(1900, 2200), 0.15);
    sweep(d, t + 0.004, 0.16, "triangle", rnd(3600, 4100), rnd(3300, 3600), 0.06);
  } else if (kind === "gurgle") {
    // a mouthful being brought up
    const d = outlet(pos, 0.15);
    for (let i = 0; i < 5; i++) hiss(d, t + i * 0.09, 0.07, "bandpass", rnd(280, 620), 5, 0.3, 0.004);
    sweep(d, t, 0.5, "sawtooth", 90, 150, 0.05, 0.08);
  } else if (kind === "spit") {
    const d = outlet(pos, 0.15);
    hiss(d, t, 0.16, "bandpass", 1150, 1.4, 0.5, 0.004, 420);
    sweep(d, t, 0.14, "sine", 260, 90, 0.25);
  } else if (kind === "splat") {
    const d = outlet(pos, 0.12);
    hiss(d, t, 0.12, "lowpass", 700, 0.8, 0.55, 0.002);
    hiss(d, t + 0.03, 0.6, "highpass", 5200, 0.7, 0.14, 0.02);
  } else if (kind === "sizzle") {
    const d = outlet(pos, 0.08);
    hiss(d, t, 0.32, "highpass", 4800, 0.6, 0.18, 0.01);
    for (let i = 0; i < 3; i++) hiss(d, t + rnd(0, 0.25), 0.02, "bandpass", rnd(2500, 4000), 3, 0.08, 0.001);
  } else if (kind === "whoosh") {
    const d = outlet(pos, 0.1);
    hiss(d, t, 0.38, "bandpass", 380, 1.1, 0.4, 0.05, 1500);
  } else if (kind === "thud") {
    const d = outlet(pos, 0.2);
    hiss(d, t, 0.22, "lowpass", 300, 0.8, 0.8, 0.002, 120);
    sweep(d, t, 0.3, "sine", 75, 34, 0.75);
  } else if (kind === "roar") {
    // a throat the size of a car: three detuned saws through low formants, breath, and a rattle
    const dur = 1.7;
    const d = outlet(pos, 0.5);
    const vca = ctx.createGain();
    envelope(vca.gain, t, 0.16, 1.5, dur * 0.45, dur * 0.5);
    vca.connect(d);
    const mix = ctx.createGain();
    for (const [f, q] of [[300, 3], [720, 5], [1900, 7]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f;
      bp.Q.value = q;
      mix.connect(bp).connect(vca);
    }
    for (const mul of [1, 1.013, 0.497]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(42 * mul, t);
      o.frequency.linearRampToValueAtTime(58 * mul, t + 0.35);
      o.frequency.exponentialRampToValueAtTime(34 * mul, t + dur);
      const og = ctx.createGain();
      og.gain.value = 2.4;
      o.connect(og).connect(mix);
      o.start(t);
      o.stop(t + dur + 0.3);
    }
    const br = ctx.createBufferSource();
    br.buffer = A.noise;
    const bf = ctx.createBiquadFilter();
    bf.type = "bandpass";
    bf.frequency.value = 650;
    bf.Q.value = 0.9;
    const bg = ctx.createGain();
    bg.gain.value = 0.9;
    br.connect(bf).connect(bg).connect(vca);
    br.start(t, Math.random() * 2, dur + 0.4);
    const rat = ctx.createOscillator();
    rat.frequency.value = rnd(24, 32);
    const rg = ctx.createGain();
    rg.gain.value = 0.55;
    rat.connect(rg).connect(vca.gain);
    rat.start(t);
    rat.stop(t + dur + 0.3);
    sweep(d, t, dur, "sine", 38, 28, 0.5, 0.2);
  } else if (kind === "boss") {
    // something very heavy arriving: a deep blow, and a low horn of a groan sliding down under it
    const d = outlet(null, 0.45);
    sweep(d, t, 1.4, "sine", 62, 26, 0.9, 0.004);
    hiss(d, t, 1.6, "lowpass", 420, 0.7, 0.7, 0.01, 70);
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(96, t + 0.15);
    o.frequency.exponentialRampToValueAtTime(48, t + 1.9);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 520;
    const og = ctx.createGain();
    envelope(og.gain, t + 0.15, 0.25, 0.22, 0.6, 0.9);
    o.connect(lp).connect(og).connect(d);
    o.start(t + 0.15);
    o.stop(t + 2.1);
  } else if (kind === "fall") {
    // the boss coming down: a long collapse, and the crack of it hitting the ground
    const d = outlet(pos, 0.5);
    hiss(d, t, 1.8, "lowpass", 380, 0.7, 1.1, 0.05, 60);
    sweep(d, t + 0.35, 0.9, "sine", 70, 26, 1.0, 0.004);
    for (let i = 0; i < 6; i++) hiss(d, t + 0.3 + rnd(0, 0.5), 0.06, "bandpass", rnd(600, 1400), 2, 0.2, 0.002);
  }
}

export function playHurt() {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const dest = outlet(null, 0.1);
  hiss(dest, t, 0.18, "lowpass", 420, 0.8, 0.55, 0.002);
  sweep(dest, t, 0.22, "sawtooth", 150, 90, 0.12, 0.01);
}

/* Interface sounds, kept close to the old ones. */
export function playUi(kind) {
  if (!live()) return;
  const t = A.ctx.currentTime;
  const d = outlet(null, 0.05);
  if (kind === "dry") sweep(d, t, 0.05, "square", 190, 170, 0.12);
  else if (kind === "reload") {
    hiss(d, t, 0.05, "bandpass", 2600, 3, 0.3);
    hiss(d, t + 0.22, 0.06, "bandpass", 1500, 3, 0.32);
  } else if (kind === "swap") hiss(d, t, 0.06, "bandpass", 1900, 2, 0.22);
  else if (kind === "click") hiss(d, t, 0.03, "highpass", 3000, 1, 0.1);
  else if (kind === "unlock") {
    sweep(d, t, 0.12, "sine", 520, 520, 0.14);
    sweep(d, t + 0.11, 0.18, "sine", 780, 780, 0.14);
  } else if (kind === "kill") {
    sweep(d, t, 0.07, "sine", 660, 660, 0.09);
    sweep(d, t + 0.06, 0.1, "sine", 880, 880, 0.09);
  } else if (kind === "death") sweep(d, t, 1.2, "sawtooth", 200, 40, 0.2);
}

/* ── where you are listening from ──────────────────────────────── */

export function setListener(cam) {
  if (!live()) return;
  const L = A.ctx.listener;
  const e = cam.matrixWorld.elements;
  const px = e[12];
  const py = e[13];
  const pz = e[14];
  const fx = -e[8];
  const fy = -e[9];
  const fz = -e[10];
  const ux = e[4];
  const uy = e[5];
  const uz = e[6];
  if (L.positionX) {
    const t = A.ctx.currentTime;
    L.positionX.setTargetAtTime(px, t, 0.02);
    L.positionY.setTargetAtTime(py, t, 0.02);
    L.positionZ.setTargetAtTime(pz, t, 0.02);
    L.forwardX.setTargetAtTime(fx, t, 0.02);
    L.forwardY.setTargetAtTime(fy, t, 0.02);
    L.forwardZ.setTargetAtTime(fz, t, 0.02);
    L.upX.setTargetAtTime(ux, t, 0.02);
    L.upY.setTargetAtTime(uy, t, 0.02);
    L.upZ.setTargetAtTime(uz, t, 0.02);
  } else {
    L.setPosition(px, py, pz);
    L.setOrientation(fx, fy, fz, ux, uy, uz);
  }
}

/* ── the night ─────────────────────────────────────────────────── */

/** Wind and, at night, crickets and the odd owl. `mode`: "night", "day" or null for silence. */
export function setAmbient(mode) {
  if (!live()) return;
  const ctx = A.ctx;
  const t = ctx.currentTime;
  if (A.ambient) {
    const old = A.ambient;
    old.vca.gain.setTargetAtTime(0.0001, t, 0.6);
    setTimeout(() => old.stop.forEach((s) => s.stop()), 2500);
    A.ambient = null;
  }
  if (!mode) return;
  const vca = ctx.createGain();
  vca.gain.setValueAtTime(0.0001, t);
  vca.gain.setTargetAtTime(mode === "night" ? 0.2 : 0.14, t, 1.2);
  vca.connect(A.amb);
  const src = ctx.createBufferSource();
  src.buffer = A.brown;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 420;
  bp.Q.value = 0.6;
  src.connect(bp).connect(vca);
  src.start(t);
  // gusts: the band and the level drifting slowly
  const l1 = ctx.createOscillator();
  l1.frequency.value = 0.06;
  const l1g = ctx.createGain();
  l1g.gain.value = 220;
  l1.connect(l1g).connect(bp.frequency);
  l1.start(t);
  const l2 = ctx.createOscillator();
  l2.frequency.value = 0.045;
  const l2g = ctx.createGain();
  l2g.gain.value = 0.08;
  l2.connect(l2g).connect(vca.gain);
  l2.start(t);
  A.ambient = { vca, stop: [src, l1, l2], mode, nextChirp: t + 1, nextOwl: t + rnd(15, 30) };
}

function tickAmbient() {
  const am = A.ambient;
  if (!am || am.mode !== "night" || !live()) return;
  const ctx = A.ctx;
  const t = ctx.currentTime;
  if (t >= am.nextChirp) {
    am.nextChirp = t + rnd(0.5, 2.4);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const g = ctx.createGain();
    g.gain.value = 1;
    if (pan) {
      pan.pan.value = rnd(-0.9, 0.9);
      g.connect(pan).connect(A.amb);
    } else g.connect(A.amb);
    const f = rnd(4200, 4900);
    const n = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) sweep(g, t + i * 0.055, 0.035, "sine", f, f * 0.98, 0.018, 0.004);
  }
  if (t >= am.nextOwl) {
    am.nextOwl = t + rnd(28, 60);
    const d = ctx.createGain();
    d.gain.value = 1;
    d.connect(A.amb);
    const s = ctx.createGain();
    s.gain.value = 0.8;
    d.connect(s).connect(A.verb);
    for (const [dt, len] of [[0, 0.32], [0.45, 0.55]]) sweep(d, t + dt, len, "sine", 390, 360, 0.05, 0.06);
  }
}

/** Once a frame: the beam's keep-alive and the night. */
export function updateAudio(dt) {
  if (!live()) return;
  tickBeam();
  tickAmbient();
}
