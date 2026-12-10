import { fetchBatchSolanaTokenPrices } from "./coingecko";
import { assignCitationIds, buildTokenDossier } from "./dossier";
import { fetchJupiterQuote } from "./jupiter";
import type {
  EvidenceSource,
  GuardDecision,
  GuardReason,
  JupiterQuoteSummary,
  SwapGuardResult,
  TokenDossier,
} from "./types";

export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export interface DecideSwapGuardInput {
  dossier: TokenDossier;
  coingeckoPriceUsd: number | null;
  effectiveQuotePriceUsd: number | null;
  priceGapPct: number | null;
  jupiterQuote: JupiterQuoteSummary | null;
  maxPriceGapPct: number;
  minSafetyScore: number;
  sourceIds: {
    mint: string[];
    market: string[];
    jupiter: string[];
  };
}

export function decideSwapGuard(input: DecideSwapGuardInput): {
  decision: GuardDecision;
  summary: string;
  reasons: GuardReason[];
} {
  const {
    dossier,
    coingeckoPriceUsd,
    effectiveQuotePriceUsd,
    priceGapPct,
    jupiterQuote,
    maxPriceGapPct,
    minSafetyScore,
    sourceIds,
  } = input;

  const reasons: GuardReason[] = [];
  let hasBlock = false;
  let hasWarn = false;

  // 1. On-chain authority checks
  if (dossier.onchainSecurity.freezeAuthorityRevoked === false) {
    hasBlock = true;
    reasons.push({
      severity: "HIGH",
      code: "ACTIVE_FREEZE_AUTHORITY",
      title: "Freeze Authority Active: Honeypot Block",
      detail: `Token freeze authority (${dossier.onchainSecurity.freezeAuthority ?? "active"}) can freeze buyer accounts after swap.`,
      citationIds: sourceIds.mint,
    });
  }

  if (dossier.onchainSecurity.mintAuthorityRevoked === false) {
    hasWarn = true;
    reasons.push({
      severity: "MEDIUM",
      code: "ACTIVE_MINT_AUTHORITY",
      title: "Mint Authority Active",
      detail: "Token supply can still be inflated by the mint authority.",
      citationIds: sourceIds.mint,
    });
  }

  const exts = dossier.onchainSecurity.extensions;
  if (exts) {
    if (exts.permanentDelegate) {
      hasBlock = true;
      reasons.push({
        severity: "HIGH",
        code: "TOKEN2022_PERMANENT_DELEGATE",
        title: "Token-2022 Permanent Delegate Active: Hard Block",
        detail: `Permanent delegate (${exts.permanentDelegate}) can seize or burn user tokens after purchase.`,
        citationIds: sourceIds.mint,
      });
    }
    if (exts.nonTransferable) {
      hasBlock = true;
      reasons.push({
        severity: "HIGH",
        code: "TOKEN2022_NON_TRANSFERABLE",
        title: "Token-2022 Non-Transferable: Hard Block",
        detail: "Tokens cannot be sold or transferred after purchase.",
        citationIds: sourceIds.mint,
      });
    }
    if (exts.transferFeeBps !== null && exts.transferFeeBps >= 1000) {
      hasBlock = true;
      reasons.push({
        severity: "HIGH",
        code: "TOKEN2022_EXTREME_TRANSFER_FEE",
        title: `Token-2022 Transfer Tax ${(exts.transferFeeBps / 100).toFixed(2)}%: Hard Block`,
        detail: `Transfer fee exceeds 10% (${exts.transferFeeBps} bps).`,
        citationIds: sourceIds.mint,
      });
    }
    if (exts.transferHookProgram) {
      hasWarn = true;
      reasons.push({
        severity: "MEDIUM",
        code: "TOKEN2022_TRANSFER_HOOK",
        title: "Token-2022 Custom Transfer Hook Detected",
        detail: `Transfer hook program ${exts.transferHookProgram} runs arbitrary logic on every transfer.`,
        citationIds: sourceIds.mint,
      });
    }
  }

  // 2. Overall safety score & liquidity checks
  if (dossier.risk.score < minSafetyScore) {
    hasBlock = true;
    reasons.push({
      severity: "HIGH",
      code: "SAFETY_SCORE_BELOW_THRESHOLD",
      title: `Safety Score ${dossier.risk.score}/100 Below Policy Floor (${minSafetyScore})`,
      detail: `${dossier.risk.summaryLabel}. Triggered ${dossier.risk.flags.filter((f) => f.severity === "HIGH").length} HIGH severity flag(s).`,
      citationIds: sourceIds.market,
    });
  } else if (dossier.risk.score < 70) {
    hasWarn = true;
    reasons.push({
      severity: "MEDIUM",
      code: "MODERATE_RISK_SCORE",
      title: `Moderate Safety Score (${dossier.risk.score}/100)`,
      detail: dossier.risk.summaryLabel,
      citationIds: sourceIds.market,
    });
  }

  if (dossier.market.totalReserveUsd !== null && dossier.market.totalReserveUsd < 25_000) {
    hasBlock = true;
    reasons.push({
      severity: "HIGH",
      code: "CRITICAL_LOW_LIQUIDITY",
      title: "Critically Thin DEX Liquidity (< $25K)",
      detail: `Observed DEX liquidity is $${dossier.market.totalReserveUsd.toLocaleString()}, exposing swaps to severe slippage or rug pulls.`,
      citationIds: sourceIds.market,
    });
  }

  // 3. Jupiter vs CoinGecko Price Gap Check
  if (!jupiterQuote) {
    hasWarn = true;
    reasons.push({
      severity: "MEDIUM",
      code: "JUPITER_QUOTE_UNAVAILABLE",
      title: "Jupiter Route Quote Unavailable",
      detail: "Could not obtain a live Jupiter swap quote to verify execution spread against CoinGecko spot price.",
      citationIds: sourceIds.jupiter,
    });
  } else {
    if (priceGapPct !== null && priceGapPct > maxPriceGapPct) {
      hasBlock = true;
      reasons.push({
        severity: "HIGH",
        code: "PRICE_GAP_EXCEEDED",
        title: `Execution Spread ${priceGapPct.toFixed(2)}% Exceeds ${maxPriceGapPct}% Guardrail`,
        detail: `Jupiter effective execution price ($${effectiveQuotePriceUsd?.toPrecision(5) ?? "N/A"}) is ${priceGapPct.toFixed(2)}% worse than CoinGecko spot price ($${coingeckoPriceUsd?.toPrecision(5) ?? "N/A"}).`,
        citationIds: [...sourceIds.market, ...sourceIds.jupiter],
      });
    } else if (priceGapPct !== null && priceGapPct > 2) {
      hasWarn = true;
      reasons.push({
        severity: "MEDIUM",
        code: "ELEVATED_PRICE_GAP",
        title: `Elevated CoinGecko-vs-Jupiter Spread (${priceGapPct.toFixed(2)}%)`,
        detail: `Execution quote differs from CoinGecko reference price by ${priceGapPct.toFixed(2)}% (> 2% caution threshold).`,
        citationIds: [...sourceIds.market, ...sourceIds.jupiter],
      });
    }

    if (jupiterQuote.priceImpactPct !== null && jupiterQuote.priceImpactPct > 10) {
      hasBlock = true;
      reasons.push({
        severity: "HIGH",
        code: "EXTREME_PRICE_IMPACT",
        title: `Extreme Swap Price Impact (${jupiterQuote.priceImpactPct.toFixed(2)}%)`,
        detail: "Order size causes > 10% price impact in the available Jupiter route.",
        citationIds: sourceIds.jupiter,
      });
    } else if (jupiterQuote.priceImpactPct !== null && jupiterQuote.priceImpactPct > 3) {
      hasWarn = true;
      reasons.push({
        severity: "MEDIUM",
        code: "HIGH_PRICE_IMPACT",
        title: `Elevated Price Impact (${jupiterQuote.priceImpactPct.toFixed(2)}%)`,
        detail: "Swap size causes > 3% price impact on route.",
        citationIds: sourceIds.jupiter,
      });
    }
  }

  const decision: GuardDecision = hasBlock ? "BLOCK" : hasWarn ? "WARN" : "ALLOW";

  if (reasons.length === 0) {
    reasons.push({
      severity: "INFO",
      code: "ALL_CHECKS_PASSED",
      title: "All Pre-Trade Guardrails Passed",
      detail: `Mint & Freeze authorities revoked, safety score ${dossier.risk.score}/100, and Jupiter quote matches CoinGecko benchmark within ${priceGapPct !== null ? `${priceGapPct.toFixed(2)}%` : "policy"}.`,
      citationIds: [...sourceIds.mint, ...sourceIds.market, ...sourceIds.jupiter],
    });
  }

  const sym = dossier.token.symbol || "Token";
  const summary =
    decision === "BLOCK"
      ? `BLOCKED swap into ${sym}: ${reasons.find((r) => r.severity === "HIGH")?.title ?? "policy violation"}.`
      : decision === "WARN"
        ? `CAUTION on swap into ${sym}: ${reasons.find((r) => r.severity === "MEDIUM")?.title ?? "moderate risk signals"}.`
        : `ALLOWED swap into ${sym}: Verified safe on-chain authorities & tight CoinGecko-vs-Jupiter execution spread.`;

  return { decision, summary, reasons };
}

export async function evaluateSwapGuard(params: {
  inputMint?: string;
  outputMint: string;
  inputAmountUi: number;
  slippageBps?: number;
  maxPriceGapPct?: number;
  minSafetyScore?: number;
}): Promise<SwapGuardResult> {
  const inputMint = params.inputMint?.trim() || WSOL_MINT;
  const outputMint = params.outputMint.trim();
  const inputAmountUi =
    Number.isFinite(params.inputAmountUi) && params.inputAmountUi > 0
      ? params.inputAmountUi
      : 0.5;
  const slippageBps = params.slippageBps ?? 100;
  const maxPriceGapPct = params.maxPriceGapPct ?? 5;
  const minSafetyScore = params.minSafetyScore ?? 40;

  const isUsdcInput = inputMint === USDC_MINT;
  const inputDecimals = isUsdcInput ? 6 : 9;
  const inputSymbol = isUsdcInput ? "USDC" : "SOL";
  const amountRaw = Math.max(1, Math.round(inputAmountUi * Math.pow(10, inputDecimals))).toString();

  // Fetch dossier first (or in parallel with input price) so we know output token decimals for Jupiter UI conversion
  const [dossier, inputPriceRes] = await Promise.all([
    buildTokenDossier(outputMint),
    fetchBatchSolanaTokenPrices([inputMint]),
  ]);

  const quoteRes = await fetchJupiterQuote({
    inputMint,
    outputMint: dossier.token.mintAddress,
    amountRaw,
    slippageBps,
    outputDecimals: dossier.token.decimals,
  });

  const inputPriceUsd =
    inputPriceRes.prices.get(inputMint) ?? (isUsdcInput ? 1 : null);
  const inputValueUsd =
    inputPriceUsd !== null ? Number((inputAmountUi * inputPriceUsd).toFixed(4)) : null;

  const coingeckoPriceUsd = dossier.market.priceUsd;
  const outAmountUi = quoteRes.quote?.outAmountUi ?? null;
  const effectiveQuotePriceUsd =
    inputValueUsd !== null && outAmountUi !== null && outAmountUi > 0
      ? inputValueUsd / outAmountUi
      : null;

  // Positive gap = user pays MORE per token on Jupiter than CoinGecko spot price
  const priceGapPct =
    coingeckoPriceUsd !== null &&
    coingeckoPriceUsd > 0 &&
    effectiveQuotePriceUsd !== null
      ? Number(
          (((effectiveQuotePriceUsd - coingeckoPriceUsd) / coingeckoPriceUsd) * 100).toFixed(2)
        )
      : null;

  // Merge dossier sources + input price source + jupiter quote source with clean S1..Sn IDs
  const rawCombinedSources: EvidenceSource[] = [
    ...dossier.sources.map((s) => ({ ...s, id: `dossier_${s.id}` })),
    ...inputPriceRes.sources,
    quoteRes.source,
  ];
  const { numberedSources, idMap } = assignCitationIds(rawCombinedSources);

  const findMappedIds = (matcher: (s: EvidenceSource) => boolean): string[] => {
    const matched = rawCombinedSources
      .filter(matcher)
      .map((s) => idMap.get(s.id) ?? s.id);
    return matched.length > 0 ? matched : [numberedSources[0]?.id ?? "S1"];
  };

  const mintIds = findMappedIds((s) => s.endpoint.includes("getAccountInfo"));
  const marketIds = findMappedIds(
    (s) => s.endpoint.includes("/tokens/") && !s.endpoint.includes("/info") && !s.endpoint.includes("/ohlcv")
  );
  const jupiterIds = findMappedIds((s) => s.provider === "Jupiter Swap API");

  const { decision, summary, reasons } = decideSwapGuard({
    dossier,
    coingeckoPriceUsd,
    effectiveQuotePriceUsd,
    priceGapPct,
    jupiterQuote: quoteRes.quote,
    maxPriceGapPct,
    minSafetyScore,
    sourceIds: {
      mint: mintIds,
      market: marketIds,
      jupiter: jupiterIds,
    },
  });

  return {
    decision,
    summary,
    inputMint,
    inputSymbol,
    inputAmountUi,
    inputPriceUsd,
    inputValueUsd,
    outputMint: dossier.token.mintAddress,
    outputSymbol: dossier.token.symbol || "TOKEN",
    outputName: dossier.token.name || dossier.token.symbol || "Unknown Token",
    coingeckoPriceUsd,
    effectiveQuotePriceUsd,
    priceGapPct,
    jupiterQuote: quoteRes.quote,
    dossier,
    reasons,
    sources: numberedSources,
    evaluatedAt: new Date().toISOString(),
  };
}
