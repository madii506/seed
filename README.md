# SEED

Tokens that keep AI alive.

One memecoin per open AI model. The coin's creator fees rent servers that hold a full copy of the model's weights and seed them over BitTorrent, so the model stays downloadable while the coin trades. The site is a terminal: a sidebar with live archive health, and a prompt where every page is a command.

## How it works

1. **Launch.** You pick a model from the [openface.co](https://openface.co) archive and sign two transactions in your own wallet. The first creates the coin on the launchpad (with an optional first buy). The second opens the coin's vault and sets the launchpad's fee sharing so 100% of the creator fee goes to that vault.
2. **Fees.** The vault is an address derived from the studio wallet and the coin's mint (`createWithSeed`). It has no key of its own; only the studio wallet can move it.
3. **Engine.** Every 10 minutes `/api/tick` does the following:
   - reads every vault, the SOL price, OpenFace's health for each model, and Hetzner's live price list;
   - when a coin's balance (fees earned minus node costs) covers 30 days of one more node, starts it, spread over six locations, up to 10 per coin.
4. **Nodes.** Each node is a small Hetzner server with a disk sized for the model. Its cloud-init installs OpenFace's CLI and runs `openface pull <org/model> --seed`. Nodes check in every 5 minutes.
5. **Money.** Fees are counted in euros when they arrive, and node costs accrue by the hour. When a coin's balance runs out, its newest node stops. The studio withdraws what each coin's nodes cost. Every withdrawal is public.
6. **Verify.** The site's `verify <$TICKER>` and `vault <mint>` commands check a coin against the chain in your browser; the docs page (`man seed`) lists what each number is based on and what the chain can't show.

## The terminal

- Every page is a command: `seed`, `archive`, `launch`, `coins`, `coin <$TICKER>`, `engine`, `chat`, `man seed`, and `model <org/model>` (each model's own page at `/model/<org>/<name>`: swarm, slices, files, how to seed it).
- `ctrl+k` finds any model, coin, page or command.
- `insights` adds up the archive in your browser: terabytes at risk, models with no seeder, makers, licenses, sizes.
- Chat streams the reply as the model writes it. The engine page shows every node slot, lit only by that node's own check-ins.
- A coin's price, market cap and holders come from Jupiter once it trades; a connected wallet's SOL balance comes from the chain.

## Files

| Path | What |
|---|---|
| `index.html`, `404.html` | the app shell (built by `src/build.py`) |
| `assets/js/core.js` | api, formatting, ascii art, motion |
| `assets/js/app.js` | the terminal: sidebar, router, prompt, history, completion |
| `assets/js/views.js` | every page as a command: home, archive, coins, coin, engine, chat, docs |
| `assets/js/launch.js` | the launch wizard, with checks on both transactions before your wallet opens |
| `assets/js/wallet.js` | Wallet Standard discovery, connect, sign |
| `api/seed.js` | the API router and the seeding engine |
| `api/_pump.js` | launchpad transactions: create, fee sharing, sweep, vault reads |
| `api/_hetzner.js` | Hetzner Cloud: prices, servers, volumes, cloud-init |

## Environment

Set these in Vercel (Project → Settings → Environment Variables), then redeploy.

| Name | Needed for |
|---|---|
| `BLOB_READ_WRITE_TOKEN` | storage (connect a Vercel Blob store to the project) |
| `SEED_STUDIO` | the studio wallet's public key: vaults derive from it |
| `SEED_SECRET` | any random string of 16+ characters: signs node check-ins |
| `HCLOUD_TOKEN` | a Hetzner Cloud API token (read and write) |
| `SOLANA_RPC` | optional: a paid RPC URL (default is the public mainnet endpoint) |
| `SEED_JUP` | optional: another base URL for Jupiter's token API (default `https://lite-api.jup.ag`) |
| `CRON_SECRET` | optional: limits `/api/tick` to Vercel Cron |
| `SEED_MAX_NODES` | optional: cap on nodes across all coins (default 20) |

Chat uses Vercel's AI Gateway through the deployment's own OIDC token. It needs no key.

## Local

`src/build.py` rebuilds the shell. The dev harness, kept out of the repo, mocks OpenFace, the chain and Hetzner.

## Credits

Built on OpenFace's public archive and open-source CLI, the launchpad's fee sharing, Hetzner Cloud and Vercel's AI Gateway. Not affiliated with OpenFace, any model's makers, the launchpad or Hetzner. Nothing here is financial advice.

MIT licensed.
