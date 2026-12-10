"use client";

import React, { useEffect, useState } from "react";
import type { ScoutMode, ScoutPoolItem, ScoutRunResult } from "@/lib/types";
import { localizeScoutReason } from "@/lib/i18n";
import { CitedText } from "./CitedText";
import { EvidenceSourcesPanel } from "./EvidenceSourcesPanel";
import { useI18n } from "./I18nProvider";
import { formatPct, formatUsd, shortenAddress } from "./format";

interface ScoutTabProps {
  onInspectToken: (mintAddress: string) => void;
  onGuardSwap: (mintAddress: string) => void;
}

export function ScoutTab({ onInspectToken, onGuardSwap }: ScoutTabProps) {
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<ScoutMode>("new_pools");
  const [minLiquidityUsd, setMinLiquidityUsd] = useState(25000);
  const [maxFdvToLiquidity, setMaxFdvToLiquidity] = useState(50);
  const [minBuySellRatio, setMinBuySellRatio] = useState(0.6);
  const [requireMintRevoked, setRequireMintRevoked] = useState(true);
  const [requireFreezeRevoked, setRequireFreezeRevoked] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState("");

  const [running, setRunning] = useState(false);
  const [autoWatch, setAutoWatch] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<ScoutRunResult | null>(null);
  const [history, setHistory] = useState<ScoutRunResult[]>([]);

  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const [highlightedSourceId, setHighlightedSourceId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/scout")
      .then((res) => res.json())
      .then((data: { history?: ScoutRunResult[] }) => {
        if (Array.isArray(data.history) && data.history.length > 0) {
          setHistory(data.history);
          setLatestRun(data.history[0]);
        }
      })
      .catch(() => {});
  }, []);

  async function runSweep() {
    if (running) return;
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/scout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          minLiquidityUsd,
          maxFdvToLiquidity,
          minBuySellRatio,
          requireMintRevoked,
          requireFreezeRevoked,
          maxPoolsToInspect: 10,
          webhookUrl: webhookUrl.trim() || undefined,
          locale,
        }),
      });
      const data = (await res.json()) as ScoutRunResult & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Scout sweep failed.");
        return;
      }
      setLatestRun(data);
      setHistory((prev) => [data, ...prev].slice(0, 10));
      setSourcesOpen(false);
      setExpandedSourceId(null);
    } catch {
      setErrorMsg("Network error while running /api/scout.");
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    if (!autoWatch) return;
    setCountdown(60);
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void runSweep();
          return 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoWatch,
    mode,
    minLiquidityUsd,
    maxFdvToLiquidity,
    minBuySellRatio,
    requireMintRevoked,
    requireFreezeRevoked,
    webhookUrl,
  ]);

  function jumpToCitation(citationId: string) {
    setSourcesOpen(true);
    setExpandedSourceId(citationId);
    setHighlightedSourceId(citationId);
    setTimeout(() => {
      const el = document.getElementById(`scout-source-${citationId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 70);
    setTimeout(() => {
      setHighlightedSourceId((prev) => (prev === citationId ? null : prev));
    }, 1700);
  }

  function renderPoolRow(pool: ScoutPoolItem, isPass: boolean) {
    return (
      <div
        key={`${pool.poolAddress}-${pool.mintAddress}`}
        className={`border-l-[3px] px-5 py-4 transition-colors hover:bg-well/35 ${
          isPass ? "border-l-safe" : "border-l-danger"
        }`}
      >
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  isPass
                    ? "border-safe-border bg-safe-soft text-safe"
                    : "border-danger-border bg-danger-soft text-danger"
                }`}
              >
                {pool.decision}
              </span>
              <span className="font-mono text-sm font-semibold text-ink">{pool.tokenSymbol}</span>
              <span className="truncate text-xs text-ink-secondary">{pool.poolName}</span>
              <span className="rounded-[2px] border border-rule bg-well px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-secondary">
                {pool.dex}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums-strict text-ink-muted">
              <span>Mint: {shortenAddress(pool.mintAddress)}</span>
              <span>Liq: {formatUsd(pool.reserveUsd, true)}</span>
              <span>24h Vol: {formatUsd(pool.volume24hUsd, true)}</span>
              <span>24h: {formatPct(pool.priceChange24hPct)}</span>
              <span>
                MintAuth:{" "}
                <strong
                  className={
                    pool.mintAuthorityRevoked === true
                      ? "text-safe"
                      : pool.mintAuthorityRevoked === false
                        ? "text-danger"
                        : "text-ink-muted"
                  }
                >
                  {pool.mintAuthorityRevoked === true
                    ? t.dossier.revokedSafe
                    : pool.mintAuthorityRevoked === false
                      ? t.dossier.activeRisk
                      : t.dossier.unknown}
                </strong>
              </span>
              <span>
                FreezeAuth:{" "}
                <strong
                  className={
                    pool.freezeAuthorityRevoked === true
                      ? "text-safe"
                      : pool.freezeAuthorityRevoked === false
                        ? "text-danger"
                        : "text-ink-muted"
                  }
                >
                  {pool.freezeAuthorityRevoked === true
                    ? t.dossier.revokedSafe
                    : pool.freezeAuthorityRevoked === false
                      ? t.dossier.activeRisk
                      : t.dossier.unknown}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
              {pool.reasons.map((r, i) => (
                <span key={i}>• {localizeScoutReason(r, locale)}</span>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onInspectToken(pool.mintAddress)}
              className="rounded-[3px] border border-rule-strong bg-sheet px-3 py-1.5 font-mono text-[11px] font-medium text-ink transition hover:border-brand hover:text-brand"
            >
              {t.scout.inspectDossier}
            </button>
            <button
              type="button"
              onClick={() => onGuardSwap(pool.mintAddress)}
              className="rounded-[3px] border border-brand/40 bg-brand-soft px-3 py-1.5 font-mono text-[11px] font-semibold text-brand transition hover:bg-brand hover:text-white"
            >
              {t.scout.guardSwap}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Policy & Autonomous Loop Controls */}
      <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rule px-5 py-5">
          <div>
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-brand">
              {t.scout.eyebrow}
            </div>
            <h2 className="mt-1 font-serif text-2xl font-medium tracking-tight text-ink">
              {t.scout.title}
            </h2>
            <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-ink-secondary sm:text-sm">
              {t.scout.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                const next = !autoWatch;
                setAutoWatch(next);
                if (next && !latestRun) void runSweep();
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-[4px] border px-3.5 py-2 font-mono text-xs font-semibold transition ${
                autoWatch
                  ? "border-safe-border bg-safe-soft text-safe"
                  : "border-rule-strong bg-well text-ink-secondary hover:bg-well-hover hover:text-ink"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  autoWatch ? "animate-pulse bg-safe" : "bg-ink-muted"
                }`}
              />
              {autoWatch ? `${t.scout.autoScoutOn} (${countdown}s)` : t.scout.startAutoScout}
            </button>

            <button
              type="button"
              disabled={running}
              onClick={() => void runSweep()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-[4px] bg-brand px-5 py-2 text-xs font-semibold text-white transition hover:bg-brand-hover active:translate-y-px disabled:opacity-50"
            >
              {running ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  {t.scout.sweeping}
                </>
              ) : (
                t.scout.runNow
              )}
            </button>
          </div>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block space-y-1.5">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.scout.feedMode}
              </span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as ScoutMode)}
                className="min-h-[40px] w-full rounded-[4px] border border-rule-strong bg-canvas px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
              >
                <option value="new_pools">{t.scout.modeNewPools}</option>
                <option value="trending">{t.scout.modeTrending}</option>
                <option value="high_volume">{t.scout.modeHighVolume}</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.scout.minLiquidity}
              </span>
              <input
                type="number"
                min={1000}
                step={5000}
                value={minLiquidityUsd}
                onChange={(e) => setMinLiquidityUsd(Number(e.target.value) || 1000)}
                className="min-h-[40px] w-full rounded-[4px] border border-rule-strong bg-canvas px-3 py-2 font-mono text-xs text-ink tabular-nums-strict focus:border-brand focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.scout.maxFdvLiq}
              </span>
              <input
                type="number"
                min={1}
                step={5}
                value={maxFdvToLiquidity}
                onChange={(e) => setMaxFdvToLiquidity(Number(e.target.value) || 50)}
                className="min-h-[40px] w-full rounded-[4px] border border-rule-strong bg-canvas px-3 py-2 font-mono text-xs text-ink tabular-nums-strict focus:border-brand focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.scout.minBuySell}
              </span>
              <input
                type="number"
                min={0}
                step={0.1}
                value={minBuySellRatio}
                onChange={(e) => setMinBuySellRatio(Number(e.target.value) || 0)}
                className="min-h-[40px] w-full rounded-[4px] border border-rule-strong bg-canvas px-3 py-2 font-mono text-xs text-ink tabular-nums-strict focus:border-brand focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-rule pt-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-secondary">
              <input
                type="checkbox"
                checked={requireMintRevoked}
                onChange={(e) => setRequireMintRevoked(e.target.checked)}
                className="h-4 w-4 rounded-[2px] border-rule-strong accent-brand"
              />
              {t.scout.requireMintRevoked}
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-secondary">
              <input
                type="checkbox"
                checked={requireFreezeRevoked}
                onChange={(e) => setRequireFreezeRevoked(e.target.checked)}
                className="h-4 w-4 rounded-[2px] border-rule-strong accent-brand"
              />
              {t.scout.requireFreezeRevoked}
            </label>

            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder={t.scout.webhookPlaceholder}
              className="min-h-[38px] min-w-[260px] flex-1 rounded-[4px] border border-rule-strong bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-muted focus:border-brand focus:outline-none"
            />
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

      {latestRun && (
        <div className="animate-dossier-enter space-y-6">
          {/* KPIs & Grounded Brief */}
          <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
            <div className="grid grid-cols-2 divide-x divide-y divide-rule border-b border-rule sm:grid-cols-4 sm:divide-y-0">
              <div className="p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  {t.scout.poolsScanned}
                </div>
                <div className="mt-1 font-serif text-3xl font-medium text-ink tabular-nums-strict">
                  {latestRun.scannedCount}
                </div>
              </div>

              <div className="bg-safe-soft/35 p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-safe">
                  {t.scout.passedPolicy}
                </div>
                <div className="mt-1 font-serif text-3xl font-medium text-safe tabular-nums-strict">
                  {latestRun.passed.length}
                </div>
              </div>

              <div className="bg-danger-soft/35 p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-danger">
                  {t.scout.autoBlocked}
                </div>
                <div className="mt-1 font-serif text-3xl font-medium text-danger tabular-nums-strict">
                  {latestRun.rejected.length}
                </div>
              </div>

              <div className="p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  {t.scout.lastSweep}
                </div>
                <div className="mt-1.5 font-mono text-sm font-semibold text-ink tabular-nums-strict">
                  {new Date(latestRun.ranAt).toLocaleTimeString()}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                  {latestRun.briefModel}
                </div>
              </div>
            </div>

            <div className="border-l-[3px] border-l-info bg-info-soft/35 p-5 text-xs leading-relaxed text-ink">
              <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-info">
                {t.scout.briefTitle}
              </div>
              <p className="max-w-[76ch] text-sm leading-relaxed text-ink-secondary">
                <CitedText text={latestRun.brief} onCitationClick={jumpToCitation} />
              </p>
              {latestRun.webhookDispatched && (
                <div className="mt-2 font-mono text-[11px] text-safe">
                  ✓ Alert dispatched to configured webhook.
                </div>
              )}
              {latestRun.webhookError && (
                <div className="mt-2 font-mono text-[11px] text-warn">
                  Webhook notice: {latestRun.webhookError}
                </div>
              )}
            </div>
          </section>

          {/* Passed Pools */}
          <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
            <div className="flex items-center justify-between border-b border-rule px-5 py-3.5">
              <h3 className="font-serif text-lg font-medium text-ink">
                {t.scout.passedTitle} ({latestRun.passed.length})
              </h3>
              <span className="font-mono text-[10px] uppercase tracking-wider text-safe">
                Verified Clear
              </span>
            </div>
            {latestRun.passed.length === 0 ? (
              <p className="p-5 text-xs text-ink-muted">
                {t.scout.noPassed}
              </p>
            ) : (
              <div className="divide-y divide-rule">
                {latestRun.passed.map((p) => renderPoolRow(p, true))}
              </div>
            )}
          </section>

          {/* Auto-Blocked Pools */}
          <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
            <div className="flex items-center justify-between border-b border-rule px-5 py-3.5">
              <h3 className="font-serif text-lg font-medium text-ink">
                {t.scout.blockedTitle} ({latestRun.rejected.length})
              </h3>
              <span className="font-mono text-[10px] uppercase tracking-wider text-danger">
                Guardrail Rejected
              </span>
            </div>
            {latestRun.rejected.length === 0 ? (
              <p className="p-5 text-xs text-ink-muted">{t.scout.noBlocked}</p>
            ) : (
              <div className="divide-y divide-rule">
                {latestRun.rejected.map((p) => renderPoolRow(p, false))}
              </div>
            )}
          </section>

          {/* Run Log */}
          {history.length > 1 && (
            <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
              <div className="border-b border-rule px-5 py-3.5">
                <h3 className="font-serif text-base font-medium text-ink">
                  {t.scout.runLogTitle} ({history.length})
                </h3>
              </div>
              <div className="divide-y divide-rule text-xs">
                {history.map((run) => (
                  <div
                    key={run.runId}
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5"
                  >
                    <span className="font-mono text-ink-muted">
                      {new Date(run.ranAt).toLocaleTimeString()} · {run.policy.mode}
                    </span>
                    <span className="font-mono text-ink-secondary tabular-nums-strict">
                      Scanned {run.scannedCount} ·{" "}
                      <strong className="text-safe">{run.passed.length} passed</strong> ·{" "}
                      <strong className="text-danger">{run.rejected.length} blocked</strong>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <EvidenceSourcesPanel
            sources={latestRun.sources}
            sourcesOpen={sourcesOpen}
            setSourcesOpen={setSourcesOpen}
            expandedSourceId={expandedSourceId}
            setExpandedSourceId={setExpandedSourceId}
            idPrefix="scout-source"
            highlightedSourceId={highlightedSourceId}
          />
        </div>
      )}
    </div>
  );
}
