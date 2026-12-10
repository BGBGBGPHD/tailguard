import {
  SUPPORTED_LOCALES,
  getDictionary,
  localizeMoveSectionTitle,
  localizeRiskFlag,
  localizeTrafficLightSummary,
  type LocaleCode,
} from "./i18n";
import type {
  GroundedMemo,
  MemoSection,
  MemoVerdict,
  MemoVerification,
  TokenDossier,
} from "./types";

const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_TIMEOUT_MS = 20_000;

function collectNumbersFromValue(value: unknown, out: number[], depth = 0): void {
  if (depth > 6) return;
  if (typeof value === "number" && Number.isFinite(value)) {
    out.push(value);
    return;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) out.push(parsed);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNumbersFromValue(item, out, depth + 1);
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const val of Object.values(value)) {
      collectNumbersFromValue(val, out, depth + 1);
    }
  }
}

function buildVerifiedNumberCorpus(dossier: TokenDossier): number[] {
  const nums: number[] = [];

  collectNumbersFromValue(dossier.market, nums);
  collectNumbersFromValue(dossier.onchainSecurity.top10ConcentrationPct, nums);
  collectNumbersFromValue(dossier.onchainSecurity.adjustedTop10ConcentrationPct, nums);
  collectNumbersFromValue(dossier.onchainSecurity.largestHolderPct, nums);
  collectNumbersFromValue(dossier.onchainSecurity.totalSupplyUi, nums);
  collectNumbersFromValue(dossier.onchainSecurity.cgTopHolders, nums);
  collectNumbersFromValue(dossier.categoryComparables, nums);

  if (
    dossier.market.fdvUsd !== null &&
    dossier.market.totalReserveUsd !== null &&
    dossier.market.totalReserveUsd > 0
  ) {
    nums.push(dossier.market.fdvUsd / dossier.market.totalReserveUsd);
  }

  if (dossier.market.recentTrades) {
    nums.push(Math.abs(dossier.market.recentTrades.netFlowUsd));
  }

  // Include explicit USD/percentage policy thresholds reported in deterministic risk flags
  for (const flag of dossier.risk.flags) {
    const flagText = `${flag.title} ${flag.detail}`;
    for (const pctMatch of flagText.matchAll(/[+-]?\d+(?:\.\d+)?%/g)) {
      const val = Number(pctMatch[0].slice(0, -1));
      if (Number.isFinite(val)) nums.push(val);
    }
    for (const usdMatch of flagText.matchAll(/\$\d[\d,]*(?:\.\d+)?(?:\s*[KMB])?/gi)) {
      const val = parseCompactUsd(usdMatch[0]);
      if (val !== null) nums.push(val);
    }
  }

  for (const source of dossier.sources) {
    if (source.rawSnippet !== undefined) {
      collectNumbersFromValue(source.rawSnippet, nums);
    }
  }

  return nums;
}

function parseCompactUsd(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "").toUpperCase();
  let multiplier = 1;
  let numStr = cleaned;
  if (cleaned.endsWith("B")) {
    multiplier = 1_000_000_000;
    numStr = cleaned.slice(0, -1);
  } else if (cleaned.endsWith("M")) {
    multiplier = 1_000_000;
    numStr = cleaned.slice(0, -1);
  } else if (cleaned.endsWith("K")) {
    multiplier = 1_000;
    numStr = cleaned.slice(0, -1);
  } else if (cleaned.endsWith("亿")) {
    multiplier = 100_000_000;
    numStr = cleaned.slice(0, -1);
  } else if (cleaned.endsWith("万")) {
    multiplier = 10_000;
    numStr = cleaned.slice(0, -1);
  }
  const base = Number(numStr);
  return Number.isFinite(base) ? base * multiplier : null;
}

function matchesCorpus(claimed: number, corpus: number[], isPct: boolean): boolean {
  for (const ref of corpus) {
    if (claimed === 0 && ref === 0) return true;
    const effectiveRef = isPct ? ref : Math.abs(ref);
    const absDiff = Math.abs(claimed - effectiveRef);
    if (isPct && absDiff <= 0.5) return true;
    const denom = Math.max(Math.abs(effectiveRef), Math.abs(claimed), 1e-12);
    if (absDiff / denom <= 0.05) return true;
  }
  return false;
}

export function verifyGroundedMemo(
  memo: Pick<
    GroundedMemo,
    "verdict" | "headline" | "executiveSummary" | "sections" | "actionableGuardrail"
  >,
  dossier: TokenDossier
): {
  citationsUsed: string[];
  verification: MemoVerification;
} {
  const validSourceIds = new Set(dossier.sources.map((s) => s.id));
  const texts: string[] = [
    memo.headline,
    memo.executiveSummary,
    ...memo.sections.flatMap((sec) => sec.bullets),
    memo.actionableGuardrail,
  ].filter(Boolean);

  const citationMatches: string[] = [];
  for (const text of texts) {
    const matches = text.match(/\[S\d+\]/g) ?? [];
    for (const m of matches) {
      citationMatches.push(m.slice(1, -1));
    }
  }

  const uniqueCitations = Array.from(new Set(citationMatches));
  const validCitationsList = citationMatches.filter((id) => validSourceIds.has(id));
  const invalidCitations = Array.from(
    new Set(citationMatches.filter((id) => !validSourceIds.has(id)))
  );

  const corpus = buildVerifiedNumberCorpus(dossier);
  let numericClaimsChecked = 0;
  let numericMatches = 0;
  const numericMismatches: string[] = [];

  for (const text of texts) {
    // Strip comparison/policy threshold bounds like "(< $25K)", ">= 50%", or "under 2%"
    const sanitized = text
      .replace(/(?:<=|>=|<|>)\s*\$?\d[\d,]*(?:\.\d+)?\s*(?:[KMB]|%)?/gi, "")
      .replace(/(?:under|below|above|exceeds?|max\.?|máx\.?|maks|unter|sous|dưới|abaixo de|menor al|不超过|低于|高于|超过|小于)\s+\$?%?\d[\d,]*(?:\.\d+)?\s*(?:[KMB]|%|倍)?/gi, "")
      .replace(/\d+(?:\.\d+)?\s*%\s*(?:未満|以内|미만|이내|이하|threshold|cap|limit)/gi, "");

    const pctRegex = /[+-]?\d+(?:\.\d+)?%/g;
    for (const match of sanitized.matchAll(pctRegex)) {
      const token = match[0];
      const val = Number(token.slice(0, -1));
      if (!Number.isFinite(val)) continue;
      numericClaimsChecked++;
      if (matchesCorpus(val, corpus, true)) {
        numericMatches++;
      } else {
        numericMismatches.push(token);
      }
    }

    const usdRegex = /\$\d[\d,]*(?:\.\d+)?(?:e[+-]?\d+)?(?:\s?(?:[KMB](?![A-Za-z])|万|亿))?/gi;
    for (const match of sanitized.matchAll(usdRegex)) {
      const token = match[0];
      const val = parseCompactUsd(token);
      if (val === null) continue;
      numericClaimsChecked++;
      if (matchesCorpus(val, corpus, false)) {
        numericMatches++;
      } else {
        numericMismatches.push(token);
      }
    }
  }

  const totalCitations = citationMatches.length;
  const validCitations = validCitationsList.length;

  let status: MemoVerification["status"] = "UNVERIFIED";
  if (validCitations > 0 && invalidCitations.length === 0 && numericMismatches.length === 0) {
    status = "VERIFIED";
  } else if (validCitations > 0 && invalidCitations.length === 0) {
    status = "PARTIAL";
  }

  return {
    citationsUsed: uniqueCitations,
    verification: {
      status,
      totalCitations,
      validCitations,
      invalidCitations,
      numericClaimsChecked,
      numericMatches,
      numericMismatches: Array.from(new Set(numericMismatches)),
    },
  };
}

function fmtUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "N/A";
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (value > 0 && value < 0.0001) return `$${value.toExponential(2)}`;
  if (value < 1) return `$${value.toFixed(6)}`;
  return `$${value.toFixed(2)}`;
}

function findCitationTag(dossier: TokenDossier, idPrefix: string): string {
  const found = dossier.sources.find((s) => s.endpoint.includes(idPrefix) || s.summary.includes(idPrefix));
  return found ? `[${found.id}]` : dossier.sources[0] ? `[${dossier.sources[0].id}]` : "[S1]";
}

export function buildDeterministicMemo(
  dossier: TokenDossier,
  locale: LocaleCode = "en"
): GroundedMemo {
  const dict = getDictionary(locale);
  const sym = dossier.token.symbol || dossier.token.name || "Token";
  const verdict: MemoVerdict =
    dossier.risk.trafficLight === "GREEN"
      ? "SAFE_TO_REVIEW"
      : dossier.risk.trafficLight === "YELLOW"
        ? "CAUTION"
        : "AVOID";

  const cgTokenTag = findCitationTag(dossier, "/tokens/");
  const rpcMintTag = findCitationTag(dossier, "getAccountInfo");
  const holderTag = dossier.sources.find((s) => s.endpoint.includes("top_holders"))
    ? `[${dossier.sources.find((s) => s.endpoint.includes("top_holders"))!.id}]`
    : findCitationTag(dossier, "getTokenLargestAccounts");
  const tradesSrc = dossier.sources.find((s) => s.endpoint.includes("/trades"));

  const top10Pct =
    dossier.onchainSecurity.adjustedTop10ConcentrationPct ??
    dossier.onchainSecurity.top10ConcentrationPct;

  const executiveSummary = `${sym} (${dossier.risk.score}/100, ${dossier.risk.trafficLight}): ${dict.dossier.priceUsd} ${fmtUsd(dossier.market.priceUsd)}, ${dict.dossier.dexLiquidity} ${fmtUsd(dossier.market.totalReserveUsd)} ${cgTokenTag}; ${dict.dossier.mintAuthority}: ${dossier.onchainSecurity.mintAuthorityRevoked ? dict.dossier.revokedSafe : dict.dossier.activeRisk}; ${dict.dossier.freezeAuthority}: ${dossier.onchainSecurity.freezeAuthorityRevoked ? dict.dossier.revokedSafe : dict.dossier.activeRisk} ${rpcMintTag}.`;

  const riskBullets = dossier.risk.flags.slice(0, 4).map((flag) => {
    const localized = localizeRiskFlag(flag, locale);
    const tags = flag.citationIds.map((c) => `[${c}]`).join(" ");
    return `${flag.severity}: ${localized.title}: ${localized.detail} ${tags}`.trim();
  });

  const marketBullets: string[] = [
    `${dict.dossier.priceUsd} ${fmtUsd(dossier.market.priceUsd)} (${dict.dossier.change24h} ${dossier.market.priceChange24hPct !== null ? `${dossier.market.priceChange24hPct.toFixed(2)}%` : "N/A"}), ${dict.dossier.fdv} ${fmtUsd(dossier.market.fdvUsd)}, ${dict.dossier.volume24h} ${fmtUsd(dossier.market.volume24hUsd)} ${cgTokenTag}.`,
    `${dict.dossier.rawTop10}: ${top10Pct !== null && top10Pct !== undefined ? `${top10Pct}%` : "N/A"} ${holderTag}.`,
  ];

  if (tradesSrc && dossier.market.recentTrades) {
    const rt = dossier.market.recentTrades;
    marketBullets.push(
      `${dict.dossier.recentFlowTitle} (${rt.recentTradeCount} / ${rt.uniqueTraders} ${dict.dossier.uniqueTraders}): ${dict.dossier.buyVolume} ${fmtUsd(rt.buyVolumeUsd)} vs ${dict.dossier.sellVolume} ${fmtUsd(rt.sellVolumeUsd)} [${tradesSrc.id}].`
    );
  }

  const sections: MemoSection[] = [
    { title: dict.memo.secSectionTitle, bullets: riskBullets },
    { title: dict.memo.liqSectionTitle, bullets: marketBullets },
  ];

  const moveBullets: string[] = [];
  const pct24h =
    dossier.market.priceChange24hPct !== null
      ? `${dossier.market.priceChange24hPct >= 0 ? "+" : ""}${dossier.market.priceChange24hPct.toFixed(2)}%`
      : null;
  if (pct24h || dossier.market.buySellRatio24h !== null) {
    moveBullets.push(
      `24h: ${pct24h ?? "N/A"}, ${dict.dossier.buysSells24h}: ${dossier.market.buys24h ?? 0}/${dossier.market.sells24h ?? 0} (ratio ${dossier.market.buySellRatio24h ?? "N/A"}) ${cgTokenTag}.`
    );
  }
  if (tradesSrc && dossier.market.recentTrades) {
    const rt = dossier.market.recentTrades;
    const flowSign = rt.netFlowUsd >= 0 ? "+" : "-";
    moveBullets.push(
      `${dict.dossier.recentFlowTitle}: ${flowSign}${fmtUsd(Math.abs(rt.netFlowUsd))} (${rt.recentTradeCount} trades / ${rt.uniqueTraders} wallets) [${tradesSrc.id}].`
    );
  }
  const peerSrc = dossier.sources.find((s) => s.endpoint.includes("/coins/markets"));
  if (peerSrc && dossier.categoryComparables && dossier.categoryComparables.peers.length > 0) {
    const topPeers = dossier.categoryComparables.peers
      .slice(0, 2)
      .map(
        (p) =>
          `${p.symbol} (${p.priceChange24hPct !== null ? `${p.priceChange24hPct >= 0 ? "+" : ""}${p.priceChange24hPct.toFixed(2)}%` : "N/A"})`
      )
      .join(", ");
    moveBullets.push(
      `${dossier.categoryComparables.categoryName}: ${topPeers} [${peerSrc.id}].`
    );
  }
  if (moveBullets.length > 0) {
    sections.push({
      title: localizeMoveSectionTitle(locale),
      bullets: moveBullets,
    });
  }

  const actionableGuardrail =
    verdict === "AVOID"
      ? `${dict.memo.guardrailAvoid} (${sym}, ${dossier.risk.score}/100) ${rpcMintTag} ${cgTokenTag}.`
      : verdict === "CAUTION"
        ? `${dict.memo.guardrailCaution} (${sym}) ${cgTokenTag}.`
        : `${dict.memo.guardrailSafe} (${sym}) ${rpcMintTag} ${cgTokenTag}.`;

  const draft = {
    verdict,
    headline: `${sym}: ${localizeTrafficLightSummary(dossier.risk.trafficLight, locale)}`,
    executiveSummary,
    sections,
    actionableGuardrail,
  };

  const { citationsUsed, verification } = verifyGroundedMemo(draft, dossier);

  return {
    ...draft,
    citationsUsed,
    verification,
    model: "deterministic-fallback",
    generatedAt: new Date().toISOString(),
  };
}

interface DeepSeekResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

export async function generateGroundedMemo(
  dossier: TokenDossier,
  locale: LocaleCode = "en"
): Promise<GroundedMemo> {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    return buildDeterministicMemo(dossier, locale);
  }

  const model = process.env.DEEPSEEK_MODEL?.trim() || "deepseek-chat";
  const localeMeta = SUPPORTED_LOCALES.find((l) => l.code === locale) ?? SUPPORTED_LOCALES[0];

  const evidencePacket = {
    token: {
      name: dossier.token.name,
      symbol: dossier.token.symbol,
      mintAddress: dossier.token.mintAddress,
      gtScore: dossier.token.gtScore,
      categories: dossier.token.categories.slice(0, 3),
    },
    risk: dossier.risk,
    market: {
      priceUsd: dossier.market.priceUsd,
      fdvUsd: dossier.market.fdvUsd,
      marketCapUsd: dossier.market.marketCapUsd,
      totalReserveUsd: dossier.market.totalReserveUsd,
      volume24hUsd: dossier.market.volume24hUsd,
      priceChange24hPct: dossier.market.priceChange24hPct,
      buys24h: dossier.market.buys24h,
      sells24h: dossier.market.sells24h,
      buySellRatio24h: dossier.market.buySellRatio24h,
      recentTrades: dossier.market.recentTrades
        ? {
            recentTradeCount: dossier.market.recentTrades.recentTradeCount,
            buyVolumeUsd: dossier.market.recentTrades.buyVolumeUsd,
            sellVolumeUsd: dossier.market.recentTrades.sellVolumeUsd,
            netFlowUsd: dossier.market.recentTrades.netFlowUsd,
            uniqueTraders: dossier.market.recentTrades.uniqueTraders,
          }
        : null,
    },
    onchainSecurity: {
      tokenProgram: dossier.onchainSecurity.tokenProgram,
      mintAuthorityRevoked: dossier.onchainSecurity.mintAuthorityRevoked,
      freezeAuthorityRevoked: dossier.onchainSecurity.freezeAuthorityRevoked,
      top10ConcentrationPct: dossier.onchainSecurity.top10ConcentrationPct,
      adjustedTop10ConcentrationPct: dossier.onchainSecurity.adjustedTop10ConcentrationPct,
      excludedHolderLabels: dossier.onchainSecurity.excludedHolderLabels,
      largestHolderPct: dossier.onchainSecurity.largestHolderPct,
    },
    categoryComparables: dossier.categoryComparables,
    sources: dossier.sources.map((s) => ({
      id: s.id,
      provider: s.provider,
      endpoint: s.endpoint,
      status: s.status,
      summary: s.summary,
    })),
  };

  const systemPrompt = [
    "You are TailGuard, a factual Solana token risk analyst.",
    "STRICT GROUNDING RULES:",
    "1. Only state facts, numbers, percentages, and USD amounts present in the provided JSON evidence packet.",
    "2. Every single claim, bullet, and summary sentence MUST cite valid source IDs in brackets like [S1], [S2], etc.",
    "3. Never invent citations outside the provided sources list, and never fabricate numbers or thresholds.",
    "4. Write headline, executiveSummary, sections[].title, sections[].bullets, and actionableGuardrail strictly in " +
      `${localeMeta.englishName} (${localeMeta.nativeName}), while keeping JSON keys, the "verdict" enum ("SAFE_TO_REVIEW" | "CAUTION" | "AVOID"), technical symbols (SPL, Token-2022, FDV, DEX, LP), and bracketed citations ([S1], [S2], ...) unchanged.`,
    "5. STYLE RULES (Humanizer):",
    "   - Write like a concise, experienced Solana trader and risk analyst, not a marketing pitch or generic chatbot.",
    "   - Never use em dashes (—), hype buzzwords (robust, crucial, delve, landscape, game-changer, comprehensive, testament), filler transitions, or forced three-item lists.",
    "   - Keep sentences short, direct, and varied, grounded strictly in the observed numbers.",
    "   - Never speculate on external news or off-chain catalysts not present in the packet; if category comparables or recent trades are null, say so directly.",
    "6. Return valid JSON ONLY matching this exact schema:",
    `{
  "verdict": "SAFE_TO_REVIEW" | "CAUTION" | "AVOID",
  "headline": "concise 6-12 word verdict headline",
  "executiveSummary": "2-3 sentence grounded summary with [Sx] citations",
  "sections": [
    { "title": "Security & Holder Concentration", "bullets": ["...", "..."] },
    { "title": "Liquidity & Valuation", "bullets": ["...", "..."] },
    { "title": "Why Did It Move? (Price Action & Order Flow)", "bullets": ["cite 24h change, recent buy/sell net flow, and category peer moves if present", "..."] }
  ],
  "actionableGuardrail": "1 clear pre-trade action recommendation with [Sx] citations"
}`,
  ].join("\n");

  try {
    const response = await fetch(DEEPSEEK_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: JSON.stringify(evidencePacket) },
        ],
      }),
      signal: AbortSignal.timeout(DEEPSEEK_TIMEOUT_MS),
    });

    if (!response.ok) {
      return buildDeterministicMemo(dossier, locale);
    }

    const payload = (await response.json()) as DeepSeekResponse;
    const rawContent = payload.choices?.[0]?.message?.content;
    if (!rawContent) {
      return buildDeterministicMemo(dossier, locale);
    }

    const parsed = JSON.parse(rawContent) as Partial<GroundedMemo>;
    const verdict: MemoVerdict =
      parsed.verdict === "SAFE_TO_REVIEW" ||
      parsed.verdict === "CAUTION" ||
      parsed.verdict === "AVOID"
        ? parsed.verdict
        : dossier.risk.trafficLight === "GREEN"
          ? "SAFE_TO_REVIEW"
          : dossier.risk.trafficLight === "YELLOW"
            ? "CAUTION"
            : "AVOID";

    const headline =
      typeof parsed.headline === "string" && parsed.headline.trim()
        ? parsed.headline.trim()
        : `${dossier.token.symbol || "Token"}: ${dossier.risk.summaryLabel}`;

    const executiveSummary =
      typeof parsed.executiveSummary === "string" && parsed.executiveSummary.trim()
        ? parsed.executiveSummary.trim()
        : "";

    const sections: MemoSection[] = Array.isArray(parsed.sections)
      ? parsed.sections
          .filter(
            (s): s is MemoSection =>
              typeof s === "object" &&
              s !== null &&
              typeof s.title === "string" &&
              Array.isArray(s.bullets)
          )
          .map((s) => ({
            title: s.title,
            bullets: s.bullets.filter((b): b is string => typeof b === "string" && b.trim().length > 0),
          }))
      : [];

    const actionableGuardrail =
      typeof parsed.actionableGuardrail === "string" && parsed.actionableGuardrail.trim()
        ? parsed.actionableGuardrail.trim()
        : "";

    if (!executiveSummary || sections.length === 0 || !actionableGuardrail) {
      return buildDeterministicMemo(dossier, locale);
    }

    const draft = {
      verdict,
      headline,
      executiveSummary,
      sections,
      actionableGuardrail,
    };

    const { citationsUsed, verification } = verifyGroundedMemo(draft, dossier);

    return {
      ...draft,
      citationsUsed,
      verification,
      model,
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return buildDeterministicMemo(dossier, locale);
  }
}
