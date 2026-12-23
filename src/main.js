import * as THREE from "three";
import { FREE_FOR_EVERYONE } from "./free.js";
import { IN_PLAY_APP } from "./platform.js";
import { createTutorial } from "./tutorial.js";
import { emit, extraSettingsHtml, extraSettingsClick } from "./events.js";
import { NEW_KINDS, NEW_BUILDS, kindChance, nextKind, onSpawned, specialStep, hitTaken, powerTaken, shrugsOffKill, updateEnemies, wireEnemies, enemyTools } from "./enemies.js";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  createHumanoid,
  zombieLook,
  applyLook,
  dressGear,
  setDetail as setBodyDetail,
  warm as warmBodies,
} from "./gfx/humanoid.js";
import { poseZombie, poseSoldier, rollPersona } from "./gfx/anim.js";
import { createSky } from "./gfx/sky.js";
import { createPost } from "./gfx/post.js";
import {
  bakeSurfaces,
  materialFor,
  groundMaterial,
  groundGeometry,
  groundKind,
  teach,
  setRetroSurfaces,
} from "./gfx/surfaces.js";
import { gfx, saveGfx, preset, QUALITY_NAMES, qualityName } from "./gfx/quality.js";
import { createFoliage, wind } from "./gfx/foliage.js";
import { createFx } from "./gfx/fx.js";
import {
  unlockAudio,
  playShot,
  playShotAt,
  playZombieVoice,
  playShuffle,
  playStep,
  playFlesh,
  playExplosion,
  playArcBurst,
  playHero,
  playDig,
  playHurt,
  playUi,
  setListener,
  setAmbient,
  updateAudio,
  audioPrefs,
  saveAudioPrefs,
  soundKind,
} from "./audio.js";
import { inputPrefs, FIRE_MODES, SENS, setSensitivity, setFireMode, setAutoShoot } from "./input-prefs.js";
import * as i18n from "./i18n.js";
import {
  buildWeaponModel,
  buildArms,
  animateWeapon,
  setArmsLook,
  setKnifeBlood,
  buildWorldModel,
} from "./gfx/guns.js";
import {
  SKINS,
  RARITIES,
  rarityOf,
  skinById,
  powerFromText,
  wallet,
  owns,
  buy,
  equip,
  earnCoins,
  saveWallet,
  redeemCode,
  setCodeActive,
  reloadWallet,
  resetWallet,
  keepCurrentProgress,
  COINS_PER_WAVE,
  priceOfSkin,
  isDiscounted,
  bogoGiftFor,
  namedSkin,
  everythingUnlocked,
} from "./skins.js";
import { bank, saveBank, reloadBank } from "./bank.js";
import {
  account,
  signedIn,
  signIn,
  signOut,
  profiles,
  profileExists,
  deleteProfile,
  hasPassword,
  setPassword,
  checkPassword,
  MIN_PASSWORD,
  collectProgress,
  applyProgress,
  backupProfile,
  syncState,
  setSyncState,
  playedIn,
} from "./account.js";
import {
  shop,
  saveShop,
  TOKEN_PACKS,
  maxRevives,
  VIP_TIERS,
  hasVip,
  vipLocked,
  vipHeld,
  buyVip,
  vipPriceOf,
  formatAed,
  formatRevives,
  grantVipFromCode,
  revokeVipFromCode,
  offerOfTheDay,
  reloadShop,
  roadReady,
  roadTakenToday,
  roadPlayLeft,
  roadPayout,
  nextStreak,
  claimRoad,
  claimWelcome,
  addPlayTime,
  playedToday,
  ROAD_DAILY,
  ROAD_WEEK,
  ROAD_MONTH,
  ROAD_YEAR,
  ROAD_PLAY_NEEDED,
  WELCOME_COINS,
  namedDealIndex,
  bogoReward,
  hasToken,
  spendToken,
  grantUnlimited,
  revokeUnlimited,
  priceOf,
  coinPriceOf,
  COIN_PACKS,
  COINS_PER_AED,
  coinPackPrice,
  rateOf,
  buyCoins,
  buyPack,
} from "./shop.js";
import {
  starter,
  saveStarter,
  gunPrice,
  isStarterGun,
  isRealMoney,
  gunCurrency,
  ownsGun,
  boughtGun,
  buyGun,
  buyUpgrade,
  hasUpgrade,
  setPick,
  pickFor,
  UPGRADE_COST,
  upgradePrice,
  slotPrice,
  STARTER_ONLY,
  FREE_GUN,
  SLOT_TIERS,
  BASE_SLOTS,
  MAX_SLOTS,
  maxSlots,
  boughtSlots,
  hasSlotTier,
  slotLocked,
  buySlotTier,
  reloadStarter,
} from "./starter.js";
import {
  googleConfigured,
  appleConfigured,
  missingFor,
  signInWithGoogle,
  signInWithApple,
  slotNameFor,
} from "./sso.js";
import {
  paymentsConfigured,
  payBlockedBecause,
  startCheckout,
  returnedFromCheckout,
  connectAccount,
  claimPurchases,
  accountsOnline,
  onlineLogin,
  onlineSignup,
  pushProgress,
  deleteOnlineAccount,
  setToken,
  token,
  payReady,
  pullProgress,
  cleanName,
  onlineNameProblem,
} from "./pay.js";
import { applyPurchases } from "./purchases.js";
import "./style.css";

/* ════════════════════════════════════════════════════════════════
   ZOMBIE ATTACK — a playable prototype
   Single player, wave survival, and nothing else: there is no
   multiplayer. This build exists to answer one question —
   is shooting these zombies fun on its own?
   ════════════════════════════════════════════════════════════════ */

let HALF = 31; // arena half-width — set by the chosen map

// Speeds are defined against each other on purpose: you out-walk a walker by
// a hair, and out-run a runner by a hair. Both margins are razor thin.
const WALKER_SPEED = 1.75;
const RUN_SPEED = 7.6;
const WALK_SPEED = WALKER_SPEED + 0.25; // 2.0 — barely faster than a shambler
const CROUCH_SPEED = 1; // sitting low: steady aim, no escape
const CROUCH_EYE = 0.95;
const DOUBLE_TAP = 0.32; // seconds between W presses that counts as a run
const EYE = 1.7;
const PLAYER_R = 0.42;
const GRAVITY = 22;

// ── points ───────────────────────────────────────────────────────
const PTS_HIT = 10; // per shot that lands on a zombie
const PTS_KILL = 60; // on top, when it drops
const PTS_KNIFE_KILL = 130; // knifing one is worth far more
const BOX_COST = 950;

// ── weapons ──────────────────────────────────────────────────────
// You start with two pistols and a knife. Everything else comes out of
// the supply crate upstairs.
const WEAPONS = [
  {
    // What you start a night with. Deliberately unremarkable: it is the thing
    // you are trying to stop using by wave four.
    id: "pistol",
    name: "Pistol",
    damage: 34,
    headMult: 3,
    rpm: 0.26,
    mag: 12,
    reserve: 90,
    pellets: 1,
    spread: 0.008,
    auto: false,
    reload: 1.1,
    recoil: 0.055,
    pickup: 6,
    volume: 0.5,
    tone: 780,
  },
  {
    // Damage is worked out at the moment it lands: always exactly enough
    // that wave N takes N hits.
    id: "knife",
    name: "Knife",
    melee: true,
    range: 2.6,
    headMult: 1,
    rpm: 0.42,
    mag: 0,
    reserve: 0,
    pellets: 1,
    spread: 0,
    auto: true,
    reload: 0,
    recoil: 0.07,
    pickup: 0,
    volume: 0.3,
    tone: 240,
  },


  {
    // Built, not bought. A wall of moving air that shreds whatever is close
    // and nothing that is not, and it has to be let go of before it cooks.
    id: "jetgun",
    name: "Wind Cannon",
    damage: 260,
    headMult: 1,
    rpm: 0.06,
    /*
     * Not a gun with a magazine: a jet of air that shreds whatever is close
     * and shoves it back, and gets hotter the longer it runs. Hold it down for
     * about four seconds and it overheats, and will not run again until it
     * has cooled. See windBlast.
     */
    // about six seconds of beam from full, about four to charge it back up
    wind: { range: 10, cone: 0.32, heatPerShot: 0.01, cool: 0.25 },
    infinite: true,
    mag: 1,
    reserve: 0,
    pellets: 1,
    spread: 0.16,
    auto: true,
    reload: 0.1,
    recoil: 0.02,
    pickup: 0,
    volume: 0.85,
    tone: 140,
    built: true,
  },



  // ── launchers ──
  {
    id: "rpg",
    name: "RPG",
    damage: 60,
    headMult: 1,
    rpm: 1.4,
    mag: 1,
    reserve: 9,
    pellets: 1,
    spread: 0.004,
    auto: false,
    reload: 3.2,
    recoil: 0.28,
    pickup: 1,
    volume: 0.9,
    tone: 190,
    projectile: { speed: 44, gravity: 3, radius: 9, damage: 320, colour: 0x8a7a6a },
  },


  // ── wonder weapons ──
  {
    id: "raygun",
    name: "Arc Pistol",
    damage: 40,
    headMult: 1,
    rpm: 0.18,
    mag: 20,
    reserve: 160,
    pellets: 1,
    spread: 0.006,
    auto: false,
    reload: 2.4,
    recoil: 0.09,
    pickup: 6,
    volume: 0.6,
    tone: 900,
    projectile: { speed: 38, gravity: 0, radius: 5, damage: 220, colour: 0x6bff8a },
  },
  {
    // The best gun in the game: a three round burst that kills anything
    // outright until wave 15, after which it merely hits very hard.
    id: "raygun2",
    name: "Arc Repeater",
    damage: 460,
    headMult: 1.5,
    rpm: 0.42,
    burst: 3,
    burstDelay: 0.075,
    oneShotUntil: 15,
    mag: 21,
    reserve: 168,
    pellets: 1,
    spread: 0.004,
    auto: false,
    reload: 2.2,
    recoil: 0.05,
    pickup: 7,
    volume: 0.55,
    tone: 1180,
    /*
     * It throws a bolt that goes off where it lands, the way the Arc Pistol
     * does — three of them a burst. Tighter radius than the Pistol's five
     * metres because three are in the air at once, and faster, since a burst
     * that arrives one shot at a time reads as a stutter.
     *
     * `oneShot` carries the wave-15 rule across: that used to live only on the
     * hitscan path, so making this a projectile would otherwise have quietly
     * dropped the thing the gun is known for.
     */
    projectile: {
      speed: 52,
      gravity: 0,
      radius: 3.6,
      damage: 460,
      colour: 0x9a6bff,
      oneShot: true,
    },
  },

  /*
   * The whole roster. rpm is seconds between shots, so it is 60 divided
   * by the rounds-per-minute figure; damage is set from shots-to-kill against
   * a hundred-health walker, which is how everything above is balanced.
   */
  {
    id: "mtar",
    name: "Kestrel",
    damage: 25,
    headMult: 2,
    rpm: 0.07,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.021,
    auto: true,
    reload: 2.1,
    recoil: 0.055,
    pickup: 6,
    volume: 0.6,
    tone: 520,
  },
  {
    id: "type25",
    name: "Type Nine",
    damage: 20,
    headMult: 2,
    rpm: 0.064,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.018,
    auto: true,
    reload: 2.2,
    recoil: 0.04,
    pickup: 6,
    volume: 0.58,
    tone: 540,
  },
  {
    id: "m27",
    name: "Warden",
    damage: 22,
    headMult: 2,
    rpm: 0.08,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.02,
    auto: true,
    reload: 2.2,
    recoil: 0.05,
    pickup: 6,
    volume: 0.6,
    tone: 500,
  },
  {
    id: "scarh",
    name: "Ridgeback",
    damage: 26,
    headMult: 2,
    rpm: 0.096,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.022,
    auto: true,
    reload: 2.4,
    recoil: 0.075,
    pickup: 6,
    volume: 0.68,
    tone: 430,
  },
  {
    id: "swat556",
    name: "Triplet",
    damage: 21,
    headMult: 2.2,
    rpm: 0.05,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.016,
    auto: false,
    reload: 2.3,
    recoil: 0.05,
    pickup: 6,
    volume: 0.6,
    tone: 560,
    burst: 3,
    burstDelay: 0.05,
  },
  {
    id: "faldsw",
    name: "Marksman DS",
    damage: 40,
    headMult: 2.4,
    rpm: 0.4286,
    mag: 25,
    reserve: 75,
    pellets: 1,
    spread: 0.014,
    auto: false,
    reload: 2.4,
    recoil: 0.1,
    pickup: 5,
    volume: 0.72,
    tone: 380,
  },
  {
    id: "smr",
    name: "Longshot",
    damage: 50,
    headMult: 2.6,
    rpm: 0.2667,
    mag: 20,
    reserve: 60,
    pellets: 1,
    spread: 0.011,
    auto: false,
    reload: 2.5,
    recoil: 0.11,
    pickup: 5,
    volume: 0.7,
    tone: 360,
  },
  {
    id: "msmc",
    name: "Hornet",
    damage: 25,
    headMult: 1.8,
    rpm: 0.0667,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.03,
    auto: true,
    reload: 2,
    recoil: 0.06,
    pickup: 7,
    volume: 0.5,
    tone: 640,
  },
  {
    id: "mp7",
    name: "Whipcrack",
    damage: 17,
    headMult: 1.8,
    rpm: 0.0574,
    mag: 40,
    reserve: 120,
    pellets: 1,
    spread: 0.026,
    auto: true,
    reload: 1.9,
    recoil: 0.04,
    pickup: 7,
    volume: 0.48,
    tone: 700,
  },
  {
    id: "pdw57",
    name: "Drumfire",
    damage: 20,
    headMult: 1.8,
    rpm: 0.075,
    mag: 50,
    reserve: 120,
    pellets: 1,
    spread: 0.028,
    auto: true,
    reload: 2.2,
    recoil: 0.05,
    pickup: 7,
    volume: 0.5,
    tone: 620,
  },
  {
    id: "skorpion",
    name: "Sting",
    damage: 22,
    headMult: 1.8,
    rpm: 0.064,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.042,
    auto: true,
    reload: 1.9,
    recoil: 0.05,
    pickup: 7,
    volume: 0.46,
    tone: 760,
  },
  {
    id: "chicom",
    name: "Trident",
    damage: 24,
    headMult: 1.8,
    rpm: 0.0429,
    mag: 36,
    reserve: 108,
    pellets: 1,
    spread: 0.032,
    auto: false,
    reload: 2,
    recoil: 0.05,
    pickup: 7,
    volume: 0.5,
    tone: 680,
    burst: 3,
    burstDelay: 0.043,
  },
  {
    id: "vectork10",
    name: "Sawtooth",
    damage: 21,
    headMult: 1.8,
    rpm: 0.05,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.034,
    auto: true,
    reload: 2,
    recoil: 0.05,
    pickup: 7,
    volume: 0.47,
    tone: 720,
  },
  {
    id: "peacekeeper",
    name: "Crossbreed",
    damage: 20,
    headMult: 2,
    rpm: 0.1,
    mag: 32,
    reserve: 96,
    pellets: 1,
    spread: 0.019,
    auto: true,
    reload: 2.1,
    recoil: 0.05,
    pickup: 6,
    volume: 0.55,
    tone: 580,
  },
  {
    /*
     * Bought at the main screen or not at all — it is kept out of the box, the
     * walls and the class builder on purpose. What you pay 500 coins for is a
     * machine gun that never stops: `infinite` skips the magazine decrement
     * and the reload, so the only thing between you and the next shot is the
     * fire rate. Damage is deliberately ordinary; the gift is uptime.
     */
    id: "infinitysprayer",
    name: "Infinity Sprayer",
    damage: 22,
    headMult: 2,
    rpm: 0.062,
    mag: 150,
    reserve: 0, // nothing to top up from: the magazine never goes down
    pellets: 1,
    spread: 0.03,
    auto: true,
    reload: 0,
    recoil: 0.05,
    pickup: 0,
    volume: 0.74,
    tone: 320,
    infinite: true,
  },

  /*
   * The Arc series: real guns rebuilt to fire charged rounds. Each is the gun
   * it is built on — the same handling, the same magazine — hitting several
   * times as hard, and every round bursts where it lands, catching whatever
   * is round it. Starter weapons only, for real money; the stronger, the
   * dearer. Your own bursts never hurt you, like every explosion here.
   */
  {
    id: "arcsmg",
    name: "Arc SMG",
    damage: 60,
    headMult: 1.8,
    rpm: 0.0667,
    mag: 40,
    reserve: 320,
    pellets: 1,
    spread: 0.028,
    auto: true,
    reload: 2,
    recoil: 0.055,
    pickup: 8,
    volume: 0.55,
    tone: 700,
    blast: { radius: 2.2, damage: 70, colour: 0x5fe8ff },
  },
  {
    id: "arcrifle",
    name: "Arc Rifle",
    damage: 75,
    headMult: 2,
    rpm: 0.064,
    mag: 30,
    reserve: 300,
    pellets: 1,
    spread: 0.016,
    auto: true,
    reload: 2.2,
    recoil: 0.04,
    pickup: 7,
    volume: 0.62,
    tone: 600,
    blast: { radius: 2.6, damage: 90, colour: 0x5fe8ff },
  },
  {
    id: "arcgunner",
    name: "Arc Gunner",
    damage: 95,
    headMult: 2,
    rpm: 0.0667,
    mag: 100,
    reserve: 600,
    pellets: 1,
    spread: 0.022,
    auto: true,
    reload: 4.4,
    recoil: 0.065,
    pickup: 10,
    volume: 0.78,
    tone: 360,
    blast: { radius: 3, damage: 120, colour: 0xb86bff },
  },
  {
    id: "arcexploder",
    name: "Arc Exploder",
    damage: 200,
    headMult: 1,
    rpm: 1.6,
    mag: 1,
    reserve: 12,
    pellets: 1,
    spread: 0.004,
    auto: false,
    reload: 3.4,
    recoil: 0.32,
    pickup: 1,
    volume: 1,
    tone: 150,
    /*
     * A very, very, very, very big explosion: as much ground as half the
     * Forest. The Forest is 144 m square, 20,736 m², so half is 10,368 m², and
     * a circle that size has a radius of sqrt(10368 / π) = 57.4 m.
     */
    projectile: { speed: 40, gravity: 2.5, radius: 57.4, damage: 2600, colour: 0xff7a2a },
  },
  {
    id: "infinityarcer",
    name: "Infinity Arcer",
    damage: 80,
    headMult: 2,
    rpm: 0.062,
    mag: 150,
    reserve: 0, // like the Sprayer: the magazine never goes down
    pellets: 1,
    spread: 0.026,
    auto: true,
    reload: 0,
    recoil: 0.05,
    pickup: 0,
    volume: 0.8,
    tone: 340,
    infinite: true,
    blast: { radius: 2.8, damage: 110, colour: 0xffb030 },
  },
  {
    id: "lsat",
    name: "Anvil",
    damage: 24,
    headMult: 2,
    rpm: 0.0828,
    mag: 100,
    reserve: 300,
    pellets: 1,
    spread: 0.024,
    auto: true,
    reload: 4.4,
    recoil: 0.06,
    pickup: 9,
    volume: 0.72,
    tone: 300,
  },
  {
    id: "qbb",
    name: "Quickstep",
    damage: 21,
    headMult: 2,
    rpm: 0.075,
    mag: 75,
    reserve: 225,
    pellets: 1,
    spread: 0.026,
    auto: true,
    reload: 3.8,
    recoil: 0.055,
    pickup: 9,
    volume: 0.7,
    tone: 340,
  },
  {
    id: "hamr",
    name: "Hammerhead",
    damage: 26,
    headMult: 2,
    rpm: 0.0667,
    mag: 100,
    reserve: 300,
    pellets: 1,
    spread: 0.024,
    auto: true,
    reload: 4.4,
    recoil: 0.07,
    pickup: 9,
    volume: 0.74,
    tone: 320,
  },
  {
    id: "mk48",
    name: "Sledge",
    damage: 32,
    headMult: 2,
    rpm: 0.096,
    mag: 100,
    reserve: 300,
    pellets: 1,
    spread: 0.028,
    auto: true,
    reload: 4.8,
    recoil: 0.09,
    pickup: 9,
    volume: 0.8,
    tone: 280,
  },
  {
    id: "r870",
    name: "Breacher",
    damage: 20,
    headMult: 2,
    rpm: 1,
    mag: 8,
    reserve: 40,
    pellets: 8,
    spread: 0.08,
    auto: false,
    reload: 3.4,
    recoil: 0.16,
    pickup: 4,
    volume: 0.8,
    tone: 300,
  },
  {
    id: "s12",
    name: "Autoshell",
    damage: 13,
    headMult: 2,
    rpm: 0.25,
    mag: 8,
    reserve: 40,
    pellets: 8,
    spread: 0.09,
    auto: true,
    reload: 3.6,
    recoil: 0.1,
    pickup: 4,
    volume: 0.72,
    tone: 320,
  },
  {
    id: "m1216",
    name: "Roundhouse",
    damage: 12,
    headMult: 2,
    rpm: 0.2,
    mag: 24,
    reserve: 48,
    pellets: 7,
    spread: 0.095,
    auto: false,
    reload: 4.2,
    recoil: 0.09,
    pickup: 4,
    volume: 0.74,
    tone: 290,
    burst: 4,
    burstDelay: 0.09,
  },
  {
    id: "krm262",
    name: "Twinbore",
    damage: 26,
    headMult: 2,
    rpm: 1.0909,
    mag: 2,
    reserve: 32,
    pellets: 12,
    spread: 0.1,
    auto: false,
    reload: 2.6,
    recoil: 0.2,
    pickup: 4,
    volume: 0.88,
    tone: 250,
  },
  {
    id: "olympia",
    name: "Sidebyside",
    damage: 24,
    headMult: 2,
    rpm: 0.6667,
    mag: 2,
    reserve: 32,
    pellets: 11,
    spread: 0.105,
    auto: false,
    reload: 2.2,
    recoil: 0.19,
    pickup: 4,
    volume: 0.86,
    tone: 260,
  },
  {
    id: "stakeout",
    name: "Trenchgun",
    damage: 30,
    headMult: 2,
    rpm: 0.8,
    mag: 5,
    reserve: 35,
    pellets: 10,
    spread: 0.115,
    auto: false,
    reload: 3.2,
    recoil: 0.18,
    pickup: 4,
    volume: 0.9,
    tone: 240,
  },
  {
    id: "dsr50",
    name: "Longrifle",
    damage: 150,
    headMult: 2,
    rpm: 1.3333,
    mag: 5,
    reserve: 30,
    pellets: 1,
    spread: 0.002,
    auto: false,
    reload: 3.4,
    recoil: 0.24,
    pickup: 3,
    volume: 0.9,
    tone: 200,
  },
  {
    id: "ballista",
    name: "Hushed",
    damage: 140,
    headMult: 2,
    rpm: 1.0909,
    mag: 5,
    reserve: 30,
    pellets: 1,
    spread: 0.002,
    auto: false,
    reload: 3,
    recoil: 0.22,
    pickup: 3,
    volume: 0.88,
    tone: 210,
  },
  {
    id: "xpr50",
    name: "Marksman X",
    damage: 60,
    headMult: 2.4,
    rpm: 0.3333,
    mag: 10,
    reserve: 40,
    pellets: 1,
    spread: 0.005,
    auto: false,
    reload: 3,
    recoil: 0.16,
    pickup: 4,
    volume: 0.82,
    tone: 230,
  },
  {
    id: "fiveseven",
    name: "Sidearm F",
    damage: 25,
    headMult: 2.4,
    rpm: 0.1,
    mag: 20,
    reserve: 80,
    pellets: 1,
    spread: 0.012,
    auto: false,
    reload: 1.5,
    recoil: 0.05,
    pickup: 6,
    volume: 0.45,
    tone: 820,
  },
  {
    id: "tac45",
    name: "Heavy .45",
    damage: 42,
    headMult: 2.6,
    rpm: 0.16,
    mag: 8,
    reserve: 48,
    pellets: 1,
    spread: 0.014,
    auto: false,
    reload: 1.6,
    recoil: 0.08,
    pickup: 6,
    volume: 0.55,
    tone: 700,
  },
  {
    id: "b23r",
    name: "Burstfire",
    damage: 22,
    headMult: 2.4,
    rpm: 0.06,
    mag: 18,
    reserve: 72,
    pellets: 1,
    spread: 0.016,
    auto: false,
    reload: 1.5,
    recoil: 0.05,
    pickup: 6,
    volume: 0.48,
    tone: 860,
  },
  {
    id: "kap40",
    name: "Spitfire",
    damage: 15,
    headMult: 2,
    rpm: 0.05,
    mag: 30,
    reserve: 90,
    pellets: 1,
    spread: 0.02,
    auto: true,
    reload: 1.6,
    recoil: 0.035,
    pickup: 7,
    volume: 0.42,
    tone: 900,
  },
  {
    id: "executioner",
    name: "Handcannon",
    damage: 18,
    headMult: 2,
    rpm: 0.2,
    mag: 5,
    reserve: 30,
    pellets: 6,
    spread: 0.09,
    auto: false,
    reload: 2.4,
    recoil: 0.14,
    pickup: 4,
    volume: 0.7,
    tone: 420,
  },
];

const weaponById = (id) => WEAPONS.find((w) => w.id === id) ?? WEAPONS[0];

/*
 * What the supply crate can hand you — never a pistol, never the knife.
 * Repeats are the weighting: the Mark 2 appears once, so it is rare.
 */
/* ── aiming down the sights ──────────────────────────────────── */

/*
 * A pistol is meant to be quick and a shotgun does not care where it is
 * pointed, so neither gets sights. Everything else does, and how far it pulls
 * the world in depends on what it is: a sniper brings it right up, a submachine
 * gun barely at all.
 */
const NO_SIGHTS = new Set(["knife"]); // everything but the knife has sights

/*
 * How much closer each gun brings the world, as a magnification. A pistol or a
 * shotgun barely bothers — you are lining up, not reaching out — and a sniper
 * does what a sniper is for.
 */
const MAGNIFY = {
  // pistols and shotguns barely magnify; a sniper does what a sniper is for
  pistol: 1.5, raygun: 1.5,
  fiveseven: 1.5, tac45: 1.5, b23r: 1.5, kap40: 1.5, executioner: 1.5,
  r870: 1.5, s12: 1.5, m1216: 1.5, krm262: 1.5, olympia: 1.5, stakeout: 1.5,
  dsr50: 6, ballista: 6, xpr50: 6,
};
const hasSights = (w) => !!w && !NO_SIGHTS.has(w.id);
const magnifyOf = (w) => (hasSights(w) ? (MAGNIFY[w.id] ?? 3) : 1);
const zoomOf = (w) => 1 / magnifyOf(w);

const AIM_SPREAD = 0.22; // what is left of the cone once you are on the sights
const AIM_WALK = 0.55; // you move like this while looking down them

const aim = { held: false, k: 0, sens: 1 }; // k eases 0 → 1 so nothing snaps
const aiming = () => aim.k > 0.02 && hasSights(curWeapon());
const setAiming = (on) => { aim.held = on; };

const BOX_POOL = [
  "msmc", "msmc", "vectork10", "vectork10", "skorpion", "skorpion",
  "type25", "type25", "m27", "m27", "scarh", "scarh",
  "r870", "r870", "s12", "s12",
  "tac45", "tac45", "ballista", "ballista",
  "qbb", "hamr", "mk48",
  "rpg", "m1216", "krm262", "raygun",
  // one entry each: the box is the only way to either of these now
  "raygun2", "jetgun",
];

/** Two pistols and a knife — the same three every run starts with. */
/*
 * Two pistols and no third slot. The knife used to sit in one, which meant a
 * third of your loadout was a weapon you switched to by accident and never on
 * purpose. It is on Q now — always there, never in the way.
 */
/*
 * What you drop in holding — two pistols unless you have bought otherwise.
 *
 * This runs while the module is still being evaluated (the `game` object calls
 * it), so everything it touches must already exist: `packedVersion` and
 * `weaponById` are hoisted function declarations, and the starter state is an
 * import, which is resolved before any of this file runs.
 */
function startingSlots() {
  const build = (id) => {
    const w = weaponById(id);
    const slot = { id, mag: w.mag, reserve: w.reserve };
    // paid for at the main screen: it comes out of the ground already upgraded
    if (hasUpgrade() && !w.melee) {
      slot.up = packedVersion(id);
      slot.mag = slot.up.mag;
      slot.reserve = slot.up.reserve;
    }
    return slot;
  };
  // two unless more have been bought, and never more than the ten on offer
  return Array.from({ length: maxSlots() }, (_, i) => build(pickFor(i)));
}

/*
 * A slot holds an id, its ammo, and — once it has been through the
 * The Upgrader — an `up` object of upgraded stats. Everything that wants to
 * know what a gun does asks here rather than looking the id up itself, so an
 * upgraded gun behaves like the upgrade everywhere at once.
 */
const weaponFor = (slot) => slot?.up ?? weaponById(slot?.id ?? "fiveseven");
const curSlot = () => game.slots[game.weapon];
const curWeapon = () => weaponFor(curSlot());

const PAP_COST = 5000;
const PAP_REFILL = 2500; // topping up a gun that has already been through it

// what the machine does to a gun
function packedVersion(id) {
  const w = weaponById(id);
  return {
    ...w,
    id: w.id,
    // an upgraded gun keeps its own name: the Upgrader changes what it does, not what it is called
    name: w.name,
    damage: w.damage * 2,
    // the rocket and the ray guns do their damage in the blast, not the hit
    projectile: w.projectile ? { ...w.projectile, damage: w.projectile.damage * 2 } : w.projectile,
    // and an Arc round's burst hits twice as hard as well as the round itself
    blast: w.blast ? { ...w.blast, damage: w.blast.damage * 2 } : w.blast,
    // the Wind Cannon upgraded: a longer battery and a longer reach
    wind: w.wind ? { ...w.wind, heatPerShot: w.wind.heatPerShot * 0.6, range: w.wind.range * 1.2, cool: w.wind.cool * 1.25 } : w.wind,
    mag: Math.round(w.mag * 2),
    reserve: Math.round(w.reserve * 2),
    spread: w.spread * 0.75,
    recoil: w.recoil * 0.8,
    reload: w.reload * 0.85,
    pickup: Math.round(w.pickup * 1.6),
    packed: true,
  };
}


/* ── crash reporting ──────────────────────────────────────────
 * A thrown error used to leave a dead screen with no explanation.
 * Now it says what broke, on screen and in the console.
 */
function fatal(what, err) {
  const msg = `${what}: ${err?.message ?? err}
${err?.stack ?? ""}`;
  console.error("[zombie attack]", msg);
  let el = document.getElementById("fatal");
  if (!el) {
    el = document.createElement("div");
    el.id = "fatal";
    el.style.cssText =
      "position:fixed;left:0;right:0;bottom:0;z-index:999;background:#5a0d0d;" +
      "color:#fff;font:12px/1.6 ui-monospace,monospace;padding:14px;" +
      "white-space:pre-wrap;max-height:50vh;overflow:auto;border-top:2px solid #ff5a5a";
    document.body.appendChild(el);
  }
  el.textContent = el.textContent ? `${el.textContent}

— then —
${msg}` : msg;
}

addEventListener("error", (e) =>
  fatal("uncaught", e.error ?? { message: `${e.message} @ ${e.filename}:${e.lineno}` }),
);
addEventListener("unhandledrejection", (e) => fatal("promise", e.reason));
// ── dom ──────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const ui = {
  hud: $("hud"),
  minimap: $("minimap"),
  crosshair: $("crosshair"),
  healthBar: $("health-bar"),
  healthText: $("health-text"),
  weaponName: $("weapon-name"),
  mag: $("mag"),
  reserve: $("reserve"),
  reloading: $("reloading"),
  wave: $("wave"),
  points: $("points"),
  prompt: $("prompt"),
  bonus: $("bonus"),
  flash: $("flash"),
  kills: $("kills"),
  remaining: $("remaining"),
  loadout: $("loadout"),
  toast: $("toast"),
  banner: $("banner"),
  vignette: $("vignette"),
  lobby: $("lobby"),
  lobbyPanel: $("lobby-panel"),
  settingsSub: $("settings-sub"),
  pause: $("pause"),
  dead: $("dead"),
  deadWave: $("dead-wave"),
  deadKills: $("dead-kills"),
};

// ── audio (synthesised in src/audio.js — no asset files to ship) ──
function audio() {
  return unlockAudio();
}

/*
 * The names every call site already uses, onto the new instruments. Things
 * that happen somewhere in the world take where it happened, so they are
 * heard from that direction; a number (an old distance) still works and just
 * plays flat.
 */
const atPos = (where) => (where && where.isVector3 ? where : null);
const sfx = {
  shot: (w) => playShot(w),
  shotAt: (where, kind = "rifle", vol = 0.7) => playShotAt(where, kind, vol),
  dryFire: () => playUi("dry"),
  reload: () => playUi("reload"),
  flesh: (where) => playFlesh(atPos(where), false),
  headshot: (where) => playFlesh(atPos(where), true),
  growl: (where, seed) => playZombieVoice(atPos(where), seed, "growl"),
  screech: (where, seed) => playZombieVoice(atPos(where), seed, "screech"),
  zombieDeath: (where, seed) => playZombieVoice(atPos(where), seed, "death"),
  shuffle: (where, heavy) => playShuffle(where, heavy),
  step: (running) => playStep(running),
  hurt: () => playHurt(),
  unlock: () => playUi("unlock"),
  waveClear: () => playUi("unlock"),
  death: () => playUi("death"),
  swap: () => playUi("swap"),
  click: () => playUi("click"),
  kill: () => playUi("kill"),
  explosion: (where) => playExplosion(atPos(where)),
  arcBurst: (where) => playArcBurst(atPos(where)),
  dig: (where) => playDig(atPos(where)),
  hero: (kind, arg) => playHero(kind, arg),
};

// ── renderer / scene ─────────────────────────────────────────────
const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
/*
 * Resolution, the shadow map and how much of the post chain runs all come
 * from the graphics preset. Film tone mapping throughout: three applies it
 * when drawing straight to the screen (Low), and the grade pass applies the
 * same curve itself when the frame goes through the post chain.
 */
const pixelRatio = () => Math.min(devicePixelRatio, preset().maxDpr) * preset().pixelRatio;
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1018);
scene.fog = new THREE.FogExp2(0x0a1018, 0.021);

/* The sky dome, the post chain and the baked surfaces — see src/gfx. */
const sky = createSky();
scene.add(sky.dome);
const post = createPost(renderer);
setBodyDetail(preset().body);
bakeSurfaces(renderer, preset().texture);

/*
 * Which way you are looking at yourself. C cycles them.
 */
const VIEWS = [
  { name: "First person", dist: 0, lift: 0 },
  { name: "Third person", dist: 4.2, lift: 0.5 },
  { name: "Third person, front", dist: 3.4, lift: 0.4 },
];
const view = { mode: 0 };

/*
 * A second camera, purely for looking.
 *
 * The first version moved and turned the one camera for everything, and the
 * front view called lookAt on it to face back at the player. That camera is
 * also the one PointerLockControls drives and the one every shot is traced
 * from — so each frame read back its own output: getWorldDirection returned
 * where lookAt had just pointed it rather than where the mouse was, the two
 * fought, and the picture juddered. That judder is what felt like lag.
 *
 * So there are two now. `camera` is where you are aiming: the mouse turns it,
 * bullets leave it, and nothing else ever writes to it. `viewCam` is what the
 * frame is drawn through, and in first person it simply copies the other one.
 */

let playerBody = null;
let bodySkinId = null;
let bodyStep = 0;

/*
 * Built the first time somebody looks at themselves, using the same soldier
 * build as the prisoner, wearing the skin you have equipped. Never in the
 * hitbox list — you cannot shoot yourself, and a body in the way of your own
 * raycast would eat every shot you fired in third person.
 */
/*
 * Built the first time somebody looks at themselves, wearing whatever skin is
 * equipped — the same colours the character on the main screen is painted in,
 * so the skin you paid for is the one standing in front of you rather than a
 * generic operator. Rebuilt when the skin changes, since it is one mesh and
 * cheaper to make again than to keep in step.
 */
function buildPlayerBody() {
  const s = skinById(wallet.equipped);
  // the sculpted soldier, wearing your skin and gear
  const model = buildSoldier(s.primary ?? 0x4a5a6a, s);
  playerBody = model.group;
  bodySkinId = wallet.equipped;
  playerBody.userData = { rig: model.rig, gun: model.gun, gripR: model.gripR, gripL: model.gripL };
  scene.add(playerBody);
}

const HIP_FOV = 76;
const ADS_EYE = 0.34; // metres from the eye to the rear sight, down the sights
/*
 * A gun whose sights sit low on the barrel — the double-barrels, the Stakeout,
 * the pump — has its trigger hand only a few centimetres under the line of
 * sight, so at the usual distance the hand sat in the middle of the picture.
 * Those are held further out instead: their hand at least this far away.
 * Rifles put the hand 25° or more under the crosshair and never need it.
 */
const ADS_HAND_ANGLE = (15.5 * Math.PI) / 180;
const ADS_HAND_OUT = 0.46;

/* Where the trigger hand sits on a weapon model, in its own group's frame. Worked out once. */
function gripOf(vmm) {
  if (vmm._grip !== undefined) return vmm._grip;
  vmm._grip = null;
  if (vmm.gripR && vmm.rig) {
    vmm.rig.updateMatrixWorld(true);
    const g = vmm.rig.worldToLocal(vmm.gripR.getWorldPosition(new THREE.Vector3())).multiplyScalar(vmm.scale);
    vmm._grip = { y: g.y, z: g.z };
  }
  return vmm._grip;
}
const camera = new THREE.PerspectiveCamera(
  HIP_FOV,
  innerWidth / innerHeight,
  0.1,
  260,
);
scene.add(camera);

/*
 * The camera the frame is actually drawn through. Made here, beside the one it
 * shadows, because it needs HIP_FOV — declaring it earlier is the same
 * declaration-order trap that has now bitten this file five times.
 */
const viewCam = new THREE.PerspectiveCamera(HIP_FOV, innerWidth / innerHeight, 0.1, 260);

/*
 * Every combat effect — blood, decals, tracers, flashes, casings, impacts,
 * explosions, fire and smoke — pooled in src/gfx/fx.js and drawn in a few
 * calls. Made here, beside the camera it faces.
 */
const fx = createFx({ scene, camera: viewCam, renderer, quality: gfx.level });
const FX_UP = new THREE.Vector3(0, 1, 0);
// drops of blood land on whatever is underfoot, crates and roofs included
fx.groundAt = (x, z) => groundHeightAt({ x, z }, 0.05, 40);

const controls = new PointerLockControls(camera, document.body);

/*
 * Taking the mouse, without making a fuss if the browser says no.
 *
 * Chrome refuses a lock that is already held or asked for again too soon after
 * an Escape, and refuses by rejecting a promise — which surfaces as an
 * unhandled rejection and, before this, as an error the player could see. It
 * is never worth stopping for: the game plays on, the mouse is just free.
 */
let lockPending = false;
function grabMouse() {
  // pointerLockElement is still null while a request is in flight, so that
  // alone does not stop us asking twice — which is itself a refusal
  if (touchMode || document.pointerLockElement || lockPending) return;
  lockPending = true;
  setTimeout(() => (lockPending = false), 500);
  try {
    // asking the element directly: PointerLockControls returns nothing to
    // catch on, and an uncaught refusal used to reach the player as an error
    const p = document.body.requestPointerLock();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } catch {
    /* the mouse stays free; nothing else changes */
  }
}

/*
 * Bloom: light that spills past the thing making it.
 *
 * It is the difference between a bright orange rectangle and lava that is
 * actually hot — the glow is what your eye reads as brightness, because a
 * screen cannot get brighter than white and has to cheat. Muzzle flashes, the
 * perk machines, the Upgrader and the lava all light up because of it.
 *
 * It costs frame time rather than download, which is the opposite of the
 * trade everything else here makes, so it is turned off on a tablet where the
 * frame rate is the thing under pressure. On a laptop it is nearly free.
 */
let composer = null;

/*
 * The post chain now lives in src/gfx/post.js and is sized and configured
 * from the graphics preset. `composer` stays as the flag the rest of the file
 * checks.
 */
function buildComposer() {
  const cfg = { ...preset() };
  if (!renderer.capabilities.isWebGL2) cfg.post = false;
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
  post.setConfig(cfg);
  composer = post;
  // Super Low draws the way the game first did, with no film curve on the colours
  renderer.toneMapping = cfg.retro ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.retro ? 1 : frameState.exposure ?? 1.05;
  // the shadow map follows the preset too
  if (moonLight) {
    moonLight.shadow.mapSize.set(cfg.shadowSize, cfg.shadowSize);
    moonLight.shadow.map?.dispose();
    moonLight.shadow.map = null;
  }
  // with the deferred fog doing the work, materials must not fog themselves
  // as well — and without it they must
  syncFog();
}

let moonLight = null;
let fogLook = { color: new THREE.Color(0x0a1018), density: 0.021 };

/** Whichever fog the current preset uses: deferred in post, or three's own. */
function syncFog() {
  if (post.enabled) scene.fog = null;
  else scene.fog = new THREE.FogExp2(fogLook.color, fogLook.density);
}

addEventListener("resize", () => {
  camera.aspect = viewCam.aspect = lobbyCam.aspect = innerWidth / innerHeight;
  viewCam.updateProjectionMatrix();
  camera.updateProjectionMatrix();
  lobbyCam.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
});

/*
 * One frame through whichever path the preset allows. `look` carries what the
 * post chain needs to know about this moment: fog, the moon, how far down the
 * sights you are and how hurt.
 */
const frameState = {
  time: 0,
  fog: { color: new THREE.Color(), density: 0.02, falloff: 0.11, base: 0 },
  moonDir: new THREE.Vector3(0, 1, 0),
  moonCol: new THREE.Color(0xa8c0e0),
  wind: new THREE.Vector2(1, 0.35),
  ads: 0,
  focus: 12,
  hurt: 0,
  damage: 0,
  motionBlur: false,
  exposure: 1.05,
  rays: 1,
  grade: "forest",
};
let gradeNow = null;
// the sky of the map being played, for choosing its night or daytime sounds
let mapLook = null;
let ambientNow = null;

// sound may only start after a gesture: the first click or key anywhere wakes it
for (const ev of ["pointerdown", "keydown", "touchstart"]) addEventListener(ev, () => unlockAudio(), { once: true, capture: true });

/* The main screen has no fog and its own grade. */
const lobbyState = {
  time: 0,
  fog: null,
  moonDir: new THREE.Vector3(0.5, 0.7, 0.5).normalize(),
  moonCol: new THREE.Color(0x9fb4e0),
  wind: new THREE.Vector2(1, 0),
  ads: 0,
  hurt: 0,
  damage: 0,
  motionBlur: false,
  exposure: 1.1,
  rays: 0,
  grade: "lobby",
};

function renderFrame(sc, cam, state = frameState) {
  if (state.grade && state.grade !== gradeNow) {
    gradeNow = state.grade;
    post.setGrade(gradeNow);
  }
  if (post.enabled) post.render(sc, cam, state);
  else {
    renderer.setRenderTarget(null);
    renderer.render(sc, cam);
  }
}

// ── difficulty ───────────────────────────────────────────────────
// Each level scales four independent things, so "hard" is not just
// "more health" — they hit harder, arrive sooner and move quicker.
const DIFFICULTIES = [
  { id: "easy", label: "EASY", blurb: "Fewer, slower, softer.", damage: 0.6, count: 0.7, speed: 0.85, health: 0.75, rate: 1.3, coins: 5, rarity: 0.6 },
  { id: "normal", label: "NORMAL", blurb: "The intended fight.", damage: 1, count: 1, speed: 1, health: 1, rate: 1, coins: 10, rarity: 1 },
  { id: "hard", label: "HARD", blurb: "Harder hits, bigger waves.", damage: 1.5, count: 1.35, speed: 1.15, health: 1.45, rate: 0.78, coins: 15, rarity: 1.8 },
  { id: "insane", label: "INSANE", blurb: "You will die.", damage: 2.2, count: 1.8, speed: 1.38, health: 2.1, rate: 0.55, coins: 25, rarity: 3 },
];

// ── maps ─────────────────────────────────────────────────────────
const obstacles = []; // collision volumes
const blockers = []; // meshes that stop bullets
const fires = [];
const mysteryBoxes = [];
let mapGroup = null;
let mapDef = null;

/*
 * Props. `y` is the bottom of the piece, so a roof can float above a doorway
 * and you walk underneath it. `clip:false` means no collision at all — used
 * for tree canopies well over your head.
 */
const box = (x, z, w, h, d, c, r = 0, y = 0, clip = true) => ({
  t: "box", x, z, w, h, d, c, r, y, clip,
});
const cyl = (x, z, rt, rb, h, c, y = 0, clip = true) => ({
  t: "cyl", x, z, rt, rb, h, c, y, clip,
});
const cone = (x, z, rad, h, c, y = 0, clip = false) => ({
  t: "cone", x, z, rad, h, c, y, clip,
});

// Real woodland is not one green: canopies, trunks and stone all vary, and
// nothing stands perfectly upright.
const CANOPY = [0x2f4a2b, 0x375733, 0x27401f, 0x3d5c34, 0x33502c, 0x2a4726];
const TRUNK = [0x3d2f22, 0x463527, 0x33281d, 0x4a3a2a];
const ROCK = [0x5f6167, 0x6b6d72, 0x54565b, 0x74766f, 0x646259];
const pickOf = (arr, rnd) => arr[Math.min(arr.length - 1, (rnd() * arr.length) | 0)];

/*
 * A tree: a leaning trunk, and a mark saying where its crown goes. The trunk
 * is collision and merges with the rest of the map; the crown — leaf clumps
 * that sway in the wind — is drawn by src/gfx/foliage.js, which collects the
 * marks when the map is built. The three stacked cones it used to be were the
 * single most obviously fake thing in the game.
 */
function tree(x, z, scale = 1, rnd = Math.random) {
  const trunkH = 3.4 * scale;
  const lean = (rnd() - 0.5) * 0.16;
  const near = pickOf(CANOPY, rnd);
  pickOf(CANOPY, rnd); // the far canopy's colour, still drawn so the map's seeds do not move
  return [
    { ...cyl(x, z, 0.22 * scale, 0.44 * scale, trunkH, pickOf(TRUNK, rnd)), tilt: lean },
    { t: "canopy", x, z, y: 0, h: trunkH, rad: 2.4 * scale, lean, colour: near, clip: false },
  ];
}

/** A dead one — bare trunk, broken limbs, no canopy. */
function deadTree(x, z, scale = 1, rnd = Math.random) {
  const h = 4.2 * scale;
  return [
    { ...cyl(x, z, 0.14 * scale, 0.4 * scale, h, 0x3a3028), tilt: (rnd() - 0.5) * 0.3 },
    { ...box(x, z, 2.2 * scale, 0.16, 0.16, 0x3a3028, rnd() * 3, h * 0.62), tilt: 0.4, clip: false },
    { ...box(x, z, 1.6 * scale, 0.14, 0.14, 0x3a3028, rnd() * 3, h * 0.82), tilt: -0.5, clip: false },
  ];
}

/** A rock cluster: a few angled slabs of stone with moss on the crown. */
function rocks(x, z, scale, rnd) {
  const out = [];
  const count = 2 + ((rnd() * 4) | 0);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * 1.7 * scale;
    const s = (0.6 + rnd() * 1.2) * scale;
    out.push({
      ...box(
        x + Math.cos(a) * d,
        z + Math.sin(a) * d,
        s * 1.5,
        s * (0.45 + rnd() * 0.85),
        s * 1.2,
        pickOf(ROCK, rnd),
        rnd() * 3,
      ),
      tilt: (rnd() - 0.5) * 0.22,
    });
  }
  // moss catches the light on top and breaks up the grey
  out.push(box(x, z, scale * 1.4, 0.12, scale * 1.2, 0x3f5a34, rnd() * 3, scale * 0.7));
  return out;
}

const rngFrom = (seed) => {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

const pickR = (arr, rnd) => arr[Math.min(arr.length - 1, (rnd() * arr.length) | 0)];

const HOUSE_PALETTES = [
  [0xa89880, 0x8a6a52],
  [0x9c8f7a, 0x7d5a46],
  [0xb2a68e, 0x8f6b50],
  [0x8e8272, 0x6f5442],
  [0xc0b49c, 0x9a7358],
];

const CONCRETE = [0x9a9287, 0x8e8579, 0xa39a8d, 0x8a8478, 0xb0a89a];

/**
 * One run of ruined wall, divided into bays. Each bay comes out solid,
 * windowed, crumbled to waist height, or blown away entirely — so no two
 * facades in the game are the same.
 */
function ruinWall(cx, cz, axis, len, h, t, colour, rnd, opts = {}) {
  const gap = opts.gap ?? 0.18;
  const low = opts.low ?? 0.15;
  const y = opts.y ?? 0;
  const out = [];
  const bays = Math.max(3, Math.round(len / 2.6));
  const bw = len / bays;

  for (let i = 0; i < bays; i++) {
    const o = -len / 2 + bw * (i + 0.5);
    const px = axis === "x" ? cx + o : cx;
    const pz = axis === "x" ? cz : cz + o;
    const w = axis === "x" ? bw : t;
    const d = axis === "x" ? t : bw;
    const roll = rnd();

    if (roll < gap) continue; // blown open — walk straight through
    if (roll < gap + low) {
      out.push(box(px, pz, w, 1.3, d, colour, 0, y)); // crumbled to waist
    } else if (roll < gap + low + 0.44) {
      out.push(box(px, pz, w, 0.95, d, colour, 0, y)); // sill
      out.push(box(px, pz, w, Math.max(0.4, h - 2.25), d, colour, 0, y + 2.25));
    } else {
      out.push(box(px, pz, w, h, d, colour, 0, y)); // intact
    }
  }
  return out;
}

/* ── the buried town ─────────────────────────────────────────── */

const TIMBER = [0x4a3728, 0x55402e, 0x3d2e22, 0x5e4632];
const PLANK = 0x6b5233;
const ADOBE = 0x8a7355;

/*
 * A Western storefront. The false front is the whole trick of the style: a
 * flat parapet carried up past the roofline so a single-storey shed looks like
 * a two-storey building from the street. Underneath it is a porch on posts and
 * a boardwalk, then one room you can walk into.
 *
 * `face` is the direction the front looks: 0 towards +z, PI towards -z.
 */
function storefront(x, z, w, d, seed, face = 0, opts = {}) {
  const rnd = rngFrom(seed);
  const wall = pickOf(TIMBER, rnd);
  const H = opts.h ?? 3.4;
  const T = 0.4;
  const hw = w / 2;
  const hd = d / 2;
  const p = [];

  // which way is "out the front" in world terms
  const fx = Math.sin(face);
  const fz = Math.cos(face);
  const sx = fz; // along the frontage
  const sz = -fx;
  const at = (along, out, y = 0, ...rest) => [x + sx * along + fx * out, z + sz * along + fz * out, ...rest, y];

  const axis = Math.abs(fz) > 0.5 ? "x" : "z";
  const cross = axis === "x" ? "z" : "x";

  // front wall, split around a doorway
  const doorW = 2.6;
  const run = (w - doorW) / 2;
  for (const side of [-1, 1]) {
    const [px, pz] = at(side * (doorW / 2 + run / 2), hd);
    p.push(...ruinWall(px, pz, axis, run, H, T, wall, rnd, { gap: 0.1, low: 0.12 }));
  }
  // and the three that are not the front
  {
    const [bx, bz] = at(0, -hd);
    p.push(...ruinWall(bx, bz, axis, w, H, T, wall, rnd, { gap: 0.2, low: 0.16 }));
  }
  for (const side of [-1, 1]) {
    const [px, pz] = at(side * hw, 0);
    p.push(...ruinWall(px, pz, cross, d, H, T, wall, rnd, { gap: 0.16, low: 0.14 }));
  }

  // the false front: a flat parapet carried up over the roofline
  {
    const [px, pz] = at(0, hd);
    p.push(box(px, pz, axis === "x" ? w + 0.5 : T, 1.9, axis === "x" ? T : w + 0.5, wall, 0, H));
    p.push(box(px, pz, axis === "x" ? w + 0.9 : 0.55, 0.28, axis === "x" ? 0.55 : w + 0.9, PLANK, 0, H + 1.9));
  }

  // roof over the room, and the porch out front on its posts
  {
    const [rx, rz] = at(0, 0);
    p.push({ ...box(rx, rz, w - 0.3, 0.26, d - 0.3, PLANK, 0, H), clip: true });
    const [px, pz] = at(0, hd + 1.5);
    p.push({ ...box(px, pz, axis === "x" ? w : 3.2, 0.22, axis === "x" ? 3.2 : w, PLANK, 0, 3.1), clip: false });
    // boardwalk — low enough to step straight onto
    p.push(box(px, pz, axis === "x" ? w + 1 : 3.4, 0.3, axis === "x" ? 3.4 : w + 1, PLANK));
    for (const side of [-1, 1]) {
      const [cx2, cz2] = at(side * (hw - 0.4), hd + 2.8);
      p.push(box(cx2, cz2, 0.28, 3.1, 0.28, wall));
    }
  }

  // something inside, so it is a room and not a shed
  const [ix, iz] = at(-hw * 0.45, -hd * 0.35);
  p.push(box(ix, iz, 2.4, 1.1, 0.7, PLANK)); // counter
  const [jx, jz] = at(hw * 0.5, -hd * 0.5);
  p.push(box(jx, jz, 0.5, 2.1, 1.6, wall)); // shelving
  if (rnd() > 0.4) {
    const [kx, kz] = at(hw * 0.2, hd * 0.2);
    p.push(box(kx, kz, 1.4, 0.75, 0.9, PLANK, rnd() * 3)); // table
  }
  return p;
}

/*
 * The church: a long nave under a pitched roof, a steeple over the door, and
 * pews you can break line of sight behind.
 */
function chapel(x, z, seed) {
  const rnd = rngFrom(seed);
  const HW = 7;
  const HD = 11;
  const H = 5;
  const T = 0.45;
  const wall = 0x6e5b45;
  const p = [];

  const doorW = 2.8;
  const run = HW - doorW / 2;
  for (const side of [-1, 1]) {
    p.push(...ruinWall(x + side * (doorW / 2 + run / 2), z + HD, "x", run, H, T, wall, rnd, { gap: 0.08, low: 0.1 }));
  }
  p.push(...ruinWall(x, z - HD, "x", HW * 2, H, T, wall, rnd, { gap: 0.18, low: 0.14 }));
  for (const side of [-1, 1]) {
    p.push(...ruinWall(x + side * HW, z, "z", HD * 2, H, T, wall, rnd, { gap: 0.14, low: 0.12 }));
  }

  // pitched roof, in rafters so nothing traps you underneath
  for (let i = 0; i < 9; i++) {
    const o = -HD * 0.85 + i * (HD * 0.21);
    p.push({ ...box(x, z + o, HW * 2.1, 0.24, 0.3, 0x4a3728), y: H + 0.9, tilt: 0.34, clip: false });
    p.push({ ...box(x, z + o, HW * 2.1, 0.24, 0.3, 0x4a3728), y: H + 0.9, tilt: -0.34, clip: false });
  }

  // the steeple over the door
  p.push(
    box(x, z + HD + 1.2, 4.2, H + 2.6, 4.2, wall),
    box(x, z + HD + 1.2, 3.4, 2.2, 3.4, 0x5b4a38, 0, H + 2.6),
    cone(x, z + HD + 1.2, 2.6, 4, 0x3f3a30, H + 4.8),
  );

  // pews down both sides, and an altar at the far end
  for (let i = 0; i < 7; i++) {
    const pz = z - HD * 0.72 + i * (HD * 0.2);
    for (const side of [-1, 1]) {
      p.push(box(x + side * HW * 0.45, pz, HW * 0.6, 0.55, 0.5, 0x4a3728));
    }
  }
  p.push(
    box(x, z - HD * 0.82, 3.2, 1.1, 1.1, 0x7a6a52),
    box(x, z - HD * 0.82, 0.35, 1.8, 0.35, 0xb0a894, 0, 1.1),
  );
  return p;
}

/** A grave: a slab, a mound, and sometimes a leaning cross. */
function grave(x, z, rnd) {
  const out = [
    box(x, z, 1.1, 0.9, 0.22, 0x8d8272, (rnd() - 0.5) * 0.5),
    box(x, z - 1.1, 1.5, 0.26, 2.1, 0x4a4034, (rnd() - 0.5) * 0.4),
  ];
  if (rnd() > 0.6) {
    out.push({ ...box(x + 0.9, z + 0.5, 0.18, 1.6, 0.18, 0x4a3728), tilt: 0.25, clip: false });
  }
  return out;
}

/*
 * The mine head: four legs leaning in over the shaft, a winding wheel on top,
 * and rails running away from it. The frame is scenery — you walk under it.
 */
function mineHead(x, z, seed) {
  const rnd = rngFrom(seed);
  const p = [];
  const R = 3.4;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78;
    p.push({
      ...box(x + Math.cos(a) * R, z + Math.sin(a) * R, 0.42, 9, 0.42, 0x4a3728),
      tilt: 0.14,
      clip: false,
    });
  }
  p.push({ ...box(x, z, 7.4, 0.36, 0.5, 0x4a3728), y: 8.6, clip: false });
  p.push({ ...box(x, z, 0.5, 0.36, 7.4, 0x4a3728), y: 8.6, clip: false });
  p.push({ ...cyl(x, z, 1.6, 1.6, 0.4, 0x3a3a3a, 9), clip: false });

  // the shaft mouth, boarded round the edge
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    p.push(box(x + Math.cos(a) * 2.6, z + Math.sin(a) * 2.6, 1.3, 0.7, 0.5, 0x55402e, -a));
  }
  // rails leading off towards the town
  for (let i = 0; i < 16; i++) {
    p.push(box(x + 5 + i * 2.2, z, 0.4, 0.16, 2.6, 0x3f3a30));
  }
  void rnd;
  return p;
}

/*
 * A crack in the street with lava in it. The glowing part is scenery you can
 * walk over — you have to be able to, or the streets stop being streets — and
 * standing in it is what hurts. `lavaPools` is what the damage checks read.
 */
const LAVA_DEEP = 0xd8140e;
const LAVA_HOT = 0xff3a24;
const lavaPools = []; // whichever map is standing
function lavaCrack(sink, x, z, w, d, r = 0) {
  sink.push({ x, z, hw: w / 2, hd: d / 2, cos: Math.cos(-r), sin: Math.sin(-r) });
  return [
    // red, with a hotter red down the middle of it
    { ...box(x, z, w, 0.12, d, LAVA_DEEP, r, 0.02), clip: false },
    { ...box(x, z, w * 0.72, 0.16, d * 0.72, LAVA_HOT, r, 0.05), clip: false },
    // the broken lip of the road either side
    box(x, z, w + 0.9, 0.34, d + 0.9, 0x2f2a26, r),
  ];
}

/** Is this spot standing in lava? */
function inLava(x, z) {
  for (const p of lavaPools) {
    const dx = x - p.x;
    const dz = z - p.z;
    const lx = dx * p.cos - dz * p.sin;
    const lz = dx * p.sin + dz * p.cos;
    if (Math.abs(lx) < p.hw && Math.abs(lz) < p.hd) return true;
  }
  return false;
}

/*
 * A barn: a big open timber shed with a hayloft over half of it, a ramp up to
 * the loft, and both ends open enough to run through.
 */
function barn(x, z, seed) {
  const rnd = rngFrom(seed);
  const HW = 11;
  const HD = 15;
  const H = 6.5;
  const T = 0.5;
  const wood = 0x6e3b2a;
  const LOFT = 3.4;
  const p = [];

  for (const side of [-1, 1]) {
    p.push(...ruinWall(x + side * HW, z, "z", HD * 2, H, T, wood, rnd, { gap: 0.16, low: 0.12 }));
  }
  // the two ends, each with a big doorway
  for (const end of [-1, 1]) {
    const doorW = 5;
    const run = HW - doorW / 2;
    for (const side of [-1, 1]) {
      p.push(...ruinWall(x + side * (doorW / 2 + run / 2), z + end * HD, "x", run, H, T, wood, rnd, { gap: 0.1, low: 0.1 }));
    }
    p.push(box(x, z + end * HD, doorW, 1.4, T, wood, 0, H - 1.4));
  }

  // the hayloft over the back half, and the ramp up to it
  p.push(box(x, z - HD * 0.45, HW * 2 - 0.6, 0.35, HD * 1.05, 0x8a6a3a, 0, LOFT));
  for (let i = 0; i < 10; i++) {
    p.push(box(x + HW - 1.6, z + HD * 0.5 - i * 0.9, 2.6, (LOFT / 10) * (i + 1), 0.95, 0x6b5233));
  }
  // bales up top and down below
  for (let i = 0; i < 5; i++) {
    p.push(box(x - HW * 0.5 + i * 2.2, z - HD * 0.7, 1.6, 1.1, 1.2, 0xb9973f, rnd() * 0.4, LOFT + 0.35));
    p.push(box(x - HW * 0.6 + rnd() * 8, z + HD * 0.3 - rnd() * 6, 1.6, 1.1, 1.2, 0xb9973f, rnd() * 3));
  }
  // a pitched roof in rafters, nothing to bump your head on
  for (let i = 0; i < 11; i++) {
    const o = -HD * 0.9 + i * (HD * 0.18);
    for (const t of [0.4, -0.4]) {
      p.push({ ...box(x, z + o, HW * 2.2, 0.24, 0.3, 0x4a3728), y: H + 1, tilt: t, clip: false });
    }
  }
  return p;
}

/** A grain silo: a tall drum with a cone on top. */
function silo(x, z) {
  return [
    cyl(x, z, 3.4, 3.6, 14, 0x8d8272),
    { ...cone(x, z, 4, 3.4, 0x6b6d72, 14), clip: false },
    box(x + 4.2, z, 0.4, 12, 0.4, 0x5a5f66), // the ladder cage
  ];
}

/** A run of mine timbering: two posts and a cap, repeated along a line. */
function timbering(x1, z1, x2, z2, count) {
  const out = [];
  for (let i = 0; i <= count; i++) {
    const k = i / count;
    const x = x1 + (x2 - x1) * k;
    const z = z1 + (z2 - z1) * k;
    const a = Math.atan2(z2 - z1, x2 - x1) + Math.PI / 2;
    for (const side of [-1, 1]) {
      out.push(box(x + Math.cos(a) * side * 2.4, z + Math.sin(a) * side * 2.4, 0.42, 3.4, 0.42, 0x4a3728));
    }
    out.push({ ...box(x, z, Math.abs(Math.cos(a)) * 5.4 + 0.5, 0.4, Math.abs(Math.sin(a)) * 5.4 + 0.5, 0x4a3728), y: 3.4, clip: false });
  }
  return out;
}

/*
 * A multi-storey concrete ruin: bombed-out apartment block with floor slabs
 * eaten away on one side, exposed joists, broken columns, and a rubble slope
 * you can climb to get inside.
 */
function ruinBlock(x, z, seed) {
  const rnd = rngFrom(seed);
  const HW = 6.5 + rnd() * 3;
  const HD = 5.5 + rnd() * 2.5;
  const FH = 3.1;
  const floors = 3 + (rnd() > 0.55 ? 1 : 0);
  const c = pickR(CONCRETE, rnd);
  const slab = 0x7d7770;
  const side = rnd() > 0.5 ? 1 : -1; // which side has come down
  const p = [];

  for (let f = 0; f < floors; f++) {
    const y = f * FH;
    const gap = 0.13 + f * 0.13;
    const low = 0.1 + f * 0.06;
    const t = 0.45;

    // the collapsed flank loses more of its facade the higher you go
    const runLen = HW * 2 * Math.max(0.34, 1 - f * 0.22);
    const runX = x - side * (HW - runLen / 2);
    p.push(...ruinWall(runX, z + HD, "x", runLen, FH - 0.35, t, c, rnd, { gap, low, y }));
    p.push(...ruinWall(runX, z - HD, "x", runLen, FH - 0.35, t, c, rnd, { gap, low, y }));
    p.push(...ruinWall(x - side * HW, z, "z", HD * 2, FH - 0.35, t, c, rnd, { gap: gap * 0.7, low, y }));
    if (f === 0) {
      p.push(...ruinWall(x + side * HW, z, "z", HD * 2, FH - 0.35, t, c, rnd, { gap: gap + 0.22, low: low + 0.12, y }));
    }

    // Floor slab, eaten back on the ruined side. Even the lowest one leaves
    // that flank open, so the rubble ramp climbs into daylight instead of
    // running into the underside of a ceiling.
    const slabW = HW * 2 * Math.max(0.38, 0.72 - f * 0.1);
    p.push(box(x - side * (HW - slabW / 2), z, slabW, 0.3, HD * 2, slab, 0, y + FH - 0.35));
    // joists left hanging over the hole
    p.push(box(x + side * (HW - 1.3), z, 2.6, 0.18, HD * 1.5, 0x6e675e, 0, y + FH - 0.3));

    for (const cx of [-1, 1]) {
      for (const cz of [-1, 1]) {
        if (cx === side && rnd() > 0.45) continue; // column sheared off
        p.push(box(x + cx * (HW - 0.3), z + cz * (HD - 0.3), 0.6, FH, 0.6, c, 0, y));
      }
    }
  }

  // Rubble slope into the first floor. Each step rises less than a stride,
  // and they only jitter a little — scattering them widely broke the ramp
  // into disconnected lumps you could not actually climb.
  for (let i = 0; i < 9; i++) {
    p.push(
      box(
        x + side * (HW + 3.4 - i * 0.78),
        z + (rnd() - 0.5) * 1.4,
        4.4,
        0.35 + i * 0.34,
        4.2,
        0x7a6f62,
        (rnd() - 0.5) * 0.4,
      ),
    );
  }

  // debris apron and fallen slabs leaning on the wreck
  for (let i = 0; i < 10; i++) {
    const a = rnd() * Math.PI * 2;
    const d = HW + 1 + rnd() * 6;
    p.push(
      box(x + Math.cos(a) * d, z + Math.sin(a) * d, 1.4 + rnd() * 2, 0.3, 1.4 + rnd() * 2, 0x6f665b, rnd() * 3),
    );
  }
  p.push({ ...box(x + side * (HW + 2), z - HD * 0.5, 5, 0.35, 2.4, slab, 0.3), tilt: side * 0.5, y: 1.2, clip: false });
  p.push({ ...box(x + side * (HW + 1.4), z + HD * 0.6, 4.4, 0.3, 2, slab, -0.4), tilt: side * 0.65, y: 0.9, clip: false });

  return p;
}

/*
 * A ruined house. Every one is generated from its seed: different footprint,
 * different palette, different walls breached, one or two storeys, and its own
 * furniture arrangement. No two in the game are alike.
 */
/*
 * `markSink` collects the spots inside this house that the game wants to put
 * something on later — a perk machine, a gun on the wall, a doorway worth
 * charging for. The house knows where its rooms and its stairs ended up; the
 * placement code does not, so it asks.
 */
function house(x, z, seed = 1, boxSink = null, markSink = null) {
  const rnd = rngFrom(seed);
  const HW = 16.4 + rnd() * 5.2;
  const HD = 16.4 + rnd() * 5.2;
  const H = 3.2;
  const T = 0.5;
  const FLOOR = H + 0.1;
  const [wall, brick] = pickR(HOUSE_PALETTES, rnd);
  const wood = 0x4a3a28;
  const deck = 0x6b5540;
  const twoStorey = true; // every house has an upstairs worth reaching
  const side = rnd() > 0.5 ? 1 : -1; // which flank holds the stairs
  const p = [];

  // ── front wall, split around a doorway ──
  const doorW = 2.4;
  const runW = HW - doorW / 2;
  p.push(
    ...ruinWall(x - (doorW / 2 + runW / 2), z + HD, "x", runW, H, T, wall, rnd, { gap: 0.15, low: 0.14 }),
    ...ruinWall(x + (doorW / 2 + runW / 2), z + HD, "x", runW, H, T, wall, rnd, { gap: 0.15, low: 0.14 }),
    box(x, z + HD, doorW, 0.7, T, wall, 0, 2.5),
  );

  // ── the other three walls, each breached differently ──
  p.push(
    ...ruinWall(x, z - HD, "x", HW * 2, H, T, wall, rnd, { gap: 0.24, low: 0.16 }),
    ...ruinWall(x - HW, z, "z", HD * 2, H, T, wall, rnd, { gap: 0.2, low: 0.15 }),
    ...ruinWall(x + HW, z, "z", HD * 2, H, T, wall, rnd, { gap: 0.28, low: 0.2 }),
  );


  // ── interior partitions: real rooms, each with a doorway ──
  // A run split either side of a gap, so there is always a way through.
  const wallRun = (cx, cz, axis, span, gapAt, thickness, y = 0) => {
    const door = 3;
    const seg = span - door / 2;
    const off = door / 2 + seg / 2;
    const out = [];
    for (const dir of [-1, 1]) {
      const ax = axis === "x" ? cx + dir * off : cx;
      const az = axis === "x" ? cz : cz + dir * off;
      out.push(...ruinWall(ax, az, axis, seg, H, thickness, wall, rnd, { gap: 0.1, low: 0.08, y }));
    }
    void gapAt;
    return out;
  };

  // one wall down the middle, one across the back half: three rooms
  p.push(
    ...wallRun(x - HW * 0.12, z, "z", HD, 0, 0.4),
    ...wallRun(x + HW * 0.45, z - HD * 0.3, "x", HW * 0.55, 0, 0.4),
  );
  // ── kitchen along the back ──
  const kx = x - HW * 0.55;
  p.push(
    box(kx, z - HD + 0.9, 3.2, 0.9, 1.1, 0x7a6a52),
    box(kx, z - HD + 0.9, 3.2, 0.08, 1.15, 0x8d8272, 0, 0.9),
    box(kx + 2.2, z - HD + 0.8, 1, 0.92, 0.9, 0x3f4348),
    box(kx + 3.5, z - HD + 0.75, 0.85, 1.95, 0.8, 0xc4c9cc),
  );

  // ── living room, arranged differently each time ──
  const lz = z + (rnd() - 0.3) * 2;
  p.push(
    box(x - HW * 0.5, lz, 4.2, 0.05, 3.4, 0x6b4436),
    box(x - HW * 0.55, lz + 1, 2.8, 0.45, 1, 0x5a6150),
    box(x - HW * 0.55, lz + 1.55, 2.8, 0.55, 0.3, 0x646b59, 0, 0.45),
    box(x - HW * 0.55, lz - 1, 1.5, 0.44, 0.9, 0x6b5540),
  );
  if (rnd() > 0.3) {
    p.push(
      box(x - 1.2, lz + 0.8, 1.3, 0.5, 0.45, 0x5a4632),
      box(x - 1.2, lz + 0.8, 1, 0.65, 0.12, 0x1a1c20, 0, 0.5),
    );
  }
  if (rnd() > 0.35) p.push(box(x - HW + 0.6, z + HD * 0.6, 0.45, 2, 1.9, 0x5a4632));
  if (rnd() > 0.45) p.push(box(x + HW * 0.35, z + HD * 0.5, 1.6, 0.75, 0.9, 0x6b5540, rnd() * 3));
  if (rnd() > 0.5) p.push(box(x + HW * 0.4, z - HD * 0.4, 1.1, 1.5, 0.6, 0x4f3f2e, rnd()));

  // ── the room behind the partition: dining and storage ──
  const dx = x + HW * 0.5;
  const dz = z + HD * 0.25;
  p.push(
    box(dx, dz, 2.6, 0.75, 1.4, 0x6b5540), // dining table
    box(dx - 1.7, dz, 0.5, 0.9, 0.5, 0x5a4632, 0.2), // chairs
    box(dx + 1.7, dz, 0.5, 0.9, 0.5, 0x5a4632, -0.3),
    box(dx, dz - 1.4, 0.5, 0.9, 0.5, 0x5a4632),
    box(dx + HW * 0.28, dz + HD * 0.3, 0.5, 2.1, 2.4, 0x4f3f2e), // dresser
  );
  if (rnd() > 0.4) {
    p.push(box(dx - HW * 0.1, dz + HD * 0.42, 1.6, 1.1, 1.2, CRATE, rnd() * 3));
  }
  if (rnd() > 0.45) {
    p.push(box(dx + HW * 0.2, dz - HD * 0.42, 1.3, 0.9, 1.3, CRATE, rnd() * 3));
  }

  if (twoStorey) {
    // upper floor, part of it fallen in
    /*
     * The stairwell must stay open to the sky. The upper floor on the stair
     * side stops at the head of the stairs rather than running over them —
     * otherwise you climb two steps, your head meets the slab, and there is
     * no way up at all.
     */
    const stairTopZ = HD * 0.05; // where the stairs finish, relative to z
    const slabDepth = HD + stairTopZ;
    p.push(
      box(x - side * HW * 0.42, z, HW * 1.16, 0.35, HD * 2, deck, 0, FLOOR),
      box(
        x + side * HW * 0.5,
        z + (stairTopZ - HD) / 2,
        HW * 0.95,
        0.35,
        slabDepth,
        deck,
        0,
        FLOOR,
      ),
      // joists over the open well: scenery, nothing to bump your head on
      {
        ...box(x + side * (HW - 1.4), z + HD * 0.62, 2.6, 0.18, HD * 0.6, wood),
        y: FLOOR + 0.06,
        clip: false,
      },
    );

    // The rise is divided so the last step finishes exactly level with the
    // floor above, and the last tread overlaps the slab edge so there is no
    // gap to drop through.
    // the supply crate waits upstairs, on the intact half of the floor
    if (boxSink) {
      boxSink.push({ x: x - side * HW * 0.45, y: FLOOR + 0.35, z: z - HD * 0.15 });
    }

    const rise = (FLOOR + 0.35) / 12;
    const runStart = HD - 1.2;

    if (markSink) {
      // Quickhands stands open in the living room — the one you can always get
      // to. Heavy Rounds is boarded into the far corner of the dining room.
      markSink.push({ kind: "perk", id: "speed", x: x - HW * 0.58, z: z + HD * 0.62 });
      markSink.push({
        kind: "booth-perk", id: "dtap", cost: 750, r: 2.6,
        x: x + HW * 0.62, z: z - HD * 0.62,
        // the way in looks back into the room, not into the outside wall
        facing: Math.atan2(HD * 0.62, -HW * 0.62),
      });

      // the gun on the wall, hung on the inside of the west wall
      markSink.push({ kind: "wallbuy", x: x - HW + 0.75, z: z + HD * 0.15, face: 0 });

      /*
       * The box, and the walls round it. Charging at the foot of the stairs
       * did not work: the upstairs walls are half fallen down and there is
       * more than one way onto that floor, so the money bought nothing. The
       * boards go round the box itself, where there is only one way in.
       */
      markSink.push({
        kind: "booth-box", cost: 1250, r: 2.9,
        x: x - side * HW * 0.45, z: z - HD * 0.15, y: FLOOR + 0.35,
        facing: Math.atan2(HD * 0.15, side * HW * 0.45),
      });
    }
    const tread = (runStart - stairTopZ) / 11;
    for (let i = 0; i < 12; i++) {
      p.push(
        box(
          x + side * (HW - 1.5),
          z + runStart - i * tread,
          2.5,
          rise * (i + 1),
          tread + 0.06,
          brick,
        ),
      );
    }
    // upper walls, mostly gone
    p.push(
      ...ruinWall(x - HW, z, "z", HD * 2, 2.2, T, wall, rnd, { gap: 0.3, low: 0.25, y: FLOOR + 0.35 }),
      ...ruinWall(x, z - HD, "x", HW * 2, 2, T, wall, rnd, { gap: 0.38, low: 0.24, y: FLOOR + 0.35 }),
      ...ruinWall(x, z + HD, "x", HW * 2, 2, T, wall, rnd, { gap: 0.42, low: 0.26, y: FLOOR + 0.35 }),
    );
    // what is left of a bedroom
    p.push(
      box(x - HW * 0.6, z - HD * 0.5, 2.3, 0.35, 1.9, 0x5a4632, 0, FLOOR + 0.35),
      box(x - HW * 0.6, z - HD * 0.5, 2.2, 0.25, 1.8, 0xb0a894, 0, FLOOR + 0.7),
      box(x - HW * 0.6, z - HD * 0.5 - 0.7, 1, 0.15, 0.45, 0xd6d0be, 0, FLOOR + 0.95),
      box(x - HW + 0.7, z + HD * 0.2, 0.6, 2, 1.7, 0x4f3f2e, 0, FLOOR + 0.35),
    );
    if (rnd() > 0.4) {
      p.push(box(x - HW * 0.1, z + HD * 0.5, 0.6, 0.85, 0.6, 0x6b5540, rnd() * 3, FLOOR + 0.35));
    }

    // a partition and a second room up here too
    p.push(
      ...wallRun(x - HW * 0.12, z, "z", HD * 0.8, 0, 0.4, FLOOR + 0.35),
      box(x - HW * 0.62, z + HD * 0.55, 2.2, 0.4, 1.6, 0x5a4632, 0, FLOOR + 0.35),
      box(x - HW * 0.62, z + HD * 0.55, 2.1, 0.25, 1.5, 0xb0a894, 0, FLOOR + 0.75),
      box(x + HW * 0.3, z - HD * 0.5, 1.4, 1, 1.4, CRATE, rnd() * 3, FLOOR + 0.35),
    );
  }

  // ── collapsed roof: bare rafters, some fallen through ──
  const roofY = twoStorey ? FLOOR + 2.9 : H + 0.3;
  for (let i = 0; i < 4; i++) {
    const o = -HW * 0.7 + i * (HW * 0.45);
    p.push({
      ...box(x + o, z, 0.3, 0.3, HD * 2, wood),
      y: roofY - Math.abs(o) * 0.14,
      tilt: 0.3 + i * 0.04,
      clip: false,
    });
  }
  p.push({
    ...box(x - HW * 0.4, z - HD * 0.4, HW * 1.4, 0.28, 0.28, wood, 1.1),
    tilt: -0.5,
    y: roofY - 1.4,
    clip: false,
  });
  p.push({
    ...box(x + HW * 0.3, z + HD * 0.3, HW * 1.2, 0.26, 0.26, wood, 0.5),
    tilt: 0.9,
    y: roofY - 2.2,
    clip: false,
  });

  // ── rubble round the outside ──
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2;
    const d = HW + 0.5 + rnd() * 3.5;
    p.push(
      box(
        x + Math.cos(a) * d,
        z + Math.sin(a) * d,
        1.4 + rnd() * 2,
        rnd() > 0.6 ? 0.85 : 0.3,
        1.4 + rnd() * 1.6,
        brick,
        rnd() * 3,
      ),
    );
  }

  return p;
}

/** Deterministic scatter, so a map looks the same every time you load it. */
function scatter(count, seed, make) {
  const out = [];
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647), s / 2147483647);
  for (let i = 0; i < count; i++) out.push(make(rnd));
  return out;
}

const CRATE = 0x5a4632;

const forestBoxes = [];
const cityBoxes = [];

// Spots the main house on each map reports back: where its rooms, its wall and
// its doorways ended up, so perks and paid doors land somewhere sensible.
const forestMarks = [];
const cityMarks = [];
const townBoxes = [];
const farmBoxes = [];
const townLava = [];
const transitBoxes = [];
const transitMarks = [];
const transitLava = [];
const farmLava = [];
const buriedLava = [];

/*
 * The bus route: five stops with a bend between each, in the order the bus
 * visits them. The road is drawn along these and the bus drives between them,
 * so moving a point moves both and they cannot come apart.
 *
 * These numbers are not hand-placed. The first route ran from the middle of
 * one area to the middle of the next and drove through everything in between —
 * seven to eleven units deep inside solid geometry on every leg. A search over
 * the map's own obstacle list moved the stops to the edges of their areas and
 * bent the legs around what was left, which is also how a bus stop works: you
 * get off at the edge of a place and walk in. test/smoke.mjs keeps it honest.
 */
const ROUTE = [
  [-13.5, 117.8], // the depot
  [-70.8, 46.3],
  [-93.5, 12],
  [-92, -10], // the diner
  [-56, -42],
  [-20, -46],
  [52, -60], // the farm
  [61, -9],
  [69, -17],
  [68, 68], // the power station
  [50, 60],
  [32, 52], // the town, on its outskirts
  [15, 78],
];

/*
 * Which of those points are places, as opposed to bends put in to get round a
 * building. The bus waits at a place and drives straight through a bend — it
 * was waiting at all thirteen, which is why it kept halting in open country
 * for no reason anyone could see.
 */
const STOPS = new Set([0, 3, 6, 9, 11]);

/*
 * Is this spot on the road? The bus is fifteen units long and turns, so
 * nothing solid may stand within about its own length of the centre line —
 * otherwise the ends of it sweep through whatever the middle missed. Used to
 * keep the scattered scenery off the route, because a road with a tree in it
 * is not a road.
 */
function onRoute(x, z, margin = 11) {
  for (let i = 0; i < ROUTE.length; i++) {
    const [ax, az] = ROUTE[i];
    const [bx, bz] = ROUTE[(i + 1) % ROUTE.length];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < margin) return true;
  }
  return false;
}

/** Drop anything a scatter put on the road. */
const offRoute = (list) => list.filter((prop) => !prop || !onRoute(prop.x, prop.z));
const farmMarks = [];

const worksBoxes = [];
const worksMarks = [];

/* ── the ironworks ─────────────────────────────────────────────── */

const CORRUGATED = [0x5a5f63, 0x4e5458, 0x63676a];
const CONTAINER = [0x7a3a2a, 0x2c4a6a, 0x3a5a3a, 0x9a5a2a, 0x5a5a5a, 0x6a2a2a];

/*
 * A shed of corrugated steel the size of a football pitch end: walls that
 * have rusted through in bays, a roof with whole panels gone — which is where
 * the moonlight comes through in shafts — and racking down the middle.
 */
function warehouse(cx, cz, w, d, h, seed) {
  const rnd = rngFrom(seed);
  const wall = pickR(CORRUGATED, rnd);
  const out = [
    ...ruinWall(cx, cz - d / 2, "x", w, h, 0.4, wall, rnd, { gap: 0.2, low: 0.1 }),
    ...ruinWall(cx, cz + d / 2, "x", w, h, 0.4, wall, rnd, { gap: 0.28, low: 0.12 }),
    ...ruinWall(cx - w / 2, cz, "z", d, h, 0.4, wall, rnd, { gap: 0.2, low: 0.1 }),
    ...ruinWall(cx + w / 2, cz, "z", d, h, 0.4, wall, rnd, { gap: 0.2, low: 0.1 }),
  ];
  // the roof, in panels, a third of them gone
  const panels = Math.round(w / 4);
  for (let i = 0; i < panels; i++) {
    if (rnd() < 0.34) continue;
    const px = cx - w / 2 + (i + 0.5) * (w / panels);
    out.push({ ...box(px, cz, w / panels - 0.1, 0.18, d, 0x3f4448, 0, h), clip: false });
  }
  // steel trusses across, under the roof
  for (let i = 0; i <= panels; i += 2) {
    const px = cx - w / 2 + i * (w / panels);
    out.push({ ...box(px, cz, 0.3, 0.5, d, 0x2f3438, 0, h - 0.6), clip: false });
  }
  // racking down the middle, and pallets and drums on the floor
  for (let i = 0; i < 4; i++) {
    const rx = cx - w * 0.3 + i * (w * 0.2);
    out.push(box(rx, cz, 1.2, 4.2, d * 0.5, 0x8a5a2a, 0));
    out.push(box(rx, cz - d * 0.1, 1.3, 0.7, 1.3, CRATE, 0, 4.2));
  }
  out.push(
    ...scatter(10, seed + 3, (r2) =>
      r2() < 0.5
        ? box(cx + (r2() - 0.5) * w * 0.8, cz + (r2() - 0.5) * d * 0.7, 1.2, 0.9, 1.0, CRATE, r2() * 3)
        : cyl(cx + (r2() - 0.5) * w * 0.8, cz + (r2() - 0.5) * d * 0.7, 0.32, 0.32, 0.9, 0x3a5a6a),
    ),
  );
  return out;
}

/* Shipping containers, stacked one to three high in rows, with lanes between. */
function containerYard(cx, cz, rows, cols, seed) {
  const rnd = rngFrom(seed);
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rnd() < 0.22) continue; // a gap to run through
      const along = rnd() < 0.8;
      const x = cx + (c - (cols - 1) / 2) * 7.4 + (rnd() - 0.5) * 0.6;
      const z = cz + (r - (rows - 1) / 2) * 4.6 + (rnd() - 0.5) * 0.4;
      const high = rnd() < 0.5 ? 1 : rnd() < 0.7 ? 2 : 3;
      for (let k = 0; k < high; k++) {
        out.push(box(x + (rnd() - 0.5) * 0.3 * k, z, 6.1, 2.6, 2.44, pickR(CONTAINER, rnd), along ? 0 : Math.PI / 2 + (rnd() - 0.5) * 0.05, k * 2.6));
      }
    }
  }
  return out;
}

/* A storage tank with a ladder up its side and a ring of pipe round its base. */
function tank(x, z, r, h, seed) {
  const rnd = rngFrom(seed);
  const col = pickR([0x8a8d90, 0x7a7e82, 0x6f7276], rnd);
  return [
    cyl(x, z, r, r, h, col),
    { ...cyl(x, z, r * 1.02, r * 1.02, 0.3, 0x4a4e52, h), clip: false },
    { ...box(x + r + 0.1, z, 0.08, h, 0.5, 0x3a3e42), clip: false },
    { ...cyl(x, z, r * 0.25, r * 0.25, 1.2, 0x4a4e52, h + 0.3), clip: false },
  ];
}

/* A furnace chimney: a landmark from anywhere on the map. */
function smokestack(x, z, h) {
  return [
    cyl(x, z, 1.1, 1.6, h, 0x4a3a34),
    { ...cyl(x, z, 1.25, 1.25, 0.5, 0x2a2420, h - 1.2), clip: false },
  ];
}

/* Overhead pipework on stands. The pipe runs along x at height y; only the stands collide. */
function pipeRun(x0, x1, z, y, r, col) {
  const len = Math.abs(x1 - x0);
  const mx = (x0 + x1) / 2;
  const out = [{ ...cyl(mx, z, r, r, len, col, y - len / 2), tilt: Math.PI / 2, clip: false }];
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 8) out.push(box(x, z, 0.3, y - r, 0.3, 0x3a3e42));
  return out;
}

const townMarks = [];

const MAPS = [
  {
    id: "forest",
    name: "Forest",
    blurb: "Dense woodland around a lone cabin. Hold the house or take your chances in the trees.",
    half: 72,
    ground: 0x2f3d26,
    sky: 0x0d1710,
    fog: 0.0092,
    light: 0.85,
    start: [0, 22],
    boxes: forestBoxes,
    marks: forestMarks,
    fires: [[-22, -20], [24, 18], [0, 30], [-26, 22]],
    props: () => [
      ...house(0, 0, 91, forestBoxes, forestMarks),

      // Woodland grows in clumps with clearings between, not on a grid.
      // Each cluster is a handful of trees of varying size and shade.
      ...scatter(46, 5, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 27 + rnd() * 42;
        const cx = Math.cos(a) * d;
        const cz = Math.sin(a) * d;
        const out = [];
        const n = 4 + ((rnd() * 6) | 0);
        for (let i = 0; i < n; i++) {
          const ta = rnd() * Math.PI * 2;
          const td = rnd() * 8;
          out.push(
            ...tree(cx + Math.cos(ta) * td, cz + Math.sin(ta) * td, 0.7 + rnd() * 0.95, rnd),
          );
        }
        return out;
      }).flat(),

      // stragglers between the clumps, so no clearing looks cut out
      ...scatter(60, 311, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 24 + rnd() * 45;
        return tree(Math.cos(a) * d, Math.sin(a) * d, 0.6 + rnd() * 0.7, rnd);
      }).flat(),

      // dead ones, bare and leaning
      ...scatter(22, 733, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 26 + rnd() * 42;
        return deadTree(Math.cos(a) * d, Math.sin(a) * d, 0.8 + rnd() * 0.7, rnd);
      }).flat(),

      // rock clusters, from boulder to outcrop
      ...scatter(38, 149, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 20 + rnd() * 48;
        return rocks(Math.cos(a) * d, Math.sin(a) * d, 0.8 + rnd() * 1.6, rnd);
      }).flat(),

      // loose stones underfoot — low enough to walk straight over
      ...scatter(70, 907, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 18 + rnd() * 50;
        const s = 0.4 + rnd() * 0.7;
        return box(Math.cos(a) * d, Math.sin(a) * d, s, 0.28, s * 0.8, pickOf(ROCK, rnd), rnd() * 3);
      }),

      // fallen branches
      ...scatter(40, 613, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 22 + rnd() * 44;
        return box(Math.cos(a) * d, Math.sin(a) * d, 2 + rnd() * 3, 0.22, 0.24, 0x3a3028, rnd() * 3);
      }),
    ],
  },
  {
    /*
     * The town, after whatever it was that did this. The ground has split and
     * there is lava in the cracks: it lights the place, and standing in it
     * burns, so the streets are a question of where you put your feet. Tight
     * enough to be caught in, open enough to run rings in.
     */
    id: "town",
    name: "Town",
    blurb:
      "A burning town split open by lava. The bank, the bar, tight streets, and cracks in the road that will cook you.",
    half: 96,
    ground: 0x36302b,
    sky: 0x1a0d08,
    fog: 0.0075,
    light: 0.72,
    start: [0, 52],
    boxes: cityBoxes,
    marks: cityMarks,
    lava: townLava,
    fires: [[0, 0], [-34, -28], [36, 30], [-40, 34], [40, -32], [0, -54]],
    props: () => [
      // the bank: the big building, and the one with a vault under it
      ...house(-30, 6, 3, cityBoxes, cityMarks),
      // the bar, and the rest of the street
      ...house(34, 14, 7),
      ...house(-8, -48, 13),
      ...house(22, 52, 19),
      ...house(-60, -40, 29),
      ...house(62, -44, 41),
      ...house(-64, 46, 59),
      ...house(66, 48, 67),
      ...house(4, 78, 79),
      ...house(-30, -78, 97),
      ...house(38, -78, 103),
      ...house(-78, 4, 109),
      ...house(80, 2, 127),
      // the blocks behind them, floors caved in
      ...ruinBlock(-46, -12, 11),
      ...ruinBlock(48, -10, 23),
      ...ruinBlock(-14, 30, 37),
      ...ruinBlock(16, -28, 53),
      ...ruinBlock(-52, 70, 71),
      ...ruinBlock(54, 72, 89),
      ...ruinBlock(-2, -70, 101),
      ...ruinBlock(-82, -66, 113),
      ...ruinBlock(84, 66, 131),

      // ── the lava: what makes it this town and not any other ──
      ...lavaCrack(townLava, 0, 26, 26, 5, 0.1).flat(),
      ...lavaCrack(townLava, -18, -12, 6, 24, 0.2).flat(),
      ...lavaCrack(townLava, 20, -6, 7, 22, -0.15).flat(),
      ...lavaCrack(townLava, 0, -34, 30, 6, 0.05).flat(),
      ...lavaCrack(townLava, -44, 22, 20, 6, 1.1).flat(),
      ...lavaCrack(townLava, 46, 20, 18, 6, -1).flat(),
      ...lavaCrack(townLava, -24, 62, 22, 5, 0.4).flat(),
      ...lavaCrack(townLava, 28, 66, 20, 5, -0.5).flat(),
      ...lavaCrack(townLava, 0, 90, 34, 6, 0).flat(),
      ...lavaCrack(townLava, -70, -20, 6, 26, 0.1).flat(),
      ...lavaCrack(townLava, 72, -22, 6, 24, -0.1).flat(),
      ...scatter(14, 401, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 30 + rnd() * 55;
        return lavaCrack(townLava, Math.cos(a) * d, Math.sin(a) * d, 4 + rnd() * 5, 4 + rnd() * 5, rnd() * 3);
      }).flat().flat(),

      // burnt-out cars, barricades, rubble
      ...scatter(40, 23, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 10 + rnd() * 74;
        return box(Math.cos(a) * d, Math.sin(a) * d, 4.2, 1.4, 1.9, pickR([0x30292a, 0x2f3634, 0x3a2f28], rnd), rnd() * 3);
      }),
      ...scatter(44, 211, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 12 + rnd() * 74;
        const sz = 1.2 + rnd() * 1.6;
        return box(Math.cos(a) * d, Math.sin(a) * d, sz * 2, sz * 0.7, sz, 0x5f574e, rnd() * 3);
      }),
      ...scatter(34, 307, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 16 + rnd() * 70;
        const sz = 1 + rnd() * 0.9;
        return box(Math.cos(a) * d, Math.sin(a) * d, sz, sz, sz, CRATE, rnd() * 3);
      }),
    ],
  },
  {
    /*
     * Two buildings and a field. The point of it is the room: nothing here is
     * a corridor, so a crowd behind you stays a crowd behind you as long as
     * you keep moving. The farmhouse and the barn are where you stop being
     * able to do that.
     */
    id: "farm",
    name: "Farm",
    blurb:
      "A burnt-out farm. A house, a barn with a hayloft, a silo, and a wide open field to run rings in.",
    half: 78,
    ground: 0x4a4630,
    sky: 0x1b1a14,
    fog: 0.0105,
    light: 0.62,
    start: [0, 40],
    boxes: farmBoxes,
    marks: farmMarks,
    fires: [[-26, 22], [30, -18], [0, 8], [-34, -30]],
    props: () => [
      // the farmhouse: two floors, the perks and the box
      ...house(-26, 20, 211, farmBoxes, farmMarks),
      // the barn across the yard, and the silo between them
      ...barn(28, -14, 223),
      ...silo(2, -2),
      ...silo(11, -4),

      // fences round the fields, most of them down
      ...scatter(70, 233, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 52 + rnd() * 18;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        if (rnd() > 0.72) return [];
        return [
          box(x, z, 2.4, 1.25, 0.14, 0x5b4a38, a + Math.PI / 2),
          box(x, z, 0.2, 1.5, 0.2, 0x4a3728),
        ];
      }).flat(),

      // a tractor, a trailer, troughs, and things left where they stopped
      ...scatter(10, 241, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 18 + rnd() * 34;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const r = rnd() * 3;
        return [
          box(x, z, 4.4, 1.8, 2.2, pickR([0x4a5a32, 0x6b3a2a, 0x3f4a48], rnd), r),
          { ...cyl(x + 1.8, z + 1.2, 1.2, 1.2, 0.5, 0x2a2622, 0.1), clip: false },
          { ...cyl(x - 1.8, z - 1.2, 1.2, 1.2, 0.5, 0x2a2622, 0.1), clip: false },
        ];
      }).flat(),
      ...scatter(16, 251, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 22 + rnd() * 36;
        return box(Math.cos(a) * d, Math.sin(a) * d, 3.2, 0.8, 1.1, 0x6b5233, rnd() * 3);
      }),
      // hay bales scattered over the field, low enough to vault
      ...scatter(34, 263, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 14 + rnd() * 50;
        return box(Math.cos(a) * d, Math.sin(a) * d, 1.7, 1.15, 1.3, 0xb9973f, rnd() * 3);
      }),
      // burnt stumps and dead hedgerow at the edges
      ...scatter(30, 271, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 44 + rnd() * 30;
        return deadTree(Math.cos(a) * d, Math.sin(a) * d, 0.7 + rnd() * 0.6, rnd);
      }).flat(),
      ...scatter(50, 281, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 16 + rnd() * 56;
        const sz = 0.4 + rnd() * 0.6;
        return box(Math.cos(a) * d, Math.sin(a) * d, sz, 0.26, sz * 0.8, 0x4a4034, rnd() * 3);
      }),
    ],
  },
  {
    /*
     * A steelworks that stopped the night it happened: the warehouse with its
     * roof half gone, the container yard you can lose them in or be cornered
     * in, the tanks, the furnace stacks you can see from anywhere, and the
     * canteen block where the perks and the box ended up.
     */
    id: "works",
    name: "Ironworks",
    blurb:
      "A dead steelworks: a roofless warehouse, a container yard of dead ends, storage tanks and the furnace stacks over all of it.",
    half: 76,
    ground: 0x3c3c3a,
    sky: 0x121418,
    fog: 0.011,
    light: 0.62,
    grade: "industrial",
    start: [0, 40],
    boxes: worksBoxes,
    marks: worksMarks,
    fires: [[-14, 30], [22, 16], [-6, -22], [34, -30], [-40, -4], [8, 46]],
    props: () => [
      // the canteen block: two floors, the perks and the box
      ...house(-30, 26, 307, worksBoxes, worksMarks),
      ...warehouse(10, -34, 40, 22, 8, 311),
      ...containerYard(36, 10, 4, 3, 313),
      ...tank(-38, -30, 4.6, 9, 317),
      ...tank(-27, -38, 3.8, 8, 319),
      ...tank(-44, -44, 3.2, 7, 323),
      ...smokestack(-12, -52, 30),
      ...smokestack(-2, -54, 26),
      ...pipeRun(-44, -8, -20, 4.6, 0.45, 0x6a5040),
      ...pipeRun(-20, 30, -12, 5.2, 0.32, 0x5a5f63),
      // the perimeter fence, most of it standing
      ...scatter(60, 331, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 64 + rnd() * 8;
        if (rnd() > 0.75) return [];
        return [box(Math.cos(a) * d, Math.sin(a) * d, 3.6, 2.2, 0.08, 0x5a5f63, a + Math.PI / 2)];
      }).flat(),
      // pallets, drums and skips across the yard
      ...scatter(26, 337, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 10 + rnd() * 50;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const k = rnd();
        if (k < 0.4) return [box(x, z, 1.2, 0.16, 1.0, 0x6b5233, rnd() * 3)];
        if (k < 0.75) return [cyl(x, z, 0.32, 0.32, 0.9, pickR([0x3a5a6a, 0x6a2a2a, 0x4a4e52], rnd))];
        return [box(x, z, 3.6, 1.4, 1.8, 0x3f5a3a, rnd() * 3)];
      }).flat(),
      // a lorry left at the loading bay
      box(26, -18, 2.5, 2.8, 6.5, 0x2c4a6a, 0.2),
      box(26.6, -21.2, 2.4, 2.2, 1.9, 0x3a3e42, 0.2),
    ],
  },
  {
    /*
     * A mining town that went down with the ground under it: one street of
     * false-front buildings, a church and its graveyard at the top of it, and
     * the mine it was all built for out to the east. The rock closes over the
     * whole thing, which is why there is no sky and no horizon — just haze and
     * the next building along.
     */
    id: "buried",
    name: "Deepwell",
    blurb:
      "A Western mining town that the ground swallowed. One street, a church, a graveyard, and the mine it was built for.",
    half: 92,
    ground: 0x4a4034,
    sky: 0x0a0806,
    fog: 0.0115,
    light: 0.5,
    start: [0, 46],
    boxes: townBoxes,
    marks: townMarks,
    fires: [
      [0, 34], [0, 12], [0, -12], [0, -34],
      [-24, 4], [24, 30], [-6, -54], [50, -30], [0, 56],
    ],
    props: () => [
      // ── the saloon: two floors, the perks, and the box upstairs ──
      ...house(30, 0, 401, townBoxes, townMarks),

      /*
       * The town proper, each building the thing it is rather than a
       * storefront with a different seed. The general store is where you come
       * in; the jail holds him; the saloon is the biggest room in town; the
       * courthouse is the only stone one, because the county paid for it.
       */
      ...storefront(-8, 62, 18, 14, 301, Math.PI), // general store — the way in
      ...storefront(-46, 34, 13, 12, 307, Math.PI / 2), // candy shop
      ...storefront(44, 18, 15, 13, 311, -Math.PI / 2), // gunsmith
      ...storefront(-44, -6, 14, 12, 313, Math.PI / 2), // rare books

      // the jail: stone, small windows, and bars where a window should be
      ...scatter(1, 317, () => {
        const X = 40;
        const Z = -8;
        const out = [
          box(X, Z + 6, 12, 3.6, 0.6, 0x8d8272),
          box(X, Z - 6, 12, 3.6, 0.6, 0x8d8272),
          box(X - 6, Z, 0.6, 3.6, 12, 0x8d8272),
          box(X + 6, Z, 0.6, 3.6, 12, 0x8d8272),
        ];
        for (let i = 0; i < 5; i++) out.push(box(X - 2 + i, Z + 6, 0.16, 1.6, 0.7, 0x4a4a4a, 0, 1.4));
        out.push({ ...box(X, Z, 12.6, 0.4, 12.6, 0x6b5233), y: 3.6, clip: false });
        return out;
      }).flat(),

      // the courthouse: stone, a portico, and steps the town could be
      // addressed from
      ...house(-6, -22, 331),
      ...scatter(1, 337, () => {
        const out = [];
        for (const dx of [-6, -2, 2, 6]) out.push(cyl(-6 + dx, -6, 0.5, 0.6, 5.4, 0x8d8272));
        out.push({ ...box(-6, -6, 15, 0.7, 4, 0x8d8272), y: 5.4, clip: false });
        for (let i = 0; i < 3; i++) out.push(box(-6, -3.6 + i * 0.9, 12 - i, 0.26 * (3 - i), 1, 0x8d8272));
        return out;
      }).flat(),

      /*
       * The fountains. Dry, cracked, and the only round things in a town built
       * entirely out of straight lines — which is why they read as landmarks
       * in the maze even before you know what they are for.
       */
      ...scatter(1, 341, () => {
        const out = [];
        for (const [fx, fz] of [[46, -34], [30, -6], [62, -6]]) {
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            out.push(box(fx + Math.cos(a) * 2.6, fz + Math.sin(a) * 2.6, 1.5, 0.8, 0.6, 0x8d8272, -a));
          }
          out.push(cyl(fx, fz, 0.5, 0.8, 2.2, 0xb0a894));
        }
        return out;
      }).flat(),

      // ── the west side of the street ──
      ...storefront(-24, 26, 15, 12, 11, Math.PI / 2), // general store
      ...storefront(-24, 4, 14, 13, 23, Math.PI / 2), // bank
      ...storefront(-24, -18, 12, 11, 37, Math.PI / 2), // miner's shack
      ...storefront(-25, -38, 13, 12, 53, Math.PI / 2), // gunsmith

      // ── the east side, either end of the saloon ──
      ...storefront(24, 34, 13, 11, 71, -Math.PI / 2),
      ...storefront(24, -32, 14, 12, 89, -Math.PI / 2),

      // ── the church, at the top of the street ──
      ...chapel(-4, -64, 101),

      /*
       * The hedge maze. A grid of hedges with gaps cut through it, laid out
       * from a fixed seed so it is the same every game and can be learned.
       * Deliberately not a perfect maze — a perfect maze is a chore to walk.
       * There is more than one way through, and the hedges are tall enough to
       * lose your bearings behind and thin enough to hear through.
       */
      ...scatter(1, 909, (rnd) => {
        const out = [];
        const CX = 46;
        const CZ = -18;
        const CELL = 6;
        const N = 7;
        for (let i = 0; i <= N; i++) {
          for (let j = 0; j < N; j++) {
            const x = CX + (i - N / 2) * CELL;
            const z = CZ + (j - N / 2) * CELL + CELL / 2;
            // a wall along z, unless the dice open it
            if (rnd() > 0.38) out.push(box(x, z, 0.7, 3.1, CELL, 0x2f4a2b));
            const x2 = CX + (j - N / 2) * CELL + CELL / 2;
            const z2 = CZ + (i - N / 2) * CELL;
            if (rnd() > 0.38) out.push(box(x2, z2, CELL, 3.1, 0.7, 0x2f4a2b));
          }
        }
        return out;
      }).flat(),

      /*
       * The mansion, up past the maze. Two floors and a portico, and the only
       * building here nobody built out of packing timber — whoever owned this
       * town lived in it. What is inside it is not a zombie.
       */
      ...house(46, -52, 811),
      ...scatter(1, 813, () => {
        const out = [];
        // the portico across the front, on four columns
        for (const dx of [-7, -2.4, 2.4, 7]) {
          out.push(cyl(46 + dx, -34, 0.55, 0.7, 6.2, 0xb0a894));
        }
        out.push({ ...box(46, -34, 17, 0.8, 4.4, 0xb0a894), y: 6.2, clip: false });
        out.push({ ...box(46, -34, 18, 0.6, 5.2, 0x8d8272), y: 7, clip: false });
        // steps up to it
        for (let i = 0; i < 4; i++) {
          out.push(box(46, -31.4 + i * 0.9, 13 - i, 0.28 * (4 - i), 1, 0xb0a894));
        }
        return out;
      }).flat(),
      // the wall round its grounds, mostly standing
      ...scatter(40, 817, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 26 + rnd() * 4;
        if (rnd() > 0.78) return [];
        return box(46 + Math.cos(a) * d, -52 + Math.sin(a) * d, 3, 2.2, 0.6, 0x8d8272, a + Math.PI / 2);
      }).flat(),

      // ── the graveyard between the church and the town ──
      ...scatter(26, 113, (rnd) => {
        const gx = -4 + (rnd() - 0.5) * 34;
        const gz = -46 + (rnd() - 0.5) * 16;
        return grave(gx, gz, rnd);
      }).flat(),
      // a fence of leaning pickets round it
      ...scatter(30, 127, (rnd) => {
        const k = rnd();
        const gx = -21 + k * 34;
        return box(gx, -37 + Math.sin(k * 9) * 0.5, 0.9, 1.5, 0.16, 0x4a3728, (rnd() - 0.5) * 0.3);
      }),

      // ── the mine, out east, and the way in from the town ──
      ...mineHead(64, -30, 131),
      ...timbering(44, -30, 14, -30, 9),
      ...timbering(64, -8, 64, 18, 7),

      // ── the street itself: boardwalk, water trough, wagons, crates ──
      ...scatter(22, 149, (rnd) => {
        const z = 44 - rnd() * 88;
        const side = rnd() > 0.5 ? 1 : -1;
        return box(side * 9.5, z, 1.6, 0.28, 3.4, PLANK, 0);
      }),
      ...scatter(9, 163, (rnd) => {
        const z = 40 - rnd() * 80;
        const side = rnd() > 0.5 ? 1 : -1;
        return box(side * 7, z, 3.4, 1, 1.5, 0x55402e, rnd() * 0.4);
      }),
      // wrecked wagons: a bed, and a wheel leaning off each end
      ...scatter(7, 181, (rnd) => {
        const x = (rnd() - 0.5) * 40;
        const z = (rnd() - 0.5) * 80;
        const r = rnd() * 3;
        return [
          box(x, z, 4.6, 1.2, 2.2, 0x55402e, r),
          { ...cyl(x + 2, z + 1, 1.1, 1.1, 0.3, 0x3d2e22, 0.2), clip: false },
          { ...cyl(x - 2, z - 1, 1.1, 1.1, 0.3, 0x3d2e22, 0.2), clip: false },
        ];
      }).flat(),
      // crates and barrels against the buildings
      ...scatter(40, 197, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 12 + rnd() * 56;
        const s = 0.9 + rnd() * 0.8;
        return rnd() > 0.5
          ? box(Math.cos(a) * d, Math.sin(a) * d, s, s, s, CRATE, rnd() * 3)
          : cyl(Math.cos(a) * d, Math.sin(a) * d, s * 0.5, s * 0.55, s * 1.3, 0x5e4632);
      }),

      // ── the cavern: rock heaped round the rim and pillars holding it up ──
      ...scatter(44, 211, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 70 + rnd() * 20;
        return rocks(Math.cos(a) * d, Math.sin(a) * d, 2.4 + rnd() * 2.6, rnd);
      }).flat(),
      ...scatter(16, 223, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 48 + rnd() * 32;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        // pillars of untouched rock, wide at the base, holding up the roof
        return [
          cyl(x, z, 2.2, 4.2, 16, pickOf(ROCK, rnd)),
          { ...cone(x, z, 5, 7, pickOf(ROCK, rnd), 15), clip: false },
        ];
      }).flat(),
      // rubble slopes you can walk up, banked against the rim
      ...scatter(26, 239, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 62 + rnd() * 14;
        const s = 2 + rnd() * 3;
        return box(Math.cos(a) * d, Math.sin(a) * d, s * 2.2, s * 0.5, s * 1.8, 0x5a5044, rnd() * 3);
      }),
      // and loose stone underfoot everywhere
      ...scatter(60, 251, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 14 + rnd() * 62;
        const s = 0.4 + rnd() * 0.7;
        return box(Math.cos(a) * d, Math.sin(a) * d, s, 0.26, s * 0.8, pickOf(ROCK, rnd), rnd() * 3);
      }),
    ],
  },
  {
    /*
     * The whole route on one map: five places, a road that joins them, and a
     * bus that drives it. Everything is a long way from everything else, which
     * is the point — the distance is what the bus is for, and walking it is
     * the choice you make when you have missed it.
     */
    id: "tranzit",
    name: "Bus",
    blurb:
      "Five places on one road: the depot, the diner, the farm, the power station and the town. A bus drives the route. Ride it or walk.",
    half: 190,
    ground: 0x3f3d33,
    sky: 0x14140f,
    fog: 0.006,
    light: 0.6,
    start: [0, 150],
    boxes: transitBoxes,
    marks: transitMarks,
    lava: transitLava,
    route: ROUTE,
    fires: [[0, 140], [-118, 34], [8, -12], [122, 40], [0, -140]],
    props: () => [
      /* ── the depot, where you start ───────────────────────────── */
      ...storefront(0, 152, 22, 16, 601, Math.PI),
      ...storefront(-20, 138, 12, 10, 607, Math.PI / 2),
      ...scatter(8, 613, (rnd) => {
        const x = -22 + rnd() * 44;
        return box(x, 128 + rnd() * 10, 4.6, 1.5, 2, 0x3a4a48, rnd() * 3);
      }),

      /* ── the diner, off to the west ───────────────────────────── */
      ...storefront(-118, 40, 20, 14, 619, -Math.PI / 2),
      ...house(-140, 22, 623),
      // the pumps and the canopy over them
      ...scatter(4, 629, (rnd) => {
        const x = -104 + rnd() * 8;
        const z = 26 + rnd() * 14;
        return [box(x, z, 1, 1.6, 1.4, 0xb8b0a2), box(x, z, 0.4, 0.5, 0.4, 0xd64545, 0, 1.6)];
      }).flat(),
      { ...box(-100, 33, 16, 0.5, 12, 0x8d8272), y: 4.4, clip: false },
      ...scatter(4, 631, (rnd) => box(-108 + rnd() * 16, 27 + rnd() * 12, 0.4, 4.4, 0.4, 0x8d8272)),

      /* ── the farm: the house, the barn, the silos ─────────────── */
      ...house(-30, -110, 211, transitBoxes, transitMarks),
      ...barn(20, -128, 223),
      ...silo(-2, -96),
      ...silo(7, -98),
      ...offRoute(scatter(40, 641, (rnd) => {
        const x = -60 + rnd() * 110;
        const z = -150 + rnd() * 70;
        return box(x, z, 1.7, 1.15, 1.3, 0xb9973f, rnd() * 3);
      })),

      /* ── the power station, east ──────────────────────────────── */
      ...ruinBlock(122, 46, 647),
      ...ruinBlock(140, 30, 653),
      ...storefront(108, 34, 16, 13, 659, -Math.PI / 2),
      // transformers and the pylons walking away from them
      ...scatter(9, 661, (rnd) => {
        const x = 100 + rnd() * 48;
        const z = 16 + rnd() * 44;
        return [box(x, z, 3, 3.4, 3, 0x5a5f66, rnd()), box(x, z, 0.3, 1.6, 0.3, 0x8d8272, 0, 3.4)];
      }).flat(),
      ...scatter(7, 673, (rnd) => {
        const z = -10 + rnd() * 100;
        const x = 150 + rnd() * 26;
        return [
          box(x, z, 0.5, 16, 0.5, 0x6b6d72),
          { ...box(x, z, 7, 0.4, 0.5, 0x6b6d72), y: 14, clip: false },
        ];
      }).flat(),

      /* ── the town, south, and the cracks through it ───────────── */
      ...house(-24, -8, 3, transitBoxes, transitMarks),
      ...house(26, -20, 7),
      ...house(-6, 26, 13),
      ...ruinBlock(-46, 10, 677),
      ...ruinBlock(44, 12, 683),
      ...lavaCrack(transitLava, 0, 6, 24, 5, 0.1).flat(),
      ...lavaCrack(transitLava, -18, -22, 6, 20, 0.2).flat(),
      ...lavaCrack(transitLava, 22, 4, 6, 18, -0.15).flat(),
      ...lavaCrack(transitLava, 0, -38, 26, 5, 0).flat(),

      /* ── the tunnel: a long covered run you can shelter in ────── */
      ...timbering(-150, 78, -104, 96, 14),
      ...scatter(18, 721, (rnd) => {
        const k = rnd();
        const x = -150 + k * 46;
        const z = 78 + k * 18;
        return box(x, z + (rnd() - 0.5) * 5, 1.4 + rnd(), 0.5, 1.2, 0x5f574e, rnd() * 3);
      }),

      /* ── the cornfield: easy to get into, hard to see out of ──── */
      ...scatter(340, 733, (rnd) => {
        const x = 62 + (rnd() - 0.5) * 74;
        const z = 104 + (rnd() - 0.5) * 62;
        if (onRoute(x, z)) return [];
        // stalks: thin, tall, and thick enough together to lose a road in
        return box(x, z, 0.34, 2.9 + rnd() * 0.7, 0.34, rnd() > 0.5 ? 0x6e6a2a : 0x5a5822, rnd() * 3);
      }).flat(),

      /* ── the hunter's cabin, off on its own in the trees ───────── */
      ...house(-132, -118, 743),
      ...scatter(26, 751, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 22 + rnd() * 26;
        return deadTree(-132 + Math.cos(a) * d, -118 + Math.sin(a) * d, 0.8 + rnd() * 0.7, rnd);
      }).flat(),

      /* ── the prototype: the oldest building out here, and the
           only one still standing square ──────────────────────────── */
      ...ruinBlock(140, -128, 757),
      ...scatter(16, 761, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 16 + rnd() * 22;
        const sz = 1.2 + rnd() * 1.8;
        return box(140 + Math.cos(a) * d, -128 + Math.sin(a) * d, sz * 2, sz * 0.6, sz * 1.6, 0x5a5044, rnd() * 3);
      }),

      /* ── the pylon: visible from most of the map, which is the
           point of it — something to steer by in the fog ─────────── */
      ...scatter(1, 769, () => {
        const X = -4;
        const Z = -168;
        const out = [];
        for (const [sx, sz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
          out.push({ ...box(X + sx, Z + sz, 0.6, 34, 0.6, 0x6b6d72), tilt: 0.06, clip: false });
        }
        for (let i = 1; i <= 6; i++) {
          const y = i * 5;
          out.push({ ...box(X, Z, 9, 0.4, 0.5, 0x6b6d72), y, clip: false });
          out.push({ ...box(X, Z, 0.5, 0.4, 9, 0x6b6d72), y, clip: false });
        }
        out.push({ ...box(X, Z, 13, 0.5, 0.6, 0x8d8272), y: 33, clip: false });
        return out;
      }).flat(),

      /* ── the road that joins the five, and what lines it ──────── */
      ...ROUTE.flatMap(([rx, rz], i) => {
        const next = ROUTE[(i + 1) % ROUTE.length];
        const out = [];
        // kerb stones down both sides of each leg, thinly
        for (let k = 0; k <= 14; k++) {
          const t = k / 14;
          const x = rx + (next[0] - rx) * t;
          const z = rz + (next[1] - rz) * t;
          const a = Math.atan2(next[1] - rz, next[0] - rx) + Math.PI / 2;
          for (const side of [-1, 1]) {
            out.push(
              { ...box(x + Math.cos(a) * side * 12, z + Math.sin(a) * side * 12, 1.6, 0.3, 1.6, 0x55524a, a), clip: false },
            );
          }
        }
        return out;
      }),
      // wrecks and rubble out in the country between the stops
      ...offRoute(scatter(60, 691, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 60 + rnd() * 110;
        return box(Math.cos(a) * d, Math.sin(a) * d, 4.2, 1.4, 1.9, pickR([0x30292a, 0x2f3634, 0x3a2f28], rnd), rnd() * 3);
      })),
      // dead hedgerow and stumps, which is most of what is out there
      ...offRoute(scatter(90, 701, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 46 + rnd() * 130;
        return deadTree(Math.cos(a) * d, Math.sin(a) * d, 0.7 + rnd() * 0.8, rnd);
      }).flat()),
      ...offRoute(scatter(70, 709, (rnd) => {
        const a = rnd() * Math.PI * 2;
        const d = 40 + rnd() * 140;
        const sz = 0.5 + rnd() * 0.9;
        return box(Math.cos(a) * d, Math.sin(a) * d, sz, 0.28, sz * 0.8, pickOf(ROCK, rnd), rnd() * 3);
      })),
    ],
  },
];

// every map is a zombies map; the name stays because the menus read it
const ZOMBIE_MAPS = MAPS;
const mapById = (id) => MAPS.find((m) => m.id === id) ?? MAPS[0];

/* The braziers' fires, handed back to the effects module when the map goes. */
const brazierFires = [];

function clearMap() {
  for (const f of brazierFires) f?.remove?.();
  brazierFires.length = 0;
  fx.clear();
  if (!mapGroup) return;
  mapGroup.traverse((o) => {
    if (!o.isMesh) return;
    // the unit box, cylinder and cone are shared with every other map and
    // with the zombies — disposing them would blank the whole game
    if (!SHARED_GEO.includes(o.geometry)) o.geometry.dispose();
    o.material.dispose?.();
  });
  scene.remove(mapGroup);
  mapGroup = null;
  obstacles.length = 0;
  blockers.length = 0;
  fires.length = 0;
}

/*
 * The map palettes that mean something definite. Taught once, the first time
 * a map is built — the palettes are declared well above, but the surfaces are
 * baked when the renderer is made, and this must run after both.
 */
let surfacesLearned = false;
function learnSurfaces() {
  if (surfacesLearned) return;
  surfacesLearned = true;
  teach(TRUNK, "bark");
  teach([0x3a3028], "bark");
  teach(ROCK, "rock");
  teach(CONCRETE, "concrete");
  teach(HOUSE_PALETTES.map((p) => p[0]), "plaster");
  teach(HOUSE_PALETTES.map((p) => p[1]), "brick");
  teach(TIMBER, "planks");
  teach([PLANK], "planks");
  teach([ADOBE], "plaster");
}

/* What the sky over a map looks like, from the colours the map was given. */
function skyLookFor(def) {
  const c = new THREE.Color(def.sky);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  const day = hsl.l > 0.3;
  const hex = (col) => col.getHex(THREE.SRGBColorSpace);
  if (day) {
    return {
      day: true,
      zenith: hex(c.clone().offsetHSL(0.02, 0.15, -0.22)),
      horizon: hex(c.clone().offsetHSL(0, -0.05, 0.08)),
      ground: hex(new THREE.Color(def.ground).multiplyScalar(0.6)),
      moon: 0xfff0d8,
      elevation: 0.95,
      bearing: -0.7,
      cloud: 0.42,
      stars: 0,
    };
  }
  return {
    day: false,
    zenith: hex(c.clone().multiplyScalar(0.32)),
    horizon: hex(c.clone().multiplyScalar(1.5).lerp(new THREE.Color(def.ground), 0.15)),
    ground: hex(new THREE.Color(def.ground).multiplyScalar(0.25)),
    moon: 0xb8c8f0,
    elevation: 0.52,
    bearing: -0.85,
    cloud: 0.5,
    stars: 1,
  };
}

/* A colour grade to suit the place: the woods cold, the streets sodium-warm. */
function gradeFor(def) {
  const id = def.id ?? "";
  if (/forest|wood|canopy/.test(id)) return "forest";
  if (/farm|field/.test(id)) return "farm";
  if (/deep|well|mine|vault/.test(id)) return "deep";
  if (/bus|town|street|city/.test(id)) return "town";
  return "industrial";
}

/* Give a plain box world-scale UVs, a tile every four metres on every face. */
function worldUvBox(geo, w, h, d, tile = 4) {
  const uv = geo.attributes.uv;
  const span = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let v = 0; v < uv.count; v++) {
    const [su, sv] = span[Math.floor(v / 4)] ?? [1, 1];
    uv.setXY(v, uv.getX(v) * (su / tile), uv.getY(v) * (sv / tile));
  }
  uv.needsUpdate = true;
  return geo;
}

function buildMap(def) {
  /*
   * Built here rather than when the module loaded.
   *
   * Every map used to generate its props at load: twenty-three maps, tens of
   * thousands of objects, for a game you can only ever be in one of. On a
   * desktop that is a slow first paint; on a phone it is the reason the tab
   * dies before the menu appears. The maps that are not being played now cost
   * nothing at all.
   *
   * It also has to happen before anything reads def.boxes or def.marks, since
   * those are filled by the buildings as they are generated.
   */
  /*
   * The boxes, the marks and the lava are filled by the buildings as they are
   * generated, and generation now happens every time a map is built rather
   * than once at load — so they have to be emptied first or a second visit to
   * a map has two of everything in it.
   */
  for (const sink of [def.boxes, def.marks, def.lava]) {
    if (Array.isArray(sink)) sink.length = 0;
  }
  // Super Low builds the map the way the game first did: flat materials, cone trees
  const retro = !!preset().retro;
  setRetroSurfaces(retro);
  const builtProps = typeof def.props === "function" ? def.props() : def.props;
  lightsUsed = 0;
  lavaPools.length = 0;
  for (const p of def.lava ?? []) lavaPools.push(p); // a fresh map gets the whole light budget back
  clearMap();
  mapDef = def;
  HALF = def.half;
  mapGroup = new THREE.Group();
  scene.add(mapGroup);

  /*
   * A sky, rather than a flat colour behind everything.
   *
   * One value across the whole background is the other half of why this looked
   * bare: real air is darker overhead than it is at the horizon, and without
   * that the ground meets nothing and the world has no depth to it. A gradient
   * costs one small canvas and is the cheapest depth in the game.
   */
  /*
   * The sky is a dome now (src/gfx/sky.js), and the same dome is the
   * environment every surface reflects. Night maps get a moon, stars and
   * drifting cloud; a daylight map gets a sun.
   */
  learnSurfaces();
  const look = skyLookFor(def);
  mapLook = look;
  sky.set(look);
  scene.background = retro ? retroSky(def.sky, def.ground) : new THREE.Color(look.horizon);
  sky.dome.visible = !retro;
  scene.environment = sky.bakeEnvironment(renderer);
  // the night sky is dim, so it is turned up as a fill rather than left as a mirror
  scene.environmentIntensity = look.day ? 1.0 : 2.5;
  fogLook = { color: new THREE.Color(def.sky), density: def.fog };
  frameState.fog.color.set(def.sky);
  frameState.fog.density = def.fog * (look.day ? 1.1 : 1.45);
  frameState.fog.falloff = look.day ? 0.06 : 0.11;
  frameState.moonDir.copy(sky.moonDir);
  frameState.moonCol.setHex(look.moon).multiplyScalar(look.day ? 1.4 : 0.9);
  frameState.exposure = look.day ? 1.0 : 1.45;
  renderer.toneMappingExposure = retro ? 1 : frameState.exposure;
  frameState.rays = look.day ? 0.5 : 1;
  frameState.grade = def.grade ?? (look.day ? "town" : gradeFor(def));
  syncFog();

  mapGroup.add(
    retro
      ? new THREE.HemisphereLight(0x3d5273, 0x0a0d12, 0.9) // the old sky light
      : new THREE.HemisphereLight(look.day ? 0x9ab4d8 : 0x40557a, look.day ? 0x4a4236 : 0x1a1612, look.day ? 0.9 : 0.85),
  );

  /*
   * One light from the sky, casting shadows round wherever you are rather
   * than across the whole map: the same shadow map spread over a box the size
   * of the play area was a metre to a texel, which is why shadows were blobs.
   */
  const moon = retro
    ? new THREE.DirectionalLight(0xa8c0e0, def.light) // and the old moon
    : new THREE.DirectionalLight(look.moon, (look.day ? 3.2 : 2.8) * def.light);
  moon.castShadow = true;
  const size = preset().shadowSize;
  moon.shadow.mapSize.set(size, size);
  const s = 34;
  Object.assign(moon.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 160 });
  moon.shadow.camera.updateProjectionMatrix();
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.035;
  mapGroup.add(moon);
  mapGroup.add(moon.target);
  moonLight = moon;

  const gk = groundKind(def.ground);
  const floor = retro
    ? new THREE.Mesh(
        new THREE.PlaneGeometry(HALF * 2, HALF * 2),
        new THREE.MeshStandardMaterial({ map: retroGround(def.ground), roughness: 0.96 }),
      )
    : new THREE.Mesh(
        groundGeometry(HALF, gk),
        groundMaterial(def.ground, HALF, { kind: gk, wet: look.day ? 0.25 : 0.65, mossAmt: gk === "earth" ? 0.5 : 0 }),
      );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  mapGroup.add(floor);
  blockers.push(floor);

  const wallMat = materialFor(0x2c3038, "box", { kind: "concrete" });
  for (const [px, pz, sx, sz] of [
    [0, -HALF, HALF * 2, 1],
    [0, HALF, HALF * 2, 1],
    [-HALF, 0, 1, HALF * 2],
    [HALF, 0, 1, HALF * 2],
  ]) {
    const wall = new THREE.Mesh(worldUvBox(new THREE.BoxGeometry(sx, 7, sz), sx, 7, sz), wallMat);
    wall.position.set(px, 3.5, pz);
    wall.castShadow = wall.receiveShadow = true;
    mapGroup.add(wall);
    blockers.push(wall);
  }

  // One material per colour, three shared geometries scaled per prop — a
  // forest is hundreds of pieces and they must not each allocate their own.
  const mats = new Map();
  /*
   * Lava is not lit by the map — it is the thing doing the lighting. Every
   * other prop is Lambert and takes its brightness from the moon and the
   * braziers, which in a dim street turns a red box into dark maroon. That is
   * why changing the colour alone did nothing: it was the right red, rendered
   * at a quarter brightness. These two are unlit, so they come out at exactly
   * the colour they are given.
   */
  const SELF_LIT = new Set([LAVA_DEEP, LAVA_HOT]);
  const matFor = (hex, shape = "box") => {
    const key = `${hex}:${shape}`;
    if (!mats.has(key)) {
      mats.set(
        key,
        SELF_LIT.has(hex)
          ? // brighter than white, so the bloom makes it glow
            new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(2.4) })
          : materialFor(hex, shape, { vertexColors: true }),
      );
    }
    return mats.get(key);
  };

  /*
   * A city of ruins is a couple of thousand pieces. Drawing them one at a
   * time would sink the frame rate, so every piece sharing a colour is baked
   * into a single merged mesh — a whole map ends up as a handful of draw
   * calls. Bullets still raycast against them exactly as before.
   */
  const buckets = new Map();
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const vpos = new THREE.Vector3();
  const vscale = new THREE.Vector3();

  const canopies = [];
  for (const p of builtProps) {
    // a tree's crown is foliage, not geometry: collected and grown below
    if (p.t === "canopy") {
      // on Super Low it is the old three stacked cones, built here with the rest
      if (retro) builtProps.push(...retroCrown(p));
      else canopies.push(p);
      continue;
    }
    const src = p.t === "cyl" ? UNIT_CYL : p.t === "cone" ? UNIT_CONE : UNIT_BOX;
    const rad = p.t === "cone" ? p.rad : p.rb;
    const sx = p.t === "box" ? p.w : rad;
    const sz = p.t === "box" ? p.d : rad;

    euler.set(0, p.r ?? 0, p.tilt ?? 0);
    quat.setFromEuler(euler);
    vpos.set(p.x, (p.y ?? 0) + p.h / 2, p.z);
    vscale.set(sx, p.h, sz);
    mat4.compose(vpos, quat, vscale);

    const shaped = src.clone();
    shaped.applyMatrix4(mat4);

    /*
     * Scale the texture to the world, not to the face.
     *
     * A box face gets UVs from nought to one however big it is, and the bake
     * transforms position and normal but never uv — so a ninety-six metre
     * slab and a quarter-metre plate each got exactly one copy of the detail
     * map. That is a texel density spread of about four hundred to one across
     * a single material, which is why big walls read as blurry smears and
     * small props read as busy. The border baked into the texture came out as
     * a three-metre band on the slab and a crisp line on the plate.
     *
     * BoxGeometry has a fixed layout — six faces in the order +X, -X, +Y, -Y,
     * +Z, -Z, four vertices each — so the world size each face spans is known
     * from the prop's own w, h and d. Done in local box space on purpose:
     * props carry rotation and tilt, and projecting world normals after the
     * matrix would stretch density on anything turned at an angle.
     *
     * Only boxes. The cylinder and the cone keep their own UVs, which wrap.
     */
    if (p.t === "box") {
      const TILE = 4; // metres to a tile
      const uv = shaped.attributes.uv;
      const span = [
        [p.d, p.h], [p.d, p.h],
        [p.w, p.d], [p.w, p.d],
        [p.w, p.h], [p.w, p.h],
      ];
      for (let v = 0; v < uv.count; v++) {
        const [su, sv] = span[Math.floor(v / 4)] ?? [1, 1];
        uv.setXY(v, uv.getX(v) * (su / TILE), uv.getY(v) * (sv / TILE));
      }
      uv.needsUpdate = true;
    }

    /*
     * Every piece gets its own slight shade.
     *
     * Merging by colour is what makes a two-thousand-piece map draw in a
     * handful of calls, but it also meant every crate in a yard was exactly
     * the same crate — and a row of identical objects reads as wallpaper
     * rather than as things. A colour per vertex, varied a little per piece
     * and again per face, breaks that up without costing a single draw call:
     * it rides along in the same merged buffer.
     *
     * Seeded off the position rather than random, so a map looks the same
     * every time you load it.
     */
    const count = shaped.attributes.position.count;
    const tint = new Float32Array(count * 3);
    const seed = Math.abs(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453);
    const piece = 0.86 + (seed % 1) * 0.28;
    for (let v = 0; v < count; v++) {
      // four vertices to a face, so shading per face rather than per corner
      const face = Math.floor(v / 4);
      const k = piece * (0.95 + ((Math.sin(face * 1.7 + seed) + 1) / 2) * 0.1);
      tint[v * 3] = k;
      tint[v * 3 + 1] = k;
      tint[v * 3 + 2] = k;
    }
    shaped.setAttribute("color", new THREE.BufferAttribute(tint, 3));

    const cast = p.clip !== false; // canopies and rafters cast nothing
    const shape = p.t === "cyl" ? "cyl" : p.t === "cone" ? "cone" : "box";
    const key = `${p.c}:${cast}:${shape}`;
    let bucket = buckets.get(key);
    if (!bucket) buckets.set(key, (bucket = { colour: p.c, cast, shape, geos: [] }));
    bucket.geos.push(shaped);

    if (p.clip === false) continue;

    // A real oriented box, with a bottom as well as a top — that is what
    // lets you walk through a doorway and stand under a roof.
    const hw = p.t === "box" ? p.w / 2 : (p.t === "cone" ? p.rad : p.rb);
    const hd = p.t === "box" ? p.d / 2 : hw;
    obstacles.push({
      x: p.x,
      z: p.z,
      hw,
      hd,
      bottom: p.y ?? 0,
      top: (p.y ?? 0) + p.h,
      cos: Math.cos(p.r ?? 0),
      sin: Math.sin(p.r ?? 0),
    });
  }

  // bake each colour group into one mesh
  for (const bucket of buckets.values()) {
    const merged = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    const mesh = new THREE.Mesh(merged, matFor(bucket.colour, bucket.shape));
    mesh.castShadow = bucket.cast;
    mesh.receiveShadow = true;
    mapGroup.add(mesh);
    blockers.push(mesh);
  }

  braziers.length = 0;
  for (const [bx, bz] of def.fires) {
    braziers.push({ x: bx, z: bz });
    // the barrel always stands; whether it lights the street depends on how
    // many are already doing so
    const light = budgetLight(0xff7a2a, 2.6, 22);
    if (light) {
      light.position.set(bx, 1.6, bz);
      mapGroup.add(light);
      fires.push(light);
    }

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.45, 1.1, 18),
      materialFor(0x5a4636, "cyl", { kind: "metal" }),
    );
    barrel.position.set(bx, 0.55, bz);
    barrel.castShadow = true;
    mapGroup.add(barrel);

    /*
     * A flame in the barrel. Every brazier in the game was a barrel and a
     * light with nothing burning in it — the ground round it was lit and the
     * source of the light was an empty drum. Two unlit cones, the inner one
     * paler, so it reads hot in the middle; now that bloom exists they glow
     * for nothing.
     */
    // the fire itself is the effects module's: licking flame and rising smoke
    brazierFires.push(fx.addFire(new THREE.Vector3(bx, 1.08, bz), 0.9));
    blockers.push(barrel);
    obstacles.push({
      x: bx, z: bz, hw: 0.55, hd: 0.55, bottom: 0, top: 1.1, cos: 1, sin: 0,
    });
  }

  // ── supply crates ──
  mysteryBoxes.length = 0;
  for (const b of def.boxes ?? []) {
    const crate = new THREE.Mesh(
      UNIT_BOX,
      // planks, glowing faintly from inside: the one crate worth walking to
      new THREE.MeshStandardMaterial({
        color: 0x8a6436,
        map: materialFor(0x8a6436, "box", { kind: "planks" }).map,
        normalMap: materialFor(0x8a6436, "box", { kind: "planks" }).normalMap,
        roughness: 0.75,
        emissive: 0xffb43c,
        emissiveIntensity: 0.18,
      }),
    );
    crate.scale.set(1.7, 1.15, 1.2);
    crate.position.set(b.x, b.y + 0.58, b.z);
    crate.castShadow = crate.receiveShadow = true;
    mapGroup.add(crate);

    const glow = budgetLight(0xffb43c, 2.6, 9);
    if (glow) {
      glow.position.set(b.x, b.y + 1.3, b.z);
      mapGroup.add(glow);
    }

    mysteryBoxes.push({ x: b.x, y: b.y, z: b.z, mesh: crate, glow });
    obstacles.push({
      x: b.x, z: b.z, hw: 0.9, hd: 0.65,
      bottom: b.y, top: b.y + 1.15, cos: 1, sin: 0,
    });
  }

  placePerkMachines();
  buildBus();
  spawnGhosts();
  buildGrid(); // everything is placed — index it for fast lookups
  if (retro) {
    // no grass, no leaves, no bushes: the old game had none
    foliage?.dispose();
    foliage = null;
  } else growFoliage(def, canopies, gk);
}

/* ── Super Low: the map pieces the game had before the graphics upgrade ── */

/* A tree's crown as three stacked cones, the way every tree used to be drawn. */
function retroCrown(c) {
  const s = c.rad / 2.4;
  const h = c.h;
  const mid = new THREE.Color(c.colour).multiplyScalar(0.85).getHex();
  return [
    { ...cone(c.x, c.z, 2.4 * s, 3.5 * s, c.colour, h * 0.66), tilt: c.lean },
    { ...cone(c.x, c.z, 1.8 * s, 2.9 * s, mid, h * 1.26), tilt: c.lean },
    { ...cone(c.x, c.z, 1.1 * s, 2.2 * s, c.colour, h * 1.86), tilt: c.lean },
  ];
}

/* The old sky: a gradient, darker overhead, taking a little of the ground's colour at the horizon. */
const retroSkies = new Map();
function retroSky(skyHex, groundHex) {
  const key = `${skyHex}:${groundHex}`;
  if (retroSkies.has(key)) return retroSkies.get(key);
  const c = document.createElement("canvas");
  c.width = 4; // it only varies vertically, so it needs no width
  c.height = 256;
  const g = c.getContext("2d");
  const top = new THREE.Color(skyHex).multiplyScalar(0.55);
  const mid = new THREE.Color(skyHex);
  const low = new THREE.Color(skyHex).lerp(new THREE.Color(groundHex), 0.45);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, `#${top.getHexString()}`);
  grad.addColorStop(0.55, `#${mid.getHexString()}`);
  grad.addColorStop(1, `#${low.getHexString()}`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  retroSkies.set(key, tex);
  return tex;
}

/* The old ground: the map's colour, flecked, with a darker edge every tile. */
const retroGrounds = new Map();
function retroGround(hex) {
  const key = `${hex}:${HALF}`;
  if (retroGrounds.has(key)) return retroGrounds.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const base = new THREE.Color(hex);
  const rgb = (k) => `${(base.r * 255 * k) | 0},${(base.g * 255 * k) | 0},${(base.b * 255 * k) | 0}`;
  g.fillStyle = `rgb(${rgb(1)})`;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = `rgba(${rgb(0.8 + Math.random() * 0.45)},${Math.random() * 0.6})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  g.strokeStyle = "rgba(0,0,0,0.5)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(HALF, HALF);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  retroGrounds.set(key, tex);
  return tex;
}

/*
 * The living part of a map: crowns on the trees, bushes round them, and grass
 * wherever the ground is earth and nothing is standing on it.
 */
let foliage = null;
function growFoliage(def, canopies, groundKindNow) {
  foliage?.dispose();
  foliage = null;
  const rnd = rngFrom((def.half ?? 50) * 7919 + canopies.length);
  const trees = canopies.map((c) => ({
    x: c.x, z: c.z, y: c.y ?? 0, height: c.h, radius: c.rad, lean: c.lean, colour: c.colour, kind: "conifer",
  }));
  const bushes = [];
  const free = (x, z, r) => spotIsClear(x, z, r) && !(lavaPools.length && inLava(x, z));
  // undergrowth round the trees, and scattered where the ground is open
  for (const t of trees) {
    if (rnd() < 0.35) {
      const a = rnd() * Math.PI * 2;
      const x = t.x + Math.cos(a) * (1.6 + rnd() * 2);
      const z = t.z + Math.sin(a) * (1.6 + rnd() * 2);
      if (free(x, z, 0.8)) bushes.push({ x, z, radius: 0.6 + rnd() * 0.7, colour: t.colour });
    }
  }
  const earth = groundKindNow === "earth" && def.id !== "buried";
  if (earth) {
    for (let i = 0; i < (trees.length ? 30 : 14); i++) {
      const x = (rnd() * 2 - 1) * HALF * 0.9;
      const z = (rnd() * 2 - 1) * HALF * 0.9;
      if (free(x, z, 1)) bushes.push({ x, z, radius: 0.5 + rnd() * 0.8, colour: pickOf(CANOPY, rnd) });
    }
  }
  if (!trees.length && !bushes.length && !earth) return;
  const grass = earth
    ? {
        colour: new THREE.Color(def.ground).lerp(new THREE.Color(0x4a6a2a), 0.45).getHex(),
        density: def.grass ?? (trees.length ? 1 : 0.6),
        avoid: (x, z) =>
          !spotIsClear(x, z, 0.25) ||
          (lavaPools.length && inLava(x, z)) ||
          braziers.some((b) => Math.hypot(b.x - x, b.z - z) < 1.2),
      }
    : null;
  foliage = createFoliage({ scene, renderer, half: HALF, quality: gfx.level, trees, bushes, grass });
  mapGroup.add(foliage.group);
}

/* Where the braziers burn, for the hazard check. Filled by buildMap. */
const braziers = [];

const STEP = 0.35; // anything this low is stepped over, not bumped into

/*
 * Obstacle lookup grid. The forest is several hundred props, and twenty
 * zombies each probing several directions per frame would otherwise be tens
 * of thousands of box tests. Bucket the obstacles by cell and only ever look
 * at the handful nearby.
 */
const CELL = 5;
const NO_OBSTACLES = [];
let grid = new Map();

const cellKey = (x, z) =>
  Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);

function buildGrid() {
  grid = new Map();
  for (const o of obstacles) {
    const pad = Math.max(o.hw, o.hd) + 1.2;
    const x0 = Math.floor((o.x - pad) / CELL);
    const x1 = Math.floor((o.x + pad) / CELL);
    const z0 = Math.floor((o.z - pad) / CELL);
    const z1 = Math.floor((o.z + pad) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cx * 100003 + cz;
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(o);
      }
    }
  }
}

const near = (x, z) => grid.get(cellKey(x, z)) ?? NO_OBSTACLES;

/*
 * Something solid along this heading, within `reach`?
 *
 * The step has to stay under twice the probe radius or thin geometry slips
 * between two samples unnoticed — a house wall is only 0.6 thick, so a 2.2
 * step missed buildings entirely and the zombies walked straight into them.
 */
const PROBE_STEP = 1.2;

function pathBlocked(x, z, dx, dz, feetY, radius, reach) {
  const probe = { x: 0, z: 0 };
  for (let s = 0.9; s <= reach; s += PROBE_STEP) {
    probe.x = x + dx * s;
    probe.z = z + dz * s;
    for (const o of near(probe.x, probe.z)) {
      if (o.top <= feetY + STEP) continue; // low enough to walk over
      if (o.bottom >= feetY + 1.75) continue; // high enough to walk under
      if (overlapsBox(probe, radius, o)) return true;
    }
  }
  return false;
}

function overlapsBox(pos, radius, o) {
  const dx = pos.x - o.x;
  const dz = pos.z - o.z;
  const lx = dx * o.cos - dz * o.sin;
  const lz = dx * o.sin + dz * o.cos;
  return Math.abs(lx) < o.hw + radius && Math.abs(lz) < o.hd + radius;
}

/**
 * Lowest solid surface above the feet — a ceiling. Without this, anything
 * moving upward passes straight through an upper floor, which is how zombies
 * were arriving inside the room above you.
 */
function ceilingAt(pos, radius, feetY, headroom = 1.75) {
  let low = Infinity;
  for (const o of near(pos.x, pos.z)) {
    if (o.bottom < feetY + 0.1) continue; // at or below us, not overhead
    if (o.bottom < low && overlapsBox(pos, radius * 0.6, o)) low = o.bottom;
  }
  void headroom;
  return low;
}

/** Highest surface at or below the feet. 0 is the floor. */
function groundHeightAt(pos, radius, feetY = 0) {
  let top = 0;
  // a smaller footprint here, so you fall off a crate at its edge rather
  // than hovering half a body-width past it
  for (const o of near(pos.x, pos.z)) {
    if (o.top > feetY + STEP) continue; // overhead — a roof, not a floor
    if (o.top > top && overlapsBox(pos, radius * 0.45, o)) top = o.top;
  }
  return top;
}

/**
 * Eject a circle of `radius` from any oriented box tall enough to matter.
 * Anything whose top is at or below the feet is something you stand on, not
 * something you walk into — that is what lets you jump onto crates and over
 * low cover. Returns the height of the tallest thing that blocked, or 0.
 */
function pushOut(pos, radius, feetY = 0, height = 1.75) {
  let blocked = 0;
  for (const o of near(pos.x, pos.z)) {
    if (o.top <= feetY + STEP) continue; // walk over it or stand on it
    if (o.bottom >= feetY + height) continue; // duck under it — doorways, roofs

    const dx = pos.x - o.x;
    const dz = pos.z - o.z;
    const lx = dx * o.cos - dz * o.sin;
    const lz = dx * o.sin + dz * o.cos;
    const ex = o.hw + radius;
    const ez = o.hd + radius;
    if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) continue;

    if (o.top > blocked) blocked = o.top;

    let nx = lx;
    let nz = lz;
    if (ex - Math.abs(lx) < ez - Math.abs(lz)) nx = (lx < 0 ? -1 : 1) * ex;
    else nz = (lz < 0 ? -1 : 1) * ez;

    pos.x = o.x + nx * o.cos + nz * o.sin;
    pos.z = o.z - nx * o.sin + nz * o.cos;
  }
  return blocked;
}

// ── weapon viewmodels ────────────────────────────────────────────
/*
 * A first-person weapon: the detailed model from src/gfx/guns.js — real
 * silhouettes, moving parts, a muzzle and an ejection port — held in the
 * hands of the arms below. The group it returns is still the thing the sway,
 * recoil and aiming code moves about; everything inside it is the module's.
 */
/*
 * Everything held in first person hangs off this rather than off the camera.
 *
 * Aiming narrows the field of view to zoom the world — and the gun in your
 * hands was drawn through the same lens, so a 3× zoom made it three times the
 * size and it filled the screen. Shooters draw the weapon at a fixed field of
 * view instead. Squashing this group across and up by exactly the zoom does
 * the same thing: a point at (x, y, z) in front of the eye shrunk to
 * (kx, ky, z) projects through the narrow lens where it would through the
 * wide one. The world zooms; what you are holding does not. The arms solve
 * onto the grips in their own group's frame, so the squash cancels out there.
 */
const vmRoot = new THREE.Group();
camera.add(vmRoot);
const vmTan = (fov) => Math.tan(THREE.MathUtils.degToRad(fov) / 2);

function buildViewmodel(id) {
  const model = buildWeaponModel(id);
  vmodels[id] = model;
  const g = model.group;
  g.position.set(0.26, -0.24, -0.5);
  g.visible = false;
  g.traverse((o) => (o.castShadow = false));
  vmRoot.add(g);
  return g;
}

/* The detailed models behind the viewmodel groups, by id, for their muzzle and ejection points. */
const vmodels = {};

/*
 * Built the first time each is needed rather than all thirty-nine at start-up:
 * a detailed gun takes a few milliseconds to make, and the whole armoury
 * up front was most of a second on a tablet before the menu could appear.
 * Reading viewmodels[id] builds it; Object.values() sees only the ones made.
 */
const WEAPON_IDS = new Set(WEAPONS.map((w) => w.id));
const viewmodels = new Proxy(
  {},
  {
    get(made, id) {
      if (typeof id === "string" && !(id in made) && WEAPON_IDS.has(id)) made[id] = buildViewmodel(id);
      return made[id];
    },
  },
);
// the two everyone starts with, and the knife that is always to hand
void viewmodels.pistol;
void viewmodels.knife;

/* The arms that hold whichever of them is out, on the camera beside it. */
const fpArms = buildArms();
vmRoot.add(fpArms.group);
let wasScoped = false;

/*
 * A budget for dynamic lights, because they are what was making the big maps
 * crawl.
 *
 * Three.js lights the scene in one pass: every light is worked out for every
 * lit pixel, so cost is lights × pixels whether the light reaches that pixel
 * or not. The city had ten braziers, four perk machines, the box, the
 * The Upgrader, the bank, two benches, a socket and three glowing parts all
 * carrying one each — better than twenty, and a shader recompile every time
 * the count changed.
 *
 * Anything that only needs to be *seen* in the dark does not need a light at
 * all: an emissive material glows on its own for nothing. Lights are for
 * things that light their surroundings, and there is a hard ceiling on those.
 */
// six of the map's own, plus the two the effects module lends to flashes and
// blasts: the same eight a frame paid for before it existed
const LIGHT_BUDGET = 6;
let lightsUsed = 0;

/** A light, if there is room in the budget. Returns null when there is not. */
function budgetLight(colour, intensity, distance) {
  if (lightsUsed >= LIGHT_BUDGET) return null;
  lightsUsed++;
  return new THREE.PointLight(colour, intensity, distance, 2);
}

// ── effects pools ────────────────────────────────────────────────
// never drawn: which of the two is handed to spatter() says blood or dirt
const bloodMat = new THREE.MeshBasicMaterial({ color: 0x8e1414 });
const dirtMat = new THREE.MeshBasicMaterial({ color: 0x4a3a26 });

function spatter(at, dir, count, mat = bloodMat) {
  // drawn by the effects module: a spray of blood, or dirt kicked up
  if (!at) return;
  if (mat === dirtMat) fx.dirt(at, count);
  else fx.blood(at, dir ?? FX_UP, count, { headshot: count >= 14 });
}

/*
 * Blood running out of a wound, rather than thrown off by the impact.
 *
 * spatter() fires particles outward along the shot at two to five metres a
 * second, which reads as the spray of the hit. This drops them instead: almost
 * no sideways speed, started just inside the body and already falling, and
 * living long enough to be watched. It is what makes a stab leave something
 * behind once the spray has gone.
 */
function bleedFrom(at, count) {
  if (at) fx.bleed(at, count);
}

/*
 * Taking one apart at the waist.
 *
 * A zombie is already built in two pieces — `body` carries the torso, head and
 * arms, and the legs hang off the group under it — so cutting one in half is
 * re-parenting rather than cutting: `body` is lifted out into the scene with
 * its world transform kept, and from then on the two halves fall under their
 * own momentum. The legs stay where they were and buckle.
 *
 * The top half is NOT a hitbox any more. It is off the zombie's group, so the
 * torso and head meshes it carries have to come out of the raycast list or you
 * would go on shooting a piece of scenery that no longer has any health.
 */
function cutInHalf(z, dir) {
  // a crawler has nothing below the waist left to cut away
  if (!z.rig || z.halved || z.crawler) return;
  z.halved = true;

  // the spine comes off the hips and takes the top half with it
  const body = z.rig.cut(scene);
  const at = body.position.clone();
  unregisterZombie(z);

  z.topHalf = body;
  z.topVel = dir
    .clone()
    .setY(0)
    .normalize()
    .multiplyScalar(1.1 + Math.random() * 0.8)
    .add(new THREE.Vector3((Math.random() - 0.5) * 1.1, 2.1 + Math.random(), (Math.random() - 0.5) * 1.1));
  z.topSpin = new THREE.Vector3(
    2 + Math.random() * 3,
    (Math.random() - 0.5) * 3,
    (Math.random() - 0.5) * 4,
  );

  // the cut itself: a burst along the blade, then it pours out of both ends
  spatter(at, dir, 18);
  bleedFrom(at, 16);
  setTimeout(() => bleedFrom(at, 10), 120);
}

/*
 * Legs blown off. A blast that does not kill a zombie outright can take both
 * legs off at the thigh, and it keeps coming: flat on its front, dragging
 * itself along by the arms (the crawl is posed in src/gfx/anim.js; the shader
 * takes the legs away). Slower, low to the ground, and it can no longer climb
 * or leap — so it is a different threat rather than a lesser one: it is under
 * your sights, and easy to forget about until it has your ankle.
 *
 * The bosses and anything still clawing out of the earth are left whole.
 */
function crawlerChance(z, near, quiet) {
  if (z.crawler || z.halved || z.dying > 0 || z.hp <= 0 || z.rising > 0 || !z.rig) return 0;
  if (ZOMBIE_TYPES[z.kind]?.boss) return 0;
  // the closer to the middle of it, the likelier; an arc's small burst rarely does it
  return (quiet ? 0.12 : 0.42) * (0.35 + 0.65 * near);
}

function makeCrawler(z) {
  z.crawler = true;
  z.speed = Math.min(z.speed * 0.45, 1.7);
  z.climbing = false;
  z.leapT = 0;
  z.rig.uniforms.uLegs.value = 1;
  // its shadow is the length of a body lying down now, not the width of two feet
  z.rig.blob?.scale.set(0.8, 1, 1.5);
  // the shins are not there to be shot any more
  for (const hb of z.rig.hitboxes) {
    if (!hb.parent?.name.startsWith("shin")) continue;
    const i = hitboxes.indexOf(hb);
    if (i !== -1) hitboxes.splice(i, 1);
  }
  const at = new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 0.35, z.group.position.z);
  spatter(at, FX_UP, 18);
  bleedFrom(at, 14);
  setTimeout(() => bleedFrom(at, 10), 160);
  setTimeout(() => bleedFrom(at, 6), 420);
  sfx.screech(new THREE.Vector3(at.x, at.y + 0.2, at.z), z.persona?.seed / 100);
}

/*
 * The blade keeps what it has been used on.
 *
 * game.knifeBlood climbs with every zombie the knife touches and stays put for
 * the rest of the run, so a knife you have been living off looks like it. Steel
 * goes dark red, and loses its polish as it goes — wet blood is not a mirror,
 * so roughness climbs while metalness drops.
 */
const KNIFE_BLOOD_PER_HIT = 0.14;

/*
 * Two attacks, and which one you get is decided by your feet.
 *
 * Running, you have no time to wind up: the knife goes straight in, stays in
 * while you close, and is dragged back out — a full second, and the wound is
 * left behind pouring. Standing, you have the room to swing, so it is one cut
 * across that takes the zombie apart in half the time.
 *
 * Both are longer than the old 0.55s cooldown, so `swing` sets the cooldown
 * from whichever it picked. An animation that can be re-triggered partway
 * through reads as a stutter rather than an attack.
 */
const STAB_TIME = 1.0;
const SLASH_TIME = 0.5;

function paintKnife() {
  const k = Math.min(1, Math.max(0, game.knifeBlood ?? 0));
  // the detailed blade stains from its edge and point inward
  setKnifeBlood(k);
}

/*
 * The flash at the muzzle and the brass out of the side. Taken from the
 * gun's own muzzle and ejection port when its model says where they are,
 * otherwise from where a gun would be.
 */
const muzzleWorld = new THREE.Vector3();
const ejectWorld = new THREE.Vector3();
const camRight = new THREE.Vector3();
const camUp = new THREE.Vector3();
const casingVel = new THREE.Vector3();
function muzzleFlash(w) {
  const e = camera.matrixWorld.elements;
  camRight.set(e[0], e[1], e[2]);
  camUp.set(e[4], e[5], e[6]);
  const vm = vmodels[curSlot().id];
  if (vm?.muzzle && view.mode === 0) vm.muzzle.getWorldPosition(muzzleWorld);
  else muzzleWorld.copy(camera.position).addScaledVector(camDir, 0.75).addScaledVector(camRight, 0.18).addScaledVector(camUp, -0.12);
  const colour = w.blast?.colour ?? (w.id === "raygun" ? 0x6bff8a : w.id === "raygun2" ? 0xb86bff : w.id === "infinitysprayer" ? 0xffa040 : 0xffc070);
  const scale = w.pellets > 1 ? 1.5 : w.projectile ? 1.3 : /pistol|fiveseven|tac45|b23r|kap40|executioner/.test(w.id) ? 0.8 : 1;
  fx.muzzle(muzzleWorld, camDir, scale, colour);
  // brass, from anything that has a case to throw
  if (!w.projectile && !w.wind && !w.melee && !/raygun|jetgun|olympia|r870|stakeout|krm262|executioner/.test(w.id)) {
    if (vm?.eject && view.mode === 0) vm.eject.getWorldPosition(ejectWorld);
    else ejectWorld.copy(muzzleWorld).addScaledVector(camDir, -0.35);
    casingVel.copy(camRight).multiplyScalar(1.8 + Math.random()).addScaledVector(camUp, 1.4 + Math.random() * 0.8).addScaledVector(camDir, -0.4);
    fx.casing(ejectWorld, casingVel);
  }
}

/* What a bullet struck, for the kind of impact it throws up. */
function surfaceOf(obj) {
  const kind = obj?.material?.userData?.kind;
  if (kind === "metal") return "metal";
  if (kind === "planks" || kind === "bark") return "wood";
  if (kind === "earth" || obj?.geometry?.type === "PlaneGeometry") return "dirt";
  return "stone";
}

function tracer(from, to) {
  fx.tracer(from, to);
}

// ── zombies ──────────────────────────────────────────────────────
const zombies = [];
const hitboxes = []; // raycast targets, mapped back via userData

const pick = (arr) => arr[(Math.random() * arr.length) | 0];

const RISE_TIME = 1.9; // how long a zombie takes to climb out of the ground
const BURIED = 2.0; // how far below the floor it starts
const ZOMBIE_DAMAGE = 33; // a walker's bite: three of them and you are down
const FLOOR_RISE = 3.7; // a storey — the most they will leap in one go
const CLIMB_SPEED = 2.3; // how fast they haul themselves up a wall

// One shared cube, scaled per piece. Thirty zombies with twenty pieces each
// would otherwise mean six hundred separate geometries.
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(0.62, 1, 1, 8); // tapered, for trunks
const UNIT_CONE = new THREE.ConeGeometry(1, 1, 7); // low-poly canopy
const SHARED_GEO = [UNIT_BOX, UNIT_CYL, UNIT_CONE];

/*
 * A zombie: a sculpted, skinned body from src/gfx/humanoid.js, dressed and
 * wounded at random so that no two in a crowd are the same.
 *
 * The specials keep a build that tells you what they are from across the map
 * — the Big Dude is a brute, the fat one is heavy, the fast ones are thin —
 * and the ordinary dead come in all three.
 */
const ZOMBIE_BUILD = {
  fat: "heavy",
  bigdude: "brute",
  runner: "slim",
  finisher: "slim",
  hopper: "slim",
  ...NEW_BUILDS, // the plated zombie, the leaper, the spitter and the bosses (src/enemies.js)
};

function buildZombie(kind) {
  const r = Math.random();
  const build = ZOMBIE_BUILD[kind] ?? (r < 0.62 ? "lean" : r < 0.82 ? "heavy" : "slim");
  // Super Low brings back the old block zombie, on the same skeleton and the same rig
  const rig = preset().retro
    ? createHumanoid({ blocky: { kind } })
    : createHumanoid({ build, look: zombieLook(kind) });
  // the Marksman blends into the treeline until it fires
  if (kind === "marksman") rig.uniforms.uOpacity.value = 0.45;
  return { group: rig.group, rig, torso: rig.torso, head: rig.head, mats: [], flashMats: [] };
}

/*
 * The roster. Speeds and health are absolute; the wave scaling multiplies
 * them afterwards. `chance` is the flat roll per spawn — what is left over
 * is an ordinary walker.
 */
const ZOMBIE_TYPES = {
  fat:      { chance: 0.10,  hp: 200, speed: 0.88, dmg: 33,  scale: 1.4,  label: "a fat one" },
  runner:   { chance: 0.05,  hp: 60,  speed: 6,    dmg: 33,  scale: 0.92, label: "a runner" },
  hopper:   { chance: 0.025, hp: 70,  speed: 2.2,  dmg: 33,  scale: 0.9,  label: "a hopper" },
  // the Finisher is the fast one, the Big Dude the slow one
  finisher: { chance: 0.025, hp: 10,  speed: 5.4,  dmg: 100, scale: 0.95, label: "a finisher" },
  bigdude:  { chance: 0.01,  hp: 500, speed: 1.15, dmg: 99,  scale: 2,    label: "the Big Dude", boss: true },
  reviver:  { chance: 0.01,  hp: 100, speed: 1.75, dmg: 33,  scale: 1,    label: "a Reviver", boss: true },
  marksman: { chance: 0.01,  hp: 120, speed: 1.6,  dmg: 70,  scale: 1,    label: "the Marksman", boss: true, sniper: true },
  walker:   { chance: 0,     hp: 100, speed: 1.75, dmg: 33,  scale: 1,    label: "a walker" },
  // the plated zombie, the leaper, the spitter and the wave bosses (src/enemies.js)
  ...NEW_KINDS,
};

/*
 * The worse the night, the more of them are something other than a walker.
 * Insane rolls a special three times as often as easy does, which is what
 * separates a hard night from a long one: on easy you fight numbers, on insane
 * you fight the roster.
 */
function rollKind() {
  const rarity = game.diff.rarity ?? 1;
  const r = Math.random();
  let acc = 0;
  for (const [id, t] of Object.entries(ZOMBIE_TYPES)) {
    // a newer kind comes in from its own wave, rare at first (src/enemies.js)
    const chance = kindChance(t, game.wave);
    if (!chance) continue;
    acc += Math.min(chance * rarity, chance * 4);
    if (r < acc) return id;
  }
  return "walker";
}

const CORPSE_TIME = 60; // how long a body lies there before it fades

/*
 * What a wave does to a zombie's health: a third again, compounding.
 *
 * Compounding gets enormous fast — 1.8 trillion times by wave 100, and past
 * what a double can hold at all by wave 2490, where it becomes literally
 * Infinity. An infinite health pool does not fail loudly, it fails strangely:
 * the knife works out its damage as maxHp/wave, and Infinity over anything is
 * still Infinity, so one stab would take a zombie from Infinity to -Infinity
 * and kill it outright — the hardest zombie in the game dying to a single
 * knife. The cap keeps every number finite so the rules go on meaning what
 * they say, at a height no one can fight through anyway.
 */
const HP_PER_WAVE = 1.33;
const HP_CEILING = 1e12;
const waveHealth = (wave) =>
  Math.min(HP_CEILING, HP_PER_WAVE ** Math.max(0, (wave ?? 1) - 1));
const REVIVE_TIME = 5; // a Reviver gets back up this long after falling
const REVIVES_MAX = 3; // and only this many times before it stays down
/*
 * How long a zombie may go nowhere before it is dug up and sent back in.
 *
 * There is always one last zombie you cannot find. It is wedged between two
 * pieces of furniture, or standing on a stair tread it cannot get off, or it
 * came up inside a wall — and the wave will not end until it is dead, so the
 * game stops. Rather than chase every way that can happen, watch for a zombie
 * that is not getting anywhere and put it back on the map near you.
 */
const STUCK_TIME = 6;
const STUCK_DIST = 0.9; // moved less than this in that time counts as stuck

/*
 * How many are allowed on their feet at once, and how fast they come.
 *
 * A wave used to arrive all together: the whole round's worth clawing up in
 * the first few seconds, which is a wall rather than a fight, and the reason
 * the early rounds felt heavier than the map could carry. It builds now — a
 * handful on the first rounds, the full crowd only once you are deep in.
 */
const MAX_LIVE_CAP = 16;
const liveCap = () => Math.min(MAX_LIVE_CAP, 5 + Math.floor(game.wave * 1.2));
const spawnGap = () => Math.max(0.5, 1.7 - game.wave * 0.05) * game.diff.rate;

const MAX_LIVE = MAX_LIVE_CAP; // kept for anything still reading it
const MAX_CORPSES = 10; // bodies left lying about before the oldest fade

/*
 * Still in the fight. A body counts as dead the instant it drops — except a
 * Reviver, which is only down until someone finishes it, so it must keep its
 * place in the wave and in the count of what is left.
 */
// a Money Crab friend is not fighting you, so it never holds a wave open
const stillFighting = (z) => !z.friend && (z.dying <= 0 || (z.kind === "reviver" && !z.finished));
const liveCount = () => zombies.reduce((n, z) => n + (stillFighting(z) ? 1 : 0), 0);

/** Once the bodies pile up, send the oldest on their way early. */
function trimCorpses() {
  let corpses = zombies.filter((z) => !z.friend && !stillFighting(z) && z.dying < CORPSE_TIME);
  while (corpses.length > MAX_CORPSES) {
    let oldest = corpses[0];
    for (const z of corpses) if (z.dying > oldest.dying) oldest = z;
    oldest.dying = CORPSE_TIME;
    corpses = corpses.filter((z) => z !== oldest);
  }
}

/*
 * Somewhere out on the perimeter, clear of the player and clear of anything
 * solid. Coming up inside a wall is one of the ways a zombie ends up somewhere
 * it can never walk out of.
 */
function pickSpawnPoint(minFromPlayer = 15) {
  const ring = HALF * 0.82;
  let best = [0, 0];
  for (let tries = 0; tries < 40; tries++) {
    const a = Math.random() * Math.PI * 2;
    const d = ring * (0.75 + Math.random() * 0.25);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    best = [x, z];
    if (Math.hypot(x - player.pos.x, z - player.pos.z) < minFromPlayer) continue;
    if (spotIsClear(x, z, 0.9)) return [x, z];
  }
  return best;
}

/*
 * Take a zombie that is going nowhere and bury it somewhere it can walk out
 * of. It keeps its health and its kind — this is not a fresh one, it is the
 * same one dug up and put back where it can reach you. Closer than a normal
 * spawn, because the usual reason you notice is that it is the last one left
 * and you have been looking for it.
 */
function digOutZombie(z) {
  const [x, zz] = pickSpawnPoint(12);
  z.group.position.set(x, -BURIED, zz);
  z.y = -BURIED;
  z.vy = 0;
  z.grounded = true;
  z.climbing = false;
  z.rising = RISE_TIME * 0.6;
  z.stuckFor = 0;
  z.lastX = x;
  z.lastZ = zz;
  z.blocked = false;
  z.flank = 0;
  z.leapT = 0;
  spatter(new THREE.Vector3(x, 0.15, zz), new THREE.Vector3(0, 1, 0), 10, dirtMat);
  sfx.dig(new THREE.Vector3(x, 0.3, zz));
}

function spawnZombie(wave, forceKind = null) {
  // a kind asked for by name (a boss's call), the wave's boss when it is due (src/enemies.js), or a roll
  const kind = forceKind ?? nextKind(wave) ?? (wave >= 3 ? rollKind() : "walker");
  const type = ZOMBIE_TYPES[kind];

  const model = buildZombie(kind);
  const scale = type.scale;
  /*
   * No two of them built quite the same. Every zombie had identical
   * proportions, so a crowd was one model repeated twenty times — and a crowd
   * is precisely when that shows. A little height, a little breadth, and a
   * stoop that varies: enough that no two silhouettes match.
   */
  const build = 0.92 + Math.random() * 0.16;
  const tall = 0.92 + Math.random() * 0.16;
  model.group.scale.set(scale * build, scale * tall, scale * build);

  const [x, z] = pickSpawnPoint();

  model.group.position.set(x, -BURIED, z);
  scene.add(model.group);

  // earth bursting open where it comes up
  spatter(new THREE.Vector3(x, 0.15, z), new THREE.Vector3(0, 1, 0), 16, dirtMat);
  sfx.dig(new THREE.Vector3(x, 0.3, z));

  // Both the punch and the staying power grow every wave, so a night that
  // starts survivable stops being one.
  /*
   * Health is the only thing a wave changes now.
   *
   * It used to climb three ways at once — a bit more health, a bit more
   * punch, a bit more speed — which is three dials to feel at once and the
   * reason a late wave turned into something you could not outrun or survive.
   * A zombie now walks and hits exactly as hard on wave 500 as on wave 1, and
   * is simply much harder to put down. Difficulty still scales all three; it
   * is the wave that no longer does.
   *
   * And it compounds rather than adding: a third again per wave, not a fixed
   * step. See HP_PER_WAVE for what that costs.
   */
  const hpScale = waveHealth(wave);
  const D = game.diff;
  const base = { hp: type.hp, speed: type.speed, dmg: type.dmg };

  const z0 = {
    kind,
    ...model,
    hp: base.hp * hpScale * D.health,
    maxHp: base.hp * hpScale * D.health,
    // the random spread stays: a crowd that moves at one speed reads as a grid
    speed: base.speed * D.speed * (0.9 + Math.random() * 0.2),
    damage: base.dmg * D.damage,
    radius: 0.45 * scale,
    phase: Math.random() * Math.PI * 2,
    attackCd: 0,
    y: -BURIED,
    vy: 0,
    grounded: true,
    rising: RISE_TIME, // claws its way up out of the earth before it hunts
    wander: Math.random() * Math.PI * 2, // bearing taken when it loses you
    flank: 0, // seconds left committed to rounding one side of an obstacle
    side: Math.random() < 0.5 ? 1 : -1,
    thinkCd: Math.random() * 0.3, // staggered so they don't all re-plan together
    blocked: false,
    flankX: 0,
    flankZ: 0,
    jumpCd: 0,
    climbing: false,
    flash: 0,
    dying: 0,
    finished: false,
    growlCd: Math.random() * 6,
    // watched, so one that wedges itself can be dug out again
    stuckFor: 0,
    lastX: x,
    lastZ: z,
    /*
     * How this one in particular goes down. Taken once at spawn rather than
     * rolled while it falls, so a body does not change its mind halfway — and
     * so a heap of them lands as a heap rather than a row of dominoes.
     */
    fallTilt: (Math.random() - 0.5) * 0.55,
    fallTwist: (Math.random() - 0.5) * 1.4,
    bodyRest: 0,
    halved: false,
    crawler: false, // legs blown off: it drags itself along
    topHalf: null,
    topLanded: false,
    // the way this one in particular moves: its hunch, its arms, its limp
    persona: rollPersona(kind),
    attackT: -1,
    reveal: 0,
    posedDead: false,
  };

  for (const hb of model.rig.hitboxes) {
    hb.userData.zombie = z0;
    hitboxes.push(hb);
  }
  zombies.push(z0);
  onSpawned(z0); // a new kind's own pieces and state (src/enemies.js)
  return z0;
}

/* ── perk machines ───────────────────────────────────────────── */

const PERKS_FOR_SALE = [
  { id: "jugg",   name: "Iron Skin", cost: 2500, colour: 0xd64545, desc: "Double health" },
  { id: "speed",  name: "Quickhands", cost: 2000, colour: 0x4aa3ff, desc: "Reload twice as fast" },
  { id: "dtap",   name: "Heavy Rounds", cost: 2000, colour: 0xffc94a, desc: "Double damage" },
  { id: "stamin", name: "Longlegs", cost: 2000, colour: 0x5fd77a, desc: "Move half again as fast" },
];

const perkMachines = [];
const ownedPerks = new Set();

const hasPerk = (id) => ownedPerks.has(id);

/* ── paid ways through, and guns on the wall ─────────────────── */

/*
 * A barrier is a heap of boards across a doorway that you clear with points.
 * It is a real obstacle while it stands — the same box everything else in the
 * world collides with — so buying one means taking it back out of the world
 * and re-indexing the grid. That costs a millisecond, once, on a keypress.
 */
const barriers = [];
const wallBuys = [];

const WALL_GUN = "olympia"; // the double barrel, hung inside the house
const WALL_GUN_COST = 500;

/* ── the The Upgrader, and the bank ──────────────────────────── */

const packMachines = [];
const bankTellers = [];

function addPackMachine(x, z, y = 0) {
  const mat = new THREE.MeshLambertMaterial({
    color: 0x3f8f5a, emissive: 0x3f8f5a, emissiveIntensity: 0.9,
  });
  const body = new THREE.Mesh(UNIT_BOX, mat);
  body.scale.set(2.4, 2.6, 1.6);
  body.position.set(x, y + 1.3, z);
  body.castShadow = true;
  mapGroup.add(body);

  // the mouth you feed a gun into
  const slot = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: 0x9dffc4 }));
  slot.scale.set(1.5, 0.18, 0.1);
  slot.position.set(x, y + 1.6, z + 0.85);
  mapGroup.add(slot);

  obstacles.push({ x, z, hw: 1.25, hd: 0.85, bottom: y, top: y + 2.6, cos: 1, sin: 0 });
  packMachines.push({ x, z, y });
}

function packCurrentWeapon() {
  const slot = curSlot();
  const w = curWeapon();
  // the guard belongs here, not in the prompt that happens to call it
  if (!quest.powered) {
    sfx.dryFire();
    toast("IT NEEDS POWER");
    return;
  }
  if (w.melee) {
    toast("NOT THE KNIFE");
    sfx.dryFire();
    return;
  }

  if (slot.up) {
    // already been through: this is a refill, at half the price
    if (game.points < PAP_REFILL) {
      sfx.dryFire();
      toast(`NEED ${PAP_REFILL - game.points} MORE POINTS`);
      return;
    }
    game.points -= PAP_REFILL;
    slot.mag = slot.up.mag;
    slot.reserve = slot.up.reserve;
    game.reloadTimer = 0;
    sfx.unlock();
    toast(`${slot.up.name.toUpperCase()} — FILLED`);
    syncHud();
    return;
  }

  if (game.points < PAP_COST) {
    sfx.dryFire();
    toast(`NEED ${PAP_COST - game.points} MORE POINTS`);
    return;
  }
  game.points -= PAP_COST;
  slot.up = packedVersion(slot.id);
  slot.mag = slot.up.mag;
  slot.reserve = slot.up.reserve;
  game.reloadTimer = 0;

  sfx.unlock();
  banner(`${slot.up.name.toUpperCase()} — UPGRADED`, 1800);
  toast("WEAPON UPGRADED");
  renderLoadout();
  syncHud();
}

/*
 * The bank. Points are gone the moment you die; what is in the bank is not.
 * You can only ever take out what you put in, so it is a way to carry a good
 * run forward, not a way to print points.
 */
const BANK_STEP = 1000;

function addBankTeller(x, z, y = 0) {
  const mat = new THREE.MeshLambertMaterial({
    color: 0xc9a227, emissive: 0xc9a227, emissiveIntensity: 0.75,
  });
  const desk = new THREE.Mesh(UNIT_BOX, mat);
  desk.scale.set(3, 1.2, 1);
  desk.position.set(x, y + 0.6, z);
  desk.castShadow = true;
  mapGroup.add(desk);

  const grille = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: 0xffd76b }));
  grille.scale.set(2.4, 1.1, 0.1);
  grille.position.set(x, y + 1.75, z);
  mapGroup.add(grille);

  obstacles.push({ x, z, hw: 1.5, hd: 0.55, bottom: y, top: y + 1.2, cos: 1, sin: 0 });
  bankTellers.push({ x, z, y });
}

/*
 * A run that skipped waves may take from the bank but not add to it.
 *
 * Skipping pays 500 points a wave, so starting on wave 10,000 hands over five
 * million before a shot is fired. Banking that would let you pay yourself out
 * of a wave you never fought, then do it again — the bank would stop being a
 * record of runs you survived and become a printing press. Withdrawals stay
 * open: what is already in there was earned, and it is yours to spend.
 */
const depositsOpen = () => (game.startWaveAt ?? 1) <= 1;

function useBank(withdraw) {
  if (withdraw) {
    const take = Math.min(BANK_STEP, bank.points);
    if (take <= 0) {
      sfx.dryFire();
      toast("NOTHING IN THE BANK");
      return;
    }
    bank.points -= take;
    game.points += take;
    saveBank();
    sfx.unlock();
    toast(`WITHDREW ${take} · ${bank.points} LEFT`);
  } else {
    if (!depositsOpen()) {
      sfx.dryFire();
      toast("NO DEPOSITS — YOU STARTED PAST WAVE 1");
      return;
    }
    const put = Math.min(BANK_STEP, game.points);
    if (put < BANK_STEP) {
      sfx.dryFire();
      toast(`NEED ${BANK_STEP} POINTS TO DEPOSIT`);
      return;
    }
    game.points -= put;
    bank.points += put;
    saveBank();
    sfx.unlock();
    toast(`DEPOSITED ${put} · ${bank.points} BANKED`);
  }
  syncHud();
}

/*
 * A slab, and the box that blocks you, agreeing about which way they face.
 *
 * `run` is the world direction the slab's length points along. The engine
 * stores an obstacle's orientation as cos/sin of a rotation whose local x axis
 * comes out at (cos r, -sin r), and three.js turns a mesh the same way, so
 * both take r = -run. Getting that sign wrong is invisible at right angles —
 * the two boxes still cover the same ground — and puts the wall ninety degrees
 * away from where it looks on the diagonal.
 */
function orientedSlab(x, z, y, hw, hd, h, run, colour) {
  const r = -run;
  const mat = new THREE.MeshLambertMaterial({ color: colour });
  const mesh = new THREE.Mesh(UNIT_BOX, mat);
  mesh.scale.set(hw * 2, h, hd * 2);
  mesh.position.set(x, y + h / 2, z);
  mesh.rotation.y = r;
  mesh.castShadow = mesh.receiveShadow = true;
  mapGroup.add(mesh);

  const obs = { x, z, hw, hd, bottom: y, top: y + h, cos: Math.cos(r), sin: Math.sin(r) };
  obstacles.push(obs);
  return { mesh, mat, obs };
}

function addBarrier(x, z, y, hw, hd, h, cost, run = 0) {
  const { mesh, mat, obs } = orientedSlab(x, z, y, hw, hd, h, run, 0x6a533a);
  barriers.push({ x, z, y, cost, mesh, mat, obs, bought: false });
}

function buyBarrier(b) {
  if (b.bought) return;
  // the vault is the step after the power: build the Generator first
  if (b.vault && !quest.powered) {
    sfx.dryFire();
    toast("THE VAULT NEEDS POWER");
    return;
  }
  if (game.points < b.cost) {
    sfx.dryFire();
    toast(`NEED ${b.cost - game.points} MORE POINTS`);
    return;
  }
  game.points -= b.cost;
  b.bought = true;

  mapGroup.remove(b.mesh);
  b.mat.dispose();
  const i = obstacles.indexOf(b.obs);
  if (i !== -1) obstacles.splice(i, 1);
  buildGrid(); // the world changed shape; the lookup has to agree

  sfx.unlock();
  toast("CLEARED");
  syncHud();
}

function addWallBuy(x, z, weaponId, cost) {
  const w = weaponById(weaponId);
  const mat = new THREE.MeshLambertMaterial({ color: 0x8a6a3a, emissive: 0x2a1c06 });
  const mesh = new THREE.Mesh(UNIT_BOX, mat);
  mesh.scale.set(0.25, 0.45, 1.9);
  mesh.position.set(x, 1.5, z);
  mapGroup.add(mesh);

  wallBuys.push({ x, z, y: 0, weaponId, cost, name: w?.name ?? weaponId, mesh, mat });
}

/** Buy the gun off the wall, or top it up if you already carry it. */
function buyWallGun(wb) {
  const w = weaponById(wb.weaponId);
  const held = game.slots.find((s) => s.id === wb.weaponId);
  // ammo at half price — but a gun that has been through the Upgrader is
  // topped up at the Upgrader's refill price, and to its upgraded load
  const price = held ? (held.up ? PAP_REFILL : Math.round(wb.cost * 0.5)) : wb.cost;

  if (game.points < price) {
    sfx.dryFire();
    toast(`NEED ${price - game.points} MORE POINTS`);
    return;
  }
  game.points -= price;

  if (held) {
    held.mag = held.up ? held.up.mag : w.mag;
    held.reserve = held.up ? held.up.reserve : w.reserve;
    toast(`${(held.up?.name ?? w.name).toUpperCase()} — REFILLED`);
  } else {
    // it takes the gun in your hand, never the knife
    const slot = game.slots[game.weapon]?.id === "knife" ? 0 : game.weapon;
    for (const vm of Object.values(viewmodels)) vm.visible = false;
    game.slots[slot] = { id: wb.weaponId, mag: w.mag, reserve: w.reserve };
    game.weapon = slot;
    viewmodels[wb.weaponId].visible = true;
    game.reloadTimer = 0;
    toast(w.name.toUpperCase());
    renderLoadout();
  }
  sfx.swap();
  syncHud();
}

/* ── buildables, the prisoner, the train, and the quest ──────── */

/*
 * Parts lie about the map. Carry them to a workbench and it assembles
 * whatever you have a full set for. The Generator is the one that matters
 * first: nothing in this town has power until it is running.
 */
const BUILDABLES = [
  { id: "turbine", name: "Generator", parts: 3, blurb: "Powers the The Upgrader" },
];
const buildableById = (id) => BUILDABLES.find((b) => b.id === id);

const partPickups = []; // lying on the ground, waiting to be walked over
const carried = {}; // id → how many of its parts you have
const built = new Set();
const workbenches = [];
const turbineSockets = [];

// what has been switched on and opened this run
const quest = { powered: false, vaultOpen: false, won: false };

function carriedLine() {
  const bits = [];
  for (const b of BUILDABLES) {
    const n = carried[b.id] ?? 0;
    if (n > 0 && !built.has(b.id)) bits.push(`${b.name} ${n}/${b.parts}`);
  }
  if (built.has("turbine") && !quest.powered) bits.push("Generator in hand");
  return bits.join(" · ");
}

/** Scatter one buildable's parts around the map, well apart. */
function scatterParts(def, seed) {
  const rnd = rngFrom(seed);
  for (let i = 0; i < def.parts; i++) {
    const a = (i / def.parts) * Math.PI * 2 + rnd() * 0.8;
    const [x, z] = clearSpot(a, HALF * (0.35 + rnd() * 0.35));

    const mat = new THREE.MeshLambertMaterial({
      color: def.id === "turbine" ? 0x6fd3ff : 0xffb43c,
      emissive: def.id === "turbine" ? 0x1d4a5c : 0x4a3206,
      emissiveIntensity: 1,
    });
    const mesh = new THREE.Mesh(UNIT_BOX, mat);
    mesh.scale.set(0.8, 0.4, 0.55);
    mesh.position.set(x, 0.55, z);
    mapGroup.add(mesh);

    partPickups.push({ id: def.id, x, z, mesh, mat, taken: false });
  }
}

/* ── dropped weapons ─────────────────────────────────────────── */

/*
 * A gun you put down, lying where you left it.
 *
 * The slot object itself is what goes on the ground — ammo, attachments and
 * whether it has been through the Upgrader and all. Rebuilding one from the
 * id would quietly hand back a stock gun, so an upgraded rifle dropped to
 * free a slot would come back ordinary, which is the kind of loss nobody
 * reports as a bug and everybody feels.
 */
const dropped = [];

/** How long one lies there before it goes. */
const GUN_DROP_LIFE = 60;

/*
 * You cannot pick a gun up the instant you drop it. Pickup is walking over it,
 * and you are standing on it the moment it lands — without this you would
 * drop a rifle and take it straight back in the same step.
 */
const GUN_DROP_GRACE = 1.6;

function dropWeapon() {
  if (!game.running || game.over || !player.alive) return;
  if (game.slots.length <= 1) {
    sfx.dryFire();
    toast("NOTHING ELSE TO HOLD");
    return;
  }

  const slot = curSlot();
  const w = weaponFor(slot);

  // out in front of you, on the floor, rather than inside your own feet
  camera.getWorldDirection(camDir);
  const at = player.pos.clone().addScaledVector(
    new THREE.Vector3(camDir.x, 0, camDir.z).normalize(),
    1.1,
  );

  const mat = new THREE.MeshLambertMaterial({
    color: 0x9aa4b2,
    emissive: 0x1b2430,
    emissiveIntensity: 1,
    transparent: true,
  });
  const mesh = new THREE.Mesh(UNIT_BOX, mat);
  mesh.scale.set(0.74, 0.17, 0.2);
  mesh.position.set(at.x, 0.4, at.z);
  mapGroup.add(mesh);

  dropped.push({
    slot,
    name: w.name,
    mesh,
    mat,
    x: at.x,
    z: at.z,
    life: GUN_DROP_LIFE,
    grace: GUN_DROP_GRACE,
    taken: false,
  });

  // the gun leaves your hands: hide its viewmodel before the slot is gone
  const vm = viewmodels[slot.id];
  if (vm) vm.visible = false;

  game.slots.splice(game.weapon, 1);
  game.weapon = Math.min(game.weapon, game.slots.length - 1);
  game.reloadTimer = 0;
  game.cooldown = 0.25;

  sfx.swap?.();
  toast(`DROPPED ${w.name.toUpperCase()}`);
  renderLoadout();
  syncHud();
}

/** Lift one off the ground, if there is a hand free for it. */
function takeDropped(d, i) {
  if (game.slots.length >= maxSlots()) {
    // said once a second at most, or walking past a gun machine-guns the toast
    if (game.time - (takeDropped.nagged ?? -9) > 1) {
      takeDropped.nagged = game.time;
      toast(`HANDS FULL — ${maxSlots()} WEAPONS`);
    }
    return false;
  }
  game.slots.push(d.slot);
  game.weapon = game.slots.length - 1;
  game.reloadTimer = 0;
  removeDropped(d, i);
  sfx.unlock();
  toast(`PICKED UP ${d.name.toUpperCase()}`);
  renderLoadout();
  syncHud();
  return true;
}

function removeDropped(d, i) {
  d.taken = true;
  mapGroup.remove(d.mesh);
  d.mat.dispose();
  dropped.splice(i, 1);
}

function updateDropped(dt) {
  for (let i = dropped.length - 1; i >= 0; i--) {
    const d = dropped[i];
    d.life -= dt;
    d.grace = Math.max(0, d.grace - dt);

    if (d.life <= 0) {
      removeDropped(d, i);
      continue;
    }

    d.mesh.rotation.y += dt * 1.4;
    d.mesh.position.y = 0.4 + Math.sin(game.time * 2.2 + d.x) * 0.09;
    // the last five seconds blink, so it is clear it is about to go
    d.mat.opacity = d.life > 5 ? 1 : 0.35 + Math.abs(Math.sin(d.life * 7)) * 0.65;

    if (d.grace > 0) continue;

    if (
      player.alive &&
      Math.abs(player.pos.y) < 2.5 &&
      Math.hypot(d.x - player.pos.x, d.z - player.pos.z) < 1.8
    ) {
      if (takeDropped(d, i)) continue;
    }
  }
}

function clearDropped() {
  for (let i = dropped.length - 1; i >= 0; i--) removeDropped(dropped[i], i);
}

function updateParts(dt) {
  for (const p of partPickups) {
    if (p.taken) continue;
    p.mesh.rotation.y += dt * 1.6;
    p.mesh.position.y = 0.55 + Math.sin(game.time * 2.4 + p.x) * 0.12;
    if (Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 2.2) continue;
    if (Math.abs(player.pos.y) > 2.5) continue;

    p.taken = true;
    mapGroup.remove(p.mesh);
    p.mat.dispose();
    carried[p.id] = (carried[p.id] ?? 0) + 1;
    const def = buildableById(p.id);
    sfx.unlock();
    toast(`${def.name.toUpperCase()} PART ${carried[p.id]}/${def.parts}`);
  }
}

function addWorkbench(x, z, y = 0) {
  const mat = new THREE.MeshLambertMaterial({ color: 0x6b5233 });
  const top = new THREE.Mesh(UNIT_BOX, mat);
  top.scale.set(3.2, 0.9, 1.4);
  top.position.set(x, y + 0.45, z);
  top.castShadow = top.receiveShadow = true;
  mapGroup.add(top);

  obstacles.push({ x, z, hw: 1.6, hd: 0.7, bottom: y, top: y + 0.9, cos: 1, sin: 0 });
  workbenches.push({ x, z, y });
}

/** What the bench would make right now, or null. */
function benchReady() {
  for (const b of BUILDABLES) {
    if (built.has(b.id)) continue;
    if ((carried[b.id] ?? 0) >= b.parts) return b;
  }
  return null;
}

function buildAtBench() {
  const def = benchReady();
  if (!def) {
    sfx.dryFire();
    const missing = BUILDABLES.filter((b) => !built.has(b.id))
      .map((b) => `${b.name} ${carried[b.id] ?? 0}/${b.parts}`)
      .join(" · ");
    toast(missing ? `STILL NEED — ${missing}` : "NOTHING LEFT TO BUILD");
    return;
  }
  built.add(def.id);
  sfx.unlock();
  banner(`${def.name.toUpperCase()} BUILT`, 2000);
  toast(def.blurb.toUpperCase());
}

function addTurbineSocket(x, z, y = 0) {
  const mat = new THREE.MeshLambertMaterial({ color: 0x3a4a55, emissive: 0x101c24 });
  const pad = new THREE.Mesh(UNIT_BOX, mat);
  pad.scale.set(1.8, 0.3, 1.8);
  pad.position.set(x, y + 0.15, z);
  mapGroup.add(pad);
  turbineSockets.push({ x, z, y, pad, mat, live: false });
}

function placeTurbine(socket) {
  if (!built.has("turbine")) {
    sfx.dryFire();
    toast("BUILD THE GENERATOR FIRST");
    return;
  }
  if (quest.powered) return;
  quest.powered = true;
  socket.live = true;
  socket.mat.color.setHex(0x6fd3ff);
  socket.mat.emissive.setHex(0x2b6a86);

  const spin = new THREE.Mesh(UNIT_CYL, new THREE.MeshLambertMaterial({ color: 0x8fdcff, emissive: 0x2b6a86 }));
  spin.scale.set(0.7, 1.6, 0.7);
  spin.position.set(socket.x, socket.y + 1, socket.z);
  mapGroup.add(spin);
  socket.spin = spin;

  const glow = budgetLight(0x6fd3ff, 4, 18);
  if (glow) {
    glow.position.set(socket.x, socket.y + 2.2, socket.z);
    mapGroup.add(glow);
  }

  sfx.unlock();
  banner("POWER ON", 2200);
  toast("THE THE UPGRADER IS LIVE");
}

/*
 * The prisoner. He has been down here longer than the town has, he is twice
 * the size of anything else walking, and he is not on the zombies' side. Pay
 * off the lock and he follows you about, takes apart whatever gets close, and
 * puts his shoulder through anything boarded up.
 */
const LEROY_COST = 2000;
const prisoner = { alive: false, group: null, x: 0, z: 0, y: 0, swingCd: 0, cell: null };

function addPrisonerCell(x, z, y = 0) {
  const bars = new THREE.Mesh(UNIT_BOX, new THREE.MeshLambertMaterial({ color: 0x5a5f66 }));
  bars.scale.set(3.4, 3, 0.3);
  bars.position.set(x, y + 1.5, z + 1.6);
  mapGroup.add(bars);

  /*
   * He is a man, not one of them — the same soldier build you wear in
   * third person, at twice the size and in prison colours. Half of why he reads as an
   * ally rather than a threat is that he does not walk like the dead.
   */
  const him = buildSoldier(0xb5651d, null, { gun: false });
  him.group.scale.setScalar(2);
  him.group.position.set(x, y, z);
  scene.add(him.group);

  prisoner.cell = { x, z, y, bars, group: him.group, model: him };
  prisoner.model = him;
  prisoner.alive = false;
  obstacles.push({ x, z: z + 1.6, hw: 1.7, hd: 0.2, bottom: y, top: y + 3, cos: 1, sin: 0 });
}

function freePrisoner() {
  if (prisoner.alive || !prisoner.cell) return;
  if (game.points < LEROY_COST) {
    sfx.dryFire();
    toast(`NEED ${LEROY_COST - game.points} MORE POINTS`);
    return;
  }
  game.points -= LEROY_COST;
  prisoner.alive = true;
  prisoner.group = prisoner.cell.group;
  prisoner.x = prisoner.cell.x;
  prisoner.z = prisoner.cell.z;
  prisoner.y = prisoner.cell.y;

  mapGroup.remove(prisoner.cell.bars);
  const i = obstacles.findIndex((o) => o.x === prisoner.cell.x && o.z === prisoner.cell.z + 1.6);
  if (i !== -1) obstacles.splice(i, 1);
  buildGrid();

  sfx.unlock();
  banner("HE IS OUT", 2200);
  toast("HE FOLLOWS YOU NOW");
  syncHud();
}

function updatePrisoner(dt) {
  if (!prisoner.alive || !prisoner.group) return;
  const g = prisoner.group;
  const dx = player.pos.x - g.position.x;
  const dz = player.pos.z - g.position.z;
  const d = Math.hypot(dx, dz);

  // he keeps up, but he does not crowd you
  if (d > 4) {
    const k = (dt * 3.6) / d;
    g.position.x += dx * k;
    g.position.z += dz * k;
    pushOut(g.position, 1.1, prisoner.y);
  }
  g.rotation.y = Math.atan2(dx, dz);
  g.position.y = prisoner.y + Math.abs(Math.sin(game.time * 4)) * 0.09;

  // a man's stride, not a shamble — legs only swing while he is actually going
  if (prisoner.model) {
    const swing = d > 4 ? Math.sin(game.time * 6) * 0.6 : 0;
    prisoner.model.legL.rotation.x = swing;
    prisoner.model.legR.rotation.x = -swing;
  }
  prisoner.x = g.position.x;
  prisoner.z = g.position.z;

  // anything within arm's reach gets taken apart
  prisoner.swingCd -= dt;
  if (prisoner.swingCd <= 0) {
    for (const z of [...zombies]) {
      if (z.dying > 0 || z.friend) continue;
      if (z.group.position.distanceTo(g.position) > 4.5) continue;
      prisoner.swingCd = 0.8;
      spatter(z.group.position, new THREE.Vector3(0, 1, 0), 12);
      sfx.flesh();
      killZombie(z);
      break;
    }
  }

  // and he walks through anything boarded up, for nothing
  for (const b of barriers) {
    if (b.bought) continue;
    if (b.vault && !quest.powered) continue; // not even he can open it without power
    if (Math.hypot(b.x - g.position.x, b.z - g.position.z) > 4) continue;
    b.bought = true;
    mapGroup.remove(b.mesh);
    b.mat.dispose();
    const i = obstacles.indexOf(b.obs);
    if (i !== -1) obstacles.splice(i, 1);
    buildGrid();
    sfx.explosion();
    toast("HE TOOK THE BOARDS OFF");
    // he takes the vault door off only once there is power to open it with
    if (b.vault) quest.vaultOpen = true;
    break;
  }
}

/* ── the bus ─────────────────────────────────────────────────── */

/*
 * The bus drives the route on its own and carries whatever is standing on it.
 *
 * This is the only thing in the game that moves and can be stood on, and the
 * collision system was built for things that hold still. Rather than make the
 * obstacle grid handle a moving box — which would mean rebuilding the grid
 * every frame — the bus is kept out of it entirely and handled here: if you
 * are within its floor and at its height, you are carried, and the walls are
 * four ordinary boxes that move with it and are tested by hand.
 */
const BUS = {
  W: 3.4, // half width
  D: 7.5, // half length
  FLOOR: 1.05,
  H: 3.2,
  SPEED: 13,
  WAIT: 120, // two minutes at each place — long enough to do something
};

/*
 * Where the near side is solid, where the far side is, and what is missing
 * from it. Measured along the bus from back (-D) to front (+D).
 *
 *   near side: solid but for a doorway you get on through
 *   far side:  solid but for two holes something tore in it
 */
const BUS_DOOR = [2.6, 5.4];
const BUS_HOLES = [[-5.6, -2.8], [0.2, 2.6]];
const gapsToSolid = (gaps) => {
  const out = [];
  let at = -BUS.D;
  for (const [from, to] of gaps) {
    if (from > at) out.push([at, from]);
    at = to;
  }
  if (at < BUS.D) out.push([at, BUS.D]);
  return out;
};
const BUS_NEAR_SOLID = gapsToSolid([BUS_DOOR]);
const BUS_FAR_SOLID = gapsToSolid(BUS_HOLES);

const bus = { group: null, x: 0, z: 0, leg: 0, t: 0, wait: 0, riding: false, seat: null };

function buildBus() {
  if (bus.group) {
    scene.remove(bus.group);
    bus.group = null;
  }
  if (!mapDef?.route) return;

  const g = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color: 0x8b9095 }); // gray
  const glass = new THREE.MeshLambertMaterial({ color: 0x2a3a44, emissive: 0x0e1a20 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2a2622 });

  const panel = (w, h, d, x, y, z, m = body) => {
    const mesh = new THREE.Mesh(UNIT_BOX, m);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };

  panel(BUS.W * 2, 0.3, BUS.D * 2, 0, BUS.FLOOR, 0); // the deck you stand on
  /*
   * The near side is built in three pieces around a doorway, and the far side
   * around two torn holes. You get on through the door; they come through the
   * holes. Both are real gaps in both the model and the collision, so what you
   * can see through is what you can walk through.
   */
  for (const [from, to] of BUS_NEAR_SOLID) {
    panel(0.25, BUS.H, to - from, BUS.W, BUS.FLOOR + BUS.H / 2, (from + to) / 2);
  }
  for (const [from, to] of BUS_FAR_SOLID) {
    panel(0.25, BUS.H, to - from, -BUS.W, BUS.FLOOR + BUS.H / 2, (from + to) / 2);
  }
  // the torn metal round each hole, so it reads as damage and not a window
  for (const [from, to] of BUS_HOLES) {
    panel(0.3, 0.25, to - from, -BUS.W, BUS.FLOOR + 0.15, (from + to) / 2, dark);
    panel(0.3, 0.25, to - from, -BUS.W, BUS.FLOOR + BUS.H - 0.15, (from + to) / 2, dark);
  }
  panel(BUS.W * 2, BUS.H, 0.25, 0, BUS.FLOOR + BUS.H / 2, -BUS.D); // back
  panel(BUS.W * 2, 1.2, 0.25, 0, BUS.FLOOR + BUS.H - 0.6, BUS.D); // front, open below
  panel(BUS.W * 2 - 0.4, 0.25, BUS.D * 2 - 0.4, 0, BUS.FLOOR + BUS.H, 0); // roof
  panel(BUS.W * 1.7, 1.1, 0.2, 0, BUS.FLOOR + 1.9, BUS.D - 0.1, glass); // windscreen
  for (const side of [-1, 1]) {
    for (const along of [-4.5, -1.5, 1.5, 4.5]) {
      panel(0.18, 1, 2.4, side * BUS.W, BUS.FLOOR + 1.9, along, glass);
    }
    for (const along of [-5, 4.5]) {
      const w = new THREE.Mesh(UNIT_CYL, dark);
      w.scale.set(1.1, 0.5, 1.1);
      w.rotation.z = Math.PI / 2;
      w.position.set(side * BUS.W, 0.8, along);
      g.add(w);
    }
  }

  scene.add(g);
  bus.group = g;
  fogNow = mapDef.fog ?? 0.01;
  bus.leg = 0;
  bus.t = 0;
  bus.wait = BUS.WAIT;
  const [sx, sz] = mapDef.route[0];
  bus.x = sx;
  bus.z = sz;
  g.position.set(sx, 0, sz);
}

/** Where the bus is going, and how far along it is. */
/*
 * Off the road you cannot see.
 *
 * The bus exists because walking is meant to be a bad idea, and it is only a
 * bad idea if the country between the stops is genuinely hard to cross. Near
 * the road the air is clear; away from it the fog closes to a few paces. It
 * eases rather than snapping, so stepping off the kerb is a decision you feel
 * rather than a wall you hit.
 */
const FOG_CLEAR = 14; // within this of the road, the air is as the map intends
const FOG_LOST = 60; // beyond this, it is as thick as it gets
let fogNow = 0;

function updateFog(dt) {
  if (!scene.fog || !mapDef?.route) return;
  const base = mapDef.fog ?? 0.01;
  const thick = base * 6;

  let near = Infinity;
  for (let i = 0; i < mapDef.route.length; i++) {
    const [ax, az] = mapDef.route[i];
    const [bx, bz] = mapDef.route[(i + 1) % mapDef.route.length];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    let t = ((player.pos.x - ax) * dx + (player.pos.z - az) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    near = Math.min(near, Math.hypot(player.pos.x - (ax + dx * t), player.pos.z - (az + dz * t)));
  }

  // riding is always clear: you are on the road by definition
  const k = bus.riding
    ? 0
    : THREE.MathUtils.clamp((near - FOG_CLEAR) / (FOG_LOST - FOG_CLEAR), 0, 1);
  const want = base + (thick - base) * k;
  fogNow += (want - fogNow) * Math.min(1, dt * 1.5);
  scene.fog.density = fogNow;
}

function updateBus(dt) {
  if (!bus.group || !mapDef?.route) return;
  const route = mapDef.route;

  const from = route[bus.leg];
  const to = route[(bus.leg + 1) % route.length];
  const legLen = Math.hypot(to[0] - from[0], to[1] - from[1]);

  const wasX = bus.x;
  const wasZ = bus.z;
  const wasRot = bus.group.rotation.y;

  /*
   * Who is aboard is decided against where the bus is *now*, before it moves.
   * Asking afterwards means testing the passenger against a bus that has
   * already driven off, and they fall off the back a fraction at a time.
   */
  const local = busLocal(player.pos.x, player.pos.z);
  /*
   * Getting on is strict and staying on is forgiving. With one threshold, a
   * passenger hovering on the boundary flickers aboard and adrift frame by
   * frame and is left behind a little at a time.
   */
  const slack = bus.riding ? 1.1 : 0;
  const aboard =
    player.alive &&
    Math.abs(local.x) < BUS.W + slack &&
    Math.abs(local.z) < BUS.D + slack &&
    player.pos.y >= BUS.FLOOR - 0.5 &&
    player.pos.y < BUS.FLOOR + BUS.H;

  if (bus.wait > 0) {
    bus.wait -= dt;
  } else {
    bus.t += (BUS.SPEED * dt) / legLen;
    if (bus.t >= 1) {
      bus.t = 0;
      bus.leg = (bus.leg + 1) % route.length;
      if (STOPS.has(bus.leg)) bus.wait = BUS.WAIT;
    }
  }

  bus.x = from[0] + (to[0] - from[0]) * bus.t;
  bus.z = from[1] + (to[1] - from[1]) * bus.t;
  bus.group.position.set(bus.x, 0, bus.z);
  bus.group.rotation.y = Math.atan2(to[0] - from[0], to[1] - from[1]);

  if (aboard) {
    /*
     * Carried. Translating is only half of it: at every stop the bus turns to
     * face the next leg, and a passenger who is moved but not turned stays
     * where they were in the world while the deck swings out from under them.
     * Standing anywhere but dead centre, that walks you off the side at the
     * first corner — which is what "it leaves you behind" was.
     */
    const dRot = bus.group.rotation.y - wasRot;
    if (dRot) yaw -= dRot; // you turn with the bus, so the view does not swing

    /*
     * Put you back where you were standing.
     *
     * Adding the bus's movement to your position each frame looks right and
     * loses ground steadily: anything that touches your position between one
     * frame's carry and the next is a slip that never comes back, and over a
     * leg you slide off the back. Holding the spot in the bus's own frame and
     * rebuilding your world position from it cannot drift, because there is
     * nothing being accumulated.
     */
    const seat = bus.seat ?? busLocal(player.pos.x, player.pos.z);
    const w = busWorld(seat);
    player.pos.x = w.x;
    player.pos.z = w.z;
    if (player.pos.y < BUS.FLOOR) player.pos.y = BUS.FLOOR;
    if (!bus.riding) {
      bus.riding = true;
      toast("ON THE BUS");
    }
    busPushOut(player.pos, PLAYER_R);
  } else if (bus.riding) {
    bus.riding = false;
    bus.seat = null;
    toast("OFF THE BUS");
  }
}

/*
 * Your position in the bus's own frame.
 *
 * Three.js turns local +X to world (cos θ, −sin θ), so going the other way is
 * a rotation by θ and not by −θ. Negating it here reads as obviously right and
 * is wrong, in the same way it was wrong on the booth walls: at right angles
 * the two agree, and on a diagonal the deck ends up ninety degrees from where
 * the bus is. Four of the five legs of this route are diagonal.
 */
function busWorld(l) {
  const a = bus.group?.rotation.y ?? 0;
  return {
    x: bus.x + l.x * Math.cos(a) + l.z * Math.sin(a),
    z: bus.z + -l.x * Math.sin(a) + l.z * Math.cos(a),
  };
}

function busLocal(x, z) {
  const dx = x - bus.x;
  const dz = z - bus.z;
  const a = bus.group?.rotation.y ?? 0;
  return {
    x: dx * Math.cos(a) - dz * Math.sin(a),
    z: dx * Math.sin(a) + dz * Math.cos(a),
  };
}

/*
 * The bus as something solid, tested by hand because it moves.
 *
 * The deck holds you up, the sides and the back are walls you cannot walk
 * through, and the front is open so you can get on. Below deck height the
 * whole shape is solid, so you cannot walk under it either.
 */
function busCollide(pos, radius) {
  if (!bus.group) return null;
  const l = busLocal(pos.x, pos.z);
  if (Math.abs(l.x) > BUS.W + radius || Math.abs(l.z) > BUS.D + radius) return null;
  if (pos.y < BUS.FLOOR - 0.4) return { floor: 0, solid: true };
  return { floor: BUS.FLOOR, solid: false };
}

/*
 * Push you back inside the bus if you have walked into one of its walls. Done
 * in the bus's own frame, where the walls are axis-aligned, then rotated back
 * out — the same trick the static obstacle test uses, except the box moves.
 */
/*
 * The bus seen from outside: something you walk round, not through.
 *
 * Pushes you out to the nearest side, which also stops you walking underneath
 * it — below deck height the whole shape is solid. The doorway is the one
 * place that lets you in, and only at deck height, so you step up into it
 * rather than strolling through the bodywork.
 */
function busBlockOutside(pos, radius) {
  if (!bus.group || bus.riding) return;
  if (pos.y > BUS.FLOOR + BUS.H) return; // over the roof

  const l = busLocal(pos.x, pos.z);
  const hw = BUS.W + radius;
  const hd = BUS.D + radius;
  if (Math.abs(l.x) > hw || Math.abs(l.z) > hd) return;

  /*
   * Standing on the deck makes you a passenger, whether or not the ride has
   * been registered yet. Without this, the frame you step aboard — before
   * bus.riding is set — you are read as somebody walking into the side of a
   * bus and thrown out of it.
   */
  if (
    pos.y > BUS.FLOOR - 0.3 &&
    Math.abs(l.x) < BUS.W &&
    Math.abs(l.z) < BUS.D
  ) return;

  // the doorway, at deck height: this is how you get on
  const atDoor =
    l.x > 0 && l.z > BUS_DOOR[0] && l.z < BUS_DOOR[1] && pos.y > BUS.FLOOR - 0.5;
  if (atDoor) return;

  // out the nearest way
  const outX = hw - Math.abs(l.x);
  const outZ = hd - Math.abs(l.z);
  let dx = 0;
  let dz = 0;
  if (outX < outZ) dx = Math.sign(l.x || 1) * outX;
  else dz = Math.sign(l.z || 1) * outZ;

  const a = bus.group.rotation.y;
  pos.x += dx * Math.cos(a) + dz * Math.sin(a);
  pos.z += -dx * Math.sin(a) + dz * Math.cos(a);
}

function busPushOut(pos, radius) {
  if (!bus.group) return;
  if (pos.y < BUS.FLOOR - 0.4 || pos.y > BUS.FLOOR + BUS.H) return;

  const l = busLocal(pos.x, pos.z);
  const wallX = BUS.W - radius;
  const backZ = -(BUS.D - radius);

  // only for someone already aboard: it must never shove a passer-by
  if (Math.abs(l.x) > BUS.W || l.z < -BUS.D || l.z > BUS.D) return;

  // a gap is not a wall: through the door, or through a hole, you go
  const inGap = (gaps) => gaps.some(([a, b]) => l.z > a && l.z < b);
  const nearOpen = inGap([BUS_DOOR]);
  const farOpen = inGap(BUS_HOLES);

  let dx = 0;
  let dz = 0;
  if (l.x > wallX && !nearOpen) dx = wallX - l.x;
  else if (l.x < -wallX && !farOpen) dx = -wallX - l.x;
  if (l.z < backZ) dz = backZ - l.z;

  if (!dx && !dz) return;

  // back into world space
  const a = bus.group.rotation.y;
  pos.x += dx * Math.cos(a) + dz * Math.sin(a);
  pos.z += -dx * Math.sin(a) + dz * Math.cos(a);
}

/* ── the mansion ghosts ──────────────────────────────────────── */

/*
 * What is in the mansion is not a zombie and is not fought.
 *
 * A ghost drifts at you and takes points when it reaches you, and it cannot be
 * shot — the only answer is to leave. That is the whole idea of the place: a
 * room full of money you can only stay in for so long. They keep to the
 * grounds, so the rest of the map is unaffected by them.
 */
const GHOST_HOME = { x: 46, z: -52, r: 30 };
const GHOST_STEAL = 60; // points per touch
const ghosts = [];

function spawnGhosts() {
  for (const g of ghosts) scene.remove(g.group);
  ghosts.length = 0;
  if (game.mapId !== "buried") return;

  for (let i = 0; i < 3; i++) {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbfe6ff, transparent: true, opacity: 0.32, depthWrite: false,
    });
    const body = new THREE.Mesh(UNIT_CYL, mat);
    body.scale.set(0.9, 2.2, 0.9);
    body.position.y = 1.1;
    group.add(body);
    const head = new THREE.Mesh(UNIT_BOX, mat);
    head.scale.set(0.7, 0.7, 0.7);
    head.position.y = 2.5;
    group.add(head);

    const a = (i / 3) * Math.PI * 2;
    group.position.set(GHOST_HOME.x + Math.cos(a) * 12, 0, GHOST_HOME.z + Math.sin(a) * 12);
    scene.add(group);
    ghosts.push({ group, mat, cd: 0, phase: Math.random() * 6 });
  }
}

function updateGhosts(dt) {
  if (!ghosts.length) return;
  const inHouse =
    Math.hypot(player.pos.x - GHOST_HOME.x, player.pos.z - GHOST_HOME.z) < GHOST_HOME.r;

  for (const g of ghosts) {
    g.phase += dt;
    g.cd -= dt;
    const p = g.group.position;

    if (inHouse && player.alive) {
      // drift at you, through anything: they are not solid and nor is the wall
      const dx = player.pos.x - p.x;
      const dz = player.pos.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      p.x += (dx / d) * 2.6 * dt;
      p.z += (dz / d) * 2.6 * dt;

      if (d < 1.6 && g.cd <= 0) {
        g.cd = 2.5;
        const taken = Math.min(game.points, GHOST_STEAL);
        game.points -= taken;
        sfx.hurt();
        ui.vignette.style.opacity = "0.4";
        setTimeout(() => (ui.vignette.style.opacity = "0"), 160);
        toast(taken ? `-${taken} POINTS` : "NOTHING LEFT TO TAKE");
        syncHud();
      }
    } else {
      // drift back home and wait
      const hx = GHOST_HOME.x - p.x;
      const hz = GHOST_HOME.z - p.z;
      const d = Math.hypot(hx, hz);
      if (d > 12) {
        p.x += (hx / d) * 2 * dt;
        p.z += (hz / d) * 2 * dt;
      }
    }

    p.y = 0.3 + Math.sin(g.phase * 1.6) * 0.35;
    g.group.rotation.y = g.phase * 0.6;
    g.mat.opacity = inHouse ? 0.42 : 0.16;
  }
}

const spotScratch = new THREE.Vector3();

/** Is there room to stand something of this size here? */
function spotIsClear(x, z, radius) {
  spotScratch.set(x, 0, z);
  for (const o of obstacles) {
    if (o.top <= STEP) continue; // scenery you walk over
    if (o.bottom > 1.5) continue; // an upper floor is not in the way down here
    if (overlapsBox(spotScratch, radius, o)) return false;
  }
  return true;
}

/*
 * The nearest clear spot to where something wants to go. A machine dropped on
 * a fixed mark ends up inside a sofa or halfway through a wall, because the
 * rooms are generated and the mark is not.
 */
function clearNear(x, z, radius = 1.5, reach = 5) {
  if (spotIsClear(x, z, radius)) return [x, z];
  for (let r = 1; r <= reach; r += 1) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cx = x + Math.cos(a) * r;
      const cz = z + Math.sin(a) * r;
      if (spotIsClear(cx, cz, radius)) return [cx, cz];
    }
  }
  return [x, z]; // nowhere better; at least it is where it was asked for
}

/*
 * Somewhere clear along a spoke out from the middle. It walks inwards looking
 * for room, but never past `min` — without that floor, a crowded spoke drags
 * something meant to be out in the trees back to the middle of the map.
 */
function clearSpot(angle, from = HALF * 0.5, min = 6) {
  for (let r = from; r > min; r -= 2.5) {
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    /*
     * Not on the road, and not in the lava.
     *
     * These are placed at a random corner and a random spoke every game, so
     * anything they can land on top of is a bug that only happens sometimes —
     * which is the worst kind. A machine in the road is something the bus
     * drives through; a machine in a lava crack is one you cannot buy from
     * without burning, and its footprint pushes you off the crack, which is
     * why the lava test failed about one run in three.
     */
    if (mapDef?.route && onRoute(x, z, 13)) continue;
    if (lavaPools.length && inLava(x, z)) continue;
    if (spotIsClear(x, z, 1.6)) return [x, z];
  }
  // nothing clear on this spoke — sweep round at the minimum instead
  for (let i = 1; i < 24; i++) {
    const a = angle + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.26;
    const r = Math.max(min, from * 0.8);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (spotIsClear(x, z, 1.6)) return [x, z];
  }
  return [Math.cos(angle) * from, Math.sin(angle) * from];
}

/*
 * A perk machine: a painted steel cabinet in the perk's colour, a lit glass
 * front and a sign on top — the glow is in the panels, brighter than white so
 * the bloom picks it up, rather than the whole box being one flat emissive
 * slab that read as a hole in the picture.
 */
function addPerkMachine(perk, x, z, y = 0) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(UNIT_BOX, materialFor(perk.colour, "box", { kind: "metal" }));
  body.scale.set(1.3, 2.1, 1);
  body.position.y = 1.05;
  body.castShadow = body.receiveShadow = true;
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(perk.colour).multiplyScalar(2.6) });
  for (const s of [1, -1]) {
    const panel = new THREE.Mesh(UNIT_BOX, glow);
    panel.scale.set(0.86, 1.05, 0.04);
    panel.position.set(0, 1.25, 0.5 * s);
    g.add(panel);
  }
  const sign = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2d8).multiplyScalar(1.8) }));
  sign.scale.set(1.16, 0.26, 1.06);
  sign.position.y = 1.96;
  const base = new THREE.Mesh(UNIT_BOX, materialFor(0x24262b, "box", { kind: "metal" }));
  base.scale.set(1.42, 0.14, 1.12);
  base.position.y = 0.07;
  g.add(body, sign, base);
  g.position.set(x, y, z);
  mapGroup.add(g);

  obstacles.push({ x, z, hw: 0.7, hd: 0.55, bottom: y, top: y + 2.1, cos: 1, sin: 0 });
  perkMachines.push({ perk, x, z, y });
}

/*
 * Where each one lives.
 *
 *   Quickhands and Heavy Rounds  — inside the house, in different rooms
 *   Ironhide                 — a corner of the map, walled in, drawn fresh
 *                                each game so you cannot learn the way
 *   Longlegs                  — out among the trees, somewhere different
 *                                every time
 */
function placePerkMachines() {
  perkMachines.length = 0;
  barriers.length = 0;
  wallBuys.length = 0;
  packMachines.length = 0;
  bankTellers.length = 0;
  workbenches.length = 0;
  turbineSockets.length = 0;
  partPickups.length = 0;
  clearDropped();
  built.clear();
  for (const k of Object.keys(carried)) delete carried[k];
  Object.assign(quest, { powered: false, vaultOpen: false, won: false });
  prisoner.alive = false;
  prisoner.cell = null;
  prisoner.group = null;

  const perk = (id) => PERKS_FOR_SALE.find((p) => p.id === id);
  const marks = mapDef.marks ?? [];

  // ── the two in the house, the boards round one, and the gun on the wall ──
  for (const m of marks) {
    if (m.kind === "perk") {
      const [px, pz] = clearNear(m.x, m.z, 1.2, 4);
      addPerkMachine(perk(m.id), px, pz);
    }
    if (m.kind === "booth-perk") {
      addPerkMachine(perk(m.id), m.x, m.z);
      booth(m.x, m.z, 0, m.cost, m.r, m.facing);
    }
    if (m.kind === "booth-box") {
      // the box is already up there; the walls go round where it stands
      booth(m.x, m.z, m.y, m.cost, m.r, m.facing, 2.4);
    }
    if (m.kind === "door") addBarrier(m.x, m.z, 0, m.hw, m.hd, m.h, m.cost);
    if (m.kind === "wallbuy") addWallBuy(m.x, m.z, WALL_GUN, WALL_GUN_COST);
  }

  // ── Ironhide, in one of the four corners, behind a thousand points ──
  const corner = (Math.random() * 4) | 0;
  const ca = Math.PI / 4 + (corner * Math.PI) / 2;
  const [jx, jz] = clearSpot(ca, HALF * 0.78, HALF * 0.55); // a corner, and it stays one
  addPerkMachine(perk("jugg"), jx, jz);
  booth(jx, jz, 0, 1000, 4.2, ca + Math.PI); // the way in faces the middle

  // ── Longlegs, loose in the woods ──
  const sa = Math.random() * Math.PI * 2;
  const [sx, sz] = clearSpot(sa, HALF * 0.62, HALF * 0.4); // out in the trees, not by the house
  addPerkMachine(perk("stamin"), sx, sz);

  placeTownWorks();
}

/*
 * Everything the quest runs on. It goes on every map, not just the town —
 * the same machinery reads well anywhere, and a map you cannot finish the
 * quest on would just be the odd one out.
 */
function placeTownWorks() {
  const spoke = (a, r) => clearSpot(a, HALF * r);

  // the The Upgrader, and the socket the turbine goes in beside it
  const [px, pz] = spoke(2.1, 0.4);
  addPackMachine(px, pz);
  const [tx, tz] = clearNear(px + 4, pz, 1.2, 5);
  addTurbineSocket(tx, tz);

  // the bank, and the vault door he takes off for you
  const [bx, bz] = spoke(-1.1, 0.45);
  addBankTeller(bx, bz);
  const vaultA = Math.atan2(bz, bx);
  addBarrier(bx + Math.cos(vaultA) * 3.4, bz + Math.sin(vaultA) * 3.4, 0, 2.2, 0.5, 3, 1500, vaultA + Math.PI / 2);
  barriers[barriers.length - 1].vault = true;

  // two benches, well apart, so parts are worth carrying
  const [w1x, w1z] = spoke(0.5, 0.3);
  addWorkbench(w1x, w1z);
  const [w2x, w2z] = spoke(3.6, 0.55);
  addWorkbench(w2x, w2z);

  /*
   * The prisoner belongs to the buried town and nowhere else. He is the story
   * of that place — a man locked up under a town that went down with him —
   * and putting him on the farm and along the bus route made him set dressing.
   */
  if (game.mapId === "buried") {
    const [lx, lz] = spoke(-2.4, 0.5);
    addPrisonerCell(lx, lz);
  }

  for (const [i, def] of BUILDABLES.entries()) scatterParts(def, 9001 + i * 137);
}

/*
 * Four walls round something, three of them solid and the fourth the thing you
 * pay to get through. The way in faces `facing` — towards the middle of the
 * map, or the middle of a room — so you can see what you are buying first.
 *
 * The walls run half a thickness past the corners on purpose. Butted exactly
 * to the corner they leave a slot the width of the boards, and a slot that
 * size is a doorway to anything with a radius under half a metre. That is how
 * you were getting to Ironhide without paying.
 */
function booth(x, z, y, cost, R, facing, h = 2.8) {
  const T = 0.45; // half the thickness of a wall
  for (let i = 0; i < 4; i++) {
    const a = facing + (i * Math.PI) / 2;
    const wx = x + Math.cos(a) * R;
    const wz = z + Math.sin(a) * R;
    const run = a + Math.PI / 2; // the wall lies across the spoke
    const hw = R + T; // long enough to seal both corners

    if (i === 0) addBarrier(wx, wz, y, hw, T, h, cost, run);
    else orientedSlab(wx, wz, y, hw, T, h, run, 0x6f665b);
  }
}
/** Take a body out of the shootable set without removing it from the world. */
function unregisterZombie(z) {
  for (const part of z.rig?.hitboxes ?? [z.torso, z.head]) {
    const i = hitboxes.indexOf(part);
    if (i !== -1) hitboxes.splice(i, 1);
  }
}

function removeZombie(z, index) {
  scene.remove(z.group);
  // a half cut off this one is parented to the scene, not to the group, so
  // removing the group would leave it lying there for the rest of the game
  if (z.topHalf) scene.remove(z.topHalf);
  // the body's geometry is shared by every zombie of its build — only the
  // material and the skeleton belong to this one
  unregisterZombie(z);
  z.rig?.dispose();
  zombies.splice(index, 1);
}

// ── player / game state ──────────────────────────────────────────
const player = {
  pos: new THREE.Vector3(0, 0, 8),
  vel: new THREE.Vector3(),
  vy: 0,
  grounded: true,
  hp: 100,
  maxHp: 100,
  alive: true,
  lastHit: -99,
  bob: 0,
};

const game = {
  running: false,
  over: false,
  time: 0,
  wave: 0,
  kills: 0,
  toSpawn: 0,
  spawnTimer: 0,
  intermission: 0,
  weapon: 0,
  slots: startingSlots(),
  points: 0,
  revivesUsed: 0,
  // chosen in the lobby; survives resetGame the way mapId and diff do
  startWaveAt: 1,
  prep: 0,
  stab: 0,
  stabKind: "slash",
  knifeBlood: 0,
  burstLeft: 0,
  burstTimer: 0,
  cooldown: 0,
  reloadTimer: 0,
  recoil: 0,
  // the aim thrown up by recoil: still on its way in, and already in the view
  aimKick: 0,
  aimKickYaw: 0,
  aimHeld: 0,
  aimHeldYaw: 0,
  triggerHeld: false,
  firedThisPress: false,
  queued: 0,
  diff: DIFFICULTIES[1],
  mapId: MAPS[0].id,
};

const keys = new Set();

let isRunning = false; // set by double-tapping W, cleared when W is released
let lastWPress = -99;
let wHeldSince = -99; // hold W long enough and you break into a run anyway
const HOLD_TO_RUN = 0.55;
let crouching = false;
let crouchHeld = false; // the touch crouch toggle

const DEVICE_KEY = "za:device";

/* the tour and the coached first game (src/tutorial.js), made once the page is up */
let tut = null;
let pointsSeen = 0; // for the "points:spent" event
const _tutDir = new THREE.Vector3();
let touchMode = false;

// On a tablet we drive the camera ourselves — there is no pointer to lock.
let yaw = 0;
let pitch = 0;
const move2d = { x: 0, y: 0 };
const LOOK_SENS = 0.0032;
let eyeHeight = EYE; // eased so dropping down is not a jump cut

// ── hud ──────────────────────────────────────────────────────────
/*
 * Which viewmodel is drawn, decided for ALL of them in one place.
 *
 * Nine different places used to set a viewmodel's visibility — switching, the
 * box, a wall buy, dropping, picking up, starting a run — and
 * every one had to remember to hide the outgoing gun. Two did not. `resetGame`
 * showed the pistol by name, which stopped being the gun you start with the
 * moment starter weapons let you choose one; and taking a gun off the floor
 * never hid what you were already holding. Both left two guns drawn over each
 * other, which shows up most during a reload, when one dips and uncovers the
 * other.
 *
 * Called per frame AND from renderLoadout, which every one of those nine
 * already calls — so the picture is correct even before the first frame of a
 * run, which is where `resetGame` used to need its own line.
 */
function syncViewmodels() {
  const heldVm = viewmodels[curSlot()?.id];
  const knifeVm = viewmodels.knife;
  const stabbing = (game.stab ?? 0) > 0;
  const first = view.mode === 0;
  const showKnife = first && (stabbing || heldVm === knifeVm);
  const showHeld = first && !(stabbing && heldVm !== knifeVm);
  for (const vm of Object.values(viewmodels)) {
    vm.visible = vm === knifeVm ? showKnife : vm === heldVm && showHeld;
  }
  syncHeroHands(heldVm, knifeVm);
}

function renderLoadout() {
  syncViewmodels();
  ui.loadout.innerHTML = "";
  game.slots.forEach((s, i) => {
    const el = document.createElement("div");
    el.className = "slot" + (i === game.weapon ? " active" : "");
    el.textContent = `${i + 1} ${weaponFor(s).name}`;
    ui.loadout.appendChild(el);
  });

  /*
   * The tablet's weapon row is built from the same list, so a slot bought,
   * dropped or picked up changes both at once. It used to be three buttons
   * written into the page by hand, which stopped being the whole loadout the
   * moment you could carry more than three.
   */
  const row = $("tswitch");
  if (!row) return;
  row.innerHTML = game.slots
    .map(
      (slot, i) =>
        `<button class="tslot ${i === game.weapon ? "on" : ""}" data-touch="slot:${i}"><b>${
          i === 9 ? 0 : i + 1
        }</b><small>${weaponFor(slot).name}</small></button>`,
    )
    .join("");
}

function syncHud() {
  const w = curWeapon();
  ui.healthBar.style.width = `${Math.max(0, (player.hp / player.maxHp) * 100)}%`;
  ui.healthBar.classList.toggle("low", player.hp <= player.maxHp * 0.35);
  ui.healthText.textContent = Math.max(0, Math.round(player.hp));
  ui.weaponName.textContent = w.name;
  if (w.wind) {
    // a battery instead of a magazine
    const flat = game.overheat > 0;
    ui.mag.textContent = `${Math.round((1 - (game.heat ?? 0)) * 100)}%`;
    ui.mag.classList.toggle("empty", flat);
    ui.reserve.textContent = flat ? " recharging" : " charge";
  } else if (w.infinite) {
    // the Infinity guns never run dry, so the count is the sign for it
    ui.mag.textContent = "∞";
    ui.mag.classList.remove("empty");
    ui.reserve.textContent = "";
  } else {
    ui.mag.textContent = w.melee ? "∞" : curSlot().mag;
    ui.mag.classList.toggle("empty", !w.melee && curSlot().mag === 0);
    ui.reserve.textContent = w.melee ? "" : `/ ${curSlot().reserve}`;
  }
  ui.points.textContent = game.points;
  ui.reloading.classList.toggle("hidden", game.reloadTimer <= 0);
  // on a tablet the ammo is on the trigger, where the thumb already is
  if (touchMode) {
    const fireBtn = $("t-fire");
    $("t-ammo").textContent = game.reloadTimer > 0 ? "RELOADING" : `${ui.mag.textContent} ${ui.reserve.textContent}`.trim();
    fireBtn.classList.toggle("reloading", game.reloadTimer > 0);
    fireBtn.classList.toggle("empty", ui.mag.classList.contains("empty"));
  }
  /*
   * During the run-up the wave number is replaced by the clock, because that
   * is the only number that matters yet — the wave has not started and the
   * count of zombies left is the whole wave, which reads like a crowd already
   * on its way.
   */
  if (touchMode) $("t-start")?.classList.toggle("hidden", !(game.prep > 0));
  if (game.prep > 0) {
    const secs = Math.ceil(game.prep);
    ui.wave.textContent = `${game.wave} · GET READY ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")} (B TO START)`;
  } else {
    ui.wave.textContent = game.wave;
  }
  ui.kills.textContent = game.kills;
  ui.remaining.textContent = zombies.filter(stillFighting).length + game.toSpawn;
}

let hudAcc = 0;
let toastTimer = null;
function toast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove("show"), 2200);
}

let bannerTimer = null;
function banner(text, ms = 1800) {
  ui.banner.textContent = text;
  ui.banner.classList.add("show");
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => ui.banner.classList.remove("show"), ms);
}

// ── shooting ─────────────────────────────────────────────────────
const raycaster = new THREE.Raycaster();
raycaster.far = 180;
const shotDir = new THREE.Vector3();
const camDir = new THREE.Vector3();
const muzzlePoint = new THREE.Vector3();

/*
 * The two helpers that do part of the work for you.
 *
 * Auto Aim (a fire mode) keeps the sights up for this long after the last pull
 * of the trigger. Auto Shoot (a switch that goes with either mode) looks down the barrel a dozen times a second rather than
 * every frame: it is the same raycast a shot makes, against every hitbox and
 * every wall, and it does not need to be any quicker than a reaction.
 */
const AUTO_AIM_HOLD = 0.45;
let autoAimLeft = 0;
const autoRay = new THREE.Raycaster();
const autoDir = new THREE.Vector3();
const autoSight = { cd: 0, seen: false };

/** Is a zombie under the crosshair, in reach of this weapon and not behind anything? */
function sightOnZombie(dt) {
  autoSight.cd -= dt;
  if (autoSight.cd > 0) return autoSight.seen;
  autoSight.cd = 0.08;
  autoSight.seen = false;
  const w = curWeapon();
  const slot = curSlot();
  // an empty gun with nothing to load would only click at it, over and over
  if (!w.melee && !w.wind && slot.mag <= 0 && slot.reserve <= 0) return false;
  const reach = w.melee ? w.range ?? 2.6 : w.wind ? w.wind.range : 150;
  camera.getWorldDirection(autoDir);
  autoRay.set(camera.position, autoDir);
  autoRay.far = reach;
  const hit = autoRay.intersectObjects(hitboxes, false)[0];
  const z = hit?.object.userData.zombie;
  // a downed Reviver still counts: it has to be finished
  if (!z || (z.dying > 0 && !(z.kind === "reviver" && !z.finished))) return false;
  autoRay.far = hit.distance;
  autoSight.seen = autoRay.intersectObjects(blockers, false).length === 0;
  return autoSight.seen;
}

function fire() {
  const w = curWeapon();
  if (game.reloadTimer > 0 || game.cooldown > 0) return;
  if (w.melee) return swing(w);
  if (w.wind && game.overheat > 0) {
    sfx.dryFire();
    game.cooldown = 0.25;
    return;
  }

  if (!w.wind && curSlot().mag <= 0) {
    sfx.dryFire();
    game.cooldown = 0.22;
    startReload();
    return;
  }

  game.cooldown = w.rpm / (powerActive("frenzy") ? powerAmount("frenzy") : 1);
  shootOnce(w);

  // burst weapons keep firing on their own for the rest of the burst
  if (w.burst > 1) {
    game.burstLeft = w.burst - 1;
    game.burstTimer = w.burstDelay ?? 0.075;
  }
}

/*
 * What the Wind Cannon's jet looks like.
 *
 * Air is invisible, so what you see is air being shoved: rings of rippling,
 * pale haze that roll out of the muzzle with every pulse, widen along the
 * jet's cone and are gone at the end of its reach — the same cone and range
 * that windBlast damages, so you can see exactly what it will hit. One
 * instanced draw for all of them, additive, writing no depth.
 */
const WIND_WAVE_MAX = 32;
const WIND_WAVE_SPEED = 19; // metres a second; reaches the end of the jet in about half a second
const windWaveGeo = new THREE.PlaneGeometry(1, 1);
const windWaveLife = new THREE.InstancedBufferAttribute(new Float32Array(WIND_WAVE_MAX * 2), 2);
windWaveLife.setUsage(THREE.DynamicDrawUsage);
windWaveGeo.setAttribute("aWave", windWaveLife);
const windWaveMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  vertexShader: /* glsl */ `
    attribute vec2 aWave;
    varying vec2 vUv;
    varying vec2 vWave;
    void main() {
      vUv = uv;
      vWave = aWave;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    varying vec2 vUv;
    varying vec2 vWave;
    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      float ang = atan(p.y, p.x);
      // the edge of a pressure wave is never a clean circle
      float wob = sin(ang * 6.0 + vWave.y * 20.0 + uTime * 9.0) * 0.045
                + sin(ang * 11.0 - vWave.y * 13.0 - uTime * 5.0) * 0.025;
      float ring = smoothstep(0.12, 0.0, abs(r - 0.76 - wob));
      float swirl = 0.5 + 0.5 * sin(ang * 3.0 + r * 9.0 - uTime * 14.0 + vWave.y * 7.0);
      float haze = smoothstep(0.95, 0.15, r) * (0.1 + 0.12 * swirl);
      float life = vWave.x; // 0 as it leaves the muzzle, 1 at the end of its reach
      float a = (ring * (0.55 + 0.45 * swirl) + haze) * (1.0 - life) * (1.0 - life) * smoothstep(0.0, 0.06, life);
      gl_FragColor = vec4(vec3(0.72, 0.9, 1.0) * a * 0.6, a * 0.5);
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  fog: false,
});
const windWaveMesh = new THREE.InstancedMesh(windWaveGeo, windWaveMat, WIND_WAVE_MAX);
windWaveMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
windWaveMesh.frustumCulled = false;
windWaveMesh.renderOrder = 5;
windWaveMesh.count = 0;
windWaveMesh.raycast = () => {};
scene.add(windWaveMesh);

const windWaves = Array.from({ length: WIND_WAVE_MAX }, () => ({
  on: false,
  age: 0,
  life: 0.5,
  seed: 0,
  pos: new THREE.Vector3(),
  dir: new THREE.Vector3(),
  spin: 0,
  cone: 0.38,
}));
let windWaveNext = 0;
const _wwQ = new THREE.Quaternion();
const _wwS = new THREE.Vector3();
const _wwM = new THREE.Matrix4();
const _wwZ = new THREE.Vector3(0, 0, 1);
const _wwSpin = new THREE.Quaternion();

/* Send one wave out of the muzzle, along `dir`, for a jet of this reach and cone. */
function spawnWindWave(from, dir, range, cone) {
  const w = windWaves[windWaveNext];
  windWaveNext = (windWaveNext + 1) % WIND_WAVE_MAX;
  w.on = true;
  w.age = 0;
  w.life = range / WIND_WAVE_SPEED;
  w.seed = Math.random();
  w.spin = Math.random() * Math.PI * 2;
  w.cone = cone;
  w.pos.copy(from);
  // a little scatter, so a held trigger is a churning stream rather than a tube
  w.dir.set(dir.x + (Math.random() - 0.5) * 0.06, dir.y + (Math.random() - 0.5) * 0.06, dir.z + (Math.random() - 0.5) * 0.06).normalize();
}

function updateWindWaves(dt) {
  windWaveMat.uniforms.uTime.value += dt;
  let n = 0;
  for (const w of windWaves) {
    if (!w.on) continue;
    w.age += dt;
    const k = w.age / w.life;
    if (k >= 1) {
      w.on = false;
      continue;
    }
    w.pos.addScaledVector(w.dir, WIND_WAVE_SPEED * dt);
    // the ring's radius is the cone's at the distance it has travelled
    const travelled = w.age * WIND_WAVE_SPEED;
    const radius = 0.1 + travelled * Math.tan(w.cone);
    const s = radius / 0.38;
    _wwQ.setFromUnitVectors(_wwZ, w.dir);
    _wwSpin.setFromAxisAngle(_wwZ, w.spin + w.age * 2.5);
    _wwQ.multiply(_wwSpin);
    _wwM.compose(w.pos, _wwQ, _wwS.set(s, s, s));
    windWaveMesh.setMatrixAt(n, _wwM);
    windWaveLife.setXY(n, k, w.seed);
    n++;
  }
  windWaveMesh.count = n;
  if (n) {
    windWaveMesh.instanceMatrix.needsUpdate = true;
    windWaveLife.needsUpdate = true;
  }
}

/* Where the jet comes out: the gun's own muzzle in first person, a hand's length in front otherwise. */
const windFrom = new THREE.Vector3();
function windMuzzle() {
  const vm = vmodels.jetgun;
  if (vm?.muzzle && view.mode === 0) return vm.muzzle.getWorldPosition(windFrom);
  const e = camera.matrixWorld.elements;
  return windFrom
    .copy(camera.position)
    .addScaledVector(camDir, 0.9)
    .add(new THREE.Vector3(e[0], e[1], e[2]).multiplyScalar(0.18))
    .add(new THREE.Vector3(e[4], e[5], e[6]).multiplyScalar(-0.1));
}

const windTo = new THREE.Vector3();
/*
 * The Wind Cannon works the way the Paralyzer does.
 *
 * Hold the trigger and it throws a continuous cone of energy. Whatever is in
 * it seizes: it can barely move, it cannot strike, it twitches in the beam —
 * and the longer it is held there the faster it goes, until it crumbles to
 * ash where it stands and leaves no body. It does not push anything.
 *
 * There is no ammunition, only a battery that drains while it fires and
 * recharges once you let go. Run it flat and it will not fire again until it
 * is full. Aimed at the ground, the beam holds you up: point it straight down
 * to climb, at an angle to hover or come down slowly.
 */
function windBlast(w) {
  const wd = w.wind;
  game.heat = Math.min(1, (game.heat ?? 0) + wd.heatPerShot);
  game.windAt = game.time;
  if (game.heat >= 1) {
    game.overheat = 1; // flat: it recharges all the way before it fires again
    banner("BATTERY FLAT", 1400);
  }
  camera.getWorldDirection(camDir);
  // the beam you can see: a wave out of the muzzle with every pulse
  spawnWindWave(windMuzzle(), camDir, wd.range, wd.cone);

  // pointed at the ground, it holds you up
  if (camDir.y < -0.5 && player.alive) {
    const k = Math.min(1, (-camDir.y - 0.5) / 0.45);
    const under = groundHeightAt(player.pos, PLAYER_R, player.pos.y);
    const lift = player.pos.y - under < WIND_LIFT_CEILING ? 0.4 + 2.6 * k : 0;
    if (player.vy < lift) player.vy = lift;
    player.grounded = false;
  }

  const from = camera.getWorldPosition(new THREE.Vector3());
  const cosCone = Math.cos(wd.cone);
  let hitAny = false;
  for (const t of zombies) {
    if (t.dying > 0 && !(t.kind === "reviver" && !t.finished)) continue;
    windTo.copy(t.group.position);
    windTo.y += 1.1;
    windTo.sub(from);
    const d = windTo.length();
    if (d > wd.range || d < 0.01) continue;
    windTo.divideScalar(d);
    if (windTo.dot(camDir) < cosCone) continue;
    hitAny = true;
    // held in the beam, it seizes, and the longer it is held the harder it goes
    t.para = 0.3;
    t.paraT = (t.paraT ?? 0) + w.rpm;
    const k = Math.sqrt(1 - d / wd.range) * (0.35 + Math.min(1.65, t.paraT * 1.1));
    addPoints(PTS_HIT);
    const dmg = w.damage * k * (hasPerk("dtap") ? 2 : 1) * (powerActive("damage") ? powerAmount("damage") : 1);
    if (t.hp - dmg <= 0 || bonusActive("instakill")) {
      // it goes to ash — and ash does not get back up, Reviver or not
      t.dust = true;
      if (t.kind === "reviver") t.finished = true;
    }
    damageZombie(t, w.damage * k, false, camDir, t.group.position.clone().setY(t.group.position.y + 1.1));
    t.flash = Math.min(t.flash, 0.15); // the beam's light, not the red of a bullet
  }
  if (hitAny) {
    ui.crosshair.classList.add("hit");
    setTimeout(() => ui.crosshair.classList.remove("hit"), 110);
  }
}

/* How high the Wind Cannon will hold you above whatever is under you. */
const WIND_LIFT_CEILING = 12;

/*
 * One pull of the trigger. Quad Brawler holds a gun in each hand and the one
 * trigger fires both — one round out of the magazine, two shots out of the
 * guns. The right button is the sights, as it is for everyone else.
 */
function shootOnce(w) {
  if (!isHero("quad")) return shootOne(w, false);
  shootOne(w, false);
  shootOne(w, true, true);
}

const _leftHand = new THREE.Vector3();
/** Where the left-hand gun is, from the eye: half a metre to your left. */
const leftHand = () => _leftHand.set(-0.45, 0, 0).applyQuaternion(camera.quaternion);

/*
 * Recoil you feel, not just see. Every gun's `recoil` used to move only the
 * model in your hands, and it wore off at a flat rate that took a pistol's
 * kick away inside one frame — so the view never moved and nothing kicked.
 *
 * Now each shot throws the aim up, and a little to one side or the other, by
 * an amount from the gun's own number: a pistol by about two degrees, the
 * heaviest guns by ten. It arrives in a few hundredths of a second
 * and then eases back, so holding the trigger climbs and letting go settles
 * you near where you were. Down the sights it is gentler, and the steady
 * power takes it away along with the spread.
 *
 * The shot itself goes where you were aiming — the kick comes after it, so
 * it moves the NEXT shot, the way it does with a real gun.
 */
const AIM_KICK = 0.6; // radians of climb per unit of a gun's recoil
const AIM_IN = 40; // how fast the kick arrives
const AIM_BACK = 6.5; // how fast it eases back down
const _kickEuler = new THREE.Euler(0, 0, 0, "YXZ");

function kickAim(w) {
  if (powerActive("steady") || !w.recoil) return;
  const up = w.recoil * AIM_KICK * (aiming() ? 0.6 : 1);
  game.aimKick += up;
  game.aimKickYaw += (Math.random() - 0.5) * up * 0.7;
}

/**
 * Turn the aim by this much — through whichever of the two ways of looking is
 * in use — and say how much pitch actually got through. At the top or bottom
 * of the view some of a kick has nowhere to go.
 */
function turnAim(dPitch, dYaw) {
  if (touchMode) {
    // the tablet keeps its own pitch and yaw, and movePlayer copies them on
    const was = pitch;
    pitch = THREE.MathUtils.clamp(pitch + dPitch, -1.5, 1.5);
    yaw += dYaw;
    return pitch - was;
  }
  /*
   * The mouse's controls read the camera back every move, so turning it here
   * is what they continue from — inside their own limits, straight up and
   * straight down, so a shot fired looking down at your feet does not snap
   * the view a few degrees up.
   */
  _kickEuler.setFromQuaternion(camera.quaternion, "YXZ");
  const was = _kickEuler.x;
  const lo = Math.PI / 2 - controls.maxPolarAngle;
  const hi = Math.PI / 2 - controls.minPolarAngle;
  // already past a limit (only rounding): leave it, never pull it back in
  _kickEuler.x = THREE.MathUtils.clamp(was + dPitch, Math.min(lo, was), Math.max(hi, was));
  _kickEuler.y += dYaw;
  camera.quaternion.setFromEuler(_kickEuler);
  return _kickEuler.x - was;
}

/** Once a frame: let the kick in, then let it back out. */
function settleAimKick(dt) {
  const take = 1 - Math.exp(-dt * AIM_IN);
  const inP = game.aimKick * take;
  const inY = game.aimKickYaw * take;
  game.aimKick -= inP;
  game.aimKickYaw -= inY;
  game.aimHeld += inP;
  game.aimHeldYaw += inY;
  const back = 1 - Math.exp(-dt * AIM_BACK);
  const outP = game.aimHeld * back;
  const outY = game.aimHeldYaw * back;
  game.aimHeld -= outP;
  game.aimHeldYaw -= outY;
  const want = inP - outP;
  if (Math.abs(want) + Math.abs(inY - outY) > 1e-6) {
    // what the edge of the view swallowed never happened, so it is not given back either
    const got = turnAim(want, inY - outY);
    game.aimHeld -= want - got;
  }
}

/** One shot: from the left-hand gun when `second`, and out of the magazine unless `free`. */
function shootOne(w, second, free = false) {
  // the Sprayer's magazine never moves, the same way the ammo power works
  if (!free && !powerActive("ammo") && !w.infinite) curSlot().mag--;
  if (curSlot().mag < 0) {
    curSlot().mag = 0;
    return;
  }
  // shouldering it steadies the gun as well as narrowing the cone
  game.recoil = powerActive("steady") ? 0 : w.recoil * (aiming() ? 0.55 : 1);
  game.recoilShown = null; // claimed by whatever is drawn in hand next frame
  kickAim(w);
  sfx.shot(w);
  tut?.note("shot");
  emit("shot", { weaponId: curSlot()?.id });

  if (w.wind) {
    windBlast(w);
    syncHud();
    return;
  }

  if (w.projectile) {
    camera.getWorldDirection(camDir);
    launchProjectile(w, second);
    if (!second) muzzleFlash(w);
    syncHud();
    return;
  }

  ui.crosshair.classList.add("bloom");
  setTimeout(() => ui.crosshair.classList.remove("bloom"), 70);

  camera.getWorldDirection(camDir);
  muzzlePoint.copy(camera.position).addScaledVector(camDir, 0.6);
  if (second) muzzlePoint.add(leftHand());
  else muzzleFlash(w);

  const spreadNow = powerActive("steady")
    ? 0
    : w.spread * (aiming() ? AIM_SPREAD : 1);
  let hitAny = false;

  for (let p = 0; p < w.pellets; p++) {
    shotDir
      .copy(camDir)
      .add(
        new THREE.Vector3(
          (Math.random() - 0.5) * spreadNow * 2,
          (Math.random() - 0.5) * spreadNow * 2,
          (Math.random() - 0.5) * spreadNow * 2,
        ),
      )
      .normalize();

    raycaster.set(camera.position, shotDir);

    const zHits = raycaster.intersectObjects(hitboxes, false);
    const wHits = raycaster.intersectObjects(blockers, false);
    const zDist = zHits.length ? zHits[0].distance : Infinity;
    const wDist = wHits.length ? wHits[0].distance : Infinity;

    if (zDist < wDist) {
      const hit = zHits[0];
      const z = hit.object.userData.zombie;
      const head = hit.object.userData.isHead === true;
      if (z && (!z.dying || (z.kind === "reviver" && !z.finished))) {
        // a downed Reviver is still a target: shooting the body finishes it
        hitAny = true;
        addPoints(PTS_HIT);
        // some weapons simply erase anything until a given wave
        const lethal = w.oneShotUntil && game.wave < w.oneShotUntil;
        const dmg = lethal ? z.maxHp : w.damage * (head ? w.headMult : 1);
        damageZombie(z, dmg, head, shotDir, hit.point);
        if (w.blast) arcBurst(w, hit.point);
      }
      tracer(muzzlePoint, hit.point);
    } else if (wHits.length) {
      tracer(muzzlePoint, wHits[0].point);
      // where it struck: sparks off metal, dust off stone, splinters off wood, and a hole
      const wh = wHits[0];
      const n = wh.face ? wh.face.normal.clone().transformDirection(wh.object.matrixWorld) : FX_UP.clone();
      fx.impact(wh.point, n, surfaceOf(wh.object)); // leaves its own bullet hole
      if (w.blast) arcBurst(w, wh.point);
    } else {
      tracer(
        muzzlePoint,
        muzzlePoint.clone().addScaledVector(shotDir, raycaster.far),
      );
    }
  }

  if (hitAny) {
    ui.crosshair.classList.add("hit");
    setTimeout(() => ui.crosshair.classList.remove("hit"), 110);
  }
  syncHud();
}

function addPoints(n) {
  game.points += n * (bonusActive("points") ? 2 : 1);
  syncHud();
}

/* ── power-ups ───────────────────────────────────────────────── */

const DROP_CHANCE = 0.04; // per kill
const BONUS_TIME = 30;
const DROP_LIFE = 22; // how long it waits on the ground

const START_POINTS = 500; // enough to be doing something on the first wave

/*
 * Starting further in.
 *
 * Skipping straight to wave 20 with 500 points would be unplayable: the
 * zombies are scaled for wave 20 and you would be standing in the spawn room
 * with a pistol and no way to open a door. So each wave skipped is paid for in
 * points — the in-game kind, which is what buys doors, walls and the box.
 *
 * Coins, the ones that buy skins between runs, are deliberately NOT paid: they
 * are handed over when a wave is *cleared*, so a wave you never played simply
 * never pays. That needed no code, only not adding any.
 */
/*
 * Two minutes to open doors, buy a gun off a wall and get a perk before the
 * first one comes up. Only a run that skipped waves gets it: a wave-1 start
 * has nothing to spend and nothing to prepare, so it would be two minutes of
 * standing in an empty street.
 *
 * Skippable with B, because being ready in twenty seconds and then waiting a
 * minute and a half is worse than having no run-up at all.
 */
const PREP_TIME = 120;

const SKIP_POINTS = 500;

/*
 * Ten thousand is as far as it goes, and surviving it is the end of the game.
 * Clearing wave 10000 rolls over to 10001, and 10001 is not a wave — it is the
 * ending. Nobody will see it honestly, which is rather the point.
 */
const MAX_START_WAVE = 10000;
const WIN_WAVE = 10001;

/** Offered as one-tap shortcuts; any number up to the maximum can be typed. */
const START_WAVE_CHOICES = [1, 10, 50, 100, 500, 1000, 5000, 10000];

/** Points you drop in with, given where you chose to start. */
const startingPoints = (wave) => START_POINTS + (Math.max(1, wave) - 1) * SKIP_POINTS;

/*
 * Take a typed wave and make it a real one. Anything that is not a number at
 * all — an empty box, letters, a pasted word — falls back to 1 rather than
 * making the whole run NaN, which would spawn NaN zombies and hand out NaN
 * points with nothing to say what went wrong.
 */
function setStartWave(n) {
  const want = Math.floor(Number(n));
  game.startWaveAt = Number.isFinite(want)
    ? Math.min(MAX_START_WAVE, Math.max(1, want))
    : 1;
  sfx.swap?.();
  renderPanel();
}
const NUKE_POINTS = 400; // what clearing the map with one is worth, and no more

const DROP_TYPES = {
  points: { label: "DOUBLE POINTS", colour: 0xffc94a },
  instakill: { label: "INSTANT KILL", colour: 0xff4a4a },
  maxammo: { label: "MAX AMMO", colour: 0x4aa3ff },
  nuke: { label: "NUKE", colour: 0x7cf25a },
};

const drops = [];
const bonus = { points: 0, instakill: 0 }; // game.time each expires at

const bonusActive = (id) => game.time < bonus[id];

function maybeDrop(pos) {
  if (Math.random() > DROP_CHANCE) return;
  const kind = pick(Object.keys(DROP_TYPES));
  const def = DROP_TYPES[kind];

  const mesh = new THREE.Mesh(
    UNIT_BOX,
    new THREE.MeshBasicMaterial({ color: def.colour }),
  );
  mesh.scale.set(0.55, 0.55, 0.55);
  mesh.position.set(pos.x, 0.9, pos.z);
  scene.add(mesh);

  drops.push({ kind, mesh, base: pos.y + 0.9, life: DROP_LIFE });
}

function collect(d) {
  const def = DROP_TYPES[d.kind];

  if (d.kind === "maxammo") {
    for (const s of game.slots) {
      const w = weaponFor(s);
      s.mag = w.mag;
      s.reserve = w.reserve;
    }
    game.reloadTimer = 0;
  } else if (d.kind === "nuke") {
    nukeTheMap(); // says its own piece
    return;
  } else {
    bonus[d.kind] = game.time + BONUS_TIME;
  }

  sfx.unlock();
  toast(def.label);
  syncHud();
}

function updateDrops(dt) {
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.life -= dt;
    d.mesh.rotation.y += dt * 2.2;
    d.mesh.rotation.x += dt * 1.1;
    d.mesh.position.y = d.base + Math.sin(game.time * 3) * 0.18;
    // blink out in the last three seconds
    d.mesh.visible = d.life > 3 || Math.sin(game.time * 18) > 0;

    const dx = d.mesh.position.x - player.pos.x;
    const dz = d.mesh.position.z - player.pos.z;
    const taken = dx * dx + dz * dz < 4 && Math.abs(d.base - player.pos.y) < 2.4;

    if (taken || d.life <= 0) {
      if (taken) collect(d);
      scene.remove(d.mesh);
      d.mesh.material.dispose();
      drops.splice(i, 1);
    }
  }
}

function renderBonuses() {
  const live = Object.keys(bonus).filter((k) => bonusActive(k));
  ui.bonus.innerHTML = live
    .map(
      (k) =>
        `<span style="color:#${DROP_TYPES[k].colour.toString(16).padStart(6, "0")}">
           ${DROP_TYPES[k].label} ${Math.ceil(bonus[k] - game.time)}s</span>`,
    )
    .join("");
}

/* ── projectiles ──────────────────────────────────── */

const projectiles = [];
// a bolt or a rocket body: a capsule lying along its flight
const PROJECTILE_GEO = new THREE.CapsuleGeometry(0.1, 0.4, 3, 8).rotateX(Math.PI / 2);

function launchProjectile(w, leftGun = false) {
  const p = w.projectile;
  /*
   * An energy bolt is a glowing capsule, brighter than white so the bloom
   * carries it; a rocket is a dark body with a hot exhaust. Neither carries a
   * light any more: adding one mid-game changed the light count and
   * recompiled every shader in the scene, which was the stutter on firing.
   */
  const energy = w.id === "raygun" || w.id === "raygun2";
  const mesh = new THREE.Mesh(
    PROJECTILE_GEO,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(p.colour).multiplyScalar(energy ? 4 : 1) }),
  );
  mesh.scale.set(energy ? 0.7 : 1, energy ? 0.7 : 1, 1);
  if (!energy) {
    const flame = new THREE.Mesh(PROJECTILE_GEO, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(5) }));
    flame.scale.set(0.55, 0.55, 0.5);
    flame.position.z = -0.32;
    mesh.add(flame);
  }
  mesh.position.copy(camera.position).addScaledVector(camDir, 0.8);
  if (leftGun) mesh.position.add(leftHand());
  scene.add(mesh);

  projectiles.push({
    mesh,
    vel: camDir.clone().multiplyScalar(p.speed),
    gravity: p.gravity,
    radius: p.radius,
    damage: p.damage,
    // the wave this gun erases anything below, carried to the blast
    oneShotUntil: p.oneShot ? w.oneShotUntil : 0,
    colour: energy ? p.colour : null,
    life: 6,
  });
}

/*
 * `oneShotUntil` is optional and defaults to off, so the four other callers —
 * the fuel barrel, the Strafing Run, thrown lethals and the rocket — carry on
 * doing ordinary falloff damage without knowing this exists.
 */
/*
 * An Arc round bursting where it lands. A charged-round burst, not a
 * rocket: quieter, so a held trigger is not a string of thunderclaps, but it
 * catches everything round the point it struck.
 */
function arcBurst(w, at) {
  explode(at.clone(), w.blast.radius, w.blast.damage, 0, w.blast.colour, { quiet: true });
}

function explode(pos, radius, dmg, oneShotUntil = 0, colour = null, opts = {}) {
  /*
   * The fireball, smoke, debris, shockwave and scorch are the effects
   * module's, with a pooled light — a light made per blast changed the light
   * count and recompiled every shader in the scene, which was the hitch on
   * every rocket. An energy bolt bursts in its own colour instead of fire.
   */
  fx.explosion(pos, radius, colour);
  fx.dirt(pos, radius > 4 ? 12 : 3);
  if (opts.quiet) sfx.arcBurst(pos);
  else sfx.explosion(pos);

  // what it caught, handed back: the Flame Head's fireball slows all of them
  const caught = [];
  for (const z of zombies) {
    if (z.friend) continue; // your own side
    // a downed Reviver is still there to be finished, by a blast as by a bullet
    if (z.dying > 0 && !(z.kind === "reviver" && !z.finished)) continue;
    const d = z.group.position.distanceTo(pos);
    if (d > radius) continue;
    addPoints(PTS_HIT);
    caught.push(z);
    // some weapons simply erase anything until a given wave, blast included
    const lethal = oneShotUntil > 0 && game.wave < oneShotUntil;
    const hit = lethal ? z.maxHp : dmg * (1 - d / radius);
    damageZombie(z, hit, false, new THREE.Vector3(0, 1, 0), z.group.position, !!opts.power);
    if (Math.random() < crawlerChance(z, 1 - d / radius, !!opts.quiet)) makeCrawler(z);
  }

  /*
   * Your own blast no longer hurts you — and that is every explosive in the
   * game, not just the one this was changed for: rockets, the grenade
   * launcher, both ray guns, thrown lethals and the Strafing Run all arrive
   * here.
   *
   * It used to take 35% of the falloff damage off you. That is a sensible rule
   * in a game where you choose your range, and a punishing one in a game whose
   * whole pressure is a crowd closing to arm's length — the moment an
   * explosive is worth firing is the moment it is pointed at your own feet.
   */
  return caught;
}

function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    p.vel.y -= p.gravity * dt;

    const stepLen = p.vel.length() * dt;
    raycaster.set(p.mesh.position, p.vel.clone().normalize());
    raycaster.far = stepLen + 0.5;
    const hits = [
      ...raycaster.intersectObjects(blockers, false),
      ...raycaster.intersectObjects(hitboxes, false),
    ].sort((a, b) => a.distance - b.distance);
    raycaster.far = 180;

    const done = hits.length || p.life <= 0 || p.mesh.position.y < -1;
    if (done) {
      const caught = explode(
        hits.length ? hits[0].point : p.mesh.position,
        p.radius,
        p.damage,
        p.oneShotUntil ?? 0,
        p.colour ?? null,
        { power: !!p.power }, // a hero power's (the fireball, a broadside), not a gun's
      );
      if (p.fireball) fireballLanded(caught);
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      projectiles.splice(i, 1);
      continue;
    }

    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.lookAt(p.mesh.position.clone().add(p.vel));
  }
}

/* ── supply crate ─────────────────────────────────────────────── */

let nearBox = null;

let nearPerk = null;
let nearThing = null; // whatever the F key would act on right now

/*
 * Everything you can walk up to and buy, nearest first: the box, a perk
 * machine, a boarded doorway, a gun on the wall. One prompt, one key.
 */
function thingInReach() {
  let best = null;
  const consider = (t, x, z, y, reach) => {
    const dx = x - player.pos.x;
    const dz = z - player.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > reach * reach) return;
    if (Math.abs(y - player.pos.y) > 2.4) return;
    if (!best || d2 < best.d2) best = { ...t, d2 };
  };

  for (const b of mysteryBoxes) consider({ kind: "box", box: b }, b.x, b.z, b.y, 3);
  for (const m of perkMachines) consider({ kind: "perk", machine: m }, m.x, m.z, m.y ?? 0, 3);
  for (const w of wallBuys) consider({ kind: "wall", wall: w }, w.x, w.z, w.y, 3);
  for (const b of barriers) {
    if (!b.bought) consider({ kind: "door", barrier: b }, b.x, b.z, b.y, 3.4);
  }
  for (const m of packMachines) consider({ kind: "pack", pack: m }, m.x, m.z, m.y, 3.4);
  for (const t of bankTellers) consider({ kind: "bank", teller: t }, t.x, t.z, t.y, 3.2);
  for (const w of workbenches) consider({ kind: "bench", bench: w }, w.x, w.z, w.y, 3.2);
  for (const s of turbineSockets) {
    if (!s.live) consider({ kind: "socket", socket: s }, s.x, s.z, s.y, 3.2);
  }
  if (prisoner.cell && !prisoner.alive) {
    consider({ kind: "prisoner" }, prisoner.cell.x, prisoner.cell.z + 1.6, prisoner.cell.y, 3.4);
  }
  return best;
}

/** What the prompt says, and what F does, for everything you can walk up to. */
function describeThing(t) {
  if (t.kind === "box") return { cost: BOX_COST, line: `SUPPLY CRATE — ${BOX_COST} POINTS` };
  if (t.kind === "perk") {
    const p = t.machine.perk;
    return hasPerk(p.id)
      ? { cost: 0, owned: true, line: `${p.name.toUpperCase()} — ALREADY YOURS` }
      : { cost: p.cost, line: `${p.name.toUpperCase()} — ${p.cost} POINTS · ${p.desc}` };
  }
  if (t.kind === "door" && t.barrier.vault && !quest.powered) {
    return { cost: 0, owned: true, line: "THE VAULT — NEEDS POWER" };
  }
  if (t.kind === "door") return { cost: t.barrier.cost, line: `CLEAR THE WAY — ${t.barrier.cost} POINTS` };
  if (t.kind === "wall") {
    const slot = game.slots.find((s) => s.id === t.wall.weaponId);
    const held = !!slot;
    // the same price buyWallGun charges: an upgraded gun refills at the Upgrader's rate
    const cost = held ? (slot.up ? PAP_REFILL : Math.round(t.wall.cost * 0.5)) : t.wall.cost;
    return { cost, line: `${t.wall.name.toUpperCase()} — ${cost} POINTS${held ? " · AMMO" : ""}` };
  }
  if (t.kind === "pack") {
    if (!quest.powered) return { cost: 0, owned: true, line: "THE UPGRADER — NO POWER" };
    const packed = !!curSlot().up;
    const cost = packed ? PAP_REFILL : PAP_COST;
    return { cost, line: `THE UPGRADER — ${cost} POINTS${packed ? " · AMMO" : ""}` };
  }
  if (t.kind === "bank") {
    return {
      cost: 0,
      keys: depositsOpen() ? "F/C" : "C",
      line: depositsOpen()
        ? `BANK — F PUTS ${BANK_STEP} IN · C TAKES ${BANK_STEP} OUT · ${bank.points} HELD`
        : `BANK — C TAKES ${BANK_STEP} OUT · ${bank.points} HELD · NO DEPOSITS, YOU SKIPPED IN`,
    };
  }
  if (t.kind === "bench") {
    const ready = benchReady();
    return ready
      ? { cost: 0, line: `BUILD THE ${ready.name.toUpperCase()}` }
      : { cost: 0, owned: true, line: `WORKBENCH — ${carriedLine() || "NO PARTS YET"}` };
  }
  if (t.kind === "socket") {
    return built.has("turbine")
      ? { cost: 0, line: "SET THE GENERATOR DOWN" }
      : { cost: 0, owned: true, line: "GENERATOR SOCKET — NOTHING TO PUT IN IT" };
  }
  if (t.kind === "prisoner") return { cost: LEROY_COST, line: `PAY OFF THE LOCK — ${LEROY_COST} POINTS` };
  return { cost: 0, line: "" };
}

function actOnThing(t) {
  if (t.kind === "perk") return buyPerk(t.machine.perk);
  if (t.kind === "door") return buyBarrier(t.barrier);
  if (t.kind === "wall") return buyWallGun(t.wall);
  if (t.kind === "pack") return packCurrentWeapon();
  if (t.kind === "bank") return useBank(false); // F puts money in; C takes it out
  if (t.kind === "bench") return buildAtBench();
  if (t.kind === "socket") return placeTurbine(t.socket);
  if (t.kind === "prisoner") return freePrisoner();
  return null;
}

function buyPerk(perk) {
  if (hasPerk(perk.id)) {
    toast("YOU ALREADY HAVE THAT");
    return;
  }
  if (game.points < perk.cost) {
    sfx.dryFire();
    return;
  }
  game.points -= perk.cost;
  ownedPerks.add(perk.id);

  if (perk.id === "jugg") {
    player.maxHp = 200;
    player.hp = player.maxHp; // the bottle heals you as it doubles you
  }

  sfx.unlock();
  toast(`${perk.name.toUpperCase()} — ${perk.desc.toUpperCase()}`);
  syncHud();
}

function updateBoxPrompt() {
  const live = game.running && !game.over;
  nearThing = live ? thingInReach() : null;
  // kept for anything still reading them
  nearBox = nearThing?.kind === "box" ? nearThing.box : null;
  nearPerk = nearThing?.kind === "perk" ? nearThing.machine : null;

  const el = ui.prompt;
  // TAKE belongs to the bank only: decided before the early return, or it
  // stayed on screen after you walked away from the teller
  if (touchMode) {
    $("t-bank")?.classList.toggle("hidden", nearThing?.kind !== "bank");
    $("t-use")?.classList.toggle("ready", !!nearThing);
  }
  if (!nearThing) {
    el.classList.add("hidden");
    return;
  }

  const { cost, line, owned, keys } = describeThing(nearThing);
  const affordable = game.points >= cost;
  // a touch screen has no F key: the button for it is USE
  const key = touchMode ? "USE" : keys ?? "F";
  if (touchMode) $("t-bank")?.classList.toggle("hidden", nearThing.kind !== "bank");
  el.classList.remove("hidden");
  el.classList.toggle("poor", !owned && !affordable);

  if (owned) el.innerHTML = `<b>✓</b>${line}`;
  else if (affordable) el.innerHTML = `<b>${key}</b>${line}`;
  else el.innerHTML = `<b>${key}</b>NEED ${cost - game.points} MORE POINTS`;
}

function useBox() {
  if (!nearThing) return;
  if (nearThing.kind !== "box") return actOnThing(nearThing);
  if (!nearBox) return;
  if (game.points < BOX_COST) {
    sfx.dryFire();
    return;
  }

  game.points -= BOX_COST;
  grantFromBox();
}

/** What the box actually hands over, separated so it can be exercised alone. */
function grantFromBox() {
  const id = BOX_POOL[(Math.random() * BOX_POOL.length) | 0];
  const w = weaponById(id);

  // it replaces the gun in your hand, never the knife
  const target = curWeapon().melee ? 0 : game.weapon;
  viewmodels[game.slots[target].id].visible = false;
  game.slots[target] = { id, mag: w.mag, reserve: w.reserve };
  game.weapon = target;
  viewmodels[id].visible = true;

  game.reloadTimer = 0;
  game.cooldown = 0.4;
  sfx.unlock();
  toast(`${w.name.toUpperCase()}`);
  renderLoadout();
  syncHud();
  // the jet gun comes out of the box now rather than off a workbench
  if (id === "jetgun") {
    banner("WIND CANNON", 2000);
  }
}

/*
 * The knife. Short reach, no ammo, and its damage is derived from the wave
 * so it always takes exactly N hits on wave N — one on the first wave, two
 * on the second, and so on. Killing with it pays far better than shooting.
 */
function swing(w) {
  // a knife on Q must not stop you shooting; a knife in hand still does
  if (curWeapon().melee) game.cooldown = w.rpm;
  game.recoil = w.recoil;
  game.recoilShown = null;
  /*
   * Running gets the thrust, anything else gets the cut. `isRunning` is the
   * same flag the movement code reads, so what you see is what your feet are
   * actually doing — crouching drops you out of it, which is why it is tested.
   */
  const thrusting = isRunning && !crouching;
  game.stabKind = thrusting ? "stab" : "slash";
  game.stab = thrusting ? STAB_TIME : SLASH_TIME;
  // the cooldown follows the attack, so neither can cut its own animation off
  game.knifeCd = game.stab + 0.06;
  sfx.shot(w);

  camera.getWorldDirection(camDir);
  raycaster.set(camera.position, camDir);
  const hits = raycaster.intersectObjects(hitboxes, false);

  if (hits.length && hits[0].distance <= w.range) {
    const z = hits[0].object.userData.zombie;
    if (z && (!z.dying || (z.kind === "reviver" && !z.finished))) {
      ui.crosshair.classList.add("hit");
      setTimeout(() => ui.crosshair.classList.remove("hit"), 110);
      addPoints(PTS_HIT);
      z.knifed = true; // remember what finished it, for the bonus
      damageZombie(z, knifeDamage(z), false, camDir, hits[0].point);
      z.knifed = false;
      const wound = hits[0].point.clone();
      if (game.stabKind === "stab") {
        /*
         * The thrust leaves a hole. The blood is timed to the blade coming
         * back out rather than going in — it follows the knife rather than
         * arriving ahead of it — and keeps running after, because a stab
         * wound does.
         */
        setTimeout(() => bleedFrom(wound, 14), 420);
        setTimeout(() => bleedFrom(wound, 10), 650);
        setTimeout(() => bleedFrom(wound, 8), 900);
      } else if (z.dying > 0) {
        // the cut only takes one apart if it was the blow that finished it
        cutInHalf(z, camDir);
      } else {
        bleedFrom(wound, 10);
      }
      game.knifeBlood = Math.min(1, (game.knifeBlood ?? 0) + KNIFE_BLOOD_PER_HIT);
      paintKnife();
    }
  }
  syncHud();
}

function killZombie(z) {
  if (z.dying > 0) return;
  // a boss is not dropped by something that simply kills: it takes a share instead (src/enemies.js)
  if (shrugsOffKill(z)) return;
  if (Math.random() < 0.55) sfx.zombieDeath(new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1.4, z.group.position.z), z.persona?.seed / 100);
  if (powerActive("vamp")) player.hp = Math.min(player.maxHp, player.hp + powerAmount("vamp"));
  // a kit that feeds on every kill
  if (kitIs("vampire") && player.alive) player.hp = Math.min(player.maxHp, player.hp + kitPass().h);
  z.dying = 0.001;
  addPoints(z.knifed ? PTS_KNIFE_KILL : PTS_KILL);
  // A Reviver is only down. It pays out — the kill, the drop, the ammo —
  // when it is finished off, not every time it falls over.
  if (z.kind === "reviver" && !z.finished) return;
  game.kills++;
  emit("zombie:kill", { kind: z.kind, head: !!z.killedByHead, knifed: !!z.knifed, weaponId: curSlot()?.id, wave: game.wave, mapId: game.mapId });
  maybeDrop(z.group.position);
  curSlot().reserve = Math.min(400, curSlot().reserve + curWeapon().pickup);
  trimCorpses();
}

/** `power`: the blow is a hero power's (a blast, a thrown fireball, a friend's fist), so a boss tallies it (src/enemies.js powerTaken). */
function damageZombie(z, amount, head, dir, point, power = false) {
  // shooting a Reviver while it is down is the only way to keep it down
  if (z.dying > 0 && z.kind === "reviver" && !z.finished) {
    z.finished = true;
    z.dying = CORPSE_TIME; // skip straight to fading away
    unregisterZombie(z); // and it is scenery now, not a target
    spatter(point, dir, 12);
    sfx.headshot();
    addPoints(PTS_KILL);
    game.kills++;
    emit("zombie:kill", { kind: z.kind, head: !!head, knifed: false, weaponId: curSlot()?.id, wave: game.wave, mapId: game.mapId });
    maybeDrop(z.group.position);
    curSlot().reserve = Math.min(400, curSlot().reserve + curWeapon().pickup);
    trimCorpses();
    return;
  }
  if (z.dying > 0) return; // a body cannot be killed twice
  // the plated zombie's armour, and the most a boss loses to one blow (src/enemies.js)
  const insta = bonusActive("instakill");
  const dealt = hitTaken(
    z,
    insta ? z.maxHp : amount * (hasPerk("dtap") ? 2 : 1) * (powerActive("damage") ? powerAmount("damage") : 1) * heroDamage(),
    dir,
    point,
    insta,
  );
  z.hp -= power ? powerTaken(z, dealt) : dealt;
  z.flash = 1;
  z.flinchSide = Math.random() < 0.5 ? 1 : -1;
  // a round that glanced off armour threw sparks instead (src/enemies.js)
  if (!z.glanced) {
    spatter(point, dir, head ? 14 : 7);
    // the spray is gone in half a second; this is what runs out of the hole
    if (point) bleedFrom(point, head ? 5 : 3);
    head ? sfx.headshot(point) : sfx.flesh(point);
  }
  if (z.hp <= 0) {
    z.killedByHead = !!head; // for whoever hears about the kill
    killZombie(z);
  }
}

/* ── skin powers ─────────────────────────────────────────────── */

const POWER_COOLDOWN = 60; // seconds between uses, not once a wave

/*
 * A power is several effects at once — two on the lower rarities, three at the
 * top — so what is running is a set, not a single id. `live` maps each effect
 * to its number for as long as the power lasts.
 */
const power = { live: {}, until: 0, readyAt: 0 };
const powerReady = () => game.time >= power.readyAt;

const powerActive = (id) => game.time < power.until && id in power.live;
const powerAmount = (id) => power.live[id] ?? 0;

function resetPower() {
  power.live = {};
  power.until = 0;
  power.readyAt = 0;
  updatePowerHud();
}

function updatePowerHud() {
  const el = $("power-btn");
  if (!game.running && !game.over) {
    el.classList.add("hidden");
    return;
  }
  const p = skinById(wallet.equipped).power;
  const left = Math.max(0, Math.ceil(power.readyAt - game.time));
  const live = power.id && game.time < power.until;

  el.classList.remove("hidden");
  el.querySelector(".pn").textContent = !p
    ? "NO POWER"
    : left > 0 && !live
      ? `${p.name} · ${left}s`
      : p.name;

  el.classList.toggle("active", !!live);
  el.classList.toggle("ready", !!p && left === 0);
  el.classList.toggle("spent", !p || (left > 0 && !live));
}

function activatePower() {
  if (!game.running || game.over) return;
  const p = skinById(wallet.equipped).power;
  if (!p) {
    toast("THIS SKIN HAS NO POWER");
    sfx.dryFire();
    return;
  }
  if (!powerReady()) {
    toast(`${Math.ceil(power.readyAt - game.time)}s UNTIL READY`);
    sfx.dryFire();
    return;
  }

  power.readyAt = game.time + POWER_COOLDOWN;
  power.live = {};
  for (const part of p.parts) power.live[part.effect] = part.amount;
  power.until = game.time + p.dur;

  for (const part of p.parts) applyPowerPart(part);
  tut?.note("power");
  emit("power");

  sfx.unlock();
  toast(p.name.toUpperCase());
  syncHud();
  updatePowerHud();
}

/* ── the minimap ─────────────────────────────────────────────── */

/*
 * A dot for every zombie on its feet, and you in the middle facing up. It is
 * deliberately not a map of the place — no walls, no buildings — because what
 * you want from a glance is which way they are coming from, and a drawing of
 * the town would bury that under detail.
 *
 * Drawn at 8 Hz, not every frame: it is a canvas, not the game, and nobody can
 * see the difference.
 */
const MINIMAP_RANGE = 55; // how far out it shows, in world units
let miniAt = 0;

function drawMinimap() {
  const cv = ui.minimap;
  if (!cv) return;
  const show = game.running && !game.over && !inLobby;
  cv.style.display = show ? "block" : "none";
  if (!show) return;

  const ctx = cv.getContext("2d");
  const R = cv.width / 2;
  ctx.clearRect(0, 0, cv.width, cv.height);

  /*
   * The dial holds still and the arrow turns.
   *
   * The other way round — rotating everything so what you are facing is always
   * up — means the whole picture swings every time you look about, which is
   * exactly when you are trying to read it. A fixed map you can learn; a
   * spinning one you cannot.
   */
  const facing = Math.atan2(camDir.x, camDir.z);
  const place = (x, z) => {
    const dx = x - player.pos.x;
    const dz = z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > MINIMAP_RANGE) return null;
    const r = (d / MINIMAP_RANGE) * (R - 8);
    const a = Math.atan2(dx, dz);
    return [R + Math.sin(a) * r, R - Math.cos(a) * r];
  };

  const dot = (x, z, colour, size) => {
    const at = place(x, z);
    if (!at) return;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(at[0], at[1], size, 0, Math.PI * 2);
    ctx.fill();
  };

  // the rings, so distance reads at a glance
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  for (const k of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.arc(R, R, (R - 8) * k, 0, Math.PI * 2);
    ctx.stroke();
  }

  // what is worth walking to, under the zombies rather than over them
  for (const m of perkMachines) dot(m.x, m.z, "rgba(95,215,122,0.75)", 2.5);
  for (const b of mysteryBoxes) dot(b.x, b.z, "rgba(255,180,60,0.85)", 3);
  for (const p of partPickups) if (!p.taken) dot(p.x, p.z, "rgba(111,211,255,0.8)", 2.5);
  // a gun on the floor is worth seeing from across the map
  for (const d of dropped) dot(d.x, d.z, "rgba(255,201,74,0.9)", 2.5);
  for (const m of packMachines) dot(m.x, m.z, "rgba(63,143,90,0.9)", 3);
  for (const t of bankTellers) dot(t.x, t.z, "rgba(201,162,39,0.9)", 3);

  // the zombies, which is what it is for. A boss gets a bigger dot.
  for (const z of zombies) {
    // a Money Crab friend is gold here as it is in the street
    if (z.friend) dot(z.group.position.x, z.group.position.z, "#ffd23a", 3);
    if (!stillFighting(z)) continue;
    const t = ZOMBIE_TYPES[z.kind];
    // a wave's boss brings its own colour and size (src/enemies.js)
    dot(z.group.position.x, z.group.position.z, t?.dot ?? (t?.boss ? "#ff9d3b" : "#ff4a4a"), t?.dotSize ?? (t?.boss ? 4 : 2.6));
  }
  if (prisoner.alive) dot(prisoner.x, prisoner.z, "#6fd3ff", 4);

  /*
   * And you, pointing the way you are looking. The dial is fixed, so this is
   * the only thing that turns — the previous version stopped the map spinning
   * but left the arrow stuck pointing up, which made it look like you were
   * always facing north.
   */
  ctx.save();
  ctx.translate(R, R);
  ctx.rotate(facing);
  ctx.translate(-R, -R);
  ctx.fillStyle = "#e8efe6";
  ctx.beginPath();
  ctx.moveTo(R, R - 6);
  ctx.lineTo(R - 4.5, R + 5);
  ctx.lineTo(R + 4.5, R + 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Everything a power does the moment it is pressed. */
function applyPowerPart(part) {
  const { effect, amount } = part;

  if (effect === "heal") player.hp = Math.min(player.maxHp, player.hp + amount);

  if (effect === "refill") {
    for (const s of game.slots) {
      const w = weaponFor(s);
      s.mag = w.mag;
      s.reserve = w.reserve;
    }
    game.reloadTimer = 0;
  }

  if (effect === "points") bonus.points = Math.max(bonus.points, game.time + part.dur);

  if (effect === "decoy") {
    lure.x = player.pos.x;
    lure.z = player.pos.z;
    lure.until = game.time + part.dur;
  }

  // A shove, and a much heavier one that reaches further.
  if (effect === "shock" || effect === "blast") {
    const range = effect === "blast" ? 20 : 14;
    const shove = effect === "blast" ? 9 : 5;
    for (const z of [...zombies]) {
      if (z.dying > 0 || z.friend) continue;
      const dx = z.group.position.x - player.pos.x;
      const dz = z.group.position.z - player.pos.z;
      const d = Math.max(0.4, Math.hypot(dx, dz));
      if (d > range) continue;
      // through hitTaken, so a boss loses no more than its share to it (src/enemies.js)
      z.hp -= hitTaken(z, amount * (1 - d / range), null, null, false);
      z.flash = 1;
      z.group.position.x += (dx / d) * shove;
      z.group.position.z += (dz / d) * shove;
      spatter(z.group.position, new THREE.Vector3(0, 1, 0), effect === "blast" ? 10 : 6);
      if (z.hp <= 0) killZombie(z);
    }
    if (effect === "blast") sfx.explosion();
  }

  if (effect === "nuke") nukeTheMap();

  // the four only the twelve original Special OP heroes carry ("the twelve originals' moves");
  // the fourth, the Wisp Light, works for as long as it lasts, in updateOriginals
  if (effect === "gust") heroGust(amount);
  if (effect === "puppet") heroPuppet(part.dur);
  if (effect === "broadside") heroBroadside(amount);
}

/*
 * Everything on the map dies at once. Worth four hundred points and no more,
 * however many were standing — it buys you the room, not the score.
 */
function nukeTheMap() {
  let killed = 0;
  const before = game.points;
  for (const z of [...zombies]) {
    if (z.friend) continue;
    if (z.dying > 0 && !(z.kind === "reviver" && !z.finished)) continue;
    if (z.kind === "reviver") z.finished = true;
    killZombie(z);
    killed++;
  }
  game.points = before + NUKE_POINTS;
  ui.flash.style.opacity = "0.8";
  setTimeout(() => (ui.flash.style.opacity = "0"), 220);
  sfx.explosion();
  banner("NUKE", 1800);
  toast(`${killed} DOWN · +${NUKE_POINTS} POINTS`);
  syncHud();
}

/* ── Special OP abilities ────────────────────────────────────── */

/*
 * The eleven Special OP skins each carry a second power beside the E one:
 * always on, or pressed on Z. skins.js says who they are; everything they do
 * in a fight is here. The rest of the game only asks the few questions below
 * — how fast you move, how hard you hit, how much of a hit gets through, how
 * tall you stand — and never needs to know any skin by name.
 */
const heroKey = () => skinById(wallet.equipped).hero ?? null;
const isHero = (k) => heroKey() === k;
const heroAbility = () => skinById(wallet.equipped).ability ?? null;

const SING_RANGE = 12; // Grumpy Squid: how far the song carries
const SING_DPS = 3000;
// a clarinet's worth of notes, picked at random: it is not meant to be a tune
const SING_NOTES = [262, 294, 311, 349, 392, 415, 466, 523];
const ROLL_REACH = 2.2; // Cannonball: how close counts as rolled into

const hero = {
  rays: 0, // Money Crab: money rays left this round
  raysMax: 0,
  machineReadyAt: 0, // Tiny Genius: when the next machine can come out
  lastMachine: -1, // and which one came out last, so it is never the same twice running
  fixUntil: 0, // the Fix-It Station's half damage
  rollUsed: false, // Cannonball
  rollUntil: 0,
  rollSound: 0,
  saveUsed: false, // Space Squirrel
  flying: false,
  flyStart: 0,
  singing: false, // Grumpy Squid
  noteAt: 0,
  hasteUntil: 0, // Flame Head, after a fireball lands
  zAt: -1, // the last Z, so a ray cannot be held down
  rollView: null, // the view to go back to when the roll ends
  kitReadyAt: 0, // the kit powers: when Z works again,
  kitTimers: {}, // until when each timed move is running (several can be at once),
  kitVals: {}, // the numbers it was started with,
  kitSkin: null, // and for which skin — change skin and they stop
  gustUntil: 0, // Storm Kite's Gust (an E power): carried forward until then,
  gustDir: new THREE.Vector3(), // this way
};

// Tiny Genius's machines on the ground, and the rockets the Rocket Box has in the air
const machines = [];
const machineRockets = [];

const rollingActive = () => isHero("cannon") && game.time < hero.rollUntil;

/*
 * Every Special OP skin with a kit (src/kit-heroes.js — the eighty-nine, and
 * five of the hand-made eleven): kitOf() is it, kitIs() asks after its
 * always-on part, and kitOn()/kitVal() whether one of its timed moves is
 * running and with what numbers.
 */
const kitOf = () => skinById(wallet.equipped).kit ?? null;
const kitPass = () => kitOf()?.passive ?? null;
const kitIs = (kind) => kitPass()?.kind === kind;
const kitOn = (kind) => hero.kitSkin === wallet.equipped && (hero.kitTimers[kind] ?? 0) > game.time;
const kitVal = (kind) => hero.kitVals[kind];

/** How much faster or slower than normal you move. Singing, not at all. */
function heroSpeed() {
  const k = heroKey();
  if (hero.singing && k === "squid") return 0;
  let m = 1;
  if (k === "blur") m *= 3;
  if (rollingActive()) m *= 2.2;
  if (game.time < hero.hasteUntil) m *= 2;
  if (kitIs("speed")) m *= kitPass().s;
  if (kitOn("dash")) m *= kitVal("dash").s;
  if (kitOn("rage")) m *= kitVal("rage").s;
  if (kitOn("giant")) m *= 1.25;
  return m;
}

/** How much harder every hit you land is: Quad Brawler, always; a kit's strength, its giant, its rage. */
function heroDamage() {
  let m = isHero("quad") ? 1.5 : 1;
  if (kitIs("strong")) m *= kitPass().d;
  if (kitOn("giant")) m *= kitVal("giant").d;
  if (kitOn("rage")) m *= kitVal("rage").d;
  return m;
}

/** How much of a hit gets through: Squishy Sponge always, beside a Fix-It Station for its 12 seconds, and the kits. */
function heroTaken() {
  let m = (isHero("sponge") ? 0.5 : 1) * (game.time < hero.fixUntil ? 0.5 : 1);
  if (kitIs("tough")) m *= 1 - kitPass().pct / 100;
  if (kitOn("giant")) m *= 0.5;
  if (kitOn("heal")) m *= 1 - kitVal("heal").pct / 100;
  return m;
}

/** Nothing gets through at all: rolling, up in the air on a Rocket Rescue, charging, shielded or spinning. */
const heroUntouchable = () => rollingActive() || hero.flying || kitOn("dash") || kitOn("shield") || kitOn("spin");

/** How tall you stand, against normal: a giant stands half as tall again. */
const heroHeight = () => (kitOn("giant") ? 1.55 : 1);

/*
 * The knife. On its own it takes exactly N hits on wave N. Claw Tiger's claw
 * hits fifty times as hard — one hit all the way to wave 50, and only two by
 * wave 100, where it used to fall off a cliff to fifty-one hits at wave 51.
 * Quad Brawler cuts with two; a kit's knife by its own number.
 */
const CLAW_KNIFE = 50;
function knifeDamage(z) {
  const k = isHero("claw") ? CLAW_KNIFE : isHero("quad") ? 2 : kitIs("knife") ? kitPass().k : 1;
  return (z.maxHp / game.wave) * k;
}

function resetHero() {
  if (hero.rollView != null) view.mode = hero.rollView;
  hero.rollView = null;
  if (rollBall) rollBall.visible = false;
  Object.assign(hero, {
    rays: 0, raysMax: 0, machineReadyAt: 0, lastMachine: -1, fixUntil: 0, rollUsed: false, rollUntil: 0, rollReadyAt: 0,
    saveUsed: false, flying: false, singing: false, hasteUntil: 0, zAt: -1,
    kitReadyAt: 0, kitTimers: {}, kitVals: {}, kitSkin: null, gustUntil: 0,
  });
  clearMachines();
  clearKit();
  dismissFriends(true);
  for (const n of notes.splice(0)) {
    scene.remove(n.s);
    n.s.material.dispose();
  }
}

/** A new round: the once-a-round powers come back, and the Money Crab is paid its rays. */
function heroNewRound(count) {
  hero.raysMax = Math.max(1, count);
  hero.rays = hero.raysMax;
  hero.rollUsed = false;
  hero.saveUsed = false;
}

function refuse(msg) {
  toast(msg);
  sfx.dryFire();
}

/** Z. Only the skins whose power is pressed answer it; the always-on ones ignore it. */
function heroZ() {
  if (!game.running || game.over || !player.alive) return;
  const ab = heroAbility();
  if (!ab?.z) return;
  // one press, one shot: the key's own repeat never gets this far, and a
  // finger drumming on the touch button cannot outrun this either
  if (game.time - hero.zAt < 0.18) return;
  hero.zAt = game.time;
  tut?.note("ability");
  emit("ability");

  const k = heroKey();
  if (k === "starfish") heroRay("icecream");
  else if (k === "crab") {
    if (hero.rays <= 0) return refuse("NO MONEY RAYS LEFT THIS ROUND");
    hero.rays--;
    heroRay("money");
  } else if (k === "flame") throwFireball();
  else if (k === "squid") {
    hero.singing = !hero.singing;
    // he plants his feet to sing: no walking, no jumping, until Z again
    toast(hero.singing ? "SINGING — YOU CANNOT MOVE" : "STOPPED SINGING");
  } else if (k === "tiny") {
    const wait = Math.ceil(hero.machineReadyAt - game.time);
    if (wait > 0) return refuse(`NEXT MACHINE IN ${wait}s`);
    pullMachine();
  } else if (k === "cannon") {
    const wait = Math.ceil((hero.rollReadyAt ?? 0) - game.time);
    if (wait > 0) return refuse(`READY AGAIN IN ${wait}s`);
    hero.rollReadyAt = game.time + 25;
    hero.rollUntil = game.time + 15;
    // out of your own eyes for the roll, so you can see the ball you have become
    hero.rollView = view.mode;
    view.mode = 1;
    banner("ROLL OUT", 1400);
  } else if (kitOf()?.z?.length) {
    // every other Special OP skin: its kit's moves, all at once
    const wait = Math.ceil(hero.kitReadyAt - game.time);
    if (wait > 0) return refuse(`READY AGAIN IN ${wait}s`);
    kitZ(kitOf());
  }
  updateHeroHud();
}

/* ── rays: ice cream and money ── */

const beams = [];
// a tube one unit long down the z axis, so lookAt aims it and scale.z is its length
const BEAM_GEO = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2);

/** A beam of light from `from` to `to` that fades over a third of a second. */
function beam(from, to, colour, width) {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colour).multiplyScalar(3),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const m = new THREE.Mesh(BEAM_GEO, mat);
  m.position.copy(from).lerp(to, 0.5);
  m.scale.set(width, width, Math.max(0.1, from.distanceTo(to)));
  m.lookAt(to);
  m.raycast = () => {};
  scene.add(m);
  beams.push({ m, life: 0.35, max: 0.35, width });
}

function updateBeams(dt) {
  for (let i = beams.length - 1; i >= 0; i--) {
    const b = beams[i];
    b.life -= dt;
    const k = Math.max(0, b.life / b.max);
    b.m.material.opacity = 0.9 * k;
    b.m.scale.x = b.m.scale.y = b.width * (0.35 + 0.65 * k);
    if (b.life <= 0) {
      scene.remove(b.m);
      b.m.material.dispose();
      beams.splice(i, 1);
    }
  }
}

/*
 * Straight down the crosshair to the first zombie or wall. The ice cream ray
 * goes off there exactly the way an Arc Repeater bolt does — its damage, its
 * blast and its kill-anything-until-wave-15 — so "as hard as the Arc
 * Repeater" is read off that gun rather than copied, and stays true if the
 * gun is ever retuned. The money ray turns whatever it hits.
 */
function heroRay(kind) {
  camera.getWorldDirection(camDir);
  raycaster.set(camera.position, camDir);
  const zHit = raycaster.intersectObjects(hitboxes, false)[0];
  const wHit = raycaster.intersectObjects(blockers, false)[0];
  const zd = zHit?.distance ?? Infinity;
  const wd = wHit?.distance ?? Infinity;
  const end = zd < wd ? zHit.point.clone() : wHit ? wHit.point.clone() : camera.position.clone().addScaledVector(camDir, 90);
  const from = camera.position.clone().addScaledVector(camDir, 0.7);
  from.y -= 0.16;
  const z = zd < wd ? zHit.object.userData.zombie : null;

  if (kind === "icecream") {
    beam(from, end, 0xffb7d5, 0.16);
    sfx.hero("icecream");
    const ar = weaponById("raygun2");
    explode(end, ar.projectile.radius * 2, ar.projectile.damage * 5, ar.oneShotUntil, 0xffd2e8, { quiet: true, power: true });
  } else {
    beam(from, end, 0xffd23a, 0.12);
    sfx.hero("money");
    if (z && !(z.dying > 0) && !z.friend) makeFriend(z);
    else toast(`MISSED · ${hero.rays} MONEY RAYS LEFT`);
  }
}

/* ── friends: what the money ray makes ── */

/*
 * A friend stays a zombie — same body, same list — with `friend` set. That
 * one flag takes it out of everything that treats zombies as the enemy:
 * stillFighting() says it is not, so the wave can end without killing it; its
 * hit boxes are gone, so your bullets pass through; and every blast, shove
 * and nuke skips it. It glows gold, hunts the nearest enemy and hits it for a
 * third of its health a blow, and goes home when the round ends.
 */
function makeFriend(z) {
  // a wave's boss will not be turned (src/enemies.js)
  if (z.waveBoss) return toast("THE BOSS CANNOT BE TURNED");
  z.friend = true;
  z.hp = z.maxHp;
  z.para = 0;
  z.stun = 0;
  z.climbing = false;
  z.leapT = 0;
  z.attackCd = 0.3;
  unregisterZombie(z);
  sfx.hero("friend");
  fx.explosion(new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1.1, z.group.position.z), 1.6, 0xffd23a);
  toast(`A ZOMBIE JOINED YOU · ${hero.rays} MONEY RAYS LEFT`);
  syncHud();
}

function updateFriend(z, dt) {
  const g = z.group;
  let foe = null;
  let best = 70 * 70;
  for (const o of zombies) {
    if (o === z || o.friend || o.dying > 0 || o.rising > 0) continue;
    const dx = o.group.position.x - g.position.x;
    const dz = o.group.position.z - g.position.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      foe = o;
    }
  }
  // nothing to fight: it stays at your side
  const tx = foe ? foe.group.position.x : player.pos.x;
  const tz = foe ? foe.group.position.z : player.pos.z;
  const dx = tx - g.position.x;
  const dz = tz - g.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const reach = foe ? 1.4 : 3;
  const speed = Math.max(z.speed, 3.4);
  let moving = false;
  if (d > reach) {
    g.position.x += (dx / d) * speed * dt;
    g.position.z += (dz / d) * speed * dt;
    moving = true;
  } else if (foe) {
    z.attackCd -= dt;
    if (z.attackCd <= 0) {
      z.attackCd = 0.75;
      z.attackT = 0;
      const at = new THREE.Vector3(foe.group.position.x, (foe.y ?? 0) + 1.2, foe.group.position.z);
      damageZombie(foe, Math.max(60, foe.maxHp), false, new THREE.Vector3(dx / d, 0.3, dz / d), at, true);
    }
  }
  pushOut(g.position, z.radius, z.y);
  g.position.x = THREE.MathUtils.clamp(g.position.x, -HALF + 1, HALF - 1);
  g.position.z = THREE.MathUtils.clamp(g.position.z, -HALF + 1, HALF - 1);

  z.vy -= GRAVITY * dt;
  z.y += z.vy * dt;
  const floor = groundHeightAt(g.position, z.radius, z.y);
  if (z.y <= floor) {
    z.y = floor;
    z.vy = 0;
    z.grounded = true;
  } else z.grounded = false;
  g.position.y = z.y;
  g.rotation.y = Math.atan2(dx, dz);

  z.phase += dt * speed * 1.9;
  if (z.attackT >= 0) z.attackT += dt;
  const swingAt = z.attackT >= 0 && z.attackT < 0.65 ? z.attackT / 0.65 : -1;
  if (swingAt < 0) z.attackT = -1;
  poseZombie(
    z.rig,
    { mode: !z.grounded ? "air" : moving ? (z.crawler ? "walk" : "run") : "stand", phase: z.phase, kind: z.kind, crawler: z.crawler, attack: swingAt, flinch: 0 },
    z.persona,
    game.time,
  );
  // gold, so yours read apart from theirs at a glance
  z.rig.uniforms.uShock.value.setRGB(1, 0.72, 0.12).multiplyScalar(0.55 + 0.25 * Math.sin(game.time * 4 + z.phase));
  if (z.flash > 0) {
    z.flash = Math.max(0, z.flash - dt * 5);
    z.rig.uniforms.uFlash.value = z.flash;
  }
  if (z.rig.blob) z.rig.blob.visible = z.grounded;
}

/** How near a friend has to be, and nearer than you, for the horde to turn on it. */
const FRIEND_AGGRO = 14;

/** A friend clawed by the horde. It dies like any zombie, and is not yours to score. */
function hurtFriend(f, amount) {
  if (f.dying > 0) return;
  f.hp -= amount;
  f.flash = 1;
  spatter(f.group.position, new THREE.Vector3(0, 1, 0), 6);
  if (f.hp <= 0) {
    f.dying = 0.001;
    f.attackT = -1;
    toast("YOUR ZOMBIE FRIEND WAS KILLED");
  }
}

/** Send every friend home. Returns how many there were. */
function dismissFriends(silent = false) {
  let n = 0;
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (!z.friend) continue;
    n++;
    if (!silent) fx.explosion(new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1, z.group.position.z), 1.4, 0xffd23a);
    removeZombie(z, i);
  }
  return n;
}

/* ── the fireball ── */

const FIREBALL_GEO = new THREE.SphereGeometry(0.3, 14, 10);

/*
 * Thrown like an Arc Repeater bolt and bursting like one — the same damage,
 * blast and wave-15 rule, read off the gun — in fire. Where it lands is
 * finished in updateProjectiles, which hands back what it hit.
 */
function throwFireball() {
  camera.getWorldDirection(camDir);
  const ar = weaponById("raygun2");
  const mesh = new THREE.Mesh(FIREBALL_GEO, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a1a).multiplyScalar(4) }));
  mesh.position.copy(camera.position).addScaledVector(camDir, 0.9);
  mesh.position.y -= 0.12;
  scene.add(mesh);
  projectiles.push({
    mesh,
    vel: camDir.clone().multiplyScalar(40),
    gravity: 0,
    radius: ar.projectile.radius * 2,
    damage: ar.projectile.damage * 5,
    oneShotUntil: ar.oneShotUntil,
    colour: 0xff7a1a,
    life: 4,
    fireball: true,
    power: true,
  });
  sfx.hero("fireball");
}

/** The fireball found something: you speed up, everything it caught slows down. */
function fireballLanded(hit) {
  if (!hit.length) return;
  hero.hasteUntil = game.time + 10;
  for (const z of hit) z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + 10);
  toast("FIRE BOOST — RUNNING TWICE AS FAST");
}

/* ── Grumpy Squid's song ── */

const notes = [];
let noteMat = null;
let singRing = null;

function noteMaterial() {
  if (noteMat) return noteMat;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  x.font = "bold 54px serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#fff";
  x.fillText("♪", 32, 34);
  noteMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: 0x9ff5e0, transparent: true, depthWrite: false, fog: false });
  return noteMat;
}

function spawnNote() {
  const s = new THREE.Sprite(noteMaterial().clone());
  const a = Math.random() * Math.PI * 2;
  const r = 1.2 + Math.random() * (SING_RANGE - 2);
  s.position.set(player.pos.x + Math.cos(a) * r, player.pos.y + 0.6 + Math.random() * 1.2, player.pos.z + Math.sin(a) * r);
  s.scale.setScalar(0.55);
  scene.add(s);
  notes.push({ s, life: 1.6 });
}

function updateNotes(dt) {
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    n.life -= dt;
    n.s.position.y += dt * 0.9;
    n.s.material.opacity = Math.min(1, n.life / 0.6);
    if (n.life <= 0) {
      scene.remove(n.s);
      n.s.material.dispose();
      notes.splice(i, 1);
    }
  }
}

/** The edge of the song on the ground, so you can see what is in range. */
function showSingRing(on) {
  if (!singRing && on) {
    singRing = new THREE.Mesh(
      new THREE.RingGeometry(SING_RANGE - 0.18, SING_RANGE, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x5fe8c8, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    singRing.raycast = () => {};
    scene.add(singRing);
  }
  if (!singRing) return;
  singRing.visible = on;
  if (on) singRing.position.set(player.pos.x, player.pos.y + 0.06, player.pos.z);
}

/** Damage that skips the blood and the sound: for the song, which lands many times a second. */
function hurtQuietly(z, amount) {
  if (z.dying > 0 || z.friend) return;
  // a boss loses no more than its share to one blow, nor to a hero's powers in a while (src/enemies.js)
  z.hp -= powerTaken(z, hitTaken(z, amount * (hasPerk("dtap") ? 2 : 1) * (powerActive("damage") ? powerAmount("damage") : 1) * heroDamage(), null, null, false));
  z.flash = Math.max(z.flash, 0.35);
  if (z.hp <= 0) killZombie(z);
}

/* ── Space Squirrel ── */

function rocketRescue() {
  hero.flying = true;
  hero.flyStart = game.time;
  player.vy = 24;
  player.grounded = false;
  sfx.hero("rocket");
  banner("ROCKET RESCUE", 1400);
  fx.explosion(new THREE.Vector3(player.pos.x, player.pos.y + 0.2, player.pos.z), 2, 0xffa040);
}

/* ── Tiny Genius: the random machine ──
 *
 * Z reaches into nowhere and sets a machine down in front of him — one of
 * five, picked at random, and never the same one twice running. Each is a
 * small thing on the ground that does one job and then folds itself away:
 *
 *   Laser Turret    zaps the nearest zombie it can see, three times a second, for 15s
 *   Ice Box         freezes every zombie within 18 m solid while it runs, 8s
 *   Zombie Magnet   the whole horde walks to it instead of you, then it blows (8 m, deadly), 10s
 *   Rocket Box      eight homing rockets, one at each of the nearest zombies
 *   Fix-It Station  full health and full ammo now, then half damage and healing for 12s
 *
 * Everything is measured against what a plain walker can take on this wave,
 * so a machine is as good on wave 40 as on wave 4. The next one is ready
 * twenty seconds after the last came out.
 */
const MACHINE_COOLDOWN = 8;
const ICE_REACH = 18;
const MAGNET_BLAST = 8;
const ROCKET_COUNT = 8;

/** What a plain walker can take this wave. */
const plainHp = () => ZOMBIE_TYPES.walker.hp * waveHealth(game.wave) * (game.diff?.health ?? 1);

/** The enemies within reach of a spot, nearest first. */
function enemiesNear(pos, reach) {
  const out = [];
  for (const z of zombies) {
    if (z.friend || z.dying > 0 || z.rising > 0) continue;
    const d = Math.hypot(z.group.position.x - pos.x, z.group.position.z - pos.z);
    if (d <= reach && Math.abs((z.y ?? 0) - pos.y) < 6) out.push({ z, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

/* the parts every machine is made of */
const mPart = (g, geo, mat, x, y, z) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  g.add(m);
  return m;
};
const mGlow = (c, k = 2.2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k, roughness: 0.4 });
const mMetal = () => new THREE.MeshStandardMaterial({ color: 0x3c424a, roughness: 0.42, metalness: 0.75 });
const mDark = () => new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.6, metalness: 0.4 });

/** The squat steel base they all stand on, banded in the machine's colour. */
function machineBase(colour) {
  const g = new THREE.Group();
  mPart(g, new THREE.BoxGeometry(0.8, 0.34, 0.8), mMetal(), 0, 0.17, 0);
  mPart(g, new THREE.BoxGeometry(0.83, 0.06, 0.83), mGlow(colour, 1.6), 0, 0.27, 0);
  return g;
}

/** A flat ring on the ground, for a reach you should be able to see. */
function machineRing(g, colour, radius) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  ring.position.y = 0.05;
  ring.scale.setScalar(radius);
  ring.raycast = () => {};
  g.add(ring);
  return ring;
}

const MACHINES = [
  {
    id: "turret",
    name: "Laser Turret",
    colour: 0xff3b30,
    life: 15,
    build(g, m) {
      mPart(g, new THREE.CylinderGeometry(0.08, 0.1, 0.5, 12), mMetal(), 0, 0.58, 0);
      const head = new THREE.Group();
      head.position.y = 0.92;
      mPart(head, new THREE.BoxGeometry(0.42, 0.26, 0.36), mDark(), 0, 0, 0);
      mPart(head, new THREE.CylinderGeometry(0.05, 0.05, 0.5, 10).rotateX(Math.PI / 2), mMetal(), 0, 0.02, 0.34);
      m.tip = mPart(head, new THREE.SphereGeometry(0.065, 12, 8), mGlow(0xff3b30, 3), 0, 0.02, 0.6);
      g.add(head);
      m.head = head;
      m.cd = 0.4;
    },
    update(m, dt) {
      m.cd -= dt;
      if (m.cd > 0) return;
      const at = m.group.position;
      const from = m.tip.getWorldPosition(new THREE.Vector3());
      // the nearest one it can actually see
      for (const { z, d } of enemiesNear(at, 30)) {
        const to = new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1.2, z.group.position.z);
        const dir = to.clone().sub(from);
        const len = dir.length();
        raycaster.set(from, dir.normalize());
        raycaster.far = len;
        const blocked = raycaster.intersectObjects(blockers, false).length > 0;
        raycaster.far = 180;
        if (blocked && d > 2) continue;
        m.head.rotation.y = Math.atan2(to.x - at.x, to.z - at.z);
        beam(from, to, 0xff3b30, 0.05);
        sfx.hero("zap");
        spatter(to, dir, 3);
        hurtQuietly(z, plainHp() * 0.45);
        m.cd = 0.32;
        return;
      }
      m.cd = 0.2; // nothing in sight: look again shortly
    },
  },
  {
    id: "ice",
    name: "Ice Box",
    colour: 0x7fdcff,
    life: 8,
    build(g, m) {
      mPart(
        g,
        new THREE.BoxGeometry(0.62, 0.62, 0.62),
        new THREE.MeshStandardMaterial({ color: 0xbfeeff, emissive: 0x4fb8ff, emissiveIntensity: 0.7, roughness: 0.15, transparent: true, opacity: 0.82 }),
        0, 0.66, 0,
      );
      m.crystal = mPart(g, new THREE.OctahedronGeometry(0.15), mGlow(0x9fe8ff, 2.6), 0, 1.16, 0);
      m.ring = machineRing(g, 0x7fdcff, 0.1);
      sfx.hero("freeze");
    },
    update(m) {
      m.crystal.rotation.y += 0.05;
      // the cold rolls out to its edge in half a second and holds there
      const reach = Math.min(1, m.t / 0.5) * ICE_REACH;
      m.ring.scale.setScalar(Math.max(0.1, reach));
      m.ring.material.opacity = 0.35 + 0.15 * Math.sin(m.t * 5);
      // and anything inside it is iced until the box goes, newcomers too
      for (const { z } of enemiesNear(m.group.position, reach)) z.frozenUntil = Math.max(z.frozenUntil ?? 0, m.endAt);
    },
  },
  {
    id: "magnet",
    name: "Zombie Magnet",
    colour: 0xff4d4d,
    life: 10,
    // thrown out ahead, not set at his feet: the whole point is that they crowd round it and not him
    reach: 9,
    build(g, m) {
      const u = mPart(g, new THREE.TorusGeometry(0.3, 0.09, 10, 24, Math.PI), new THREE.MeshStandardMaterial({ color: 0xd8242b, roughness: 0.35, metalness: 0.3 }), 0, 0.92, 0);
      u.rotation.z = Math.PI; // a U, open at the top
      for (const s of [-1, 1]) mPart(g, new THREE.CylinderGeometry(0.09, 0.09, 0.2, 12), mMetal(), 0.3 * s, 1.02, 0);
      m.lamp = mPart(g, new THREE.SphereGeometry(0.07, 12, 8), mGlow(0xff2a2a, 3), 0, 0.42, 0.4);
      m.ring = machineRing(g, 0xff4d4d, MAGNET_BLAST);
      m.beepAt = 0;
    },
    update(m) {
      // the horde comes for this instead of you
      lure.x = m.group.position.x;
      lure.z = m.group.position.z;
      lure.until = Math.max(lure.until, m.endAt);
      m.ownLure = true;
      // beeping faster and faster as it gets ready to go off
      const left = m.endAt - game.time;
      if (game.time >= m.beepAt) {
        m.beepAt = game.time + Math.max(0.12, Math.min(0.8, left * 0.09));
        sfx.hero("beep");
        m.lamp.visible = true;
      } else if (game.time > m.beepAt - 0.06) m.lamp.visible = false;
      m.ring.material.opacity = 0.3 + 0.3 * Math.abs(Math.sin(m.t * (2 + (10 - left) * 0.8)));
    },
    end(m) {
      if (m.ownLure && lure.until <= m.endAt + 0.01) lure.until = 0;
      // everything it pulled in is right on top of it: nothing in the blast gets up
      explode(new THREE.Vector3(m.group.position.x, m.group.position.y + 0.6, m.group.position.z), MAGNET_BLAST, 0, Infinity, 0xff5a3a, { power: true });
      banner("BOOM", 900);
    },
  },
  {
    id: "rockets",
    name: "Rocket Box",
    colour: 0xffa63a,
    life: 4,
    build(g, m) {
      const rack = new THREE.Group();
      rack.position.y = 0.55;
      rack.rotation.x = -0.35;
      mPart(rack, new THREE.BoxGeometry(0.7, 0.3, 0.6), mDark(), 0, 0, 0);
      m.noses = [];
      for (let i = 0; i < ROCKET_COUNT; i++) {
        const x = -0.24 + (i % 4) * 0.16;
        const z = i < 4 ? -0.12 : 0.12;
        mPart(rack, new THREE.CylinderGeometry(0.065, 0.065, 0.12, 10), mMetal(), x, 0.2, z);
        m.noses.push(mPart(rack, new THREE.SphereGeometry(0.05, 10, 8), mGlow(0xffa63a, 2.4), x, 0.27, z));
      }
      g.add(rack);
      m.fired = 0;
      m.nextAt = game.time + 0.45;
    },
    update(m) {
      if (m.fired >= ROCKET_COUNT || game.time < m.nextAt) return;
      m.nextAt = game.time + 0.28;
      const nose = m.noses[m.fired];
      const from = nose.getWorldPosition(new THREE.Vector3());
      nose.visible = false;
      // one rocket to each of the nearest, round again if there are fewer than eight
      const near = enemiesNear(m.group.position, 45);
      const target = near.length ? near[m.fired % near.length].z : null;
      m.fired++;
      // with nothing to hunt they fly the way the box faces, which is away from him
      launchMachineRocket(from, target, m.group.rotation.y + Math.PI);
    },
  },
  {
    id: "fixit",
    name: "Fix-It Station",
    colour: 0x4dff88,
    life: 12,
    build(g, m) {
      mPart(g, new THREE.CylinderGeometry(0.06, 0.07, 0.9, 10), mMetal(), 0, 0.78, 0);
      const cross = new THREE.Group();
      cross.position.y = 1.36;
      const green = mGlow(0x4dff88, 2.6);
      mPart(cross, new THREE.BoxGeometry(0.38, 0.12, 0.08), green, 0, 0, 0);
      mPart(cross, new THREE.BoxGeometry(0.12, 0.38, 0.08), green, 0, 0, 0);
      g.add(cross);
      m.cross = cross;
      m.ring = machineRing(g, 0x4dff88, 1.4);
      // the fix is the moment it lands: everything topped up
      player.hp = player.maxHp;
      for (const s of game.slots) {
        const w = weaponFor(s);
        if (w.melee || w.infinite) continue;
        s.mag = w.mag;
        s.reserve = Math.max(s.reserve, w.reserve);
      }
      hero.fixUntil = game.time + 12;
      sfx.hero("heal");
      syncHud();
    },
    update(m, dt) {
      m.cross.rotation.y += dt * 2.5;
      m.ring.scale.setScalar(1.4 + 0.25 * Math.sin(m.t * 4));
      // and it keeps you mending while it stands
      if (player.alive) player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.06 * dt);
    },
  },
];

/** Z: a machine comes out — any of the five but the one that came out last. */
function pullMachine() {
  let i = Math.floor(Math.random() * MACHINES.length);
  if (i === hero.lastMachine) i = (i + 1 + Math.floor(Math.random() * (MACHINES.length - 1))) % MACHINES.length;
  hero.lastMachine = i;
  hero.machineReadyAt = game.time + MACHINE_COOLDOWN;
  placeMachine(MACHINES[i]);
}

/** Set one machine down in front of you — Tiny Genius's random one, or a skin's own. */
function placeMachine(def, towards = null, reachOver = null) {

  // set down on the ground in front of him — a couple of steps, or further for the
  // magnet — and never through a wall or inside one
  camera.getWorldDirection(camDir);
  const flat = Math.hypot(camDir.x, camDir.z) || 1;
  const ahead = towards ? towards.clone().setY(0).normalize() : new THREE.Vector3(camDir.x / flat, 0, camDir.z / flat);
  let reach = reachOver ?? def.reach ?? 1.8;
  raycaster.set(new THREE.Vector3(player.pos.x, player.pos.y + 0.9, player.pos.z), ahead);
  raycaster.far = reach + 0.8;
  const wallHit = raycaster.intersectObjects(blockers, false)[0];
  raycaster.far = 180;
  if (wallHit) reach = Math.max(1.2, Math.min(reach, wallHit.distance - 0.8));
  const want = new THREE.Vector3(player.pos.x + ahead.x * reach, player.pos.y, player.pos.z + ahead.z * reach);
  const at = pushOutCopy(want, 0.45, player.pos.y);
  at.y = groundHeightAt(at, 0.4, player.pos.y + 0.5);

  const group = machineBase(def.colour);
  group.position.copy(at);
  group.rotation.y = Math.atan2(ahead.x, ahead.z) + Math.PI; // facing him
  group.scale.setScalar(0.01);
  const m = { def, group, t: 0, endAt: game.time + def.life, ending: false, gone: 0 };
  def.build(group, m);
  // bullets, rays and the crosshair go straight through it
  group.traverse((o) => {
    if (o.isMesh) o.raycast = () => {};
  });
  scene.add(group);
  machines.push(m);

  sfx.hero("machine");
  banner(def.name.toUpperCase(), 1300);
  fx.explosion(new THREE.Vector3(at.x, at.y + 0.5, at.z), 1.2, def.colour);
}

function launchMachineRocket(from, target, facing) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.32, 8).rotateX(Math.PI / 2), mGlow(0xffa63a, 3));
  mesh.position.copy(from);
  mesh.raycast = () => {};
  scene.add(mesh);
  /*
   * Out on a low arc toward its own zombie, a little apart from the others.
   * Not straight up: they went up first once, and under a roof, a porch or
   * a tree every one of them burst on the ceiling right over the box.
   */
  const dir = target
    ? new THREE.Vector3(target.group.position.x - from.x, 0, target.group.position.z - from.z)
    : new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
  dir.normalize();
  machineRockets.push({
    mesh,
    target,
    vel: dir.multiplyScalar(13).add(new THREE.Vector3((Math.random() - 0.5) * 3, 3.2, (Math.random() - 0.5) * 3)),
    life: 3.2,
  });
  sfx.hero("launch");
}

function machineRocketBoom(r) {
  const at = r.mesh.position.clone();
  // the one it was sent for does not get up; the ones beside it get the blast
  if (r.target && !(r.target.dying > 0) && r.target.group.position.distanceTo(at) < 2.5) hurtQuietly(r.target, r.target.maxHp * 2);
  explode(at, 3.2, plainHp() * 2.2, 0, 0xffa040, { power: true });
  scene.remove(r.mesh);
  r.mesh.geometry.dispose();
  r.mesh.material.dispose();
}

const _rocketWant = new THREE.Vector3();
function updateMachineRockets(dt) {
  for (let i = machineRockets.length - 1; i >= 0; i--) {
    const r = machineRockets[i];
    r.life -= dt;
    const t = r.target;
    if (t && !(t.dying > 0)) {
      _rocketWant.set(t.group.position.x, (t.y ?? 0) + 1.1, t.group.position.z).sub(r.mesh.position);
      const d = _rocketWant.length();
      if (d < 0.8) {
        machineRocketBoom(r);
        machineRockets.splice(i, 1);
        continue;
      }
      // homing, and harder once it is clear of the box
      r.vel.lerp(_rocketWant.multiplyScalar(26 / d), 1 - Math.exp(-dt * (r.life < 3 ? 6 : 2.5)));
    } else {
      r.target = null; // its zombie went: carry on and burst where it ends up
      r.vel.y -= 6 * dt;
    }
    // a wall in the way is where it bursts, the same test a rocket from a launcher makes
    const step = r.vel.length() * dt;
    raycaster.set(r.mesh.position, _rocketWant.copy(r.vel).normalize());
    raycaster.far = step + 0.3;
    const wall = raycaster.intersectObjects(blockers, false)[0];
    raycaster.far = 180;
    if (wall) r.mesh.position.copy(wall.point);
    else r.mesh.position.addScaledVector(r.vel, dt);
    r.mesh.lookAt(r.mesh.position.clone().add(r.vel));
    if (wall || r.life <= 0 || r.mesh.position.y < groundHeightAt(r.mesh.position, 0.1, r.mesh.position.y + 0.3) + 0.05) {
      machineRocketBoom(r);
      machineRockets.splice(i, 1);
    }
  }
}

function disposeMachine(m) {
  scene.remove(m.group);
  m.group.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    o.material.dispose();
  });
}

function updateMachines(dt) {
  updateMachineRockets(dt);
  for (let i = machines.length - 1; i >= 0; i--) {
    const m = machines[i];
    m.t += dt;
    if (!m.ending) {
      // pops up out of nowhere, with a little overshoot
      const k = Math.min(1, m.t / 0.28);
      m.group.scale.setScalar(Math.max(0.01, k < 1 ? k * (1.25 - 0.25 * k) * 1.05 : 1));
      m.def.update?.(m, dt);
      if (game.time >= m.endAt) {
        m.ending = true;
        m.def.end?.(m);
      }
    } else {
      // and folds itself away
      m.gone += dt;
      m.group.scale.setScalar(Math.max(0.01, 1 - m.gone / 0.3));
      if (m.gone >= 0.3) {
        disposeMachine(m);
        machines.splice(i, 1);
      }
    }
  }
}

/** Everything put away at once: a new game, a new skin, the lobby. */
function clearMachines() {
  for (const m of machines.splice(0)) {
    if (m.ownLure) lure.until = 0;
    disposeMachine(m);
  }
  for (const r of machineRockets.splice(0)) {
    scene.remove(r.mesh);
    r.mesh.geometry.dispose();
    r.mesh.material.dispose();
  }
}

/* ── the kit powers ──
 *
 * What a Special OP skin's Z does (src/kit-heroes.js has, for each, the list
 * of moves one press sets off together, with their numbers). Every move is a
 * few lines on top of things the game already does: blasts and beams, the
 * friends the Money Crab makes, Tiny Genius's machines and rockets, the Ice
 * Box's freeze, the zombies' own falling. Damage is in plain zombies' health
 * (plainHp), so a power keeps up with the waves; enemiesNear and hurtQuietly
 * skip friends, so nothing here hurts your own side.
 *
 * The moves that last — a shield, a rage, a storm — run side by side, each on
 * its own timer (hero.kitTimers), so "a shield AND berserk" is both at once.
 */
const kitFx = []; // rings on the ground, fading out
const meteors = [];
const kitZones = []; // pools of fire, goo and gas, burning what stands in them
const kitQueue = []; // moves that land a moment later: the next shock wave, a slam
const kitBoulders = [];
const kitHoles = []; // black holes and webs
let kitBubble = null;
let kitVolley = null; // rockets still to go
let kitAuraAt = 0;
let kitSpinAt = 0;
let kitStormAt = 0;
// and the kinds the twelve originals brought (src/original-heroes.js; done further down, "the twelve originals' moves")
const kitLobs = []; // pots in the air
const kitClocks = []; // stopped clocks on the ground
const kitWisps = []; // ghost lights, hunting
const kitTrail = []; // the pieces of a wall of light
const kitSwarms = []; // clouds of bees
const kitWinds = []; // whirlwinds
const kitSpikes = []; // crystal spikes up out of the ground
const kitTangles = []; // zombies on strings
const kitAnchors = []; // anchors falling, landed, hauled back up
const kitPuppets = []; // the Puppet E power's zombie, on strings from the sky
let kitTrailFrom = null; // where the wall of light was last laid to
let kitTrailColour = 0xffffff;
let kitTrailAt = 0;
let wispPowerAt = 0;
let wispRing = null;

const chestAt = () => new THREE.Vector3(player.pos.x, player.pos.y + 1.2 * heroHeight(), player.pos.z);
const feetAt = () => new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z);
const kitHit = (z, times) => hurtQuietly(z, plainHp() * times);
const glowMat = (colour, opacity = 0.8) =>
  new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });

/** A ring that rolls out to `radius` on the ground and fades: how far a move reached. */
function kitRing(at, radius, colour, life = 0.6) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2), glowMat(colour));
  ring.position.set(at.x, at.y + 0.08, at.z);
  ring.raycast = () => {};
  ring.scale.setScalar(0.1);
  scene.add(ring);
  kitFx.push({ mesh: ring, life, max: life, radius });
}

const dispose = (o) => {
  scene.remove(o);
  o.traverse((m) => {
    if (!m.isMesh) return;
    m.geometry.dispose();
    m.material.dispose();
  });
};

/** One press of Z: every move on the kit's list, at once. */
function kitZ(kit) {
  if (!kit?.z?.length) return;
  hero.kitReadyAt = game.time + kit.cd;
  if (hero.kitSkin !== wallet.equipped) {
    hero.kitTimers = {};
    hero.kitVals = {};
  }
  hero.kitSkin = wallet.equipped;
  const colour = kit.color ?? skinById(wallet.equipped).accent ?? 0xffffff;
  for (const step of kit.z) kitStep(step, colour);
  banner(kit.name.toUpperCase(), 1200);
  updateHeroHud();
}

/** A move that lasts: its timer, and the numbers it was started with. */
function kitTimed(s) {
  hero.kitTimers[s.k] = game.time + s.t;
  hero.kitVals[s.k] = s;
}

function novaAt(at, r, m, colour) {
  for (const { z } of enemiesNear(at, r)) kitHit(z, m);
  fx.explosion(new THREE.Vector3(at.x, at.y + 1.2, at.z), Math.min(6, r * 0.4), colour);
  kitRing(at, r, colour);
  sfx.explosion(at);
}

/** `n` beams spread over `spread` degrees around where you look (360: all the way round), each through everything. */
function fireBeams(n, spread, m, colour) {
  camera.getWorldDirection(camDir);
  const yaw = Math.atan2(camDir.x, camDir.z);
  const full = spread >= 360;
  const step = n > 1 ? ((full ? 360 / n : spread / (n - 1)) * Math.PI) / 180 : 0;
  const from = camera.position.clone();
  for (let i = 0; i < n; i++) {
    const a = yaw + (full ? i * step : (i - (n - 1) / 2) * step);
    const dir = new THREE.Vector3(Math.sin(a), n > 1 || full ? camDir.y * 0.3 : camDir.y, Math.cos(a)).normalize();
    raycaster.set(from, dir);
    raycaster.far = 120;
    const wall = raycaster.intersectObjects(blockers, false)[0];
    const reach = wall ? wall.distance : 120;
    const hit = new Set();
    for (const h of raycaster.intersectObjects(hitboxes, false)) {
      if (h.distance > reach) break;
      const z = h.object.userData.zombie;
      if (!z || hit.has(z) || z.friend || z.dying > 0) continue;
      hit.add(z);
      kitHit(z, m);
    }
    raycaster.far = 180;
    const start = from.clone().addScaledVector(dir, 0.7);
    start.y -= 0.16;
    beam(start, from.clone().addScaledVector(dir, reach), colour, 0.12);
  }
  sfx.hero("zap");
}

/** Lightning from `from` to the first, on from each to the next. */
function chainBolt(from, list, m, colour) {
  let at = from;
  for (const { z } of list) {
    const to = new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1.2, z.group.position.z);
    beam(at, to, colour, 0.07);
    kitHit(z, m);
    at = to;
  }
  sfx.hero("zap");
  if (!list.length) toast("NO ZOMBIES IN REACH");
}

/** Where a move lands `d` metres ahead along the ground, short of any wall. */
function aheadOf(d) {
  camera.getWorldDirection(camDir);
  const flat = Math.hypot(camDir.x, camDir.z) || 1;
  const ahead = new THREE.Vector3(camDir.x / flat, 0, camDir.z / flat);
  raycaster.set(new THREE.Vector3(player.pos.x, player.pos.y + 0.9, player.pos.z), ahead);
  raycaster.far = d + 1;
  const wall = raycaster.intersectObjects(blockers, false)[0];
  raycaster.far = 180;
  const go = wall ? Math.max(1, wall.distance - 1) : d;
  return { at: new THREE.Vector3(player.pos.x + ahead.x * go, player.pos.y, player.pos.z + ahead.z * go), ahead };
}

function kitStep(s, colour) {
  const here = feetAt();
  switch (s.k) {
    case "nova":
      novaAt(here, s.r, s.m, colour);
      break;
    case "pulse":
      // one wave now and the rest after it, each from wherever you are by then
      for (let i = 0; i < s.n; i++) kitQueue.push({ at: game.time + i * 0.45, run: () => novaAt(feetAt(), s.r, s.m, colour) });
      break;
    case "beam":
      fireBeams(1, 0, s.m, colour);
      break;
    case "fan":
      fireBeams(s.n, s.spread, s.m, colour);
      break;
    case "bolt":
      chainBolt(chestAt(), enemiesNear(here, 35).slice(0, s.n), s.m, colour);
      break;
    case "storm":
      kitTimed(s);
      kitStormAt = 0;
      sfx.hero("zap");
      break;
    case "freeze":
      for (const { z } of enemiesNear(here, s.r)) z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + s.t);
      kitRing(here, s.r, colour, 0.9);
      sfx.hero("freeze");
      break;
    case "timestop":
      // everything on the map, wherever it is
      for (const z of zombies) if (!z.friend && !(z.dying > 0)) z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + s.t);
      kitTimed(s);
      kitRing(here, 40, colour, 1.2);
      sfx.hero("freeze");
      break;
    case "quake":
      for (const { z } of enemiesNear(here, s.r)) {
        kitHit(z, s.m);
        z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + s.t);
      }
      fx.dirt(here, 12);
      kitRing(here, s.r, colour, 0.7);
      sfx.explosion(here);
      break;
    case "lift":
      // up they go, on the game's own gravity, and the slam lands as they come down
      for (const { z } of enemiesNear(here, s.r)) {
        z.vy = 11;
        z.grounded = false;
        z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + 1.8);
        kitHit(z, s.m * 0.3);
        kitQueue.push({
          at: game.time + 1.2,
          run: () => {
            if (z.dying > 0) return;
            kitHit(z, s.m * 0.7);
            fx.dirt(z.group.position, 3);
          },
        });
      }
      kitRing(here, s.r, colour, 0.8);
      sfx.hero("rocket");
      break;
    case "web":
      openHole(colour, s.r, "web", s.t);
      break;
    case "vortex":
      openHole(colour, s.r, "hole", 0);
      break;
    case "dash":
    case "shield":
    case "spin":
    case "vanish":
      kitTimed(s);
      sfx.hero(s.k === "dash" ? "roll" : s.k === "vanish" ? "freeze" : "heal");
      if (s.k === "vanish") fx.explosion(chestAt(), 1.5, 0x404060);
      break;
    case "giant":
    case "rage":
      kitTimed(s);
      sfx.hero("gulp");
      fx.explosion(chestAt(), 2, colour);
      break;
    case "heal":
      kitTimed(s);
      player.hp = player.maxHp;
      sfx.hero("heal");
      syncHud();
      break;
    case "teleport": {
      // a blink ahead, out of any wall, onto the ground — and a blast where you come out
      const { at } = aheadOf(s.d);
      const safe = pushOutCopy(at, PLAYER_R, player.pos.y);
      safe.y = groundHeightAt(safe, PLAYER_R, player.pos.y + 0.6);
      fx.explosion(chestAt(), 1.2, colour);
      player.pos.x = safe.x;
      player.pos.z = safe.z;
      player.pos.y = Math.max(player.pos.y, safe.y);
      novaAt(feetAt(), s.r, s.m, colour);
      break;
    }
    case "summon": {
      const near = enemiesNear(here, 40).slice(0, s.n);
      for (const { z } of near) makeFriend(z);
      sfx.hero("friend");
      if (!near.length) toast("NO ZOMBIES IN REACH");
      break;
    }
    case "mindall": {
      // every one in reach, but not a whole map's worth of friends at once
      const near = enemiesNear(here, s.r).slice(0, 40);
      for (const { z } of near) makeFriend(z);
      kitRing(here, s.r, colour, 0.9);
      sfx.hero("friend");
      break;
    }
    case "machine":
      placeMachine(MACHINES.find((m) => m.id === s.machine) ?? MACHINES[0]);
      break;
    case "army": {
      const def = MACHINES.find((m) => m.id === s.machine) ?? MACHINES[0];
      camera.getWorldDirection(camDir);
      const yaw = Math.atan2(camDir.x, camDir.z);
      for (let i = 0; i < s.n; i++) {
        const a = yaw + ((i - (s.n - 1) / 2) * Math.PI * 2) / Math.max(3, s.n);
        placeMachine(def, new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), 2.6);
      }
      break;
    }
    case "volley":
      kitVolley = { left: (kitVolley?.left ?? 0) + s.n, sent: kitVolley?.sent ?? 0, nextAt: game.time };
      break;
    case "meteor": {
      // onto the zombies nearest you, or anywhere round you if there are not enough
      const near = enemiesNear(here, 35);
      for (let i = 0; i < s.n; i++) {
        const t = near.length ? near[i % near.length].z : null;
        const at = t
          ? new THREE.Vector3(t.group.position.x, t.y ?? 0, t.group.position.z)
          : here.clone().add(new THREE.Vector3((Math.random() - 0.5) * 18, 0, (Math.random() - 0.5) * 18));
        dropMeteor(at, colour, i * 0.12);
      }
      break;
    }
    case "zone": {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), glowMat(colour, 0.35));
      disc.scale.setScalar(s.r);
      disc.position.set(here.x, here.y + 0.06, here.z);
      disc.raycast = () => {};
      scene.add(disc);
      kitZones.push({ mesh: disc, at: here, r: s.r, dps: s.dps, until: game.time + s.t, tickAt: 0 });
      sfx.hero("fireball");
      break;
    }
    case "swallow": {
      const near = enemiesNear(here, s.r).slice(0, s.n);
      for (const { z } of near) {
        fx.explosion(new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1, z.group.position.z), 0.8, colour);
        killZombie(z);
        player.hp = Math.min(player.maxHp, player.hp + s.h);
      }
      sfx.hero("gulp");
      syncHud();
      if (!near.length) toast("NO ZOMBIES IN REACH");
      break;
    }
    case "drain": {
      const near = enemiesNear(here, 30).slice(0, s.n);
      const me = chestAt();
      for (const { z } of near) {
        beam(new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1.2, z.group.position.z), me, colour, 0.06);
        kitHit(z, s.m);
      }
      if (near.length) player.hp = player.maxHp;
      sfx.hero("money");
      syncHud();
      if (!near.length) toast("NO ZOMBIES IN REACH");
      break;
    }
    case "boulder": {
      camera.getWorldDirection(camDir);
      const yaw = Math.atan2(camDir.x, camDir.z);
      for (let i = 0; i < s.n; i++) {
        const a = yaw + (i - (s.n - 1) / 2) * 0.22;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.9, 18, 12), new THREE.MeshStandardMaterial({ color: 0x6a5a4a, roughness: 0.9, emissive: colour, emissiveIntensity: 0.25 }));
        ball.castShadow = true;
        ball.raycast = () => {};
        ball.position.set(player.pos.x + Math.sin(a) * 1.5, player.pos.y + 0.9, player.pos.z + Math.cos(a) * 1.5);
        scene.add(ball);
        kitBoulders.push({ mesh: ball, dir: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), left: 45 });
      }
      sfx.hero("roll");
      break;
    }
    /* ── the twelve originals' kinds ── */
    case "ring": {
      // lava wells up in a ring all round you, out of any wall
      for (let i = 0; i < s.n; i++) {
        const a = (i / s.n) * Math.PI * 2;
        const at = pushOutCopy(new THREE.Vector3(here.x + Math.cos(a) * s.r, here.y, here.z + Math.sin(a) * s.r), 0.5, here.y);
        at.y = groundHeightAt(at, 0.5, here.y + 0.6);
        kitPool(at, s.size, s.dps, s.t, colour);
      }
      kitRing(here, s.r + s.size, colour, 0.9);
      fx.explosion(new THREE.Vector3(here.x, here.y + 0.4, here.z), 3, colour);
      sfx.hero("fireball");
      break;
    }
    case "chain":
      chainLightning(here, s, colour);
      break;
    case "lob": {
      const { at: land } = aheadOf(s.d);
      land.y = groundHeightAt(land, 0.5, player.pos.y + 0.6);
      const pot = makePot();
      const from = chestAt();
      from.y += 0.3;
      pot.position.copy(from);
      scene.add(pot);
      kitLobs.push({ mesh: pot, from, to: land, t0: game.time, dur: 0.8, s, colour });
      sfx.hero("launch");
      break;
    }
    case "clockstop": {
      const caught = enemiesNear(here, s.r).map((e) => e.z);
      for (const z of caught) z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + s.t);
      const dial = makeDial(s.r, colour);
      dial.group.position.set(here.x, here.y + 0.07, here.z);
      scene.add(dial.group);
      kitClocks.push({ ...dial, at: here, caught, t0: game.time, until: game.time + s.t, s, colour });
      sfx.hero("freeze");
      break;
    }
    case "wisps": {
      const from = chestAt();
      for (let i = 0; i < s.n; i++) {
        const mesh = new THREE.Mesh(WISP_GEO, sharedGlowMat("wisp", colour, 0.95));
        mesh.position.copy(from);
        mesh.raycast = () => {};
        scene.add(mesh);
        const a = (i / s.n) * Math.PI * 2;
        kitWisps.push({ mesh, vel: new THREE.Vector3(Math.cos(a) * 7, 2 + (i % 3), Math.sin(a) * 7), target: null, lookAt: 0, hits: s.hits ?? 3, m: s.m, life: 10, ph: i * 1.3, colour });
      }
      sfx.hero("freeze");
      break;
    }
    case "trail":
      kitTimed(s);
      kitTrailFrom = feetAt();
      kitTrailColour = colour;
      break;
    case "swarm": {
      const cloud = makeSwarm();
      scene.add(cloud);
      kitSwarms.push({ cloud, at: chestAt(), target: null, lookAt: 0, tickAt: 0, until: game.time + s.t, s, seed: Math.random() * 100 });
      sfx.hero("zap");
      break;
    }
    case "whirlwind": {
      const { at } = aheadOf(7);
      at.y = groundHeightAt(at, 0.5, player.pos.y + 0.6);
      const funnel = makeFunnel(colour);
      funnel.position.copy(at);
      scene.add(funnel);
      kitWinds.push({ mesh: funnel, at, until: game.time + s.t, s, tickAt: 0, colour });
      sfx.hero("rocket");
      break;
    }
    case "spikes": {
      // a line of them, zigzagging a little either side, up out of the ground one after the next
      camera.getWorldDirection(camDir);
      const flat = Math.hypot(camDir.x, camDir.z) || 1;
      const dx = camDir.x / flat;
      const dz = camDir.z / flat;
      const { at: end } = aheadOf(s.d);
      const reach = Math.max(2.5, Math.hypot(end.x - here.x, end.z - here.z));
      for (let i = 0; i < s.n; i++) {
        const k = 1.4 + (i / Math.max(1, s.n - 1)) * (reach - 1.4);
        const side = (i % 2 ? 1 : -1) * 0.55;
        const x = here.x + dx * k - dz * side;
        const z = here.z + dz * k + dx * side;
        kitQueue.push({ at: game.time + i * 0.045, run: () => raiseSpike(x, z, here.y, s.m, colour) });
      }
      sfx.hero("freeze");
      break;
    }
    case "tangle": {
      const { at: knot } = aheadOf(5);
      const caught = enemiesNear(here, s.r).slice(0, 16).map((e) => e.z);
      const strings = caught.map(() => {
        const m = new THREE.Mesh(BEAM_GEO, sharedGlowMat("string", colour, 0.85));
        m.raycast = () => {};
        scene.add(m);
        return m;
      });
      for (const z of caught) z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + 1.1 + s.t);
      kitTangles.push({ knot, caught, strings, pullUntil: game.time + 1.1, until: game.time + 1.1 + s.t, s, tied: false, colour });
      sfx.hero("freeze");
      if (!caught.length) toast("NO ZOMBIES IN REACH");
      break;
    }
    case "anchor": {
      const { at } = aheadOf(s.d);
      at.y = groundHeightAt(at, 0.6, player.pos.y + 0.6);
      const anchor = makeAnchor();
      anchor.position.set(at.x, at.y + 26, at.z);
      anchor.rotation.y = Math.atan2(at.x - player.pos.x, at.z - player.pos.z) + Math.PI / 2;
      scene.add(anchor);
      kitAnchors.push({ mesh: anchor, at, t0: game.time, landedAt: 0, s, colour });
      sfx.hero("rocket");
      break;
    }
    case "junk":
      placeMachine(junkTurret(s, colour));
      break;
  }
}

function dropMeteor(at, colour, delay) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(3) }));
  m.position.set(at.x + 6, at.y + 28, at.z - 4);
  m.visible = false;
  m.raycast = () => {};
  scene.add(m);
  meteors.push({ mesh: m, at, start: game.time + delay, from: m.position.clone(), colour });
}

/*
 * A black hole a few steps ahead — three seconds of pulling, then the crush —
 * or a web: the same pull, a second of it, and everything it caught held fast.
 */
function openHole(colour, reach, kind, hold) {
  const { at: ground } = aheadOf(kind === "web" ? 6 : 9);
  const at = new THREE.Vector3(ground.x, ground.y + 1.2, ground.z);
  const group = new THREE.Group();
  if (kind === "hole") group.add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 20, 14), new THREE.MeshBasicMaterial({ color: 0x05040a })));
  const halo = new THREE.Mesh(new THREE.TorusGeometry(kind === "web" ? 1.6 : 1.1, 0.08, 8, 40), glowMat(new THREE.Color(colour).multiplyScalar(2), 0.85));
  halo.rotation.x = Math.PI / 2;
  group.add(halo);
  if (kind === "web") {
    for (let i = 0; i < 6; i++) {
      const strand = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.03, 0.03), glowMat(0xffffff, 0.7));
      strand.rotation.y = (i * Math.PI) / 6;
      group.add(strand);
    }
  }
  group.position.copy(at);
  group.traverse((o) => (o.raycast = () => {}));
  scene.add(group);
  kitHoles.push({ group, halo, at, until: game.time + (kind === "web" ? 1 : 3), reach, colour, kind, hold });
  sfx.hero(kind === "web" ? "freeze" : "rocket");
}

function closeHole(h, land = true) {
  if (land && h.kind === "hole") {
    for (const { z } of enemiesNear(h.at, 5)) kitHit(z, 8);
    fx.explosion(h.at, 3, h.colour);
    sfx.explosion(h.at);
  }
  if (land && h.kind === "web") {
    for (const { z } of enemiesNear(h.at, 6)) z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + h.hold);
  }
  dispose(h.group);
}

/* ── the twelve originals' moves ──
 *
 * The kinds of move the heroes in src/original-heroes.js brought, built the
 * same way as the ones above — on blasts, beams, rings, the zombies' own
 * freeze and fall, Tiny Genius's machines — and the E powers only they
 * carry. A shape or material every use shares is made once and never
 * disposed; anything made for one use is disposed with it.
 */
const WISP_GEO = new THREE.SphereGeometry(0.16, 12, 8);
const TRAIL_GEO = new THREE.PlaneGeometry(1, 1.5).translate(0, 0.75, 0);
const SPIKE_GEO = new THREE.OctahedronGeometry(0.4, 0).scale(0.5, 2.6, 0.5).translate(0, 0.6, 0);
const CANNONBALL_GEO = new THREE.SphereGeometry(0.22, 12, 10);
const SWARM_BEES = 70;
const WISP_POWER_REACH = 10; // the Wisp Light E power: "ten paces"
const sharedMats = new Map();
/** An additive glow for one use and one colour — every wisp, wall or string of it — kept, never disposed. */
function sharedGlowMat(use, colour, opacity, side = THREE.FrontSide) {
  const key = `${use}|${colour}`;
  if (!sharedMats.has(key)) {
    sharedMats.set(key, new THREE.MeshBasicMaterial({
      color: new THREE.Color(colour).multiplyScalar(2.5), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side,
    }));
  }
  return sharedMats.get(key);
}
const spikeMat = (colour) => {
  const key = `spike|${colour}`;
  if (!sharedMats.has(key)) {
    sharedMats.set(key, new THREE.MeshStandardMaterial({ color: 0xc8f8ff, emissive: colour, emissiveIntensity: 0.9, roughness: 0.08, metalness: 0.3, flatShading: true }));
  }
  return sharedMats.get(key);
};
const _w1 = new THREE.Vector3();
const _w2 = new THREE.Vector3();
const _w3 = new THREE.Vector3();

/** A pool on the ground: burning what stands in it (lava, with flames), or an icy one freezing it. */
function kitPool(at, r, dps, t, colour, freeze = false) {
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), glowMat(colour, 0.35));
  disc.scale.setScalar(r);
  disc.position.set(at.x, at.y + 0.06, at.z);
  disc.raycast = () => {};
  scene.add(disc);
  const fire = freeze ? null : fx.addFire(new THREE.Vector3(at.x, at.y + 0.05, at.z), Math.min(1.2, r * 0.35));
  kitZones.push({ mesh: disc, at, r, dps, until: game.time + t, tickAt: 0, freeze, fire });
}

/** The nearest live enemy to `pos` out of `list` (an array of zombies), or -1. No allocation. */
function nearestOf(list, pos) {
  let best = -1;
  let bd = Infinity;
  for (let i = 0; i < list.length; i++) {
    const p = list[i].group.position;
    const d = Math.hypot(p.x - pos.x, p.z - pos.z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return { i: best, d: bd };
}

/** A bolt from one point to another, bent once in the middle, the way lightning is. */
function zigBolt(from, to, colour) {
  const mid = _w3.copy(from).lerp(to, 0.5);
  mid.x += (Math.random() - 0.5) * 0.9;
  mid.y += (Math.random() - 0.5) * 0.9;
  mid.z += (Math.random() - 0.5) * 0.9;
  const m = mid.clone();
  beam(from, m, colour, 0.07);
  beam(m, to, colour, 0.07);
}

/*
 * Thunder Chain: from you to the nearest, then on from each to the one
 * nearest IT, so it really does leap through a crowd. A gap too wide for a
 * spark to jump, and it arcs out of you again to the next nearest instead.
 */
function chainLightning(here, s, colour) {
  const left = enemiesNear(here, 40).map((e) => e.z);
  const order = [];
  let at = here;
  while (left.length && order.length < s.n) {
    let pick = nearestOf(left, at);
    let fromYou = !order.length;
    if (!fromYou && pick.d > s.jump) {
      pick = nearestOf(left, here);
      fromYou = true;
    }
    const z = left.splice(pick.i, 1)[0];
    order.push({ z, fromYou });
    at = z.group.position;
  }
  if (!order.length) toast("NO ZOMBIES IN REACH");
  order.forEach(({ z, fromYou }, i) => {
    kitQueue.push({
      at: game.time + i * 0.06,
      run: () => {
        const prev = i > 0 ? order[i - 1].z : null;
        const from = fromYou || !prev ? chestAt() : new THREE.Vector3(prev.group.position.x, (prev.y ?? 0) + 1.2, prev.group.position.z);
        const to = new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1.2, z.group.position.z);
        zigBolt(from, to, colour);
        if (!(z.dying > 0) && !z.friend) kitHit(z, s.m);
        if (i % 3 === 0) sfx.hero("zap");
      },
    });
  });
}

/* Big Freeze Pot: a steel pot of frozen soup, its parts shared by every throw */
let potParts = null;
function makePot() {
  potParts ??= {
    body: new THREE.CylinderGeometry(0.42, 0.34, 0.5, 18),
    rim: new THREE.TorusGeometry(0.42, 0.045, 6, 24).rotateX(Math.PI / 2),
    handle: new THREE.TorusGeometry(0.1, 0.03, 6, 12),
    soup: new THREE.CircleGeometry(0.4, 18).rotateX(-Math.PI / 2),
    steel: new THREE.MeshStandardMaterial({ color: 0x5a6a7a, roughness: 0.35, metalness: 0.8 }),
    frost: new THREE.MeshStandardMaterial({ color: 0xd8f6ff, emissive: 0x7fdcff, emissiveIntensity: 0.9, roughness: 0.2 }),
  };
  const P = potParts;
  const g = new THREE.Group();
  g.add(new THREE.Mesh(P.body, P.steel));
  const rim = new THREE.Mesh(P.rim, P.frost);
  rim.position.y = 0.25;
  g.add(rim);
  for (const x of [-1, 1]) {
    const h = new THREE.Mesh(P.handle, P.steel);
    h.position.set(0.46 * x, 0.12, 0);
    g.add(h);
  }
  const soup = new THREE.Mesh(P.soup, P.frost);
  soup.position.y = 0.2;
  g.add(soup);
  g.traverse((o) => (o.raycast = () => {}));
  return g;
}

/** The pot lands: everything it splashes is hurt and frozen, and the icy slick it leaves freezes whatever walks in. */
function splashPot(L) {
  const { s, colour } = L;
  const at = L.to;
  for (const { z } of enemiesNear(at, s.r)) {
    kitHit(z, s.m);
    z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + s.t);
  }
  fx.explosion(new THREE.Vector3(at.x, at.y + 0.6, at.z), 3.5, 0xd8f6ff);
  kitRing(at, s.r, colour, 0.9);
  kitPool(at, s.r * 0.6, 0, s.t, 0xbfefff, true);
  sfx.hero("freeze");
  sfx.explosion(at);
}

/* Stop the Clock: a clock face on the ground, as wide as the move reaches, its hands running backwards */
function makeDial(r, colour) {
  const g = new THREE.Group();
  const mat = glowMat(colour, 0.7);
  g.add(new THREE.Mesh(new THREE.RingGeometry(r - 0.3, r, 72).rotateX(-Math.PI / 2), mat));
  const ticks = [];
  for (let i = 0; i < 12; i++) {
    const long = i % 3 === 0;
    ticks.push(
      new THREE.PlaneGeometry(long ? 0.35 : 0.2, long ? 1.6 : 0.9)
        .rotateX(-Math.PI / 2)
        .translate(0, 0, -(r - 0.3 - (long ? 0.8 : 0.45)))
        .rotateY((i / 12) * Math.PI * 2),
    );
  }
  g.add(new THREE.Mesh(mergeGeometries(ticks), mat));
  for (const t of ticks) t.dispose();
  const hand = (len, w) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).translate(0, len / 2, 0).rotateX(-Math.PI / 2), mat);
    g.add(m);
    return m;
  };
  const big = hand(r * 0.85, 0.32);
  const small = hand(r * 0.55, 0.45);
  g.add(new THREE.Mesh(new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2), mat));
  g.traverse((o) => (o.raycast = () => {}));
  return { group: g, big, small, mat };
}

/** Time starts again: everything the clock stopped, and anything else inside it, takes the blow at once. */
function clockStrikes(c) {
  const hit = new Set();
  for (const z of c.caught) if (!(z.dying > 0) && !z.friend && zombies.includes(z)) hit.add(z);
  for (const { z } of enemiesNear(c.at, c.s.r)) hit.add(z);
  for (const z of hit) {
    kitHit(z, c.s.m);
    spatter(z.group.position, new THREE.Vector3(0, 1, 0), 6);
  }
  fx.explosion(new THREE.Vector3(c.at.x, c.at.y + 1, c.at.z), 4, c.colour);
  kitRing(c.at, c.s.r, c.colour, 0.8);
  sfx.explosion(c.at);
}

/** The ghost light finds the nearest zombie no other light is already after — or, failing that, the nearest. */
function wispTarget(w) {
  let free = null;
  let fd = 45;
  let any = null;
  let ad = 45;
  for (const z of zombies) {
    if (z.friend || z.dying > 0 || z.rising > 0) continue;
    const d = z.group.position.distanceTo(w.mesh.position);
    if (d < ad) {
      ad = d;
      any = z;
    }
    if (d >= fd) continue;
    let taken = false;
    for (const o of kitWisps) if (o !== w && o.target === z) taken = true;
    if (!taken) {
      fd = d;
      free = z;
    }
  }
  return free ?? any;
}

/* Bee Swarm: a cloud of bees, each one a point buzzing round the middle of it */
function makeSwarm() {
  const geo = new THREE.BufferGeometry();
  const col = new Float32Array(SWARM_BEES * 3);
  for (let i = 0; i < SWARM_BEES; i++) {
    const dark = i % 3 === 0;
    col[i * 3] = dark ? 0.35 : 1;
    col[i * 3 + 1] = dark ? 0.22 : 0.78;
    col[i * 3 + 2] = dark ? 0.02 : 0.12;
  }
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SWARM_BEES * 3), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const cloud = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.13, vertexColors: true, color: new THREE.Color(1.6, 1.6, 1.6), sizeAttenuation: true, fog: false }));
  cloud.frustumCulled = false; // the points move every frame: the box worked out when it was made is wrong a moment later
  cloud.raycast = () => {};
  return cloud;
}

/* Sandstorm: a funnel of three cones of blowing sand, streaked so it can be seen to turn */
let windTex = null;
function windTexture() {
  if (windTex) return windTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  for (let i = 0; i < 10; i++) {
    x.strokeStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.6})`;
    x.lineWidth = 2 + Math.random() * 5;
    const y0 = Math.random() * 64;
    for (const off of [0, -64]) {
      x.beginPath();
      x.moveTo(0, y0 + off);
      x.lineTo(64, y0 + off + 20);
      x.stroke();
    }
  }
  windTex = new THREE.CanvasTexture(c);
  windTex.wrapS = windTex.wrapT = THREE.RepeatWrapping;
  windTex.repeat.set(3, 1);
  return windTex;
}
function makeFunnel(colour) {
  const g = new THREE.Group();
  for (const [rb, rt, h, y, o] of [[0.5, 1.3, 1.6, 0.8, 0.55], [1.3, 2.3, 2.0, 2.6, 0.42], [2.3, 3.4, 2.2, 4.7, 0.3]]) {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(rt, rb, h, 22, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(1.4), map: windTexture(), transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }),
    );
    m.position.y = y;
    g.add(m);
  }
  g.traverse((o) => (o.raycast = () => {}));
  return g;
}

/** Crystal Spikes: one spike up out of the ground, and whatever stands on it thrown up. */
function raiseSpike(x, z, y0, m, colour) {
  const at = new THREE.Vector3(x, y0, z);
  at.y = groundHeightAt(at, 0.3, y0 + 0.6);
  const spike = new THREE.Mesh(SPIKE_GEO, spikeMat(colour));
  spike.position.copy(at);
  spike.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4);
  spike.scale.set(1, 0.01, 1);
  spike.castShadow = true;
  spike.raycast = () => {};
  scene.add(spike);
  kitSpikes.push({ mesh: spike, t: 0 });
  for (const { z: zb } of enemiesNear(at, 1.9)) {
    kitHit(zb, m);
    zb.vy = 9;
    zb.grounded = false;
    zb.frozenUntil = Math.max(zb.frozenUntil ?? 0, game.time + 1.4);
  }
  fx.dirt(at, 4);
}

/* Anchor Drop: a great iron anchor on a chain out of the sky, its parts shared by every drop */
let anchorParts = null;
function makeAnchor() {
  anchorParts ??= {
    iron: new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.45, metalness: 0.85 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xd8b040, roughness: 0.3, metalness: 0.9, emissive: 0x6a4a10, emissiveIntensity: 0.5 }),
    shank: new THREE.CylinderGeometry(0.17, 0.17, 3.4, 12),
    ring: new THREE.TorusGeometry(0.38, 0.09, 8, 20),
    crown: new THREE.TorusGeometry(1.05, 0.16, 8, 24, Math.PI).rotateZ(Math.PI),
    fluke: new THREE.ConeGeometry(0.3, 0.6, 4),
    stock: new THREE.CylinderGeometry(0.1, 0.1, 1.9, 10).rotateX(Math.PI / 2),
    ball: new THREE.SphereGeometry(0.15, 10, 8),
    chain: new THREE.CylinderGeometry(0.06, 0.06, 24, 6),
  };
  const A = anchorParts;
  const g = new THREE.Group();
  const part = (geo, mat, x, y, z, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.z = rz;
    m.castShadow = true;
    m.raycast = () => {};
    g.add(m);
  };
  part(A.shank, A.iron, 0, 2.0, 0);
  part(A.ring, A.trim, 0, 3.95, 0);
  part(A.crown, A.iron, 0, 1.2, 0);
  part(A.fluke, A.trim, 1.05, 1.35, 0, -0.5);
  part(A.fluke, A.trim, -1.05, 1.35, 0, 0.5);
  part(A.stock, A.iron, 0, 3.35, 0);
  part(A.ball, A.trim, 0, 3.35, 0.95);
  part(A.ball, A.trim, 0, 3.35, -0.95);
  part(A.chain, A.iron, 0, 16.3, 0);
  return g;
}

/** It lands: everything in reach is crushed and stunned, and thrown off its feet. */
function anchorLands(A) {
  for (const { z } of enemiesNear(A.at, A.s.r)) {
    kitHit(z, A.s.m);
    z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + A.s.t);
    z.vy = 5;
    z.grounded = false;
  }
  fx.explosion(new THREE.Vector3(A.at.x, A.at.y + 0.8, A.at.z), 4.5, A.colour);
  fx.dirt(A.at, 18);
  kitRing(A.at, A.s.r, A.colour, 0.9);
  sfx.explosion(A.at);
}

/*
 * Junk Turret: Tiny Genius's machine idea out of a scrapyard — an oil drum,
 * a tyre, a hubcap and three odd pipes for barrels — firing a stream of
 * rounds at the nearest zombie it can see. Not one of his five: it is only
 * ever set down by this move, and builds and folds away like the others.
 */
const _junkTo = new THREE.Vector3();
const _junkFrom = new THREE.Vector3();
const _junkDir = new THREE.Vector3();
function junkTurret(s, colour) {
  return {
    id: "junk",
    name: "Junk Turret",
    colour,
    life: s.t,
    build(g, m) {
      const rust = new THREE.MeshStandardMaterial({ color: 0x8a4a22, roughness: 0.85, metalness: 0.35 });
      mPart(g, new THREE.CylinderGeometry(0.28, 0.28, 0.55, 14), rust, 0, 0.6, 0);
      mPart(g, new THREE.TorusGeometry(0.3, 0.07, 8, 18).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 }), 0, 0.42, 0);
      const head = new THREE.Group();
      head.position.y = 1.0;
      const steel = mMetal();
      const dark = mDark();
      mPart(head, new THREE.BoxGeometry(0.36, 0.24, 0.34), steel, 0, 0, 0);
      m.muzzles = [];
      for (const [x, y, r, len] of [[-0.09, 0.04, 0.045, 0.55], [0.08, 0.05, 0.035, 0.45], [0, -0.07, 0.04, 0.5]]) {
        mPart(head, new THREE.CylinderGeometry(r, r, len, 8).rotateX(Math.PI / 2), dark, x, y, 0.17 + len / 2);
        m.muzzles.push(new THREE.Vector3(x, y, 0.17 + len));
      }
      mPart(head, new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16).rotateX(Math.PI / 2), steel, 0, 0.02, 0.2);
      mPart(head, new THREE.SphereGeometry(0.05, 10, 8), mGlow(colour, 2.6), 0.13, 0.13, 0.12);
      mPart(head, new THREE.CylinderGeometry(0.008, 0.008, 0.35, 5), dark, -0.14, 0.28, -0.08);
      g.add(head);
      m.head = head;
      m.cd = 0.35;
      m.shot = 0;
    },
    update(m, dt) {
      m.cd -= dt;
      if (m.cd > 0) return;
      const at = m.group.position;
      for (const { z, d } of enemiesNear(at, 32)) {
        _junkTo.set(z.group.position.x, (z.y ?? 0) + 1.1, z.group.position.z);
        // the head turns on the drum, so the drum's own turn comes off
        m.head.rotation.y = Math.atan2(_junkTo.x - at.x, _junkTo.z - at.z) - m.group.rotation.y;
        m.head.updateMatrixWorld(true);
        const from = m.head.localToWorld(_junkFrom.copy(m.muzzles[m.shot % 3]));
        _junkDir.copy(_junkTo).sub(from);
        const len = _junkDir.length();
        _junkDir.divideScalar(len || 1);
        raycaster.set(from, _junkDir);
        raycaster.far = len;
        const blocked = raycaster.intersectObjects(blockers, false).length > 0;
        raycaster.far = 180;
        if (blocked && d > 2) continue;
        fx.tracer(from, _junkTo, 0xffd080);
        fx.muzzle(from, _junkDir, 0.6);
        spatter(_junkTo, _junkDir, 2);
        hurtQuietly(z, plainHp() * s.m);
        if (m.shot % 2 === 0) sfx.shotAt(from, "rifle", 0.3);
        m.shot++;
        m.cd = 1 / s.rate;
        return;
      }
      m.cd = 0.2; // nothing in sight: look again shortly
    },
  };
}

/* ── the four E powers only the originals carry (skins.js EFFECTS) ── */

/** Gust: a rush of wind carries you forward, and everything in front of you is blown back off its feet. */
function heroGust(amount) {
  camera.getWorldDirection(camDir);
  const flat = Math.hypot(camDir.x, camDir.z) || 1;
  hero.gustDir.set(camDir.x / flat, 0, camDir.z / flat);
  hero.gustUntil = game.time + 0.3;
  const range = 16;
  for (const z of [...zombies]) {
    if (z.dying > 0 || z.friend || z.rising > 0) continue;
    const dx = z.group.position.x - player.pos.x;
    const dz = z.group.position.z - player.pos.z;
    const d = Math.max(0.4, Math.hypot(dx, dz));
    if (d > range) continue;
    // in front of you, or right up against you
    if ((dx * hero.gustDir.x + dz * hero.gustDir.z) / d < 0.35 && d > 2.5) continue;
    // through hitTaken, so a boss loses no more than its share to it (src/enemies.js)
    z.hp -= hitTaken(z, amount * (1 - d / (range * 2)), null, null, false);
    z.flash = 1;
    z.group.position.x += hero.gustDir.x * 7 + (dx / d) * 2;
    z.group.position.z += hero.gustDir.z * 7 + (dz / d) * 2;
    z.vy = 6;
    z.grounded = false;
    z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + 1);
    spatter(z.group.position, new THREE.Vector3(0, 1, 0), 6);
    if (z.hp <= 0) killZombie(z);
  }
  // streaks of wind, and a ring where you were
  const chest = chestAt();
  for (let i = 0; i < 6; i++) {
    const from = chest.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.4));
    beam(from, from.clone().addScaledVector(hero.gustDir, 9 + Math.random() * 4), 0xe8f6ff, 0.05);
  }
  kitRing(feetAt(), 4, 0xe8f6ff, 0.5);
  sfx.hero("rocket");
}

/** Puppet: the biggest zombie near you — never a wave's boss, which will not be turned — fights for you, on strings, until they snap. */
function heroPuppet(dur) {
  let best = null;
  for (const { z } of enemiesNear(player.pos, 35)) if (!z.waveBoss && (!best || z.maxHp > best.maxHp)) best = z;
  if (!best) {
    toast("NO ZOMBIES IN REACH");
    return;
  }
  makeFriend(best);
  const strings = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(BEAM_GEO, sharedGlowMat("string", skinById(wallet.equipped).accent ?? 0xffffff, 0.85));
    m.raycast = () => {};
    scene.add(m);
    strings.push(m);
  }
  kitPuppets.push({ z: best, until: game.time + dur, strings });
  toast("THE BIGGEST ZOMBIE NEAR YOU IS YOUR PUPPET");
}

/** Broadside: seven cannonballs in a fan ahead of you, each bursting where it lands. */
function heroBroadside(amount) {
  camera.getWorldDirection(camDir);
  const yaw = Math.atan2(camDir.x, camDir.z);
  for (let i = 0; i < 7; i++) {
    const a = yaw + (i - 3) * 0.12;
    const dir = new THREE.Vector3(Math.sin(a), camDir.y * 0.5 + 0.04, Math.cos(a)).normalize();
    const mesh = new THREE.Mesh(CANNONBALL_GEO, new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.4, metalness: 0.8, emissive: 0xff7a1a, emissiveIntensity: 0.5 }));
    mesh.position.copy(camera.position).addScaledVector(dir, 1);
    mesh.position.y -= 0.25;
    mesh.raycast = () => {};
    scene.add(mesh);
    projectiles.push({ mesh, vel: dir.multiplyScalar(36), gravity: 3, radius: 4.5, damage: amount, oneShotUntil: 0, colour: 0xffa040, life: 0.95, power: true });
  }
  camera.getWorldDirection(camDir);
  fx.muzzle(camera.position.clone().addScaledVector(camDir, 1.2), camDir, 2.2);
  sfx.explosion(player.pos);
}

/** The edge of the Wisp Light, on the ground round you while it lasts. */
function showWispRing(on) {
  if (!wispRing && on) {
    wispRing = new THREE.Mesh(new THREE.RingGeometry(WISP_POWER_REACH - 0.15, WISP_POWER_REACH, 64).rotateX(-Math.PI / 2), glowMat(0xffffff, 0.4));
    wispRing.raycast = () => {};
    scene.add(wispRing);
  }
  if (!wispRing) return;
  wispRing.visible = on;
  if (!on) return;
  wispRing.material.color.set(skinById(wallet.equipped).accent ?? 0x7dff9a);
  wispRing.material.opacity = 0.3 + 0.12 * Math.sin(game.time * 3);
  wispRing.position.set(player.pos.x, player.pos.y + 0.07, player.pos.z);
}

/** Every frame: the originals' moves in the world, and their E powers that last. */
function updateOriginals(dt) {
  // Gust: carried along by it for a moment, never through a wall — in short
  // steps, each pushed back out, because a slow frame is over a metre of it
  // and a house wall is 0.6 m thick
  if (game.time < hero.gustUntil && player.alive) {
    for (let left = 30 * dt; left > 0; left -= 0.3) {
      player.pos.addScaledVector(hero.gustDir, Math.min(0.3, left));
      pushOut(player.pos, PLAYER_R, player.pos.y);
    }
  }
  // Wisp Light: everything close slows to half speed and burns
  const wisping = powerActive("wisp");
  if (wisping && game.time >= wispPowerAt) {
    wispPowerAt = game.time + 0.25;
    for (const { z } of enemiesNear(player.pos, WISP_POWER_REACH)) {
      z.slowUntil = Math.max(z.slowUntil ?? 0, game.time + 0.5);
      hurtQuietly(z, powerAmount("wisp") * 0.25);
    }
  }
  showWispRing(wisping);

  // Puppet: strings up into the sky while it lasts; when they snap it falls
  for (let i = kitPuppets.length - 1; i >= 0; i--) {
    const p = kitPuppets[i];
    const gone = !zombies.includes(p.z) || p.z.dying > 0 || !p.z.friend;
    if (!gone && game.time >= p.until) {
      p.z.dying = 0.001;
      p.z.attackT = -1;
      toast("YOUR PUPPET'S STRINGS SNAPPED");
    }
    if (gone || game.time >= p.until) {
      for (const m of p.strings) scene.remove(m);
      kitPuppets.splice(i, 1);
      continue;
    }
    const g = p.z.group.position;
    const top = (p.z.y ?? 0) + 1.6;
    for (let k = 0; k < p.strings.length; k++) {
      const m = p.strings[k];
      _w1.set(g.x + (k - 1) * 0.22, top - (k === 1 ? 0 : 0.25), g.z);
      _w2.set(g.x + (k - 1) * 0.5, top + 7, g.z);
      m.position.copy(_w1).lerp(_w2, 0.5);
      m.scale.set(0.025, 0.025, _w1.distanceTo(_w2));
      m.lookAt(_w2);
    }
  }

  // pots in the air, and the splash
  for (let i = kitLobs.length - 1; i >= 0; i--) {
    const L = kitLobs[i];
    const k = Math.min(1, (game.time - L.t0) / L.dur);
    L.mesh.position.lerpVectors(L.from, L.to, k);
    L.mesh.position.y += Math.sin(k * Math.PI) * 3.2;
    L.mesh.rotation.set(k * 7, 0, k * 3);
    if (k >= 1) {
      splashPot(L);
      scene.remove(L.mesh);
      kitLobs.splice(i, 1);
    }
  }

  // stopped clocks: the hands run backwards until time starts again, all at once
  for (let i = kitClocks.length - 1; i >= 0; i--) {
    const c = kitClocks[i];
    const t = game.time - c.t0;
    c.big.rotation.y = t * 6;
    c.small.rotation.y = t * 0.8;
    c.mat.opacity = 0.55 + 0.2 * Math.sin(t * 8);
    if (game.time >= c.until) {
      clockStrikes(c);
      dispose(c.group);
      kitClocks.splice(i, 1);
    }
  }

  // ghost lights, hunting
  for (let i = kitWisps.length - 1; i >= 0; i--) {
    const w = kitWisps[i];
    w.life -= dt;
    let t = w.target;
    if (t && (t.dying > 0 || t.friend || !zombies.includes(t))) t = w.target = null;
    if (!t && game.time >= w.lookAt) {
      w.lookAt = game.time + 0.2;
      t = w.target = wispTarget(w);
    }
    if (t) {
      _w1.set(t.group.position.x, (t.y ?? 0) + 1.2, t.group.position.z).sub(w.mesh.position);
      const d = _w1.length();
      if (d < 0.9) {
        kitHit(t, w.m);
        fx.explosion(_w2.copy(w.mesh.position), 0.9, w.colour);
        w.target = null;
        if (--w.hits <= 0) w.life = 0;
      } else w.vel.lerp(_w1.multiplyScalar(15 / d), 1 - Math.exp(-dt * 3.5));
    } else {
      // nothing to hunt: drift up and fade sooner
      w.vel.multiplyScalar(1 - Math.min(1, dt * 2));
      w.vel.y += 2 * dt;
      w.life -= dt;
    }
    w.mesh.position.addScaledVector(w.vel, dt);
    // a little wobble, so they read as lights and not as bullets
    w.mesh.position.x += Math.sin(game.time * 9 + w.ph) * dt * 1.5;
    w.mesh.position.y += Math.cos(game.time * 7 + w.ph) * dt * 1.5;
    w.mesh.scale.setScalar(Math.max(0.05, Math.min(1, w.life / 0.4)) * (0.85 + 0.15 * Math.sin(game.time * 20 + w.ph)));
    if (w.life <= 0) {
      scene.remove(w.mesh);
      kitWisps.splice(i, 1);
    }
  }

  // a wall of light, laid behind you as you go
  if (kitOn("trail") && kitTrailFrom && player.alive) {
    const dx = player.pos.x - kitTrailFrom.x;
    const dz = player.pos.z - kitTrailFrom.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.9) {
      const s = kitVal("trail");
      const m = new THREE.Mesh(TRAIL_GEO, sharedGlowMat("trail", kitTrailColour, 0.6, THREE.DoubleSide));
      m.position.set((player.pos.x + kitTrailFrom.x) / 2, Math.min(player.pos.y, kitTrailFrom.y), (player.pos.z + kitTrailFrom.z) / 2);
      m.rotation.y = Math.atan2(-dz, dx);
      m.scale.x = len + 0.05;
      m.raycast = () => {};
      scene.add(m);
      kitTrail.push({ mesh: m, ax: kitTrailFrom.x, az: kitTrailFrom.z, bx: player.pos.x, bz: player.pos.z, y: m.position.y, until: game.time + s.life, dps: s.dps });
      if (kitTrail.length > 90) scene.remove(kitTrail.shift().mesh);
      kitTrailFrom.copy(player.pos);
    }
  } else kitTrailFrom = null;
  for (let i = kitTrail.length - 1; i >= 0; i--) {
    const w = kitTrail[i];
    const left = w.until - game.time;
    w.mesh.scale.y = Math.max(0.01, Math.min(1, left / 0.5));
    if (left <= 0) {
      scene.remove(w.mesh);
      kitTrail.splice(i, 1);
    }
  }
  if (kitTrail.length && game.time >= kitTrailAt) {
    kitTrailAt = game.time + 0.2;
    for (const z of zombies) {
      if (z.friend || z.dying > 0 || z.rising > 0) continue;
      const px = z.group.position.x;
      const pz = z.group.position.z;
      for (const w of kitTrail) {
        if (Math.abs((z.y ?? 0) - w.y) > 2) continue;
        // how far from this piece of wall, along the ground
        const ex = w.bx - w.ax;
        const ez = w.bz - w.az;
        const k = Math.max(0, Math.min(1, ((px - w.ax) * ex + (pz - w.az) * ez) / (ex * ex + ez * ez || 1)));
        if (Math.hypot(w.ax + ex * k - px, w.az + ez * k - pz) > 0.9) continue;
        hurtQuietly(z, w.dps * 0.2);
        break;
      }
    }
  }

  // bees: the cloud chases the nearest zombie and stings everything in it, then comes home
  for (let i = kitSwarms.length - 1; i >= 0; i--) {
    const S = kitSwarms[i];
    const ending = game.time >= S.until;
    if (!ending && game.time >= S.lookAt) {
      S.lookAt = game.time + 0.3;
      const near = enemiesNear(S.at, 45);
      S.target = near.length ? near[0].z : null;
    }
    const t = !ending && S.target && !(S.target.dying > 0) ? S.target : null;
    _w1.set(t ? t.group.position.x : player.pos.x, t ? (t.y ?? 0) + 1.2 : player.pos.y + 1.6, t ? t.group.position.z : player.pos.z).sub(S.at);
    const d = _w1.length();
    if (d > 0.05) S.at.addScaledVector(_w1, Math.min(1, (10 * dt) / d));
    const pos = S.cloud.geometry.attributes.position.array;
    const r = S.s.r;
    for (let b = 0; b < SWARM_BEES; b++) {
      const ph = S.seed + b * 2.399;
      const rr = r * (0.2 + 0.8 * ((b * 0.618) % 1));
      pos[b * 3] = S.at.x + Math.sin(game.time * (3 + (b % 5)) + ph) * rr;
      pos[b * 3 + 1] = S.at.y + Math.sin(game.time * (5 + (b % 3)) + ph * 1.7) * rr * 0.45;
      pos[b * 3 + 2] = S.at.z + Math.cos(game.time * (3.5 + (b % 4)) + ph) * rr;
    }
    S.cloud.geometry.attributes.position.needsUpdate = true;
    if (!ending && game.time >= S.tickAt) {
      S.tickAt = game.time + 0.25;
      for (const { z } of enemiesNear(S.at, r)) hurtQuietly(z, S.s.dps * 0.25);
    }
    if ((ending && d < 1.5) || game.time > S.until + 4) {
      scene.remove(S.cloud);
      S.cloud.geometry.dispose();
      S.cloud.material.dispose();
      kitSwarms.splice(i, 1);
    }
  }

  // whirlwinds: everything in reach dragged round and in, and what reaches the eye ground down
  for (let i = kitWinds.length - 1; i >= 0; i--) {
    const W = kitWinds[i];
    const parts = W.mesh.children;
    for (let k = 0; k < parts.length; k++) parts[k].rotation.y += dt * (7 - k * 2);
    W.mesh.rotation.z = Math.sin(game.time * 2.3) * 0.06;
    for (const z of zombies) {
      if (z.friend || z.dying > 0 || z.rising > 0) continue;
      const dx = W.at.x - z.group.position.x;
      const dz = W.at.z - z.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d > W.s.r || d < 0.7 || Math.abs((z.y ?? 0) - W.at.y) > 6) continue;
      const step = Math.min(d - 0.6, 8 * dt);
      z.group.position.x += (dx / d) * step - (dz / d) * 3 * dt;
      z.group.position.z += (dz / d) * step + (dx / d) * 3 * dt;
    }
    if (game.time >= W.tickAt) {
      W.tickAt = game.time + 0.25;
      for (const { z } of enemiesNear(W.at, 3.5)) hurtQuietly(z, W.s.dps * 0.25);
      fx.dirt(W.at, 3);
    }
    if (game.time >= W.until) {
      for (const { z } of enemiesNear(W.at, 4)) kitHit(z, 4);
      fx.explosion(new THREE.Vector3(W.at.x, W.at.y + 1.5, W.at.z), 3, W.colour);
      dispose(W.mesh);
      kitWinds.splice(i, 1);
    }
  }

  // crystal spikes: up in a flash, a moment standing, and down again
  for (let i = kitSpikes.length - 1; i >= 0; i--) {
    const sp = kitSpikes[i];
    sp.t += dt;
    sp.mesh.scale.y = Math.max(0.01, sp.t < 0.12 ? sp.t / 0.12 : sp.t < 1.3 ? 1 : 1 - (sp.t - 1.3) / 0.4);
    if (sp.t >= 1.7) {
      scene.remove(sp.mesh);
      kitSpikes.splice(i, 1);
    }
  }

  // tangles: dragged into one knot on your strings, then held there
  for (let i = kitTangles.length - 1; i >= 0; i--) {
    const T = kitTangles[i];
    _w1.set(player.pos.x, player.pos.y + 1.3 * heroHeight(), player.pos.z);
    const pulling = game.time < T.pullUntil;
    for (let k = 0; k < T.caught.length; k++) {
      const z = T.caught[k];
      const m = T.strings[k];
      if (z.dying > 0 || z.friend || !zombies.includes(z)) {
        m.visible = false;
        continue;
      }
      if (pulling) {
        const dx = T.knot.x - z.group.position.x;
        const dz = T.knot.z - z.group.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.8) {
          const step = Math.min(d - 0.7, 14 * dt);
          z.group.position.x += (dx / d) * step;
          z.group.position.z += (dz / d) * step;
        }
      }
      _w2.set(z.group.position.x, (z.y ?? 0) + 1.3, z.group.position.z);
      m.position.copy(_w1).lerp(_w2, 0.5);
      m.scale.set(0.03, 0.03, Math.max(0.1, _w1.distanceTo(_w2)));
      m.lookAt(_w2);
    }
    if (!pulling && !T.tied) {
      T.tied = true;
      for (const z of T.caught) if (!(z.dying > 0) && !z.friend && zombies.includes(z)) kitHit(z, T.s.m);
      fx.explosion(new THREE.Vector3(T.knot.x, T.knot.y + 1.1, T.knot.z), 2.5, T.colour);
      sfx.explosion(T.knot);
    }
    if (game.time >= T.until) {
      for (const m of T.strings) scene.remove(m);
      kitTangles.splice(i, 1);
    }
  }

  // anchors: down out of the sky, into the ground, and hauled back up
  for (let i = kitAnchors.length - 1; i >= 0; i--) {
    const A = kitAnchors[i];
    if (!A.landedAt) {
      const k = Math.min(1, (game.time - A.t0) / 0.6);
      A.mesh.position.y = A.at.y + 26 * (1 - k * k) - 0.6 * k;
      if (k >= 1) {
        A.landedAt = game.time;
        anchorLands(A);
      }
    } else {
      const since = game.time - A.landedAt;
      if (since > 1.4) A.mesh.position.y = A.at.y - 0.6 + (since - 1.4) ** 2 * 14;
      if (since > 2.8) {
        scene.remove(A.mesh);
        kitAnchors.splice(i, 1);
      }
    }
  }
}

/** Everything the originals' moves left in the world, gone. */
function clearOriginals() {
  for (const L of kitLobs.splice(0)) scene.remove(L.mesh);
  for (const c of kitClocks.splice(0)) dispose(c.group);
  for (const w of kitWisps.splice(0)) scene.remove(w.mesh);
  for (const w of kitTrail.splice(0)) scene.remove(w.mesh);
  for (const S of kitSwarms.splice(0)) {
    scene.remove(S.cloud);
    S.cloud.geometry.dispose();
    S.cloud.material.dispose();
  }
  for (const W of kitWinds.splice(0)) dispose(W.mesh);
  for (const sp of kitSpikes.splice(0)) scene.remove(sp.mesh);
  for (const T of kitTangles.splice(0)) for (const m of T.strings) scene.remove(m);
  for (const A of kitAnchors.splice(0)) scene.remove(A.mesh);
  for (const p of kitPuppets.splice(0)) for (const m of p.strings) scene.remove(m);
  kitTrailFrom = null;
  hero.gustUntil = 0;
  if (wispRing) wispRing.visible = false;
}

const _boulderAhead = new THREE.Vector3();
function updateKit(dt) {
  const k = kitOf();
  // a timed move belongs to the skin that started it: change skin and it stops
  if (hero.kitSkin && hero.kitSkin !== wallet.equipped) {
    hero.kitTimers = {};
    hero.kitVals = {};
    hero.kitSkin = null;
  }

  // charging: anything run into is finished
  if (kitOn("dash")) {
    for (const { z } of enemiesNear(player.pos, 1.8 * heroHeight())) {
      spatter(z.group.position, new THREE.Vector3(0, 1, 0), 10);
      killZombie(z);
    }
  }
  // spinning: everything in reach, a quarter of a second at a time
  if (kitOn("spin") && game.time >= kitSpinAt) {
    kitSpinAt = game.time + 0.25;
    const sp = kitVal("spin");
    for (const { z } of enemiesNear(player.pos, sp.r)) hurtQuietly(z, sp.dps * 0.25);
  }
  // a storm: a strike on something in reach, several times a second
  if (kitOn("storm") && game.time >= kitStormAt) {
    kitStormAt = game.time + 0.16;
    const st = kitVal("storm");
    const near = enemiesNear(player.pos, st.r);
    if (near.length) {
      const { z } = near[(Math.random() * near.length) | 0];
      const top = new THREE.Vector3(z.group.position.x + (Math.random() - 0.5) * 2, (z.y ?? 0) + 18, z.group.position.z);
      beam(top, new THREE.Vector3(z.group.position.x, (z.y ?? 0) + 1, z.group.position.z), k?.color ?? 0xfff8a0, 0.1);
      kitHit(z, st.m);
    }
  }

  // the always-on kinds
  const pass = kitPass();
  if (pass && player.alive) {
    if (pass.kind === "regen") player.hp = Math.min(player.maxHp, player.hp + pass.h * dt);
    if (pass.kind === "aura" && game.time >= kitAuraAt) {
      kitAuraAt = game.time + 0.25;
      for (const { z } of enemiesNear(player.pos, pass.r)) hurtQuietly(z, pass.dps * 0.25);
    }
  }

  // a shield or a spin, seen from outside: a bubble round you
  const shielded = kitOn("shield") || kitOn("spin");
  if (shielded && !kitBubble) {
    kitBubble = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 16), glowMat(0xffffff, 0.22));
    kitBubble.raycast = () => {};
    scene.add(kitBubble);
  }
  if (kitBubble) {
    kitBubble.visible = shielded;
    if (shielded) {
      kitBubble.material.color.set(k?.color ?? 0xa0d8ff);
      kitBubble.position.set(player.pos.x, player.pos.y + 0.95 * heroHeight(), player.pos.z);
      kitBubble.scale.setScalar(heroHeight() * (kitOn("spin") ? 1.5 + 0.1 * Math.sin(game.time * 20) : 1));
    }
  }

  // rockets, one after another
  if (kitVolley && game.time >= kitVolley.nextAt) {
    const near = enemiesNear(player.pos, 45);
    const target = near.length ? near[kitVolley.sent % near.length].z : null;
    const from = chestAt().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.5, (Math.random() - 0.5) * 0.6));
    camera.getWorldDirection(camDir);
    launchMachineRocket(from, target, Math.atan2(camDir.x, camDir.z));
    kitVolley.sent++;
    kitVolley.nextAt = game.time + 0.1;
    if (--kitVolley.left <= 0) kitVolley = null;
  }

  // moves that land a moment later
  for (let i = kitQueue.length - 1; i >= 0; i--) {
    if (game.time < kitQueue[i].at) continue;
    const q = kitQueue.splice(i, 1)[0];
    q.run();
  }

  // meteors falling
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    if (game.time < m.start) continue;
    m.mesh.visible = true;
    const t = Math.min(1, (game.time - m.start) / 0.75);
    m.mesh.position.lerpVectors(m.from, new THREE.Vector3(m.at.x, m.at.y + 0.3, m.at.z), t * t);
    if (t >= 1) {
      explode(new THREE.Vector3(m.at.x, m.at.y + 0.5, m.at.z), 3.5, plainHp() * 6, 0, m.colour, { power: true });
      dispose(m.mesh);
      meteors.splice(i, 1);
    }
  }

  // black holes and webs: everything near dragged in, then crushed — or held
  for (let i = kitHoles.length - 1; i >= 0; i--) {
    const h = kitHoles[i];
    h.halo.rotation.z += dt * 6;
    for (const { z } of enemiesNear(h.at, h.reach)) {
      const g = z.group.position;
      const dx = h.at.x - g.x;
      const dz = h.at.z - g.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.6) {
        const step = Math.min(d - 0.5, (h.kind === "web" ? 18 : 9) * dt);
        g.x += (dx / d) * step;
        g.z += (dz / d) * step;
      }
      if (h.kind === "hole") hurtQuietly(z, plainHp() * 0.4 * dt);
    }
    if (game.time >= h.until) {
      closeHole(h, true);
      kitHoles.splice(i, 1);
    }
  }

  // pools: burning whatever stands in them — or, an icy one, freezing it
  for (let i = kitZones.length - 1; i >= 0; i--) {
    const zn = kitZones[i];
    zn.mesh.material.opacity = 0.25 + 0.12 * Math.sin(game.time * 6 + i);
    if (game.time >= zn.tickAt) {
      zn.tickAt = game.time + 0.25;
      for (const { z } of enemiesNear(zn.at, zn.r)) {
        if (zn.freeze) z.frozenUntil = Math.max(z.frozenUntil ?? 0, game.time + 0.6);
        else hurtQuietly(z, zn.dps * 0.25);
      }
    }
    if (game.time >= zn.until) {
      dispose(zn.mesh);
      zn.fire?.remove();
      kitZones.splice(i, 1);
    }
  }

  // boulders rolling: everything in their way is flattened, and a wall ends them
  for (let i = kitBoulders.length - 1; i >= 0; i--) {
    const b = kitBoulders[i];
    const step = 20 * dt;
    raycaster.set(b.mesh.position, b.dir);
    raycaster.far = step + 0.9;
    const wall = raycaster.intersectObjects(blockers, false)[0];
    raycaster.far = 180;
    b.mesh.position.addScaledVector(b.dir, step);
    _boulderAhead.set(b.dir.z, 0, -b.dir.x);
    b.mesh.rotateOnWorldAxis(_boulderAhead, step / 0.9);
    b.left -= step;
    for (const { z } of enemiesNear(b.mesh.position, 1.8)) {
      spatter(z.group.position, b.dir, 8);
      killZombie(z);
    }
    if (wall || b.left <= 0) {
      explode(b.mesh.position.clone(), 4, plainHp() * 6, 0, 0xc0a080, { power: true });
      dispose(b.mesh);
      kitBoulders.splice(i, 1);
    }
  }

  // rings fading out
  for (let i = kitFx.length - 1; i >= 0; i--) {
    const f = kitFx[i];
    f.life -= dt;
    const t = 1 - f.life / f.max;
    f.mesh.scale.setScalar(Math.max(0.1, f.radius * Math.min(1, t * 2.5)));
    f.mesh.material.opacity = 0.8 * Math.max(0, f.life / f.max);
    if (f.life <= 0) {
      dispose(f.mesh);
      kitFx.splice(i, 1);
    }
  }

  // and what the twelve originals set going
  updateOriginals(dt);
}

/** Everything a kit move left in the world, gone: a new game, the lobby. */
function clearKit() {
  for (const f of kitFx.splice(0)) dispose(f.mesh);
  for (const m of meteors.splice(0)) dispose(m.mesh);
  for (const zn of kitZones.splice(0)) {
    dispose(zn.mesh);
    zn.fire?.remove();
  }
  clearOriginals();
  for (const b of kitBoulders.splice(0)) dispose(b.mesh);
  for (const h of kitHoles.splice(0)) closeHole(h, false);
  kitQueue.length = 0;
  if (kitBubble) kitBubble.visible = false;
  kitVolley = null;
}

/* ── every frame ── */

function updateHero(dt) {
  const k = heroKey();

  // a skin changed under a running power: the song stops with it
  if (k !== "squid") hero.singing = false;

  if (hero.singing) {
    for (const z of zombies) {
      if (z.friend || z.dying > 0 || z.rising > 0) continue;
      const dx = z.group.position.x - player.pos.x;
      const dz = z.group.position.z - player.pos.z;
      if (dx * dx + dz * dz > SING_RANGE * SING_RANGE || Math.abs((z.y ?? 0) - player.pos.y) > 3) continue;
      hurtQuietly(z, SING_DPS * dt);
    }
    if (game.time >= hero.noteAt) {
      hero.noteAt = game.time + 0.32;
      sfx.hero("note", SING_NOTES[(Math.random() * SING_NOTES.length) | 0] * (0.97 + Math.random() * 0.05));
      spawnNote();
    }
  }
  showSingRing(hero.singing);
  updateNotes(dt);
  updateBeams(dt);
  updateMachines(dt);
  updateKit(dt);

  // Cannonball: anything rolled into is finished
  const rolling = rollingActive();
  if (rolling) {
    for (const z of [...zombies]) {
      if (z.friend || z.dying > 0 || z.rising > 0) continue;
      const dx = z.group.position.x - player.pos.x;
      const dz = z.group.position.z - player.pos.z;
      if (dx * dx + dz * dz > ROLL_REACH * ROLL_REACH || Math.abs((z.y ?? 0) - player.pos.y) > 2) continue;
      spatter(z.group.position, new THREE.Vector3(0, 1, 0), 10);
      killZombie(z);
    }
    if (game.time >= hero.rollSound) {
      hero.rollSound = game.time + 0.3;
      sfx.hero("roll");
    }
  }
  // curled up, there is nothing in your hands
  vmRoot.visible = !rolling;
  updateRollBall(dt, rolling);
  // the roll is over: back to whichever view you were in
  if (!rolling && hero.rollView != null) {
    view.mode = hero.rollView;
    hero.rollView = null;
  }

  // Space Squirrel: back on the ground, and everything round it goes
  if (hero.flying && game.time - hero.flyStart > 0.4 && player.grounded) {
    hero.flying = false;
    explode(new THREE.Vector3(player.pos.x, player.pos.y + 0.5, player.pos.z), 14, 2500, 0, null, { power: true });
    banner("CRASH LANDING", 1200);
  }
}

/*
 * The ball Cannonball becomes: the same banded yellow shell, all the way
 * round, rolling the way you are moving. The body is hidden while it is out.
 */
let rollBall = null;
const _rollAxis = new THREE.Vector3();

function makeRollBall() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0xf3c74a, roughness: 0.35, metalness: 0.25 });
  const band = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.5 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 28, 18), shell);
  ball.castShadow = true;
  g.add(ball);
  for (const r of [0, Math.PI / 3, -Math.PI / 3]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.625, 0.03, 8, 40), band);
    ring.rotation.y = r;
    g.add(ring);
  }
  const mark = new THREE.Mesh(
    new THREE.CircleGeometry(0.12, 20),
    new THREE.MeshStandardMaterial({ color: 0x8fd23a, emissive: 0x8fd23a, emissiveIntensity: 1.2 }),
  );
  mark.position.z = 0.63;
  g.add(mark);
  g.traverse((o) => (o.raycast = () => {}));
  scene.add(g);
  return g;
}

/*
 * Cannonball's roll shows you from outside, which needs your body and the
 * ball — and building them, and compiling their shaders, the moment Z went
 * down was a stall of a second or more on a tablet. With Cannonball on they
 * are made as the run starts instead, out of sight, and compiled there.
 */
function warmRoll() {
  if (!isHero("cannon")) return;
  if (!rollBall) rollBall = makeRollBall();
  if (!playerBody || bodySkinId !== wallet.equipped) {
    if (playerBody) scene.remove(playerBody);
    buildPlayerBody();
  }
  const parked = [rollBall, playerBody];
  for (const o of parked) {
    o.visible = true;
    o.position.set(0, -500, 0);
  }
  try {
    renderer.compile(scene, viewCam);
  } catch {
    /* compiling early is a nicety; the first roll compiles it otherwise */
  }
  for (const o of parked) o.visible = false;
}

function updateRollBall(dt, rolling) {
  if (rolling && !rollBall) rollBall = makeRollBall();
  if (!rollBall) return;
  rollBall.visible = rolling;
  if (!rolling) return;
  rollBall.position.set(player.pos.x, player.pos.y + 0.62, player.pos.z);
  const v = Math.hypot(player.vel.x, player.vel.z);
  if (v > 0.05) {
    // rolling, not sliding: it turns as far as it has travelled over its radius
    _rollAxis.set(player.vel.z / v, 0, -player.vel.x / v);
    rollBall.rotateOnWorldAxis(_rollAxis, (v * dt) / 0.62);
  }
  if (playerBody) playerBody.visible = false;
}

/** The Z readout beside the E one: what the skin's own power is doing. */
function updateHeroHud() {
  const el = $("hero-btn");
  const ab = heroAbility();
  const show = !!ab && (game.running || game.over) && !inLobby;
  el.classList.toggle("hidden", !show);
  document.body.classList.toggle("has-hero", show);
  $("t-hero")?.classList.toggle("hidden", !(show && ab?.z));
  if (!show) return;
  const k = heroKey();
  let state = "";
  let ready = true;
  let live = false;
  const left = (t) => `${Math.max(0, Math.ceil(t - game.time))}s`;
  if (k === "crab") {
    state = `${hero.rays} LEFT`;
    ready = hero.rays > 0;
  } else if (k === "squid") {
    live = hero.singing;
    if (live) state = "SINGING";
  } else if (k === "tiny") {
    const out = machines.find((m) => !m.ending);
    live = !!out;
    ready = game.time >= hero.machineReadyAt;
    state = out ? out.def.name.toUpperCase() : ready ? "READY" : left(hero.machineReadyAt);
  } else if (k === "cannon") {
    live = rollingActive();
    ready = game.time >= (hero.rollReadyAt ?? 0);
    state = live ? left(hero.rollUntil) : ready ? "READY" : left(hero.rollReadyAt);
  } else if (kitOf()?.z?.length) {
    // running: until the last of its timed moves ends; then the wait, then READY
    const until = hero.kitSkin === wallet.equipped ? Math.max(0, ...Object.values(hero.kitTimers)) : 0;
    live = until > game.time;
    ready = game.time >= hero.kitReadyAt;
    state = live ? left(until) : ready ? "READY" : left(hero.kitReadyAt);
  } else if (k === "squirrel") {
    live = hero.flying;
    state = hero.saveUsed ? "USED" : "READY";
    ready = !hero.saveUsed;
  } else if (k === "flame" && game.time < hero.hasteUntil) {
    live = true;
    state = left(hero.hasteUntil);
  }
  el.querySelector(".pk").textContent = ab.z ? "Z" : "★";
  el.querySelector(".pn").textContent = state ? `${ab.name.toUpperCase()} · ${state}` : ab.name.toUpperCase();
  el.classList.toggle("active", live);
  el.classList.toggle("ready", ready && !live);
  el.classList.toggle("spent", !ready && !live);
}

/*
 * What is in your hands, twice: Quad Brawler's second gun and second knife,
 * or two more blades either side of the knife for Claw Tiger's claw. Each is
 * a child of the model it copies, so every sway, kick and reload dip of the
 * real one carries it too. Rebuilt only when the skin changes.
 */
function syncHeroHands(...vms) {
  const k = heroKey();
  for (const vm of vms) {
    if (!vm) continue;
    const want = k === "quad" ? "quad" : k === "claw" && vm === viewmodels.knife ? "claw" : "";
    if ((vm.userData.copies ?? "") === want) continue;
    for (const c of vm.children.filter((c) => c.userData.heroCopy)) vm.remove(c);
    vm.userData.copies = want;
    if (!want) continue;
    const base = vm.children.filter((c) => !c.userData.heroCopy);
    const offsets = want === "quad" ? [[-0.52, 0, 0, 0]] : [[-0.04, 0.012, 0, 0.2], [0.04, 0.012, 0, -0.2]];
    for (const [x, y, zz, rz] of offsets) {
      const copy = new THREE.Group();
      for (const ch of base) copy.add(ch.clone(true));
      copy.position.set(x, y, zz);
      copy.rotation.z = rz;
      copy.userData.heroCopy = true;
      vm.add(copy);
    }
  }
}

function startReload() {
  const w = curWeapon();
  if (w.melee) return; // nothing to load
  if (w.infinite) return; // and nothing to load it from
  tut?.note("reload"); // asked for, even with a full magazine
  if (game.reloadTimer > 0 || curSlot().mag >= w.mag || curSlot().reserve <= 0) return;
  game.reloadTimer = w.reload * (hasPerk("speed") ? 0.5 : 1);
  // how long this reload is in all, so the hands can be shown partway through it
  game.reloadTotal = game.reloadTimer;
  game.inspectT = -1;
  sfx.reload();
  syncHud();
}

function finishReload() {
  const w = curWeapon();
  const need = w.mag - curSlot().mag;
  const take = Math.min(need, curSlot().reserve);
  curSlot().mag += take;
  curSlot().reserve -= take;
  syncHud();
}

function switchWeapon(index) {
  if (!game.slots[index] || index === game.weapon) return;
  viewmodels[curSlot().id].visible = false;
  game.weapon = index;
  viewmodels[curSlot().id].visible = true;
  game.reloadTimer = 0;
  game.cooldown = 0.25;
  sfx.swap();
  renderLoadout();
  syncHud();
}

// ── waves ────────────────────────────────────────────────────────
function startWave(n) {
  game.wave = n;
  game.toSpawn = Math.round((5 + n * 3) * game.diff.count);
  heroNewRound(game.toSpawn);
  game.spawnTimer = 0;
  banner(`WAVE ${n}`);
  syncHud();
  emit("wave:start", { wave: n });
}

// ── movement + collision ─────────────────────────────────────────
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const wish = new THREE.Vector3();

function movePlayer(dt) {
  if (touchMode) camera.rotation.set(pitch, yaw, 0, "YXZ");
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  right.crossVectors(forward, camera.up).normalize();

  wish.set(0, 0, 0);
  if (touchMode) {
    wish.addScaledVector(forward, -move2d.y);
    wish.addScaledVector(right, move2d.x);
    isRunning = -move2d.y > 0.85;
  }
  if (keys.has("KeyW")) wish.add(forward);
  if (keys.has("KeyS")) wish.sub(forward);
  if (keys.has("KeyD")) wish.add(right);
  if (keys.has("KeyA")) wish.sub(right);

  // Walking matches a shambling zombie, so a crowd genuinely closes on you.
  // Running is the double-tap on W (Shift works too) and is the only way out.
  const moving = wish.lengthSq() > 0;
  crouching = touchMode
    ? crouchHeld
    : keys.has("ShiftLeft") || keys.has("ShiftRight");

  // Double-tapping W starts a run instantly; simply holding it for half a
  // second does too, so a run can never be lost mid-fight. Firing has no
  // effect on either — you can shoot the whole way.
  if (keys.has("KeyW") && game.time - wHeldSince > HOLD_TO_RUN) isRunning = true;
  const running = !crouching && isRunning;
  const speed =
    (crouching ? CROUCH_SPEED : running ? RUN_SPEED : WALK_SPEED) *
    (powerActive("sprint") ? powerAmount("sprint") : 1) *
    heroSpeed() *
    (hasPerk("stamin") ? 1.5 : 1) *
    (aiming() ? AIM_WALK : 1);

  if (moving) wish.normalize().multiplyScalar(speed);

  // smooth acceleration — instant velocity feels slippery
  player.vel.lerp(wish, Math.min(1, dt * 14));
  player.pos.addScaledVector(player.vel, dt);

  // vertical
  player.vy -= GRAVITY * dt;
  const wasY = player.pos.y;
  player.pos.y += player.vy * dt;

  if (player.vy > 0) {
    const roof = ceilingAt(player.pos, PLAYER_R, wasY);
    if (player.pos.y + EYE + 0.15 > roof) {
      player.pos.y = Math.max(wasY, roof - EYE - 0.15);
      player.vy = 0;
    }
  }

  // arena bounds
  const limit = HALF - 0.8;
  player.pos.x = THREE.MathUtils.clamp(player.pos.x, -limit, limit);
  player.pos.z = THREE.MathUtils.clamp(player.pos.z, -limit, limit);

  // only things taller than the feet block you — the rest you land on
  pushOut(player.pos, PLAYER_R, player.pos.y);
  /*
   * ...and then the bus puts you back. Driving past a building, the static
   * push-out was shoving passengers sideways through the bus wall and off the
   * deck, which is the "it leaves you behind between the houses" case: you
   * were not left behind, you were pushed out of it.
   */
  busBlockOutside(player.pos, PLAYER_R);
  if (bus.riding) {
    busPushOut(player.pos, PLAYER_R);
    // wherever you have walked to on the deck is where you are standing now
    bus.seat = busLocal(player.pos.x, player.pos.z);
  }

  /*
   * The bus deck, which the obstacle grid knows nothing about because it
   * moves. Whichever is higher — the ground or the deck — is what you are
   * standing on.
   */
  const onBus = busCollide(player.pos, PLAYER_R);
  const floorY = Math.max(
    groundHeightAt(player.pos, PLAYER_R, player.pos.y),
    onBus && !onBus.blocked ? onBus.floor : 0,
  );
  if (player.pos.y <= floorY) {
    player.pos.y = floorY;
    player.vy = 0;
    player.grounded = true;
  } else {
    player.grounded = false;
  }

  // head bob while grounded and moving
  const speedNow = player.vel.length();
  const bobWas = Math.sin(player.bob);
  player.bob += dt * speedNow * 1.5;
  // a footfall every time the bob passes through the middle
  if (player.grounded && speedNow > 0.8 && Math.sign(Math.sin(player.bob)) !== Math.sign(bobWas)) sfx.step(speedNow > WALK_SPEED * 1.5);
  const bobAmount = player.grounded ? Math.sin(player.bob) * 0.035 : 0;

  // ease between standing and sitting rather than snapping
  // a Special OP skin may stand shorter or taller — or be a ball on the ground
  const targetEye = rollingActive() ? 0.75 : (crouching ? CROUCH_EYE : EYE) * heroHeight();
  eyeHeight += (targetEye - eyeHeight) * Math.min(1, dt * 11);

  /*
   * Three ways of looking at yourself. First person is the eye; the other two
   * pull the camera back along the way you are facing — behind you, or in
   * front and turned round.
   *
   * Pulling back is done by hand rather than by moving the rig, because the
   * aim, the viewmodel and the shot all read the camera's direction, and every
   * one of them still works if only its position moves.
   */
  const eyeAt = new THREE.Vector3(
    player.pos.x,
    player.pos.y + eyeHeight + bobAmount,
    player.pos.z,
  );
  camera.position.copy(eyeAt);

  // whatever the view, aiming is always from the eye and along the mouse
  camera.getWorldDirection(camDir);

  viewCam.fov = camera.fov;
  viewCam.aspect = camera.aspect;

  if (view.mode === 0) {
    viewCam.position.copy(camera.position);
    viewCam.quaternion.copy(camera.quaternion);
  } else {
    const back = view.mode === 1 ? -1 : 1; // behind you, or out in front
    const want = eyeAt.clone().addScaledVector(camDir, back * VIEWS[view.mode].dist);
    want.y += VIEWS[view.mode].lift;

    // do not sit inside a wall to show you your own back
    viewCam.position.copy(pushOutCopy(want, 0.5, player.pos.y));
    viewCam.lookAt(eyeAt);
  }
  viewCam.updateProjectionMatrix();
  /*
   * Whichever way you are looking, what is in your hands is only drawn in
   * first person.
   *
   * Q stabs with whatever you are holding, so for the length of the thrust the
   * knife is shown and the gun is put away behind it. Without that swap the one
   * weapon with a swing of its own would be the one weapon you never see
   * swing — you would hear the stab and watch a rifle sit still.
   */
  /*
   * This decides it for ALL of them, every frame, rather than trusting each
   * place that changes weapons to have put the last one away.
   *
   * Nine different places used to set a viewmodel's visibility — switching,
   * the box, a wall buy, dropping, picking up, starting a run —
   * and every one of them had to remember to hide the outgoing gun. Two did
   * not. `resetGame` showed the pistol by name, which stopped being the gun
   * you start with the moment starter weapons let you choose; and picking one
   * up off the floor never hid what you were already holding. Both left two
   * guns drawn over each other, which is most visible during a reload, when
   * one of them dips and uncovers the other.
   *
   * Setting a boolean on thirty-eight groups costs nothing, and it makes the
   * bug unrepeatable rather than fixed twice.
   */
  syncViewmodels();

  /*
   * You, seen from outside.
   *
   * There was never a player body in this game — a first-person shooter does
   * not need one, so nothing was ever built. Which meant switching to third
   * person moved the camera behind a person who did not exist, and you saw an
   * empty street. The body is built the first time it is needed and then just
   * follows you about, wearing whatever skin you have equipped.
   */
  if (view.mode !== 0 && player.alive) {
    // a change of skin means a change of body
    if (playerBody && bodySkinId !== wallet.equipped) {
      scene.remove(playerBody);
      playerBody = null;
    }
    if (!playerBody) buildPlayerBody();
    playerBody.visible = true;
    playerBody.position.set(player.pos.x, player.pos.y, player.pos.z);
    // face the way you are looking, flattened: the body does not tip forward
    playerBody.rotation.y = Math.atan2(camDir.x, camDir.z);
    // as tall as a giant's power makes you, and head over heels while rolling
    playerBody.scale.setScalar(heroHeight());
    playerBody.rotation.x = rollingActive() ? game.time * 9 : 0;

    // legs walk when you do, and the whole thing crouches when you crouch
    const speed = Math.hypot(player.vel.x, player.vel.z);
    bodyStep += dt * Math.min(speed, 7) * 1.7;
    const ud = playerBody.userData;
    poseSoldier(ud.rig, {
      speed,
      phase: bodyStep,
      crouch: crouching ? 1 : 0,
      aimPitch: -Math.asin(THREE.MathUtils.clamp(camDir.y, -1, 1)),
      gun: ud.gun,
      gripR: ud.gripR,
      gripL: ud.gripL,
    }, game.time);
  } else if (playerBody) {
    playerBody.visible = false;
  }
}

/** pushOut, but on a copy — the real one moves what you hand it. */
function pushOutCopy(pos, radius, feetY) {
  const p = pos.clone();
  pushOut(p, radius, feetY);
  return p;
}

// ── zombie ai ────────────────────────────────────────────────────

/* How close a zombie must get, along the ground, before it leaps up to you. */
const LEAP_REACH = 4.5;

/*
 * A leap that lands where it is aimed: up to clear the target height with a
 * little to spare, across at whatever speed covers the distance in exactly
 * the time it is in the air.
 */
function startLeap(z, g, tx, tz, ty) {
  const dx = tx - g.position.x;
  const dz = tz - g.position.z;
  const rise = Math.max(0.3, ty - z.y);
  const spare = 0.55;
  const vy = Math.sqrt(2 * GRAVITY * (rise + spare));
  const flight = vy / GRAVITY + Math.sqrt((2 * spare) / GRAVITY);
  z.vy = vy;
  z.leapVx = dx / flight;
  z.leapVz = dz / flight;
  z.leapT = flight + 0.1;
  z.grounded = false;
  z.jumpCd = 1.5;
}

/* Room overhead for the arc — a zombie under a floor does not try to jump through it. */
function leapRoom(g, z, rise) {
  return ceilingAt(g.position, z.radius, z.y) > z.y + rise + 0.55 + 1.8;
}
const toPlayer = new THREE.Vector3();
const sep = new THREE.Vector3();

function updateZombies(dt) {
  let stepsHeard = 0; // footfalls this frame: a crowd should not machine-gun them
  const friendsOut = zombies.some((z) => z.friend && !(z.dying > 0));
  // Cryo Burst stops them dead; Tar Field slows the whole horde.
  const hordeAll = powerActive("freeze") ? 0 : powerActive("slowfield") ? powerAmount("slowfield") : 1;

  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    const g = z.group;
    // and Tiny Genius's Ice Box stops the ones it caught: no walking, no striking
    const hordeK = (z.frozenUntil ?? 0) > game.time ? 0 : hordeAll;

    if (z.dying > 0) {
      z.dying += dt;
      /*
       * Finished by the Wind Cannon: there is no fall and no body. It locks
       * where it stands, crackles, and goes to ash in under a second.
       */
      if (z.dust) {
        if (!z.dustOff) {
          z.dustOff = true;
          unregisterZombie(z);
        }
        const k = Math.min(1, z.dying / 0.9);
        poseZombie(z.rig, { mode: "die", die: Math.min(z.dying, 0.2), kind: z.kind, crawler: z.crawler }, z.persona, game.time);
        z.rig.uniforms.uOpacity.value = 1 - k;
        z.rig.uniforms.uShock.value.setRGB(0.45, 0.8, 1).multiplyScalar((1 - k) * (1 + Math.random()));
        if (Math.random() < 0.5) fx.dirt(new THREE.Vector3(g.position.x, z.y + 0.3 + Math.random() * 1.3, g.position.z), 2);
        if (k >= 1) removeZombie(z, i);
        continue;
      }
      const fall = Math.min(1, z.dying / 1.3);

      /*
       * Going down like something that was standing, rather than a felled
       * tree.
       *
       * The old fall was one rotation about the middle over 1.3 seconds, which
       * is why every corpse dropped at the same speed, in the same direction,
       * perfectly straight. Three things fix that: the knees give before the
       * body does, so it sinks before it tips; the topple runs on an eased
       * curve, so it starts slow and arrives fast the way a falling weight
       * does; and each zombie gets its own lean and twist at spawn, so a pile
       * of them does not look like a row of dominoes.
       */
      // the fall itself is posed on the skeleton (src/gfx/anim.js); once it
      // has settled the body is left exactly as it landed
      if (!z.posedDead) {
        poseZombie(z.rig, { mode: "die", die: z.dying, kind: z.kind, halved: z.halved, crawler: z.crawler }, z.persona, game.time);
        if (z.dying > 2.2) z.posedDead = true;
      }
      // the red of the killing shot fades on the body too
      if (z.flash > 0) {
        z.flash = Math.max(0, z.flash - dt * 5);
        z.rig.uniforms.uFlash.value = z.flash;
      }
      g.position.y = z.y;

      // a half that has been cut off falls on its own, and keeps its spin
      if (z.topHalf) {
        const top = z.topHalf;
        z.topVel.y -= 14 * dt;
        top.position.addScaledVector(z.topVel, dt);
        top.rotation.x += z.topSpin.x * dt;
        top.rotation.y += z.topSpin.y * dt;
        top.rotation.z += z.topSpin.z * dt;
        if (top.position.y < 0.26) {
          top.position.y = 0.26;
          // it lands, slides a little and stops rolling
          z.topVel.set(z.topVel.x * 0.3, 0, z.topVel.z * 0.3);
          z.topSpin.multiplyScalar(0.3);
          if (!z.topLanded) {
            z.topLanded = true;
            bleedFrom(top.position, 10);
          }
        }
      }

      // A Reviver is only down, not out. Shoot the body to finish it.
      if (z.kind === "reviver" && !z.finished) {
        // out of lives: it stops getting up whether or not anyone shot it
        if ((z.revives ?? 0) >= REVIVES_MAX) {
          z.finished = true;
          unregisterZombie(z);
          z.dying = CORPSE_TIME;
          continue;
        }
        if (z.dying >= REVIVE_TIME) {
          z.revives = (z.revives ?? 0) + 1;
          z.dying = 0;
          z.alive = true;
          z.hp = z.maxHp * 0.6;
          g.rotation.x = 0;
          z.posedDead = false;
          spatter(g.position, new THREE.Vector3(0, 1, 0), 10);
          sfx.dig(g.position);
          continue;
        }
        continue; // stays targetable while down
      }

      // everything else lies there a while, then fades out
      if (z.dying > CORPSE_TIME) {
        const gone = Math.min(1, (z.dying - CORPSE_TIME) / 2);
        z.rig.uniforms.uOpacity.value = 1 - gone;
        if (gone >= 1) removeZombie(z, i);
      } else if (z.corpseCleared !== true && fall >= 1) {
        z.corpseCleared = true;
        unregisterZombie(z); // a body is scenery, not a target
      }
      continue;
    }

    // Clawing its way up out of the earth. It cannot move or strike until it
    // is out, but it can be shot the moment its head clears the ground.
    if (z.rising > 0) {
      z.rising -= dt;
      const k = Math.max(0, z.rising / RISE_TIME);
      z.y = -BURIED * k * k; // buried a while, then heaves out
      z.vy = 0;
      z.grounded = true;

      g.position.y = z.y;
      g.rotation.y = Math.atan2(
        player.pos.x - g.position.x,
        player.pos.z - g.position.z,
      );

      // scrabbling for purchase
      poseZombie(z.rig, { mode: "rise", rise: 1 - k, kind: z.kind, attack: -1, flinch: z.flash }, z.persona, game.time);

      if (Math.random() < dt * 7) {
        spatter(
          new THREE.Vector3(g.position.x, 0.15, g.position.z),
          new THREE.Vector3(0, 1, 0),
          2,
          dirtMat,
        );
      }
      continue;
    }

    // a Money Crab friend fights for you, and is moved by its own rules
    if (z.friend) {
      updateFriend(z, dt);
      continue;
    }

    // a new kind's own move — a leap, a spit, a boss's attack — takes the frame (src/enemies.js)
    if (z.special && specialStep(z, dt, hordeK)) continue;

    // Contact kill: anything that reaches you dies where it stands.
    // Ghost: they lose you entirely and wander off on their own bearing.
    const hidden = powerActive("cloak") || kitOn("vanish");
    toPlayer.set(
      (hidden ? g.position.x + Math.cos(z.wander) * 25 : lureActive() ? lure.x : player.pos.x) - g.position.x,
      0,
      (hidden ? g.position.z + Math.sin(z.wander) * 25 : lureActive() ? lure.z : player.pos.z) - g.position.z,
    );
    let dist = hidden ? 99 : toPlayer.length();
    /*
     * A Money Crab friend is a zombie that went over, and the horde goes for
     * it: any it is nearer than you, inside FRIEND_AGGRO, turn on it instead.
     */
    let prey = null;
    if (friendsOut && !hidden && !lureActive()) {
      let best = Math.min(dist, FRIEND_AGGRO) ** 2;
      for (const f of zombies) {
        if (!f.friend || f.dying > 0) continue;
        const fx2 = f.group.position.x - g.position.x;
        const fz2 = f.group.position.z - g.position.z;
        const d2 = fx2 * fx2 + fz2 * fz2;
        if (d2 < best) {
          best = d2;
          prey = f;
        }
      }
      if (prey) {
        toPlayer.set(prey.group.position.x - g.position.x, 0, prey.group.position.z - g.position.z);
        dist = Math.sqrt(best);
      }
    }
    toPlayer.normalize();

    // keep the horde from stacking into one body
    sep.set(0, 0, 0);
    for (const other of zombies) {
      if (other === z || other.dying) continue;
      const dx = g.position.x - other.group.position.x;
      const dz = g.position.z - other.group.position.z;
      const need = z.radius + other.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < need * need && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        sep.x += (dx / d) * (need - d);
        sep.z += (dz / d) * (need - d);
      }
    }

    /*
     * Steering around cover. They probe ahead toward you; if a wall is in
     * the way they fan out to either side and take the first clear heading
     * that still points roughly at you, committing to that side for a moment
     * so they don't dither in the corner of a building.
     */
    let mvx = toPlayer.x;
    let mvz = toPlayer.z;

    /*
     * Probing the path is the expensive part, so each zombie re-plans a few
     * times a second rather than every frame. Chasing you across open ground
     * still tracks continuously — that needs no probing at all.
     */
    z.flank -= dt;
    z.thinkCd -= dt;

    if (z.thinkCd <= 0) {
      z.thinkCd = 0.2 + Math.random() * 0.14;
      const gx = g.position.x;
      const gz = g.position.z;
      const rotate = (a) => ({
        x: toPlayer.x * Math.cos(a) - toPlayer.z * Math.sin(a),
        z: toPlayer.x * Math.sin(a) + toPlayer.z * Math.cos(a),
      });
      const clear = (d, reach) =>
        !pathBlocked(gx, gz, d.x, d.z, z.y, z.radius, reach);

      if (clear(toPlayer, Math.min(dist, 30))) {
        z.blocked = false; // the whole way is open
        z.flank = 0;
      } else {
        z.blocked = true;
        // Entering the flank: look both ways properly and take the open side,
        // then stay committed so it doesn't dither at a corner.
        if (z.flank <= 0) {
          const right = clear(rotate(1.25), 11);
          const left = clear(rotate(-1.25), 11);
          z.side = right && !left ? 1 : left && !right ? -1 : z.side;
          z.flank = 1.4;
        }

        let found = false;
        for (const spread of [0.45, 0.8, 1.15, 1.5, 1.9, 2.3, 2.7]) {
          for (const s of [z.side, -z.side]) {
            const d = rotate(spread * s);
            if (clear(d, 11)) {
              z.flankX = d.x;
              z.flankZ = d.z;
              found = true;
              break;
            }
          }
          if (found) break;
        }
        // Nothing open anywhere: slide along the wall on the committed side
        // rather than pressing uselessly into it. Openings turn up.
        if (!found) {
          const d = rotate(1.57 * z.side);
          z.flankX = d.x;
          z.flankZ = d.z;
        }
      }
    }

    if (z.blocked) {
      mvx = z.flankX;
      mvz = z.flankZ;
    }

    // held in the Wind Cannon's beam: it can hardly move, and cannot strike
    const held = (z.para ?? 0) > 0;
    if (held) z.para -= dt;
    else z.paraT = 0;
    const paraK = held ? 0.06 : 1;
    // caught by a Flame Head fireball: half speed for ten seconds
    const slowed = (z.slowUntil ?? 0) > game.time;
    const zSpeed = z.speed * (slowed ? 0.5 : 1);

    const keepAway = z.kind === "marksman" && dist < 26;
    // mid-leap it is carried by the leap, not walking, and nothing stops it
    const leaping = (z.leapT ?? 0) > 0;
    if (leaping) {
      z.leapT -= dt;
      g.position.x += z.leapVx * dt;
      g.position.z += z.leapVz * dt;
    } else if (keepAway) {
      const stunK0 = ((z.stun ?? 0) > 0 ? 0.25 : 1) * paraK;
      g.position.x -= mvx * zSpeed * hordeK * stunK0 * dt;
      g.position.z -= mvz * zSpeed * hordeK * stunK0 * dt;
    } else if (dist > 1.35) {
      const stunK = ((z.stun ?? 0) > 0 ? 0.25 : 1) * paraK;
      if ((z.stun ?? 0) > 0) z.stun -= dt;
      g.position.x += (mvx * zSpeed * hordeK * stunK + sep.x * 5) * dt;
      g.position.z += (mvz * zSpeed * hordeK * stunK + sep.z * 5) * dt;
    } else {
      g.position.x += sep.x * 4 * dt;
      g.position.z += sep.z * 4 * dt;

      z.attackCd -= dt;
      // can't claw you from the top of a crate
      if (prey && z.attackCd <= 0 && hordeK > 0 && !held && Math.abs(z.y - (prey.y ?? 0)) < 1.6) {
        z.attackCd = 1.05;
        z.attackT = 0;
        hurtFriend(prey, z.damage);
      } else if (!prey && z.attackCd <= 0 && hordeK > 0 && !held && Math.abs(z.y - player.pos.y) < 1.6) {
        z.attackCd = 1.05;
        z.attackT = 0; // the swing that goes with it
        if (Math.random() < 0.6) sfx.screech(new THREE.Vector3(g.position.x, z.y + 1.6, g.position.z), z.persona.seed / 100);
        hurtPlayer(z.damage, ZOMBIE_TYPES[z.kind]?.label ?? "a zombie");
        // Thorns: whatever reaches you pays for it
        if (powerActive("thorns")) {
          z.hp -= hitTaken(z, powerAmount("thorns"), null, null, false);
          z.flash = 1;
          spatter(g.position, new THREE.Vector3(0, 1, 0), 8);
          if (z.hp <= 0) killZombie(z);
        }
      }
    }

    const blockedBy = leaping ? 0 : pushOut(g.position, z.radius, z.y);
    const touching = blockedBy > 0;

    g.position.x = THREE.MathUtils.clamp(g.position.x, -HALF + 1, HALF - 1);
    g.position.z = THREE.MathUtils.clamp(g.position.z, -HALF + 1, HALF - 1);

    /*
     * Vertical pursuit. Getting above them buys time, not safety:
     *   within a floor  — they gather themselves and leap it
     *   beyond a floor  — they haul themselves bodily up the wall
     */
    const dy = player.pos.y - z.y;
    z.jumpCd -= dt;

    // nothing with no legs is going up a wall after you
    if (!prey && dy > FLOOR_RISE && touching && dist < 10 && !z.crawler) z.climbing = true;

    if (z.climbing) {
      if (dy < 0.4 || !touching) {
        // over the lip — drag itself onto the ledge rather than dropping off
        g.position.x += mvx * 0.7;
        g.position.z += mvz * 0.7;
        z.climbing = false;
        z.vy = 0;
      } else {
        z.y += CLIMB_SPEED * dt;
        z.vy = 0;
        z.grounded = false;
      }
    }

    // ── the hopper: bounds along, then throws itself at you ──
    if (z.kind === "hopper" && z.grounded && !z.climbing && !z.crawler) {
      z.hopCd = (z.hopCd ?? 0) - dt;
      if (z.hopCd <= 0) {
        const pounce = dist < 13;
        z.hopCd = pounce ? 1.6 : 0.7 + Math.random() * 0.5;
        z.vy = pounce ? 10.5 : 6.5;
        z.grounded = false;
        if (pounce) {
          g.position.x += mvx * 1.2;
          g.position.z += mvz * 1.2;
        }
      }
    }

    // ── the Marksman: hangs back and snipes ──
    if (z.kind === "marksman") {
      z.shotCd = (z.shotCd ?? 2) - dt;
      const clearShot =
        dist < 60 &&
        !pathBlocked(g.position.x, g.position.z, toPlayer.x, toPlayer.z, z.y, z.radius, Math.min(dist, 60));
      if (clearShot && z.shotCd <= 0 && !held && hordeK > 0) {
        z.shotCd = 3.2;
        z.reveal = 1.4; // half-invisible until it attacks
        tracer(
          new THREE.Vector3(g.position.x, z.y + 1.5, g.position.z),
          new THREE.Vector3(player.pos.x, player.pos.y + 1.3, player.pos.z),
        );
        sfx.shotAt(new THREE.Vector3(g.position.x, z.y + 1.5, g.position.z), "sniper", 0.85);
        /*
         * Half its shots go wide. A sniper that never misses is not a fight,
         * it is a tax on standing still — and seventy damage landing every
         * time from across the map gives you nothing to react to.
         */
        if (Math.random() < 0.5) {
          hurtPlayer(z.damage, ZOMBIE_TYPES.marksman.label);
        } else {
          spatter(
            new THREE.Vector3(player.pos.x + (Math.random() - 0.5) * 3, player.pos.y, player.pos.z + (Math.random() - 0.5) * 3),
            new THREE.Vector3(0, 1, 0), 4, dirtMat,
          );
        }
      }
    }

    if (!z.climbing) {
      /*
       * One jump, and it lands. Leaping straight up from wherever it stood,
       * again and again while still out of reach, is what made them bounce
       * their way towards you. Now a zombie waits until it is close enough,
       * works out the arc that puts it down beside you, and makes it once;
       * low cover in its way gets one hop that carries it over, not a hop on
       * the spot until it happens to drift across the top.
       */
      if (!prey && z.grounded && !leaping && !held && z.jumpCd <= 0 && !z.crawler) {
        const rise = blockedBy - z.y;
        const playerUp = Math.abs(player.pos.y - blockedBy) < 0.6;
        if (
          dy > 0.9 &&
          dy <= FLOOR_RISE &&
          dist < LEAP_REACH &&
          dist > 0.6 &&
          leapRoom(g, z, dy) &&
          !pathBlocked(g.position.x, g.position.z, toPlayer.x, toPlayer.z, player.pos.y, z.radius, dist)
        ) {
          // you are up there: a leap that comes down just short of you
          const stop = Math.min(0.55, dist * 0.3);
          startLeap(z, g, player.pos.x - toPlayer.x * stop, player.pos.z - toPlayer.z * stop, player.pos.y);
        } else if (touching && rise > STEP && (rise <= 1.6 || (playerUp && rise <= FLOOR_RISE)) && leapRoom(g, z, rise)) {
          // something in the way: up and over it in one go
          startLeap(z, g, g.position.x + mvx * 1.7, g.position.z + mvz * 1.7, blockedBy);
        }
      }

      z.vy -= GRAVITY * dt;
      const wasY = z.y;
      z.y += z.vy * dt;

      // A jump or a climb must stop at the underside of whatever is above.
      if (z.vy > 0) {
        const roof = ceilingAt(g.position, z.radius, wasY);
        if (z.y + 1.8 > roof) {
          z.y = Math.max(wasY, roof - 1.8);
          z.vy = 0;
          z.climbing = false;
        }
      }
      const zFloor = groundHeightAt(g.position, z.radius, z.y);
      if (z.y <= zFloor) {
        z.y = zFloor;
        z.vy = 0;
        z.grounded = true;
        z.leapT = 0; // landed: the leap is over
      } else {
        z.grounded = false;
      }
    }

    // face where it is actually going, not where you are
    g.rotation.y = Math.atan2(mvx, mvz);

    /*
     * The walk, and everything else it is doing, is posed on the skeleton
     * (src/gfx/anim.js): the shamble with its hips swaying and its arms loose,
     * the run of the fast ones, the climb, the swing at you and the flinch
     * when it is hit. The fast ones take longer strides rather than faster
     * steps, or they read as clockwork.
     */
    const fast = (z.kind === "runner" || z.kind === "finisher") && !z.crawler;
    z.phase += dt * zSpeed * hordeK * paraK * (fast ? 1.9 : z.crawler ? 4.2 : 3.4);
    // a footfall at each step, from the few close enough to hear
    const stepS = Math.sign(Math.sin(z.phase));
    if (stepS !== z.stepS) {
      z.stepS = stepS;
      if (z.grounded && dist < 16 && hordeK > 0 && !held && stepsHeard < 3) {
        stepsHeard++;
        sfx.shuffle(new THREE.Vector3(g.position.x, z.y + 0.1, g.position.z), z.kind === "bigdude" || z.kind === "fat");
      }
    }
    g.position.y = z.y;
    // the shadow at its feet belongs on the ground, not in the air with it
    if (z.rig.blob) z.rig.blob.visible = z.grounded && !z.climbing;
    if (z.attackT >= 0) z.attackT += dt;
    const swingAt = z.attackT >= 0 && z.attackT < 0.65 ? z.attackT / 0.65 : -1;
    if (swingAt < 0) z.attackT = -1;
    poseZombie(
      z.rig,
      {
        mode: z.climbing ? "climb" : !z.grounded ? "air" : hordeK === 0 ? "stand" : fast ? "run" : "walk",
        phase: z.phase,
        kind: z.kind,
        crawler: z.crawler,
        attack: swingAt,
        // in the beam it seizes: the whole body jerking, side to side
        flinch: held ? 0.3 + 0.3 * Math.abs(Math.sin(game.time * 47 + z.phase)) : z.flash,
        flinchSide: held ? (Math.sin(game.time * 31 + z.persona.seed) > 0 ? 1 : -1) : z.flinchSide ?? 1,
      },
      z.persona,
      game.time,
    );
    if ((z.frozenUntil ?? 0) > game.time) z.rig.uniforms.uShock.value.setRGB(0.42, 0.78, 1).multiplyScalar(0.6); // iced over
    else if (slowed && !held) z.rig.uniforms.uShock.value.setRGB(1, 0.42, 0.08).multiplyScalar(0.45);
    else z.rig.uniforms.uShock.value.setRGB(0.35, 0.75, 1).multiplyScalar(held ? 0.7 + Math.random() * 0.9 : 0);

    // hit flash
    if (z.flash > 0) {
      z.flash = Math.max(0, z.flash - dt * 5);
      z.rig.uniforms.uFlash.value = z.flash;
    }

    // the Marksman shows itself for a moment every time it fires
    if (z.kind === "marksman") {
      z.reveal = Math.max(0, (z.reveal ?? 0) - dt);
      const want = z.reveal > 0 ? 1 : 0.45;
      const u = z.rig.uniforms.uOpacity;
      u.value += (want - u.value) * Math.min(1, dt * 8);
    }

    /*
     * Getting nowhere. Standing still while attacking is fine — that is what
     * it is meant to be doing — but a zombie out of reach that has not moved
     * has wedged itself somewhere, and the wave cannot end until it dies.
     * Fallen out of the world counts too.
     */
    const moved = Math.hypot(g.position.x - z.lastX, g.position.z - z.lastZ);
    if (moved > STUCK_DIST || dist < 2) {
      z.stuckFor = 0;
      z.lastX = g.position.x;
      z.lastZ = g.position.z;
    } else {
      z.stuckFor += dt;
    }
    if (z.stuckFor > STUCK_TIME || z.y < -8) digOutZombie(z);

    // occasional growl, quieter with distance
    z.growlCd -= dt;
    if (z.growlCd <= 0) {
      z.growlCd = 4 + Math.random() * 8;
      // groaning from where it is, so you can hear which way it is coming
      if (dist < 34 && game.running) sfx.growl(new THREE.Vector3(g.position.x, z.y + 1.6, g.position.z), z.persona.seed / 100);
    }
  }
}

/*
 * What the new enemies (src/enemies.js) need of the engine. A function, called
 * the first time a game needs it, so nothing named here has to exist yet when
 * this line runs.
 */
wireEnemies(() => ({
  scene,
  camera,
  zombies,
  player,
  game,
  fx,
  sfx,
  half: () => HALF,
  STEP,
  PLAYER_R,
  BURIED,
  RISE_TIME,
  MAX_LIVE: MAX_LIVE_CAP,
  COINS_PER_WAVE,
  near,
  overlapsBox,
  pathBlocked,
  pushOut,
  groundHeightAt,
  inLava,
  onBus: (x, z) => !!busCollide({ x, y: 0, z }, 1.5),
  riding: () => bus.riding,
  spawnZombie,
  rollKind,
  liveCount,
  startWave,
  label: (kind) => ZOMBIE_TYPES[kind]?.label ?? "a zombie",
  hurtPlayer,
  hurtFriend,
  earnCoins,
  banner,
  toast,
  syncHud,
  hidden: () => powerActive("cloak") || kitOn("vanish"),
  lure: () => (lureActive() ? lure : null),
  frozenAll: () => powerActive("freeze"),
  tutHolding: () => !!tut?.holdingSpawns(),
}));

function hurtPlayer(amount, by) {
  if (powerActive("shield")) return; // Bulwark: nothing gets through at all
  if (heroUntouchable()) return; // rolling, or up in the air on a Rocket Rescue
  if (!player.alive) return;
  if (game.over) return;
  // Plating takes its share off whatever is left
  if (powerActive("armour")) amount *= 1 - powerAmount("armour");
  // and a Special OP skin may take its own
  amount *= heroTaken();
  if (amount <= 0) return;
  // Space Squirrel: the hit that would leave you on 1 health launches you instead, once a round
  if (isHero("squirrel") && !hero.saveUsed && player.hp - amount < 1) {
    hero.saveUsed = true;
    player.hp = 1;
    rocketRescue();
    syncHud();
    return;
  }
  if (by) game.killedBy = by; // whoever lands the last blow gets named
  player.hp -= amount;
  emit("player:hurt", { amount, hp: player.hp, maxHp: player.maxHp, by });
  player.lastHit = game.time;
  sfx.hurt();
  ui.vignette.style.opacity = "0.85";
  setTimeout(() => (ui.vignette.style.opacity = "0"), 130);
  syncHud();
  if (player.hp <= 0) endGame();
}

// ── loop ─────────────────────────────────────────────────────────
const clock = new THREE.Clock();

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);
  tickFps();

  // main screen: just the character on his dais
  if (inLobby) {
    lobbyGuy.rotation.y += dt * 0.4;
    lobbyState.time += dt;
    ensureLobbyFigure();
    // sculpt the zombie builds while nothing is happening, one every second,
    // so the first of each kind to climb out of the ground does not stall
    if (lobbyState.time - (lobbyState.warmedAt ?? 0) > 1 && !lobbyState.warm) {
      lobbyState.warmedAt = lobbyState.time;
      lobbyState.warm = warmBodies();
    }
    if (lobbyModel) {
      poseSoldier(lobbyModel.rig, { idle: true, gun: lobbyModel.gun, gripR: lobbyModel.gripR, gripL: lobbyModel.gripL }, lobbyState.time);
    }
    setListener(lobbyCam);
    updateAudio(dt);
    renderFrame(lobbyScene, lobbyCam, lobbyState);
    return;
  }

  if (game.running && !game.over) {
    game.time += dt;

    // the coin road only counts time actually spent playing
    addPlayTime(dt);
    tut?.update(dt);
    if (game.points < pointsSeen) emit("points:spent", { amount: pointsSeen - game.points });
    pointsSeen = game.points;

    if (player.alive) {
      settleAimKick(dt);
      movePlayer(dt);
    }

    updateZombies(dt);
    updateEnemies(dt); // acid, the bosses' moves, the boss bar (src/enemies.js)

    /*
     * Dropping in on wave 500 with fifty thousand points and no map open is
     * not a start, it is an ambush — the doors are shut, nothing is on the
     * walls and the crowd is already scaled. A run that skipped waves gets two
     * minutes with the map to itself to spend what the skip paid for.
     *
     * It runs down before the spawn drip and gates it, so the clock is the one
     * thing standing between you and the wave rather than a separate timer
     * that something else might wait on.
     */
    if (game.prep > 0) {
      game.prep = Math.max(0, game.prep - dt);
      if (game.prep <= 0) {
        banner(`WAVE ${game.wave}`, 2200);
        sfx.waveClear?.();
      }
      syncHud();
    }

    // spawn drip
    if (game.prep > 0) {
      // getting ready: nothing comes up out of the ground yet
    } else if (tut?.holdingSpawns()) {
      // the tutorial is still teaching the controls: not yet, and not "wave cleared" either
    } else if (game.toSpawn > 0) {
      game.spawnTimer -= dt;
      // the detailed model costs more to draw, so fewer stand at once
      // corpses lie around for a minute, so only the ones on their feet
      // count against the limit — otherwise a wave stops spawning entirely
      if (game.spawnTimer <= 0 && liveCount() < liveCap()) {
        game.spawnTimer = spawnGap();
        spawnZombie(game.wave);
        game.toSpawn--;
        syncHud();
      }
    } else if (!zombies.some(stillFighting)) {
      if (game.intermission <= 0) {
        game.intermission = 4;
        sfx.waveClear();
        banner(`WAVE ${game.wave} CLEARED`, 2600);
        emit("wave:clear", { wave: game.wave });
        // the Money Crab's friends go home with the round
        if (dismissFriends()) toast("YOUR ZOMBIE FRIENDS WENT HOME");
        player.hp = Math.min(player.maxHp, player.hp + 25);
        // paid for surviving it, and paid more for surviving a worse one
        const paid = game.diff.coins ?? COINS_PER_WAVE;
        earnCoins(paid);
        toast(`+25 HP · +${paid} COINS`);
        syncHud();
      } else {
        game.intermission -= dt;
        if (game.intermission <= 0) {
          // wave 10001 is not a wave. It is the end of the game.
          if (game.wave + 1 >= WIN_WAVE) winGame();
          else startWave(game.wave + 1);
        }
      }
    }

    // weapon timers
    game.cooldown = Math.max(0, game.cooldown - dt);
    // the Wind Cannon's battery charges once you let go; run flat, it will
    // not fire again until it is full
    if ((game.heat ?? 0) > 0 && game.time - (game.windAt ?? 0) > 0.15) {
      game.heat = Math.max(0, game.heat - dt * (curWeapon().wind?.cool ?? 0.25));
      if (curWeapon().wind) syncHud();
    }
    if (game.overheat > 0 && (game.heat ?? 0) <= 0) {
      game.overheat = 0;
      if (curWeapon().wind) syncHud();
    }
  game.knifeCd = Math.max(0, (game.knifeCd ?? 0) - dt);
    if (game.reloadTimer > 0) {
      game.reloadTimer -= dt;
      if (game.reloadTimer <= 0) {
        game.reloadTimer = 0;
        finishReload();
      }
    }

    // Auto Shoot, with either mode: the trigger pulls itself while a zombie is
    // under the crosshair
    const autoPull = inputPrefs.autoShoot && player.alive && sightOnZombie(dt);
    // Auto Aim: a pull of the trigger — yours or Auto Shoot's — brings the
    // sights up, and they stay a moment after it is let go so a run of taps
    // does not bob on and off
    if (inputPrefs.fireMode === "autoaim" && (game.triggerHeld || game.queued > 0 || autoPull)) autoAimLeft = AUTO_AIM_HOLD;

    // Banked clicks first: a tap that starts and ends between two frames
    // used to be dropped entirely, which felt like the gun not firing.
    while (game.queued > 0 && game.cooldown <= 0 && game.reloadTimer <= 0) {
      game.queued--;
      fire();
    }
    // Holding the trigger keeps firing on every weapon, not just the auto
    // ones. Nothing about moving, sprinting or reloading blocks this.
    if ((game.triggerHeld || autoPull) && game.cooldown <= 0 && game.reloadTimer <= 0) fire();
    game.queued = Math.min(game.queued, 2);

    // the rest of a burst fires itself
    if (game.burstLeft > 0) {
      game.burstTimer -= dt;
      if (game.burstTimer <= 0) {
        game.burstLeft--;
        game.burstTimer = curWeapon().burstDelay ?? 0.075;
        shootOnce(curWeapon());
      }
    }

    updateProjectiles(dt);
    updateHero(dt);
    updateHazards(dt);
    updateDrops(dt);
    updateDropped(dt);
    updateBus(dt);
    updateFog(dt);
    updateGhosts(dt);
    updateParts(dt);
    updatePrisoner(dt);
    if (turbineSockets[0]?.spin) turbineSockets[0].spin.rotation.y += dt * 9;
    hudAcc += dt;
    if (hudAcc > 0.12) {
      hudAcc = 0;
      renderBonuses();
      updatePowerHud();
      updateHeroHud();
      updateBoxPrompt();
    }

    /*
     * Health regen after a lull.
     *
     * The gate was `hp < 100`, a literal, while the line under it topped up to
     * `maxHp` — so Juggernaut doubled you to 200, and regen then stopped dead
     * the moment you climbed back to 100. The second hundred could be lost and
     * never recovered, which made the perk worth less the longer you held it.
     * Both halves read maxHp now.
     */
    if (game.time - player.lastHit > 5 && player.hp < player.maxHp) {
      player.hp = Math.min(player.maxHp, player.hp + 7 * dt);
      syncHud();
    }
  }

  /*
   * Coming onto the sights and off them again. You cannot aim what you are
   * reloading, and a gun without sights never leaves the hip however hard the
   * button is held.
   */
  autoAimLeft = Math.max(0, autoAimLeft - dt);
  const wantAim = (aim.held || autoAimLeft > 0) && hasSights(curWeapon()) && game.reloadTimer <= 0 && !game.over;
  aim.k = THREE.MathUtils.clamp(aim.k + (wantAim ? dt * 7 : -dt * 9), 0, 1);

  const ease = aim.k * aim.k * (3 - 2 * aim.k); // gentle at both ends
  const wantFov = HIP_FOV * (1 - ease * (1 - zoomOf(curWeapon())));
  if (Math.abs(camera.fov - wantFov) > 0.01) {
    camera.fov = wantFov;
    camera.updateProjectionMatrix();
  }
  ui.crosshair.classList.toggle("aiming", ease > 0.5);
  if (touchMode) {
    $("t-aim").classList.toggle("on", aim.held);
    $("t-crouch")?.classList.toggle("on", crouchHeld);
  }

  /*
   * Down the sights, the mouse turns you half as far.
   *
   * Eased rather than switched, on the same curve as the zoom: the sights and
   * the slowdown arrive together, so the picture does not lurch at the moment
   * it narrows. Snapping the sensitivity on the frame the button goes down is
   * exactly the jolt the eased zoom exists to avoid.
   *
   * Stored on `aim` as well because PointerLockControls only drives the mouse;
   * touch does its own looking and reads this in the touchmove handler.
   */
  aim.sens = (1 - ease * 0.5) * inputPrefs.sens; // and the player's own setting on top
  controls.pointerSpeed = aim.sens;

  /*
   * viewmodel sway + recoil (runs even when paused so it settles). It fades
   * rather than counting down: a flat 3.4 a second took a pistol's 0.055
   * away in one frame, which is why the gun never seemed to kick.
   */
  game.recoil *= Math.exp(-dt * 13);
  if (game.recoil < 1e-4) game.recoil = 0;
  // the heavy guns still kick hardest, but a shotgun no longer flips the model on its back —
  // and only the gun that fired kicks (see recoilShown, below)
  const mine = game.recoilShown == null || game.recoilShown === curSlot().id;
  const kickShown = !mine ? 0 : game.recoil < 0.09 ? game.recoil : 0.09 + (game.recoil - 0.09) * 0.35;
  const vm = viewmodels[curSlot().id];
  const vmm = vmodels[curSlot().id];
  // the hands do the reload now; the gun only dips a little while they do
  const reloadDip = game.reloadTimer > 0 ? 0.04 : 0;
  /*
   * The gun comes in to the middle and up to your eye as you sight it — with
   * its own sight line on the crosshair, which differs gun to gun: a red dot
   * sits higher than iron sights, a scope higher again.
   */
  const sightY = vmm?.sightY ?? 0.035;
  /*
   * How far out the rear sight sits. It was 20 cm, which is about where an eye
   * really is from a rifle's sight — but the picture is drawn at a wide 76°,
   * and at that the trigger hand, a few centimetres behind the sight, was
   * almost touching the lens and filled half the screen. Out here the sights
   * still line up on the crosshair (they lie along the line of sight at any
   * distance) and the gun and hands are a sensible size.
   */
  let adsZ = -ADS_EYE - (vmm?.sightZ ?? 0);
  const grip = vmm ? gripOf(vmm) : null;
  if (grip) {
    const drop = sightY - grip.y; // under the line of sight, once it is on the crosshair
    const out = -(adsZ + grip.z); // and in front of the eye
    if (Math.atan2(drop, out) < ADS_HAND_ANGLE) adsZ = Math.min(adsZ, -ADS_HAND_OUT - grip.z);
  }
  vm.position.set(
    0.26 * (1 - ease),
    (-0.24 - reloadDip + Math.sin(player.bob) * 0.008) * (1 - ease) - sightY * ease,
    -0.5 + (adsZ + 0.5) * ease + kickShown * (0.9 - ease * 0.5),
  );
  vm.rotation.set(kickShown * 2.6 * (1 - ease * 0.6), game.reloadTimer > 0 ? 0.12 : 0, 0);

  /*
   * The stab. Driven straight out, held an instant at full reach while the
   * blade is in, then drawn back slower than it went in — which is the shape
   * of the real motion and the reason it reads as a stab rather than a poke.
   *
   * This runs after the sway above on purpose: when the knife is the weapon in
   * hand, `vm` is this same object and the sway has just written a resting
   * pose into it. The thrust is meant to replace that pose, not be averaged
   * with it.
   */
  if (game.stab > 0) {
    const slash = game.stabKind === "slash";
    const span = slash ? SLASH_TIME : STAB_TIME;
    game.stab = Math.max(0, game.stab - dt);
    const kv = viewmodels.knife;
    const t = 1 - game.stab / span; // 0 as it leaves, 1 as it arrives home
    const bob = Math.sin(player.bob) * 0.008;
    const smooth = (v) => v * v * (3 - 2 * v);

    if (slash) {
      /*
       * The cut: wound back across the body, then thrown through the target in
       * one pass and allowed to follow through. It travels right to left and
       * the blade turns over as it goes, so the edge leads — a slash with the
       * flat of the blade forward is a slap.
       */
      const wind = t < 0.22 ? smooth(t / 0.22) : 1;
      const cut = t < 0.22 ? 0 : smooth(Math.min(1, (t - 0.22) / 0.4));
      const home = t < 0.62 ? 0 : smooth((t - 0.62) / 0.38);
      const across = cut * (1 - home);
      kv.position.set(
        0.26 + wind * 0.2 - across * 0.78,
        -0.24 + bob + wind * 0.12 - across * 0.2,
        -0.5 - wind * 0.04 - across * 0.24,
      );
      kv.rotation.set(
        wind * 0.2 - across * 0.35,
        -wind * 0.5 + across * 1.5, // the swing itself
        wind * 0.5 - across * 2.3, // and the blade rolling edge-first through it
      );
    } else {
      /*
       * The thrust: driven straight in, held there while you close on it, and
       * dragged back out slower than it went in. The hold is the whole point —
       * it is what makes it read as a knife buried in something rather than a
       * jab at the air.
       */
      const reach =
        t < 0.3
          ? smooth(t / 0.3) // in
          : t < 0.58
            ? 1 // and stays in
            : Math.max(0, 1 - smooth((t - 0.58) / 0.42)); // dragged back out
      kv.position.set(
        0.26 - reach * 0.19,
        -0.24 + bob + reach * 0.08,
        -0.5 - reach * 0.6,
      );
      // the wrist turns the point level and rolls it as it is pulled free
      kv.rotation.set(-reach * 0.52, reach * 0.26, reach * 0.14);
    }
  }

  /*
   * The hands and the gun's moving parts: the reload choreography (the mag
   * out, a fresh one in, the slide or the bolt or the pump), the slide
   * kicking back on every shot, an inspect, and the arms solved onto the
   * grips of whichever weapon is out — the knife during an attack.
   */
  /*
   * Down a scope the model would only show you the inside of its own tube,
   * so once it is up to your eye the gun goes and the view through the
   * glass takes over: a clear round field, a reticle, black round it.
   */
  const scoped = view.mode === 0 && !game.over && !!vmm?.scope && ease > 0.85 && !((game.stab ?? 0) > 0);
  if (scoped !== wasScoped) {
    wasScoped = scoped;
    $("scope").classList.toggle("hidden", !scoped);
    ui.crosshair.style.visibility = scoped ? "hidden" : "";
    if (!scoped) syncViewmodels();
  }
  if (scoped) vm.visible = false;
  const shownId = (game.stab ?? 0) > 0 ? "knife" : curSlot().id;
  const shown = view.mode === 0 && !game.over && !scoped ? vmodels[shownId] : null;
  /*
   * A kick belongs to whatever was in your hands when it happened. Swap to
   * another gun while it is still fading and the new one must not show it —
   * it would rack its pump or throw its slide back for a shot it never fired.
   */
  if (game.recoil > 0 && game.recoilShown == null) game.recoilShown = shownId;
  const kickHere = game.recoil > 0 && game.recoilShown === shownId;
  fpArms.group.visible = !!shown;
  if ((game.inspectT ?? -1) >= 0) {
    game.inspectT += dt / 2.6;
    if (game.inspectT >= 1 || game.reloadTimer > 0 || aim.held) game.inspectT = -1;
  }
  const runK = THREE.MathUtils.clamp((Math.hypot(player.vel.x, player.vel.z) - WALK_SPEED * 1.3) / (RUN_SPEED - WALK_SPEED * 1.3), 0, 1);
  // the gun keeps the size it has at the hip, however far the sights zoom
  const vmK = vmTan(viewCam.fov) / vmTan(HIP_FOV);
  vmRoot.scale.set(vmK, vmK, 1);
  animateWeapon(
    shown,
    fpArms,
    {
      reload: game.reloadTimer > 0 && game.reloadTotal > 0 ? 1 - game.reloadTimer / game.reloadTotal : -1,
      fire: kickHere ? THREE.MathUtils.clamp(game.recoil / (curWeapon().recoil || 0.05), 0, 1) : 0,
      inspect: game.inspectT ?? -1,
      ads: ease,
      sprint: runK,
      time: game.time,
      mag: curSlot().mag,
    },
    dt,
  );

  /*
   * The dial in the corner, at 8 Hz — it is a canvas, not the game.
   *
   * The second half of that test is not paranoia: this holds a game.time, and
   * a new run winds that clock back to zero, so without it the next game's
   * minimap freezes on the last game's picture. Two other things in here have
   * had the same bug.
   */
  if (game.time < miniAt) miniAt = 0;
  if (game.time - miniAt > 0.125) {
    miniAt = game.time;
    drawMinimap();
  }

  // fire flicker
  const f = game.time;
  fires.forEach((light, i) => {
    light.intensity = 2.1 + Math.sin(f * 9 + i * 2.1) * 0.5 + Math.random() * 0.3;
  });

  // the box turns and breathes, so it reads as something worth walking to
  for (const mb of mysteryBoxes) {
    mb.mesh.rotation.y += dt * 0.6;
    mb.mesh.position.y = mb.y + 0.58 + Math.sin(f * 2) * 0.07;
    if (mb.glow) mb.glow.intensity = 2.2 + Math.sin(f * 3) * 0.5;
  }

  /*
   * The frame. The sky rides with the camera, the shadow box follows you,
   * and the post chain is told how far down the sights you are and how badly
   * hurt — hurt enough and the world loses its edges and goes red at them.
   */
  sky.update(game.time, viewCam);
  followShadow();
  // one wind for the grass, the leaves and anything else that sways
  wind.update(dt);
  foliage?.update(dt, viewCam);
  fx.update(dt, viewCam);
  updateWindWaves(dt);
  frameState.wind.set(wind.uniforms.uWind.value.x, wind.uniforms.uWind.value.y);
  const hpFrac = player.maxHp > 0 ? player.hp / player.maxHp : 1;
  const hurt = player.alive ? THREE.MathUtils.clamp((0.35 - hpFrac) / 0.35, 0, 1) : 0.6;
  const sinceHit = game.time - (player.lastHit ?? -99);
  frameState.time = game.time;
  frameState.ads = ease;
  frameState.hurt = hurt * (0.75 + 0.25 * Math.sin(game.time * 6));
  frameState.damage = Math.max(0, 1 - sinceHit * 2.5) * 0.55 + hurt * 0.35;
  frameState.motionBlur = !!gfx.motionBlur;
  if (ease > 0.02) frameState.focus = focusDistance();
  setListener(viewCam);
  updateAudio(dt);
  renderFrame(scene, viewCam, frameState);
}

/* Keep the shadow map's box centred on you, snapped to its own texels so it does not shimmer. */
function followShadow() {
  if (!moonLight) return;
  const t = moonLight.target.position;
  const texel = (moonLight.shadow.camera.right * 2) / moonLight.shadow.mapSize.x;
  t.set(Math.round(player.pos.x / texel) * texel, 0, Math.round(player.pos.z / texel) * texel);
  moonLight.position.copy(t).addScaledVector(sky.moonDir, 80);
  moonLight.target.updateMatrixWorld();
}

/* How far away the thing in the middle of the sights is, for the depth of field. Checked a few times a second. */
const focusRay = new THREE.Raycaster();
const focusAt = new THREE.Vector2(0, 0);
let focusNext = 0;
let focusLast = 12;
function focusDistance() {
  if (game.time < focusNext) return focusLast;
  focusNext = game.time + 0.12;
  focusRay.setFromCamera(focusAt, camera);
  focusRay.far = 120;
  const hit = focusRay.intersectObjects(hitboxes, false)[0] ?? focusRay.intersectObjects(blockers, false)[0];
  focusLast = hit ? THREE.MathUtils.clamp(hit.distance, 1.5, 120) : 60;
  return focusLast;
}

let loopFailed = false;
renderer.setAnimationLoop(() => {
  try {
    animate();
  } catch (err) {
    if (!loopFailed) {
      loopFailed = true;
      fatal("render loop", err);
    }
  }
});

// ── input ────────────────────────────────────────────────────────
addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (!game.running) return;
  if (e.code === "KeyR") startReload();
  // turn the gun over and look at it
  if (e.code === "KeyI" && game.reloadTimer <= 0 && !(game.stab > 0)) game.inspectT = 0;
  // double-tap W to break into a run
  if (e.code === "KeyW" && !e.repeat) {
    if (game.time - lastWPress < DOUBLE_TAP) isRunning = true;
    lastWPress = game.time;
    wHeldSince = game.time;
  }
  /*
   * 1 to 9 reach the first nine slots and 0 reaches the tenth, the way a
   * number row runs. switchWeapon already refuses an index that is not there,
   * so pressing 7 while carrying three does nothing rather than breaking.
   */
  if (/^Digit[0-9]$/.test(e.code)) {
    const n = Number(e.code.slice(5));
    switchWeapon(n === 0 ? 9 : n - 1);
  }
  if (e.code === "KeyE") activatePower();
  // Z: a Special OP skin's own power. Never on the key's own repeat — the
  // ice cream ray fires once per press, however long it is held
  if (e.code === "KeyZ" && !e.repeat) heroZ();
  if (e.code === "KeyB" && game.prep > 0) {
    game.prep = 0;
    banner(`WAVE ${game.wave}`, 2200);
    toast("HERE THEY COME");
    syncHud();
  }
  if (e.code === "KeyV") dropWeapon();
  if (e.code === "KeyF") useBox();
  /*
   * Q knifes with whatever you are holding. The knife is not something you
   * carry any more, it is something you do — so it has its own cooldown and
   * does not put the gun in your hands on one.
   */
  if (e.code === "KeyQ" && (game.knifeCd ?? 0) <= 0) {
    game.knifeCd = 0.55;
    swing(weaponById("knife"));
  }
  // the bank is the one thing with two answers, so it gets two keys
  if (e.code === "KeyC") {
    // at the bank C takes money out; anywhere else it changes the view
    if (nearThing?.kind === "bank") useBank(true);
    else {
      view.mode = (view.mode + 1) % VIEWS.length;
      toast(VIEWS[view.mode].name.toUpperCase());
    }
  }
  // a singer stands still: no jumping mid-song either
  if (e.code === "Space" && player.grounded && !hero.singing) {
    crouching = false; // you cannot jump from a sit
    player.vy = 7.2;
    player.grounded = false;
  }
});

addEventListener("keyup", (e) => {
  keys.delete(e.code);
  if (e.code === "KeyW") isRunning = false; // let go of W and you drop to a walk
});

/*
 * Which mouse buttons are down, as one fact rather than several.
 *
 * The trigger and the sights used to be separate flags set by separate
 * handlers, and every combination of them was a chance for one button's events
 * to clear the other's state — which is what stopped the gun firing while the
 * right button was held. One set, written by every press and release, and the
 * two flags derived from it. There is no arrangement of buttons that can leave
 * them disagreeing now.
 *
 * Both pointer and mouse events are listened to because a browser under
 * pointer lock does not reliably deliver both, and a missed press is a gun
 * that will not fire.
 */
const heldButtons = new Set();

function syncButtons() {
  game.triggerHeld = heldButtons.has(0);
  // the left button fires (both guns, for Quad Brawler); the right button is the sights
  setAiming(heldButtons.has(2));
}

function buttonDown(e) {
  if (touchMode || e.pointerType === "touch") return;
  if (!game.running || game.over) return;
  if (heldButtons.has(e.button)) return; // pointer and mouse both reported it
  heldButtons.add(e.button);
  if (e.button === 0) game.queued++; // bank it so the loop cannot miss a tap
  syncButtons();
}

function buttonUp(e) {
  if (touchMode || e.pointerType === "touch") return;
  if (!heldButtons.delete(e.button)) return;
  if (e.button === 0) game.queued = 0;
  syncButtons();
}

addEventListener("pointerdown", buttonDown);
addEventListener("mousedown", buttonDown);

// otherwise the right button opens the browser's own menu over the game
addEventListener("contextmenu", (e) => {
  if (game.running && !game.over) e.preventDefault();
});

/*
 * Letting go of the trigger. Deliberately does NOT drop the sights: this is
 * bound to releasing the left button, and clearing the aim there meant every
 * shot knocked you off the sights while the right button was still held —
 * which from where you are standing is "I cannot shoot while aiming".
 */
/** Everything up: for a lost focus, a cancelled gesture, a released lock. */
const releaseAll = () => {
  heldButtons.clear();
  game.queued = 0;
  syncButtons();
};

addEventListener("pointerup", buttonUp);
addEventListener("mouseup", buttonUp);

// Every way a button release can go missing: the pointer leaving the window,
// the tab losing focus, a cancelled gesture. Any of them would otherwise
// leave the gun firing by itself.
addEventListener("pointercancel", releaseAll);
addEventListener("blur", releaseAll);
addEventListener("visibilitychange", () => document.hidden && releaseAll());
document.addEventListener("pointerlockchange", () => {
  if (!document.pointerLockElement) releaseAll();
});
// self-heal: a mouse move with no buttons down means nothing is held
/*
 * Self-heal, for a release that never arrived. Deliberately not driven by
 * pointermove's button field: under pointer lock that field is not dependable,
 * and trusting it here is how a held right button could wipe the trigger.
 * blur, a cancelled gesture and a released lock are the honest signals.
 */

addEventListener("blur", () => {
  game.triggerHeld = false;
  keys.clear();
});

controls.addEventListener("unlock", () => {
  if (game.over || !game.running) return;
  game.running = false;
  keys.clear();
  game.triggerHeld = false;
  showPause();
});

// ── main screen ──────────────────────────────────────────────────
const lobbyScene = new THREE.Scene();
lobbyScene.background = new THREE.Color(0x0a1220);
const lobbyCam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 60);
lobbyCam.position.set(0, 1.45, 5);
lobbyCam.lookAt(0, 1.05, 0);

/*
 * The figure on the main screen: the same sculpted operator as everywhere
 * else, wearing the equipped skin and its gear, breathing and shifting its
 * weight on a lit dais. Lit like a product shot — a cool key, a warm rim from
 * behind, and the glow of the dais from below — and drawn through the same
 * post chain as the game, so the main screen is a fair picture of it.
 */
const lobbyGuy = new THREE.Group();
let lobbyModel = null;
{
  lobbyScene.add(new THREE.HemisphereLight(0x4a6088, 0x0a0d14, 0.45));
  const key = new THREE.DirectionalLight(0xdce8ff, 2.6);
  key.position.set(2.6, 5.5, 4.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 3, bottom: -1, near: 1, far: 15 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  lobbyScene.add(key);
  const rim = new THREE.SpotLight(0xffa86a, 28, 12, 0.7, 0.6, 2);
  rim.position.set(-2.4, 3.2, -2.6);
  rim.target.position.set(0, 1.2, 0);
  lobbyScene.add(rim, rim.target);
  const teal = new THREE.PointLight(0x5fe0c0, 6, 9, 2);
  teal.position.set(2.2, 0.6, -1.4);
  lobbyScene.add(teal);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(14, 48),
    new THREE.MeshStandardMaterial({ color: 0x0c1018, roughness: 0.32, metalness: 0.2 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  lobbyScene.add(floor);

  const dais = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.28, 0.18, 64),
    new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.45, metalness: 0.55 }),
  );
  dais.position.y = 0.09;
  dais.receiveShadow = true;
  lobbyScene.add(dais);
  // a lit ring round its edge, bright enough to bloom
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.2, 0.012, 8, 96),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x5fe0c0).multiplyScalar(3) }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.17;
  lobbyScene.add(ring);

  lobbyGuy.position.y = 0.18;
  lobbyScene.add(lobbyGuy);
}

/* Built on first use, from whichever skin is equipped then. */
/*
 * Built on the first frame rather than while the page loads: sculpting a body
 * takes a moment, and doing it during start-up held the first paint back long
 * enough on a slow tablet to trip the boot watchdog.
 */
let lobbySkin = null;
function lobbyFigure(s) {
  lobbySkin = s;
  if (!lobbyModel) return null;
  applyLook(lobbyModel.rig, soldierLook(s));
  dressGear(lobbyModel.rig, s);
  return lobbyModel;
}
function ensureLobbyFigure() {
  if (lobbyModel || !lobbySkin) return;
  lobbyModel = buildSoldier(lobbySkin.primary ?? 0x35506e, lobbySkin);
  lobbyGuy.add(lobbyModel.group);
}

/* ── skins, powers and the store ─────────────────────────────── */

const hex6 = (n) => `#${n.toString(16).padStart(6, "0")}`;

function applySkin(s) {
  // the figure on the main screen wears it, gear and all
  lobbyFigure(s);
  // and so do the arms you see in first person
  // a Special OP character's own hands, not a glove in its accent colour
  const glove = s.look && "glove" in s.look ? s.look.glove : s.accent ?? null;
  setArmsLook({ skin: s.skin, sleeve: s.primary, glove, accent: s.secondary ?? null, glow: s.glow || null });
}

let previewed = skinById(wallet.equipped);

function renderSkinList() {
  $("coin-count").textContent = wallet.coins;
  $("skins-list").innerHTML = RARITIES.map((r) => {
    const list = SKINS.filter((s) => s.rarity === r.id);
    /*
     * The row heading quotes one price for the whole rarity, so it may only
     * show a discount when every skin in the row really is at that price —
     * true of a percentage-off day, false of a named-skin day, which discounts
     * exactly one. Quoting the named skin's price across the row would promise
     * a cut on skins that are still full price.
     */
    const prices = list.map(priceOfSkin);
    const uniform = prices.length > 0 && prices.every((p) => p === prices[0]);
    const rowPrice = uniform ? prices[0] : r.cost;
    const cheaper = r.currency === "coins" && rowPrice < r.cost;
    const price = r.currency === "aed"
      ? IN_PLAY_APP
        ? everythingUnlocked() ? "FREE IN THIS VERSION" : NOT_HERE
        : rowPrice < r.cost
          ? `<s>${r.cost}</s> ${formatAed(rowPrice)} AED`
          : `${r.cost} AED`
      : cheaper
        ? `<s>${r.cost}</s> ${rowPrice}`
        : `${r.cost}`;
    return `
      <div class="rar-row" style="--r:${r.colour}">
        <div class="rar-name">${r.label} — ${price}${r.currency === "coins" ? " COINS" : ""}</div>
        <div class="skin-grid">
          ${list
            .map((s) => {
              const have = owns(s.id);
              const deal = r.currency === "coins" && isDiscounted(s);
              const tag = wallet.equipped === s.id
                ? "EQUIPPED"
                : have
                  ? "OWNED"
                  : s.codeOnly
                    ? "CODE ONLY"
                    : r.currency === "aed"
                    ? aedPrice(priceOfSkin(s))
                    : deal
                      ? `<s>${r.cost}</s> ${priceOfSkin(s)}`
                      : `${r.cost}`;
              return `
              <button class="skin ${previewed.id === s.id ? "on" : ""} ${have ? "" : "locked"}"
                      data-skin="${s.id}">
                <span class="swatch">
                  <i style="background:${hex6(s.skin)}"></i>
                  <i class="wide" style="background:${hex6(s.primary)}"></i>
                  <i style="background:${hex6(s.secondary)}"></i>
                  <i style="background:${hex6(s.accent)}"></i>
                </span>
                <span class="skin-name">${s.name}</span>
                <span class="skin-tag ${have ? "" : r.currency === "aed" ? "aed" : "price"}">${tag}</span>
              </button>`;
            })
            .join("")}
        </div>
      </div>`;
  }).join("");
}

function renderSkinDetail() {
  const s = previewed;
  const r = rarityOf(s.rarity);
  const p = s.power;
  const have = owns(s.id);
  const equipped = wallet.equipped === s.id;
  const realMoney = r.currency === "aed";

  /*
   * The button has to quote today's price, not the rarity's, or you are told
   * one number and charged another — and the disabled state has to be worked
   * out from the same number, or a skin you can afford at the offer price sits
   * there greyed out.
   */
  const price = priceOfSkin(s);
  const gift = have ? null : bogoGiftFor(s);

  /*
   * Custom is the code's alone. Not unlocked, its button unlocks it there and
   * then — from a code box of its own when the code has not been entered
   * (a guest's code is forgotten on every reload, and the box on the main
   * screen is hidden behind this one), or by switching a code that was
   * entered back on. It used to be a disabled "UNLOCKED BY THE MASTER CODE",
   * which reads exactly like an EQUIP button that does not work.
   */
  const codeLocked = s.codeOnly && !have;
  // the Android app has no code box, so a code-only skin there is simply not in this version
  const codeHere = codeLocked && !IN_PLAY_APP;
  const codeAct = wallet.code.redeemed ? "code-on" : "code-unlock";
  const action = equipped
    ? "EQUIPPED"
    : have
      ? "EQUIP"
      : codeLocked && IN_PLAY_APP
        ? NOT_HERE
      : codeLocked
        ? wallet.code.redeemed
          ? "TURN THE MASTER CODE ON AND EQUIP"
          : "UNLOCK AND EQUIP"
        : realMoney
        ? IN_PLAY_APP
          ? NOT_HERE
          : `BUY — ${formatAed(price)} AED`
        : price < r.cost
          ? `BUY — ${price} COINS (WAS ${r.cost})`
          : `BUY — ${price} COINS`;

  const affordable = have || (!realMoney && wallet.coins >= price);

  /*
   * The button goes straight under the name, with the Custom skin's code box
   * above it when there is one, so you never have to scroll to it. At the
   * foot of the panel it sat under every power card, and on a laptop screen
   * (less Edge's own bars) EQUIP started below the bottom edge.
   */
  const codeBoxHtml =
    codeHere && !wallet.code.redeemed
      ? `<div class="det-card custom-box">
           <div class="det-label">MASTER CODE</div>
           <input id="custom-code" maxlength="120" autocomplete="off" spellcheck="false" placeholder="type the master code">
           <div class="det-desc">Custom is unlocked only by the master code. When you are not signed in, the game
             forgets the code each time the page reloads, so type it again here.</div>
         </div>`
      : "";
  const buttonHtml = `<button class="det-buy ${have ? "owned" : ""}" style="--r:${r.colour}"
            data-act="${equipped ? "" : have ? "equip" : codeHere ? codeAct : codeLocked ? "" : realMoney ? "pay" : "buy"}"
            ${equipped || (codeLocked && !codeHere) || (!have && !affordable && !realMoney) ? "disabled" : ""}>${action}</button>`;
  const noteHtml =
    realMoney && !have && !s.codeOnly
      ? `<div class="det-note ${payBlockedBecause() ? "warn" : ""}">${
          payBlockedBecause() ??
          "Paid through Stripe. The skin is yours the moment Stripe confirms the payment — never before."
        }</div>`
      : !have && !affordable && !s.codeOnly
        ? `<div class="det-note">You need ${price - wallet.coins} more coins.
           You earn 5 to 25 coins a wave, depending on the difficulty.</div>`
        : "";

  $("skins-detail").innerHTML = `
    <div style="--r:${r.colour}">
      <div class="det-name">${s.name}</div>
      <div class="det-rar">${r.label}</div>
    </div>

    ${codeBoxHtml}
    ${buttonHtml}
    ${noteHtml}

    <div class="det-card" style="--r:${r.colour}">
      <div class="det-label">POWER — 60 SECOND COOLDOWN</div>
      <div class="det-power">${p ? p.name : "None"}</div>
      <div class="det-desc">${
        p ? p.desc : s.codeOnly ? "Nothing yet — type below what you want E to do." : "The starter kit carries no power at all."
      }</div>
    </div>

    ${
      s.ability
        ? `<div class="det-card" style="--r:${r.colour}">
             <div class="det-label">${s.ability.z ? (touchMode ? "SECOND POWER — ABILITY BUTTON" : "SECOND POWER — PRESS Z") : "SECOND POWER — ALWAYS ON"}</div>
             <div class="det-power">${s.ability.name}</div>
             <div class="det-desc">${s.ability.text}</div>
           </div>`
        : ""
    }

    ${
      s.codeOnly && have
        ? `<div class="det-card custom-box">
             <div class="det-label">TYPE YOUR POWER</div>
             <input id="custom-power" maxlength="200" autocomplete="off" spellcheck="false"
                    placeholder="e.g. freeze them and heal me 100 for 20 seconds" value="${attrSafe(wallet.custom)}">
             <button class="det-buy small" style="--r:${r.colour}" data-act="custom">MAKE IT MY POWER</button>
             <div class="det-desc">Words it knows: heal, regen, faster, steady, infinite ammo, refill, damage,
               shoot faster, slow, freeze, push, explode, invisible, decoy, invincible, armour, lifesteal,
               thorns, double points, kill all. Add numbers: "for 20 seconds", "3x", "50%".</div>
           </div>`
        : ""
    }

    <div class="det-card">
      <div class="det-label">WEARING</div>
      <div class="det-wear">
        ${(s.costume ? ["character body"] : s.gear.length ? s.gear : ["standard issue"])
          .map((g) => `<span class="wear">${g.toUpperCase()}</span>`)
          .join("")}
      </div>
    </div>

    ${
      gift
        ? `<div class="det-note">Today's offer: buy this and <b>${gift.name}</b>
             (${rarityOf(gift.rarity).label}) comes with it, free. It is added as
             soon as you buy — there is nothing to claim.</div>`
        : ""
    }`;
}

function renderStore() {
  renderSkinList();
  renderSkinDetail();
  applySkin(previewed); // the right-hand model always shows what you clicked
}

function openStore() {
  previewed = skinById(wallet.equipped);
  renderStore();
  // shift the model into the right-hand half
  lobbyCam.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.25, 0, innerWidth, innerHeight);
  $("skins").classList.remove("hidden");
}

function closeStore() {
  lobbyCam.clearViewOffset();
  applySkin(skinById(wallet.equipped)); // revert any preview
  $("skins").classList.add("hidden");
}

$("skins-btn").addEventListener("click", openStore);
$("skins-close").addEventListener("click", closeStore);

$("skins-list").addEventListener("click", (e) => {
  const el = e.target.closest("button[data-skin]");
  if (!el) return;
  previewed = skinById(el.dataset.skin);
  sfx.swap?.();
  renderStore();
});

$("skins-detail").addEventListener("click", (e) => {
  const el = e.target.closest("button[data-act]");
  if (!el || el.disabled) return;

  if (el.dataset.act === "buy") {
    // asked before the purchase, because buying is what makes it no longer due
    const gift = bogoGiftFor(previewed);
    const result = buy(previewed);
    if (result === "ok") {
      equip(previewed);
      sfx.unlock();
      if (gift) toast(`${gift.name.toUpperCase()} CAME WITH IT — FREE`);
    } else {
      sfx.dryFire();
    }
  } else if (el.dataset.act === "pay") {
    // a money skin: Stripe, and the server decides — tryBuy says why if it cannot
    void tryBuy(previewed.rarity, previewed.name.toUpperCase(), { skinId: previewed.id });
  } else if (el.dataset.act === "equip") {
    equip(previewed);
    sfx.unlock();
  } else if (el.dataset.act === "custom") {
    setCustomPower();
    return;
  } else if (el.dataset.act === "code-unlock") {
    unlockCustom();
    return;
  } else if (el.dataset.act === "code-on") {
    setCodeActive(true);
    syncCodeTokens();
    renderStarterButton();
    renderCodeBox();
    equip(previewed);
    sfx.unlock();
    toast("CODE ON — CUSTOM EQUIPPED");
  }
  renderStore();
});

/* The Custom skin's power: read out of what was typed, and kept with the wallet. */
function setCustomPower() {
  const box = $("custom-power");
  if (!box) return;
  wallet.custom = box.value.trim().slice(0, 200);
  saveWallet();
  const p = powerFromText(wallet.custom);
  if (p) {
    sfx.unlock();
    toast(touchMode ? "POWER SET — PRESS POWER IN A GAME" : "POWER SET — PRESS E IN A GAME");
  } else {
    sfx.dryFire();
    toast("TRY WORDS LIKE HEAL, FREEZE, EXPLODE, INVISIBLE, FASTER OR DAMAGE");
  }
  renderStore();
}

/* The code typed on the Custom skin itself: right, and it is unlocked and worn at once. */
async function unlockCustom() {
  const typed = $("custom-code")?.value ?? "";
  if (!tidy(typed)) {
    sfx.dryFire();
    toast("TYPE THE MASTER CODE IN THE BOX FIRST");
    $("custom-code")?.focus();
    return;
  }
  if (await redeem(typed)) {
    equip(previewed);
    toast("CUSTOM EQUIPPED");
  } else toast("THAT CODE DOES NOT WORK");
  renderStore();
}

$("skins-detail").addEventListener("keydown", (e) => {
  if (e.target.id === "custom-power" && e.key === "Enter") setCustomPower();
  if (e.target.id === "custom-code" && e.key === "Enter") unlockCustom();
});

/** For putting what was typed back into an attribute without it breaking out. */
const attrSafe = (v) => String(v ?? "").replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]);

/* ── redeem code ─────────────────────────────────────────────── */

/*
 * The master code is kept as a salted SHA-256, not written out. It is a name,
 * and the plain words were readable by anyone in the game's published
 * JavaScript — which every phone running the Android app downloads too.
 * Case and spacing are forgiving; the @ signs are part of the code.
 */
const CODE_SALT = "zombie-attack:master-code:v1:";
const CODE_HASH = "0556eaf52daca500cf33bcaa1bbb992ef233ba00c882e9539d443f2f09f7147c";
const tidy = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

function codeMessage(text, good) {
  const el = $("code-msg");
  if (!el) return;
  el.textContent = text;
  el.className = `show ${good ? "good" : "bad"}`;
  clearTimeout(codeMessage.timer);
  codeMessage.timer = setTimeout(() => {
    const live = $("code-msg");
    if (live) live.className = "";
  }, 4000);
}

/*
 * Before the code is entered this is a text field. Once it has been, the
 * field is gone for good and replaced by a switch that turns the unlock on
 * and off — off hands every skin back except the ones actually bought.
 */
function renderCodeBox() {
  const box = $("code-box");
  /*
   * Not in the Android app: a box for codes that unlock what the website sells
   * invites the question of where such codes are bought, and Google Play only
   * allows its own billing for that. (While everything is free it unlocks
   * nothing extra anyway.)
   */
  box.classList.toggle("hidden", IN_PLAY_APP);
  if (IN_PLAY_APP) return;
  if (!wallet.code.redeemed) {
    box.innerHTML = `
      <label>REDEEM CODE</label>
      <div class="code-row">
        <input id="code-input" type="text" placeholder="enter code"
               autocomplete="off" spellcheck="false" />
        <button id="code-go">GO</button>
      </div>
      <div id="code-msg"></div>`;
    return;
  }

  const on = wallet.code.active;
  box.innerHTML = `
    <label>MASTER CODE</label>
    <button class="code-toggle ${on ? "on" : "off"}" id="code-toggle">
      <span class="state">${on ? "ON" : "OFF"}</span>
      <span class="switch"></span>
    </button>
    <div id="code-msg"></div>`;
}

/** Try a code: from the box on the main screen, or the one on the Custom skin. True if it worked. */
async function isMasterCode(typed) {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(CODE_SALT + tidy(typed)));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("") === CODE_HASH;
  } catch {
    return false; // no Web Crypto (not a secure page): no code
  }
}

async function redeem(typed = $("code-input")?.value ?? "") {
  const entry = tidy(typed);
  if (!entry) return false;

  if (await isMasterCode(entry)) {
    const n = redeemCode();
    // one place decides what the code gives, so the toggle and this agree
    syncCodeTokens();
    renderShopButton();
    renderStarterButton();
    renderCodeBox();
    // it grants tokens too, and said nothing about them, so nobody knew
    codeMessage(
      `ALL ${n} SKINS UNLOCKED · UNLIMITED TOKENS · ${formatRevives(maxRevives())} REVIVES A GAME · EVERY STARTER WEAPON`,
      true,
    );
    sfx.unlock();
    if (!$("skins").classList.contains("hidden")) renderStore();
    return true;
  }
  codeMessage("THAT CODE DOES NOT WORK", false);
  sfx.dryFire();
  return false;
}

$("code-box").addEventListener("click", (e) => {
  if (e.target.closest("#code-go")) redeem();

  if (e.target.closest("#code-toggle")) {
    setCodeActive(!wallet.code.active);
    syncCodeTokens();
    renderStarterButton();
    renderCodeBox();
    codeMessage(
      wallet.code.active ? "CODE ON — EVERYTHING UNLOCKED" : "CODE OFF — BOUGHT SKINS ONLY",
      wallet.code.active,
    );
    sfx.swap();
    applySkin(skinById(wallet.equipped)); // the fallback skin may have changed
    if (!$("skins").classList.contains("hidden")) renderStore();
  }
});

// typing in the box must not drive the game
$("code-box").addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.key === "Enter") redeem();
});
$("code-box").addEventListener("keyup", (e) => e.stopPropagation());

renderCodeBox();

/* ── account ─────────────────────────────────────────────────── */

/** Text from a player, made safe to put inside the page's HTML. */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function renderAccount() {
  const box = $("account-box");
  if (signedIn()) {
    /*
     * Online, the account is saved on the server and can be deleted from here
     * — Google Play requires that of any app that makes accounts. Two taps,
     * the first only arms it.
     *
     * Signed in to a profile that is NOT online while the server is there —
     * one from before accounts went online, or one whose session ended — it
     * says so, and offers the way to put that name online before somebody
     * else in the world takes it.
     */
    const online = accountsOnline() && payReady();
    const offlineHere = accountsOnline() && !payReady();
    box.innerHTML = `
      <label>SIGNED IN AS</label>
      <div class="acct-name">${esc(account.name)}</div>
      <button class="acct-btn ghost" id="signout-btn">SIGN OUT</button>
      <div class="${offlineHere ? "acct-warn" : "acct-ok"}">${
        online
          ? "Saved online: your progress follows you to any device."
          : offlineHere
            ? "Only saved on this device. Sign in online to keep this name and take it to any device."
            : "Progress is saved to this profile on this device."
      }</div>
      ${offlineHere ? `<button class="acct-btn" id="online-btn">SIGN IN ONLINE</button>` : ""}
      ${
        online
          ? deleting
            ? `<button class="acct-del" id="acct-delete" disabled>DELETING…</button>`
            : `<button class="acct-del ${deleteArmed ? "armed" : ""}" id="acct-delete">${
                deleteArmed ? "TAP AGAIN TO DELETE FOR GOOD" : "DELETE ACCOUNT"
              }</button>`
          : ""
      }`;
  } else {
    box.innerHTML = `
      <label>NOT SIGNED IN</label>
      <button class="acct-btn" id="signin-btn">SIGN IN</button>
      <div class="acct-warn">Coins and skins are not being saved. Close the game
        and this run is gone.</div>`;
  }
}

/*
 * Which profile has been asked about, so deleting one takes two taps. Declared
 * up here with the other sign-in state rather than beside the code that uses
 * it: `openSignIn` reads it, and this file has lost five features to a const
 * declared below the thing that reads it.
 */
let armedDelete = null;
// the account box's own delete, armed by its first tap, and the timer that disarms it
let deleteArmed = false;
let deleteArmTimer = 0;
// and true while the delete is with the server, which can take a minute to wake
let deleting = false;

/*
 * Remembered so the sign-in is offered once, not on every load.
 *
 * Versioned, and bumped when the panel changed: the first cut of this was
 * drawn underneath the device question and nobody ever saw it, so everybody
 * who "declined" had in fact declined something invisible. They get one more
 * chance to see it.
 */
const ASKED_KEY = "outbreak:askedSignIn.v2";

/*
 * The device question waits its turn. It is asked at the bottom of this file,
 * which runs after the sign-in is opened, and at a higher z-index — so left
 * alone the two stack and the wrong one wins. Held back here and asked once
 * the sign-in is out of the way.
 */
let devicePending = false;

function askDeviceIfPending() {
  if (!devicePending) return;
  devicePending = false;
  askDevice();
}

/*
 * A sign-in still waiting on the server when the panel is closed is dropped:
 * the player chose to play as a guest, and being signed in a minute later —
 * wallet swapped mid-wave, or an account made under a name they had already
 * given up on — is the opposite of what they asked for.
 */
let signInGen = 0;
let signInAbort = null;
let signingIn = false;

/** Close the sign-in, whichever way it was finished, and move on. */
function closeSignIn() {
  $("signin").classList.add("hidden");
  signInGen++;
  signInAbort?.abort();
  signInAbort = null;
  signingIn = false;
  askDeviceIfPending();
}

function openSignIn(prefill = "") {
  if (typeof prefill !== "string") prefill = "";
  /*
   * Each saved address, with its own delete. Deleting asks first — it throws
   * away a save that cannot be got back, and a stray tap next to the name you
   * meant to pick would be an expensive way to find that out. `armedDelete`
   * holds which one has been asked about.
   */
  const list = profiles();
  // online, an account lives on the server: this list is only the names this device has used
  $("profile-list").innerHTML = list.length
    ? `<div style="width:100%;font-size:9px;letter-spacing:3px;opacity:.4;margin-bottom:4px">
         ${accountsOnline() ? "USED ON THIS DEVICE" : "EXISTING PROFILES"}</div>` +
      list
        .map(
          (n) => `<span class="profile-row">
            <button class="profile-chip" data-profile="${esc(n)}">${esc(n)}</button>
            <button class="profile-del ${armedDelete === n ? "armed" : ""}" data-del="${esc(n)}"
                    title="Delete this profile and its save">${
                      armedDelete === n ? "DELETE?" : "✕"
                    }</button>
          </span>`,
        )
        .join("")
    : "";
  /*
   * Say plainly what signing in does and does not do. However you sign in —
   * Google, Apple or an address — the save lives in this browser, because
   * following you to another device needs a server and a database and this
   * game is a static page. A sign-in button that implies otherwise is worse
   * than no button.
   */
  /*
   * Online, an account is the world's: one name, one player, on every device.
   * Offline (no server set), it is a save slot in this browser, and says so.
   */
  const online = accountsOnline();
  $("signin-note").textContent = online
    ? signingIn
      ? "Still checking the account… (if nobody has played for a while, the server takes up to a minute to wake)"
      : "Accounts are kept online: a name belongs to one player in the whole world, and your progress follows you to any device. A new name makes a new account; a password needs at least 6 characters."
    : "However you sign in, your progress is saved in this browser — there is no " +
      "server behind the game yet, so it will not follow you to another device.";
  $("name-input").type = online ? "text" : "email";
  $("name-input").placeholder = online ? "username" : "you@example.com";
  $("name-input").autocomplete = online ? "username" : "email";
  const or = document.querySelector("#signin .sso-or span");
  if (or) or.textContent = online ? "or use a username" : "or use an email";
  $("name-input").value = prefill;
  $("pass-input").value = "";

  /*
   * A provider that has not been set up is not shown at all. It used to sit
   * there greyed out with a note for the developer as its tooltip — which on a
   * phone, where there is no hovering, was a button that did nothing, and in
   * the Android app a "Continue with Apple" that could never work. With
   * neither set up, the "or" between them and the name goes too.
   */
  let anyProvider = false;
  for (const [id, provider] of [["google-btn", "google"], ["apple-btn", "apple"]]) {
    const btn = $(id);
    if (!btn) continue;
    const ready = missingFor(provider) === null;
    btn.classList.toggle("hidden", !ready);
    anyProvider ||= ready;
  }
  document.querySelector("#signin .sso")?.classList.toggle("hidden", !anyProvider);
  document.querySelector("#signin .sso-or")?.classList.toggle("hidden", !anyProvider);

  $("signin").classList.remove("hidden");
  $(prefill ? "pass-input" : "name-input").focus();
}

/** One place to finish a sign-in, whichever of the three got us here. */
async function ssoSignIn(provider) {
  const missing = missingFor(provider);
  if (missing) {
    sfx.dryFire();
    $("signin-note").textContent = missing;
    return;
  }
  try {
    const acct = provider === "google" ? await signInWithGoogle() : await signInWithApple();
    doSignIn(slotNameFor(acct));
  } catch (err) {
    sfx.dryFire();
    const why = String(err?.message ?? "");
    $("signin-note").textContent =
      why === "dismissed"
        ? "That was closed before it finished. Try again, or use an email."
        : why === "offline"
          ? "Could not reach the sign-in service. Check your connection, or use an email."
          : "That did not complete. Try again, or use an email.";
  }
}

/*
 * Signing in with an address, which now needs a password.
 *
 * A new address sets one; a returning one has to match it. Google and Apple
 * skip all of this and go straight to `doSignIn` — the provider has already
 * said who you are, and asking for a second password on top would be asking
 * you to remember something for no benefit.
 */
async function emailSignIn(rawEmail, rawPass) {
  const email = String(rawEmail ?? "").trim();
  const pass = String(rawPass ?? "");
  const note = $("signin-note");

  if (!email) {
    sfx.dryFire();
    note.textContent = accountsOnline() ? "Type a username." : "Type an email address, or use Google or Apple.";
    return;
  }
  // with the server there, the account is the world's and the server decides
  if (accountsOnline()) return onlineSignIn(email, pass);

  const known = profileExists(email) || hasPassword(email);

  if (!known) {
    if (pass.length < MIN_PASSWORD) {
      sfx.dryFire();
      note.textContent = `New here — pick a password of at least ${MIN_PASSWORD} characters so nobody else can use this address.`;
      return;
    }
    await setPassword(email, pass);
    doSignIn(email);
    toast("ACCOUNT CREATED");
    void linkServer(email, pass);
    return;
  }

  /*
   * A profile made before passwords existed has none, and checkPassword lets
   * anything open it. Rather than leave it open for good, the first password
   * typed into it becomes its password.
   */
  if (!hasPassword(email)) {
    if (pass.length >= MIN_PASSWORD) await setPassword(email, pass);
    doSignIn(email);
    void linkServer(email, pass);
    return;
  }

  if (!(await checkPassword(email, pass))) {
    sfx.dryFire();
    note.textContent = "That password does not match this address.";
    $("pass-input").value = "";
    $("pass-input").focus();
    return;
  }
  doSignIn(email);
  void linkServer(email, pass);
}

/*
 * Signing in to the world-wide account.
 *
 * The server is asked first and its answer is final: a name that exists is
 * opened only with its password, a name that does not is made — carrying up
 * whatever this device has, a guest's run or an old profile kept here under
 * the same name, if that profile is the typer's own — and a name someone else
 * already holds is refused. On a new device the account's progress comes down
 * and is laid in before signing in, so the game loads it exactly as if it had
 * always been here.
 */
async function onlineSignIn(rawName, pass) {
  const note = $("signin-note");
  const name = cleanName(rawName);
  if (signingIn) {
    note.textContent = "Still checking the account… (if nobody has played for a while, the server takes up to a minute to wake)";
    return;
  }
  /*
   * Signed in to a profile that is only on this device, and pressing SIGN IN
   * ONLINE: that profile is the one being taken online, whatever name it
   * goes under. Being signed in to it here is proof enough that it is yours —
   * which matters for an old profile whose password is shorter than the six
   * characters an online one needs.
   */
  const fromHere = signedIn() && !payReady() ? account.name : null;
  const proven = (n) => fromHere !== null && fromHere.toLowerCase() === n.toLowerCase();
  const ownsLocal = async (n) => profileExists(n) && (proven(n) || !hasPassword(n) || (await checkPassword(n, pass)));

  /*
   * A name the online accounts will not take — two old profiles' worth: one
   * letter long, or with a character the world rules leave out. A profile of
   * that name on this device still opens, here only.
   */
  const badName = onlineNameProblem(name);
  if (badName) {
    const raw = String(rawName ?? "").trim();
    if (raw && (await ownsLocal(raw))) return openHereOnly(raw);
    sfx.dryFire();
    note.textContent = badName;
    return;
  }
  if (pass.length < 6) {
    if (profileExists(name) && !proven(name) && hasPassword(name) && (await checkPassword(name, pass))) return openHereOnly(name);
    sfx.dryFire();
    note.textContent = "Type a password of at least 6 characters.";
    return;
  }

  const gen = ++signInGen;
  const ctl = new AbortController();
  signInAbort = ctl;
  signingIn = true;
  const stillWanted = () => gen === signInGen;
  note.textContent = "Checking the account… (if nobody has played for a while, the server takes up to a minute to wake)";
  try {
    const r = await onlineLogin(name, pass, ctl.signal);
    if (!stillWanted()) return;
    if (r.ok) return finishOnline(r, false);

    if (r.why === "missing") {
      /*
       * A new online name may not be an email address (the server refuses one
       * as well). Profiles made before online accounts were often named with
       * an email: one of those still opens here, for its owner, and from there
       * goes online under a game name with its progress.
       */
      if (name.includes("@")) {
        const mine = await ownsLocal(name);
        if (!stillWanted()) return;
        if (mine) return openHereOnly(name);
        sfx.dryFire();
        note.textContent = "Pick a game name, not an email address.";
        return;
      }
      /*
       * A new name, and what goes up with it: the profile being taken online
       * (above), or else a profile kept here under this name — but that one
       * only for its owner. One locked with a password here is only carried
       * by someone who knows that password; otherwise anybody at a shared
       * iPad could make the name theirs, the save included.
       */
      const carryFrom = fromHere ?? name;
      if (carryFrom === name && hasPassword(name) && !proven(name) && !(await checkPassword(name, pass))) {
        if (!stillWanted()) return;
        sfx.dryFire();
        note.textContent = "This device has a profile with that name and a different password. Type that profile's password to put it online, or pick another name.";
        return;
      }
      if (carryFrom.toLowerCase() !== name.toLowerCase() && profileExists(name)) {
        sfx.dryFire();
        note.textContent = "This device already has a different profile with that name. Pick another name.";
        return;
      }
      const carried = collectProgress(carryFrom);
      const s = await onlineSignup(name, pass, carried, ctl.signal);
      if (!stillWanted()) return;
      if (!s.ok) return signInFailed(s);
      // taken online under a new name: the save moves to that name on this device too
      if (carryFrom.toLowerCase() !== s.name.toLowerCase()) applyProgress(s.name, carried);
      return finishOnline(s, true, carried);
    }

    /*
     * A name somebody else in the world already has (or the wrong password
     * for one's own): a profile of that name kept on this device still opens
     * for whoever it belongs to — here only. Anybody else is told the
     * password is wrong.
     */
    if (r.why === "wrong" && profileExists(name) && (proven(name) || (hasPassword(name) && (await checkPassword(name, pass))))) {
      if (!stillWanted()) return;
      return openHereOnly(name);
    }
    signInFailed(r);
  } finally {
    if (stillWanted()) {
      signingIn = false;
      signInAbort = null;
    }
  }
}

/** A profile that cannot go online under its name, opened on this device. */
function openHereOnly(name) {
  doSignIn(name);
  toast("OPENED THE PROFILE SAVED ON THIS DEVICE — THAT NAME CANNOT GO ONLINE");
}

function signInFailed(r) {
  if (r.why === "offline" && r.status === -1) return; // cancelled on purpose
  sfx.dryFire();
  $("signin-note").textContent =
    r.why === "taken"
      ? "That name is taken — somebody already has it. Pick another."
      : r.why === "wrong"
        ? "Wrong password for that name."
        : r.error ?? "Could not sign in. Try again.";
  if (r.why === "wrong") {
    $("pass-input").value = "";
    $("pass-input").focus();
  }
}

/*
 * The server said yes. Lay the account's save in (a login) or keep what this
 * device carried up (a signup), sign in, and write down what the server holds
 * — the copy it agreed to, not what doSignIn adds after, so a guest's run or
 * the welcome gift that doSignIn puts in still goes up on the next save.
 */
function finishOnline(r, made, carried = null) {
  const name = r.name;
  setToken(r.token);
  let agreed = carried;
  if (!made) {
    /*
     * A profile of this name already here that has never been in step with
     * this account. If it has been played more than the account has, it is
     * the one kept, and goes up over it; otherwise it is put aside — not lost
     * — and the account's copy comes in.
     */
    const neverSynced = profileExists(name) && syncState(name).rev < 0;
    const localWins = neverSynced && (r.progress == null || playedIn(collectProgress(name)) > playedIn(r.progress));
    if (localWins) agreed = r.progress ?? null;
    else {
      if (neverSynced) backupProfile(name);
      if (r.progress != null) applyProgress(name, r.progress);
      agreed = r.progress != null ? collectProgress(name) : null;
    }
  }
  doSignIn(name);
  setSyncState(name, { rev: r.rev ?? 0, copy: agreed });
  sync.ready = true;
  toast(made ? "ACCOUNT CREATED" : "SIGNED IN");
  renderAccount();
  void pushAccount();
  void syncPurchases();
}

/*
 * Keeping the account and this device in step.
 *
 * The server numbers every save it takes (`rev`), and this device remembers
 * the number and the exact save it last agreed with (account.js syncState).
 * From those two, every case has one answer:
 *
 *   nothing changed anywhere           nothing to do
 *   only this device changed           send it up, built on the number it has
 *   only the account changed           take the account's copy
 *   both changed                       keep whichever has been played more
 *
 * Nothing is ever sent up before this device has first heard what the
 * server holds (`sync.ready`) — sending first is how an old copy on a tablet
 * used to overwrite the progress made since on a phone.
 */
const sync = { ready: false, busy: false, purchasesDone: false };

/** Lay the account's copy in and redraw everything it touches. */
function takeServerCopy(name, progress) {
  if (!applyProgress(name, progress)) return false;
  reloadShop();
  reloadBank();
  reloadStarter();
  reloadWallet();
  syncCodeTokens();
  renderAccount();
  renderShopButton();
  renderStarterButton();
  applySkin(skinById(wallet.equipped));
  return true;
}

/*
 * Both sides moved on since they last agreed. The one played more is kept:
 * it is the one with more play since they parted. Returns true when this
 * device's copy is to be sent up over the account's.
 */
function settleBothChanged(name, server) {
  const local = collectProgress(name);
  if (server.progress == null || playedIn(local) > playedIn(server.progress)) {
    setSyncState(name, { rev: server.rev, copy: syncState(name).copy });
    return true;
  }
  if (takeServerCopy(name, server.progress)) {
    setSyncState(name, { rev: server.rev, copy: collectProgress(name) });
    toast("LOADED YOUR NEWER PROGRESS FROM YOUR OTHER DEVICE");
  }
  return false;
}

/** The session ended (signed out or deleted on another device): stop, say so, offer the way back. */
function sessionLost(tok) {
  if (token() === tok) setToken(null);
  sync.ready = false;
  renderAccount();
  toast("SIGNED OUT ONLINE — SIGN IN AGAIN TO KEEP SAVING ONLINE");
}

async function pullAccount() {
  if (!accountsOnline() || !signedIn() || !payReady() || sync.busy) return;
  const name = account.name;
  const tok = token();
  sync.busy = true;
  let send = false;
  try {
    const r = await pullProgress(tok);
    // signed out or into someone else while it was out: this answer is nobody's now
    if (account.name !== name || token() !== tok) return;
    if (r.status === 401) return sessionLost(tok);
    if (!r.ok) return; // offline, or the server still asleep: the next round tries again
    const st = syncState(name);
    const local = collectProgress(name);
    if (r.rev === st.rev) send = local !== st.copy;
    else if (local === st.copy) {
      if (r.progress != null && takeServerCopy(name, r.progress)) setSyncState(name, { rev: r.rev, copy: collectProgress(name) });
      else setSyncState(name, { rev: r.rev, copy: st.copy });
    } else send = settleBothChanged(name, r);
    sync.ready = true;
  } finally {
    sync.busy = false;
  }
  if (send) void pushAccount();
  // bought while away: only now, so the copy just taken cannot land on top of it
  if (sync.ready && !sync.purchasesDone) {
    sync.purchasesDone = true;
    void syncPurchases(sync.purchaseRetries ?? 0);
  }
}

async function pushAccount(closing = false) {
  if (!accountsOnline() || !signedIn() || !payReady() || !sync.ready || sync.busy) return;
  const name = account.name;
  const tok = token();
  const st = syncState(name);
  const local = collectProgress(name);
  if (local === st.copy) return;
  sync.busy = true;
  let again = false;
  try {
    const r = await pushProgress(local, st.rev, { keepalive: closing, tok });
    // what the server now holds is true of that account whoever is signed in now
    if (r.ok) setSyncState(name, { rev: r.rev, copy: local });
    if (account.name !== name || token() !== tok) return;
    if (r.status === 401) return sessionLost(tok);
    if (r.status === 409) again = settleBothChanged(name, r);
    // anything else — offline, asleep, full — the next round tries again
  } finally {
    sync.busy = false;
  }
  if (again) void pushAccount(closing);
}

// a token with nobody signed in is left over from a sign-out that never finished: it goes
if (token() && !signedIn()) setToken(null);
void pullAccount();
setInterval(() => void (sync.ready ? pushAccount() : pullAccount()), 15000);
addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") void pushAccount(true);
  // back to the game: another device may have played in between
  else void pullAccount();
});

/*
 * With a payment server configured, the same name and password open the
 * account there too — a purchase needs an account to land on — and anything
 * already bought comes down at once. With none configured this does nothing.
 */
async function linkServer(email, pass) {
  if (!paymentsConfigured() || pass.length < MIN_PASSWORD) return;
  const err = await connectAccount(email, pass);
  if (err) toast(err.toUpperCase());
  else void syncPurchases();
}

/** Ask the server what has been bought and lay it onto this device. */
async function syncPurchases(retries = 0) {
  if (!paymentsConfigured()) return;
  const got = applyPurchases(await claimPurchases());
  if (got.length) {
    toast("PURCHASE RECEIVED — THANK YOU");
    syncCodeTokens();
    renderShopButton();
    renderStarterButton();
    renderAccount();
  } else if (retries > 0) {
    // Stripe's webhook can land a moment after the player is sent back
    setTimeout(() => void syncPurchases(retries - 1), 3000);
  }
}

function doSignIn(name) {
  if (!signIn(name)) return;

  // the shop, the bank and the starter guns belong to the account too, so
  // they are swapped with the wallet
  reloadShop();
  reloadBank();
  reloadStarter();
  if (profileExists(account.name)) {
    reloadWallet(); // returning player: load what they had
  } else {
    keepCurrentProgress(); // new profile keeps whatever this guest earned
  }

  closeSignIn();
  renderAccount();
  renderCodeBox();
  /*
   * The code's grants are per-account too — it lives in the wallet — so they
   * are re-applied to the shop that was just loaded. Then the buttons, which
   * show the token count and whether a daily is waiting, and both would
   * otherwise still read the account you signed out of.
   */
  syncCodeTokens();

  /*
   * A present for turning up. Once per account, and after the wallet has been
   * loaded — handing it over first would write it into the guest wallet and
   * then have it overwritten by the profile being read in.
   */
  const welcome = claimWelcome();
  if (welcome > 0) {
    earnCoins(welcome);
    banner("WELCOME", 2600);
    toast(`+${welcome} COINS TO START YOU OFF`);
  }

  renderShopButton();
  renderStarterButton();
  applySkin(skinById(wallet.equipped));
  if (!$("skins").classList.contains("hidden")) renderStore();
}

/** Back to a clean guest, after a sign-out or a delete. */
function becomeGuest() {
  signOut();
  resetWallet(); // the guest left behind starts clean
  reloadShop(); // and gets the device shop back, not the account's
  reloadBank();
  reloadStarter();
  syncCodeTokens();
  renderShopButton();
  renderStarterButton();
  renderAccount();
  renderCodeBox();
  applySkin(skinById(wallet.equipped));
  if (!$("skins").classList.contains("hidden")) renderStore();
}

$("account-box").addEventListener("click", (e) => {
  if (e.target.closest("#signin-btn")) openSignIn();
  // a profile only on this device, put online under its own name (or another)
  if (e.target.closest("#online-btn")) openSignIn(account.name ?? "");
  if (e.target.closest("#acct-delete")) {
    if (deleting) return; // one delete at a time; the button says it is on its way
    clearTimeout(deleteArmTimer);
    if (!deleteArmed) {
      deleteArmed = true;
      sfx.dryFire();
      renderAccount();
      toast("THIS DELETES THE ONLINE ACCOUNT AND ITS PROGRESS FOR GOOD");
      deleteArmTimer = setTimeout(() => {
        deleteArmed = false;
        renderAccount();
      }, 5000);
      return;
    }
    deleteArmed = false;
    deleting = true;
    renderAccount();
    const who = account.name;
    const tok = token();
    void deleteOnlineAccount(tok).then((r) => {
      deleting = false;
      if (!r.ok) {
        toast((r.error ?? "COULD NOT DELETE THE ACCOUNT").toUpperCase());
        renderAccount();
        return;
      }
      if (token() === tok) setToken(null);
      sync.ready = false;
      deleteProfile(who);
      // still signed in to that name (not switched meanwhile): back to a guest
      if (account.name?.toLowerCase() === who.toLowerCase() || !signedIn()) becomeGuest();
      else renderAccount();
      toast("ACCOUNT DELETED — THE NAME IS FREE AGAIN");
    });
    return;
  }
  if (e.target.closest("#signout-btn")) {
    /*
     * The last of the progress goes up, sent with this session's own token —
     * which is let go of here and now, not when the save lands. Clearing it
     * "when the save lands" could clear the token of the next account signed
     * in, if that sign-in was quicker.
     */
    const tok = token();
    const who = account.name;
    if (accountsOnline() && tok && sync.ready) {
      const st = syncState(who);
      const last = collectProgress(who);
      if (last !== st.copy) {
        void pushProgress(last, st.rev, { keepalive: true, tok }).then((r) => {
          if (r.ok) setSyncState(who, { rev: r.rev, copy: last });
        });
      }
    }
    if (tok) setToken(null);
    sync.ready = false;
    becomeGuest();
  }
});

$("signin").addEventListener("click", (e) => {
  const del = e.target.closest("button[data-del]");
  if (del) {
    const who = del.dataset.del;
    const arming = armedDelete !== who;
    if (arming) {
      // first tap only arms it, so nothing is lost to a mis-tap
      armedDelete = who;
      sfx.dryFire();
    } else {
      /*
       * This list only ever removes the copy kept on this device. An online
       * account is deleted from the account box while signed in to it —
       * which this panel is never open for.
       */
      armedDelete = null;
      const current = account.name?.toLowerCase() === who.toLowerCase();
      deleteProfile(who);
      sfx.swap?.();
      if (current) becomeGuest();
      else renderAccount();
    }
    /*
     * Redraw first, THEN write the message. openSignIn resets the note to the
     * standard "saved in this browser" line, so setting it beforehand put the
     * warning on screen for no frames at all — the confirmation nobody could
     * read is the same as no confirmation.
     */
    openSignIn();
    $("signin-note").textContent = arming
      ? `Tap again to remove ${who} and everything saved under it from this device. This cannot be undone.`
      : accountsOnline()
        ? `${who} removed from this device. To delete the online account itself, sign in to it and delete it here.`
        : `${who} deleted.`;
    return;
  }

  const chip = e.target.closest("button[data-profile]");
  if (chip) {
    // a chip fills the address in; the password still has to be typed
    $("name-input").value = chip.dataset.profile;
    $("pass-input").focus();
    return;
  }
  if (e.target.closest("#google-btn")) return void ssoSignIn("google");
  if (e.target.closest("#apple-btn")) return void ssoSignIn("apple");
  if (e.target.closest("#signin-go")) {
    void emailSignIn($("name-input").value, $("pass-input").value);
    return;
  }
  if (e.target.closest("#signin-cancel")) {
    // chose to stay a guest: do not ask again every time the page loads
    try {
      localStorage.setItem(ASKED_KEY, "1");
    } catch {
      /* storage unavailable */
    }
    closeSignIn();
  }
});

$("signin").addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.key === "Enter") void emailSignIn($("name-input").value, $("pass-input").value);
  if (e.key === "Escape") closeSignIn();
});
$("signin").addEventListener("keyup", (e) => e.stopPropagation());

renderAccount();

/*
 * Offered once, on the first visit.
 *
 * Asked every load it would be nagging, so taking "play as guest" is
 * remembered — and so is signing in, since `restoreLast` will have put the
 * name back before this runs. Either way the SIGN IN button on the main
 * screen is still there for anyone who changes their mind.
 */
if (!signedIn() && localStorage.getItem(ASKED_KEY) !== "1") {
  try {
    localStorage.setItem(ASKED_KEY, "1");
  } catch {
    /* storage unavailable — it will simply ask again next time */
  }
  openSignIn();
}

applySkin(skinById(wallet.equipped));


let inLobby = true;
let panelKind = null; // null | "settings"

function renderPanel() {
  const from = game.startWaveAt ?? 1;
  const assists = [inputPrefs.fireMode === "autoaim" && "Auto Aim", inputPrefs.autoShoot && "Auto Shoot"].filter(Boolean);
  ui.settingsSub.textContent =
    `Zombies · ${mapById(game.mapId).name} · ${game.diff.label}` +
    (from > 1 ? ` · from wave ${from}` : "") +
    (assists.length ? ` · ${assists.join(" + ")}` : "");

  ui.lobbyPanel.classList.toggle("hidden", !panelKind);
  $("settings-btn").classList.toggle("on", panelKind === "settings");
  if (!panelKind) return;

  ui.lobbyPanel.innerHTML = `
    <div class="panel-label">MAP</div>
    <div class="opt-grid">
      ${ZOMBIE_MAPS.map(
        (m) => `<button class="opt ${m.id === game.mapId ? "on" : ""}" data-map="${m.id}">
          <span class="t">${m.name}</span><span class="d">${m.blurb}</span></button>`,
      ).join("")}
    </div>

    <div class="panel-label">DIFFICULTY</div>
    <div class="opt-grid">
      ${DIFFICULTIES.map(
        (d) => `<button class="opt ${d.id === game.diff.id ? "on" : ""}" data-diff="${d.id}">
          <span class="t">${d.label}</span><span class="d">${d.blurb}</span>
          <span class="s">×${d.damage} damage · ×${d.count} count · ×${d.speed} speed · ×${d.health} health</span>
        </button>`,
      ).join("")}
    </div>
    <div class="panel-label">STARTING WAVE</div>
    <div class="wave-pick">
      <input id="wave-input" type="number" min="1" max="${MAX_START_WAVE}" step="1"
             value="${game.startWaveAt ?? 1}" inputmode="numeric" />
      <button class="opt-go" data-wave-set="1">SET</button>
      <span class="wave-readout">
        starting with <b>${startingPoints(game.startWaveAt ?? 1).toLocaleString()}</b> points
      </span>
    </div>
    <div class="opt-grid small">
      ${START_WAVE_CHOICES.map(
        (n) => `<button class="opt ${n === (game.startWaveAt ?? 1) ? "on" : ""}" data-wave="${n}">
          <span class="t">Wave ${n.toLocaleString()}</span>
          <span class="s">${startingPoints(n).toLocaleString()} points</span>
        </button>`,
      ).join("")}
    </div>
    <div class="field-hint" style="padding:0 2px 6px">
      Any wave from 1 to ${MAX_START_WAVE.toLocaleString()}. Every one skipped
      pays ${SKIP_POINTS} points — the kind that buys doors, walls and the box.
      Coins are paid for clearing a wave, so the ones you skip pay none.
      Survive wave ${MAX_START_WAVE.toLocaleString()} and the game ends.
    </div>
${settingsHtml()}`;
}

/*
 * Graphics and sound, the same block in the lobby's panel and in the pause
 * menu — changing the quality used to mean leaving the game to do it.
 */
function settingsHtml() {
  const toggle = (key, on, title, blurb) => `
    <button class="opt ${on ? "on" : ""}" data-toggle="${key}">
      <span class="t">${title} — ${on ? "ON" : "OFF"}</span>
      <span class="s">${blurb}</span>
    </button>`;
  return `
    <div class="panel-label">CONTROLS</div>
    <label class="sens-row">
      <span class="sens-name">LOOK SENSITIVITY</span>
      <input type="range" data-sens="1" min="${SENS.min}" max="${SENS.max}" step="${SENS.step}" value="${inputPrefs.sens}" />
      <b class="sens-val">${inputPrefs.sens.toFixed(2)}×</b>
    </label>
    <div class="panel-label">FIRE MODE</div>
    <div class="opt-grid small" style="grid-template-columns:1fr 1fr">
      ${FIRE_MODES.map(
        (m) => `<button class="opt ${inputPrefs.fireMode === m.id ? "on" : ""}" data-fire="${m.id}">
          <span class="t">${m.name.toUpperCase()}</span>
          <span class="s">${m.blurb}</span>
        </button>`,
      ).join("")}
    </div>
    <div class="opt-grid small" style="grid-template-columns:1fr;margin-top:7px">
      ${toggle("autoshoot", inputPrefs.autoShoot, "AUTO SHOOT", "Goes with either mode: look at a zombie and the gun fires by itself.")}
    </div>
    <div class="panel-label">GRAPHICS</div>
    <div class="opt-grid small gfx-grid">
      <button class="opt ${gfx.retro ? "on" : ""}" data-gfx="-1">
        <span class="t">SUPER LOW</span>
        <span class="s">${gfxBlurb(-1)}</span>
      </button>
      ${QUALITY_NAMES.map(
        (n, i) => `<button class="opt ${!gfx.retro && gfx.level === i ? "on" : ""}" data-gfx="${i}">
          <span class="t">${n.toUpperCase()}</span>
          <span class="s">${gfxBlurb(i)}</span>
        </button>`,
      ).join("")}
    </div>
    <div class="opt-grid small" style="grid-template-columns:1fr 1fr">
      ${toggle("mblur", gfx.motionBlur, "MOTION BLUR", "Smears the picture as you turn. Medium and above.")}
      ${toggle("fps", gfx.fps, "FPS COUNTER", "Frames a second, in the top corner.")}
    </div>
    <div class="panel-label">SOUND</div>
    <div class="opt-grid small" style="grid-template-columns:1fr">
      ${toggle("sfx", audioPrefs.sfx, "SOUND EFFECTS", "Guns, zombies, footsteps, the wind at night.")}
    </div>
    <div class="panel-label">LANGUAGE</div>
    <div class="opt-grid small" style="grid-template-columns:1fr 1fr">
      ${i18n.LANGS.map(
        // each language is named in itself, so it is never translated
        (l) => `<button class="opt ${i18n.lang === l.id ? "on" : ""}" data-lang="${l.id}"><span class="t" data-no-tr>${l.name}</span></button>`,
      ).join("")}
    </div>
    ${extraSettingsHtml()}`;
}

/* A click on that block, from either place. True if it was one of its buttons. */
function handleSettingsClick(el) {
  if (extraSettingsClick(el)) return true;
  if (el.dataset.gfx) {
    setGraphics(Number(el.dataset.gfx));
    return true;
  }
  if (el.dataset.fire) {
    setFireMode(el.dataset.fire);
    return true;
  }
  if (el.dataset.lang) {
    i18n.setLang(el.dataset.lang);
    renderDeviceLine();
    return true;
  }
  const k = el.dataset.toggle;
  if (!k) return false;
  if (k === "mblur") gfx.motionBlur = !gfx.motionBlur;
  if (k === "fps") gfx.fps = !gfx.fps;
  if (k === "autoshoot") setAutoShoot(!inputPrefs.autoShoot);
  if (k === "mblur" || k === "fps") saveGfx();
  if (k === "sfx") {
    audioPrefs.sfx = !audioPrefs.sfx;
    saveAudioPrefs();
  }
  syncFpsCounter();
  return true;
}

/*
 * The sensitivity slider, from either place. It is not re-drawn while it is
 * being dragged — that would drop the drag — so only its readout changes.
 */
function handleSettingsInput(e) {
  const r = e.target.closest?.("[data-sens]");
  if (!r) return;
  setSensitivity(r.value);
  const out = r.parentElement.querySelector(".sens-val");
  if (out) out.textContent = `${inputPrefs.sens.toFixed(2)}×`;
}

/* The frame counter in the corner: shown or not, and how fast things are going. */
const fpsMeter = { frames: 0, since: 0 };
function syncFpsCounter() {
  $("fps")?.classList.toggle("hidden", !gfx.fps);
  // start counting afresh, or the first reading includes the time it was off
  fpsMeter.frames = 0;
  fpsMeter.since = 0;
}
function tickFps() {
  if (!gfx.fps) return;
  // wall-clock time, not the frame delta: that is clamped, and would never read below 20
  const now = performance.now();
  if (!fpsMeter.since) fpsMeter.since = now;
  fpsMeter.frames++;
  const span = (now - fpsMeter.since) / 1000;
  if (span >= 0.5) {
    const el = $("fps");
    const rate = fpsMeter.frames / span;
    if (el) el.textContent = `${rate < 10 ? rate.toFixed(1) : Math.round(rate)} FPS · ${qualityName().toUpperCase()}`;
    fpsMeter.frames = 0;
    fpsMeter.since = now;
  }
}
syncFpsCounter();

// a function, not a const: renderPanel can run before this line has been reached
function gfxBlurb(i) {
  if (i < 0) return "The original look: blocks, cone trees, no effects. Fastest.";
  return [
    "No post effects. For older tablets.",
    "Bloom, fog, depth of field.",
    "Adds ambient occlusion, god rays, soft shadows.",
    "Everything, sharpest shadows, finest bodies.",
  ][i];
}

/* Change the graphics preset live: resolution, shadows, textures, the post chain. */
function setGraphics(level) {
  // -1 is Super Low: Low underneath, with the old look on top
  const wasRetro = !!gfx.retro;
  gfx.retro = level < 0;
  level = Math.max(0, level);
  gfx.level = level;
  saveGfx();
  setBodyDetail(preset().body);
  // everything already built moves onto the new textures, the borrowed ones too
  bakeSurfaces(renderer, preset().texture, [scene, lobbyScene]);
  buildComposer();
  foliage?.setQuality(level);
  fx.setQuality(level);
  // the map is built in one look or the other, so a change mid-game shows from the next one
  const midGame = !inLobby && wasRetro !== gfx.retro;
  toast(`GRAPHICS: ${qualityName().toUpperCase()}${midGame ? " — THE MAP CHANGES NEXT GAME" : ""}`);
}

ui.lobbyPanel.addEventListener("input", handleSettingsInput);

ui.lobbyPanel.addEventListener("click", (e) => {
  const el = e.target.closest("button");
  if (!el || el.disabled) return;

  if (el.dataset.wave) {
    setStartWave(Number(el.dataset.wave));
    return;
  }

  if (handleSettingsClick(el)) {
    renderPanel();
    return;
  }

  if (el.dataset.waveSet) {
    setStartWave(Number($("wave-input")?.value));
    return;
  }

  if (el.dataset.map) game.mapId = el.dataset.map;
  if (el.dataset.diff)
    game.diff = DIFFICULTIES.find((d) => d.id === el.dataset.diff) ?? game.diff;

  sfx.reload();
  renderPanel();
});

// typing a starting wave must not drive the game
ui.lobbyPanel.addEventListener("keydown", (e) => e.stopPropagation());
ui.lobbyPanel.addEventListener("keyup", (e) => e.stopPropagation());

$("settings-btn").addEventListener("click", () => {
  panelKind = panelKind === "settings" ? null : "settings";
  renderPanel();
});

function toLobby() {
  tut?.stop();
  emit("lobby");
  inLobby = true;
  setAmbient(null);
  ambientNow = null;
  panelKind = null;
  game.running = false;
  game.over = false;
  controls.unlock();
  for (let i = zombies.length - 1; i >= 0; i--) removeZombie(zombies[i], i);
  ui.hud.classList.add("hidden");
  ui.pause.classList.add("hidden");
  ui.dead.classList.add("hidden");
  ui.lobby.classList.remove("hidden");
  $("power-btn").classList.add("hidden");
  $("hero-btn").classList.add("hidden");
  $("t-hero").classList.add("hidden");
  document.body.classList.remove("has-hero");
  resetHero();
  renderPanel();
}

// ── start / restart ──────────────────────────────────────────────
/*
 * Android's Back button (or the edge swipe) closes the app when the page has
 * no history to go back through — so a stray swipe ended a run, unsaved. A run
 * keeps one history entry of its own: Back spends it, and pauses instead.
 */
let backGuard = false;
function guardBack() {
  if (backGuard || !touchMode) return;
  try {
    history.pushState({ za: "run" }, "");
    backGuard = true;
  } catch {
    /* history unavailable */
  }
}
addEventListener("popstate", () => {
  if (!backGuard) return;
  backGuard = false;
  if (game.running && !game.over) {
    game.running = false;
    keys.clear();
    game.triggerHeld = false;
    showPause();
  }
});

// turned upright in a fight: the rotate notice covers the screen, so the run waits behind it
matchMedia("(orientation: portrait) and (pointer: coarse)").addEventListener?.("change", (e) => {
  if (!e.matches || !game.running || game.over) return;
  game.running = false;
  keys.clear();
  game.triggerHeld = false;
  showPause();
});

function beginPlay() {
  guardBack();
  ui.lobby.classList.add("hidden");
  ui.pause.classList.add("hidden");
  ui.dead.classList.add("hidden");
  ui.hud.classList.remove("hidden");
  inLobby = false;
  game.running = true;
  clock.getDelta(); // drop the accumulated idle time
  grabMouse();
  audio();
  // the night (or the day) round you, started once per map, not on every resume
  const wantAmbient = mapLook?.day ? "day" : "night";
  if (ambientNow !== wantAmbient) {
    ambientNow = wantAmbient;
    setAmbient(wantAmbient);
  }
  // the device answer is known by now, so bloom can be decided
  if (!composer) buildComposer();
}

function resetGame() {
  player.alive = true;
  game.killedBy = null;
  game.revivesUsed = 0;
  ownedPerks.clear();
  player.maxHp = 100;
  for (let i = zombies.length - 1; i >= 0; i--) removeZombie(zombies[i], i);
  buildMap(mapById(game.mapId));
  // compile every shader the map uses up front, rather than stalling on the
  // first frame each kind of thing comes into view — grass, leaves, fire,
  // bodies. A tick later, so it is not part of building the map itself.
  setTimeout(() => {
    try {
      renderer.compile(scene, viewCam);
    } catch {
      /* a driver that cannot precompile just compiles as it draws */
    }
  }, 0);
  /*
   * Stand on the map, not in it.
   *
   * The start point is an x and a z, and y was always zero — fine on a map
   * whose ground is the ground, wrong on one with a raised floor. On Sea Change
   * the deck is a solid slab a unit thick, so spawning at zero put you inside
   * it: the push-out shoved you every frame, which reads as not being able to
   * move, and being inside the floor is also why you could see and shoot
   * through everything. Crouching only pushed you further in.
   */
  const [sx, sz] = mapDef.start;
  player.pos.set(sx, 0, sz);
  pushOut(player.pos, PLAYER_R); // never start inside a prop
  player.pos.y = groundHeightAt(player.pos, PLAYER_R, 40);
  player.vel.set(0, 0, 0);
  player.vy = 0;
  // maxHp, not a literal 100 - the same mistake the regen gate made
  player.hp = player.maxHp;
  player.lastHit = 0;
  ui.flash.style.opacity = "0"; // a flash still on the screen as you died

  // These hold the game.time they expire at, and the clock is about to go back
  // to zero — leave them and the new game starts with the last one's power-ups
  // and a decoy still pulling the horde to a corner of the old map.
  bonus.points = 0;
  bonus.instakill = 0;
  lure.until = 0;

  for (const vm of Object.values(viewmodels)) vm.visible = false;
  Object.assign(game, {
    over: false,
    time: 0,
    kills: 0,
    toSpawn: 0,
    intermission: 0,
    weapon: 0,
    slots: startingSlots(),
    points: startingPoints(game.startWaveAt ?? 1),
    burstLeft: 0,
    burstTimer: 0,
    cooldown: 0,
    reloadTimer: 0,
    recoil: 0,
    aimKick: 0,
    aimKickYaw: 0,
    aimHeld: 0,
    aimHeldYaw: 0,
    triggerHeld: false,
    knifeCd: 0,
    // a skipped start gets time with the map to itself; wave 1 does not
    prep: (game.startWaveAt ?? 1) > 1 ? PREP_TIME : 0,
    stab: 0,
    stabKind: "slash",
    // a fresh run starts with a clean blade
    knifeBlood: 0,
    // and a cold Wind Cannon
    heat: 0,
    overheat: 0,
    windAt: 0,
    reloadTotal: 0,
    inspectT: -1,
  });
  paintKnife();
  // whatever you chose to start with, not the pistol by name — the per-frame
  // pass above settles it from curSlot() on the next tick either way

  renderLoadout();
  resetPower();
  resetHero();
  warmRoll();
  startWave(game.startWaveAt ?? 1);
  syncHud();
}

/*
 * The end of the game.
 *
 * Stops the run the way endGame does — over, not running, pointer released —
 * but through its own overlay, because arriving at the end of ten thousand
 * waves and being shown the same panel as a death would be a poor reward.
 */
function winGame() {
  if (game.over) return;
  tut?.stop();
  emit("run:end", { wave: WIN_WAVE, kills: game.kills, mapId: game.mapId, won: true });
  quest.won = true;
  game.over = true;
  game.running = false;
  game.wave = WIN_WAVE;
  $("won-wave").textContent = WIN_WAVE.toLocaleString();
  $("won-kills").textContent = game.kills.toLocaleString();
  $("won").classList.remove("hidden");
  controls.unlock();
  sfx.unlock?.();
  banner("THE END", 4000);
  syncHud();
}

$("won-again")?.addEventListener("click", () => {
  $("won").classList.add("hidden");
  resetGame();
  // resetting alone left game.running false: a frozen run with no overlay
  beginPlay();
});

$("won-menu")?.addEventListener("click", () => {
  $("won").classList.add("hidden");
  toLobby();
});

function endGame() {
  tut?.stop();
  emit("run:end", { wave: game.wave, kills: game.kills, mapId: game.mapId, won: false });
  const h1 = ui.dead.querySelector("h1");
  h1.textContent = game.killedBy ? `KILLED BY ${game.killedBy.toUpperCase()}` : "YOU DIED";
  h1.className = "red";
  game.over = true;
  game.running = false;
  sfx.death();
  ui.deadWave.textContent = game.wave;
  ui.deadKills.textContent = game.kills;
  controls.unlock();
  $("revive-btn").classList.toggle(
    "hidden",
    !hasToken() || game.revivesUsed >= maxRevives(),
  );
  ui.dead.classList.remove("hidden");
}

$("play-btn").addEventListener("click", () => {
  resetGame();
  beginPlay();
  tut?.newRun();
  pointsSeen = game.points;
  emit("run:start", { mapId: game.mapId, startWave: game.wave, coached: !!tut?.coaching() });
});

$("resume-btn").addEventListener("click", beginPlay);

/* The pause menu carries the same settings as the main screen. */
function showPause() {
  $("pause-settings").innerHTML = settingsHtml();
  ui.pause.classList.remove("hidden");
}
$("pause-settings").addEventListener("click", (e) => {
  const el = e.target.closest("button");
  if (el && handleSettingsClick(el)) $("pause-settings").innerHTML = settingsHtml();
});
$("pause-settings").addEventListener("input", handleSettingsInput);
// arrow keys on the slider move the slider, not you
$("pause-settings").addEventListener("keydown", (e) => {
  if (e.target.matches("input")) e.stopPropagation();
});

$("retry-btn").addEventListener("click", () => {
  resetGame();
  beginPlay();
  tut?.newRun();
  pointsSeen = game.points;
  emit("run:start", { mapId: game.mapId, startWave: game.wave, coached: !!tut?.coaching() });
});

// Clicking it only works while the pointer is free — during play the mouse is
// captured for aiming, so F is the reliable trigger.
$("power-btn").addEventListener("click", activatePower);

$("quit-btn").addEventListener("click", toLobby);
$("menu-btn").addEventListener("click", toLobby);

// the main screen is what you see first
renderPanel();

/*
 * The privacy policy and the deletion page open over the game. Following the
 * link would leave the game, and a guest's coins and skins are never saved.
 * In Arabic they open at the Arabic half.
 */
document.addEventListener(
  "click",
  (e) => {
    const a = e.target.closest?.('a[href="privacy.html"], a[href="delete-account.html"]');
    if (!a || a.closest("#legal")) return;
    e.preventDefault();
    sfx.click?.();
    $("legal-frame").src = a.getAttribute("href") + (i18n.lang === "ar" ? "#ar" : "");
    $("legal").classList.remove("hidden");
  },
  true,
);
$("legal-close").addEventListener("click", () => {
  sfx.click?.();
  $("legal").classList.add("hidden");
  $("legal-frame").src = "about:blank";
});

tut = createTutorial({
  touch: () => touchMode,
  running: () => game.running && !game.over && player.alive,
  position: () => player.pos,
  heading: () => {
    camera.getWorldDirection(_tutDir);
    return Math.atan2(_tutDir.x, _tutDir.z);
  },
  aiming: () => aiming(),
  points: () => game.points,
  kills: () => game.kills,
  hasPower: () => !!skinById(wallet.equipped).power,
  hasAbility: () => !!heroAbility()?.z,
  // the main screen with nothing over it: no sign-in, no device question, no panel, not held upright
  lobbyFree: () =>
    inLobby &&
    ["signin", "device", "shop", "skins", "starter", "lobby-panel"].every((id) => $(id)?.classList.contains("hidden") ?? true) &&
    getComputedStyle($("rotate-hint")).display === "none",
  click: () => sfx.click?.(),
  good: () => sfx.unlock?.(),
});
$("tour-btn").addEventListener("click", () => {
  sfx.click?.();
  tut.howToPlay();
});

// prime the view before the first click
viewmodels.fiveseven.visible = true;
camera.position.set(0, EYE, 8);
renderLoadout();
syncHud();

/* ── soldiers ──────────────────────────────────────────────────── */

/*
 * An operator: the sculpted body from src/gfx/humanoid.js in fatigues, with
 * whatever gear the skin issues, holding a rifle at the ready. Used for you
 * in third person, the figure on the main screen and the prisoner.
 *
 * The gun hangs off the body's group rather than a hand, and the hands are put
 * on it by inverse kinematics each frame — so the weapon points where the
 * operator faces, and the arms do whatever they must to hold it there.
 */
const SOLDIER_SKIN = { skin: 0xc7a887, secondary: 0x2c3340, accent: 0x1e2028, gear: ["helmet", "plate"] };

function soldierLook(s) {
  return {
    zombie: 0,
    skin: s.skin ?? 0xc7a887,
    shirt: s.primary ?? 0x4a5a6a,
    pants: s.secondary ?? 0x2c3340,
    shoe: 0x1a1a1a,
    glove: s.accent ?? 0x1e2028,
    hem: 0.9,
    sleeve: 1.0,
    trousers: 1.0,
    shoes: 1,
    hair: 0x1e1812,
    hairLeft: 1,
    seed: Math.random() * 10,
    // a Special OP character may go bare-handed, in shorts or short sleeves
    ...(s.look ?? {}),
  };
}

function buildSoldier(colour, skin = null, opts = {}) {
  const s = skin ?? { ...SOLDIER_SKIN, primary: colour };
  const rig = createHumanoid({ build: "soldier", look: soldierLook(s) });
  dressGear(rig, s);
  const gun = new THREE.Group();
  gun.position.set(-0.075, 1.3, 0.26);
  rig.group.add(gun);
  if (opts.gun !== false) {
    // the same gun a player would carry, at a lower level of detail; its barrel
    // runs along -Z, and the operator faces +Z
    const wm = buildWorldModel(opts.weapon ?? "m27");
    wm.rotation.y = Math.PI;
    gun.add(wm);
  }
  return {
    group: rig.group,
    rig,
    torso: rig.torso,
    head: rig.head,
    legL: rig.bones.thighL,
    legR: rig.bones.thighR,
    mats: [],
    gun: opts.gun === false ? null : gun,
    gripR: new THREE.Vector3(0, -0.05, -0.08),
    gripL: new THREE.Vector3(0, -0.035, 0.2),
  };
}

/* ── the decoy, and what hurts you where you stand ─────────────── */

// the Decoy power-up: the horde goes after this spot instead of you
const lure = { x: 0, z: 0, until: 0 };
const lureActive = () => game.time < lure.until;

/** Lava, braziers, the bus and the Mending power, once a frame. */
function updateHazards(dt) {
  /*
   * Standing in a crack. It burns while you are in it and stops the moment
   * you are out, which is what makes the streets a question of where you put
   * your feet rather than a wall you cannot cross.
   */
  if (player.alive && player.pos.y < 1.2 && lavaPools.length && inLava(player.pos.x, player.pos.z)) {
    hurtPlayer(22 * dt, "the lava");
    ui.vignette.style.opacity = "0.5";
    player.lastHit = game.time;
  }

  /*
   * The other two hazards. A brazier burns whoever stands in it, and the bus
   * is a moving lump of steel: stepping into its path while it is driving
   * knocks you flat and away, and it does not stop for you.
   */
  if (player.alive) {
    for (const b of braziers) {
      if (player.pos.y < 1.4 && Math.hypot(player.pos.x - b.x, player.pos.z - b.z) < 0.78) {
        hurtPlayer(26 * dt, "a brazier");
        ui.vignette.style.opacity = "0.5";
        player.lastHit = game.time;
      }
    }
    game.busHitCd = Math.max(0, (game.busHitCd ?? 0) - dt);
    if (bus.group && !bus.riding && bus.wait <= 0 && game.busHitCd <= 0 && player.pos.y < BUS.FLOOR + BUS.H) {
      const l = busLocal(player.pos.x, player.pos.z);
      if (Math.abs(l.x) < BUS.W + PLAYER_R && Math.abs(l.z) < BUS.D + PLAYER_R && player.pos.y < BUS.FLOOR - 0.3) {
        game.busHitCd = 1.2;
        hurtPlayer(45, "the bus");
        // thrown clear, out of the side it hit you with
        const away = new THREE.Vector3(player.pos.x - bus.x, 0, player.pos.z - bus.z).normalize();
        player.vel.x += away.x * 9;
        player.vel.z += away.z * 9;
        player.vy = Math.max(player.vy, 5);
        player.grounded = false;
      }
    }
  }

  // Mending: health coming back a little at a time rather than all at once
  if (powerActive("regen") && player.hp > 0) {
    player.hp = Math.min(player.maxHp, player.hp + powerAmount("regen") * dt);
    syncHud();
  }
}

/* ── device and touch controls ───────────────────────────────── */


function applyDevice(kind) {
  touchMode = kind === "touch";
  try {
    localStorage.setItem(DEVICE_KEY, kind);
  } catch {
    /* storage unavailable */
  }
  $("touch").classList.toggle("hidden", !touchMode);
  document.body.classList.toggle("touch", touchMode);
  renderDeviceLine();
}

function renderDeviceLine() {
  const el = $("device-line");
  if (!el) return;
  el.innerHTML = `Playing on <b>${touchMode ? "phone / tablet" : "laptop"}</b> —
    <button id="device-change">change</button>
    <button id="lang-switch" data-no-tr>${i18n.lang === "ar" ? "English" : "العربية"}</button>
    <a id="privacy-link" href="privacy.html">privacy</a>`;
}

/*
 * A screen that is only ever touched: a phone or a tablet with no mouse, or
 * the Play app, which runs on nothing else. Asking those "laptop or tablet?"
 * with LAPTOP as the highlighted answer left a phone player one tap from a
 * game with no controls on screen at all.
 */
function touchFirst() {
  try {
    return IN_PLAY_APP || (matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches);
  } catch {
    return false;
  }
}

function askDevice() {
  // the likely answer is the highlighted one
  const touchy = touchMode || touchFirst();
  for (const b of document.querySelectorAll("#device button[data-device]")) {
    b.classList.toggle("ghost", (b.dataset.device === "touch") !== touchy);
  }
  $("device").classList.remove("hidden");
}

$("device").addEventListener("click", (e) => {
  const el = e.target.closest("button[data-device]");
  if (!el) return;
  applyDevice(el.dataset.device);
  $("device").classList.add("hidden");
  sfx.click?.();
});

/* ── looking around by dragging ── */

/*
 * Which finger is doing what.
 *
 * The left of the screen is the stick, wherever the thumb lands in it.
 * Anywhere else that is not a button turns the camera — and so does FIRE: drag
 * the trigger and you aim while you shoot, with one thumb. A newer finger on
 * empty screen takes the camera over, so the thumb on FIRE never holds it.
 *
 * No other button claims the camera. JUMP and RELOAD used to: pressing one
 * while the other thumb was looking left that thumb unable to turn until the
 * button was let go.
 */
const STICK_ZONE = 0.42; // the share of the screen, from the left, that is the stick
let lookId = null;
let lookX = 0;
let lookY = 0;

function claimLook(t) {
  lookId = t.identifier;
  lookX = t.clientX;
  lookY = t.clientY;
}

addEventListener(
  "touchstart",
  (e) => {
    if (!touchMode || !game.running) return;
    for (const t of e.changedTouches) {
      const btn = t.target?.closest?.("button[data-touch]");
      if (btn) {
        if (btn.dataset.touch === "fire" && lookId === null) claimLook(t);
        continue;
      }
      // below the pause button and the health bar, the left is the stick
      if (t.clientX < innerWidth * STICK_ZONE && t.clientY > 80) {
        if (stickId === null) startStick(t);
      } else claimLook(t);
    }
  },
  { passive: true },
);

addEventListener(
  "touchmove",
  (e) => {
    if (!touchMode) return;
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) dragStick(t);
      else if (t.identifier === lookId) {
        // the same halving the mouse gets down the sights, and the player's setting
        const s = LOOK_SENS * aim.sens;
        yaw -= (t.clientX - lookX) * s;
        pitch -= (t.clientY - lookY) * s;
        pitch = THREE.MathUtils.clamp(pitch, -1.5, 1.5);
        lookX = t.clientX;
        lookY = t.clientY;
      }
    }
  },
  { passive: true },
);

// a cancelled touch has to let go too, or the stick keeps walking you off
const endTouch = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === lookId) lookId = null;
    if (t.identifier === stickId) stopStick();
  }
};
addEventListener("touchend", endTouch);
addEventListener("touchcancel", endTouch);

/* ── the movement stick ── */

let stickId = null;
const stick = $("stick");
const knob = $("stick-knob");
// the stick's centre on screen while a thumb is on it, and the controls' zoom
const stickAt = { x: 0, y: 0, z: 1 };

/*
 * It lands under the thumb. A fixed stick only answered a thumb that came
 * down inside its circle, so a thumb landing a little off it did nothing at
 * all, and the circle drifted out from under it in a fight.
 */
function startStick(t) {
  stickId = t.identifier;
  // the controls can be zoomed down on a small screen; inside them, pixels are theirs
  stickAt.z = parseFloat(getComputedStyle($("touch")).zoom) || 1;
  const r = (stick.offsetWidth / 2) * stickAt.z;
  stickAt.x = Math.max(r + 8, Math.min(innerWidth - r - 8, t.clientX));
  stickAt.y = Math.max(r + 8, Math.min(innerHeight - r - 8, t.clientY));
  stick.style.left = `${(stickAt.x - r) / stickAt.z}px`;
  stick.style.top = `${(stickAt.y - r) / stickAt.z}px`;
  stick.style.bottom = "auto";
  stick.classList.add("live");
  dragStick(t);
}

function stopStick() {
  stickId = null;
  move2d.x = 0;
  move2d.y = 0;
  knob.style.transform = "translate(0,0)";
  stick.classList.remove("live", "running");
  // back to where it rests
  stick.style.left = stick.style.top = stick.style.bottom = "";
}

function dragStick(t) {
  const max = (stick.offsetWidth / 2) * stickAt.z;
  let dx = t.clientX - stickAt.x;
  let dy = t.clientY - stickAt.y;
  const len = Math.hypot(dx, dy) || 1;
  if (len > max) {
    dx = (dx / len) * max;
    dy = (dy / len) * max;
  }
  // a little give in the middle, so a resting thumb does not creep
  const live = len > max * 0.08;
  move2d.x = live ? dx / max : 0;
  move2d.y = live ? dy / max : 0;
  knob.style.transform = `translate(${dx / stickAt.z}px, ${dy / stickAt.z}px)`;
  // pushed far enough forward to run: the same line the movement uses
  stick.classList.toggle("running", -move2d.y > 0.85);
}

/* ── the buttons ── */

let fireTouchId = null;
const pressed = new Map(); // touch → the button it went down on, for the pressed look

/*
 * Every finger that lands on a button presses it. This used to read only the
 * event's first target, so two buttons hit in the same instant — JUMP and
 * FIRE, say — pressed one of them.
 */
$("touch").addEventListener("touchstart", (e) => {
  let any = false;
  for (const t of e.changedTouches) {
    const el = t.target?.closest?.("button[data-touch]");
    if (!el) continue;
    any = true;
    el.classList.add("down");
    pressed.set(t.identifier, el);
    pressButton(el.dataset.touch, t);
  }
  if (any) e.preventDefault();
});

function pressButton(what, t) {
  if (what === "fire") {
    game.triggerHeld = true;
    fireTouchId = t.identifier;
  }
  if (what === "jump" && player.grounded && player.alive && !hero.singing) {
    player.vy = 7.2;
    player.grounded = false;
  }
  if (what === "reload") startReload();
  // no right button on a tablet, so it latches instead of being held
  if (what === "aim") setAiming(!aim.held);
  if (what === "crouch") crouchHeld = !crouchHeld;
  if (what === "power") activatePower();
  if (what === "hero") heroZ();
  if (what === "box") useBox();
  if (what === "withdraw" && nearThing?.kind === "bank") useBank(true);
  // the three that had no button on a tablet at all
  if (what === "knife" && (game.knifeCd ?? 0) <= 0) swing(weaponById("knife"));
  if (what === "view") {
    view.mode = (view.mode + 1) % VIEWS.length;
    toast(VIEWS[view.mode].name.toUpperCase());
  }
  if (what === "drop") dropWeapon();
  if (what === "start" && game.prep > 0) {
    game.prep = 0;
    banner(`WAVE ${game.wave}`, 2200);
    toast("HERE THEY COME");
    syncHud();
  }
  /*
   * One per slot you are carrying, named by index rather than hard-wired to
   * three. Three was right when a loadout was two guns and a knife; you can
   * carry ten now, and the other seven were simply unreachable on a tablet.
   */
  if (what.startsWith("slot:")) switchWeapon(Number(what.slice(5)));
  if (what === "pause") {
    game.running = false;
    showPause();
  }
}

/* Let go of the trigger. The touch FIRE button called this and it did not exist, so the gun never stopped. */
function releaseTrigger() {
  game.triggerHeld = false;
}

// released, cancelled, or the finger wandered off — either way, stop firing
const endFireTouch = (e) => {
  for (const t of e.changedTouches) {
    const el = pressed.get(t.identifier);
    if (el) {
      el.classList.remove("down");
      pressed.delete(t.identifier);
    }
    if (t.identifier === fireTouchId) {
      fireTouchId = null;
      releaseTrigger();
    }
  }
};
addEventListener("touchend", endFireTouch);
addEventListener("touchcancel", endFireTouch);

/* ── boot ── */

let saved = null;
try {
  saved = localStorage.getItem(DEVICE_KEY);
} catch {
  /* storage unavailable */
}

if (saved) {
  applyDevice(saved);
} else if (touchFirst()) {
  // nothing to ask: a finger is all it has. "change" on the main screen still offers the laptop layout
  applyDevice("touch");
} else if ($("signin").classList.contains("hidden")) {
  askDevice();
} else {
  // the sign-in is up: queue this behind it rather than drawing over it
  devicePending = true;
}

document.body.addEventListener("click", (e) => {
  if (e.target.closest("#device-change")) askDevice();
  // one tap between English and Arabic, from the main screen
  if (e.target.closest("#lang-switch")) {
    i18n.setLang(i18n.lang === "ar" ? "en" : "ar");
    renderDeviceLine();
    renderPanel();
  }
});

/* ── shop, tokens and revives ────────────────────────────────── */

/*
 * The coin road: where you are on it, what today pays, and — if the fifteen
 * minutes are not in yet — how long is left. The road is the reason to come
 * back, so what it owes you has to be legible before you earn it, not after.
 */
function roadHtml() {
  const streak = nextStreak();
  const pay = roadPayout(streak);
  const left = roadPlayLeft();
  const mins = Math.floor(left / 60);
  const secs = Math.ceil(left % 60);

  const line = pay.parts
    .map((p) => (p.what === "day" ? `${p.coins} for the day` : `+${p.coins} for the ${p.what}`))
    .join(" · ");

  if (roadTakenToday()) {
    return `<div class="road taken">
      <span><b>Day ${shop.roadStreak}</b> of the coin road, taken. Come back tomorrow —
        break the run and it starts again at one.</span>
    </div>`;
  }

  if (left > 0) {
    return `<div class="road waiting">
      <span><b>Day ${streak}</b> is worth <b>${pay.total}</b> coins — ${line}.
        Play ${mins}:${String(secs).padStart(2, "0")} more today to take it.</span>
      <span class="road-bar"><i style="width:${
        Math.round((playedToday() / ROAD_PLAY_NEEDED) * 100)
      }%"></i></span>
    </div>`;
  }

  return `<div class="road">
    <span><b>Day ${streak}</b> of the coin road is ready — <b>${pay.total}</b> coins, ${line}.</span>
    <button data-shop="road">TAKE ${pay.total}</button>
  </div>`;
}

function renderShopButton() {
  /*
   * Three things it can say, in order of what you would want to know: the road
   * is ready, the road is waiting on play time, or neither — in which case the
   * token count is the useful number.
   */
  const left = roadPlayLeft();
  $("shop-sub").textContent = roadReady()
    ? `Coin road ready — day ${nextStreak()}, ${roadPayout(nextStreak()).total} coins`
    : !roadTakenToday()
      ? `Coin road: ${Math.ceil(left / 60)} min of play to go`
      : `${shop.unlimited || shop.unlimitedFromCode ? "∞" : shop.tokens} token${shop.tokens === 1 && !(shop.unlimited || shop.unlimitedFromCode) ? "" : "s"}`;
}

/*
 * Every AED button in the game goes through here.
 *
 * If payments are live it hands off to Stripe; if they are not it says exactly
 * what is missing. The old message was "REAL MONEY PURCHASES ARE NOT BUILT
 * YET" — true, and it told nobody what to do about it, including the person
 * who has to do it.
 */
/*
 * A price in dirhams — or, inside the Play Store app, a plain "not in this
 * version": Google Play allows only its own billing for anything bought in
 * an app, so that version shows no money prices and sells nothing for money.
 */
const NOT_HERE = "NOT IN THIS VERSION";
const aedPrice = (n) => (IN_PLAY_APP ? NOT_HERE : `${formatAed(n)} AED`);

async function tryBuy(item, label, extra) {
  const why = payBlockedBecause();
  if (why) {
    sfx.dryFire();
    toast(label ? `${label}: ${why}` : why);
    return;
  }
  const err = await startCheckout(item, extra);
  if (err) {
    sfx.dryFire();
    toast(err);
  }
}

/* ── starter weapons ─────────────────────────────────────────── */

/*
 * Which of the two slots the picker is filling. Kept out of the saved state:
 * it is where you are looking, not what you own.
 */
let starterSlot = 0;

/** Every gun the picker offers, in the order the catalogue prices them. */
const starterGuns = () => WEAPONS.filter((w) => isStarterGun(w.id));

function renderStarterButton() {
  const live = maxSlots();
  // naming ten guns would not fit, so past three it says how many instead
  const names =
    live <= 3
      ? Array.from({ length: live }, (_, i) => weaponById(pickFor(i)).name).join(" · ")
      : `${weaponById(pickFor(0)).name} + ${live - 1} more`;
  $("starter-sub").textContent = `${names}${hasUpgrade() ? " · upgraded" : ""}`;
}

function renderStarter() {
  $("starter-coins").textContent = wallet.coins;

  // the picker only ever shows slots you can actually carry
  const live = maxSlots();
  if (starterSlot >= live) starterSlot = 0;

  const slotHtml = Array.from({ length: live }, (_, n) => {
    const w = weaponById(pickFor(n));
    return `
        <button class="st-slot ${starterSlot === n ? "on" : ""}" data-st="slot:${n}">
          <span class="lab">SLOT ${n + 1}</span>
          <span class="gun">${w.name}</span>
        </button>`;
  }).join("");

  /*
   * The carrying ladder. Each rung is locked until the one below it is held,
   * and says so rather than just refusing when pressed.
   */
  const slotsHtml = SLOT_TIERS.map((t) => {
    const held = hasSlotTier(t.slots);
    const locked = slotLocked(t.slots);
    return `
      <button class="st-gun ${held ? "equipped" : locked ? "locked" : ""}"
              data-st="slots:${t.slots}">
        <span class="n">Carry ${t.slots}</span>
        ${
          held
            ? `<span class="p own">OWNED</span>`
            : locked
              ? `<span class="p">needs Carry ${t.slots - 1}</span>`
              : `<span class="p aed">${aedPrice(slotPrice(t))}</span>`
        }
      </button>`;
  }).join("");

  const gunsHtml = starterGuns()
    .map((w) => {
      const price = gunPrice(w.id);
      const have = ownsGun(w.id);
      const equipped = pickFor(starterSlot) === w.id;
      /*
       * Three things a row can say, and they do not overlap: what it costs if
       * you cannot have it yet, that it is in the slot you are looking at, or
       * simply that you own it.
       */
      const real = isRealMoney(w.id);
      const tag = equipped
        ? `<span class="p eq">IN SLOT ${starterSlot + 1}</span>`
        : have
          ? `<span class="p own">OWNED</span>`
          : real
            ? `<span class="p aed">${IN_PLAY_APP ? NOT_HERE : `${price} AED`}</span>`
            : `<span class="p">${price} COINS</span>`;
      const only = STARTER_ONLY.has(w.id)
        ? `<span class="p only">STARTER ONLY</span>`
        : "";
      return `
        <button class="st-gun ${have ? "" : "locked"} ${equipped ? "equipped" : ""}"
                data-st="gun:${w.id}">
          <span class="n">${w.name}</span>
          ${tag}
          ${only}
        </button>`;
    })
    .join("");

  const up = hasUpgrade();
  $("starter-body").innerHTML = `
    <div class="st-slots">${slotHtml}</div>
    <p class="st-note">
      Pick the slot you want to fill, then choose a gun. The starter pistol is
      free and always yours; everything else is bought once and kept.
      <br />
      ${
        IN_PLAY_APP
          ? "The Play Store version has no purchases with money."
          : `Anything priced in AED — the money weapons below, the Arc series among them, and starting upgraded —
      needs a payment provider and a server to verify it, which this build does
      not have. Those prices are what they would cost.`
      }
    </p>
    <div class="st-grid">${gunsHtml}</div>

    <p class="st-note" style="margin-top:22px">
      <b>HOW MANY YOU CARRY</b> — ${live} of ${MAX_SLOTS}. Each step has to be
      bought after the one below it. Reach them in game with the number keys,
      1 to 9 and 0 for the tenth.
    </p>
    <div class="st-grid">${slotsHtml}</div>

    <button class="st-up ${up ? "on" : ""}" data-st="upgrade">
      <span class="n">${up ? "STARTING UPGRADED" : `START UPGRADED — ${aedPrice(upgradePrice())}`}</span>
      <span class="d">${
        up
          ? "Both guns come out of the ground already through the Upgrader — double damage, double ammo, less kick."
          : "Both starting guns arrive already through the Upgrader, so wave one opens with double damage and double ammo."
      }</span>
    </button>`;
}

function openStarter() {
  renderStarter();
  $("starter").classList.remove("hidden");
}

function closeStarter() {
  $("starter").classList.add("hidden");
  renderStarterButton();
}

$("starter-btn").addEventListener("click", openStarter);
$("starter-close").addEventListener("click", closeStarter);

$("starter-body").addEventListener("click", (e) => {
  const el = e.target.closest("button[data-st]");
  if (!el) return;
  const what = el.dataset.st;

  if (what.startsWith("slot:")) {
    starterSlot = Number(what.slice(5));
    sfx.swap?.();
  } else if (what.startsWith("gun:")) {
    const id = what.slice(4);
    if (ownsGun(id)) {
      // owned already, so the click is a choice rather than a purchase
      setPick(starterSlot, id);
      sfx.unlock();
    } else {
      const result = buyGun(id, saveWallet);
      if (result === "ok") {
        setPick(starterSlot, id);
        sfx.unlock();
        toast(`${weaponById(id).name.toUpperCase()} UNLOCKED`);
      } else if (result === "real-money") {
        void tryBuy(`gun:${id}`, weaponById(id).name);
      } else {
        sfx.dryFire();
        toast(`NEED ${gunPrice(id) - wallet.coins} MORE COINS`);
      }
    }
  } else if (what.startsWith("slots:")) {
    const n = Number(what.slice(6));
    const result = buySlotTier(n);
    sfx.dryFire();
    if (result === "owned") toast(`ALREADY CARRYING ${n}`);
    else if (result === "locked") toast(`BUY CARRY ${n - 1} FIRST`);
    else void tryBuy(`slots:${n}`, `Carry ${n}`);
  } else if (what === "upgrade") {
    if (hasUpgrade()) {
      sfx.dryFire();
      toast("ALREADY YOURS");
    } else {
      void tryBuy("upgrade", "Start upgraded");
    }
  }

  renderStarter();
  renderStarterButton();
});

/*
 * What today's deal actually says. A named deal has to name the skin and its
 * price; a buy-one-get-one has to say what comes with what, or nobody can tell
 * whether it is worth taking.
 */
function offerLine(offer) {
  if (offer.kind === "named") {
    /*
     * Ask skins.js which skin it is rather than working it out again here. The
     * two had drifted: this line picked across every skin while the shop only
     * discounts the ones buyable with coins, so the banner could name a skin
     * the shop would not sell. It also quoted the rarity's own cost, which
     * meant the deal was advertised at the ordinary price.
     */
    const skin = namedSkin();
    const r = rarityOf(skin.rarity);
    const price = priceOfSkin(skin);
    return `${skin.name} — ${price} coins instead of ${r.cost}, today only.`;
  }
  if (offer.kind === "bogo") {
    // The examples have to be rarities you can actually buy: OP and Special
    // are real-money, so "an OP brings a Special" describes nothing reachable.
    return "Buy a skin and one a rung below comes with it, free — a Legendary brings an Epic, an Epic brings a Rare, and so on down.";
  }
  return offer.detail;
}

function renderShop() {
  const offer = offerOfTheDay();
  $("shop-coins").textContent = wallet.coins;
  $("shop-tokens").textContent = shop.unlimited || shop.unlimitedFromCode ? "∞" : shop.tokens;

  $("shop-body").innerHTML = `
    <div class="offer">
      <div class="tag">TODAY ONLY</div>
      <div class="name">${offer.name}</div>
      <div class="detail">${offerLine(offer)}</div>
    </div>

    ${roadHtml()}

    <div class="panel-label">TOKENS — one revive each, up to ${formatRevives(maxRevives())} a game${
      vipHeld() ? ` (${vipHeld().name})` : ""
    }</div>
    <div class="pack-grid">
      ${TOKEN_PACKS.filter((p) => !IN_PLAY_APP || p.coins).map((p) => {
        const price = priceOf(p);
        const cut = p.aed !== price;
        // the coin price is discounted too, and this is the only pack that has one
        const coins = coinPriceOf(p);
        const coinCut = coins !== null && coins !== p.coins;
        const label = p.tokens === Infinity ? "Unlimited" : `${p.tokens} token${p.tokens > 1 ? "s" : ""}`;
        return `
          <button class="pack ${p.tokens === Infinity ? "unlimited" : ""}" data-shop="pack:${p.id}">
            <span class="n">${label}</span>
            ${
              p.coins
                ? `<span class="p">${coinCut ? `<span class="was">${p.coins}</span> ` : ""}${coins} coins</span>`
                : ""
            }
            ${
              p.aed && !IN_PLAY_APP
                ? `<span class="p">${cut ? `<span class="was">${formatAed(p.aed)} AED</span> ` : ""}${formatAed(price)} AED</span>`
                : ""
            }
          </button>`;
      }).join("")}
    </div>

    ${IN_PLAY_APP ? "" : `<div class="panel-label">COINS — ${COINS_PER_AED} to the dirham, more the bigger you go</div>`}
    <div class="pack-grid">
      ${COIN_PACKS.filter(() => !IN_PLAY_APP).map((p) => {
        const price = coinPackPrice(p);
        const cut = price !== p.aed;
        return `
          <button class="pack ${p.bonus >= 50 ? "unlimited" : ""}" data-shop="coins:${p.id}">
            <span class="n">${p.coins.toLocaleString()} coins</span>
            <span class="p">${
              p.bonus > 0
                ? `<b class="bonus">+${p.bonus}% bonus</b>`
                : `${rateOf(p)} per AED`
            }</span>
            <span class="p">${
              cut ? `<span class="was">${formatAed(p.aed)} AED</span> ` : ""
            }${formatAed(price)} AED</span>
          </button>`;
      }).join("")}
    </div>

    <div class="panel-label">VIP — more revives in a single game</div>
    <div class="pack-grid">
      ${VIP_TIERS.map((t) => {
        const held = hasVip(t.id);
        const locked = vipLocked(t);
        const price = vipPriceOf(t);
        const cut = price !== t.aed;
        const needs = VIP_TIERS.find((x) => x.id === t.requires);
        return `
          <button class="pack ${held ? "unlimited" : ""}" data-shop="vip:${t.id}">
            <span class="n">${t.name}</span>
            <span class="p">${formatRevives(t.revives)} revives a game</span>
            <span class="p">${
              held
                ? "OWNED"
                : locked
                  ? `needs ${needs.name}`
                  : IN_PLAY_APP
                    ? NOT_HERE
                    : `${cut ? `<span class="was">${formatAed(t.aed)} AED</span> ` : ""}${formatAed(price)} AED`
            }</span>
          </button>`;
      }).join("")}
    </div>

    <div class="det-note ${payBlockedBecause() ? "warn" : ""}" style="margin-top:18px">
      Only the single token can be bought with coins.
      ${payBlockedBecause() ?? "Everything priced in AED is paid through Stripe, and arrives once Stripe confirms the payment."}
      ${IN_PLAY_APP ? "" : `<br /><a href="terms.html" target="_blank" rel="noopener" style="color:#7fd1b9">Terms, refunds and contact</a>`}
    </div>`;
}

$("shop-btn").addEventListener("click", () => {
  renderShop();
  $("shop").classList.remove("hidden");
});

$("shop-close").addEventListener("click", () => $("shop").classList.add("hidden"));

$("shop-body").addEventListener("click", (e) => {
  const el = e.target.closest("button[data-shop]");
  if (!el) return;
  const what = el.dataset.shop;

  if (what === "road") {
    const got = claimRoad();
    if (got) {
      earnCoins(got.total);
      sfx.unlock();
      /*
       * A week, a month or a year of unbroken days is the whole point of the
       * road, so it is announced rather than quietly added to the total.
       */
      const milestone = got.parts.find((p) => p.what !== "day");
      if (milestone) banner(`${milestone.what.toUpperCase()} — DAY ${got.streak}`, 2800);
      toast(`+${got.total} COINS · DAY ${got.streak} OF THE ROAD`);
    } else {
      sfx.dryFire();
      const left = roadPlayLeft();
      toast(
        roadTakenToday()
          ? "ALREADY TAKEN TODAY"
          : `PLAY ${Math.ceil(left / 60)} MORE MINUTES FIRST`,
      );
    }
  }

  if (what.startsWith("coins:")) {
    const pack = COIN_PACKS.find((p) => p.id === what.slice(6));
    void tryBuy(`coins:${pack.id}`, `${pack.coins.toLocaleString()} coins`);
  }

  if (what.startsWith("vip:")) {
    const tier = VIP_TIERS.find((t) => t.id === what.slice(4));
    const result = buyVip(tier);
    sfx.dryFire();
    if (result === "owned") {
      toast(`${tier.name.toUpperCase()} ALREADY YOURS — ${formatRevives(tier.revives)} REVIVES A GAME`);
    } else if (result === "locked") {
      const needs = VIP_TIERS.find((x) => x.id === tier.requires);
      toast(`BUY ${needs.name.toUpperCase()} FIRST`);
    } else {
      void tryBuy(`vip:${tier.id}`, tier.name);
    }
  }

  if (what.startsWith("pack:")) {
    const pack = TOKEN_PACKS.find((p) => p.id === what.slice(5));
    const result = buyPack(pack, wallet, saveWallet);
    if (result === "ok") {
      sfx.unlock();
    } else if (result === "poor") {
      sfx.dryFire();
      // quote the shortfall against today's price, which is what was charged
      toast(`NEED ${coinPriceOf(pack) - wallet.coins} MORE COINS`);
    } else {
      void tryBuy(`pack:${pack.id}`, pack.name ?? `${pack.tokens} tokens`);
    }
  }

  renderShop();
  renderShopButton();
});

/** Spend a token to get back up where you fell. */
function reviveWithToken() {
  if (game.revivesUsed >= maxRevives() || !hasToken()) return;
  if (!spendToken()) return;

  game.revivesUsed++;
  game.over = false;
  player.alive = true;
  player.hp = player.maxHp;
  player.lastHit = game.time;
  game.killedBy = null;

  // clear the crowd that killed you so you are not dropped straight back in
  for (const z of zombies) {
    if (z.dying <= 0 && z.group.position.distanceTo(player.pos) < 14) killZombie(z);
  }

  ui.dead.classList.add("hidden");
  game.running = true;
  clock.getDelta();
  grabMouse();
  sfx.unlock();
  toast(`REVIVED — ${formatRevives(maxRevives() - game.revivesUsed)} LEFT THIS GAME`);
  syncHud();
  renderShopButton();
}

$("revive-btn").addEventListener("click", reviveWithToken);

/*
 * Anyone who redeemed the code before it granted tokens still deserves them.
 *
 * The box only offers the input until the code has been redeemed once; after
 * that it is a toggle. So somebody who entered the code back when it only
 * unlocked skins had no way left to trigger the grant — the feature worked
 * perfectly and was unreachable for exactly the people who had already earned
 * it. Granting on load fixes it for them without their having to do anything.
 */
/*
 * The tokens follow the code's switch, not merely the fact that it was once
 * entered. Keying off "redeemed" alone handed unlimited tokens to anyone who
 * had turned the code off — which is the one group who had explicitly said
 * they did not want what it gives.
 */
function syncCodeTokens() {
  // the code, or everything being free for everyone (src/free.js)
  const on = FREE_FOR_EVERYONE || (wallet.code.redeemed && wallet.code.active);
  if (on && !shop.unlimitedFromCode) grantUnlimited();
  if (!on && shop.unlimitedFromCode) revokeUnlimited();
  /*
   * The VIP tiers follow the same switch. They are real-money items this
   * build refuses, so the code is the only way to hold one — and switching
   * the code off has to take them back with everything else it gave.
   */
  if (on && !shop.vipFromCode) grantVipFromCode();
  if (!on && shop.vipFromCode) revokeVipFromCode();
}
syncCodeTokens();
// say so on the main screen while everything is free (src/free.js)
$("free-ribbon").classList.toggle("hidden", !FREE_FOR_EVERYONE);

/*
 * The service worker (public/sw.js) makes the game installable — on a phone,
 * and as the Play Store app — and lets it open offline once played. Only in
 * the built game: under the dev server it would cache files mid-edit.
 */
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

renderShopButton();
renderStarterButton();

/*
 * A window on the running game, for the smoke test in test/ — which drives a
 * real browser and needs to see whether waves actually advance. Development
 * only; the built bundle drops the whole block.
 */
if (import.meta.env.DEV) {
  window.__probe = {
    // the tutorial, for driving it headlessly
    get tut() {
      return tut;
    },
    // the fire modes and the look sensitivity, for testing them headlessly
    inputPrefs,
    sightOnZombie,
    autoSight,
    vmodels,
    // the renderer and what the frame is drawn with, for calibrating by eye
    renderer,
    frameState,
    lobbyState,
    post,
    sky,
    get moonLight() {
      return moonLight;
    },
    viewCam,
    gfx,
    buildComposer,
    game,
    player,
    zombies,
    perkMachines,
    ownedPerks,
    barriers,
    wallBuys,
    packMachines,
    bankTellers,
    workbenches,
    turbineSockets,
    partPickups,
    carried,
    builtSet: built,
    quest,
    prisoner,
    bank,
    packCurrentWeapon,
    useBoxDirect: grantFromBox,
    useBank,
    saveBank,
    depositsOpen,
    emailSignIn,
    reloadShop,
    claimRoad,
    roadReady,
    roadTakenToday,
    roadPlayLeft,
    roadPayout,
    nextStreak,
    addPlayTime,
    playedToday,
    claimWelcome,
    ROAD_PLAY_NEEDED,
    WELCOME_COINS,
    openSignIn,
    renderAccount,
    signOut,
    hasPassword,
    checkPassword,
    setPassword,
    MIN_PASSWORD,
    profileExists,
    deleteProfile,
    profiles,
    renderLoadout,
    syncViewmodels,
    syncHud,
    aim,
    controls,
    startReload,
    switchWeapon,
    VIEWS,
    view,
    buildAtBench,
    placeTurbine,
    freePrisoner,
    weaponFor,
    magnifyOf,
    liveCap,
    scene,
    // world-wide accounts: save, send up and fetch on demand, for a two-device test
    saveWallet,
    pushAccount,
    pullAccount,
    sync,
    syncState,
    collectProgress,
    signedIn,
    get accountName() {
      return account.name;
    },
    // the Special OP skins, so a test can wear one and press Z headlessly
    heroZ,
    hero,
    // Tiny Genius's machines, so a test can pull each one and watch it work
    machines,
    machineRockets,
    MACHINES,
    pullMachine,
    // and the eighty-nine built from parts
    applySkin,
    lobbyGuy, // the turntable on the main screen, so a photo can be taken from any side
    get playerBody() {
      return playerBody;
    },
    kitZ,
    kitStep,
    kitPass,
    clearKit,
    kitOf,
    kitOn,
    heroHeight,
    heroSpeed,
    heroTaken,
    heroDamage,
    knifeDamage,
    kitHoles,
    kitZones,
    kitBoulders,
    kitQueue,
    meteors,
    // and what the twelve originals set going, so a test can watch each one work
    originals: { kitLobs, kitClocks, kitWisps, kitTrail, kitSwarms, kitWinds, kitSpikes, kitTangles, kitAnchors, kitPuppets, kitZones, projectiles },
    heroKey,
    hurtPlayer,
    spawnZombie,
    wallet,
    equip,
    skinById,
    swing,
    weaponById,
    shootOnce,
    explode,
    activatePower,
    get power() {
      return power;
    },
    // the knife: its viewmodel, the blade's stain and the bleed, so a test can
    // check the thrust and the blood without a GPU to look at them with
    // the starter loadout, so a test can buy, pick and seed a run headlessly
    VIP_TIERS,
    maxRevives,
    vipLocked,
    hasVip,
    vipHeld,
    formatRevives,
    shop,
    account,
    signedIn,
    profiles,
    starter,
    gunPrice,
    gunCurrency,
    isRealMoney,
    ownsGun,
    buyGun,
    buyUpgrade,
    hasUpgrade,
    setPick,
    pickFor,
    maxSlots,
    boughtSlots,
    hasSlotTier,
    slotLocked,
    buySlotTier,
    SLOT_TIERS,
    UPGRADE_COST,
    startingSlots,
    BOX_POOL,
    dropWeapon,
    dropped,
    updateDropped,
    GUN_DROP_LIFE,
    viewmodels,
    paintKnife,
    bleedFrom,
    cutInHalf,
    STAB_TIME,
    SLASH_TIME,
    LIGHT_BUDGET,
    lavaPools,
    syncCodeTokens,
    saveShop,
    redeem,
    rollKind,
    DIFFS: DIFFICULTIES,
    bus,
    BUS,
    busCollide,
    inLava,
    obstacles,
    mysteryBoxes,
    PLAYER_R,
    buyBarrier,
    buyWallGun,
    nukeTheMap,
    powerActive,
    powerAmount,
    SKINS,
    wallet,
    liveCount,
    buyPerk,
    PERKS_FOR_SALE,
    startWave,
    spawnZombie,
    killZombie,
    digOutZombie,
    resetGame,
    endGame,
    reviveWithToken,
    buyPerk,
    ownedPerks,
    shopState: shop,
    hasToken,
    STUCK_TIME,
    bonus,
    bonusActive,
    lure,
    lureActive,
    MAPS,
    ZOMBIE_MAPS,
    offerOfTheDay,
    priceOf,
    COIN_PACKS,
    coinPackPrice,
    rateOf,
    buyCoins,
    COINS_PER_AED,
    offerOfTheDay,
    bogoReward,
    TOKEN_PACKS,
    explode,
    mapById,
    WEAPONS,
    aim,
    aiming,
    setAiming,
    hasSights,
    zoomOf,
    camera,
    START_POINTS,
    SKIP_POINTS,
    waveHealth,
    HP_PER_WAVE,
    HP_CEILING,
    spawnZombie,
    WIN_WAVE,
    winGame,
    setStartWave,
    earnCoins,
    COINS_PER_WAVE,
    startingPoints,
    MAX_START_WAVE,
    START_WAVE_CHOICES,
    resetGame,
    fire,
    activatePower,
    power,
    toLobby,
    beginPlay,
    // the new enemies: spawn one of a kind next to you, start a boss wave (src/enemies.js)
    enemies: enemyTools,
  };
}

// Tell the watchdog in index.html that we got this far, so it stops waiting.
/*
 * The post chain and the lobby's own reflections, once the page is up. The
 * lobby's environment is a separate bake so that changing map never takes it
 * away.
 */
buildComposer();
lobbyScene.environment = createSky().bakeEnvironment(renderer);

// back from Stripe? Ask a few times; otherwise just once, for anything bought elsewhere —
// and signed in to an online account, only once its copy has come down (pullAccount),
// so the copy cannot land on top of the coins just handed over
sync.purchaseRetries = returnedFromCheckout() ? 6 : 0;
if (!(accountsOnline() && payReady()) || sync.purchasesDone) void syncPurchases(sync.purchaseRetries);
// Paddle's checkout closes over the game instead: ask the same way when it says it is done
addEventListener("za:paid", () => void syncPurchases(8));

// the page is built: put it in the saved language, and keep it there as it changes
i18n.startI18n();

window.__started = true;
