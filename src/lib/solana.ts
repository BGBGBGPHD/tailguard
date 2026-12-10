import type {
  EvidenceSource,
  HolderSummary,
  OnchainSecurity,
  Token2022Extensions,
} from "./types";

const PUBLICNODE_SOLANA_RPC_URL = "https://solana-rpc.publicnode.com";
const DEFAULT_SOLANA_RPC_URL = "https://api.mainnet-beta.solana.com";
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const RPC_TIMEOUT_MS = 12_000;

interface JsonRpcResponse<T> {
  jsonrpc?: string;
  id?: number;
  result?: T;
  error?: { code?: number; message?: string };
}

interface ParsedExtensionItem {
  extension?: string;
  state?: Record<string, unknown>;
}

interface ParsedMintInfoResult {
  value: {
    owner?: string;
    data?: {
      program?: string;
      parsed?: {
        type?: string;
        info?: {
          decimals?: number;
          freezeAuthority?: string | null;
          mintAuthority?: string | null;
          supply?: string;
          isInitialized?: boolean;
          extensions?: ParsedExtensionItem[];
        };
      };
    };
  } | null;
}

interface MultipleAccountsResult {
  value?: Array<ParsedMintInfoResult["value"]>;
}

interface LargestAccountItem {
  address?: string;
  amount?: string;
  decimals?: number;
  uiAmount?: number | null;
  uiAmountString?: string;
}

interface LargestAccountsResult {
  value?: LargestAccountItem[];
}

interface TokenSupplyResult {
  value?: {
    amount?: string;
    decimals?: number;
    uiAmount?: number | null;
    uiAmountString?: string;
  };
}

interface BalanceResult {
  value?: number;
}

interface TokenAccountsByOwnerResult {
  value?: Array<{
    pubkey?: string;
    account?: {
      owner?: string;
      data?: {
        parsed?: {
          info?: {
            mint?: string;
            tokenAmount?: {
              amount?: string;
              decimals?: number;
              uiAmount?: number | null;
              uiAmountString?: string;
            };
          };
        };
      };
    };
  }>;
}

async function callSolanaRpc<T>(
  rpcUrl: string,
  method: string,
  params: unknown[]
): Promise<{ ok: boolean; result: T | null; error?: string }> {
  try {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }),
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      return { ok: false, result: null, error: `HTTP ${response.status} ${response.statusText}` };
    }

    const payload = (await response.json()) as JsonRpcResponse<T>;
    if (payload.error) {
      return {
        ok: false,
        result: null,
        error: payload.error.message || `RPC error ${payload.error.code ?? "unknown"}`,
      };
    }

    return { ok: true, result: payload.result ?? null };
  } catch (err) {
    return {
      ok: false,
      result: null,
      error: err instanceof Error ? err.message : "Solana RPC request failed",
    };
  }
}

export function parseMintAccountInfo(accountValue: ParsedMintInfoResult["value"]): {
  mintExists: boolean;
  isValidMintAccount: boolean;
  tokenProgram: "SPL Token" | "Token-2022" | "Unknown";
  mintAuthority: string | null;
  mintAuthorityRevoked: boolean | null;
  freezeAuthority: string | null;
  freezeAuthorityRevoked: boolean | null;
  decimals: number | null;
  rawSupply: string | null;
  extensions: Token2022Extensions | null;
} {
  if (!accountValue) {
    return {
      mintExists: false,
      isValidMintAccount: false,
      tokenProgram: "Unknown",
      mintAuthority: null,
      mintAuthorityRevoked: null,
      freezeAuthority: null,
      freezeAuthorityRevoked: null,
      decimals: null,
      rawSupply: null,
      extensions: null,
    };
  }

  const owner = accountValue.owner ?? "";
  const tokenProgram =
    owner === SPL_TOKEN_PROGRAM
      ? "SPL Token"
      : owner === TOKEN_2022_PROGRAM
        ? "Token-2022"
        : "Unknown";

  const parsed = accountValue.data?.parsed;
  const isMint = parsed?.type === "mint" && parsed?.info !== undefined;
  if (!isMint || !parsed?.info) {
    return {
      mintExists: true,
      isValidMintAccount: false,
      tokenProgram,
      mintAuthority: null,
      mintAuthorityRevoked: null,
      freezeAuthority: null,
      freezeAuthorityRevoked: null,
      decimals: null,
      rawSupply: null,
      extensions: null,
    };
  }

  const mintAuthority = parsed.info.mintAuthority ?? null;
  const freezeAuthority = parsed.info.freezeAuthority ?? null;
  const decimals = typeof parsed.info.decimals === "number" ? parsed.info.decimals : null;
  const rawSupply = typeof parsed.info.supply === "string" ? parsed.info.supply : null;

  let extensions: Token2022Extensions | null = null;
  const rawExts = Array.isArray(parsed.info.extensions) ? parsed.info.extensions : [];
  if (rawExts.length > 0) {
    let permanentDelegate: string | null = null;
    let transferFeeBps: number | null = null;
    let transferHookProgram: string | null = null;
    let nonTransferable = false;
    const rawExtensionNames: string[] = [];

    for (const ext of rawExts) {
      if (!ext?.extension) continue;
      rawExtensionNames.push(ext.extension);
      const state = ext.state ?? {};

      if (ext.extension === "permanentDelegate") {
        const del = state.delegate;
        if (typeof del === "string" && del.trim()) {
          permanentDelegate = del.trim();
        }
      } else if (ext.extension === "transferFeeConfig") {
        const newer = (state.newerTransferFee as { transferFeeBasisPoints?: unknown } | undefined)
          ?.transferFeeBasisPoints;
        const older = (state.olderTransferFee as { transferFeeBasisPoints?: unknown } | undefined)
          ?.transferFeeBasisPoints;
        const bps = typeof newer === "number" ? newer : typeof older === "number" ? older : null;
        if (bps !== null && Number.isFinite(bps)) {
          transferFeeBps = bps;
        }
      } else if (ext.extension === "transferHook") {
        const progId = state.programId;
        if (typeof progId === "string" && progId.trim()) {
          transferHookProgram = progId.trim();
        }
      } else if (ext.extension === "nonTransferable") {
        nonTransferable = true;
      }
    }

    if (rawExtensionNames.length > 0) {
      extensions = {
        permanentDelegate,
        transferFeeBps,
        transferHookProgram,
        nonTransferable,
        rawExtensionNames,
      };
    }
  }

  return {
    mintExists: true,
    isValidMintAccount: true,
    tokenProgram,
    mintAuthority,
    mintAuthorityRevoked: mintAuthority === null,
    freezeAuthority,
    freezeAuthorityRevoked: freezeAuthority === null,
    decimals,
    rawSupply,
    extensions,
  };
}

function rawAmountToUi(rawAmount: string | null, decimals: number | null): number | null {
  if (!rawAmount || decimals === null || decimals < 0) return null;
  const numeric = Number(rawAmount);
  if (!Number.isFinite(numeric)) return null;
  return numeric / Math.pow(10, decimals);
}

export function computeHolderMetrics(
  largestAccounts: LargestAccountItem[],
  totalSupplyUi: number | null
): {
  topHolders: HolderSummary[];
  largestHolderPct: number | null;
  top10ConcentrationPct: number | null;
} {
  const topHolders: HolderSummary[] = [];

  for (const item of largestAccounts.slice(0, 10)) {
    const uiAmount =
      typeof item.uiAmount === "number" && Number.isFinite(item.uiAmount)
        ? item.uiAmount
        : item.uiAmountString
          ? Number(item.uiAmountString)
          : 0;
    if (!item.address || !Number.isFinite(uiAmount)) continue;

    const pctOfSupply =
      totalSupplyUi && totalSupplyUi > 0
        ? Number(((uiAmount / totalSupplyUi) * 100).toFixed(2))
        : null;

    topHolders.push({
      account: item.address,
      uiAmount,
      pctOfSupply,
    });
  }

  if (topHolders.length === 0 || !totalSupplyUi || totalSupplyUi <= 0) {
    return {
      topHolders,
      largestHolderPct: null,
      top10ConcentrationPct: null,
    };
  }

  const largestHolderPct = topHolders[0]?.pctOfSupply ?? null;
  const sumPct = topHolders.reduce((acc, holder) => acc + (holder.pctOfSupply ?? 0), 0);
  const top10ConcentrationPct = Number(Math.min(100, sumPct).toFixed(2));

  return {
    topHolders,
    largestHolderPct,
    top10ConcentrationPct,
  };
}

function sanitizeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "custom-rpc";
  }
}

function getTokenAccountsRpcCandidates(): string[] {
  const configured = process.env.SOLANA_RPC_URL?.trim();
  const rawList =
    configured && configured !== DEFAULT_SOLANA_RPC_URL
      ? [configured, DEFAULT_SOLANA_RPC_URL, PUBLICNODE_SOLANA_RPC_URL]
      : [DEFAULT_SOLANA_RPC_URL, PUBLICNODE_SOLANA_RPC_URL];

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const url of rawList) {
    if (url && !seen.has(url)) {
      seen.add(url);
      deduped.push(url);
    }
  }
  return deduped;
}

function getRpcCandidates(): string[] {
  const configured = process.env.SOLANA_RPC_URL?.trim();
  const rawList =
    configured && configured !== DEFAULT_SOLANA_RPC_URL
      ? [configured, PUBLICNODE_SOLANA_RPC_URL, DEFAULT_SOLANA_RPC_URL]
      : [PUBLICNODE_SOLANA_RPC_URL, DEFAULT_SOLANA_RPC_URL];

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const url of rawList) {
    if (url && !seen.has(url)) {
      seen.add(url);
      deduped.push(url);
    }
  }
  return deduped;
}

async function callSolanaRpcWithFallback<T>(
  candidates: string[],
  method: string,
  params: unknown[]
): Promise<{
  ok: boolean;
  result: T | null;
  error?: string;
  usedUrl: string | null;
  usedHost: string | null;
}> {
  const errors: string[] = [];

  for (const rpcUrl of candidates) {
    const host = sanitizeHost(rpcUrl);
    const res = await callSolanaRpc<T>(rpcUrl, method, params);
    if (res.ok) {
      return {
        ok: true,
        result: res.result,
        usedUrl: rpcUrl,
        usedHost: host,
      };
    }
    errors.push(`${host}: ${res.error ?? "RPC error"}`);
  }

  return {
    ok: false,
    result: null,
    error: errors.join(" | "),
    usedUrl: null,
    usedHost: null,
  };
}

export async function fetchSolanaSecurity(mintAddress: string): Promise<{
  onchainSecurity: OnchainSecurity;
  sources: EvidenceSource[];
}> {
  const candidates = getRpcCandidates();
  const now = new Date().toISOString();
  const sources: EvidenceSource[] = [];

  const accountRes = await callSolanaRpcWithFallback<ParsedMintInfoResult>(
    candidates,
    "getAccountInfo",
    [mintAddress, { encoding: "jsonParsed", commitment: "confirmed" }]
  );

  const orderedCandidates = accountRes.usedUrl
    ? [accountRes.usedUrl, ...candidates.filter((u) => u !== accountRes.usedUrl)]
    : candidates;

  const largestRes = await callSolanaRpcWithFallback<LargestAccountsResult>(
    orderedCandidates,
    "getTokenLargestAccounts",
    [mintAddress, { commitment: "confirmed" }]
  );

  const parsedMint = parseMintAccountInfo(accountRes.result?.value ?? null);

  let totalSupplyUi: number | null = rawAmountToUi(parsedMint.rawSupply, parsedMint.decimals);
  let decimals = parsedMint.decimals;

  if (totalSupplyUi === null && parsedMint.isValidMintAccount) {
    const supplyRes = await callSolanaRpcWithFallback<TokenSupplyResult>(
      orderedCandidates,
      "getTokenSupply",
      [mintAddress]
    );
    if (
      typeof supplyRes.result?.value?.uiAmount === "number" &&
      Number.isFinite(supplyRes.result.value.uiAmount)
    ) {
      totalSupplyUi = supplyRes.result.value.uiAmount;
    } else if (supplyRes.result?.value?.uiAmountString) {
      const parsedStr = Number(supplyRes.result.value.uiAmountString);
      if (Number.isFinite(parsedStr)) totalSupplyUi = parsedStr;
    }
    if (decimals === null) {
      decimals = supplyRes.result?.value?.decimals ?? null;
    }
  }

  const largestItems = Array.isArray(largestRes.result?.value) ? largestRes.result.value : [];
  const holderMetrics = computeHolderMetrics(largestItems, totalSupplyUi);

  sources.push({
    id: "rpc_mint",
    provider: "Solana Mainnet RPC",
    endpoint: "RPC: getAccountInfo (jsonParsed)",
    fetchedAt: now,
    status: !accountRes.ok
      ? "error"
      : parsedMint.isValidMintAccount
        ? "ok"
        : "not_found",
    summary: !accountRes.ok
      ? `getAccountInfo failed (${accountRes.error ?? "RPC error"}).`
      : !parsedMint.mintExists
        ? `Mint account ${mintAddress} does not exist on Solana Mainnet.`
        : !parsedMint.isValidMintAccount
          ? `Account exists (${parsedMint.tokenProgram}) but is not an SPL Mint account.`
          : `${parsedMint.tokenProgram} mint verified via ${accountRes.usedHost}. Mint authority: ${parsedMint.mintAuthorityRevoked ? "REVOKED" : "ACTIVE"}; Freeze authority: ${parsedMint.freezeAuthorityRevoked ? "REVOKED" : "ACTIVE"}.`,
    rawSnippet: accountRes.ok
      ? {
          rpc_host: accountRes.usedHost,
          owner_program: parsedMint.tokenProgram,
          mint_exists: parsedMint.mintExists,
          is_valid_mint: parsedMint.isValidMintAccount,
          mint_authority: parsedMint.mintAuthority,
          freeze_authority: parsedMint.freezeAuthority,
          decimals,
          raw_supply: parsedMint.rawSupply,
          extensions: parsedMint.extensions,
        }
      : { error: accountRes.error },
  });

  sources.push({
    id: "rpc_holders",
    provider: "Solana Mainnet RPC",
    endpoint: "RPC: getTokenLargestAccounts",
    fetchedAt: now,
    summary:
      largestRes.ok && holderMetrics.topHolders.length > 0
        ? `Top 10 accounts hold ${holderMetrics.top10ConcentrationPct ?? "N/A"}% of supply (largest: ${holderMetrics.largestHolderPct ?? "N/A"}%) via ${largestRes.usedHost}.`
        : `Holder distribution unavailable (${largestRes.error ?? "no accounts returned"}).`,
    status: largestRes.ok && holderMetrics.topHolders.length > 0 ? "ok" : largestRes.ok ? "not_found" : "error",
    rawSnippet: largestRes.ok
      ? {
          rpc_host: largestRes.usedHost,
          total_supply_ui: totalSupplyUi,
          largest_holder_pct: holderMetrics.largestHolderPct,
          top10_concentration_pct: holderMetrics.top10ConcentrationPct,
          top_3_accounts: holderMetrics.topHolders.slice(0, 3),
        }
      : { error: largestRes.error },
  });

  const rpcError = !accountRes.ok ? (accountRes.error ?? "Solana RPC request failed.") : null;

  const onchainSecurity: OnchainSecurity = {
    mintExists: parsedMint.mintExists,
    isValidMintAccount: parsedMint.isValidMintAccount,
    tokenProgram: parsedMint.tokenProgram,
    mintAuthority: parsedMint.mintAuthority,
    mintAuthorityRevoked: parsedMint.mintAuthorityRevoked,
    freezeAuthority: parsedMint.freezeAuthority,
    freezeAuthorityRevoked: parsedMint.freezeAuthorityRevoked,
    totalSupplyUi,
    decimals,
    topHolders: holderMetrics.topHolders,
    largestHolderPct: holderMetrics.largestHolderPct,
    top10ConcentrationPct: holderMetrics.top10ConcentrationPct,
    extensions: parsedMint.extensions,
    cgTopHolders: [],
    adjustedTop10ConcentrationPct: null,
    excludedHolderLabels: [],
    rpcError,
    rpcProviderHost: accountRes.usedHost,
  };

  return { onchainSecurity, sources };
}

// --- Batch Mint Security (Scout & Wallet Audit) ---

export interface BatchMintSecurity {
  mintAddress: string;
  exists: boolean;
  isValidMint: boolean;
  tokenProgram: "SPL Token" | "Token-2022" | "Unknown";
  mintAuthority: string | null;
  mintAuthorityRevoked: boolean | null;
  freezeAuthority: string | null;
  freezeAuthorityRevoked: boolean | null;
  decimals: number | null;
  rawSupply: string | null;
  extensions?: Token2022Extensions | null;
}

export async function fetchBatchMintSecurity(mintAddresses: string[]): Promise<{
  byMint: Map<string, BatchMintSecurity>;
  source: EvidenceSource;
}> {
  const deduped = Array.from(new Set(mintAddresses.filter(Boolean)));
  const byMint = new Map<string, BatchMintSecurity>();
  const now = new Date().toISOString();

  if (deduped.length === 0) {
    return {
      byMint,
      source: {
        id: "rpc_batch_mints",
        provider: "Solana Mainnet RPC",
        endpoint: "RPC: getMultipleAccounts (jsonParsed)",
        fetchedAt: now,
        status: "not_found",
        summary: "No mint addresses provided for batch RPC verification.",
      },
    };
  }

  const candidates = getRpcCandidates();
  let lastUsedHost: string | null = null;
  let lastError: string | undefined;
  let anySuccess = false;

  const chunkSize = 20;
  for (let i = 0; i < deduped.length; i += chunkSize) {
    const chunk = deduped.slice(i, i + chunkSize);
    const res = await callSolanaRpcWithFallback<MultipleAccountsResult>(
      candidates,
      "getMultipleAccounts",
      [chunk, { encoding: "jsonParsed", commitment: "confirmed" }]
    );

    if (res.ok && res.result?.value) {
      anySuccess = true;
      lastUsedHost = res.usedHost;
      for (let j = 0; j < chunk.length; j++) {
        const mintAddress = chunk[j];
        const parsed = parseMintAccountInfo(res.result.value[j] ?? null);
        byMint.set(mintAddress, {
          mintAddress,
          exists: parsed.mintExists,
          isValidMint: parsed.isValidMintAccount,
          tokenProgram: parsed.tokenProgram,
          mintAuthority: parsed.mintAuthority,
          mintAuthorityRevoked: parsed.mintAuthorityRevoked,
          freezeAuthority: parsed.freezeAuthority,
          freezeAuthorityRevoked: parsed.freezeAuthorityRevoked,
          decimals: parsed.decimals,
          rawSupply: parsed.rawSupply,
          extensions: parsed.extensions,
        });
      }
    } else {
      lastError = res.error;
    }
  }

  return {
    byMint,
    source: {
      id: "rpc_batch_mints",
      provider: "Solana Mainnet RPC",
      endpoint: "RPC: getMultipleAccounts (jsonParsed)",
      fetchedAt: now,
      status: anySuccess ? "ok" : "error",
      summary: anySuccess
        ? `Verified Mint & Freeze authorities for ${byMint.size}/${deduped.length} Solana mint(s) via ${lastUsedHost ?? "Solana RPC"}.`
        : `Batch mint check failed (${lastError ?? "RPC error"}).`,
      rawSnippet: anySuccess
        ? {
            rpc_host: lastUsedHost,
            verified_count: byMint.size,
            requested_count: deduped.length,
          }
        : { error: lastError },
    },
  };
}

// --- Wallet SPL & Token-2022 Holdings ---

export interface RawWalletTokenHolding {
  mintAddress: string;
  uiAmount: number;
  decimals: number;
  tokenProgram: "SPL Token" | "Token-2022";
}

export async function fetchWalletTokenAccounts(walletAddress: string): Promise<{
  solBalance: number | null;
  tokens: RawWalletTokenHolding[];
  tokenScanError: string | null;
  sources: EvidenceSource[];
}> {
  const candidates = getRpcCandidates();
  const tokenAccountsCandidates = getTokenAccountsRpcCandidates();
  const now = new Date().toISOString();

  const [balanceRes, splRes, token2022Res] = await Promise.all([
    callSolanaRpcWithFallback<BalanceResult>(candidates, "getBalance", [
      walletAddress,
      { commitment: "confirmed" },
    ]),
    callSolanaRpcWithFallback<TokenAccountsByOwnerResult>(
      tokenAccountsCandidates,
      "getTokenAccountsByOwner",
      [
        walletAddress,
        { programId: SPL_TOKEN_PROGRAM },
        { encoding: "jsonParsed", commitment: "confirmed" },
      ]
    ),
    callSolanaRpcWithFallback<TokenAccountsByOwnerResult>(
      tokenAccountsCandidates,
      "getTokenAccountsByOwner",
      [
        walletAddress,
        { programId: TOKEN_2022_PROGRAM },
        { encoding: "jsonParsed", commitment: "confirmed" },
      ]
    ),
  ]);

  const solBalance =
    balanceRes.ok && typeof balanceRes.result?.value === "number"
      ? Number((balanceRes.result.value / 1_000_000_000).toFixed(6))
      : null;

  const byMint = new Map<string, RawWalletTokenHolding>();

  function collectAccounts(
    res: { ok: boolean; result: TokenAccountsByOwnerResult | null },
    program: "SPL Token" | "Token-2022"
  ) {
    if (!res.ok || !Array.isArray(res.result?.value)) return;
    for (const item of res.result.value) {
      const info = item.account?.data?.parsed?.info;
      const mintAddress = info?.mint;
      const tokenAmount = info?.tokenAmount;
      if (!mintAddress || !tokenAmount) continue;

      const decimals = typeof tokenAmount.decimals === "number" ? tokenAmount.decimals : 0;
      const uiAmount =
        typeof tokenAmount.uiAmount === "number" && Number.isFinite(tokenAmount.uiAmount)
          ? tokenAmount.uiAmount
          : tokenAmount.uiAmountString
            ? Number(tokenAmount.uiAmountString)
            : 0;

      if (!Number.isFinite(uiAmount) || uiAmount <= 0) continue;
      // Filter out obvious NFTs (0 decimals with balance of 1)
      if (decimals === 0 && uiAmount === 1) continue;

      const existing = byMint.get(mintAddress);
      if (existing) {
        existing.uiAmount += uiAmount;
      } else {
        byMint.set(mintAddress, {
          mintAddress,
          uiAmount,
          decimals,
          tokenProgram: program,
        });
      }
    }
  }

  collectAccounts(splRes, "SPL Token");
  collectAccounts(token2022Res, "Token-2022");

  const tokens = Array.from(byMint.values())
    .sort((a, b) => b.uiAmount - a.uiAmount)
    .slice(0, 40);

  const sources: EvidenceSource[] = [
    {
      id: "rpc_wallet_balance",
      provider: "Solana Mainnet RPC",
      endpoint: "RPC: getBalance",
      fetchedAt: now,
      status: balanceRes.ok ? "ok" : "error",
      summary: balanceRes.ok
        ? `SOL balance: ${solBalance ?? 0} SOL via ${balanceRes.usedHost}.`
        : `getBalance failed (${balanceRes.error ?? "RPC error"}).`,
      rawSnippet: balanceRes.ok
        ? { rpc_host: balanceRes.usedHost, sol_balance: solBalance }
        : { error: balanceRes.error },
    },
    {
      id: "rpc_wallet_tokens",
      provider: "Solana Mainnet RPC",
      endpoint: "RPC: getTokenAccountsByOwner (SPL + Token-2022)",
      fetchedAt: now,
      status: splRes.ok || token2022Res.ok ? "ok" : "error",
      summary:
        splRes.ok || token2022Res.ok
          ? `Found ${tokens.length} non-zero fungible token account(s) across SPL Token & Token-2022.`
          : `getTokenAccountsByOwner failed (${splRes.error ?? token2022Res.error ?? "RPC error"}).`,
      rawSnippet: {
        token_count: tokens.length,
        spl_ok: splRes.ok,
        token2022_ok: token2022Res.ok,
      },
    },
  ];

  const tokenScanError =
    !splRes.ok && !token2022Res.ok
      ? `SPL & Token-2022 account scan unavailable (${splRes.error ?? token2022Res.error ?? "RPC error"}). Configure a dedicated SOLANA_RPC_URL (e.g. Helius/QuickNode) if public RPCs rate-limit getTokenAccountsByOwner.`
      : null;

  return { solBalance, tokens, tokenScanError, sources };
}

// --- Transaction Simulation (Pre-Trade Dry-Run) ---

interface SimulateTxResult {
  value?: {
    err?: unknown;
    logs?: string[] | null;
    unitsConsumed?: number | null;
  };
}

export async function simulateSolanaTransaction(base64Tx: string): Promise<{
  ok: boolean;
  err: unknown;
  unitsConsumed: number | null;
  logs: string[];
  rpcHost: string | null;
}> {
  const candidates = getRpcCandidates();
  const res = await callSolanaRpcWithFallback<SimulateTxResult>(
    candidates,
    "simulateTransaction",
    [
      base64Tx,
      {
        encoding: "base64",
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: "confirmed",
      },
    ]
  );

  if (!res.ok || !res.result?.value) {
    return {
      ok: false,
      err: res.error || "Simulation RPC failed",
      unitsConsumed: null,
      logs: [],
      rpcHost: res.usedHost,
    };
  }

  const val = res.result.value;
  return {
    ok: val.err === null || val.err === undefined,
    err: val.err ?? null,
    unitsConsumed: typeof val.unitsConsumed === "number" ? val.unitsConsumed : null,
    logs: Array.isArray(val.logs) ? val.logs : [],
    rpcHost: res.usedHost,
  };
}
