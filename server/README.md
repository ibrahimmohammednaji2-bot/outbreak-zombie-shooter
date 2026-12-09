# Zombie Attack — server

Real accounts, server-held progress, and paid skins that cannot be faked.

Run it:

```bash
node server/server.js
```

On a PC it needs nothing installed and keeps its data in `server/data.json`
(or wherever `DATA_FILE` points). With `DATABASE_URL` set it keeps everything
in that Postgres database instead, through the `pg` package (`npm install`).

## Hosting it for free: Render + Neon

This is what `render.yaml` in the repository root sets up, and what the world-wide
accounts are meant to run on:

1. **Neon** (neon.tech) — make a free project and copy its connection string,
   `postgres://…?sslmode=require`. That database is where every account lives.
2. **Render** (render.com) — New → Blueprint → this repository. When it asks
   for `DATABASE_URL`, paste the Neon string. Apply.
3. Put the address Render gives the service (`https://….onrender.com`) into the
   GitHub repository's Settings → Secrets and variables → Actions → Variables
   as `PAY_SERVER`, and publish the game again. Accounts are then online.

Render's free plan has no disk that survives a restart, which is why nothing is
kept on Render itself, and why the server refuses to make accounts there at all
until `DATABASE_URL` is set. It also sleeps after fifteen minutes with nobody
playing and takes up to a minute to wake; the game waits for it. Publishing a
new version of the game does not redeploy the server — only a change to the
server's own files does (`buildFilter` in `render.yaml`).

The first contact with Neon is retried for up to 45 seconds (`patiently` in
`store.js`): a free branch nobody has used for a day is archived and only comes
back on the next connection, which can be slow. A wrong password fails at once.

**Running it on this PC: `npm start`.** That reads `server/.env` (never
uploaded), which points at the Neon project's **`dev` branch**, not
`production`. Keep it that way: a second server on the live database would hold
its own copy of every account in memory and could write an old save over a
player's newer one. The live address lives only in Render's Environment page.

The sections further down about a mounted disk and `DATA_FILE` are for a host
with a real disk, and for taking payments.

## Why a server exists at all

Anything running in the player's browser can be edited by the player. If the
page decided "payment succeeded, unlock the skin", anyone could claim that. So
the rule here is: **the game may ask what it owns, but may never say what it
owns.**

That shows up in `/api/save`. Coins and free skins sent by the client are
accepted at face value — they are only worth cheating for bragging rights.
**Entitlements are ignored completely.** The one and only place an entitlement
is ever granted is the Stripe webhook, after Stripe confirms real money moved.

## Endpoints

| Method | Path | Does |
| --- | --- | --- |
| POST | `/api/signup` | Create an account (409 if the name is taken anywhere). Returns a token and `rev`. |
| POST | `/api/login` | Sign in (404 no such name, 401 wrong password, 429 too many). Returns a token, the progress and its `rev`. |
| GET | `/api/progress` | The account's progress and its version `rev`. |
| PUT | `/api/progress` | `{ progress, base }`: stored if `base` is the current `rev`, else 409 with the newer copy. |
| DELETE | `/api/account` | Delete the account, its progress and its sessions. |
| GET | `/api/save` | Read this account's progress and entitlements. |
| PUT | `/api/save` | Write progress. Entitlements in the body are discarded. |
| POST | `/api/checkout` | Start a Stripe payment. Returns a checkout URL. |
| POST | `/api/webhook/stripe` | Stripe calls this. Grants the skin. |
| GET | `/api/health` | Is it up, and are payments configured. |

Passwords are stored as scrypt hashes with a per-user salt, and compared in
constant time. Tokens are random UUIDs.

## What only you can do

The code is finished. These four steps need a real person with a real
identity, and I cannot do them on your behalf.

1. **Turn 18, or ask a parent.** Every payment processor requires the account
   holder to be an adult. If you are under 18 the account must be in a
   parent's or guardian's name, and the money arrives in their bank account.
   This is their legal requirement, not a technical one.

2. **Open a Stripe account** at <https://dashboard.stripe.com/register>.
   Stripe supports the UAE, but **only for a holder of a UAE trade licence or
   freelancer permit** — it does not take individuals without one (checked
   December 2026). It also wants a UAE bank account, a recent bank statement
   and ID (Emirates ID and passport). Payouts are in AED to that bank; the
   first comes after 7 days. Test mode works before any of that is approved.

   Without a licence, a merchant of record such as Paddle is the way: it
   sells on your behalf, handles tax, and pays out monthly (wire or
   Payoneer). It lists games as allowed but forbids selling virtual currency
   or stored value, so coin and token packs may be refused while one-off
   unlocks are fine — ask them first. Using it means replacing the Stripe
   checkout and webhook in `server.js`. (Lemon Squeezy was reported closed to
   new sellers in November 2026.)

3. **Host the server somewhere.** It has to be reachable from the internet so
   Stripe can call the webhook — a tunnel from a home PC is not good enough
   for money. Railway, Render and Fly.io all have free or near-free tiers that
   run this file as-is.

4. **Mount a disk, and point DATA_FILE at it.** Railway, Render and Fly all
   give a container a filesystem that is wiped on every deploy and restart.
   Accounts and purchases live in a file, so without a volume somebody could
   pay and lose it an hour later. The server now refuses to start a checkout
   until `DATA_FILE` is set, for exactly that reason.

   ```
   Railway → Volume, mount /data   → DATA_FILE=/data/data.json
   Render  → Disk,   mount /data   → DATA_FILE=/data/data.json
   ```

5. **Set the environment variables** where you host it:

   ```
   STRIPE_SECRET=sk_live_...          # Stripe dashboard → Developers → API keys
   STRIPE_WEBHOOK_SECRET=whsec_...    # created when you add the webhook below
   SITE_URL=https://your-game-url     # where players come back to after paying
   DATA_FILE=/data/data.json          # the mounted volume from step 4
   ```

   `GET /api/health` reports all of this back, including a `sellable` flag
   that is only true once both the key and the storage are in place.

   Then in Stripe → Developers → Webhooks, add an endpoint pointing at
   `https://your-server/api/webhook/stripe` and subscribe it to
   `checkout.session.completed`.

Test everything with Stripe's **test mode** keys first. Card `4242 4242 4242
4242`, any future expiry, any CVC. No real money moves.

## What it costs you

Stripe takes roughly **3–5% plus a small fixed fee** per sale. On a 10 AED
skin you keep about 8–9 AED. Payouts land in your bank account on a schedule
you set in the dashboard.

## Prices

Set in `CATALOGUE` at the top of `server.js`, in fils. It covers all 42 things
the game sells — coin packs, token packs, the premium weapons, starting
upgraded, every carry-slot tier and every VIP tier — and says what each one
grants once Stripe confirms the money:

```js
"coins:c5": { fils: 500, name: "55 coins", grant: { coins: 55 } },
"vip:infinity": { fils: 500000, name: "Infinity VIP", grant: { entitlement: "vip:infinity" } },
```

The price is always taken from that table, never from the browser's request —
otherwise a player could ask to be charged one fil.

## Switching it on with Paddle (no licence needed)

Paddle is the seller in law and pays out monthly, to a bank or a **Payoneer**
wallet, once the balance passes $100. The code is done; these steps need an
adult's identity and accounts.

1. **Payoneer** — the adult opens a Payoneer account (an online wallet) and
   verifies it. This is where the money lands.
2. **Paddle sandbox** — sign up at <https://sandbox-vendors.paddle.com/signup>.
   Nothing real moves here; it is for trying the whole thing with test cards.
3. **Host the server on Render** — New → Blueprint → this repository
   (`render.yaml`). It sets `PADDLE_ENV=sandbox` and the disk.
4. **Three keys from Paddle into Render's environment:**
   - Developer tools → Authentication → API keys → new key → `PADDLE_API_KEY`
   - the same page → client-side tokens → new token → `PADDLE_CLIENT_TOKEN`
   - Developer tools → Notifications → new destination, URL
     `https://<your-render-url>/api/webhook/paddle`, events
     `transaction.paid` and `transaction.completed` → its secret key →
     `PADDLE_WEBHOOK_SECRET`
5. **Tell the game where the server is** — GitHub → Settings → Secrets and
   variables → Actions → Variables → `PAY_SERVER` = `https://<your-render-url>`.
6. **Test** — buy a weapon in the game with Paddle's test card. It should
   arrive in the game a few seconds after the checkout closes.
7. **Go live** — sign up for a live account at <https://vendors.paddle.com>,
   fill in `public/terms.html` (seller's name and a contact email: Paddle
   reviews the website before approving it), add Payoneer as the payout
   method, put the live keys in Render, and set `PADDLE_ENV=production`.

Coin packs and counted revive tokens are refused while selling through
Paddle, because Paddle does not allow virtual currency. Weapons, skins, VIP,
carry slots and unlimited tokens are one-off unlocks and are sold. If Paddle
agrees in writing to the currency packs, set `PADDLE_ALLOW_CURRENCY=1`.

`GET /api/health` reports `provider`, `sellable` and, when it cannot sell,
`why`.

## Switching it on with Stripe (needs a UAE trade licence), in order

Everything in the code is done. What is left needs a person, an identity and
accounts, so it cannot be done for you:

1. **Stripe account** — an adult's (see step 1 above). Add the bank account
   payouts should go to under Settings → Payouts.
2. **Host the server on Render.** `render.yaml` in the repo root describes
   it: New → Blueprint → this repository. It creates the service with a disk
   at `/data` and `DATA_FILE` already set. A disk needs a paid instance.
3. **Paste the two Stripe keys** into the service's environment in Render:
   `STRIPE_SECRET` (Developers → API keys) and `STRIPE_WEBHOOK_SECRET`
   (created in the next step).
4. **Add the webhook** in Stripe → Developers → Webhooks:
   `https://<your-render-url>/api/webhook/stripe`, event
   `checkout.session.completed`. Copy its signing secret into step 3.
5. **Tell the game where the server is.** In GitHub: Settings → Secrets and
   variables → Actions → Variables → New variable, name `PAY_SERVER`, value
   `https://<your-render-url>`. The next deploy builds it in; until then every
   money button says payments are off.
6. **Fill in `public/terms.html`** — the seller's name and a contact email.
   Stripe looks for these before it approves an account.

`GET /api/health` on the server says `"sellable": true` once the key, the
webhook secret and the disk are all in place. Do a test-mode purchase with
card 4242 4242 4242 4242 before switching to live keys.

Purchases reach the game on their own: the game asks `/api/claim` when it
loads, when you sign in, and a few times after Stripe sends you back. Owned
items are a list, so asking twice changes nothing; bought coins and tokens are
handed over once and zeroed on the server as they are.
