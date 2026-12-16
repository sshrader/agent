# Age of Memes

A Solana launchpad idea: every holder of a coin gets an AI-styled agent that lives in a shared 3D world, walks around and works.

Launch a coin on Raydium LaunchLab from the front page, or add a coin's contract address, to show its real holders; with no coins, a demo with **simulated** holders is shown. Agents follow scripted
routines (walk, work, deliver); no AI model is involved yet.

## Run

    npm install
    npm start        # http://localhost:3000
    npm test

Needs Node 20 or newer.

## Pages

| Address | What it shows |
|---|---|
| `/` | Every coin |
| `/c/<CA>` | That coin's world, agent search and leaderboards |
| `/admin` | Add, update or remove coins (password: `ADMIN_TOKEN`) |

The front page shows a live view of the busiest realm, a wallet search and a card per coin. Coins added without a name take theirs from the chain.

An intro splash with an original theme tune plays once per browser session. Browsers only allow sound after a tap.

A made-up demo world at `/c/demo` is shown only while there are no real coins.

## How it works

- Each coin has its own world, run by the server. Changes are streamed to every viewer, so everyone sees the same thing.
- A browser plays each agent's route and job back on the server's clock.
- A wallet always produces the same agent name, colour and favourite place.
- The ten biggest holders wear a crown.
- Leaderboards: biggest balances, longest holding and most crates delivered. "Longest" counts from when this site first saw the wallet, not from its first buy. A wallet gone for over 10 minutes starts again.

| File | What it does |
|---|---|
| `server.js` | Web server, coin list, admin and live streams |
| `world/coin.js` | One coin's holders and leaderboards |
| `world/sim.js`, `world/map.js` | Agents, the island and walking routes |
| `world/chain-holders.js` | Real holders, read from Solana |
| `world/holders.js` | Simulated holders for the demo |
| `world/store.js` | Saving to disk |
| `world/launchpad.js` | Launcher sign-in, hosted coin details, checking launches |
| `client/` | Browser side of the launch (from TechPad), bundled by `npm run build` |
| `public/` | The pages |

## Claiming your agent

On a coin's page, **Claim my agent** has the wallet sign a free message (no transaction). The owner can then give their agent a task: wander freely, build the town, or work at one of the eight places. The choice is remembered while the wallet stays a holder. Fighters finish a raid before following a new order.

## Islands

Every coin has its own island, shaped from its contract address: different headlands and bays, the same places to work.

## The sea

Animated water with shallows and surf, schools of fish, leaping tuna, sharks, two whales and flocks of gulls. It is decoration drawn in the browser (`public/sea.js`).

## The founding coin

On `/admin`, **Make founder** on a coin puts it first on the front page, with the live view of its realm. One coin at a time. It is saved with the coin, so it needs the volume to survive a redeploy.

## After launch

The launch form asks what to do once the coin exists: stay on the page, go to the realm, or open the coin on GMGN (mainnet only). GMGN opens in a new tab, so pop-ups must be allowed.

## Connect wallet

The button in the front page's menu lists the visitor's workers and fills in **Find my worker**. It reads the public address only; nothing is signed.

## The King's powers

The wallet that created a coin can send a bear pack or a longboat of raiders at its realm: press **Claim my agent** on the realm page and sign with that wallet. One raid every 10 minutes (`RAID_COOLDOWN_SECONDS`). Coins added on `/admin` need the creator wallet filled in.

## Your LaunchLab platform

Without a platform of its own the site launches on Raydium's and earns no platform fee. On `/admin`, under **LaunchLab platform**, choose the network, connect the wallet that should own it and press **Create platform**, then set the address it shows as `PLATFORM_ID` (devnet: `DEVNET_PLATFORM_ID`). A wallet can own one platform per network. **Claim platform fees** sends what has built up to that wallet. Set `PUBLIC_URL` first: the site's address and icon are stored with the platform.

## pump.fun

Set `PLATFORM_WALLET` and the launch form offers pump.fun beside Raydium LaunchLab. pump.fun has no platform fee, so each launch splits the coin's creator fees on-chain: the launcher keeps the rest and `PLATFORM_WALLET` gets `PUMP_PLATFORM_BPS` (default 100, which is 1% of the creator fees; at most 1000). Coins launched by `PLATFORM_WALLET` itself have no split. A wallet's first pump.fun launch builds an address lookup table, which takes an extra approval or two. The pump.fun code is taken from TechPad.

## Creator fees

Under **Launch a coin**, **Check my fees** shows what a creator has waiting and claims it. LaunchLab fees come from one vault for all of a wallet's LaunchLab coins (they exist only if the platform's creator fee is above 0%). A split pump.fun coin has its own vault, and **Pay out** sends each side its part. LaunchLab creators can also claim on the Portfolio page at raydium.io.

## Market cap

Shown on each realm and its card. Mainnet coins are read from [DexScreener](https://dexscreener.com), in dollars. Devnet coins, and mainnet coins it does not list yet, are priced from their LaunchLab pool while on the bonding curve. `MARKET=off` turns it off.

## The King

The coin's creator is crowned King while they hold: a larger figure with a crown, robe and sceptre. It is automatic for coins launched here; for a coin added by address, enter the creator wallet on `/admin`. The ten biggest holders wear capes.

## The castle

A castle stands on a hill in every realm, flying the coin's logo. Coins launched here use their own image. For a coin added by address, upload a logo on `/admin` (enter the same address again to add one later); without a logo the flag shows the ticker.

## Growing and defending

- Holder count unlocks houses, towers, roads, windmills, barracks, a great hall, a castle (125) and a monument (400). 500 holders unlocks everything. Workers have to build them; progress is saved. What is built stays if holders leave.
- Ages: Camp, Village (15), Town (50), Kingdom (150), Empire (350).
- Bear raids come every `RAID_MINUTES` (default 6, 0 = off) in watched realms, after a sharp drop in holders, or from the button on `/admin`. Bears that get through damage a building.

## Deploy on Railway

1. New Project, then Deploy from GitHub repo, then pick this repo. `railway.json` sets the start command and health check.
2. Under Settings > Networking, press **Generate Domain**.
3. **Attach a volume mounted at `/data`**, or coins and leaderboards are lost on every redeploy.
4. Set `ADMIN_TOKEN` (long and random), `CLUSTER` and `RPC_URL`, then add coins at `/admin`.

Run one instance only: the worlds live in that process's memory.

## Coin launcher

The front page launches a coin on Raydium LaunchLab from the visitor's own wallet. It starts on **devnet** and only moves to mainnet if you set `LAUNCH_CLUSTER=mainnet`. It does not follow `CLUSTER`, so mainnet coins stay on the site while you test.

Test it on devnet:

1. Deploy. Nothing needs changing. A `DEVNET_RPC_URL` (a free Helius devnet key, for example) is strongly advised, because the public devnet server limits requests.
2. In Phantom: Settings > Developer Settings > Testnet Mode, then pick Solana Devnet. Get test SOL at https://faucet.solana.com.
3. Press **Launch a coin**, fill in the form and approve in the wallet. The coin gets its own realm, marked as a devnet test coin.
4. Send some of the coin to other devnet wallets, or buy with them, to see more workers arrive.

| Variable | Meaning |
|---|---|
| `LAUNCH_CLUSTER` | `mainnet` launches with real SOL; anything else is devnet |
| `LAUNCH` | `off` closes the launcher |
| `PUBLIC_URL` | The site's https address, written into each coin's image and details (Railway's domain is used if unset) |
| `DEVNET_PLATFORM_ID`, `PLATFORM_ID` | Your LaunchLab platform account on devnet and mainnet. Without one, Raydium's own is used and you earn no platform fee |
| `BLOCKED_WORDS` | Extra words refused in names, tickers and descriptions |

Each coin's image and details are hosted by this site under `DATA_DIR`, and the address is stored on the chain for good. Attach a volume and settle on a domain before launching on mainnet. To take down abusive content, remove the coin on `/admin` and also delete its hosted files.

## Real holders

| Variable | Meaning |
|---|---|
| `ADMIN_TOKEN` | Password for `/admin` |
| `CLUSTER` | Network for coins added without choosing one: `mainnet` or devnet. `/admin` can set it per coin |
| `RPC_URL` | Private mainnet RPC (kept on the server) |
| `DEVNET_RPC_URL` | Optional devnet RPC |
| `TOKEN_CA` | Optional: a coin that is always listed (`TOKEN_NAME`, `TOKEN_SYMBOL`, `MIN_HOLD` go with it) |
| `HOLDER_POLL_SECONDS` | How often a watched coin's holders are read (default 30, lowest 10); unwatched coins are read four times less often |
| `EXCLUDE_WALLETS` | Comma-separated wallets that get no agent |

Program-owned addresses (LaunchLab and Raydium pool vaults) get no agent; so neither do smart-contract wallets. A failed read keeps the last list.

## Settings (all optional)

| Variable | Default | Meaning |
|---|---|---|
| `SITE_NAME` | Age of Memes | Site title |
| `MAX_COINS` | 50 | Most coins |
| `DATA_DIR` | the volume, `/data` or `./data` | Where data is saved |
| `DEMO_HOLDERS` | 150 | Simulated holders (try 1000 to see a crowd) |
| `DEMO_CHURN_SECONDS` | 4 | How often a simulated holder joins or leaves |
| `MAX_AGENTS` | 2000 | Most agents per coin (up to 5000) |
| `MAX_VIEWERS` | 500 | Most browsers connected at once |

## Next steps

1. **Share cards** and renaming for claimed agents.
2. **Call it:** a button that prepares a callout for the holder to post, and a callers leaderboard.
