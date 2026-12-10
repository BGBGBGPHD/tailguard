import { isExcludedHolderLabel } from "./coingecko";
import type {
  EvidenceSource,
  LabeledHolder,
  MarketData,
  OnchainSecurity,
  RiskAssessment,
  RiskFlag,
  TokenIdentity,
  TrafficLight,
} from "./types";

interface EvaluateRiskInput {
  token: TokenIdentity;
  market: MarketData;
  onchainSecurity: OnchainSecurity;
  sources: EvidenceSource[];
}

function findSourceIds(sources: EvidenceSource[], prefixes: string[]): string[] {
  const matched = sources
    .filter((s) => prefixes.some((prefix) => s.id.startsWith(prefix) || s.endpoint.includes(prefix)))
    .map((s) => s.id);
  return matched.length > 0 ? matched : sources.slice(0, 1).map((s) => s.id);
}

function formatUsdCompact(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export function computeAdjustedConcentration(
  cgTopHolders: LabeledHolder[],
  knownPoolAddresses: string[]
): {
  adjustedTop10Pct: number | null;
  largestNonExcludedPct: number | null;
  excludedLabels: string[];
} {
  if (!cgTopHolders || cgTopHolders.length === 0) {
    return {
      adjustedTop10Pct: null,
      largestNonExcludedPct: null,
      excludedLabels: [],
    };
  }

  const excludedLabels: string[] = [];
  const nonExcluded: LabeledHolder[] = [];

  for (const holder of cgTopHolders) {
    const excluded =
      holder.isExcludedEntity ||
      isExcludedHolderLabel(holder.label, holder.address, knownPoolAddresses);

    if (excluded) {
      excludedLabels.push(
        holder.label?.trim() || `DEX Pool (${holder.address.slice(0, 6)}...)`
      );
    } else {
      nonExcluded.push(holder);
    }
  }

  const top10NonExcluded = nonExcluded.slice(0, 10);
  const validPcts = top10NonExcluded
    .map((h) => h.percentage)
    .filter((p): p is number => p !== null && Number.isFinite(p));

  if (validPcts.length === 0) {
    return {
      adjustedTop10Pct: 0,
      largestNonExcludedPct: 0,
      excludedLabels,
    };
  }

  const sumPct = validPcts.reduce((acc, p) => acc + p, 0);
  const adjustedTop10Pct = Number(Math.min(100, sumPct).toFixed(2));
  const largestNonExcludedPct = Number(Math.max(...validPcts).toFixed(2));

  return {
    adjustedTop10Pct,
    largestNonExcludedPct,
    excludedLabels,
  };
}

export function evaluateTokenRisk(input: EvaluateRiskInput): RiskAssessment {
  const { token, market, onchainSecurity, sources } = input;
  let score = 100;
  const flags: RiskFlag[] = [];

  const mintCitations = findSourceIds(sources, ["rpc_mint", "getAccountInfo"]);
  const holderCitations = findSourceIds(sources, [
    "cg_holders",
    "rpc_holders",
    "getTokenLargestAccounts",
  ]);
  const marketCitations = findSourceIds(sources, ["cg_token", "cg_info"]);
  const tradeCitations = findSourceIds(sources, ["cg_trades"]);

  // 1. Mint & Freeze Authority Checks (Solana RPC)
  if (onchainSecurity.isValidMintAccount) {
    if (onchainSecurity.mintAuthorityRevoked === false) {
      score -= 30;
      flags.push({
        id: "active_mint_authority",
        severity: "HIGH",
        title: "Mint Authority is Still Active",
        detail: `Authority ${onchainSecurity.mintAuthority ?? "unknown"} can mint unlimited new tokens and dilute holders.`,
        citationIds: mintCitations,
      });
    } else if (onchainSecurity.mintAuthorityRevoked === true) {
      flags.push({
        id: "revoked_mint_authority",
        severity: "INFO",
        title: "Mint Authority Revoked",
        detail: "Supply cannot be arbitrarily inflated via mintAuthority.",
        citationIds: mintCitations,
      });
    }

    if (onchainSecurity.freezeAuthorityRevoked === false) {
      score -= 30;
      flags.push({
        id: "active_freeze_authority",
        severity: "HIGH",
        title: "Freeze Authority is Still Active (Honeypot Risk)",
        detail: `Authority ${onchainSecurity.freezeAuthority ?? "unknown"} can freeze token accounts and block selling.`,
        citationIds: mintCitations,
      });
    } else if (onchainSecurity.freezeAuthorityRevoked === true) {
      flags.push({
        id: "revoked_freeze_authority",
        severity: "INFO",
        title: "Freeze Authority Revoked",
        detail: "Token accounts cannot be frozen by an admin authority.",
        citationIds: mintCitations,
      });
    }

    // Token-2022 Dangerous Extensions
    const exts = onchainSecurity.extensions;
    if (exts) {
      if (exts.permanentDelegate) {
        score -= 35;
        flags.push({
          id: "token2022_permanent_delegate",
          severity: "HIGH",
          title: "Token-2022 Permanent Delegate Active",
          detail: `Delegate ${exts.permanentDelegate} can transfer or burn tokens from any holder wallet without signature.`,
          citationIds: mintCitations,
        });
      }
      if (exts.nonTransferable) {
        score -= 35;
        flags.push({
          id: "token2022_non_transferable",
          severity: "HIGH",
          title: "Token-2022 Non-Transferable (Soulbound)",
          detail: "Token-2022 nonTransferable extension prevents holders from selling or transferring tokens.",
          citationIds: mintCitations,
        });
      }
      if (exts.transferFeeBps !== null && exts.transferFeeBps >= 1000) {
        score -= 30;
        flags.push({
          id: "token2022_extreme_transfer_fee",
          severity: "HIGH",
          title: `Extreme Token-2022 Transfer Tax (${(exts.transferFeeBps / 100).toFixed(2)}%)`,
          detail: `TransferFeeConfig charges ${(exts.transferFeeBps / 100).toFixed(2)}% on transfers (>= 10% threshold).`,
          citationIds: mintCitations,
        });
      } else if (exts.transferFeeBps !== null && exts.transferFeeBps >= 200) {
        score -= 12;
        flags.push({
          id: "token2022_elevated_transfer_fee",
          severity: "MEDIUM",
          title: `Token-2022 Transfer Fee (${(exts.transferFeeBps / 100).toFixed(2)}%)`,
          detail: `TransferFeeConfig charges ${(exts.transferFeeBps / 100).toFixed(2)}% on transfers (>= 2% threshold).`,
          citationIds: mintCitations,
        });
      }
      if (exts.transferHookProgram) {
        score -= 15;
        flags.push({
          id: "token2022_transfer_hook",
          severity: "MEDIUM",
          title: "Token-2022 Custom Transfer Hook Program",
          detail: `Custom program ${exts.transferHookProgram} executes on every token transfer.`,
          citationIds: mintCitations,
        });
      }
    }
  } else {
    score -= 25;
    flags.push({
      id: "unverified_mint_account",
      severity: "MEDIUM",
      title: "Mint Account Could Not Be Verified On-Chain",
      detail: "Solana Mainnet RPC did not confirm a standard SPL Token or Token-2022 mint layout.",
      citationIds: mintCitations,
    });
  }

  // 2. Holder Concentration Checks (Adjusted for LP/Exchange/Burn entities when available)
  const hasAdjusted =
    onchainSecurity.adjustedTop10ConcentrationPct !== null &&
    onchainSecurity.adjustedTop10ConcentrationPct !== undefined;

  const effectiveTop10 = hasAdjusted
    ? onchainSecurity.adjustedTop10ConcentrationPct!
    : onchainSecurity.top10ConcentrationPct;

  const knownPools = market.topPools.map((p) => p.address).filter(Boolean);
  const cgSummary =
    onchainSecurity.cgTopHolders && onchainSecurity.cgTopHolders.length > 0
      ? computeAdjustedConcentration(onchainSecurity.cgTopHolders, knownPools)
      : null;

  const effectiveLargest =
    cgSummary?.largestNonExcludedPct !== null && cgSummary?.largestNonExcludedPct !== undefined
      ? cgSummary.largestNonExcludedPct
      : onchainSecurity.largestHolderPct;

  const excludedLabels =
    onchainSecurity.excludedHolderLabels && onchainSecurity.excludedHolderLabels.length > 0
      ? onchainSecurity.excludedHolderLabels
      : (cgSummary?.excludedLabels ?? []);

  if (excludedLabels.length > 0) {
    flags.push({
      id: "lp_entities_excluded",
      severity: "INFO",
      title: `Excluded ${excludedLabels.length} LP / Exchange / Burn Wallet(s)`,
      detail: `Concentration adjusted to exclude non-whale entities (${excludedLabels.slice(0, 3).join(", ")}${excludedLabels.length > 3 ? ", ..." : ""}).`,
      citationIds: holderCitations,
    });
  }

  if (effectiveTop10 !== null && effectiveTop10 !== undefined) {
    const labelSuffix = hasAdjusted ? " (LP-adjusted)" : "";
    if (effectiveTop10 >= 50) {
      score -= 20;
      flags.push({
        id: "extreme_top10_concentration",
        severity: "HIGH",
        title: `Extreme Top-10 Holder Concentration${labelSuffix}`,
        detail: `Top 10 non-LP accounts control ${effectiveTop10}% of total supply (>= 50% threshold).`,
        citationIds: holderCitations,
      });
    } else if (effectiveTop10 >= 30) {
      score -= 10;
      flags.push({
        id: "elevated_top10_concentration",
        severity: "MEDIUM",
        title: `Elevated Top-10 Holder Concentration${labelSuffix}`,
        detail: `Top 10 non-LP accounts control ${effectiveTop10}% of total supply (>= 30% threshold).`,
        citationIds: holderCitations,
      });
    }
  }

  if (effectiveLargest !== null && effectiveLargest !== undefined && effectiveLargest >= 20) {
    score -= 10;
    flags.push({
      id: "single_whale_concentration",
      severity: "MEDIUM",
      title: "Single Large Wallet Dominance",
      detail: `Largest single non-LP wallet holds ${effectiveLargest}% of total supply (>= 20% threshold).`,
      citationIds: holderCitations,
    });
  }

  // 3. DEX Pool Liquidity & FDV Checks (CoinGecko API)
  if (market.totalReserveUsd !== null) {
    if (market.totalReserveUsd < 25_000) {
      score -= 25;
      flags.push({
        id: "critical_low_liquidity",
        severity: "HIGH",
        title: "Critically Thin DEX Liquidity",
        detail: `Total observed DEX reserve is ${formatUsdCompact(market.totalReserveUsd)} (< $25K), causing severe slippage & rug exposure.`,
        citationIds: marketCitations,
      });
    } else if (market.totalReserveUsd < 100_000) {
      score -= 12;
      flags.push({
        id: "moderate_low_liquidity",
        severity: "MEDIUM",
        title: "Shallow DEX Pool Depth",
        detail: `Total observed DEX reserve is ${formatUsdCompact(market.totalReserveUsd)} (< $100K).`,
        citationIds: marketCitations,
      });
    } else {
      flags.push({
        id: "healthy_liquidity",
        severity: "INFO",
        title: "Substantial DEX Pool Liquidity",
        detail: `Observed DEX reserve is ${formatUsdCompact(market.totalReserveUsd)} (>= $100K).`,
        citationIds: marketCitations,
      });
    }

    if (market.fdvUsd !== null && market.totalReserveUsd > 0) {
      const fdvToLiq = market.fdvUsd / market.totalReserveUsd;
      if (fdvToLiq > 50) {
        score -= 15;
        flags.push({
          id: "extreme_fdv_liquidity_mismatch",
          severity: "HIGH",
          title: "Extreme FDV-to-Liquidity Ratio",
          detail: `FDV (${formatUsdCompact(market.fdvUsd)}) is ${fdvToLiq.toFixed(1)}x DEX liquidity (> 50x threshold).`,
          citationIds: marketCitations,
        });
      } else if (fdvToLiq > 20) {
        score -= 8;
        flags.push({
          id: "elevated_fdv_liquidity_mismatch",
          severity: "MEDIUM",
          title: "High FDV-to-Liquidity Ratio",
          detail: `FDV (${formatUsdCompact(market.fdvUsd)}) is ${fdvToLiq.toFixed(1)}x DEX liquidity (> 20x threshold).`,
          citationIds: marketCitations,
        });
      }
    }
  } else {
    score -= 15;
    flags.push({
      id: "missing_liquidity_data",
      severity: "MEDIUM",
      title: "DEX Liquidity Data Not Indexed",
      detail: "CoinGecko Onchain API did not return active DEX liquidity reserves for this token.",
      citationIds: marketCitations,
    });
  }

  // 4. Volatility, Order Flow & Recent Trades Checks (CoinGecko API)
  if (market.priceChange24hPct !== null && market.priceChange24hPct <= -35) {
    score -= 10;
    flags.push({
      id: "severe_24h_drawdown",
      severity: "MEDIUM",
      title: "Severe 24h Price Drawdown",
      detail: `Token price dropped ${market.priceChange24hPct.toFixed(1)}% over the last 24 hours.`,
      citationIds: marketCitations,
    });
  }

  const totalTx24h = (market.buys24h ?? 0) + (market.sells24h ?? 0);
  if (totalTx24h >= 20 && market.buySellRatio24h !== null && market.buySellRatio24h < 0.5) {
    score -= 8;
    flags.push({
      id: "heavy_sell_pressure",
      severity: "MEDIUM",
      title: "Heavy 24h Sell Pressure",
      detail: `24h Buy/Sell transaction ratio is ${market.buySellRatio24h} (${market.buys24h} buys vs ${market.sells24h} sells).`,
      citationIds: marketCitations,
    });
  }

  if (market.recentTrades) {
    const rt = market.recentTrades;
    if (rt.recentTradeCount >= 10 && rt.uniqueTraders <= 3) {
      score -= 10;
      flags.push({
        id: "low_trader_diversity",
        severity: "MEDIUM",
        title: "Low Recent Trader Diversity (Wash-Trading Risk)",
        detail: `${rt.recentTradeCount} recent DEX trades came from only ${rt.uniqueTraders} unique wallet(s).`,
        citationIds: tradeCitations,
      });
    }
    if (rt.sellVolumeUsd >= 25_000 && rt.sellVolumeUsd > rt.buyVolumeUsd * 3) {
      score -= 8;
      flags.push({
        id: "heavy_recent_dump_flow",
        severity: "MEDIUM",
        title: "Heavy Recent Sell Flow in Top Pool",
        detail: `Recent sell volume (${formatUsdCompact(rt.sellVolumeUsd)}) exceeds 3x buy volume (${formatUsdCompact(rt.buyVolumeUsd)}).`,
        citationIds: tradeCitations,
      });
    }
  }

  // 5. Metadata & Social Completeness
  const hasAnySocial =
    token.websites.length > 0 ||
    Boolean(token.twitterHandle) ||
    Boolean(token.telegramHandle) ||
    Boolean(token.discordUrl);
  if (!hasAnySocial || (token.gtScore !== null && token.gtScore < 40)) {
    score -= 5;
    flags.push({
      id: "weak_metadata_or_score",
      severity: "LOW",
      title: !hasAnySocial ? "Missing Project Socials / Website" : "Low GeckoTerminal Score",
      detail: !hasAnySocial
        ? "No official website or social handles indexed in CoinGecko token info."
        : `GeckoTerminal quality score is ${token.gtScore?.toFixed(1) ?? "N/A"} (< 40).`,
      citationIds: marketCitations,
    });
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const trafficLight: TrafficLight =
    clampedScore >= 70 ? "GREEN" : clampedScore >= 40 ? "YELLOW" : "RED";

  const summaryLabel =
    trafficLight === "GREEN"
      ? "Lower On-Chain Risk Profile"
      : trafficLight === "YELLOW"
        ? "Moderate Risk: Verify Before Interacting"
        : "High Risk / Red Flags Detected";

  const severityRank: Record<RiskFlag["severity"], number> = {
    HIGH: 0,
    MEDIUM: 1,
    LOW: 2,
    INFO: 3,
  };
  flags.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  return {
    score: clampedScore,
    trafficLight,
    summaryLabel,
    flags,
  };
}
