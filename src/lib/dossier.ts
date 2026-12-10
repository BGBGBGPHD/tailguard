import {
  fetchCoinGeckoData,
  resolveSolanaMint,
} from "./coingecko";
import { computeAdjustedConcentration, evaluateTokenRisk } from "./risk";
import { fetchSolanaSecurity } from "./solana";
import type { EvidenceSource, OnchainSecurity, TokenDossier } from "./types";

const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 100;
const dossierCache = new Map<string, { expiresAt: number; data: TokenDossier }>();
const inFlightDossiers = new Map<string, Promise<TokenDossier>>();

function setCacheEntry(key: string, dossier: TokenDossier, expiresAt: number): void {
  if (dossierCache.has(key)) {
    dossierCache.delete(key);
  }
  dossierCache.set(key, { expiresAt, data: dossier });
  if (dossierCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = dossierCache.keys().next().value;
    if (oldestKey) {
      dossierCache.delete(oldestKey);
    }
  }
}

export function assignCitationIds(sources: EvidenceSource[]): {
  numberedSources: EvidenceSource[];
  idMap: Map<string, string>;
} {
  const idMap = new Map<string, string>();
  const numberedSources = sources.map((source, index) => {
    const citationId = `S${index + 1}`;
    idMap.set(source.id, citationId);
    return {
      ...source,
      id: citationId,
    };
  });
  return { numberedSources, idMap };
}

export async function buildTokenDossier(rawQuery: string): Promise<TokenDossier> {
  const query = rawQuery.trim();
  const queryKey = query.toLowerCase();
  const now = Date.now();

  const cached = dossierCache.get(queryKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const existingFlight = inFlightDossiers.get(queryKey);
  if (existingFlight) {
    return existingFlight;
  }

  const workPromise = (async () => {
    const resolved = await resolveSolanaMint(query);
    const mintKey = resolved.mintAddress.toLowerCase();

    const cachedByMint = dossierCache.get(mintKey);
    if (cachedByMint && cachedByMint.expiresAt > Date.now()) {
      setCacheEntry(queryKey, cachedByMint.data, cachedByMint.expiresAt);
      return cachedByMint.data;
    }

    const [cgResult, solanaResult] = await Promise.all([
      fetchCoinGeckoData(resolved.mintAddress),
      fetchSolanaSecurity(resolved.mintAddress),
    ]);

    const rawSources: EvidenceSource[] = [];
    if (resolved.source) {
      rawSources.push(resolved.source);
    }
    rawSources.push(...cgResult.sources, ...solanaResult.sources);

    const knownPoolAddresses = cgResult.market.topPools.map((p) => p.address).filter(Boolean);
    const adjusted = computeAdjustedConcentration(cgResult.cgTopHolders, knownPoolAddresses);

    const mergedSecurity: OnchainSecurity = {
      ...solanaResult.onchainSecurity,
      cgTopHolders: cgResult.cgTopHolders,
      adjustedTop10ConcentrationPct: adjusted.adjustedTop10Pct,
      excludedHolderLabels: adjusted.excludedLabels,
    };

    const riskAssessment = evaluateTokenRisk({
      token: cgResult.token,
      market: cgResult.market,
      onchainSecurity: mergedSecurity,
      sources: rawSources,
    });

    const { numberedSources, idMap } = assignCitationIds(rawSources);
    const citedRisk = {
      ...riskAssessment,
      flags: riskAssessment.flags.map((flag) => ({
        ...flag,
        citationIds: flag.citationIds.map((cid) => idMap.get(cid) ?? cid),
      })),
    };

    const mergedDecimals =
      cgResult.token.decimals ?? solanaResult.onchainSecurity.decimals ?? null;

    const dossier: TokenDossier = {
      query,
      resolvedFrom: resolved.resolvedFrom,
      token: {
        ...cgResult.token,
        decimals: mergedDecimals,
      },
      market: cgResult.market,
      categoryComparables: cgResult.categoryComparables,
      onchainSecurity: mergedSecurity,
      risk: citedRisk,
      sources: numberedSources,
      fetchedAt: new Date().toISOString(),
    };

    const expiresAt = Date.now() + CACHE_TTL_MS;
    setCacheEntry(queryKey, dossier, expiresAt);
    setCacheEntry(mintKey, dossier, expiresAt);

    return dossier;
  })();

  inFlightDossiers.set(queryKey, workPromise);
  try {
    return await workPromise;
  } finally {
    inFlightDossiers.delete(queryKey);
  }
}
