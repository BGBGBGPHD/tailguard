"use client";

import React, { useEffect, useState } from "react";
import type { WalletAuditResult } from "@/lib/types";
import { localizeWalletReason } from "@/lib/i18n";
import { EvidenceSourcesPanel } from "./EvidenceSourcesPanel";
import { useI18n } from "./I18nProvider";
import { DEMO_WALLET_ADDRESS, formatUsd, shortenAddress } from "./format";

interface PhantomProvider {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
}

interface WalletTabProps {
  externalWallet?: string | null;
  onExternalWalletConsumed?: () => void;
  onWalletAudited?: (walletAddress: string) => void;
  onInspectToken: (mintAddress: string) => void;
  onGuardSwap: (mintAddress: string) => void;
}

export function WalletTab({
  externalWallet,
  onExternalWalletConsumed,
  onWalletAudited,
  onInspectToken,
  onGuardSwap,
}: WalletTabProps) {
  const { t, locale } = useI18n();
  const [walletAddress, setWalletAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audit, setAudit] = useState<WalletAuditResult | null>(null);

  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);

  useEffect(() => {
    if (externalWallet) {
      void runAudit(externalWallet);
      onExternalWalletConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalWallet]);

  async function runAudit(targetAddress?: string) {
    const addr = (targetAddress ?? walletAddress).trim();
    if (!addr) return;
    setWalletAddress(addr);
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress: addr }),
      });
      const data = (await res.json()) as WalletAuditResult & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Wallet audit failed.");
        setAudit(null);
        return;
      }
      setAudit(data);
      onWalletAudited?.(data.walletAddress);
      setSourcesOpen(false);
      setExpandedSourceId(null);
    } catch {
      setErrorMsg("Network error while calling /api/wallet.");
    } finally {
      setLoading(false);
    }
  }

  async function connectPhantom() {
    const win = window as unknown as { solana?: PhantomProvider };
    if (!win.solana?.connect) {
      setErrorMsg(
        "Phantom wallet extension not detected in this browser. Paste any Solana wallet address or use the Demo Wallet below."
      );
      return;
    }
    try {
      const resp = await win.solana.connect();
      const pubkey = resp.publicKey.toString();
      await runAudit(pubkey);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Wallet connection cancelled.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Wallet Audit Console */}
      <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rule px-5 py-5">
          <div>
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-brand">
              {t.wallet.eyebrow}
            </div>
            <h2 className="mt-1 font-serif text-2xl font-medium tracking-tight text-ink">
              {t.wallet.title}
            </h2>
            <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-ink-secondary sm:text-sm">
              {t.wallet.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void connectPhantom()}
              className="min-h-[38px] rounded-[4px] border border-ink bg-ink px-4 py-2 font-mono text-xs font-semibold text-canvas transition hover:opacity-85 disabled:opacity-50"
            >
              {t.wallet.connectPhantom}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runAudit(DEMO_WALLET_ADDRESS)}
              className="min-h-[38px] rounded-[4px] border border-rule-strong bg-well px-4 py-2 font-mono text-xs font-medium text-ink transition hover:bg-well-hover disabled:opacity-50"
            >
              {t.wallet.loadDemo}
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAudit();
          }}
          className="flex flex-col gap-3 p-5 sm:flex-row"
        >
          <input
            type="text"
            value={walletAddress}
            onChange={(e) => setWalletAddress(e.target.value)}
            placeholder={t.wallet.placeholder}
            aria-label={t.wallet.title}
            className="min-h-[44px] flex-1 rounded-[4px] border border-rule-strong bg-canvas px-3.5 py-2.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-muted focus:border-brand focus:bg-sheet focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !walletAddress.trim()}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-[4px] bg-brand px-6 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover active:translate-y-px disabled:opacity-50"
          >
            {loading ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                {t.wallet.auditingBtn}
              </>
            ) : (
              t.wallet.auditBtn
            )}
          </button>
        </form>
      </section>

      {errorMsg && (
        <section
          role="alert"
          className="rounded-[6px] border border-danger-border border-l-[3px] border-l-danger bg-danger-soft p-4 text-xs text-danger sm:text-sm"
        >
          {errorMsg}
        </section>
      )}

      {audit && (
        <div className="animate-dossier-enter space-y-6">
          {/* Flat 4-Cell Portfolio Summary Strip */}
          <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
            <div className="grid grid-cols-2 divide-x divide-y divide-rule sm:grid-cols-4 sm:divide-y-0">
              <div className="p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  {t.wallet.portfolioValue}
                </div>
                <div className="mt-1 font-serif text-2xl font-medium text-ink tabular-nums-strict sm:text-3xl">
                  {formatUsd(audit.totalPortfolioUsd)}
                </div>
                <div className="mt-1 font-mono text-[11px] text-ink-muted">
                  {shortenAddress(audit.walletAddress)}
                </div>
              </div>

              <div className="p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  {t.wallet.solBalance}
                </div>
                <div className="mt-1 font-serif text-2xl font-medium text-ink tabular-nums-strict sm:text-3xl">
                  {audit.solBalance !== null ? `${audit.solBalance.toFixed(3)} SOL` : "N/A"}
                </div>
                <div className="mt-1 font-mono text-[11px] text-ink-muted">
                  {formatUsd(audit.solValueUsd)}
                </div>
              </div>

              <div className="bg-danger-soft/35 p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-danger">
                  {t.wallet.highRiskHoldings}
                </div>
                <div className="mt-1 font-serif text-2xl font-medium text-danger tabular-nums-strict sm:text-3xl">
                  {audit.highRiskCount}
                </div>
                <div className="mt-1 font-mono text-[10px] text-danger/80">
                  {t.wallet.activeFreezeNote}
                </div>
              </div>

              <div className="bg-warn-soft/35 p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-warn">
                  {t.wallet.cautionHoldings}
                </div>
                <div className="mt-1 font-serif text-2xl font-medium text-warn tabular-nums-strict sm:text-3xl">
                  {audit.cautionCount}
                </div>
                <div className="mt-1 font-mono text-[10px] text-warn/80">
                  Out of {audit.totalTokensFound} SPL tokens
                </div>
              </div>
            </div>
          </section>

          {/* Holdings Ledger Table */}
          <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-4">
              <h3 className="font-serif text-xl font-medium tracking-tight text-ink">
                {t.wallet.holdingsTitle} ({audit.holdings.length})
              </h3>
              <span className="font-mono text-[11px] text-ink-muted">
                {t.wallet.valuedVia}
              </span>
            </div>

            {audit.tokenScanWarning && (
              <div
                role="status"
                className="border-b border-warn-border border-l-[3px] border-l-warn bg-warn-soft/50 px-5 py-3 text-xs text-warn"
              >
                {audit.tokenScanWarning}
              </div>
            )}

            {audit.holdings.length === 0 ? (
              <p className="p-5 text-xs text-ink-muted">
                {t.wallet.noHoldings}
              </p>
            ) : (
              <div className="overflow-x-auto p-5">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-rule font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      <th className="pb-2.5 pr-4 font-medium">{t.wallet.colToken}</th>
                      <th className="pb-2.5 pr-4 font-medium">{t.wallet.colBalance}</th>
                      <th className="pb-2.5 pr-4 font-medium">{t.wallet.colValueAndLiq}</th>
                      <th className="pb-2.5 pr-4 font-medium">{t.wallet.colAuthorities}</th>
                      <th className="pb-2.5 pr-4 font-medium">{t.wallet.colRisk}</th>
                      <th className="pb-2.5 text-right font-medium">{t.wallet.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {audit.holdings.map((h) => (
                      <tr key={h.mintAddress} className="transition-colors hover:bg-well/35">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2.5">
                            {h.imageUrl ? (
                              <img
                                src={h.imageUrl}
                                alt={h.symbol || h.mintAddress}
                                className="h-7 w-7 shrink-0 rounded-[3px] border border-rule bg-well object-cover"
                              />
                            ) : (
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] border border-rule bg-well font-mono text-[10px] font-semibold text-ink-secondary">
                                {(h.symbol || "?").slice(0, 3)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <a
                                  href={`https://solscan.io/token/${encodeURIComponent(h.mintAddress)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="truncate font-semibold text-ink underline decoration-rule-strong underline-offset-2 hover:text-brand hover:decoration-brand"
                                >
                                  {h.name || shortenAddress(h.mintAddress)}
                                </a>
                                {h.symbol && (
                                  <span className="rounded-[2px] border border-rule bg-well px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary">
                                    ${h.symbol}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                                {shortenAddress(h.mintAddress)} · {h.tokenProgram}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums-strict text-ink">
                          {h.uiAmount.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums-strict">
                          <div className="font-semibold text-ink">{formatUsd(h.valueUsd)}</div>
                          <div className="text-[10px] text-ink-muted">
                            {h.priceUsd !== null ? `@ ${formatUsd(h.priceUsd)}` : "Unpriced"}
                            {h.reserveUsd !== null && h.reserveUsd !== undefined
                              ? ` · Liq ${formatUsd(h.reserveUsd, true)}`
                              : ""}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-[11px]">
                          <div>
                            Mint:{" "}
                            <span
                              className={
                                h.mintAuthorityRevoked === true
                                  ? "text-safe"
                                  : h.mintAuthorityRevoked === false
                                    ? "font-semibold text-danger"
                                    : "text-ink-muted"
                              }
                            >
                              {h.mintAuthorityRevoked === true
                                ? t.dossier.revokedSafe
                                : h.mintAuthorityRevoked === false
                                  ? t.dossier.activeRisk
                                  : "?"}
                            </span>
                          </div>
                          <div>
                            Freeze:{" "}
                            <span
                              className={
                                h.freezeAuthorityRevoked === true
                                  ? "text-safe"
                                  : h.freezeAuthorityRevoked === false
                                    ? "font-semibold text-danger"
                                    : "text-ink-muted"
                              }
                            >
                              {h.freezeAuthorityRevoked === true
                                ? t.dossier.revokedSafe
                                : h.freezeAuthorityRevoked === false
                                  ? t.dossier.activeRisk
                                  : "?"}
                            </span>
                          </div>
                          {h.extensions && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {h.extensions.permanentDelegate && (
                                <span className="rounded-[2px] border border-danger-border bg-danger-soft px-1 py-0.5 text-[9px] font-semibold text-danger">
                                  PermDelegate
                                </span>
                              )}
                              {h.extensions.nonTransferable && (
                                <span className="rounded-[2px] border border-danger-border bg-danger-soft px-1 py-0.5 text-[9px] font-semibold text-danger">
                                  NonTransferable
                                </span>
                              )}
                              {h.extensions.transferFeeBps !== null && h.extensions.transferFeeBps > 0 && (
                                <span className="rounded-[2px] border border-warn-border bg-warn-soft px-1 py-0.5 text-[9px] font-semibold text-warn">
                                  Fee {(h.extensions.transferFeeBps / 100).toFixed(1)}%
                                </span>
                              )}
                              {h.extensions.transferHookProgram && (
                                <span className="rounded-[2px] border border-warn-border bg-warn-soft px-1 py-0.5 text-[9px] font-semibold text-warn">
                                  TransferHook
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                              h.riskLevel === "SAFE"
                                ? "border-safe-border bg-safe-soft text-safe"
                                : h.riskLevel === "CAUTION"
                                  ? "border-warn-border bg-warn-soft text-warn"
                                  : h.riskLevel === "HIGH_RISK"
                                    ? "border-danger-border bg-danger-soft text-danger"
                                    : "border-rule bg-well text-ink-secondary"
                            }`}
                          >
                            {h.riskLevel}
                          </span>
                          <div className="mt-1 max-w-xs text-[11px] text-ink-secondary">
                            {h.riskReasons[0] ? localizeWalletReason(h.riskReasons[0], locale) : ""}
                          </div>
                        </td>
                        <td className="py-3 text-right">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onInspectToken(h.mintAddress)}
                              className="rounded-[3px] border border-rule-strong bg-sheet px-2.5 py-1 font-mono text-[11px] font-medium text-ink transition hover:border-brand hover:text-brand"
                            >
                              {t.wallet.dossierBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => onGuardSwap(h.mintAddress)}
                              className="rounded-[3px] border border-brand/40 bg-brand-soft px-2.5 py-1 font-mono text-[11px] font-semibold text-brand transition hover:bg-brand hover:text-white"
                            >
                              {t.wallet.guardBtn}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <EvidenceSourcesPanel
            sources={audit.sources}
            sourcesOpen={sourcesOpen}
            setSourcesOpen={setSourcesOpen}
            expandedSourceId={expandedSourceId}
            setExpandedSourceId={setExpandedSourceId}
            idPrefix="wallet-source"
          />
        </div>
      )}
    </div>
  );
}
