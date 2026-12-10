export type EvidenceProvider =
  | "CoinGecko API"
  | "Solana Mainnet RPC"
  | "Jupiter Swap API";

export type EvidenceStatus = "ok" | "not_found" | "error";

export interface EvidenceSource {
  id: string;
  provider: EvidenceProvider;
  endpoint: string;
  fetchedAt: string;
  status: EvidenceStatus;
  summary: string;
  rawSnippet?: unknown;
}

export interface PoolSummary {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  priceChange24hPct: number | null;
  buys24h: number | null;
  sells24h: number | null;
  poolCreatedAt: string | null;
}

export interface OhlcvPoint {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PoolTradeItem {
  txHash: string;
  kind: "buy" | "sell";
  volumeUsd: number | null;
  priceUsd: number | null;
  fromAddress: string | null;
  blockTimestamp: string | null;
}

export interface PoolTradeSummary {
  poolAddress: string;
  recentTradeCount: number;
  buyVolumeUsd: number;
  sellVolumeUsd: number;
  netFlowUsd: number;
  largestTradeUsd: number | null;
  uniqueTraders: number;
  recentTrades: PoolTradeItem[];
}

export interface PeerTokenSummary {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  priceChange24hPct: number | null;
}

export interface CategoryComparables {
  categoryName: string;
  peers: PeerTokenSummary[];
}

export interface TokenIdentity {
  mintAddress: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  imageUrl: string | null;
  description: string | null;
  coingeckoCoinId: string | null;
  websites: string[];
  twitterHandle: string | null;
  telegramHandle: string | null;
  discordUrl: string | null;
  gtScore: number | null;
  categories: string[];
}

export interface MarketData {
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
  priceChange24hPct: number | null;
  athChangePct: number | null;
  buys24h: number | null;
  sells24h: number | null;
  buySellRatio24h: number | null;
  topPools: PoolSummary[];
  ohlcv24h: OhlcvPoint[];
  recentTrades?: PoolTradeSummary | null;
}

export interface HolderSummary {
  account: string;
  uiAmount: number;
  pctOfSupply: number | null;
}

export interface LabeledHolder {
  rank: number;
  address: string;
  label: string | null;
  amount: number | null;
  percentage: number | null;
  valueUsd: number | null;
  explorerUrl: string | null;
  isExcludedEntity: boolean;
}

export interface Token2022Extensions {
  permanentDelegate: string | null;
  transferFeeBps: number | null;
  transferHookProgram: string | null;
  nonTransferable: boolean;
  rawExtensionNames: string[];
}

export interface OnchainSecurity {
  mintExists: boolean;
  isValidMintAccount: boolean;
  tokenProgram: "SPL Token" | "Token-2022" | "Unknown";
  mintAuthority: string | null;
  mintAuthorityRevoked: boolean | null;
  freezeAuthority: string | null;
  freezeAuthorityRevoked: boolean | null;
  totalSupplyUi: number | null;
  decimals: number | null;
  topHolders: HolderSummary[];
  largestHolderPct: number | null;
  top10ConcentrationPct: number | null;
  extensions?: Token2022Extensions | null;
  cgTopHolders?: LabeledHolder[];
  adjustedTop10ConcentrationPct?: number | null;
  excludedHolderLabels?: string[];
  rpcError?: string | null;
  rpcProviderHost?: string | null;
}

export type RiskSeverity = "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type TrafficLight = "GREEN" | "YELLOW" | "RED";

export interface RiskFlag {
  id: string;
  severity: RiskSeverity;
  title: string;
  detail: string;
  citationIds: string[];
}

export interface RiskAssessment {
  score: number;
  trafficLight: TrafficLight;
  summaryLabel: string;
  flags: RiskFlag[];
}

export interface TokenSearchCandidate {
  mintAddress: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  dex: string | null;
  poolName: string | null;
}

export interface TokenDossier {
  query: string;
  resolvedFrom: "mint_address" | "pool_search";
  token: TokenIdentity;
  market: MarketData;
  categoryComparables: CategoryComparables | null;
  onchainSecurity: OnchainSecurity;
  risk: RiskAssessment;
  sources: EvidenceSource[];
  fetchedAt: string;
}

// --- Grounded Due-Diligence Memo Agent ---

export type MemoVerdict = "SAFE_TO_REVIEW" | "CAUTION" | "AVOID";

export interface MemoSection {
  title: string;
  bullets: string[];
}

export interface MemoVerification {
  status: "VERIFIED" | "PARTIAL" | "UNVERIFIED";
  totalCitations: number;
  validCitations: number;
  invalidCitations: string[];
  numericClaimsChecked: number;
  numericMatches: number;
  numericMismatches: string[];
}

export interface GroundedMemo {
  verdict: MemoVerdict;
  headline: string;
  executiveSummary: string;
  sections: MemoSection[];
  actionableGuardrail: string;
  citationsUsed: string[];
  verification: MemoVerification;
  model: string;
  generatedAt: string;
}

// --- Autonomous Pool Scout ---

export type ScoutMode = "new_pools" | "trending" | "high_volume";

export interface ScoutPolicy {
  mode: ScoutMode;
  minLiquidityUsd: number;
  requireMintRevoked: boolean;
  requireFreezeRevoked: boolean;
  maxFdvToLiquidity: number;
  minBuySellRatio: number;
  maxPoolsToInspect: number;
  webhookUrl?: string;
}

export type ScoutPoolDecision = "PASS" | "REJECT";

export interface ScoutPoolItem {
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
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  tokenProgram: string;
  decision: ScoutPoolDecision;
  reasons: string[];
  citationIds: string[];
}

export interface ScoutRunResult {
  runId: string;
  ranAt: string;
  policy: ScoutPolicy;
  scannedCount: number;
  passed: ScoutPoolItem[];
  rejected: ScoutPoolItem[];
  brief: string;
  briefModel: string;
  webhookDispatched: boolean;
  webhookError: string | null;
  sources: EvidenceSource[];
}

// --- Pre-Trade Swap Guard ---

export type GuardDecision = "ALLOW" | "WARN" | "BLOCK";

export interface JupiterQuoteSummary {
  inputMint: string;
  outputMint: string;
  inAmountRaw: string;
  outAmountRaw: string;
  outAmountUi: number | null;
  priceImpactPct: number | null;
  slippageBps: number;
  routeLabels: string[];
  rawQuote: unknown;
}

export interface GuardReason {
  severity: RiskSeverity;
  code: string;
  title: string;
  detail: string;
  citationIds: string[];
}

export interface SwapGuardResult {
  decision: GuardDecision;
  summary: string;
  inputMint: string;
  inputSymbol: string;
  inputAmountUi: number;
  inputPriceUsd: number | null;
  inputValueUsd: number | null;
  outputMint: string;
  outputSymbol: string;
  outputName: string;
  coingeckoPriceUsd: number | null;
  effectiveQuotePriceUsd: number | null;
  priceGapPct: number | null;
  jupiterQuote: JupiterQuoteSummary | null;
  dossier: TokenDossier;
  reasons: GuardReason[];
  sources: EvidenceSource[];
  evaluatedAt: string;
}

// --- Wallet Risk Audit ---

export interface WalletHolding {
  mintAddress: string;
  name?: string | null;
  symbol?: string | null;
  imageUrl?: string | null;
  uiAmount: number;
  decimals: number;
  tokenProgram: "SPL Token" | "Token-2022";
  priceUsd: number | null;
  valueUsd: number | null;
  reserveUsd?: number | null;
  priceChange24hPct?: number | null;
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  extensions?: Token2022Extensions | null;
  riskLevel: "SAFE" | "CAUTION" | "HIGH_RISK" | "UNVERIFIED";
  riskReasons: string[];
}

export interface WalletAuditResult {
  walletAddress: string;
  solBalance: number | null;
  solPriceUsd: number | null;
  solValueUsd: number | null;
  totalPortfolioUsd: number | null;
  totalTokensFound: number;
  highRiskCount: number;
  cautionCount: number;
  holdings: WalletHolding[];
  tokenScanWarning?: string | null;
  sources: EvidenceSource[];
  auditedAt: string;
}
