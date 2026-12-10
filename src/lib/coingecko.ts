import type {
  CategoryComparables,
  EvidenceSource,
  LabeledHolder,
  MarketData,
  OhlcvPoint,
  PeerTokenSummary,
  PoolSummary,
  PoolTradeItem,
  PoolTradeSummary,
  ScoutPolicy,
  TokenIdentity,
  TokenSearchCandidate,
} from "./types";

const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const REQUEST_TIMEOUT_MS = 12_000;
const CATEGORY_CACHE_TTL_MS = 3_600_000;

const COMMON_QUOTE_MINTS = new Set([
  "So11111111111111111111111111111111111111112", // WSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

const EXCLUDED_ENTITY_LABEL_RE =
  /raydium|orca|meteora|jupiter|pool|vault|lp\b|liquidity|amm|clmm|dlmm|burn|dead|binance|coinbase|okx|bybit|kraken|kucoin|gate\.io|mexc|htx|bitget/i;

export class ConfigError extends Error {
  code: string;

  constructor(message: string, code = "MISSING_COINGECKO_KEY") {
    super(message);
    this.name = "ConfigError";
    this.code = code;
  }
}

export class TokenNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenNotFoundError";
  }
}

export function isSolanaAddress(input: string): boolean {
  return SOLANA_ADDRESS_RE.test(input.trim());
}

export function parseNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function isExcludedHolderLabel(
  label: string | null,
  address: string,
  knownPoolAddresses: string[]
): boolean {
  if (knownPoolAddresses.includes(address)) {
    return true;
  }
  if (label && EXCLUDED_ENTITY_LABEL_RE.test(label)) {
    return true;
  }
  return false;
}

interface CoinGeckoConfig {
  baseUrl: string;
  headerName: string;
  apiKey: string;
}

function getCoinGeckoConfig(): CoinGeckoConfig {
  const apiKey = process.env.COINGECKO_API_KEY?.trim() ?? "";
  if (!apiKey) {
    throw new ConfigError(
      "COINGECKO_API_KEY is not set in .env.local. Paste your CoinGecko API key into .env.local and restart the server."
    );
  }

  const tier = (process.env.COINGECKO_API_TIER?.trim() || "pro").toLowerCase();
  if (tier === "demo") {
    return {
      baseUrl: "https://api.coingecko.com/api/v3",
      headerName: "x-cg-demo-api-key",
      apiKey,
    };
  }

  return {
    baseUrl: "https://pro-api.coingecko.com/api/v3",
    headerName: "x-cg-pro-api-key",
    apiKey,
  };
}

interface FetchResult<T> {
  ok: boolean;
  statusCode: number;
  data: T | null;
  errorMessage?: string;
}

async function fetchCoinGeckoJson<T>(
  config: CoinGeckoConfig,
  path: string
): Promise<FetchResult<T>> {
  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        [config.headerName]: config.apiKey,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        ok: false,
        statusCode: response.status,
        data: null,
        errorMessage: `HTTP ${response.status} ${response.statusText}`,
      };
    }

    const data = (await response.json()) as T;
    return { ok: true, statusCode: response.status, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network request failed";
    return { ok: false, statusCode: 0, data: null, errorMessage: message };
  }
}

function stripNetworkPrefix(tokenId: string | undefined): string | null {
  if (!tokenId) return null;
  return tokenId.startsWith("solana_") ? tokenId.slice("solana_".length) : tokenId;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

interface SearchPoolItem {
  id?: string;
  attributes?: {
    name?: string;
    address?: string;
    reserve_in_usd?: string | number | null;
    fdv_usd?: string | number | null;
    pool_created_at?: string | null;
    volume_usd?: { h24?: string | number | null };
    price_change_percentage?: { h24?: string | number | null };
    base_token_price_usd?: string | number | null;
    quote_token_price_usd?: string | number | null;
    transactions?: {
      h24?: {
        buys?: number | null;
        sells?: number | null;
      };
    };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

interface SearchIncludedItem {
  id?: string;
  type?: string;
  attributes?: {
    address?: string;
    name?: string;
    symbol?: string;
    image_url?: string | null;
    coingecko_coin_id?: string | null;
  };
}

export interface SearchPoolsResponse {
  data?: SearchPoolItem[];
  included?: SearchIncludedItem[];
}

export function extractSearchCandidates(
  response: SearchPoolsResponse,
  query: string
): TokenSearchCandidate[] {
  const pools = Array.isArray(response.data) ? response.data : [];
  if (pools.length === 0) return [];

  const includedTokens = new Map<
    string,
    {
      mintAddress: string;
      name: string;
      symbol: string;
      imageUrl: string | null;
      coingeckoCoinId: string | null;
    }
  >();

  for (const item of response.included ?? []) {
    if (item.type !== "token" || !item.id) continue;
    if (item.id.includes("_") && !item.id.startsWith("solana_")) continue;

    const rawAddr = item.attributes?.address ?? stripNetworkPrefix(item.id);
    if (!rawAddr || !isSolanaAddress(rawAddr)) continue;

    includedTokens.set(item.id, {
      mintAddress: rawAddr,
      name: item.attributes?.name?.trim() || item.attributes?.symbol?.trim() || rawAddr,
      symbol: item.attributes?.symbol?.trim() || "",
      imageUrl: item.attributes?.image_url ?? null,
      coingeckoCoinId: item.attributes?.coingecko_coin_id ?? null,
    });
  }

  const qLower = query.trim().toLowerCase();
  const wantsCommonQuote =
    qLower === "sol" || qLower === "wsol" || qLower === "usdc" || qLower === "usdt";

  const byMint = new Map<string, TokenSearchCandidate>();

  for (const pool of pools) {
    if (pool.id && pool.id.includes("_") && !pool.id.startsWith("solana_")) {
      continue;
    }

    const reserveUsd = parseNumber(pool.attributes?.reserve_in_usd);
    const volume24hUsd = parseNumber(pool.attributes?.volume_usd?.h24);
    const dex = stripNetworkPrefix(pool.relationships?.dex?.data?.id) ?? null;
    const poolName = pool.attributes?.name ?? null;
    const nameParts = (poolName ?? "").split("/").map((part) => part.trim());

    const sides: Array<{ id: string | undefined; role: "base" | "quote" }> = [
      { id: pool.relationships?.base_token?.data?.id, role: "base" },
      { id: pool.relationships?.quote_token?.data?.id, role: "quote" },
    ];

    for (const side of sides) {
      if (!side.id) continue;
      if (side.id.includes("_") && !side.id.startsWith("solana_")) continue;

      const mintAddress = stripNetworkPrefix(side.id);
      if (!mintAddress || !isSolanaAddress(mintAddress)) continue;
      if (!wantsCommonQuote && COMMON_QUOTE_MINTS.has(mintAddress)) continue;

      const meta = includedTokens.get(side.id);
      const fallbackSymbol =
        side.role === "base" ? nameParts[0] || "" : nameParts[1] || "";
      const symbol = meta?.symbol || fallbackSymbol;
      const name = meta?.name || symbol || mintAddress;
      const priceUsd = parseNumber(
        side.role === "base"
          ? pool.attributes?.base_token_price_usd
          : pool.attributes?.quote_token_price_usd
      );

      const candidate: TokenSearchCandidate = {
        mintAddress,
        name,
        symbol,
        imageUrl: meta?.imageUrl ?? null,
        coingeckoCoinId: meta?.coingeckoCoinId ?? null,
        priceUsd,
        reserveUsd,
        volume24hUsd,
        dex,
        poolName,
      };

      const existing = byMint.get(mintAddress);
      if (!existing || (candidate.reserveUsd ?? -1) > (existing.reserveUsd ?? -1)) {
        byMint.set(mintAddress, {
          ...candidate,
          imageUrl: candidate.imageUrl ?? existing?.imageUrl ?? null,
          coingeckoCoinId: candidate.coingeckoCoinId ?? existing?.coingeckoCoinId ?? null,
          priceUsd: candidate.priceUsd ?? existing?.priceUsd ?? null,
        });
      }
    }
  }

  function scoreMatch(candidate: TokenSearchCandidate): number {
    const sym = candidate.symbol.toLowerCase();
    const nm = candidate.name.toLowerCase();
    if (sym === qLower || nm === qLower) return 3;
    if (sym.startsWith(qLower) || nm.startsWith(qLower)) return 2;
    if (sym.includes(qLower) || nm.includes(qLower)) return 1;
    return 0;
  }

  return Array.from(byMint.values())
    .sort((a, b) => {
      const matchDiff = scoreMatch(b) - scoreMatch(a);
      if (matchDiff !== 0) return matchDiff;

      const listedA = a.coingeckoCoinId ? 1 : 0;
      const listedB = b.coingeckoCoinId ? 1 : 0;
      if (listedB !== listedA) return listedB - listedA;

      return (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0);
    })
    .slice(0, 8);
}

export async function searchSolanaTokens(query: string): Promise<{
  candidates: TokenSearchCandidate[];
  source: EvidenceSource;
}> {
  const trimmed = query.trim();
  const config = getCoinGeckoConfig();
  const path = `/onchain/search/pools?query=${encodeURIComponent(trimmed)}&network=solana&include=base_token,quote_token,dex`;
  const fetchedAt = new Date().toISOString();
  const result = await fetchCoinGeckoJson<SearchPoolsResponse>(config, path);

  if (!result.ok || !result.data) {
    throw new TokenNotFoundError(
      `Failed to search CoinGecko Solana pools for "${trimmed}" (${result.errorMessage ?? "unknown error"}).`
    );
  }

  const candidates = extractSearchCandidates(result.data, trimmed);

  return {
    candidates,
    source: {
      id: "search",
      provider: "CoinGecko API",
      endpoint: `GET ${path}`,
      fetchedAt,
      status: candidates.length > 0 ? "ok" : "not_found",
      summary:
        candidates.length > 0
          ? `Matched ${candidates.length} Solana token candidate(s) for "${trimmed}".`
          : `No Solana tokens matched "${trimmed}".`,
      rawSnippet: candidates.slice(0, 3).map((c) => ({
        symbol: c.symbol,
        name: c.name,
        mintAddress: c.mintAddress,
        coingeckoCoinId: c.coingeckoCoinId,
        reserveUsd: c.reserveUsd,
        poolName: c.poolName,
      })),
    },
  };
}

export async function resolveSolanaMint(query: string): Promise<{
  mintAddress: string;
  resolvedFrom: "mint_address" | "pool_search";
  source: EvidenceSource | null;
}> {
  const trimmed = query.trim();
  if (isSolanaAddress(trimmed)) {
    return {
      mintAddress: trimmed,
      resolvedFrom: "mint_address",
      source: null,
    };
  }

  const { candidates, source } = await searchSolanaTokens(trimmed);
  if (candidates.length === 0) {
    throw new TokenNotFoundError(`No Solana pools found on CoinGecko matching "${trimmed}".`);
  }

  const top = candidates[0];
  return {
    mintAddress: top.mintAddress,
    resolvedFrom: "pool_search",
    source: {
      ...source,
      summary: `Auto-matched "${trimmed}" to ${top.symbol || top.name} (${top.mintAddress})${top.poolName ? ` via ${top.poolName}` : ""}.`,
    },
  };
}

interface TokenOverviewResponse {
  data?: {
    id?: string;
    attributes?: {
      address?: string;
      name?: string;
      symbol?: string;
      decimals?: number;
      image_url?: string;
      coingecko_coin_id?: string | null;
      price_usd?: string | number | null;
      fdv_usd?: string | number | null;
      market_cap_usd?: string | number | null;
      total_reserve_in_usd?: string | number | null;
      volume_usd?: { h24?: string | number | null };
    };
  };
  included?: Array<{
    id?: string;
    type?: string;
    attributes?: {
      address?: string;
      name?: string;
      pool_created_at?: string | null;
      reserve_in_usd?: string | number | null;
      volume_usd?: { h24?: string | number | null };
      price_change_percentage?: { h24?: string | number | null };
      transactions?: {
        h24?: {
          buys?: number | null;
          sells?: number | null;
        };
      };
    };
    relationships?: {
      dex?: { data?: { id?: string } };
    };
  }>;
}

interface TokenInfoResponse {
  data?: {
    attributes?: {
      name?: string;
      symbol?: string;
      image_url?: string;
      description?: string | null;
      websites?: string[];
      discord_url?: string | null;
      telegram_handle?: string | null;
      twitter_handle?: string | null;
      gt_score?: number | string | null;
      coingecko_coin_id?: string | null;
    };
  };
}

interface TokenOhlcvResponse {
  data?: {
    attributes?: {
      ohlcv_list?: Array<
        [number, number | string, number | string, number | string, number | string, number | string]
      >;
    };
  };
}

interface TopHoldersResponse {
  data?: {
    attributes?: {
      last_updated_at?: string;
      holders?: Array<{
        rank?: number;
        address?: string;
        label?: string | null;
        amount?: string | number | null;
        percentage?: string | number | null;
        value?: string | number | null;
        explorer_url?: string | null;
      }>;
    };
  };
}

interface PoolTradesResponse {
  data?: Array<{
    id?: string;
    attributes?: {
      tx_hash?: string;
      kind?: string;
      volume_in_usd?: string | number | null;
      price_to_in_usd?: string | number | null;
      price_from_in_usd?: string | number | null;
      tx_from_address?: string | null;
      block_timestamp?: string | null;
    };
  }>;
}

interface CoinDetailsResponse {
  id?: string;
  categories?: string[];
  market_data?: {
    ath_change_percentage?: {
      usd?: number;
    };
  };
}

interface CoinMarketPeer {
  id?: string;
  symbol?: string;
  name?: string;
  current_price?: number | null;
  market_cap?: number | null;
  price_change_percentage_24h?: number | null;
}

interface CategoryListItem {
  category_id?: string;
  name?: string;
}

let categoryCache: { expiresAt: number; byNameLower: Map<string, string> } | null = null;

function slugifyCategory(categoryName: string): string {
  return categoryName
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function resolveCategoryId(
  config: CoinGeckoConfig,
  categoryName: string
): Promise<string> {
  const now = Date.now();
  const key = categoryName.trim().toLowerCase();

  if (!categoryCache || categoryCache.expiresAt <= now) {
    const res = await fetchCoinGeckoJson<CategoryListItem[]>(config, "/coins/categories/list");
    if (res.ok && Array.isArray(res.data)) {
      const map = new Map<string, string>();
      for (const item of res.data) {
        if (item.category_id && item.name) {
          map.set(item.name.trim().toLowerCase(), item.category_id);
        }
      }
      categoryCache = {
        expiresAt: now + CATEGORY_CACHE_TTL_MS,
        byNameLower: map,
      };
    }
  }

  const matched = categoryCache?.byNameLower.get(key);
  return matched || slugifyCategory(categoryName);
}

export async function fetchCoinGeckoData(mintAddress: string): Promise<{
  token: TokenIdentity;
  market: MarketData;
  categoryComparables: CategoryComparables | null;
  cgTopHolders: LabeledHolder[];
  sources: EvidenceSource[];
}> {
  const config = getCoinGeckoConfig();
  const sources: EvidenceSource[] = [];

  const tokenPath = `/onchain/networks/solana/tokens/${mintAddress}?include=top_pools`;
  const infoPath = `/onchain/networks/solana/tokens/${mintAddress}/info`;
  const ohlcvPath = `/onchain/networks/solana/tokens/${mintAddress}/ohlcv/hour?aggregate=1&limit=24`;
  const holdersPath = `/onchain/networks/solana/tokens/${mintAddress}/top_holders?holders=20`;

  const [tokenRes, infoRes, ohlcvRes, holdersRes] = await Promise.all([
    fetchCoinGeckoJson<TokenOverviewResponse>(config, tokenPath),
    fetchCoinGeckoJson<TokenInfoResponse>(config, infoPath),
    fetchCoinGeckoJson<TokenOhlcvResponse>(config, ohlcvPath),
    fetchCoinGeckoJson<TopHoldersResponse>(config, holdersPath),
  ]);

  const now = new Date().toISOString();

  // Source 1: Onchain Token + Top Pools
  const tokenAttr = tokenRes.data?.data?.attributes;
  const topPools: PoolSummary[] = [];
  for (const item of tokenRes.data?.included ?? []) {
    if (item.type !== "pool" || !item.attributes) continue;
    topPools.push({
      address: item.attributes.address ?? stripNetworkPrefix(item.id) ?? "",
      name: item.attributes.name ?? "Unknown Pool",
      dex: stripNetworkPrefix(item.relationships?.dex?.data?.id) ?? "unknown",
      reserveUsd: parseNumber(item.attributes.reserve_in_usd),
      volume24hUsd: parseNumber(item.attributes.volume_usd?.h24),
      priceChange24hPct: parseNumber(item.attributes.price_change_percentage?.h24),
      buys24h: parseNumber(item.attributes.transactions?.h24?.buys),
      sells24h: parseNumber(item.attributes.transactions?.h24?.sells),
      poolCreatedAt: item.attributes.pool_created_at ?? null,
    });
  }
  topPools.sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0));
  const knownPoolAddresses = topPools.map((p) => p.address).filter(Boolean);

  sources.push({
    id: "cg_token",
    provider: "CoinGecko API",
    endpoint: `GET ${tokenPath}`,
    fetchedAt: now,
    status: tokenRes.ok ? "ok" : tokenRes.statusCode === 404 ? "not_found" : "error",
    summary: tokenRes.ok
      ? `Price $${parseNumber(tokenAttr?.price_usd) ?? "N/A"}, reserve $${parseNumber(tokenAttr?.total_reserve_in_usd) ?? "N/A"}, ${topPools.length} top pool(s).`
      : `Token endpoint failed (${tokenRes.errorMessage ?? "unavailable"}).`,
    rawSnippet: tokenRes.ok
      ? {
          symbol: tokenAttr?.symbol,
          price_usd: tokenAttr?.price_usd,
          fdv_usd: tokenAttr?.fdv_usd,
          market_cap_usd: tokenAttr?.market_cap_usd,
          total_reserve_in_usd: tokenAttr?.total_reserve_in_usd,
          volume_24h_usd: tokenAttr?.volume_usd?.h24,
          top_pools_count: topPools.length,
        }
      : { error: tokenRes.errorMessage },
  });

  // Source 2: Token Info & Metadata
  const infoAttr = infoRes.data?.data?.attributes;
  const gtScore = parseNumber(infoAttr?.gt_score);
  sources.push({
    id: "cg_info",
    provider: "CoinGecko API",
    endpoint: `GET ${infoPath}`,
    fetchedAt: now,
    status: infoRes.ok ? "ok" : infoRes.statusCode === 404 ? "not_found" : "error",
    summary: infoRes.ok
      ? `Metadata loaded (${infoAttr?.symbol ?? "unknown"}); GT score: ${gtScore ?? "N/A"}.`
      : `Metadata unavailable (${infoRes.errorMessage ?? "not indexed"}).`,
    rawSnippet: infoRes.ok
      ? {
          name: infoAttr?.name,
          symbol: infoAttr?.symbol,
          gt_score: infoAttr?.gt_score,
          coingecko_coin_id: infoAttr?.coingecko_coin_id,
          websites: infoAttr?.websites,
          twitter_handle: infoAttr?.twitter_handle,
          telegram_handle: infoAttr?.telegram_handle,
        }
      : { error: infoRes.errorMessage },
  });

  // Source 3: 24h Hourly OHLCV
  const rawList = ohlcvRes.data?.data?.attributes?.ohlcv_list ?? [];
  const ohlcv24h: OhlcvPoint[] = [];
  for (const row of rawList) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const timestamp = parseNumber(row[0]);
    const open = parseNumber(row[1]);
    const high = parseNumber(row[2]);
    const low = parseNumber(row[3]);
    const close = parseNumber(row[4]);
    const volume = parseNumber(row[5]);
    if (
      timestamp !== null &&
      open !== null &&
      high !== null &&
      low !== null &&
      close !== null &&
      volume !== null
    ) {
      ohlcv24h.push({ timestamp, open, high, low, close, volume });
    }
  }
  ohlcv24h.sort((a, b) => a.timestamp - b.timestamp);

  sources.push({
    id: "cg_ohlcv",
    provider: "CoinGecko API",
    endpoint: `GET ${ohlcvPath}`,
    fetchedAt: now,
    status: ohlcvRes.ok && ohlcv24h.length > 0 ? "ok" : ohlcvRes.ok ? "not_found" : "error",
    summary:
      ohlcv24h.length > 0
        ? `Fetched ${ohlcv24h.length} hourly OHLCV candles.`
        : `No hourly OHLCV candles returned (${ohlcvRes.errorMessage ?? "empty"}).`,
    rawSnippet:
      ohlcv24h.length > 0
        ? {
            candles: ohlcv24h.length,
            first: ohlcv24h[0],
            latest: ohlcv24h[ohlcv24h.length - 1],
          }
        : { error: ohlcvRes.errorMessage ?? "no candles" },
  });

  // Source 4: CoinGecko Labeled Top Holders (Analyst endpoint; non-fatal if unavailable)
  const rawHolders = holdersRes.data?.data?.attributes?.holders ?? [];
  const cgTopHolders: LabeledHolder[] = [];
  for (let i = 0; i < rawHolders.length; i++) {
    const h = rawHolders[i];
    if (!h.address) continue;
    const label = h.label ?? null;
    cgTopHolders.push({
      rank: typeof h.rank === "number" ? h.rank : i + 1,
      address: h.address,
      label,
      amount: parseNumber(h.amount),
      percentage: parseNumber(h.percentage),
      valueUsd: parseNumber(h.value),
      explorerUrl: h.explorer_url ?? null,
      isExcludedEntity: isExcludedHolderLabel(label, h.address, knownPoolAddresses),
    });
  }

  sources.push({
    id: "cg_holders",
    provider: "CoinGecko API",
    endpoint: `GET ${holdersPath}`,
    fetchedAt: now,
    status:
      holdersRes.ok && cgTopHolders.length > 0
        ? "ok"
        : holdersRes.statusCode === 404 || (holdersRes.ok && cgTopHolders.length === 0)
          ? "not_found"
          : "error",
    summary:
      holdersRes.ok && cgTopHolders.length > 0
        ? `Loaded ${cgTopHolders.length} labeled holder(s) (${cgTopHolders.filter((h) => h.isExcludedEntity).length} LP/exchange entity excluded).`
        : `Labeled holder breakdown unavailable (${holdersRes.errorMessage ?? "no holders returned"}).`,
    rawSnippet:
      holdersRes.ok && cgTopHolders.length > 0
        ? {
            total_returned: cgTopHolders.length,
            top_5: cgTopHolders.slice(0, 5),
          }
        : { error: holdersRes.errorMessage ?? "unavailable" },
  });

  // Source 5: Recent Pool Trades on the most liquid pool
  const primaryPool = topPools[0] ?? null;
  let recentTrades: PoolTradeSummary | null = null;

  if (primaryPool?.address) {
    const tradesPath = `/onchain/networks/solana/pools/${primaryPool.address}/trades?trade_volume_in_usd_greater_than=0`;
    const tradesRes = await fetchCoinGeckoJson<PoolTradesResponse>(config, tradesPath);
    const tradeRows = Array.isArray(tradesRes.data?.data) ? tradesRes.data.data : [];
    const parsedTrades: PoolTradeItem[] = [];
    const traders = new Set<string>();
    let buyVolumeUsd = 0;
    let sellVolumeUsd = 0;
    let largestTradeUsd: number | null = null;

    for (const row of tradeRows) {
      const attr = row.attributes;
      if (!attr) continue;
      const kind: "buy" | "sell" = attr.kind === "sell" ? "sell" : "buy";
      const volumeUsd = parseNumber(attr.volume_in_usd);
      const priceUsd = parseNumber(attr.price_to_in_usd) ?? parseNumber(attr.price_from_in_usd);
      const fromAddress = attr.tx_from_address ?? null;

      if (fromAddress) traders.add(fromAddress);
      if (volumeUsd !== null) {
        if (kind === "buy") buyVolumeUsd += volumeUsd;
        else sellVolumeUsd += volumeUsd;
        if (largestTradeUsd === null || volumeUsd > largestTradeUsd) {
          largestTradeUsd = volumeUsd;
        }
      }

      parsedTrades.push({
        txHash: attr.tx_hash ?? row.id ?? "",
        kind,
        volumeUsd,
        priceUsd,
        fromAddress,
        blockTimestamp: attr.block_timestamp ?? null,
      });
    }

    if (parsedTrades.length > 0) {
      recentTrades = {
        poolAddress: primaryPool.address,
        recentTradeCount: parsedTrades.length,
        buyVolumeUsd: Number(buyVolumeUsd.toFixed(2)),
        sellVolumeUsd: Number(sellVolumeUsd.toFixed(2)),
        netFlowUsd: Number((buyVolumeUsd - sellVolumeUsd).toFixed(2)),
        largestTradeUsd: largestTradeUsd !== null ? Number(largestTradeUsd.toFixed(2)) : null,
        uniqueTraders: traders.size,
        recentTrades: parsedTrades.slice(0, 8),
      };
    }

    sources.push({
      id: "cg_trades",
      provider: "CoinGecko API",
      endpoint: `GET ${tradesPath}`,
      fetchedAt: new Date().toISOString(),
      status: recentTrades ? "ok" : tradesRes.ok ? "not_found" : "error",
      summary: recentTrades
        ? `Analyzed ${recentTrades.recentTradeCount} recent trades across ${recentTrades.uniqueTraders} trader(s) (Net flow: $${recentTrades.netFlowUsd.toLocaleString()}).`
        : `Recent pool trades unavailable (${tradesRes.errorMessage ?? "empty"}).`,
      rawSnippet: recentTrades
        ? {
            pool_address: recentTrades.poolAddress,
            recent_trade_count: recentTrades.recentTradeCount,
            buy_volume_usd: recentTrades.buyVolumeUsd,
            sell_volume_usd: recentTrades.sellVolumeUsd,
            net_flow_usd: recentTrades.netFlowUsd,
            unique_traders: recentTrades.uniqueTraders,
            largest_trade_usd: recentTrades.largestTradeUsd,
          }
        : { error: tradesRes.errorMessage ?? "empty" },
    });
  }

  // Aggregate buys/sells & fallback 24h price change from most liquid pool / OHLCV
  let totalBuys = 0;
  let totalSells = 0;
  let hasTxCounts = false;
  for (const pool of topPools) {
    if (pool.buys24h !== null) {
      totalBuys += pool.buys24h;
      hasTxCounts = true;
    }
    if (pool.sells24h !== null) {
      totalSells += pool.sells24h;
      hasTxCounts = true;
    }
  }

  let priceChange24hPct = primaryPool?.priceChange24hPct ?? null;
  if (priceChange24hPct === null && ohlcv24h.length >= 2) {
    const firstClose = ohlcv24h[0].open || ohlcv24h[0].close;
    const lastClose = ohlcv24h[ohlcv24h.length - 1].close;
    if (firstClose > 0) {
      priceChange24hPct = ((lastClose - firstClose) / firstClose) * 100;
    }
  }

  // Optional CoinGecko main coin metadata & category peers
  const coingeckoCoinId = tokenAttr?.coingecko_coin_id ?? infoAttr?.coingecko_coin_id ?? null;
  let categories: string[] = [];
  let athChangePct: number | null = null;
  let categoryComparables: CategoryComparables | null = null;

  if (coingeckoCoinId) {
    const coinPath = `/coins/${encodeURIComponent(coingeckoCoinId)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`;
    const coinRes = await fetchCoinGeckoJson<CoinDetailsResponse>(config, coinPath);
    if (coinRes.ok && coinRes.data) {
      categories = normalizeStringArray(coinRes.data.categories);
      athChangePct = parseNumber(coinRes.data.market_data?.ath_change_percentage?.usd);
    }

    sources.push({
      id: "cg_coin",
      provider: "CoinGecko API",
      endpoint: `GET ${coinPath}`,
      fetchedAt: new Date().toISOString(),
      status: coinRes.ok ? "ok" : "error",
      summary: coinRes.ok
        ? `CoinGecko profile "${coingeckoCoinId}" loaded (${categories.length} categories).`
        : `CoinGecko profile lookup failed (${coinRes.errorMessage ?? "unavailable"}).`,
      rawSnippet: coinRes.ok
        ? {
            coingecko_coin_id: coingeckoCoinId,
            categories: categories.slice(0, 5),
            ath_change_percentage_usd: athChangePct,
          }
        : { error: coinRes.errorMessage },
    });

    if (categories.length > 0) {
      const primaryCategory = categories[0];
      const categorySlug = await resolveCategoryId(config, primaryCategory);
      if (categorySlug) {
        const peersPath = `/coins/markets?vs_currency=usd&category=${encodeURIComponent(categorySlug)}&order=market_cap_desc&per_page=5&page=1`;
        const peersRes = await fetchCoinGeckoJson<CoinMarketPeer[]>(config, peersPath);
        if (peersRes.ok && Array.isArray(peersRes.data) && peersRes.data.length > 0) {
          const peers: PeerTokenSummary[] = peersRes.data
            .filter((p) => p.id && p.id !== coingeckoCoinId)
            .slice(0, 4)
            .map((p) => ({
              id: p.id ?? "",
              symbol: (p.symbol ?? "").toUpperCase(),
              name: p.name ?? "",
              priceUsd: parseNumber(p.current_price),
              marketCapUsd: parseNumber(p.market_cap),
              priceChange24hPct: parseNumber(p.price_change_percentage_24h),
            }));

          if (peers.length > 0) {
            categoryComparables = {
              categoryName: primaryCategory,
              peers,
            };
          }
        }

        sources.push({
          id: "cg_peers",
          provider: "CoinGecko API",
          endpoint: `GET ${peersPath}`,
          fetchedAt: new Date().toISOString(),
          status: categoryComparables ? "ok" : peersRes.ok ? "not_found" : "error",
          summary: categoryComparables
            ? `Loaded ${categoryComparables.peers.length} peers in category "${primaryCategory}" (${categorySlug}).`
            : `No comparable category peers matched slug "${categorySlug}".`,
          rawSnippet: categoryComparables
            ? { category: primaryCategory, category_id: categorySlug, peers: categoryComparables.peers }
            : { category: primaryCategory, slug: categorySlug },
        });
      }
    }
  }

  const buys24h = hasTxCounts ? totalBuys : null;
  const sells24h = hasTxCounts ? totalSells : null;
  const buySellRatio24h =
    buys24h !== null && sells24h !== null && sells24h > 0
      ? Number((buys24h / sells24h).toFixed(2))
      : buys24h !== null && buys24h > 0 && sells24h === 0
        ? buys24h
        : null;

  const token: TokenIdentity = {
    mintAddress,
    name: tokenAttr?.name ?? infoAttr?.name ?? null,
    symbol: tokenAttr?.symbol ?? infoAttr?.symbol ?? null,
    decimals: parseNumber(tokenAttr?.decimals),
    imageUrl: infoAttr?.image_url ?? tokenAttr?.image_url ?? null,
    description: infoAttr?.description ?? null,
    coingeckoCoinId,
    websites: normalizeStringArray(infoAttr?.websites),
    twitterHandle: infoAttr?.twitter_handle ?? null,
    telegramHandle: infoAttr?.telegram_handle ?? null,
    discordUrl: infoAttr?.discord_url ?? null,
    gtScore,
    categories,
  };

  const market: MarketData = {
    priceUsd: parseNumber(tokenAttr?.price_usd),
    fdvUsd: parseNumber(tokenAttr?.fdv_usd),
    marketCapUsd: parseNumber(tokenAttr?.market_cap_usd),
    totalReserveUsd: parseNumber(tokenAttr?.total_reserve_in_usd) ?? primaryPool?.reserveUsd ?? null,
    volume24hUsd: parseNumber(tokenAttr?.volume_usd?.h24) ?? primaryPool?.volume24hUsd ?? null,
    priceChange24hPct,
    athChangePct,
    buys24h,
    sells24h,
    buySellRatio24h,
    topPools: topPools.slice(0, 6),
    ohlcv24h,
    recentTrades,
  };

  return { token, market, categoryComparables, cgTopHolders, sources };
}

// --- Autonomous Pool Scout (Megafilter + Fallback) ---

export interface MegafilterPoolCandidate {
  poolAddress: string;
  poolName: string;
  dex: string;
  mintAddress: string;
  tokenName: string;
  tokenSymbol: string;
  imageUrl: string | null;
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  fdvUsd: number | null;
  priceChange24hPct: number | null;
  buys24h: number | null;
  sells24h: number | null;
  buySellRatio24h: number | null;
  poolCreatedAt: string | null;
}

export async function fetchMegafilterPools(policy: ScoutPolicy): Promise<{
  pools: MegafilterPoolCandidate[];
  sources: EvidenceSource[];
}> {
  const config = getCoinGeckoConfig();
  const sources: EvidenceSource[] = [];
  const limit = Math.max(3, Math.min(15, Math.round(policy.maxPoolsToInspect || 10)));
  const minReserve = Math.max(1000, Math.floor(policy.minLiquidityUsd || 1000));
  const sortParam =
    policy.mode === "new_pools"
      ? "pool_created_at_desc"
      : policy.mode === "trending"
        ? "h1_trending"
        : "h24_volume_usd_desc";

  // Note: Never pass checks=no_honeypot for Solana (unsupported on CoinGecko).
  const megafilterPath = `/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=${minReserve}&sort=${sortParam}&include=base_token,quote_token,dex`;
  const megaRes = await fetchCoinGeckoJson<SearchPoolsResponse>(config, megafilterPath);

  let activeResponse = megaRes.data;
  sources.push({
    id: "cg_megafilter",
    provider: "CoinGecko API",
    endpoint: `GET ${megafilterPath}`,
    fetchedAt: new Date().toISOString(),
    status: megaRes.ok ? "ok" : "error",
    summary: megaRes.ok
      ? `Megafilter returned ${megaRes.data?.data?.length ?? 0} Solana pool(s) (min reserve $${minReserve.toLocaleString()}, sort=${sortParam}).`
      : `Megafilter failed (${megaRes.errorMessage ?? "unavailable"}); falling back to network pool feed.`,
    rawSnippet: megaRes.ok
      ? {
          count: megaRes.data?.data?.length ?? 0,
          sort: sortParam,
          reserve_in_usd_min: minReserve,
        }
      : { error: megaRes.errorMessage },
  });

  if (!megaRes.ok || !megaRes.data?.data?.length) {
    const fallbackPath =
      policy.mode === "new_pools"
        ? "/onchain/networks/solana/new_pools?include=base_token,quote_token,dex"
        : "/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex";
    const fallbackRes = await fetchCoinGeckoJson<SearchPoolsResponse>(config, fallbackPath);
    if (fallbackRes.ok && fallbackRes.data) {
      activeResponse = fallbackRes.data;
    }
    sources.push({
      id: "cg_pools_fallback",
      provider: "CoinGecko API",
      endpoint: `GET ${fallbackPath}`,
      fetchedAt: new Date().toISOString(),
      status: fallbackRes.ok ? "ok" : "error",
      summary: fallbackRes.ok
        ? `Fallback feed returned ${fallbackRes.data?.data?.length ?? 0} Solana pool(s).`
        : `Fallback feed failed (${fallbackRes.errorMessage ?? "unavailable"}).`,
      rawSnippet: fallbackRes.ok
        ? { count: fallbackRes.data?.data?.length ?? 0 }
        : { error: fallbackRes.errorMessage },
    });
  }

  const includedTokens = new Map<
    string,
    { name: string; symbol: string; imageUrl: string | null }
  >();

  for (const item of activeResponse?.included ?? []) {
    if (item.type !== "token" || !item.id) continue;
    includedTokens.set(item.id, {
      name: item.attributes?.name?.trim() || item.attributes?.symbol?.trim() || "",
      symbol: item.attributes?.symbol?.trim() || "",
      imageUrl: item.attributes?.image_url ?? null,
    });
  }

  const byMint = new Map<string, MegafilterPoolCandidate>();
  for (const pool of activeResponse?.data ?? []) {
    if (pool.id && pool.id.includes("_") && !pool.id.startsWith("solana_")) continue;

    const baseId = pool.relationships?.base_token?.data?.id;
    const mintAddress = stripNetworkPrefix(baseId);
    if (!mintAddress || !isSolanaAddress(mintAddress)) continue;
    if (COMMON_QUOTE_MINTS.has(mintAddress)) continue;
    if (byMint.has(mintAddress)) continue;

    const poolAddress = pool.attributes?.address ?? stripNetworkPrefix(pool.id) ?? "";
    const poolName = pool.attributes?.name ?? "Unknown Pool";
    const nameParts = poolName.split("/").map((p) => p.trim());
    const meta = baseId ? includedTokens.get(baseId) : undefined;
    const tokenSymbol = meta?.symbol || nameParts[0] || "TOKEN";
    const tokenName = meta?.name || tokenSymbol;
    const dex = stripNetworkPrefix(pool.relationships?.dex?.data?.id) ?? "unknown";

    const buys24h = parseNumber(pool.attributes?.transactions?.h24?.buys);
    const sells24h = parseNumber(pool.attributes?.transactions?.h24?.sells);
    const buySellRatio24h =
      buys24h !== null && sells24h !== null && sells24h > 0
        ? Number((buys24h / sells24h).toFixed(2))
        : buys24h !== null && buys24h > 0 && sells24h === 0
          ? buys24h
          : null;

    byMint.set(mintAddress, {
      poolAddress,
      poolName,
      dex,
      mintAddress,
      tokenName,
      tokenSymbol,
      imageUrl: meta?.imageUrl ?? null,
      priceUsd: parseNumber(pool.attributes?.base_token_price_usd),
      reserveUsd: parseNumber(pool.attributes?.reserve_in_usd),
      volume24hUsd: parseNumber(pool.attributes?.volume_usd?.h24),
      fdvUsd: parseNumber(pool.attributes?.fdv_usd),
      priceChange24hPct: parseNumber(pool.attributes?.price_change_percentage?.h24),
      buys24h,
      sells24h,
      buySellRatio24h,
      poolCreatedAt: pool.attributes?.pool_created_at ?? null,
    });

    if (byMint.size >= limit) break;
  }

  return {
    pools: Array.from(byMint.values()),
    sources,
  };
}

// --- Batch Solana Token Prices ---

interface SimpleTokenPriceResponse {
  data?: {
    attributes?: {
      token_prices?: Record<string, string | number | null>;
    };
  };
}

export async function fetchBatchSolanaTokenPrices(mintAddresses: string[]): Promise<{
  prices: Map<string, number>;
  sources: EvidenceSource[];
}> {
  const config = getCoinGeckoConfig();
  const deduped = Array.from(new Set(mintAddresses.filter((m) => isSolanaAddress(m))));
  const prices = new Map<string, number>();
  const sources: EvidenceSource[] = [];

  if (deduped.length === 0) {
    return { prices, sources };
  }

  const chunkSize = 30;
  for (let i = 0; i < deduped.length; i += chunkSize) {
    const chunk = deduped.slice(i, i + chunkSize);
    const path = `/onchain/simple/networks/solana/token_price/${chunk.join(",")}`;
    const res = await fetchCoinGeckoJson<SimpleTokenPriceResponse>(config, path);
    const rawMap = res.data?.data?.attributes?.token_prices ?? {};

    let matchedCount = 0;
    for (const [addr, rawPrice] of Object.entries(rawMap)) {
      const parsed = parseNumber(rawPrice);
      if (parsed !== null) {
        prices.set(addr, parsed);
        matchedCount++;
      }
    }

    sources.push({
      id: `cg_batch_price_${Math.floor(i / chunkSize) + 1}`,
      provider: "CoinGecko API",
      endpoint: `GET /onchain/simple/networks/solana/token_price/{${chunk.length}_mints}`,
      fetchedAt: new Date().toISOString(),
      status: res.ok ? "ok" : "error",
      summary: res.ok
        ? `Priced ${matchedCount}/${chunk.length} Solana mint(s) via CoinGecko simple token_price.`
        : `Batch token_price failed (${res.errorMessage ?? "unavailable"}).`,
      rawSnippet: res.ok
        ? { requested: chunk.length, priced: matchedCount }
        : { error: res.errorMessage },
    });
  }

  return { prices, sources };
}

// --- Batch Solana Token Metadata + Reserves (tokens/multi) ---

export interface MultiTokenMetadata {
  mintAddress: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  fdvUsd: number | null;
  coingeckoCoinId: string | null;
}

interface MultiTokensResponse {
  data?: Array<{
    id?: string;
    attributes?: {
      address?: string;
      name?: string;
      symbol?: string;
      image_url?: string | null;
      coingecko_coin_id?: string | null;
      price_usd?: string | number | null;
      fdv_usd?: string | number | null;
      total_reserve_in_usd?: string | number | null;
      volume_usd?: { h24?: string | number | null };
    };
  }>;
}

export async function fetchBatchSolanaTokensMeta(mintAddresses: string[]): Promise<{
  byMint: Map<string, MultiTokenMetadata>;
  sources: EvidenceSource[];
}> {
  const config = getCoinGeckoConfig();
  const deduped = Array.from(new Set(mintAddresses.filter((m) => isSolanaAddress(m))));
  const byMint = new Map<string, MultiTokenMetadata>();
  const sources: EvidenceSource[] = [];

  if (deduped.length === 0) {
    return { byMint, sources };
  }

  const chunkSize = 30;
  for (let i = 0; i < deduped.length; i += chunkSize) {
    const chunk = deduped.slice(i, i + chunkSize);
    const path = `/onchain/networks/solana/tokens/multi/${chunk.join(",")}`;
    const res = await fetchCoinGeckoJson<MultiTokensResponse>(config, path);
    const items = Array.isArray(res.data?.data) ? res.data.data : [];

    let matchedCount = 0;
    for (const item of items) {
      const addr = item.attributes?.address ?? stripNetworkPrefix(item.id);
      if (!addr) continue;
      matchedCount++;
      byMint.set(addr, {
        mintAddress: addr,
        name: item.attributes?.name?.trim() || null,
        symbol: item.attributes?.symbol?.trim() || null,
        imageUrl: item.attributes?.image_url ?? null,
        priceUsd: parseNumber(item.attributes?.price_usd),
        reserveUsd: parseNumber(item.attributes?.total_reserve_in_usd),
        volume24hUsd: parseNumber(item.attributes?.volume_usd?.h24),
        fdvUsd: parseNumber(item.attributes?.fdv_usd),
        coingeckoCoinId: item.attributes?.coingecko_coin_id ?? null,
      });
    }

    sources.push({
      id: `cg_tokens_multi_${Math.floor(i / chunkSize) + 1}`,
      provider: "CoinGecko API",
      endpoint: `GET /onchain/networks/solana/tokens/multi/{${chunk.length}_mints}`,
      fetchedAt: new Date().toISOString(),
      status: res.ok ? "ok" : "error",
      summary: res.ok
        ? `Enriched ${matchedCount}/${chunk.length} Solana token(s) with name, symbol, logo, price & DEX liquidity.`
        : `Batch tokens/multi failed (${res.errorMessage ?? "unavailable"}).`,
      rawSnippet: res.ok
        ? { requested: chunk.length, enriched: matchedCount }
        : { error: res.errorMessage },
    });
  }

  // Fallback to simple token_price for any mints missing a price from tokens/multi
  const missingPriceMints = deduped.filter((m) => {
    const meta = byMint.get(m);
    return !meta || meta.priceUsd === null;
  });
  if (missingPriceMints.length > 0) {
    const fallback = await fetchBatchSolanaTokenPrices(missingPriceMints);
    sources.push(...fallback.sources);
    for (const [addr, price] of fallback.prices.entries()) {
      const existing = byMint.get(addr);
      if (existing) {
        existing.priceUsd = price;
      } else {
        byMint.set(addr, {
          mintAddress: addr,
          name: null,
          symbol: null,
          imageUrl: null,
          priceUsd: price,
          reserveUsd: null,
          volume24hUsd: null,
          fdvUsd: null,
          coingeckoCoinId: null,
        });
      }
    }
  }

  return { byMint, sources };
}
