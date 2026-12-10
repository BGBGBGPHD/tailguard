import { fetchMegafilterPools, type MegafilterPoolCandidate } from "./coingecko";
import { assignCitationIds } from "./dossier";
import { SUPPORTED_LOCALES, getDictionary, type LocaleCode } from "./i18n";
import { fetchBatchMintSecurity, type BatchMintSecurity } from "./solana";
import type {
  EvidenceSource,
  ScoutMode,
  ScoutPolicy,
  ScoutPoolItem,
  ScoutRunResult,
} from "./types";

const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const MAX_SCOUT_HISTORY = 10;
const scoutHistory: ScoutRunResult[] = [];

export const DEFAULT_SCOUT_POLICY: ScoutPolicy = {
  mode: "new_pools",
  minLiquidityUsd: 25_000,
  requireMintRevoked: true,
  requireFreezeRevoked: true,
  maxFdvToLiquidity: 50,
  minBuySellRatio: 0.6,
  maxPoolsToInspect: 10,
};

export function validateWebhookUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      (host === "discord.com" || host === "discordapp.com") &&
      parsed.pathname.startsWith("/api/webhooks/")
    ) {
      return true;
    }
    if (host === "api.telegram.org" && parsed.pathname.startsWith("/bot")) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function fmtUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "N/A";
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export function evaluateScoutCandidate(
  pool: MegafilterPoolCandidate,
  security: BatchMintSecurity | null | undefined,
  policy: ScoutPolicy,
  sourceIds: string[]
): ScoutPoolItem {
  const rejectReasons: string[] = [];

  if (!security || !security.isValidMint) {
    rejectReasons.push("Mint account could not be verified on Solana Mainnet RPC.");
  } else {
    if (policy.requireMintRevoked && security.mintAuthorityRevoked === false) {
      rejectReasons.push("Mint authority is still ACTIVE (inflation risk).");
    }
    if (policy.requireFreezeRevoked && security.freezeAuthorityRevoked === false) {
      rejectReasons.push("Freeze authority is still ACTIVE (honeypot risk).");
    }
  }

  if (pool.reserveUsd === null || pool.reserveUsd < policy.minLiquidityUsd) {
    rejectReasons.push(
      `Liquidity ${fmtUsd(pool.reserveUsd)} is below minimum ${fmtUsd(policy.minLiquidityUsd)}.`
    );
  }

  if (
    pool.fdvUsd !== null &&
    pool.reserveUsd !== null &&
    pool.reserveUsd > 0 &&
    pool.fdvUsd / pool.reserveUsd > policy.maxFdvToLiquidity
  ) {
    const ratio = pool.fdvUsd / pool.reserveUsd;
    rejectReasons.push(
      `FDV/Liquidity ratio ${ratio.toFixed(1)}x exceeds ${policy.maxFdvToLiquidity}x cap.`
    );
  }

  const totalTx = (pool.buys24h ?? 0) + (pool.sells24h ?? 0);
  if (
    totalTx >= 10 &&
    pool.buySellRatio24h !== null &&
    pool.buySellRatio24h < policy.minBuySellRatio
  ) {
    rejectReasons.push(
      `24h Buy/Sell ratio ${pool.buySellRatio24h} is below ${policy.minBuySellRatio}.`
    );
  }

  const decision = rejectReasons.length === 0 ? "PASS" : "REJECT";
  const passReasons: string[] = [];
  if (decision === "PASS") {
    if (security?.mintAuthorityRevoked && security?.freezeAuthorityRevoked) {
      passReasons.push("Mint & Freeze authorities revoked on-chain.");
    }
    passReasons.push(`Reserve ${fmtUsd(pool.reserveUsd)} meets policy floor.`);
    if (pool.buySellRatio24h !== null) {
      passReasons.push(`24h Buy/Sell ratio ${pool.buySellRatio24h}.`);
    }
  }

  return {
    poolAddress: pool.poolAddress,
    poolName: pool.poolName,
    dex: pool.dex,
    mintAddress: pool.mintAddress,
    tokenName: pool.tokenName,
    tokenSymbol: pool.tokenSymbol,
    imageUrl: pool.imageUrl,
    priceUsd: pool.priceUsd,
    reserveUsd: pool.reserveUsd,
    volume24hUsd: pool.volume24hUsd,
    fdvUsd: pool.fdvUsd,
    priceChange24hPct: pool.priceChange24hPct,
    buys24h: pool.buys24h,
    sells24h: pool.sells24h,
    buySellRatio24h: pool.buySellRatio24h,
    poolCreatedAt: pool.poolCreatedAt,
    mintAuthorityRevoked: security?.mintAuthorityRevoked ?? null,
    freezeAuthorityRevoked: security?.freezeAuthorityRevoked ?? null,
    tokenProgram: security?.tokenProgram ?? "Unknown",
    decision,
    reasons: decision === "PASS" ? passReasons : rejectReasons,
    citationIds: sourceIds,
  };
}

function buildDeterministicBrief(
  mode: ScoutMode,
  passed: ScoutPoolItem[],
  rejected: ScoutPoolItem[],
  sources: EvidenceSource[],
  locale: LocaleCode = "en"
): string {
  const dict = getDictionary(locale);
  const cgTag = sources.find((s) => s.provider === "CoinGecko API")?.id ?? "S1";
  const rpcTag = sources.find((s) => s.provider === "Solana Mainnet RPC")?.id ?? "S2";
  const total = passed.length + rejected.length;

  if (total === 0) {
    return `${dict.scout.title} [${cgTag}]: ${dict.scout.noPassed}`;
  }

  const topPassed = passed
    .slice(0, 3)
    .map((p) => `${p.tokenSymbol} (${fmtUsd(p.reserveUsd)} · ${p.dex})`)
    .join(", ");

  const modeLabel =
    mode === "new_pools"
      ? dict.scout.modeNewPools
      : mode === "trending"
        ? dict.scout.modeTrending
        : dict.scout.modeHighVolume;

  return `${dict.scout.title} (${modeLabel}): ${dict.scout.poolsScanned}: ${total} [${cgTag}] + Solana RPC [${rpcTag}]. ${dict.scout.passedPolicy}: ${passed.length}${topPassed ? ` (${topPassed})` : ""}; ${dict.scout.autoBlocked}: ${rejected.length}.`;
}

async function generateScoutBrief(
  policy: ScoutPolicy,
  passed: ScoutPoolItem[],
  rejected: ScoutPoolItem[],
  sources: EvidenceSource[],
  locale: LocaleCode = "en"
): Promise<{ brief: string; model: string }> {
  const fallback = buildDeterministicBrief(policy.mode, passed, rejected, sources, locale);
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    return { brief: fallback, model: "deterministic-fallback" };
  }

  const model = process.env.DEEPSEEK_MODEL?.trim() || "deepseek-chat";
  const localeMeta = SUPPORTED_LOCALES.find((l) => l.code === locale) ?? SUPPORTED_LOCALES[0];
  const packet = {
    mode: policy.mode,
    minLiquidityUsd: policy.minLiquidityUsd,
    scannedCount: passed.length + rejected.length,
    passedCount: passed.length,
    rejectedCount: rejected.length,
    passedSample: passed.slice(0, 5).map((p) => ({
      symbol: p.tokenSymbol,
      dex: p.dex,
      reserveUsd: p.reserveUsd,
      volume24hUsd: p.volume24hUsd,
      reasons: p.reasons,
    })),
    rejectedSample: rejected.slice(0, 5).map((r) => ({
      symbol: r.tokenSymbol,
      dex: r.dex,
      reserveUsd: r.reserveUsd,
      reasons: r.reasons,
    })),
    sources: sources.map((s) => ({ id: s.id, provider: s.provider, endpoint: s.endpoint })),
  };

  try {
    const res = await fetch(DEEPSEEK_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content:
              `Write a concise 2-3 sentence Solana pool scout briefing in ${localeMeta.englishName} (${localeMeta.nativeName}) strictly from the JSON data. Use exact scannedCount, passedCount, and rejectedCount (passedSample/rejectedSample only show up to 5 examples). Keep [S1], [S2], etc. bracketed citations intact and do not invent any metrics or pools. Write in a plain, direct analyst voice: no em dashes (—), no hype buzzwords, and no marketing fluff.`,
          },
          { role: "user", content: JSON.stringify(packet) },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) return { brief: fallback, model: "deterministic-fallback" };
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) return { brief: fallback, model: "deterministic-fallback" };
    return { brief: content, model };
  } catch {
    return { brief: fallback, model: "deterministic-fallback" };
  }
}

async function dispatchScoutWebhook(
  webhookUrl: string,
  brief: string,
  passed: ScoutPoolItem[],
  rejectedCount: number
): Promise<{ dispatched: boolean; error: string | null }> {
  if (!validateWebhookUrl(webhookUrl)) {
    return {
      dispatched: false,
      error: "Webhook URL rejected: only https://discord.com/api/webhooks/... or https://api.telegram.org/bot... URLs are permitted.",
    };
  }

  const lines = [
    `**TailGuard Autonomous Scout Brief**`,
    brief,
    passed.length > 0
      ? `Passed (${passed.length}): ` +
        passed
          .slice(0, 3)
          .map((p) => `${p.tokenSymbol} (${fmtUsd(p.reserveUsd)} liq, ${p.mintAddress.slice(0, 8)}...)`)
          .join(" | ")
      : `Passed: 0 | Auto-Blocked: ${rejectedCount}`,
  ];
  const text = lines.join("\n").slice(0, 1900);

  try {
    const parsed = new URL(webhookUrl);
    if (parsed.hostname.toLowerCase() === "api.telegram.org") {
      const chatId = parsed.searchParams.get("chat_id");
      const endpoint = `${parsed.origin}${parsed.pathname}`;
      const body = chatId ? { chat_id: chatId, text } : { text };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        return { dispatched: false, error: `Telegram webhook HTTP ${res.status}` };
      }
      return { dispatched: true, error: null };
    }

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return { dispatched: false, error: `Discord webhook HTTP ${res.status}` };
    }
    return { dispatched: true, error: null };
  } catch (err) {
    return {
      dispatched: false,
      error: err instanceof Error ? err.message : "Webhook delivery failed",
    };
  }
}

export function getScoutHistory(): ScoutRunResult[] {
  return [...scoutHistory];
}

export async function runAutonomousScout(
  policyInput?: Partial<ScoutPolicy> & { locale?: LocaleCode }
): Promise<ScoutRunResult> {
  const locale: LocaleCode = policyInput?.locale ?? "en";
  const mode: ScoutMode =
    policyInput?.mode === "trending" || policyInput?.mode === "high_volume"
      ? policyInput.mode
      : "new_pools";

  const policy: ScoutPolicy = {
    mode,
    minLiquidityUsd:
      typeof policyInput?.minLiquidityUsd === "number" && policyInput.minLiquidityUsd >= 1000
        ? policyInput.minLiquidityUsd
        : DEFAULT_SCOUT_POLICY.minLiquidityUsd,
    requireMintRevoked:
      typeof policyInput?.requireMintRevoked === "boolean"
        ? policyInput.requireMintRevoked
        : DEFAULT_SCOUT_POLICY.requireMintRevoked,
    requireFreezeRevoked:
      typeof policyInput?.requireFreezeRevoked === "boolean"
        ? policyInput.requireFreezeRevoked
        : DEFAULT_SCOUT_POLICY.requireFreezeRevoked,
    maxFdvToLiquidity:
      typeof policyInput?.maxFdvToLiquidity === "number" && policyInput.maxFdvToLiquidity > 0
        ? policyInput.maxFdvToLiquidity
        : DEFAULT_SCOUT_POLICY.maxFdvToLiquidity,
    minBuySellRatio:
      typeof policyInput?.minBuySellRatio === "number" && policyInput.minBuySellRatio >= 0
        ? policyInput.minBuySellRatio
        : DEFAULT_SCOUT_POLICY.minBuySellRatio,
    maxPoolsToInspect:
      typeof policyInput?.maxPoolsToInspect === "number"
        ? Math.max(3, Math.min(15, Math.round(policyInput.maxPoolsToInspect)))
        : DEFAULT_SCOUT_POLICY.maxPoolsToInspect,
    webhookUrl:
      typeof policyInput?.webhookUrl === "string" && policyInput.webhookUrl.trim()
        ? policyInput.webhookUrl.trim()
        : undefined,
  };

  const { pools, sources: cgSources } = await fetchMegafilterPools(policy);
  const mints = pools.map((p) => p.mintAddress);
  const { byMint, source: rpcSource } = await fetchBatchMintSecurity(mints);

  const rawSources: EvidenceSource[] = [...cgSources, rpcSource];
  const { numberedSources } = assignCitationIds(rawSources);
  const allCitationIds = numberedSources.map((s) => s.id);

  const passed: ScoutPoolItem[] = [];
  const rejected: ScoutPoolItem[] = [];

  for (const pool of pools) {
    const sec = byMint.get(pool.mintAddress);
    const evaluated = evaluateScoutCandidate(pool, sec, policy, allCitationIds);
    if (evaluated.decision === "PASS") passed.push(evaluated);
    else rejected.push(evaluated);
  }

  const { brief, model } = await generateScoutBrief(
    policy,
    passed,
    rejected,
    numberedSources,
    locale
  );

  let webhookDispatched = false;
  let webhookError: string | null = null;
  if (policy.webhookUrl) {
    const hookRes = await dispatchScoutWebhook(
      policy.webhookUrl,
      brief,
      passed,
      rejected.length
    );
    webhookDispatched = hookRes.dispatched;
    webhookError = hookRes.error;
  }

  const run: ScoutRunResult = {
    runId: `scout_${Date.now().toString(36)}`,
    ranAt: new Date().toISOString(),
    policy: {
      ...policy,
      // Do not echo raw webhook secret token back in history/UI
      webhookUrl: policy.webhookUrl ? "[configured]" : undefined,
    },
    scannedCount: pools.length,
    passed,
    rejected,
    brief,
    briefModel: model,
    webhookDispatched,
    webhookError,
    sources: numberedSources,
  };

  scoutHistory.unshift(run);
  if (scoutHistory.length > MAX_SCOUT_HISTORY) {
    scoutHistory.length = MAX_SCOUT_HISTORY;
  }

  return run;
}
