---
project_name: 'Zombie Attack'
user_name: 'Ibrahim Mohammed'
date: '2026-08-07'
sections_completed: ['technology_stack', 'critical_rules']
existing_patterns_found: 14
---

# Project Context for AI Agents

_Critical rules and patterns for anyone — human or model — writing code here.
Deliberately restricted to the unobvious: things that have already caused real
bugs in this codebase, not general JavaScript advice._

---

## Technology Stack & Versions

- **Vite 8.2** — `dev`, `build`, `preview`. `vite.config.js` sets
  `allowedHosts: true` and proxies `/api` to `localhost:8787`, so one tunnel
  serves the game and the API from the same origin.
- **Three.js 0.185** — WebGL, `PointerLockControls`, `BufferGeometryUtils`.
- **No framework, no bundled dependencies beyond Three.** No React, no state
  library, no test runner.
- **Node ≥ 20** for the server, which uses only `node:http`, `node:crypto` and
  global `fetch` — deliberately dependency-free.
- **Layout**: `src/main.js` is ~4,800 lines and holds the engine, gameplay and
  most UI. `skins.js`, `account.js`, `input-prefs.js` are data and
  persistence modules. `server/server.js` is the account and payment server.

## Critical Implementation Rules

### Load order — the mistake this codebase keeps making

`main.js` runs several functions at module level (`syncHud`, `renderPanel`,
`renderLoadout`, `applySkin`, `renderCodeBox`, `renderAccount`). **Anything
those functions touch must be declared above them in the file.**

Three separate features were silently destroyed by breaking this: `kit`,
`mpClasses` and `EQUIP_LETHAL` were each declared near the bottom while
`syncHud` read them during startup. A `const` in its temporal dead zone throws,
**module evaluation stops there**, and every declaration after that point never
happens. Hoisted `function` declarations still exist, so menus keep responding
while the state behind them is missing — the symptom looks like a broken
feature, never like a startup crash.

- New shared state goes **near the top**, with the other game state.
- Never append state to the end of the file "next to the code that uses it".
- Guard cross-module reads that might run early: `mpClasses?.[mpIndex]`.

### Rendering budget

- **Map geometry is merged** at load: every prop sharing a colour becomes one
  mesh via `mergeGeometries`. A city of ~2,000 pieces draws in about a dozen
  calls. Bullets still raycast against the merged meshes.
- **Three shared geometries** (`UNIT_BOX`, `UNIT_CYL`, `UNIT_CONE`) are scaled
  per instance. `clearMap()` must **never** dispose them — check `SHARED_GEO`
  first or the whole game goes blank.
- **HUD writes are throttled to ~8 Hz** (`hudAcc`). Rebuilding `innerHTML`
  every frame — which the scoreboard and bonus bar used to do — costs more than
  the 3D scene.
- A zombie is two skinned meshes (about 15–30k triangles together,
  depending on quality) — see `src/gfx/humanoid.js`. The concurrent cap is
  still 16; the vertex cost of skinning is what it protects now.

### Collision

- Obstacles are **oriented boxes with a top and a bottom**, never circles. A
  circle sized to a long wall becomes an enormous invisible cylinder — this
  produced the "trapped in an invisible box" bug.
- `top <= feetY + STEP` means you stand on it; `bottom >= feetY + height` means
  you walk under it. Both are needed for doorways, roofs and upper floors.
- Everything is bucketed into a 5-unit grid (`buildGrid`, `near`). Never
  iterate `obstacles` directly in a per-frame path.
- **Path probes must step less than twice the probe radius** (`PROBE_STEP`
  1.2). A coarser step walked straight through 0.6-thick house walls, and the
  zombies looked stupid because their avoidance never triggered.

### Input

- **Desktop and touch are separate paths.** `pointerdown` handlers must ignore
  `pointerType === "touch"` and bail when `touchMode` — otherwise every tap on
  a tablet fires the weapon.
- On touch there is no pointer lock: the camera is driven by `yaw`/`pitch`
  directly, and `controls.lock()` must not be called.
- **The trigger is a held flag, so it can stick.** It is released by pointerup,
  pointercancel, blur, tab hidden, pointer-lock exit, and a mouse-move with no
  buttons down. Add to that list rather than trusting one event.
- Clicks are **banked at pointerdown** (`game.queued`), because a tap that
  starts and ends between two frames would otherwise be dropped.
- **Tablet controls: one rule per finger**, in the `touchstart` handler under
  "looking around by dragging". The left `STICK_ZONE` (42%) is a floating
  stick that lands under the thumb; any other empty screen turns the camera,
  newest finger winning; FIRE claims the camera only if no finger has it, so
  dragging it aims while shooting; **no other button may claim the camera**
  (JUMP used to, and the other thumb could not look until it lifted). Buttons
  are read per touch, not from `e.target`, so two pressed at once both count.
  `touchcancel` must release the stick and the look as well as `touchend`.
- The layout is for two thumbs in landscape: an arc around FIRE worked out at
  a 128 px radius (the comment above the touch CSS has the numbers), USE above
  it lit when `nearThing` is set, rare buttons under the minimap. `body.touch`
  moves the HUD out of the way. On a phone `#touch` is zoomed to 0.7, which
  is why the stick code divides by the zoom. **The page's base `button` style
  has 34 px side padding and a hover colour**: every touch button sets
  `padding: 0` and resets `:hover`, or discs turn oval, slot names vanish and
  a tapped button stays lit on an iPad. `test` it with real multi-touch over
  CDP (`Input.dispatchTouchEvent`), not clicks.

### Game rules that are easy to get wrong

- The knife's damage is derived at impact (`z.maxHp / game.wave`) so wave N
  always takes N hits. Do not give it a fixed damage number.
- **There is no multiplayer, on purpose.** The owner had it removed: the
  free-for-all, the bots, create-a-class, attachments, scorestreaks, lethal and
  tactical grenades, parties, the multiplayer maps and the mode picker are all
  gone, and the game opens straight on the zombies lobby. Do not add any of it
  back. The soldier model (`buildSoldier`) stays — it is you in third person,
  the lobby figure and the prisoner.
- **Fire modes** live in `src/input-prefs.js` (`za:controls`), with the look
  sensitivity. Two modes, one or the other: Normal is hold-to-fire; Auto Aim
  raises the sights while the trigger is pulled. **Auto Shoot is a separate
  switch that goes with either** (`inputPrefs.autoShoot`): it pulls the trigger
  itself while `sightOnZombie()` sees a live zombie under the crosshair, in the
  weapon's reach and not behind a wall — and with Auto Aim, those shots bring
  the sights up too. `read()` carries older saved shapes over. Both are worked out in the frame loop beside the
  trigger, so they apply on a tablet as well as with a mouse.
- Points: 10 a hit, 60 a kill, 130 for a knife kill, doubled by the drop.
- **The plated zombie, the leaper, the spitter and the wave bosses** live in
  `src/enemies.js` and the `src/enemy-*.js` files beside it, merged into
  `ZOMBIE_TYPES`. A boss joins every tenth wave and is one of the wave.
  - **Hurt zombies through `damageZombie`, `hurtQuietly` or `killZombie`.**
    Those call `hitTaken` (the plates, and a boss losing at most 5% to one
    blow) and `shrugsOffKill` (a "kills anything" — nuke, revive, roll — takes
    6% of a boss instead). A new path that writes `z.hp` itself lets an
    instant kill or a friend's blow drop a boss in one hit — the Shock/Blast
    E powers and Thorns did exactly that until they were put through
    `hitTaken`.
  - **`hurtQuietly` is every hero power's damage** (Z moves, machines, the
    song, pools, swarms), and on a boss it also goes through `powerTaken`:
    powers can take `BOSS.powerShare` (20%) of a boss in a burst, refilling
    over `BOSS.powerWindow` (10 s). Without it twelve ghost lights at 5% a
    blow took a whole boss in one Z press. Guns are not counted. A power that
    blows things up must say so — `explode(..., { power: true })`, a
    projectile with `power: true`, `damageZombie(..., true)` for a friend's
    fist — and a boss's shrug (a nuke, a roll, a charge) counts too. Meteors
    were the leak: Lava Golem took a whole boss through `explode`.
  - A kind with `z.special` may take over its own frame (`specialStep`): while
    it does, updateZombies leaves it alone — no walking, no stuck-watch.

### Arabic

- **English or Arabic is chosen in Settings (Language) or by the button on
  the main screen's top line**, saved as `za:lang`. The game still writes all
  its text in English: `src/i18n.js` watches the page and swaps each piece of
  English for Arabic as it appears, from the table in `src/i18n-ar.js`, and
  puts the English back when switched. Do not scatter translation calls
  through `main.js` — add the phrase to the table.
- The table has whole phrases (matched ignoring case and spacing) and
  patterns with `{}` holes for text built from parts; a hole is translated
  too if the table knows it. Use `{#}` for a hole that is only ever a
  number: a free `{}` is lazy but still stretches to the end of the line,
  so "…for {}s" swallowed the next power effect up to its "s". Lines joined
  with " · " or " — " go part by part; lists ("a, b and c") only when every
  part is known, trying each "and" and rejoining comma pieces, because a
  power effect can hold its own ("no spread and no recoil", "kills every
  zombie on the map, for 400 points"). Answers are cached.
- After touching the table, run every skin's name, power and description
  through `translate()` — all 140 must come back non-null.
- Names are Arabic too: skins and powers are generated from their parts in
  `i18n-ar.js` (`SKIN_FIRST`, `SKIN_ROLE`, `POWER_*`), weapons and VIP tiers
  are listed. Mark anything that must never be translated with `data-no-tr`.
- In Arabic, `html[lang="ar"]` turns every letter-spacing off (it pulls
  Arabic letters apart) and makes the text-heavy screens read right to left;
  the HUD numbers and the ammo stay left to right. After adding screens or
  text, crawl every screen in Arabic and list the Latin text still showing.

### Money and trust

The server treats coins and free skins from the client as advisory, and
**ignores entitlements entirely**. The only code paths that may grant a paid
item are the two webhooks, after the payment company confirms payment, and
both go through `grantOrder()`. Never add an endpoint that lets the browser
assert ownership.

- **Paddle is the provider** (no UAE trade licence, so Stripe is closed; the
  owner wanted an online wallet, and Paddle pays out to Payoneer). The server
  opens each Paddle transaction itself — non-catalog USD price at the 3.6725
  peg — and records it in `db.pending`; the Paddle webhook grants only a
  pending transaction, for the same account and item, at the same price.
  Without that list a checkout opened with a cheap price and our item in its
  `custom_data` would be honoured. Stripe still works if `PADDLE_API_KEY` is
  unset. Coin and counted token packs are refused under Paddle (it forbids
  virtual currency) unless `PADDLE_ALLOW_CURRENCY=1`.
- The page opens Paddle's overlay over the game (`openPaddle` in `pay.js`)
  and on `checkout.completed` fires `za:paid`, which runs the same claim
  retries as a return from Stripe.

### Honesty in the UI

Where something is not built — real-money purchases, cross-device accounts —
the interface says so plainly instead of simulating it.
Keep that. A button that pretends is worse than a button that explains.

### Special OP skins

There are eleven of them at 100 AED, plus Custom (code only). Each has an
E power and a second power, called its special, that is either always on or
pressed on Z. The code lives in three places:

- **`skins.js` `HEROES`:** who they are, what they cost, and their E powers.
  - The E powers are deliberately the strongest in the game (four effects
    each, numbers no generated skin reaches).
  - `powerFromText` reads the Custom skin's typed power, in English or
    Arabic. It strips Arabic vowel marks first.
- **`main.js` "Special OP abilities":** everything the specials do.
  - The rest of the game only asks `heroSpeed()`, `heroDamage()`,
    `heroTaken()`, `heroHeight()` and `heroUntouchable()`. Keep it that way:
    no skin names outside that section.
- **`gfx/costumes.js`:** the character bodies.
  - Pieces sit on the skeleton's bones, written in rest-pose coordinates.
  - A character with its own head shrinks the head bone to nothing.
    `dressGear` resets the scale, so the next skin gets its head back.

Rules that are easy to break:

- **The payment server's `SKIN_COUNT.specialop` must equal the number of
  `HEROES`.** Custom has no number, so it can never be bought.
- **Custom is unlocked from its own panel.** The button there unlocks and
  equips it: it shows a code box if the code has not been entered, or turns
  the code back on if it was switched off.
  - A guest's code is forgotten on every reload, by design of the save
    system.
  - The button used to read a disabled "UNLOCKED BY THE MASTER CODE", which
    players took for an EQUIP button that does not work. Do not bring that
    back.
- **A Money Crab friend is still a zombie in `zombies`, with `friend` set.**
  - `stillFighting()` excludes it, so a round can end with it alive.
  - Its hit boxes are unregistered, so bullets pass through it.
  - Every blast, shove, nuke and the prisoner skip it. Add `z.friend` to
    any new loop that hurts zombies.
  - The horde turns on a friend inside `FRIEND_AGGRO` that is nearer than
    you, and `hurtFriend` kills it without paying points.
- **Quad Brawler has a trigger in each hand.** `game.hands` says which gun
  fires: the left button fires the left gun, the right button the right gun.
  The right button is therefore not the sights. On a tablet and with Auto
  Shoot, both guns fire together on one round.
- **Z never acts on key repeat**, and `heroZ` ignores a second press within
  0.18 s. The ice cream ray must not fire by holding.
- **Cannonball switches to third person for the roll** and puts the view
  back afterwards. `warmRoll()` builds and compiles the body and the ball when
  the run starts, because doing it on the first Z stalled for a second.
- **Testing these headless:**
  - A zombie that stands still for `STUCK_TIME` (6 s) is dug out somewhere
    else.
  - A freeze from an earlier power stops all zombie attacks.
  - The game clock runs slower than real time. Measure against `game.time`,
    not the wall clock.
- **The twelve originals (`src/original-heroes.js`, specialop-100 to 111)**
  come after the eighty-nine and before Custom, so no existing id moved, and
  they are in the Play app too (they are not in `NOT_IN_PLAY_APP`). They
  brought their own costume parts (kit-costume.js, after "the twelve
  originals"), twelve Z step kinds (`STEP_TEXT`, and main.js "the twelve
  originals' moves") and four E effects only they carry (`gust`, `wisp`,
  `puppet`, `broadside` in skins.js `EFFECTS` — in no rarity's pool). Their
  Arabic is in their own file, through `addArabic`.
  - Some parts move (a turning key, circling bees, a lantern that hangs
    straight): `onBeforeRender` on one of their meshes, from the clock. Never
    allocate in those.
  - **The payment server has to know about them**: `SKIN_ID` in
    server/server.js takes up to three digits and `SKIN_COUNT.specialop` is
    112. A thirteenth original means raising that count, and the server only
    picks it up when it is redeployed on Render.
  - Puppet never takes a wave's boss (it picks the biggest zombie that is not
    one), and Gust goes through `hitTaken` like Shock and Blast.

## The graphics layer (`src/gfx/`)

Everything you see is procedural — no model, texture or sound files — and
lives in `src/gfx/`. `main.js` owns the game; these own the picture.

- **`post.js` is the frame**, not EffectComposer. The scene renders once into
  a multisampled half-float target that keeps its depth; AO, height fog, god
  rays, depth of field and motion blur all read that one depth buffer, then
  `GRADE` does ACES tone mapping, the per-map grade, vignette, grain and the
  hurt effects. Draw through `renderFrame()` in `main.js`, never
  `renderer.render` directly. Low quality skips the chain and lets three tone
  map; it then uses `scene.fog`, and the others must not (`syncFog`).
- **Three already defines `RRTAndODTFit`** in every shader prefix once tone
  mapping is on, and GLSL ES 3 reserves `patch`. Both have bitten.
- **`humanoid.js` makes every body** — zombies, the prisoner, you, the lobby figure —
  as two skinned meshes split at the waist on one skeleton. Hitboxes are
  invisible meshes on the bones (`rig.hitboxes`); register all of them, not
  just head and torso. Flash, fading and the Marksman's half-invisibility are
  uniforms (`uFlash`, `uOpacity`), not material swaps. Wounds and clothes are
  shader work keyed off the rest-pose position, so one generated build serves
  every zombie of it. `anim.js` poses them; arms are IK, so call it after the
  group's transform is set for the frame.
- **Never add a light during play.** A changed light count recompiles every
  lit shader in the scene — a visible hitch. `fx.js` owns two pooled lights
  for flashes and blasts; projectiles glow through bloom instead.
- `fx.js` is every combat effect in four draw calls. `foliage.js` is grass,
  bushes and tree crowns (trees emit a `canopy` prop that `buildMap` hands
  over), swaying in one exported `wind`. `guns.js` is the 39 weapons and the
  first-person arms; `viewmodels` is a Proxy that builds each on first read.
- **Aiming down the sights must not cover the screen.** Three things keep it
  clear, and each was a separate bug: (1) `vmRoot` is squashed by the zoom so
  the narrower lens does not magnify the gun; (2) the rear sight sits
  `ADS_EYE` (34 cm) out — at 20 cm the trigger hand nearly touched the lens at
  the 76° field of view — and a gun whose trigger hand would land within
  `ADS_HAND_ANGLE` of the crosshair (low-sighted shotguns) is held further out
  still, `gripOf()` measuring it once per model; (3) the arms' shoulders and
  elbow poles blend to `ADS_SHOULDERS`/`ADS_POLES` in `guns.js` as you aim, so
  the arms rise from below instead of lying across the middle. Shots always
  leave the camera's centre, so the gun's place is purely visual. Check it by
  screenshotting every gun aimed in, on the real GPU (Puppeteer with
  `--use-angle=d3d11` works here and is far faster than SwiftShader).
- `surfaces.js` bakes the PBR sets on the GPU at start-up and maps a prop's
  colour to a material (`teach` the palettes that mean something). A render
  target's texture cannot be cloned for a different repeat — scale the UVs.
  **Changing the graphics level re-bakes them at a new size**, and every
  material holding the old textures has to be moved onto the new ones before
  the old are freed — a freed texture draws black, and switching to Low used
  to turn the houses and ground pitch black until a reload. `bakeSurfaces`
  does that for its own materials and for anything in the `roots` it is given
  (`setGraphics` passes both scenes, for the crate that borrows the planks).
  Resizing the old targets in place crashed the tab on the Intel GPU here.
- **`offer.js` is shared with `server/server.js`.** Keep it free of browser
  APIs: it is the only reason the price shown is the price charged.
- **Super Low is the game as it looked before the graphics upgrade**, asked
  for by name after the upgrade ran at 6–15 fps on his Intel UHD 620. It is
  `gfx.retro` on top of level 0 — not a fifth level, so saved levels keep
  their numbers — and `preset()` returns `RETRO`. A map built under it uses
  flat Lambert + grain materials (`setRetroSurfaces`), three-cone trees
  (`retroCrown`), the old gradient sky, ground and lights, no foliage, no post
  and no tone mapping; zombies are the old block zombie (`buildBlocky` in
  `humanoid.js`) on the same skeleton and rig, so animation, hitboxes, the
  knife cut, crawlers and the four uniforms all still work. About 116k
  triangles a frame against 890k on Low. **Do not change the other four
  presets** — he was explicit. The map look switches at the next map build.
- Quality presets are in `quality.js`, saved as `za:gfx` (the FPS counter's
  on/off rides along as `gfx.fps`). For headless runs
  set `{"level":2,"texture":128,"msaa":0}` — software WebGL takes minutes to
  bake full-size textures. `test/smoke.mjs` pins the Low preset itself.
- **The settings block is one function, `settingsHtml()`**, drawn in both the
  lobby panel and the pause menu (`#pause-settings`) and handled by
  `handleSettingsClick()` (buttons) and `handleSettingsInput()` (the
  sensitivity slider, which is never re-drawn mid-drag). Add a setting there
  and it appears in both.
- **Crawlers.** A blast that does not kill can take a zombie's legs off
  (`crawlerChance` / `makeCrawler` in `main.js`; bosses never). The shader
  discards the legs past mid-thigh (`uLegs`), `anim.js` poses the crawl
  (`crawler: true` in the pose state overrides every mode, dying included),
  and a crawler is slow, cannot climb, leap or hop, and cannot be cut in half.
  Its shin hitboxes are taken out of the shootable list.

## Sound (`src/audio.js`)

- Every sound is synthesised on WebAudio; there are no audio files. **There is
  no music, on purpose** — the owner asked for sound effects only. Do not add
  a soundtrack back.
- The context is created on the first gesture (`unlockAudio`); anything played
  before that is dropped. `main.js` reaches it only through the `sfx` facade.
- Sounds with a place in the world (zombie voices and footfalls, other guns,
  blasts, impacts) take a `Vector3` and are panned in 3D against the camera,
  which `setListener` updates each frame. Footfalls are capped at three a
  frame, or a crowd machine-guns them.
- One preference, `audioPrefs.sfx`, saved as `za:audio`; it also mutes the
  ambient night (wind, crickets, the owl).
