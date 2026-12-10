"use client";

import React, { useEffect, useState } from "react";
import type { GuardDecision, SwapGuardResult } from "@/lib/types";
import { localizeGuardReason, localizeGuardSummary } from "@/lib/i18n";
import { EvidenceSourcesPanel } from "./EvidenceSourcesPanel";
import { useI18n } from "./I18nProvider";
import {
  PRESET_TOKENS,
  base64ToBase58,
  formatPct,
  formatUsd,
  getSeverityBadge,
  shortenAddress,
} from "./format";

interface PhantomSwapProvider {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
  request?: (args: {
    method: string;
    params: { message: string };
  }) => Promise<{ signature?: string }>;
}

interface SimulationOutcome {
  ok: boolean;
  unitsConsumed: number | null;
  err: unknown;
  logs: string[];
  rpcHost: string | null;
  jupiterHost?: string;
}

interface SwapGuardTabProps {
  externalOutputMint?: string | null;
  onExternalMintConsumed?: () => void;
  onInspectDossier: (mintAddress: string) => void;
  onMintChecked?: (mintAddress: string) => void;
}

function getDecisionStyle(decision: GuardDecision) {
  if (decision === "ALLOW") {
    return {
      wrapper: "border-safe-border bg-safe-soft/45",
      badge: "border-safe-border bg-safe-soft text-safe",
      text: "text-safe",
    };
  }
  if (decision === "WARN") {
    return {
      wrapper: "border-warn-border bg-warn-soft/45",
      badge: "border-warn-border bg-warn-soft text-warn",
      text: "text-warn",
    };
  }
  return {
    wrapper: "border-danger-border bg-danger-soft/45",
    badge: "border-danger-border bg-danger-soft text-danger",
    text: "text-danger",
  };
}

function getLeftRuleClass(severity: "HIGH" | "MEDIUM" | "LOW" | "INFO") {
  switch (severity) {
    case "HIGH":
      return "border-l-[3px] border-l-danger";
    case "MEDIUM":
      return "border-l-[3px] border-l-warn";
    case "LOW":
      return "border-l-[3px] border-l-info";
    case "INFO":
      return "border-l-[3px] border-l-safe";
  }
}

export function SwapGuardTab({
  externalOutputMint,
  onExternalMintConsumed,
  onInspectDossier,
  onMintChecked,
}: SwapGuardTabProps) {
  const { t, locale } = useI18n();
  const [inputAsset, setInputAsset] = useState<"SOL" | "USDC">("SOL");
  const [inputAmountUi, setInputAmountUi] = useState("0.5");
  const [outputMint, setOutputMint] = useState(PRESET_TOKENS[0].mint);
  const [maxPriceGapPct, setMaxPriceGapPct] = useState(5);
  const [minSafetyScore, setMinSafetyScore] = useState(40);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<SwapGuardResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [simulating, setSimulating] = useState(false);
  const [simulation, setSimulation] = useState<SimulationOutcome | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [executingPhantom, setExecutingPhantom] = useState(false);
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [phantomError, setPhantomError] = useState<string | null>(null);

  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const [highlightedSourceId, setHighlightedSourceId] = useState<string | null>(null);

  useEffect(() => {
    if (externalOutputMint) {
      setOutputMint(externalOutputMint);
      onExternalMintConsumed?.();
      void runGuard(externalOutputMint);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOutputMint]);

  async function runGuard(overrideMint?: string) {
    const target = (overrideMint ?? outputMint).trim();
    if (!target) return;
    const amt = Number(inputAmountUi);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg("Enter a valid positive swap amount.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSimulation(null);
    setSimError(null);
    setTxSignature(null);
    setPhantomError(null);

    try {
      const res = await fetch("/api/guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inputMint: inputAsset,
          outputMint: target,
          inputAmountUi: amt,
          maxPriceGapPct,
          minSafetyScore,
        }),
      });

      const data = (await res.json()) as SwapGuardResult & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Swap guard check failed.");
        setResult(null);
        return;
      }

      setResult(data);
      setOutputMint(data.outputMint);
      onMintChecked?.(data.outputMint);
      setSourcesOpen(false);
      setExpandedSourceId(null);
    } catch {
      setErrorMsg("Network error while calling /api/guard.");
    } finally {
      setLoading(false);
    }
  }

  async function runSimulation() {
    if (!result || result.decision === "BLOCK") return;
    setSimulating(true);
    setSimError(null);
    setSimulation(null);

    try {
      const res = await fetch("/api/guard/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inputMint: inputAsset,
          outputMint: result.outputMint,
          inputAmountUi: result.inputAmountUi,
          maxPriceGapPct,
          minSafetyScore,
        }),
      });
      const data = (await res.json()) as SimulationOutcome & {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setSimError(data.message || data.error || "Swap simulation failed.");
        return;
      }
      setSimulation(data);
    } catch {
      setSimError("Network error while simulating swap transaction.");
    } finally {
      setSimulating(false);
    }
  }

  async function executeViaPhantom() {
    if (!result || result.decision === "BLOCK") return;
    setPhantomError(null);
    setTxSignature(null);

    const win = window as unknown as { solana?: PhantomSwapProvider };
    if (!win.solana?.connect || !win.solana?.request) {
      setPhantomError(
        "Phantom wallet extension not detected. Use Dry-Run Simulation above or share the Solana Blink URL."
      );
      return;
    }

    setExecutingPhantom(true);
    try {
      const conn = await win.solana.connect();
      const account = conn.publicKey.toString();
      const actionUrl = `/api/actions/guard?mint=${encodeURIComponent(
        result.outputMint
      )}&amount=${encodeURIComponent(String(result.inputAmountUi))}&inputMint=${encodeURIComponent(
        inputAsset
      )}`;

      const res = await fetch(actionUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account }),
      });

      const payload = (await res.json()) as { transaction?: string; message?: string };
      if (!res.ok || !payload.transaction) {
        setPhantomError(payload.message || "Failed to build guarded swap transaction.");
        return;
      }

      const base58Tx = base64ToBase58(payload.transaction);
      const sent = await win.solana.request({
        method: "signAndSendTransaction",
        params: { message: base58Tx },
      });
      if (sent?.signature) {
        setTxSignature(sent.signature);
      } else {
        setPhantomError("Wallet signed response did not include a transaction signature.");
      }
    } catch (err) {
      setPhantomError(err instanceof Error ? err.message : "Phantom execution cancelled or failed.");
    } finally {
      setExecutingPhantom(false);
    }
  }

  function jumpToCitation(citationId: string) {
    setSourcesOpen(true);
    setExpandedSourceId(citationId);
    setHighlightedSourceId(citationId);
    setTimeout(() => {
      const el = document.getElementById(`guard-source-${citationId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 70);
    setTimeout(() => {
      setHighlightedSourceId((prev) => (prev === citationId ? null : prev));
    }, 1700);
  }

  function copyText(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3005";
  const activeMint = result?.outputMint || outputMint.trim() || PRESET_TOKENS[0].mint;
  const blinkActionUrl = `${origin}/api/actions/guard?mint=${encodeURIComponent(activeMint)}`;
  const dialToUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(blinkActionUrl)}`;

  const curlSnippet = `curl -X POST ${origin}/api/guard \\
  -H "Content-Type: application/json" \\
  -d '{"inputMint":"${inputAsset}","outputMint":"${activeMint}","inputAmountUi":${Number(inputAmountUi) || 0.5},"maxPriceGapPct":${maxPriceGapPct},"minSafetyScore":${minSafetyScore}}'`;

  return (
    <div className="space-y-6">
      {/* Guard Form */}
      <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
        <div className="border-b border-rule px-5 py-5">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-brand">
            {t.guard.eyebrow}
          </div>
          <h2 className="mt-1 font-serif text-2xl font-medium tracking-tight text-ink">
            {t.guard.title}
          </h2>
          <p className="mt-1 max-w-[68ch] text-xs leading-relaxed text-ink-secondary sm:text-sm">
            {t.guard.subtitle}
          </p>
        </div>

        <div className="space-y-4 p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runGuard();
            }}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <label className="block space-y-1.5">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.guard.payAsset}
              </span>
              <select
                value={inputAsset}
                onChange={(e) => setInputAsset(e.target.value as "SOL" | "USDC")}
                className="min-h-[42px] w-full rounded-[4px] border border-rule-strong bg-canvas px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
              >
                <option value="SOL">SOL</option>
                <option value="USDC">USDC</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.guard.amount} ({inputAsset})
              </span>
              <input
                type="number"
                min="0.001"
                step="any"
                value={inputAmountUi}
                onChange={(e) => setInputAmountUi(e.target.value)}
                className="min-h-[42px] w-full rounded-[4px] border border-rule-strong bg-canvas px-3 py-2 font-mono text-xs text-ink tabular-nums-strict focus:border-brand focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5 lg:col-span-2">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.guard.targetMint}
              </span>
              <input
                type="text"
                value={outputMint}
                onChange={(e) => setOutputMint(e.target.value)}
                placeholder={t.guard.targetPlaceholder}
                className="min-h-[42px] w-full rounded-[4px] border border-rule-strong bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-muted focus:border-brand focus:outline-none"
              />
            </label>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={loading || !outputMint.trim()}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[4px] bg-brand px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover active:translate-y-px disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    {t.guard.checking}
                  </>
                ) : (
                  t.guard.checkSwap
                )}
              </button>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.guard.quickTarget}
              </span>
              {PRESET_TOKENS.map((preset) => (
                <button
                  key={preset.mint}
                  type="button"
                  onClick={() => {
                    setOutputMint(preset.mint);
                    void runGuard(preset.mint);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 font-mono text-xs font-semibold text-ink transition ${
                    preset.badge === "BLOCK_DEMO"
                      ? "border-danger-border/70 bg-danger-soft/35 hover:border-danger hover:bg-danger-soft"
                      : "border-rule-strong bg-well/60 hover:border-brand hover:bg-brand-soft"
                  }`}
                >
                  {preset.badge === "BLOCK_DEMO" && (
                    <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden="true" />
                  )}
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 font-mono text-[11px] text-ink-secondary">
                <span>{t.guard.maxPriceGap}</span>
                <input
                  type="number"
                  min={0.5}
                  max={50}
                  step={0.5}
                  value={maxPriceGapPct}
                  onChange={(e) => setMaxPriceGapPct(Number(e.target.value) || 5)}
                  className="w-16 rounded-[3px] border border-rule-strong bg-canvas px-2 py-1 text-center font-mono text-ink tabular-nums-strict focus:border-brand focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-2 font-mono text-[11px] text-ink-secondary">
                <span>{t.guard.minSafetyScore}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={minSafetyScore}
                  onChange={(e) => setMinSafetyScore(Number(e.target.value) || 40)}
                  className="w-16 rounded-[3px] border border-rule-strong bg-canvas px-2 py-1 text-center font-mono text-ink tabular-nums-strict focus:border-brand focus:outline-none"
                />
              </label>
            </div>
          </div>
        </div>
      </section>

      {errorMsg && (
        <section
          role="alert"
          className="rounded-[6px] border border-danger-border border-l-[3px] border-l-danger bg-danger-soft p-4 text-xs text-danger sm:text-sm"
        >
          {errorMsg}
        </section>
      )}

      {result && (
        <div className="animate-dossier-enter space-y-6">
          {/* Verdict Banner + Price Comparison Strip */}
          {(() => {
            const style = getDecisionStyle(result.decision);
            return (
              <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
                <div
                  className={`flex flex-col justify-between gap-5 border-b border-rule p-6 md:flex-row md:items-center ${style.wrapper}`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`rounded-[3px] border px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider ${style.badge}`}
                      >
                        {result.decision}
                      </span>
                      <h3 className="font-serif text-2xl font-medium tracking-tight text-ink">
                        {result.inputAmountUi} {result.inputSymbol} → {result.outputSymbol}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onInspectDossier(result.outputMint)}
                        className="rounded-[3px] border border-rule-strong bg-sheet px-2.5 py-1 font-mono text-[11px] font-medium text-ink transition hover:border-brand hover:text-brand"
                      >
                        {t.guard.viewDossier}
                      </button>
                    </div>
                    <p className="max-w-[68ch] text-sm text-ink-secondary">
                      {localizeGuardSummary(result, locale)}
                    </p>
                    <div className="font-mono text-xs text-ink-muted">
                      Output Mint: {shortenAddress(result.outputMint)} · Safety Score:{" "}
                      <span className="font-semibold text-ink">
                        {result.dossier.risk.score}/100 ({result.dossier.risk.trafficLight})
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 rounded-[4px] border border-rule bg-sheet px-5 py-3.5 text-left md:text-right">
                    <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
                      {t.guard.executionGap}
                    </div>
                    <div
                      className={`mt-1 font-serif text-4xl font-medium tabular-nums-strict ${style.text}`}
                    >
                      {result.priceGapPct !== null ? formatPct(result.priceGapPct) : "N/A"}
                    </div>
                  </div>
                </div>

                {/* 4-Cell Price Comparison Strip */}
                <div className="grid grid-cols-2 divide-x divide-y divide-rule sm:grid-cols-4 sm:divide-y-0">
                  <div className="p-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      {t.guard.cgBenchmark}
                    </div>
                    <div className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums-strict">
                      {formatUsd(result.coingeckoPriceUsd)}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-safe">
                      CoinGecko Onchain API
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      {t.guard.jupQuote}
                    </div>
                    <div className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums-strict">
                      {formatUsd(result.effectiveQuotePriceUsd)}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                      Est. Out:{" "}
                      {result.jupiterQuote?.outAmountUi !== null &&
                      result.jupiterQuote?.outAmountUi !== undefined
                        ? `${result.jupiterQuote.outAmountUi.toLocaleString(undefined, {
                            maximumFractionDigits: 4,
                          })} ${result.outputSymbol}`
                        : "N/A"}
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      {t.guard.jupImpact}
                    </div>
                    <div className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums-strict">
                      {result.jupiterQuote?.priceImpactPct !== null &&
                      result.jupiterQuote?.priceImpactPct !== undefined
                        ? `${result.jupiterQuote.priceImpactPct.toFixed(3)}%`
                        : "N/A"}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                      Input Value: {formatUsd(result.inputValueUsd)}
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      {t.guard.jupRoutes}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {result.jupiterQuote && result.jupiterQuote.routeLabels.length > 0 ? (
                        result.jupiterQuote.routeLabels.map((label) => (
                          <span
                            key={label}
                            className="rounded-[2px] border border-info-border bg-info-soft px-2 py-0.5 font-mono text-[11px] font-medium text-info"
                          >
                            {label}
                          </span>
                        ))
                      ) : (
                        <span className="font-mono text-xs text-ink-muted">{t.guard.noRoute}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Guarded Execution Bar */}
                <div className="border-t border-rule bg-well/45 px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="font-mono text-[11px] text-ink-secondary">
                      {result.decision === "BLOCK"
                        ? t.guard.execLockedHint
                        : t.guard.execClearedHint}
                    </div>

                    {result.decision === "BLOCK" ? (
                      <button
                        type="button"
                        disabled
                        className="cursor-not-allowed rounded-[4px] border border-danger-border bg-danger-soft px-4 py-2 font-mono text-xs font-bold text-danger opacity-85"
                      >
                        {t.guard.hardBlockedBtn}
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={simulating || !result.jupiterQuote}
                          onClick={() => void runSimulation()}
                          className="rounded-[4px] border border-rule-strong bg-sheet px-4 py-2 font-mono text-xs font-semibold text-ink transition hover:border-brand hover:text-brand disabled:opacity-50"
                        >
                          {simulating ? t.guard.simulatingBtn : t.guard.simulateBtn}
                        </button>
                        <button
                          type="button"
                          disabled={executingPhantom || !result.jupiterQuote}
                          onClick={() => void executeViaPhantom()}
                          className="rounded-[4px] bg-brand px-4 py-2 font-mono text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50"
                        >
                          {executingPhantom
                            ? t.guard.waitingPhantomBtn
                            : t.guard.phantomBtn}
                        </button>
                      </div>
                    )}
                  </div>

                  {simError && (
                    <div className="mt-3 rounded-[4px] border border-danger-border bg-danger-soft p-3 font-mono text-xs text-danger">
                      {simError}
                    </div>
                  )}

                  {phantomError && (
                    <div className="mt-3 rounded-[4px] border border-warn-border bg-warn-soft p-3 font-mono text-xs text-warn">
                      {phantomError}
                    </div>
                  )}

                  {txSignature && (
                    <div className="mt-3 rounded-[4px] border border-safe-border bg-safe-soft p-3 font-mono text-xs text-safe">
                      ✓ Guarded swap submitted!{" "}
                      <a
                        href={`https://solscan.io/tx/${encodeURIComponent(txSignature)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline underline-offset-2"
                      >
                        View on Solscan ({shortenAddress(txSignature)}) ↗
                      </a>
                    </div>
                  )}

                  {simulation && (
                    <div className="mt-3 space-y-2 rounded-[4px] border border-rule bg-sheet p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                        <span
                          className={`font-semibold ${
                            simulation.ok ? "text-safe" : "text-danger"
                          }`}
                        >
                          {simulation.ok ? t.guard.simSuccess : t.guard.simError}
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          {simulation.unitsConsumed !== null
                            ? `${simulation.unitsConsumed.toLocaleString()} Compute Units`
                            : "CU N/A"}
                          {simulation.rpcHost ? ` · via ${simulation.rpcHost}` : ""}
                        </span>
                      </div>
                      {simulation.logs.length > 0 && (
                        <pre className="max-h-36 overflow-auto rounded-[3px] border border-rule bg-canvas p-2.5 font-mono text-[10px] leading-relaxed text-ink-secondary">
                          {simulation.logs.join("\n")}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              </section>
            );
          })()}

          {/* Pre-Trade Guardrail Evaluation Ledger */}
          <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
            <div className="border-b border-rule px-5 py-4">
              <h3 className="font-serif text-xl font-medium tracking-tight text-ink">
                {t.guard.guardrailLedger}
              </h3>
            </div>
            <div className="divide-y divide-rule">
              {result.reasons.map((reason) => {
                const localized = localizeGuardReason(reason, locale);
                return (
                <div
                  key={reason.code}
                  className={`flex flex-col justify-between gap-3 px-5 py-4 transition-colors hover:bg-well/35 sm:flex-row sm:items-center ${getLeftRuleClass(
                    reason.severity
                  )}`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${getSeverityBadge(
                          reason.severity
                        )}`}
                      >
                        {reason.severity}
                      </span>
                      <span className="text-sm font-semibold text-ink">{localized.title}</span>
                    </div>
                    <p className="max-w-[68ch] text-xs leading-relaxed text-ink-secondary">
                      {localized.detail}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    {reason.citationIds.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => jumpToCitation(cid)}
                        className="inline-flex min-h-[30px] items-center rounded-[3px] border border-rule-strong bg-well px-2.5 py-1 font-mono text-[11px] font-semibold text-ink transition hover:border-brand hover:bg-brand-soft hover:text-brand"
                      >
                        [{cid}]
                      </button>
                    ))}
                  </div>
                </div>
                );
              })}
            </div>
          </section>

          <EvidenceSourcesPanel
            sources={result.sources}
            sourcesOpen={sourcesOpen}
            setSourcesOpen={setSourcesOpen}
            expandedSourceId={expandedSourceId}
            setExpandedSourceId={setExpandedSourceId}
            idPrefix="guard-source"
            highlightedSourceId={highlightedSourceId}
          />
        </div>
      )}

      {/* Solana Blink & AI Agent Guardrail API */}
      <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
          <div>
            <h3 className="font-serif text-xl font-medium tracking-tight text-ink">
              {t.guard.blinkTitle}
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              {t.guard.blinkSubtitle}
            </p>
          </div>
          <a
            href={dialToUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-[3px] border border-rule-strong bg-well px-3 py-1.5 font-mono text-[11px] font-semibold text-ink transition hover:border-brand hover:text-brand"
          >
            {t.guard.openDialTo}
          </a>
        </div>

        <div className="grid divide-y divide-rule lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <div className="space-y-2 p-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.guard.blinkEndpoint}
              </span>
              <button
                type="button"
                onClick={() => copyText("blink", blinkActionUrl)}
                className="rounded-[3px] border border-rule-strong bg-well px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink transition hover:bg-well-hover"
              >
                {copiedKey === "blink" ? t.guard.copied : t.guard.copyUrl}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-[4px] border border-rule bg-well/70 p-3 font-mono text-[11px] text-ink">
              {blinkActionUrl}
            </pre>
          </div>

          <div className="space-y-2 p-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.guard.agentCall}
              </span>
              <button
                type="button"
                onClick={() => copyText("curl", curlSnippet)}
                className="rounded-[3px] border border-rule-strong bg-well px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink transition hover:bg-well-hover"
              >
                {copiedKey === "curl" ? t.guard.copied : t.guard.copyCurl}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-[4px] border border-rule bg-well/70 p-3 font-mono text-[11px] text-ink">
              {curlSnippet}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
