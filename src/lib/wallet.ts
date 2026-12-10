import { fetchBatchSolanaTokensMeta, isSolanaAddress } from "./coingecko";
import { assignCitationIds } from "./dossier";
import { WSOL_MINT } from "./guard";
import { fetchBatchMintSecurity, fetchWalletTokenAccounts } from "./solana";
import type { EvidenceSource, WalletAuditResult, WalletHolding } from "./types";

export class InvalidWalletError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidWalletError";
  }
}

export async function auditSolanaWallet(rawAddress: string): Promise<WalletAuditResult> {
  const walletAddress = rawAddress.trim();
  if (!isSolanaAddress(walletAddress)) {
    throw new InvalidWalletError(`"${walletAddress}" is not a valid Solana wallet address.`);
  }

  const accountData = await fetchWalletTokenAccounts(walletAddress);
  const tokenMints = accountData.tokens.map((t) => t.mintAddress);

  const [metaRes, securityRes] = await Promise.all([
    fetchBatchSolanaTokensMeta([WSOL_MINT, ...tokenMints]),
    fetchBatchMintSecurity(tokenMints),
  ]);

  const solPriceUsd = metaRes.byMint.get(WSOL_MINT)?.priceUsd ?? null;
  const solValueUsd =
    accountData.solBalance !== null && solPriceUsd !== null
      ? Number((accountData.solBalance * solPriceUsd).toFixed(2))
      : null;

  let tokensTotalUsd = 0;
  let hasPricedToken = false;
  let highRiskCount = 0;
  let cautionCount = 0;

  const holdings: WalletHolding[] = accountData.tokens.map((t) => {
    const meta = metaRes.byMint.get(t.mintAddress);
    const priceUsd = meta?.priceUsd ?? null;
    const reserveUsd = meta?.reserveUsd ?? null;
    const valueUsd =
      priceUsd !== null ? Number((t.uiAmount * priceUsd).toFixed(2)) : null;

    if (valueUsd !== null) {
      tokensTotalUsd += valueUsd;
      hasPricedToken = true;
    }

    const sec = securityRes.byMint.get(t.mintAddress);
    const mintAuthorityRevoked = sec?.mintAuthorityRevoked ?? null;
    const freezeAuthorityRevoked = sec?.freezeAuthorityRevoked ?? null;
    const extensions = sec?.extensions ?? null;
    const riskReasons: string[] = [];

    let riskLevel: WalletHolding["riskLevel"] = "SAFE";
    if (!sec || !sec.isValidMint) {
      riskLevel = "UNVERIFIED";
      riskReasons.push("Mint account could not be verified on Solana RPC.");
    } else {
      if (freezeAuthorityRevoked === false) {
        riskLevel = "HIGH_RISK";
        riskReasons.push("Freeze authority ACTIVE (honeypot/freeze exposure).");
      }
      if (extensions?.permanentDelegate) {
        riskLevel = "HIGH_RISK";
        riskReasons.push("Token-2022 Permanent Delegate ACTIVE (wallet drain risk).");
      }
      if (extensions?.nonTransferable) {
        riskLevel = "HIGH_RISK";
        riskReasons.push("Token-2022 Non-Transferable (cannot sell).");
      }
      if (extensions?.transferFeeBps !== null && extensions?.transferFeeBps !== undefined && extensions.transferFeeBps >= 1000) {
        riskLevel = "HIGH_RISK";
        riskReasons.push(
          `Token-2022 transfer fee ${(extensions.transferFeeBps / 100).toFixed(1)}% (>= 10%).`
        );
      }

      if (mintAuthorityRevoked === false) {
        if (riskLevel !== "HIGH_RISK") riskLevel = "CAUTION";
        riskReasons.push("Mint authority ACTIVE (supply inflation exposure).");
      }
      if (reserveUsd !== null && reserveUsd < 25_000) {
        if (riskLevel === "SAFE") riskLevel = "CAUTION";
        riskReasons.push("Critically thin DEX liquidity (< $25K).");
      }
      if (priceUsd === null) {
        if (riskLevel === "SAFE") riskLevel = "CAUTION";
        riskReasons.push("No CoinGecko on-chain price indexed (thin or unverified liquidity).");
      }
      if (riskLevel === "SAFE") {
        riskReasons.push("Mint & Freeze authorities revoked; priced with active DEX liquidity.");
      }
    }

    if (riskLevel === "HIGH_RISK") highRiskCount++;
    else if (riskLevel === "CAUTION") cautionCount++;

    return {
      mintAddress: t.mintAddress,
      name: meta?.name ?? null,
      symbol: meta?.symbol ?? null,
      imageUrl: meta?.imageUrl ?? null,
      uiAmount: t.uiAmount,
      decimals: t.decimals,
      tokenProgram: t.tokenProgram,
      priceUsd,
      valueUsd,
      reserveUsd,
      mintAuthorityRevoked,
      freezeAuthorityRevoked,
      extensions,
      riskLevel,
      riskReasons,
    };
  });

  const riskRank: Record<WalletHolding["riskLevel"], number> = {
    HIGH_RISK: 0,
    CAUTION: 1,
    UNVERIFIED: 2,
    SAFE: 3,
  };

  holdings.sort((a, b) => {
    const valDiff = (b.valueUsd ?? -1) - (a.valueUsd ?? -1);
    if (valDiff !== 0) return valDiff;
    return riskRank[a.riskLevel] - riskRank[b.riskLevel];
  });

  const totalPortfolioUsd =
    solValueUsd !== null || hasPricedToken
      ? Number(((solValueUsd ?? 0) + tokensTotalUsd).toFixed(2))
      : null;

  const rawSources: EvidenceSource[] = [
    ...accountData.sources,
    ...metaRes.sources,
    securityRes.source,
  ];
  const { numberedSources } = assignCitationIds(rawSources);

  return {
    walletAddress,
    solBalance: accountData.solBalance,
    solPriceUsd,
    solValueUsd,
    totalPortfolioUsd,
    totalTokensFound: holdings.length,
    highRiskCount,
    cautionCount,
    holdings,
    tokenScanWarning: accountData.tokenScanError,
    sources: numberedSources,
    auditedAt: new Date().toISOString(),
  };
}
