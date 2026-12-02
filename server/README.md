# Zombie Attack — server

Real accounts, server-held progress, and paid skins that cannot be faked.

Run it:

```bash
node server/server.js
```

No `npm install` — it uses only Node's own `http`, `crypto` and `fetch`.
Data lives in `server/data.json`.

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
| POST | `/api/signup` | Create an account. Returns a token. |
| POST | `/api/login` | Sign in. Returns a token. |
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
   Stripe supports the UAE. You will need an ID document, an address and a
   bank account. Verification usually takes a day or two.

   Paddle and Lemon Squeezy are worth considering instead — they act as
   "merchant of record", meaning they deal with VAT and tax paperwork for you.
   Slightly higher fees, far less admin.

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

## Switching it on, in order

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
