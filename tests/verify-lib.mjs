import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Allow Node 24 native TypeScript loader to resolve extensionless relative TS imports inside src/lib/
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsPath = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(tsPath)) {
        return {
          url: pathToFileURL(tsPath).href,
          shortCircuit: true,
        };
      }
      const indexTsPath = path.resolve(parentDir, specifier, "index.ts");
      if (fs.existsSync(indexTsPath)) {
        return {
          url: pathToFileURL(indexTsPath).href,
          shortCircuit: true,
        };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  ConfigError,
  extractSearchCandidates,
  fetchCoinGeckoData,
  isSolanaAddress,
  parseNumber,
} = await import("../src/lib/coingecko.ts");
const { computeHolderMetrics, parseMintAccountInfo } = await import("../src/lib/solana.ts");
const { computeAdjustedConcentration, evaluateTokenRisk } = await import("../src/lib/risk.ts");
const { buildDeterministicMemo, verifyGroundedMemo } = await import("../src/lib/agent.ts");
const { decideSwapGuard } = await import("../src/lib/guard.ts");
const { DEFAULT_SCOUT_POLICY, evaluateScoutCandidate, validateWebhookUrl } = await import(
  "../src/lib/scout.ts"
);
const {
  DICTIONARIES,
  normalizeLocale,
  localizeMoveSectionTitle,
  localizeTrafficLightSummary,
  localizeRiskFlag,
  localizeGuardReason,
  localizeScoutReason,
  localizeWalletReason,
} = await import("../src/lib/i18n/index.ts");

// 1. Address validation
assert.equal(
  isSolanaAddress("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"),
  true,
  "BONK mint should be valid"
);
assert.equal(
  isSolanaAddress("EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"),
  true,
  "WIF mint should be valid"
);
assert.equal(
  isSolanaAddress("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"),
  true,
  "JUP mint should be valid"
);
assert.equal(isSolanaAddress("BONK"), false, "Ticker should not be treated as a Solana address");
assert.equal(isSolanaAddress("0x1234567890abcdef"), false, "EVM hex address should be rejected");

// 2. Numeric string parsing
assert.equal(parseNumber("0.0000245"), 0.0000245);
assert.equal(parseNumber(42), 42);
assert.equal(parseNumber(""), null);
assert.equal(parseNumber(null), null);
assert.equal(parseNumber(undefined), null);
assert.equal(parseNumber("not-a-number"), null);
assert.equal(parseNumber(Number.NaN), null);

// 3. Solana mint & holder parsing
const revokedSplMint = parseMintAccountInfo({
  owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  data: {
    parsed: {
      type: "mint",
      info: {
        decimals: 5,
        mintAuthority: null,
        freezeAuthority: null,
        supply: "1000000000",
      },
    },
  },
});
assert.equal(revokedSplMint.isValidMintAccount, true);
assert.equal(revokedSplMint.tokenProgram, "SPL Token");
assert.equal(revokedSplMint.mintAuthorityRevoked, true);
assert.equal(revokedSplMint.freezeAuthorityRevoked, true);

const activeToken2022Mint = parseMintAccountInfo({
  owner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  data: {
    parsed: {
      type: "mint",
      info: {
        decimals: 9,
        mintAuthority: "Admin1111111111111111111111111111111111111",
        freezeAuthority: "Admin2222222222222222222222222222222222222",
        supply: "1000000000000",
      },
    },
  },
});
assert.equal(activeToken2022Mint.isValidMintAccount, true);
assert.equal(activeToken2022Mint.tokenProgram, "Token-2022");
assert.equal(activeToken2022Mint.mintAuthorityRevoked, false);
assert.equal(activeToken2022Mint.freezeAuthorityRevoked, false);

const holders = computeHolderMetrics(
  [
    { address: "HolderA", uiAmount: 120 },
    { address: "HolderB", uiAmount: 60 },
  ],
  1000
);
assert.equal(holders.largestHolderPct, 12);
assert.equal(holders.top10ConcentrationPct, 18);

// 4. Deterministic risk engine: safe GREEN token vs risky RED token
const sharedSources = [
  {
    id: "S1",
    provider: "CoinGecko API",
    endpoint: "GET /onchain/networks/solana/tokens/TEST?include=top_pools",
    fetchedAt: "2026-12-09T09:00:00.000Z",
    status: "ok",
    summary: "Mock token",
    rawSnippet: { price_usd: 0.01, total_reserve_in_usd: 500000 },
  },
  {
    id: "S2",
    provider: "Solana Mainnet RPC",
    endpoint: "RPC: getAccountInfo (jsonParsed)",
    fetchedAt: "2026-12-09T09:00:00.000Z",
    status: "ok",
    summary: "Mock mint",
  },
  {
    id: "S3",
    provider: "Solana Mainnet RPC",
    endpoint: "RPC: getTokenLargestAccounts",
    fetchedAt: "2026-12-09T09:00:00.000Z",
    status: "ok",
    summary: "Mock holders",
  },
];

const safeTokenInput = {
  token: {
    mintAddress: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    name: "SafeToken",
    symbol: "SAFE",
    decimals: 6,
    imageUrl: null,
    description: null,
    coingeckoCoinId: null,
    websites: ["https://example.org"],
    twitterHandle: "safetoken",
    telegramHandle: null,
    discordUrl: null,
    gtScore: 78,
    categories: [],
  },
  market: {
    priceUsd: 0.01,
    fdvUsd: 2_000_000,
    marketCapUsd: 2_000_000,
    totalReserveUsd: 500_000,
    volume24hUsd: 250_000,
    priceChange24hPct: 5.2,
    athChangePct: null,
    buys24h: 400,
    sells24h: 320,
    buySellRatio24h: 1.25,
    topPools: [],
    ohlcv24h: [],
  },
  onchainSecurity: {
    mintExists: true,
    isValidMintAccount: true,
    tokenProgram: "SPL Token",
    mintAuthority: null,
    mintAuthorityRevoked: true,
    freezeAuthority: null,
    freezeAuthorityRevoked: true,
    totalSupplyUi: 200_000_000,
    decimals: 6,
    topHolders: holders.topHolders,
    largestHolderPct: 12,
    top10ConcentrationPct: 18,
  },
  sources: sharedSources,
};

const safeRisk = evaluateTokenRisk(safeTokenInput);
assert.equal(safeRisk.trafficLight, "GREEN", `Expected GREEN, got ${safeRisk.trafficLight} (${safeRisk.score})`);
assert.ok(safeRisk.score >= 70, `Expected score >= 70, got ${safeRisk.score}`);

const riskyTokenInput = {
  token: {
    mintAddress: "RiskMint11111111111111111111111111111111111",
    name: "RugToken",
    symbol: "RUG",
    decimals: 9,
    imageUrl: null,
    description: null,
    coingeckoCoinId: null,
    websites: [],
    twitterHandle: null,
    telegramHandle: null,
    discordUrl: null,
    gtScore: 15,
    categories: [],
  },
  market: {
    priceUsd: 0.005,
    fdvUsd: 5_000_000,
    marketCapUsd: null,
    totalReserveUsd: 8_000,
    volume24hUsd: 2_000,
    priceChange24hPct: -62,
    athChangePct: null,
    buys24h: 5,
    sells24h: 40,
    buySellRatio24h: 0.13,
    topPools: [],
    ohlcv24h: [],
  },
  onchainSecurity: {
    mintExists: true,
    isValidMintAccount: true,
    tokenProgram: "Token-2022",
    mintAuthority: "Admin1111111111111111111111111111111111111",
    mintAuthorityRevoked: false,
    freezeAuthority: "Admin2222222222222222222222222222222222222",
    freezeAuthorityRevoked: false,
    totalSupplyUi: 1_000_000_000,
    decimals: 9,
    topHolders: [{ address: "Whale1", uiAmount: 720_000_000, pctOfSupply: 72 }],
    largestHolderPct: 72,
    top10ConcentrationPct: 72,
  },
  sources: sharedSources,
};

const riskyRisk = evaluateTokenRisk(riskyTokenInput);
assert.equal(riskyRisk.trafficLight, "RED", `Expected RED, got ${riskyRisk.trafficLight} (${riskyRisk.score})`);
assert.ok(riskyRisk.score < 40, `Expected score < 40, got ${riskyRisk.score}`);
const highFlags = riskyRisk.flags.filter((f) => f.severity === "HIGH");
assert.ok(highFlags.length >= 4, `Expected >= 4 HIGH flags, got ${highFlags.length}`);
assert.ok(highFlags.every((f) => f.citationIds.length > 0), "Every HIGH flag must cite at least one source ID");

// 5. CoinGecko search candidate extraction, filtering, and anti-copycat ranking
const mockSearchResponse = {
  data: [
    {
      id: "solana_pool_fake",
      attributes: {
        name: "BONK / SOL",
        reserve_in_usd: "1200",
        volume_usd: { h24: "500" },
        base_token_price_usd: "0.0000001",
      },
      relationships: {
        base_token: { data: { id: "solana_FakeBonk111111111111111111111111111111111" } },
        quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } },
        dex: { data: { id: "pump-fun" } },
      },
    },
    {
      id: "eth_0x1234",
      attributes: {
        name: "BONK / WETH",
        reserve_in_usd: "9999999",
      },
      relationships: {
        base_token: { data: { id: "eth_0x1234" } },
        quote_token: { data: { id: "eth_0x5678" } },
        dex: { data: { id: "uniswap_v3" } },
      },
    },
    {
      id: "solana_pool_real_small",
      attributes: {
        name: "BONK / USDC",
        reserve_in_usd: "450000",
        volume_usd: { h24: "100000" },
        base_token_price_usd: "0.000024",
      },
      relationships: {
        base_token: { data: { id: "solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" } },
        quote_token: { data: { id: "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" } },
        dex: { data: { id: "orca" } },
      },
    },
    {
      id: "solana_pool_real_main",
      attributes: {
        name: "BONK / SOL",
        reserve_in_usd: "6500000",
        volume_usd: { h24: "12000000" },
        base_token_price_usd: "0.0000245",
      },
      relationships: {
        base_token: { data: { id: "solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" } },
        quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } },
        dex: { data: { id: "raydium" } },
      },
    },
  ],
  included: [
    {
      id: "solana_FakeBonk111111111111111111111111111111111",
      type: "token",
      attributes: {
        address: "FakeBonk111111111111111111111111111111111",
        name: "Fake Bonk",
        symbol: "BONK",
        coingecko_coin_id: null,
      },
    },
    {
      id: "solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      type: "token",
      attributes: {
        address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        name: "Bonk",
        symbol: "BONK",
        coingecko_coin_id: "bonk",
      },
    },
    {
      id: "solana_So11111111111111111111111111111111111111112",
      type: "token",
      attributes: {
        address: "So11111111111111111111111111111111111111112",
        name: "Wrapped SOL",
        symbol: "SOL",
        coingecko_coin_id: "wrapped-solana",
      },
    },
    {
      id: "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      type: "token",
      attributes: {
        address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        name: "USD Coin",
        symbol: "USDC",
        coingecko_coin_id: "usd-coin",
      },
    },
  ],
};

const bonkCandidates = extractSearchCandidates(mockSearchResponse, "BONK");
assert.equal(bonkCandidates.length, 2, "Should deduplicate BONK pools and ignore eth/WSOL/USDC");
assert.equal(
  bonkCandidates[0].mintAddress,
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  "CG-listed high-liquidity BONK must rank #1 above unlisted copycat"
);
assert.equal(bonkCandidates[0].reserveUsd, 6500000, "Should retain highest-liquidity pool metrics");

// 6. Missing CoinGecko API key throws ConfigError cleanly
delete process.env.COINGECKO_API_KEY;
await assert.rejects(
  () => fetchCoinGeckoData("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"),
  (err) => err instanceof ConfigError && err.code === "MISSING_COINGECKO_KEY"
);

// 7. LP-adjusted concentration excludes Raydium/LP/Burn labeled wallets while keeping true whales
const adjustedHolders = computeAdjustedConcentration(
  [
    {
      rank: 1,
      address: "PoolVault1111111111111111111111111111111111",
      label: "Raydium Authority V4 LP",
      amount: 350_000,
      percentage: 35.0,
      valueUsd: 3500,
      explorerUrl: null,
      isExcludedEntity: false,
    },
    {
      rank: 2,
      address: "BurnAddr11111111111111111111111111111111111",
      label: "Dead Burn Wallet",
      amount: 100_000,
      percentage: 10.0,
      valueUsd: 1000,
      explorerUrl: null,
      isExcludedEntity: false,
    },
    {
      rank: 3,
      address: "RealWhale1111111111111111111111111111111111",
      label: null,
      amount: 80_000,
      percentage: 8.0,
      valueUsd: 800,
      explorerUrl: null,
      isExcludedEntity: false,
    },
  ],
  ["PoolVault1111111111111111111111111111111111"]
);
assert.equal(adjustedHolders.adjustedTop10Pct, 8);
assert.equal(adjustedHolders.largestNonExcludedPct, 8);
assert.equal(adjustedHolders.excludedLabels.length, 2);

// 8. Programmatic Citation & Numeric Grounding Verifier
const mockDossier = {
  query: "SAFE",
  resolvedFrom: "mint_address",
  ...safeTokenInput,
  categoryComparables: null,
  risk: safeRisk,
  fetchedAt: "2026-12-09T09:00:00.000Z",
};

const validMemoCheck = verifyGroundedMemo(
  {
    verdict: "SAFE_TO_REVIEW",
    headline: "SAFE: Lower Risk",
    executiveSummary:
      "SAFE trades at $0.01 buy support with $500K DEX reserve and +5.2% 24h change [S1], with Mint & Freeze revoked [S2].",
    sections: [
      {
        title: "Security",
        bullets: ["Top-10 holder concentration is 18% [S3]."],
      },
    ],
    actionableGuardrail: "Proceed with normal Swap Guard checks [S1] [S2].",
  },
  mockDossier
);
assert.equal(validMemoCheck.verification.status, "VERIFIED");
assert.equal(validMemoCheck.verification.invalidCitations.length, 0);
assert.equal(validMemoCheck.verification.numericMismatches.length, 0);

const hallucinatedMemoCheck = verifyGroundedMemo(
  {
    verdict: "SAFE_TO_REVIEW",
    headline: "SAFE: Hallucinated",
    executiveSummary: "SAFE has $88.8M liquidity and 99.9% holder dominance [S99].",
    sections: [{ title: "Test", bullets: ["Cited [S1]"] }],
    actionableGuardrail: "Check [S1].",
  },
  mockDossier
);
assert.equal(hallucinatedMemoCheck.verification.status, "UNVERIFIED");
assert.deepEqual(hallucinatedMemoCheck.verification.invalidCitations, ["S99"]);
assert.ok(hallucinatedMemoCheck.verification.numericMismatches.includes("$88.8M"));
assert.ok(hallucinatedMemoCheck.verification.numericMismatches.includes("99.9%"));

// 9. Pre-Trade Swap Guard decisions (BLOCK / WARN / ALLOW)
const riskyDossier = {
  query: "RUG",
  resolvedFrom: "mint_address",
  ...riskyTokenInput,
  categoryComparables: null,
  risk: riskyRisk,
  fetchedAt: "2026-12-09T09:00:00.000Z",
};

const blockFreeze = decideSwapGuard({
  dossier: riskyDossier,
  coingeckoPriceUsd: 0.005,
  effectiveQuotePriceUsd: 0.0051,
  priceGapPct: 2.0,
  jupiterQuote: {
    inputMint: "So11111111111111111111111111111111111111112",
    outputMint: riskyDossier.token.mintAddress,
    inAmountRaw: "500000000",
    outAmountRaw: "10000",
    outAmountUi: 10000,
    priceImpactPct: 0.5,
    slippageBps: 100,
    routeLabels: ["Raydium"],
    rawQuote: {},
  },
  maxPriceGapPct: 5,
  minSafetyScore: 40,
  sourceIds: { mint: ["S2"], market: ["S1"], jupiter: ["S4"] },
});
assert.equal(blockFreeze.decision, "BLOCK");

const blockGap = decideSwapGuard({
  dossier: mockDossier,
  coingeckoPriceUsd: 0.01,
  effectiveQuotePriceUsd: 0.0112,
  priceGapPct: 12.0,
  jupiterQuote: {
    inputMint: "So11111111111111111111111111111111111111112",
    outputMint: mockDossier.token.mintAddress,
    inAmountRaw: "500000000",
    outAmountRaw: "1000",
    outAmountUi: 1000,
    priceImpactPct: 0.5,
    slippageBps: 100,
    routeLabels: ["Orca"],
    rawQuote: {},
  },
  maxPriceGapPct: 5,
  minSafetyScore: 40,
  sourceIds: { mint: ["S2"], market: ["S1"], jupiter: ["S4"] },
});
assert.equal(blockGap.decision, "BLOCK");

const allowSwap = decideSwapGuard({
  dossier: mockDossier,
  coingeckoPriceUsd: 0.01,
  effectiveQuotePriceUsd: 0.0101,
  priceGapPct: 1.0,
  jupiterQuote: {
    inputMint: "So11111111111111111111111111111111111111112",
    outputMint: mockDossier.token.mintAddress,
    inAmountRaw: "500000000",
    outAmountRaw: "5000",
    outAmountUi: 5000,
    priceImpactPct: 0.4,
    slippageBps: 100,
    routeLabels: ["Raydium"],
    rawQuote: {},
  },
  maxPriceGapPct: 5,
  minSafetyScore: 40,
  sourceIds: { mint: ["S2"], market: ["S1"], jupiter: ["S4"] },
});
assert.equal(allowSwap.decision, "ALLOW");

// 10. Autonomous Pool Scout rules & Webhook SSRF protection
const passPool = evaluateScoutCandidate(
  {
    poolAddress: "PoolPass11111111111111111111111111111111111",
    poolName: "GOOD / SOL",
    dex: "raydium",
    mintAddress: "GoodMint11111111111111111111111111111111111",
    tokenName: "Good Token",
    tokenSymbol: "GOOD",
    imageUrl: null,
    priceUsd: 0.02,
    reserveUsd: 80_000,
    volume24hUsd: 120_000,
    fdvUsd: 1_000_000,
    priceChange24hPct: 15,
    buys24h: 120,
    sells24h: 80,
    buySellRatio24h: 1.5,
    poolCreatedAt: "2026-12-09T08:00:00Z",
  },
  {
    mintAddress: "GoodMint11111111111111111111111111111111111",
    exists: true,
    isValidMint: true,
    tokenProgram: "SPL Token",
    mintAuthority: null,
    mintAuthorityRevoked: true,
    freezeAuthority: null,
    freezeAuthorityRevoked: true,
    decimals: 6,
    rawSupply: "50000000000000",
  },
  DEFAULT_SCOUT_POLICY,
  ["S1", "S2"]
);
assert.equal(passPool.decision, "PASS");

const rejectPool = evaluateScoutCandidate(
  {
    poolAddress: "PoolBad111111111111111111111111111111111111",
    poolName: "BAD / SOL",
    dex: "pump-fun",
    mintAddress: "BadMint111111111111111111111111111111111111",
    tokenName: "Bad Token",
    tokenSymbol: "BAD",
    imageUrl: null,
    priceUsd: 0.001,
    reserveUsd: 10_000,
    volume24hUsd: 500,
    fdvUsd: 5_000_000,
    priceChange24hPct: -20,
    buys24h: 4,
    sells24h: 30,
    buySellRatio24h: 0.13,
    poolCreatedAt: "2026-12-09T08:30:00Z",
  },
  {
    mintAddress: "BadMint111111111111111111111111111111111111",
    exists: true,
    isValidMint: true,
    tokenProgram: "Token-2022",
    mintAuthority: "Admin111",
    mintAuthorityRevoked: false,
    freezeAuthority: "Admin222",
    freezeAuthorityRevoked: false,
    decimals: 9,
    rawSupply: "1000000000000",
  },
  DEFAULT_SCOUT_POLICY,
  ["S1", "S2"]
);
assert.equal(rejectPool.decision, "REJECT");
assert.ok(rejectPool.reasons.length >= 3);

assert.equal(validateWebhookUrl("https://discord.com/api/webhooks/12345/abcdef"), true);
assert.equal(validateWebhookUrl("https://api.telegram.org/bot12345:ABC/sendMessage?chat_id=1"), true);
assert.equal(validateWebhookUrl("http://169.254.169.254/latest/meta-data"), false);
assert.equal(validateWebhookUrl("https://evil.example.com/hook"), false);

// 11. MCP stdio server handshake & tool discovery
await new Promise((resolve, reject) => {
  const mcpProc = spawn("node", ["mcp/tailguard-mcp.mjs"], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stdoutBuffer = "";
  const responses = [];
  const timeout = setTimeout(() => {
    mcpProc.kill();
    reject(new Error("MCP server check timed out"));
  }, 5000);

  mcpProc.stdout.on("data", (chunk) => {
    stdoutBuffer += chunk.toString();
    const lines = stdoutBuffer.split("\n");
    stdoutBuffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      responses.push(JSON.parse(line));
    }

    if (responses.length >= 2) {
      clearTimeout(timeout);
      mcpProc.kill();
      try {
        const initRes = responses.find((r) => r.id === 1);
        const listRes = responses.find((r) => r.id === 2);
        assert.equal(initRes.result.serverInfo.name, "tailguard-mcp");
        const toolNames = listRes.result.tools.map((t) => t.name);
        assert.deepEqual(toolNames, [
          "tailguard_due_diligence",
          "tailguard_check_swap",
          "tailguard_scout_pools",
        ]);
        resolve();
      } catch (err) {
        reject(err);
      }
    }
  });

  mcpProc.on("error", (err) => {
    clearTimeout(timeout);
    reject(err);
  });

  mcpProc.stdin.write(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    }) + "\n"
  );
  mcpProc.stdin.write(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    }) + "\n"
  );
});

console.log(
  "PASS: All 11 core suites passed; running Token-2022 extensions & CLI asset checks..."
);

// 12. Token-2022 dangerous extensions parsing, risk flagging, and Swap Guard hard BLOCK
const token2022ExtMint = parseMintAccountInfo({
  owner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  data: {
    parsed: {
      type: "mint",
      info: {
        decimals: 9,
        mintAuthority: null,
        freezeAuthority: null,
        supply: "1000000000000",
        extensions: [
          {
            extension: "permanentDelegate",
            state: { delegate: "DrainDelegate1111111111111111111111111111111" },
          },
          {
            extension: "transferFeeConfig",
            state: { newerTransferFee: { transferFeeBasisPoints: 1500 } },
          },
          {
            extension: "transferHook",
            state: { programId: "HookProg11111111111111111111111111111111111" },
          },
        ],
      },
    },
  },
});
assert.equal(token2022ExtMint.extensions?.permanentDelegate, "DrainDelegate1111111111111111111111111111111");
assert.equal(token2022ExtMint.extensions?.transferFeeBps, 1500);
assert.equal(token2022ExtMint.extensions?.transferHookProgram, "HookProg11111111111111111111111111111111111");

const token2022ExtRisk = evaluateTokenRisk({
  ...safeTokenInput,
  onchainSecurity: {
    ...safeTokenInput.onchainSecurity,
    tokenProgram: "Token-2022",
    extensions: token2022ExtMint.extensions,
  },
});
assert.equal(token2022ExtRisk.trafficLight, "RED");
assert.ok(token2022ExtRisk.flags.some((f) => f.id === "token2022_permanent_delegate" && f.severity === "HIGH"));
assert.ok(token2022ExtRisk.flags.some((f) => f.id === "token2022_extreme_transfer_fee" && f.severity === "HIGH"));

const blockToken2022Swap = decideSwapGuard({
  dossier: {
    ...mockDossier,
    onchainSecurity: {
      ...mockDossier.onchainSecurity,
      tokenProgram: "Token-2022",
      extensions: token2022ExtMint.extensions,
    },
    risk: token2022ExtRisk,
  },
  coingeckoPriceUsd: 0.01,
  effectiveQuotePriceUsd: 0.01,
  priceGapPct: 0.0,
  jupiterQuote: {
    inputMint: "So11111111111111111111111111111111111111112",
    outputMint: mockDossier.token.mintAddress,
    inAmountRaw: "500000000",
    outAmountRaw: "5000",
    outAmountUi: 5000,
    priceImpactPct: 0.1,
    slippageBps: 100,
    routeLabels: ["Raydium"],
    rawQuote: {},
  },
  maxPriceGapPct: 5,
  minSafetyScore: 40,
  sourceIds: { mint: ["S2"], market: ["S1"], jupiter: ["S4"] },
});
assert.equal(blockToken2022Swap.decision, "BLOCK");
assert.ok(blockToken2022Swap.reasons.some((r) => r.code === "TOKEN2022_PERMANENT_DELEGATE"));

// 13. Headless scout CLI --help & PNG Blink icon asset integrity
await new Promise((resolve, reject) => {
  const cli = spawn("node", ["scripts/scout-daemon.mjs", "--help"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  cli.stdout.on("data", (d) => {
    out += d.toString();
  });
  cli.on("close", (code) => {
    try {
      assert.equal(code, 0, "scout-daemon.mjs --help must exit 0");
      assert.ok(out.includes("TailGuard Headless Autonomous Pool Scout"));
      resolve();
    } catch (err) {
      reject(err);
    }
  });
});

const iconBuf = fs.readFileSync(path.resolve(process.cwd(), "public/tailguard-icon.png"));
assert.deepEqual(Array.from(iconBuf.subarray(0, 4)), [0x89, 0x50, 0x4e, 0x47], "Blink PNG must have valid PNG magic bytes");

console.log(
  "PASS: All 13 core suites passed; running 10-language i18n & multilingual citation audit..."
);

// 14. 10-language i18n completeness & multilingual citation/numeric verification
const expectedLocales = ["en", "zh", "es", "de", "ja", "ko", "vi", "pt", "fr", "tr"];
assert.deepEqual(Object.keys(DICTIONARIES).sort(), [...expectedLocales].sort());

function collectLeafEntries(obj, prefix = "") {
  const entries = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") {
      assert.ok(v.trim().length > 0, `Empty translation string at ${next}`);
      entries.push([next, v]);
    } else if (typeof v === "object" && v !== null) {
      entries.push(...collectLeafEntries(v, next));
    }
  }
  return entries.sort((a, b) => a[0].localeCompare(b[0]));
}

const BANNED_HUMANIZER_TERMS = [
  "forensic",
  "microstructure",
  "deterministic",
  "delve",
  "进行自动化",
  "非零同质化",
  "フォレンジック",
  "포렌식",
  "マイクロストラクチャ",
  "미시구조",
  "adli inceleme",
];

const enPaths = collectLeafEntries(DICTIONARIES.en).map(([k]) => k);
for (const code of expectedLocales) {
  const entries = collectLeafEntries(DICTIONARIES[code]);
  assert.deepEqual(
    entries.map(([k]) => k),
    enPaths,
    `Locale "${code}" keys must match "en" exactly`
  );
  for (const [keyPath, text] of entries) {
    assert.ok(!text.includes("—"), `Em dash found in ${code}.${keyPath}: ${text}`);
    const lower = text.toLowerCase();
    for (const banned of BANNED_HUMANIZER_TERMS) {
      assert.ok(
        !lower.includes(banned.toLowerCase()),
        `Banned AI-slop/translationese term "${banned}" found in ${code}.${keyPath}: ${text}`
      );
    }
  }
}

assert.equal(normalizeLocale("zh-CN"), "zh");
assert.equal(normalizeLocale("pt-BR"), "pt");
assert.equal(normalizeLocale("TR"), "tr");
assert.equal(normalizeLocale("unknown-lang"), "en");

const zhMemoCheck = verifyGroundedMemo(
  {
    verdict: "SAFE_TO_REVIEW",
    headline: "SAFE：较低链上风险",
    executiveSummary: "现货价格$0.01，DEX流动性$500K，24小时涨幅+5.2%[S1]，权限已放弃[S2]。",
    sections: [{ title: "集中度", bullets: ["前十持仓集中度为18%[S3]。"] }],
    actionableGuardrail: "可通过 Swap 护栏进一步确认报价 [S1]。",
  },
  mockDossier
);
assert.equal(zhMemoCheck.verification.status, "VERIFIED");
assert.equal(zhMemoCheck.verification.numericMismatches.length, 0);

const jaMemoCheck = verifyGroundedMemo(
  {
    verdict: "SAFE_TO_REVIEW",
    headline: "SAFE：安全性良好",
    executiveSummary: "現在価格は$0.01、流動性は$500K、24時間変動+5.2%[S1]。上位10保有率は18%[S3]。",
    sections: [{ title: "権限", bullets: ["MintおよびFreeze権限は放棄済み[S2]。"] }],
    actionableGuardrail: "Swap ガードで乖離を確認してください[S1]。",
  },
  mockDossier
);
assert.equal(jaMemoCheck.verification.status, "VERIFIED");
assert.equal(jaMemoCheck.verification.numericMismatches.length, 0);

// 15. 10-language localization for backend risk flags, guard reasons, scout & wallet findings
const sampleRiskFlags = [
  { id: "active_mint_authority", severity: "HIGH", title: "Mint Authority is Still Active", detail: "Authority Admin1111111111111111111111111111111111111 can mint unlimited new tokens and dilute holders.", citationIds: ["S2"] },
  { id: "revoked_mint_authority", severity: "INFO", title: "Mint Authority Revoked", detail: "Supply cannot be arbitrarily inflated via mintAuthority.", citationIds: ["S2"] },
  { id: "active_freeze_authority", severity: "HIGH", title: "Freeze Authority is Still Active (Honeypot Risk)", detail: "Authority Admin2222222222222222222222222222222222222 can freeze token accounts and block selling.", citationIds: ["S2"] },
  { id: "revoked_freeze_authority", severity: "INFO", title: "Freeze Authority Revoked", detail: "Token accounts cannot be frozen by an admin authority.", citationIds: ["S2"] },
  { id: "token2022_permanent_delegate", severity: "HIGH", title: "Token-2022 Permanent Delegate Active", detail: "Delegate Del111111111111111111111111111111111111111 can transfer or burn tokens from any holder wallet without signature.", citationIds: ["S2"] },
  { id: "token2022_non_transferable", severity: "HIGH", title: "Token-2022 Non-Transferable (Soulbound)", detail: "Token-2022 nonTransferable extension prevents holders from selling or transferring tokens.", citationIds: ["S2"] },
  { id: "token2022_extreme_transfer_fee", severity: "HIGH", title: "Extreme Token-2022 Transfer Tax (12.50%)", detail: "TransferFeeConfig charges 12.50% on transfers (>= 10% threshold).", citationIds: ["S2"] },
  { id: "token2022_elevated_transfer_fee", severity: "MEDIUM", title: "Token-2022 Transfer Fee (3.50%)", detail: "TransferFeeConfig charges 3.50% on transfers (>= 2% threshold).", citationIds: ["S2"] },
  { id: "token2022_transfer_hook", severity: "MEDIUM", title: "Token-2022 Custom Transfer Hook Program", detail: "Custom program Hook11111111111111111111111111111111111111 executes on every token transfer.", citationIds: ["S2"] },
  { id: "unverified_mint_account", severity: "MEDIUM", title: "Mint Account Could Not Be Verified On-Chain", detail: "Solana Mainnet RPC did not confirm a standard SPL Token or Token-2022 mint layout.", citationIds: ["S2"] },
  { id: "lp_entities_excluded", severity: "INFO", title: "Excluded 2 LP / Exchange / Burn Wallet(s)", detail: "Concentration adjusted to exclude non-whale entities (Raydium Authority, Burn).", citationIds: ["S3"] },
  { id: "extreme_top10_concentration", severity: "HIGH", title: "Extreme Top-10 Holder Concentration (LP-adjusted)", detail: "Top 10 non-LP accounts control 62.5% of total supply (>= 50% threshold).", citationIds: ["S3"] },
  { id: "elevated_top10_concentration", severity: "MEDIUM", title: "Elevated Top-10 Holder Concentration (LP-adjusted)", detail: "Top 10 non-LP accounts control 38.0% of total supply (>= 30% threshold).", citationIds: ["S3"] },
  { id: "single_whale_concentration", severity: "MEDIUM", title: "Single Large Wallet Dominance", detail: "Largest single non-LP wallet holds 24.5% of total supply (>= 20% threshold).", citationIds: ["S3"] },
  { id: "critical_low_liquidity", severity: "HIGH", title: "Critically Thin DEX Liquidity", detail: "Total observed DEX reserve is $12.5K (< $25K), causing severe slippage & rug exposure.", citationIds: ["S1"] },
  { id: "moderate_low_liquidity", severity: "MEDIUM", title: "Shallow DEX Pool Depth", detail: "Total observed DEX reserve is $64.0K (< $100K).", citationIds: ["S1"] },
  { id: "healthy_liquidity", severity: "INFO", title: "Substantial DEX Pool Liquidity", detail: "Observed DEX reserve is $500.0K (>= $100K).", citationIds: ["S1"] },
  { id: "extreme_fdv_liquidity_mismatch", severity: "HIGH", title: "Extreme FDV-to-Liquidity Ratio", detail: "FDV ($10.00M) is 80.0x DEX liquidity (> 50x threshold).", citationIds: ["S1"] },
  { id: "elevated_fdv_liquidity_mismatch", severity: "MEDIUM", title: "High FDV-to-Liquidity Ratio", detail: "FDV ($5.00M) is 25.0x DEX liquidity (> 20x threshold).", citationIds: ["S1"] },
  { id: "missing_liquidity_data", severity: "MEDIUM", title: "DEX Liquidity Data Not Indexed", detail: "CoinGecko Onchain API did not return active DEX liquidity reserves for this token.", citationIds: ["S1"] },
  { id: "severe_24h_drawdown", severity: "MEDIUM", title: "Severe 24h Price Drawdown", detail: "Token price dropped -45.2% over the last 24 hours.", citationIds: ["S1"] },
  { id: "heavy_sell_pressure", severity: "MEDIUM", title: "Heavy 24h Sell Pressure", detail: "24h Buy/Sell transaction ratio is 0.35 (14 buys vs 40 sells).", citationIds: ["S1"] },
  { id: "low_trader_diversity", severity: "MEDIUM", title: "Low Recent Trader Diversity (Wash-Trading Risk)", detail: "18 recent DEX trades came from only 2 unique wallet(s).", citationIds: ["S1"] },
  { id: "heavy_recent_dump_flow", severity: "MEDIUM", title: "Heavy Recent Sell Flow in Top Pool", detail: "Recent sell volume ($45.0K) exceeds 3x buy volume ($9.0K).", citationIds: ["S1"] },
  { id: "weak_metadata_or_score", severity: "LOW", title: "Missing Project Socials / Website", detail: "No official website or social handles indexed in CoinGecko token info.", citationIds: ["S1"] },
  { id: "weak_metadata_or_score", severity: "LOW", title: "Low GeckoTerminal Score", detail: "GeckoTerminal quality score is 28.5 (< 40).", citationIds: ["S1"] },
];

const sampleGuardReasons = [
  { severity: "HIGH", code: "ACTIVE_FREEZE_AUTHORITY", title: "Freeze Authority Active: Honeypot Block", detail: "Token freeze authority (Freeze111) can freeze buyer accounts after swap.", citationIds: ["S1"] },
  { severity: "MEDIUM", code: "ACTIVE_MINT_AUTHORITY", title: "Mint Authority Active", detail: "Token supply can still be inflated by the mint authority.", citationIds: ["S1"] },
  { severity: "HIGH", code: "TOKEN2022_PERMANENT_DELEGATE", title: "Token-2022 Permanent Delegate Active: Hard Block", detail: "Permanent delegate (Del111) can seize or burn user tokens after purchase.", citationIds: ["S1"] },
  { severity: "HIGH", code: "TOKEN2022_NON_TRANSFERABLE", title: "Token-2022 Non-Transferable: Hard Block", detail: "Tokens cannot be sold or transferred after purchase.", citationIds: ["S1"] },
  { severity: "HIGH", code: "TOKEN2022_EXTREME_TRANSFER_FEE", title: "Token-2022 Transfer Tax 15.00%: Hard Block", detail: "Transfer fee exceeds 10% (1500 bps).", citationIds: ["S1"] },
  { severity: "MEDIUM", code: "TOKEN2022_TRANSFER_HOOK", title: "Token-2022 Custom Transfer Hook Detected", detail: "Transfer hook program Hook111 runs arbitrary logic on every transfer.", citationIds: ["S1"] },
  { severity: "HIGH", code: "SAFETY_SCORE_BELOW_THRESHOLD", title: "Safety Score 25/100 Below Policy Floor (40)", detail: "High Risk / Red Flags Detected. Triggered 2 HIGH severity flag(s).", citationIds: ["S1"] },
  { severity: "MEDIUM", code: "MODERATE_RISK_SCORE", title: "Moderate Safety Score (55/100)", detail: "Moderate Risk: Verify Before Interacting", citationIds: ["S1"] },
  { severity: "HIGH", code: "CRITICAL_LOW_LIQUIDITY", title: "Critically Thin DEX Liquidity (< $25K)", detail: "Observed DEX liquidity is $12,000, exposing swaps to severe slippage or rug pulls.", citationIds: ["S1"] },
  { severity: "MEDIUM", code: "JUPITER_QUOTE_UNAVAILABLE", title: "Jupiter Route Quote Unavailable", detail: "Could not obtain a live Jupiter swap quote to verify execution spread against CoinGecko spot price.", citationIds: ["S2"] },
  { severity: "HIGH", code: "PRICE_GAP_EXCEEDED", title: "Execution Spread 8.50% Exceeds 5% Guardrail", detail: "Jupiter effective execution price ($0.01085) is 8.50% worse than CoinGecko spot price ($0.01000).", citationIds: ["S1", "S2"] },
  { severity: "MEDIUM", code: "ELEVATED_PRICE_GAP", title: "Elevated CoinGecko-vs-Jupiter Spread (3.20%)", detail: "Execution quote differs from CoinGecko reference price by 3.20% (> 2% caution threshold).", citationIds: ["S1", "S2"] },
  { severity: "HIGH", code: "EXTREME_PRICE_IMPACT", title: "Extreme Swap Price Impact (14.20%)", detail: "Order size causes > 10% price impact in the available Jupiter route.", citationIds: ["S2"] },
  { severity: "MEDIUM", code: "HIGH_PRICE_IMPACT", title: "Elevated Price Impact (4.50%)", detail: "Swap size causes > 3% price impact on route.", citationIds: ["S2"] },
  { severity: "INFO", code: "ALL_CHECKS_PASSED", title: "All Pre-Trade Guardrails Passed", detail: "Mint & Freeze authorities revoked, safety score 90/100, and Jupiter quote matches CoinGecko benchmark within 0.45%.", citationIds: ["S1", "S2"] },
];

const sampleScoutReasons = [
  "Mint account could not be verified on Solana Mainnet RPC.",
  "Mint authority is still ACTIVE (inflation risk).",
  "Freeze authority is still ACTIVE (honeypot risk).",
  "Liquidity $8.5K is below minimum $25.0K.",
  "FDV/Liquidity ratio 72.5x exceeds 50x cap.",
  "24h Buy/Sell ratio 0.35 is below 0.6.",
  "Mint & Freeze authorities revoked on-chain.",
  "Reserve $120.0K meets policy floor.",
  "24h Buy/Sell ratio 1.45.",
];

const sampleWalletReasons = [
  "Mint account could not be verified on Solana RPC.",
  "Freeze authority ACTIVE (honeypot/freeze exposure).",
  "Token-2022 Permanent Delegate ACTIVE (wallet drain risk).",
  "Token-2022 Non-Transferable (cannot sell).",
  "Token-2022 transfer fee 12.0% (>= 10%).",
  "Mint authority ACTIVE (supply inflation exposure).",
  "Critically thin DEX liquidity (< $25K).",
  "No CoinGecko on-chain price indexed (thin or unverified liquidity).",
  "Mint & Freeze authorities revoked; priced with active DEX liquidity.",
];

for (const code of expectedLocales) {
  const gSummary = localizeTrafficLightSummary("GREEN", code);
  const ySummary = localizeTrafficLightSummary("YELLOW", code);
  const rSummary = localizeTrafficLightSummary("RED", code);
  assert.ok(gSummary && ySummary && rSummary);
  assert.ok(!gSummary.includes("—") && !ySummary.includes("—") && !rSummary.includes("—"));

  for (const rf of sampleRiskFlags) {
    const res = localizeRiskFlag(rf, code);
    assert.ok(res.title.length > 0 && res.detail.length > 0, `Empty localized risk flag for ${code}/${rf.id}`);
    assert.ok(!res.title.includes("—") && !res.detail.includes("—"));
    assert.ok(!res.title.includes("{") && !res.detail.includes("{"), `Unfilled template param in ${code}/${rf.id}`);
    if (code !== "en") {
      assert.notEqual(res.title, rf.title, `Risk flag title not translated for ${code}/${rf.id}`);
    }
  }

  for (const gr of sampleGuardReasons) {
    const res = localizeGuardReason(gr, code);
    assert.ok(res.title.length > 0 && res.detail.length > 0, `Empty localized guard reason for ${code}/${gr.code}`);
    assert.ok(!res.title.includes("—") && !res.detail.includes("—"));
    assert.ok(!res.title.includes("{") && !res.detail.includes("{"), `Unfilled template param in ${code}/${gr.code}`);
    if (code !== "en") {
      assert.notEqual(res.title, gr.title, `Guard reason title not translated for ${code}/${gr.code}`);
    }
  }

  for (const sr of sampleScoutReasons) {
    const loc = localizeScoutReason(sr, code);
    assert.ok(loc.length > 0 && !loc.includes("{") && !loc.includes("—"));
    if (code !== "en") {
      assert.notEqual(loc, sr, `Scout reason not translated for ${code}: ${sr}`);
    }
  }

  for (const wr of sampleWalletReasons) {
    const loc = localizeWalletReason(wr, code);
    assert.ok(loc.length > 0 && !loc.includes("{") && !loc.includes("—"));
    if (code !== "en") {
      assert.notEqual(loc, wr, `Wallet reason not translated for ${code}: ${wr}`);
    }
  }
}

assert.ok(localizeRiskFlag(sampleRiskFlags[14], "zh").detail.includes("$12.5K"), "Numeric USD value must be preserved");
assert.ok(localizeGuardReason(sampleGuardReasons[10], "ja").title.includes("8.50%"), "Spread percentage must be preserved");

const moveDossier = {
  ...mockDossier,
  market: {
    ...mockDossier.market,
    recentTrades: {
      poolAddress: "PoolMove111",
      recentTradeCount: 40,
      buyVolumeUsd: 12000,
      sellVolumeUsd: 18500,
      netFlowUsd: -6500,
      largestTradeUsd: 2100,
      uniqueTraders: 19,
      recentTrades: [],
    },
  },
  categoryComparables: {
    categoryName: "Solana Meme",
    peers: [
      { id: "bonk", symbol: "BONK", name: "Bonk", priceUsd: 0.00002, marketCapUsd: 1_500_000_000, priceChange24hPct: 4.5 },
    ],
  },
  sources: [
    ...mockDossier.sources,
    { id: "S4", provider: "CoinGecko API", endpoint: "GET /onchain/networks/solana/pools/PoolMove111/trades", fetchedAt: "2026-12-09T09:00:00.000Z", status: "ok", summary: "Trades" },
    { id: "S5", provider: "CoinGecko API", endpoint: "GET /coins/markets?category=solana-meme-coins", fetchedAt: "2026-12-09T09:00:00.000Z", status: "ok", summary: "Peers" },
  ],
};

for (const code of expectedLocales) {
  const moveTitle = localizeMoveSectionTitle(code);
  assert.ok(moveTitle.length > 0 && !moveTitle.includes("—"));
  const detMemo = buildDeterministicMemo(moveDossier, code);
  assert.equal(detMemo.verification.status, "VERIFIED", `Deterministic memo should be VERIFIED for ${code}`);
  assert.equal(detMemo.sections.length, 3, `Expected 3 sections including Why Did It Move for ${code}`);
  assert.equal(detMemo.sections[2].title, moveTitle);
}

console.log(
  "PASS: All 15 TailGuard verification suites passed (including 10-language UI, backend findings, and multilingual citation/numeric verification)."
);
