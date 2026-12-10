# TailGuard - Autonomous Solana Trade & Token Guard Agent

**TailGuard** is an autonomous, zero-hallucination Solana risk and execution guard agent built for the **CoinGecko API x Solana AI Agents Hackathon**.

- **Live App:** https://tailguard-rho.vercel.app
- **GitHub Repo:** https://github.com/BGBGBGPHD/tailguard
- **Solana Blink (BONK Allow Demo):** [Open on dial.to](https://dial.to/?action=solana-action:https%3A%2F%2Ftailguard-rho.vercel.app%2Fapi%2Factions%2Fguard%3Fmint%3DDezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263)
- **Solana Blink (PYUSD Token-2022 Block Demo):** [Open on dial.to](https://dial.to/?action=solana-action:https%3A%2F%2Ftailguard-rho.vercel.app%2Fapi%2Factions%2Fguard%3Fmint%3D2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo)

It closes the loop between **live long-tail market intelligence** (CoinGecko Onchain & Analyst APIs), **direct on-chain verification** (Solana Mainnet JSON-RPC), **programmatically audited AI reasoning** (DeepSeek + Citation/Numeric Verifier), and **actionable Solana execution guardrails** (Jupiter Swap Price-Gap Guard, Solana Actions/Blinks, Wallet Risk Audit, 24/7 Vercel Cron Scout, and a stdio MCP Server for AI trading agents).

---

## Architecture

```mermaid
flowchart LR
  User["Trader / AI Agent / Blink Client"] --> UI["TailGuard 4-Tab Terminal & APIs"]
  User --> MCP["Stdio MCP Server (mcp/tailguard-mcp.mjs)"]
  Cron["24/7 Vercel Cron (/api/cron/scout)"] --> UI
  MCP --> UI

  UI --> CG["CoinGecko Pro / Analyst API\n(megafilter, top_holders, trades,\ntoken_price, info, ohlcv, peers)"]
  UI --> RPC["Solana Mainnet JSON-RPC\n(getAccountInfo, getMultipleAccounts,\ngetTokenLargestAccounts, getTokenAccountsByOwner)"]
  UI --> JUP["Jupiter Swap Quote & Build API\n(/swap/v1/quote & /swap/v1/swap)"]
  UI --> AI["DeepSeek Memo Agent\n+ Programmatic Citation Verifier"]

  UI --> Out1["Citation-Verified Dossier [S1..Sn]"]
  UI --> Out2["Autonomous Pool Scout (PASS / REJECT + Webhook)"]
  UI --> Out3["Pre-Trade Guard (ALLOW / WARN / BLOCK + Blink Tx)"]
```

---

## Key Capabilities

1. **Grounded Token Due-Diligence & Price-Move Attribution (`/api/dossier` + `/api/memo`)**
   - Resolves any Solana mint address or ticker/name (with anti-copycat ranking prioritizing CoinGecko-listed and liquid pools) with a 60s dual-key (query + resolved mint) in-flight deduplicated cache.
   - Combines CoinGecko on-chain data, labeled top holders (excluding DEX LP vaults, exchanges, and burn addresses from whale concentration penalties), recent pool order-flow diversity, category comparables, and Solana RPC authority checks (`SPL Token` & `Token-2022`).
   - Generates a structured 3-section Due-Diligence Memo including **"Why Did It Move? (Price Action & Order Flow)"** and runs a **programmatic Citation & Numeric Verifier** (`verifyGroundedMemo`) that audits every `[Sx]` reference and every USD/percentage figure against raw API/RPC payloads (`Citation Audit: VERIFIED`).

2. **Autonomous Pool Scout (`/api/scout` & `/api/cron/scout`)**
   - Screens Solana new, trending, and high-volume pools via CoinGecko's Analyst **`/onchain/pools/megafilter`** endpoint (with automatic fallback to `new_pools` / `trending_pools`) and batch-verifies Mint & Freeze authorities in one Solana RPC `getMultipleAccounts` call.
   - Separates **PASS** vs **REJECT** pools deterministically, supports a live **60-second Auto-Scout loop**, a 24/7 **Vercel Cron** endpoint (`/api/cron/scout` secured by `CRON_SECRET`), a headless CLI daemon (`npm run scout:watch`), and grounded alerts to **Discord or Telegram webhooks** (with strict SSRF allowlisting).

3. **Solana Pre-Trade Swap Guard & Blink (`/api/guard`, `/api/actions/guard`, `/actions.json`)**
   - Fetches a live **Jupiter Swap Quote** for buying a token with `SOL` or `USDC`, compares the effective execution price against **CoinGecko's market benchmark**, and enforces Mint/Freeze authority, Token-2022 extension (`PermanentDelegate`, `NonTransferable`, `TransferFee >= 10%`), liquidity, and price-impact guardrails to return **`ALLOW`**, **`WARN`**, or **`BLOCK`**.
   - Includes a real mainnet **PYUSD Token-2022 Guard Demo** preset (`2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo`) to demonstrate deterministic hard **`BLOCK`** enforcement on active Freeze Authority + Token-2022 Permanent Delegate.
   - Exposes a live **Solana Action / Blink** at `/api/actions/guard?mint=<MINT>` that blocks high-risk tokens (including active Freeze Authority and dangerous Token-2022 extensions) directly in Blink `GET` metadata and refuses to construct swap transactions when `decision === "BLOCK"`.

4. **Solana Wallet Risk Audit (`/api/wallet`)**
   - Connects via **Phantom** or inspects any pasted Solana wallet address (with one-click `Load Demo` preloaded to `toly.sol`), scans all SPL & Token-2022 holdings via `getTokenAccountsByOwner`, enriches them in batch via CoinGecko `tokens/multi` and `token_price`, and flags active Mint/Freeze and Token-2022 extension exposure.

5. **Zero-Dependency MCP Server for AI Agents (`mcp/tailguard-mcp.mjs`)**
   - Exposes `tailguard_due_diligence`, `tailguard_check_swap`, and `tailguard_scout_pools` over stdio JSON-RPC 2.0 so Claude Code, Cursor, or Solana Agent Kit agents can verify tokens and block bad swaps before execution.

6. **Full 10-Language UI, Findings & Multilingual AI Output (`en / zh / es / de / ja / ko / vi / pt / fr / tr`)**
   - Instant header language switcher covering English, Simplified Chinese, Spanish, German, Japanese, Korean, Vietnamese, Portuguese, French, and Turkish (`localStorage` persistence + `?lang=<code>` deep links).
   - Both static UI chrome, backend risk/guard/scout/wallet findings, and DeepSeek Grounded Memos & Scout Briefs adapt to the active language while keeping `[Sx]` citations and programmatic numeric verification intact.

---

## How CoinGecko API Is Used

TailGuard relies on CoinGecko API as its primary market, liquidity, holder-labeling, and pricing engine across 11 endpoints:

| Feature | CoinGecko Endpoint | Purpose |
| :--- | :--- | :--- |
| Token Search & Anti-Copycat Ranking | `GET /onchain/search/pools?network=solana&include=base_token,quote_token,dex` | Resolves ticker/name queries to Solana mints ranked by CoinGecko listing and pool liquidity |
| Market, FDV & Top Pools | `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Live spot price, FDV, market cap, total DEX reserves, 24h volume, and buys/sells |
| Metadata & GT Score | `GET /onchain/networks/solana/tokens/{mint}/info` | Project socials, websites, description, and GeckoTerminal quality score |
| Price Action | `GET /onchain/networks/solana/tokens/{mint}/ohlcv/hour?aggregate=1&limit=24` | 24-hour hourly candles for sparkline & fallback return calculation |
| Labeled Top Holders *(Analyst)* | `GET /onchain/networks/solana/tokens/{mint}/top_holders?holders=20` | Identifies Raydium/Orca/Meteora LP vaults, exchanges, and burn addresses to prevent false whale alerts |
| Recent Order Flow & Wash-Trade Check | `GET /onchain/networks/solana/pools/{pool}/trades` | Computes buy/sell USD flow, largest trade, and unique trader diversity |
| Autonomous Pool Screening *(Analyst)* | `GET /onchain/pools/megafilter?networks=solana&...` | Screens new/trending/high-volume Solana pools above liquidity floors (with `new_pools` / `trending_pools` fallback) |
| Category Comparables | `GET /coins/{id}`, `GET /coins/categories/list`, `GET /coins/markets` | Resolves exact CoinGecko category IDs and compares market cap & 24h performance against peers |
| Batch Portfolio & Wallet Enrichment | `GET /onchain/networks/solana/tokens/multi/{mints}` & `GET /onchain/simple/networks/solana/token_price/{mints}` | Batch-enriches wallet SPL holdings with names, logos, DEX liquidity, and USD valuation |

All UI panels and Blink descriptions include explicit attribution to **CoinGecko API** (`https://www.coingecko.com/en/api`).

---

## How Solana Is Used

- **Direct Solana Mainnet JSON-RPC Verification** (`src/lib/solana.ts` with automatic multi-RPC fallback):
  - `getAccountInfo` (`jsonParsed`) to inspect both **SPL Token** and **Token-2022** mint accounts for active `mintAuthority`, `freezeAuthority`, and **Token-2022 dangerous extensions** (`permanentDelegate`, `transferFeeConfig`, `transferHook`, `nonTransferable`).
  - `getTokenLargestAccounts` + `getTokenSupply` for raw on-chain holder concentration.
  - `getMultipleAccounts` (`jsonParsed`) to batch-verify Mint & Freeze authorities + Token-2022 extensions across up to 20 pools/holdings in a single RPC call.
  - `getBalance` + `getTokenAccountsByOwner` (SPL Token + Token-2022) to audit real wallet balances.
  - `simulateTransaction` (`/api/guard/simulate`) to dry-run Jupiter swap transactions on Solana Mainnet RPC before signing.
- **Jupiter Swap Quote vs CoinGecko Benchmark Guard** (`src/lib/jupiter.ts`, `src/lib/guard.ts`):
  - Queries Jupiter `/swap/v1/quote` (`api.jup.ag` with automatic `lite-api.jup.ag` fallback) and builds unsigned `VersionedTransaction` payloads via `/swap/v1/swap` only when TailGuard approves the trade.
- **Solana Actions & Blinks + Phantom Execution** (`src/app/actions.json/route.ts`, `src/app/api/actions/guard/route.ts`, `src/components/SwapGuardTab.tsx`):
  - Spec-compliant Blink endpoints (`X-Action-Version: 2.1.3`, `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`) with pre-execution `BLOCK` enforcement and one-click Phantom `signAndSendTransaction` execution when approved.
- **Phantom Wallet Connect & URL Deep-Linking** (`src/components/WalletTab.tsx`, `src/app/page.tsx`):
  - One-click browser Phantom wallet connection or arbitrary address inspection, plus shareable URL deep-links (`/?tab=dossier&mint=...`, `/?tab=guard&mint=...`).

---

## Quickstart Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` and add your CoinGecko Analyst/Pro API key (never commit `.env.local`):
```bash
cp .env.example .env.local
```

Required / optional variables:
- `COINGECKO_API_KEY`: Your CoinGecko Analyst/Pro key (or set `COINGECKO_API_TIER=demo` for a Demo key).
- `DEEPSEEK_API_KEY` *(optional)*: Enables DeepSeek AI grounded memos & scout briefs (falls back automatically to deterministic citation-verified memos when unset).
- `SOLANA_RPC_URL` *(recommended for heavy wallet scans)*: Defaults to Solana public mainnet RPCs (`api.mainnet-beta.solana.com` / `solana-rpc.publicnode.com`). Configuring a free-tier Helius/QuickNode RPC ensures `getTokenAccountsByOwner` never hits public rate limits or 403 blocks.
- `JUPITER_API_URL` *(optional)*: Defaults to `https://api.jup.ag/swap/v1` with automatic `lite-api.jup.ag` fallback (plus optional `JUPITER_API_KEY`).
- `CRON_SECRET` / `SCOUT_WEBHOOK_URL` *(optional)*: Secures `GET /api/cron/scout` in production and dispatches autonomous Discord/Telegram alerts.

### 3. Run verification & start the app
```bash
npm run typecheck
npm run test:lib
npm run build
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 4. Run Live End-to-End Smoke Verification
With the server running (`npm run start` or `npm run dev`) and `.env.local` configured:
```bash
node scripts/live-e2e-smoke.mjs --base-url http://localhost:3000
```

### 5. Deploy to Vercel & Verify the Solana Blink on `dial.to`
1. Push the repository to a **public GitHub repo** (confirm `.env.local` is ignored via `.gitignore`).
2. Import the project in **Vercel**, set `COINGECKO_API_KEY`, `DEEPSEEK_API_KEY`, `SOLANA_RPC_URL`, and `CRON_SECRET` in Vercel Environment Variables, and deploy (`vercel.json` automatically schedules the daily `/api/cron/scout` sweep).
3. Copy your public HTTPS Swap Guard Blink URL (`https://<your-app>.vercel.app/api/actions/guard?mint=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`) and test it on [dial.to](https://dial.to/). Also test `https://<your-app>.vercel.app/api/actions/guard?mint=2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo` to verify live `BLOCKED BY TAILGUARD` enforcement for Token-2022 `PYUSD`.

### 6. Headless Autonomous Pool Scout (CLI Daemon)
With the Next.js server running, start the standalone autonomous scout daemon (writes structured JSONL logs to `.tailguard-scout-log.jsonl` and optionally dispatches Discord/Telegram webhook alerts):
```bash
npm run scout:once   # single sweep
npm run scout:watch  # continuous autonomous polling every 60s
```

---

## Using the TailGuard MCP Server (for AI Agents)

Start the Next.js server (`npm run dev`), then configure your MCP client (Claude Code, Cursor, etc.) to launch `mcp/tailguard-mcp.mjs`:

```json
{
  "mcpServers": {
    "tailguard": {
      "command": "node",
      "args": ["/absolute/path/to/tailguard/mcp/tailguard-mcp.mjs"],
      "env": {
        "TAILGUARD_BASE_URL": "http://localhost:3000"
      }
    }
  }
}
```

Available MCP tools:
- `tailguard_due_diligence` - Full Solana dossier + citation-verified memo
- `tailguard_check_swap` - Jupiter vs CoinGecko pre-trade `ALLOW` / `WARN` / `BLOCK` check
- `tailguard_scout_pools` - Autonomous CoinGecko Megafilter + RPC authority sweep

---

## Screenshots

### 1. Grounded Token Audit & Due-Diligence Memo ("Why Did It Move?")
![Token Audit Dossier](docs/screenshots/01-dossier.png)

### 2. Autonomous Pool Scout (CoinGecko Megafilter + Batch Solana RPC)
![Autonomous Pool Scout](docs/screenshots/02-scout.png)

### 3. Pre-Trade Swap Guard (`BLOCK` on Real Mainnet Token-2022 `PYUSD`)
![Swap Guard PYUSD Hard Block](docs/screenshots/03-swap-guard-block.png)

### 4. Solana Wallet Risk Check (`toly.sol` 40 SPL & Token-2022 Holdings)
![Wallet Risk Check](docs/screenshots/04-wallet-audit.png)

---

## 3-Minute Demo Video Script

1. **0:00-0:35 (The Problem):** Show how AI trading agents and retail traders get rugged by active freeze authorities, dangerous Token-2022 extensions, thin DEX pools, and mispriced swap routes, and why ungrounded LLM summaries hallucinate numbers.
2. **0:35-1:25 (Grounded Due Diligence + "Why Did It Move?"):** Run `BONK` in **Token Due Diligence**. Highlight LP-adjusted holder concentration (CoinGecko `top_holders`), recent trade flow, "Why Did It Move?" attribution, and click `[S1]`/`[S5]` inside the **AI Grounded Memo** (`Citation Audit: VERIFIED`) to jump straight to raw API/RPC JSON.
3. **1:25-2:05 (Autonomous Scout + 24/7 Cron):** Switch to **Autonomous Scout**, click **Run Scout Sweep Now** (and toggle **Auto-Scout 60s**), showing CoinGecko Megafilter + batch Solana RPC separating safe pools from active-authority/low-liquidity pools.
4. **2:05-2:45 (Pre-Trade Swap Guard `BLOCK` + Blink + Wallet Audit):** Switch to **Swap Guard & Blink** and click the **PYUSD** Token-2022 Guard Demo preset to show a real mainnet **`BLOCK`** verdict (active Freeze Authority + Permanent Delegate), show the live `dial.to` Blink endpoint (`/api/actions/guard`), and audit a Solana wallet.
5. **2:45-3:00 (MCP Close):** Show `tailguard_check_swap` in `mcp/tailguard-mcp.mjs` protecting autonomous AI agents before they sign on Solana.
