/*
 * The tutorial: a short tour of the main screen, then a coached first game.
 *
 * The tour puts a spotlight on one thing on the main screen at a time, says in
 * a sentence what it is for, and waits for NEXT. The coached game is an
 * ordinary run that waits for you: it asks for one thing at a time — walk,
 * look, shoot, aim, reload — and holds the zombies back until you have tried
 * the controls. Then it lets wave 1 in and explains points, buying and powers
 * while you play. A step that asks you to do something ends when you do it;
 * a step that only explains moves on by itself. Both can be skipped, and HOW
 * TO PLAY on the main screen runs them again.
 *
 * Plain DOM and timers, no engine. main.js says what happened (`note`) and
 * hands over a few read-only views of the game (`api`) — the same split as
 * the rest of the game keeps between the world and its overlays.
 *
 * Text is written in English and the i18n observer turns it into Arabic, so
 * every sentence here has its own key in i18n-ar.js.
 */

const DONE_KEY = "za:tutorial"; // "done" once the coached game was finished or skipped
const TOUR_KEY = "za:tour"; // "done" once the main-screen tour was seen or skipped

const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage unavailable: it simply asks again next time */
    }
  },
};

/*
 * The coached game. `hold` keeps the zombies underground while it is the
 * current step; `done` reads what has happened so far; `after` is how many
 * seconds of play a step waits before moving on by itself (a step with no
 * `done` only explains); `when` leaves a step out for a skin that has no use
 * for it; `glow` is the touch button to light up.
 */
const STEPS = [
  {
    id: "move",
    hold: true,
    title: "MOVE",
    touch: "Put your left thumb anywhere on the left of the screen and slide it.",
    keys: "Walk with W A S D. Tap W twice to run.",
    done: (c) => c.moved > 2.5,
  },
  {
    id: "look",
    hold: true,
    title: "LOOK AROUND",
    touch: "Drag your right thumb anywhere on the right of the screen to turn.",
    keys: "Move the mouse to turn around.",
    done: (c) => c.turned > 1.6,
  },
  {
    id: "shoot",
    hold: true,
    title: "SHOOT",
    glow: "#t-fire",
    touch: "Press FIRE. Hold it and drag, and you turn while you shoot.",
    keys: "Click the left mouse button to shoot.",
    done: (c) => c.seen.shot,
  },
  {
    id: "aim",
    hold: true,
    title: "AIM",
    glow: "#t-aim",
    touch: "Tap AIM to look down the sights. Tap it again to stop.",
    keys: "Hold the right mouse button to look down the sights.",
    done: (c) => c.seen.aim,
  },
  {
    id: "reload",
    hold: true,
    title: "RELOAD",
    glow: ".tbtn.a-reload",
    touch: "Press RELOAD to fill your gun.",
    keys: "Press R to reload.",
    done: (c) => c.seen.reload,
  },
  {
    id: "zombies",
    title: "HERE THEY COME",
    touch: "Zombies climb out of the ground. Shoot them before they reach you!",
    keys: "Zombies climb out of the ground. Shoot them before they reach you!",
    done: (c) => c.seen.kills >= 2,
    after: 35,
  },
  {
    id: "points",
    title: "YOUR POINTS",
    touch: "Every hit and every kill gives you points. They are at the top of the screen.",
    keys: "Every hit and every kill gives you points. They are at the top of the screen.",
    after: 8,
  },
  {
    id: "spend",
    title: "SPEND THEM",
    glow: "#t-use",
    touch: "Walk up to a gun on a wall, a door, a perk machine or the glowing box, and press USE.",
    keys: "Walk up to a gun on a wall, a door, a perk machine or the glowing box, and press F.",
    done: (c) => c.seen.spent,
    after: 15,
  },
  {
    id: "power",
    title: "YOUR POWER",
    glow: '.tbtn[data-touch="power"]',
    when: (api) => api.hasPower(),
    touch: "Your skin has a power. Press POWER to use it, then wait for it to charge again.",
    keys: "Your skin has a power. Press E to use it, then wait for it to charge again.",
    done: (c) => c.seen.power,
    after: 14,
  },
  {
    id: "ability",
    title: "SPECIAL MOVE",
    glow: "#t-hero",
    when: (api) => api.hasAbility(),
    touch: "This skin has a special move as well. Press ABILITY.",
    keys: "This skin has a special move as well. Press Z.",
    done: (c) => c.seen.ability,
    after: 14,
  },
  {
    id: "end",
    title: "YOU ARE READY",
    touch: "Survive as many waves as you can. Pause any time with the ❙❙ button.",
    keys: "Survive as many waves as you can. Press Esc to pause.",
    after: 8,
  },
];

/* The tour of the main screen. `sel` is what the spotlight is on; none means the middle. */
const TOUR = [
  { sel: null, text: "Welcome to Zombie Attack! Here is a quick look around the main screen." },
  { sel: "#play-btn", text: "START GAME: fight the zombies, wave after wave. Your first game shows you the controls." },
  { sel: "#settings-btn", text: "Choose the map and how hard it is, and change the controls, graphics and sound." },
  { sel: "#starter-btn", text: "Pick the guns you start every game with." },
  { sel: "#skins-btn", text: "Hundreds of skins to wear, and many of them have their own powers." },
  { sel: "#shop-btn", text: "Spend the coins you earn by playing on tokens, revives and VIP." },
  { sel: "#account-box", text: "Signing in is optional. An account keeps your progress on every device." },
  { sel: "#device-line", text: "Switch between touch and keyboard controls, or between English and Arabic." },
  { sel: "#play-btn", text: "That is the tour. Press START GAME when you are ready!" },
];

const MIN_SHOWN = 1.2; // seconds a step stays up even if you have already done it, so it can be read
const PAUSE_BETWEEN = 0.7; // the tick, before the next step

export function createTutorial(api) {
  /* ── the coached game ── */

  let armed = store.get(DONE_KEY) !== "done"; // coach the next fresh run
  let coach = null;

  const el = document.createElement("div");
  el.id = "coach";
  el.className = "hidden";
  el.setAttribute("aria-live", "polite");
  el.innerHTML = `
    <div class="coach-card">
      <div class="coach-head"><b class="coach-title"></b><span class="coach-count" data-no-tr></span></div>
      <div class="coach-text"></div>
      <div class="coach-foot">
        <button class="ghost coach-skip">SKIP TUTORIAL</button>
        <span class="coach-hint">Press ENTER to skip the tutorial.</span>
      </div>
    </div>`;
  document.body.appendChild(el);
  const $c = (s) => el.querySelector(s);

  function steps() {
    return STEPS.filter((s) => !s.when || s.when(api));
  }

  function show() {
    const s = coach.steps[coach.i];
    const touch = api.touch();
    el.classList.toggle("touch", touch);
    el.classList.remove("hidden", "ticked");
    $c(".coach-title").textContent = s.title;
    $c(".coach-text").textContent = touch ? s.touch : s.keys;
    $c(".coach-count").textContent = `${coach.i + 1} / ${coach.steps.length}`;
    glow(touch ? s.glow : null);
  }

  let glowing = null;
  function glow(sel) {
    glowing?.classList.remove("tut-glow");
    glowing = sel ? document.querySelector(sel) : null;
    glowing?.classList.add("tut-glow");
  }

  function begin() {
    const pos = api.position();
    coach = {
      steps: steps(),
      i: 0,
      t: 0, // seconds of play on this step
      tick: 0, // counting down the pause after a step is done
      from: { x: pos.x, z: pos.z },
      moved: 0,
      turned: 0,
      heading: api.heading(),
      points: api.points(),
      kills: api.kills(),
      seen: { shot: false, aim: false, reload: false, kills: 0, spent: false, power: false, ability: false },
    };
    show();
  }

  function finish(skipped) {
    store.set(DONE_KEY, "done");
    armed = false;
    coach = null;
    glow(null);
    el.classList.add("hidden");
    if (!skipped) api.good?.();
  }

  function next() {
    coach.i++;
    coach.t = 0;
    coach.tick = 0;
    if (coach.i >= coach.steps.length) return finish(false);
    // what the next step asks for counts from now, not from the start of the game
    const pos = api.position();
    coach.from = { x: pos.x, z: pos.z };
    coach.moved = 0;
    coach.turned = 0;
    show();
  }

  $c(".coach-skip").addEventListener("click", () => {
    api.click?.();
    finish(true);
  });
  addEventListener("keydown", (e) => {
    if (!coach || e.key !== "Enter" || e.target?.closest?.("input, textarea")) return;
    finish(true);
  });

  /* ── the tour of the main screen ── */

  let tour = null;
  const tourEl = document.createElement("div");
  tourEl.id = "tour";
  tourEl.className = "hidden";
  tourEl.innerHTML = `
    <div class="tour-hole"></div>
    <div class="tour-card">
      <div class="tour-text"></div>
      <div class="tour-foot">
        <span class="tour-count" data-no-tr></span>
        <button class="ghost tour-skip">SKIP</button>
        <button class="tour-next">NEXT</button>
      </div>
    </div>`;
  document.body.appendChild(tourEl);
  const $t = (s) => tourEl.querySelector(s);

  function place() {
    if (!tour) return;
    const step = TOUR[tour.i];
    const target = step.sel ? document.querySelector(step.sel) : null;
    const r = target?.getBoundingClientRect();
    const hole = $t(".tour-hole");
    const card = $t(".tour-card");
    const pad = 6;
    if (r && r.width > 0) {
      Object.assign(hole.style, {
        display: "block",
        left: `${r.left - pad}px`,
        top: `${r.top - pad}px`,
        width: `${r.width + pad * 2}px`,
        height: `${r.height + pad * 2}px`,
      });
    } else hole.style.display = "none";
    tourEl.classList.toggle("no-hole", !(r && r.width > 0));
    // the card goes on whichever side of the spotlight has more room
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    let left = r ? r.left + r.width / 2 - cw / 2 : innerWidth / 2 - cw / 2;
    let top = r ? (r.top + r.height / 2 > innerHeight / 2 ? r.top - pad - 12 - ch : r.bottom + pad + 12) : innerHeight / 2 - ch / 2;
    left = Math.max(10, Math.min(innerWidth - cw - 10, left));
    top = Math.max(10, Math.min(innerHeight - ch - 10, top));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  function showTour() {
    $t(".tour-text").textContent = TOUR[tour.i].text;
    $t(".tour-count").textContent = `${tour.i + 1} / ${TOUR.length}`;
    $t(".tour-next").textContent = tour.i === TOUR.length - 1 ? "GOT IT" : "NEXT";
    tourEl.classList.remove("hidden");
    // the text has to be in (and translated) before the card can be measured
    requestAnimationFrame(place);
  }

  function startTour() {
    tour = { i: 0 };
    showTour();
  }

  function endTour() {
    tour = null;
    store.set(TOUR_KEY, "done");
    tourEl.classList.add("hidden");
  }

  $t(".tour-next").addEventListener("click", () => {
    api.click?.();
    if (tour.i >= TOUR.length - 1) return endTour();
    tour.i++;
    showTour();
  });
  $t(".tour-skip").addEventListener("click", () => {
    api.click?.();
    endTour();
  });
  addEventListener("resize", () => tour && place());

  // the first time, once the main screen is clear of the sign-in and anything else
  if (store.get(TOUR_KEY) !== "done") {
    const wait = setInterval(() => {
      if (store.get(TOUR_KEY) === "done") return clearInterval(wait);
      if (!tour && api.lobbyFree()) {
        clearInterval(wait);
        startTour();
      }
    }, 600);
  }

  return {
    /** HOW TO PLAY: the tour now, and the next game coached. */
    howToPlay() {
      armed = true;
      startTour();
    },

    /** A fresh run is starting (not a resume). */
    newRun() {
      glow(null);
      coach = null;
      el.classList.add("hidden");
      if (armed) begin();
    },

    /** Back to the main screen, or the run is over: the next game starts the tutorial again. */
    stop() {
      coach = null;
      glow(null);
      el.classList.add("hidden");
    },

    /** Keep the zombies underground while the controls are being learnt. */
    holdingSpawns() {
      return !!coach && !!coach.steps[coach.i]?.hold;
    },

    coaching: () => !!coach,
    touring: () => !!tour,
    stepId: () => coach?.steps[coach.i]?.id ?? null,

    /** Something happened in the game that a step may be waiting for. */
    note(what) {
      if (!coach) return;
      coach.seen[what] = true;
    },

    /** Every frame of play. */
    update(dt) {
      if (!coach || !api.running()) return;
      const c = coach;
      // what has happened since last frame
      const pos = api.position();
      c.moved = Math.max(c.moved, Math.hypot(pos.x - c.from.x, pos.z - c.from.z));
      const h = api.heading();
      let d = h - c.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d)); // the short way round
      c.turned += Math.abs(d);
      c.heading = h;
      if (api.aiming()) c.seen.aim = true;
      c.seen.kills = api.kills() - c.kills;
      const pts = api.points();
      if (pts < c.points) c.seen.spent = true;
      c.points = pts;

      if (c.tick > 0) {
        c.tick -= dt;
        if (c.tick <= 0) next();
        return;
      }
      c.t += dt;
      const s = c.steps[c.i];
      const done = s.done ? s.done(c) && c.t >= MIN_SHOWN : false;
      const timedOut = s.after != null && c.t >= s.after;
      if (done || timedOut) {
        if (done) {
          el.classList.add("ticked");
          api.click?.();
        }
        c.tick = PAUSE_BETWEEN;
      }
    },
  };
}
