# Agent World

A Solana launchpad idea: every holder of a coin gets an AI-styled agent that lives in a shared 3D world, walks around and works.

Set `TOKEN_CA` to show a real coin's holders; without it the holders are **simulated**. No coin is minted here. Agents follow scripted
routines (walk, work, deliver); no AI model is involved yet.

## Run

    npm install
    npm start        # http://localhost:3000
    npm test

Needs Node 20 or newer.

## How it works

- The server owns the world. It picks each agent's next job and route, and streams changes to every browser (`/api/stream`), so everyone sees the same thing.
- A browser only plays the plans back on the server's clock. Nothing is sent while an agent carries on with its plan.
- A wallet address always produces the same agent name, colour and favourite place.
- "Find your agent" takes a wallet address or an agent name. The page address then links straight to that agent.

| File | What it does |
|---|---|
| `server.js` | Web server and live stream |
| `world/map.js` | The island, the places and walking routes |
| `world/sim.js` | Agents: spawning, jobs, removal |
| `world/holders.js` | Simulated holders |
| `world/chain-holders.js` | Real holders of `TOKEN_CA`, read from Solana |
| `public/scene.js` | 3D drawing |
| `public/app.js` | Live connection, search, follow, labels |

## Deploy on Railway

1. New Project, then Deploy from GitHub repo, then pick this repo. `railway.json` sets the start command and health check.
2. Under Settings > Networking, press **Generate Domain**.

Run one instance only: the world lives in that process's memory, and a restart starts it again.

## Real holders

| Variable | Meaning |
|---|---|
| `TOKEN_CA` | The coin's contract address |
| `CLUSTER` | `mainnet` uses `RPC_URL`; anything else reads devnet |
| `RPC_URL` | Private mainnet RPC (kept on the server) |
| `DEVNET_RPC_URL` | Optional devnet RPC |
| `MIN_HOLD` | Tokens a wallet needs for an agent (default: any amount) |
| `HOLDER_POLL_SECONDS` | How often holders are read (default 30, lowest 10) |
| `EXCLUDE_WALLETS` | Comma-separated wallets that get no agent |

Program-owned addresses (LaunchLab and Raydium pool vaults) get no agent; so neither do smart-contract wallets. A failed read keeps the last list.

## Settings (all optional)

| Variable | Default | Meaning |
|---|---|---|
| `SITE_NAME` | Agent World | Title on the page |
| `DEMO_HOLDERS` | 150 | Simulated holders (try 1000 to see a crowd) |
| `DEMO_CHURN_SECONDS` | 4 | How often a simulated holder joins or leaves |
| `MAX_AGENTS` | 2000 | Most agents in the world (up to 5000) |
| `MAX_VIEWERS` | 500 | Most browsers connected at once |

## Next steps

1. **Launch:** create the coin on Raydium LaunchLab (TechPad's `src/launch.js` has the code), then point the holder reader at that mint.
2. **Many coins:** one world (or district) per launched coin.
