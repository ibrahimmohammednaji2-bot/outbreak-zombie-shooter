/*
 * Special OP, twelve more: specialop-100 to specialop-111.
 *
 * Made the way the eighty-nine in kit-heroes.js are — a costume recipe, a Z
 * kit, an E power and sometimes an always-on part — but each of these came
 * with an idea that the old parts could not draw and the old moves could not
 * do, so they brought their own: a boulder of a body with lava in its cracks,
 * a kite on the back, a chef's hat, a wind-up key that turns, a lantern that
 * hangs straight whatever the hand is doing; lava pools in a ring, lightning
 * that leaps from zombie to zombie, a thrown pot of frozen soup, a clock that
 * stops, ghost lights, a wall of light, bees, a whirlwind, crystal spikes,
 * strings, an anchor and a turret made of junk. The parts are in
 * src/gfx/kit-costume.js, the moves in main.js ("the kit powers"), the words
 * in kit-heroes.js STEP_TEXT.
 *
 * They are in every version of the game, the Google Play app included: every
 * one of them is this game's own, from generic ideas — a golem, a chef, a
 * beekeeper — and looks like nobody else's character.
 *
 * Their ids come after specialop-99 and before Custom, so every id anyone
 * already owns still means the same skin.
 */
import { addArabic } from "./i18n.js";

/*
 * H(name, [skin, primary, secondary, accent], costume, kit, [E power, its effects], look)
 *   The E power names all five of its effects (skins.js originalPower), the
 *   one it is named for first. `look` is how the body under the costume is
 *   dressed: sleeves, gloves (see soldierLook in main.js).
 */
const H = (name, colours, costume, kit, power, look, glow) => ({ name, colours, costume, kit, power, look, glow });
const P = (kind, v) => ({ kind, ...v });

export const ORIGINAL_HEROES = [
  H("Magma Golem", [0x3a2b25, 0x34261f, 0x221814, 0xff7a1a],
    { head: "magma", eyes: [2, 0xffb040], chest: "boulder", arms: "boulders", legs: "rock" },
    { name: "Magma Eruption", cd: 12, color: 0xff6a1a, passive: P("tough", { pct: 60 }),
      z: [{ k: "quake", r: 14, m: 15, t: 3 }, { k: "ring", n: 6, r: 8, size: 3, t: 8, dps: 2500, what: "lava" }] },
    ["Lava Shield", ["armour", "thorns", "regen", "blast", "damage"]],
    { glove: null, sleeve: 0 }, 0x4a1600),

  H("Storm Kite", [0xd9a77c, 0x2f6fb0, 0x26344a, 0x9fe8ff],
    { horns: "pilot", eyes: [0, 0], back: "kite", chest: "flightscarf" },
    { name: "Thunder Chain", cd: 9, color: 0x9fe8ff, passive: P("speed", { s: 1.5 }),
      z: [{ k: "chain", n: 24, m: 12, jump: 10 }] },
    ["Gust", ["gust", "sprint", "frenzy", "damage", "steady"]],
    { glove: 0x4a3020, sleeve: 1 }),

  H("Frost Chef", [0xe3b98f, 0xf4f8ff, 0x3a4a6a, 0x8fdcff],
    { horns: "chefhat", eyes: [0, 0], chest: "apron", back: "icepan", extras: ["mustache"] },
    { name: "Big Freeze Pot", cd: 11, color: 0xbfefff, passive: P("knife", { k: 60 }),
      z: [{ k: "lob", d: 14, r: 10, t: 8, m: 8, what: "a giant pot of frozen soup" }] },
    ["Hot Soup", ["regen", "heal", "freeze", "armour", "vamp"]],
    { glove: null, sleeve: 1 }),

  H("Clockwork Knight", [0xc8963c, 0x8a6424, 0x4a3214, 0x6fe0ff],
    { head: "knight", eyes: [0, 0], back: "windkey", arms: "gearshield", chest: "brass", legs: "greaves" },
    { name: "Stop the Clock", cd: 14, color: 0x7fe8ff, passive: P("tough", { pct: 50 }),
      z: [{ k: "clockstop", r: 22, t: 6, m: 20 }] },
    ["Wind Up", ["frenzy", "ammo", "steady", "armour", "damage"]],
    { glove: 0x9a7030, sleeve: 1 }),

  H("Lantern Seeker", [0x9aa392, 0x2a3a2e, 0x18201a, 0x7dff9a],
    { head: "hood", eyes: [2, 0x7dff9a], back: "cloak", arms: "lantern", extras: ["wisps"] },
    { name: "Ghost Lights", cd: 11, color: 0x7dff9a, passive: P("aura", { r: 5, dps: 2000 }),
      z: [{ k: "wisps", n: 12, m: 10, hits: 3 }] },
    ["Wisp Light", ["wisp", "decoy", "vamp", "regen", "damage"]],
    { glove: 0x1e241e, sleeve: 1 }),

  H("Neon Racer", [0x15161c, 0x111218, 0x0b0c10, 0x30f0ff],
    { head: "racer", eyes: [0, 0], chest: "neon", arms: "neon", legs: "neon", back: "spoiler" },
    { name: "Light Trail", cd: 10, color: 0x30f0ff, passive: P("speed", { s: 1.8 }),
      z: [{ k: "dash", s: 3.5, t: 4 }, { k: "trail", t: 4, life: 6, dps: 4000 }] },
    ["Overdrive", ["sprint", "damage", "frenzy", "shield", "vamp"]],
    { glove: 0x15161c, sleeve: 1 }),

  H("Beekeeper", [0xd8b48e, 0xf2efe2, 0xe4dfcc, 0xffc21a],
    { horns: "beehat", eyes: [0, 0], arms: "smoker", chest: "beesuit", extras: ["bees"] },
    { name: "Bee Swarm", cd: 12, color: 0xffc21a, passive: P("regen", { h: 12 }),
      z: [{ k: "swarm", t: 10, r: 3.5, dps: 3500 }] },
    ["Honey", ["heal", "slowfield", "regen", "thorns", "points"]],
    { glove: 0xe8dcb8, sleeve: 1 }),

  H("Sand Nomad", [0xb07850, 0xc8a878, 0x8a6a44, 0xffb347],
    { horns: "nomad", eyes: [0, 0], back: "longscarf", chest: "robe", tint: 0x2b6f8c },
    { name: "Sandstorm", cd: 12, color: 0xf0c070, passive: P("speed", { s: 1.6 }),
      z: [{ k: "whirlwind", r: 16, t: 7, dps: 3000 }, { k: "vanish", t: 4 }] },
    ["Sand Veil", ["cloak", "decoy", "sprint", "steady", "damage"]],
    { glove: null, sleeve: 1 }),

  H("Crystal Guardian", [0x9fe8ff, 0x2a3a6a, 0x161e3a, 0x8ff6ff],
    { head: "crystalhelm", eyes: [0, 0], chest: "crystalplate", arms: "shards", back: "crystals", legs: "crystal" },
    { name: "Crystal Spikes", cd: 10, color: 0x8ff6ff, passive: P("tough", { pct: 50 }),
      z: [{ k: "spikes", n: 14, d: 22, m: 15 }] },
    ["Prism Shield", ["shield", "thorns", "shock", "armour", "damage"]],
    { glove: 0x161e3a, sleeve: 1 }),

  H("Puppeteer", [0xf2ece6, 0x3a1f4a, 0x16101c, 0xff5fd8],
    { head: "puppeteer", eyes: [0, 0], chest: "tailcoat", arms: "strings" },
    { name: "Tangle", cd: 12, color: 0xff5fd8, passive: P("strong", { d: 2 }),
      z: [{ k: "tangle", r: 20, t: 6, m: 8 }] },
    ["Puppet", ["puppet", "decoy", "frenzy", "vamp", "points"]],
    { glove: 0xf2ece6, sleeve: 1 }),

  H("Storm Captain", [0xc8946a, 0x1f3b5c, 0x1c1c24, 0xffd24a],
    { horns: "tricorn", eyes: [0, 0], chest: "seacoat", arms: "cannon", legs: "boots", extras: ["beard"] },
    { name: "Anchor Drop", cd: 12, color: 0xffd24a, passive: P("strong", { d: 2.5 }),
      z: [{ k: "anchor", d: 10, r: 9, m: 25, t: 3 }] },
    ["Broadside", ["broadside", "shock", "damage", "armour", "vamp"]],
    { glove: 0x3a2a1a, sleeve: 1 }),

  H("Scrap Robot", [0x8a8a84, 0x6e4a2c, 0x34343a, 0x3dff8a],
    { head: "scrapbot", eyes: [0, 0], chest: "scrap", arms: "junk", back: "engine", legs: "pipes" },
    { name: "Junk Turret", cd: 13, color: 0x3dff8a, passive: P("tough", { pct: 40 }),
      z: [{ k: "junk", t: 15, rate: 6, m: 0.5 }] },
    ["Repair", ["heal", "refill", "regen", "armour", "ammo"]],
    { glove: null, sleeve: 0 }),
];

/* ── in Arabic ── */

addArabic(
  {
    // who they are
    "Magma Golem": "غولم الحمم",
    "Storm Kite": "طائرة العاصفة الورقية",
    "Frost Chef": "طاهي الصقيع",
    "Clockwork Knight": "فارس الزنبرك",
    "Lantern Seeker": "باحث الفانوس",
    "Neon Racer": "متسابق النيون",
    "Beekeeper": "النحّال",
    "Sand Nomad": "رحّال الرمال",
    "Crystal Guardian": "حارس الكريستال",
    "Puppeteer": "محرّك الدمى",
    "Storm Captain": "قبطان العاصفة",
    "Scrap Robot": "روبوت الخردة",
    // their Z moves
    "Magma Eruption": "ثوران الصهارة",
    "Thunder Chain": "سلسلة الرعد",
    "Big Freeze Pot": "قدر التجميد الكبيرة",
    "Stop the Clock": "إيقاف الساعة",
    "Ghost Lights": "أضواء الأشباح",
    "Light Trail": "أثر الضوء",
    "Bee Swarm": "سرب النحل",
    "Sandstorm": "العاصفة الرملية",
    "Crystal Spikes": "أشواك الكريستال",
    "Tangle": "التشابك",
    "Anchor Drop": "إسقاط المرساة",
    "Junk Turret": "برج الخردة",
    // their E powers
    "Lava Shield": "درع الحمم",
    "Gust": "هبّة الريح",
    "Hot Soup": "الحساء الساخن",
    "Wind Up": "شدّ الزنبرك",
    "Wisp Light": "نور الطيف",
    "Overdrive": "السرعة القصوى",
    "Honey": "العسل",
    "Sand Veil": "ستار الرمال",
    "Prism Shield": "درع المنشور",
    "Puppet": "الدمية",
    "Broadside": "القصف الجانبي",
    "Repair": "الإصلاح",
    // what is thrown, and what a power says while it works
    "a giant pot of frozen soup": "قدرًا عملاقة من الحساء المجمّد",
    "THE BIGGEST ZOMBIE NEAR YOU IS YOUR PUPPET": "أكبر زومبي قريب منك أصبح دميتك",
    "YOUR PUPPET'S STRINGS SNAPPED": "انقطعت خيوط دميتك",
  },
  [
    // the Z moves (kit-heroes.js STEP_TEXT), numbers in the same order
    ["raises a ring of {#} pools of {} {#} m round you for {#} seconds, each burning for {#} a second",
      "يرفع حولك حلقة من {1} برك من {2} على بعد {3} م لمدة {4} ثانية، تحرق كل منها بقوة {5} في الثانية"],
    ["sends lightning leaping from zombie to zombie through {#} of them, {#}× a zombie's health each",
      "يطلق برقًا يقفز من زومبي إلى آخر عبر {} منهم، {}× صحة الزومبي لكل منهم"],
    ["throws {} {#} m ahead that splashes every zombie within {#} m for {#}× a zombie's health and freezes them for {#} seconds",
      "يرمي {1} مسافة {2} م أمامك فتغمر كل زومبي ضمن {3} م بقوة {4}× صحة الزومبي وتجمّدهم لمدة {5} ثانية"],
    ["stops the clock for every zombie within {#} m for {#} seconds, then hits them all at once for {#}× a zombie's health",
      "يوقف الساعة لكل زومبي ضمن {} م لمدة {} ثانية، ثم يضربهم جميعًا دفعة واحدة بقوة {}× صحة الزومبي"],
    ["sends out {#} ghost lights that hunt zombies down and burn each one they reach for {#}× a zombie's health",
      "يطلق {} من أضواء الأشباح تطارد الزومبي وتحرق كل من تصل إليه بقوة {}× صحة الزومبي"],
    ["leaves a wall of light behind you for {#} seconds that stays {#} seconds and burns every zombie touching it for {#} a second",
      "يترك خلفك جدارًا من الضوء لمدة {} ثانية يبقى {} ثانية ويحرق كل زومبي يلمسه بقوة {} في الثانية"],
    ["lets loose a swarm of bees for {#} seconds that chases the zombies and stings everything in it for {#} a second",
      "يطلق سربًا من النحل لمدة {} ثانية يطارد الزومبي ويلسع كل ما بداخله بقوة {} في الثانية"],
    ["whips up a whirlwind ahead of you for {#} seconds that drags in every zombie within {#} m and grinds them for {#} a second",
      "يثير زوبعة أمامك لمدة {} ثانية تسحب كل زومبي ضمن {} م وتطحنه بقوة {} في الثانية"],
    ["bursts a line of {#} crystal spikes out of the ground {#} m ahead, each throwing the zombies on it up for {#}× a zombie's health",
      "يفجّر من الأرض صفًّا من {} أشواك كريستالية على امتداد {} م أمامك، يقذف كل منها الزومبي الذين فوقه عاليًا بقوة {}× صحة الزومبي"],
    ["ties every zombie within {#} m to your strings, drags them into one knot for {#}× a zombie's health and holds them for {#} seconds",
      "يربط كل زومبي ضمن {} م بخيوطك ويجرّهم إلى عقدة واحدة بقوة {}× صحة الزومبي ويمسكهم لمدة {} ثانية"],
    ["drops a giant anchor {#} m ahead that crushes every zombie within {#} m for {#}× a zombie's health and stuns them for {#} seconds",
      "يُسقط مرساة عملاقة على بعد {} م أمامك تسحق كل زومبي ضمن {} م بقوة {}× صحة الزومبي وتصعقهم لمدة {} ثانية"],
    ["builds a turret out of scrap that fires {#} shots a second at the nearest zombies for {#} seconds, {#}× a zombie's health each",
      "يبني من الخردة برجًا يطلق {} طلقات في الثانية على أقرب الزومبيات لمدة {} ثانية، {}× صحة الزومبي لكل طلقة"],
    // the E power effects they brought (skins.js EFFECTS)
    ["a gust throws you forward and blows the zombies in front of you back for {#} damage",
      "هبّة ريح تدفعك إلى الأمام وتقذف الزومبي الذين أمامك إلى الخلف بضرر {}"],
    ["zombies within ten paces of you slow to half speed and burn for {#} a second for {#}s",
      "الزومبي ضمن عشر خطوات منك يتباطؤون إلى نصف سرعتهم ويحترقون بقوة {} في الثانية لمدة {} ث"],
    ["the biggest zombie near you becomes your puppet and fights for you for {#}s",
      "أكبر زومبي قريب منك يصبح دميتك ويقاتل معك لمدة {} ث"],
    ["fires seven cannonballs ahead of you that burst for {#} damage each",
      "يطلق سبع قذائف مدفع أمامك تنفجر كل منها بضرر {}"],
  ],
);
