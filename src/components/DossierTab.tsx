"use client";

import React, { useEffect, useRef, useState } from "react";
import { OhlcvChart } from "@/components/OhlcvChart";
import { ScanProgress } from "@/components/ScanProgress";
import { ScoreGauge } from "@/components/ScoreGauge";
import {
  computeFdvToLiquidity,
  formatCompactNumber,
  formatUtcTimestamp,
  sanitizeHttpUrl,
} from "@/lib/format";
import type {
  GroundedMemo,
  RiskFlag,
  TokenDossier,
  TokenSearchCandidate,
  TrafficLight,
} from "@/lib/types";
import { localizeRiskFlag } from "@/lib/i18n";
import { CitedText } from "./CitedText";
import { EvidenceSourcesPanel } from "./EvidenceSourcesPanel";
import { useI18n } from "./I18nProvider";
import {
  PRESET_TOKENS,
  SOLANA_ADDRESS_RE,
  formatPct,
  formatUsd,
  shortenAddress,
} from "./format";

interface DossierTabProps {
  externalQuery?: string | null;
  onExternalQueryConsumed?: () => void;
  onOpenSwapGuard: (mintAddress: string) => void;
  onMintLoaded?: (mintAddress: string) => void;
}

const PROTOCOL_INDEX = [
  {
    step: "01",
    title: "Mint & Freeze Authority Audit",
    detail: "Reads live SPL / Token-2022 state directly from Solana Mainnet RPC.",
  },
  {
    step: "02",
    title: "LP-Adjusted Holder Concentration",
    detail: "Excludes known LP vaults & CEX wallets before flagging whale risk.",
  },
  {
    step: "03",
    title: "Grounded AI Memo & Raw Citations",
    detail: "Audits every claim and number against [S1–Sn] JSON evidence payloads.",
  },
];

function getTrafficLightMeta(light: TrafficLight) {
  if (light === "GREEN") {
    return {
      stampClass: "border-safe-border bg-safe-soft text-safe",
      label: "LOWER RISK · GREEN",
    };
  }
  if (light === "YELLOW") {
    return {
      stampClass: "border-warn-border bg-warn-soft text-warn",
      label: "CAUTION · YELLOW",
    };
  }
  return {
    stampClass: "border-danger-border bg-danger-soft text-danger",
    label: "HIGH RISK · RED",
  };
}

function getSeverityMeta(severity: RiskFlag["severity"]) {
  switch (severity) {
    case "HIGH":
      return {
        borderLeft: "border-l-[3px] border-l-danger",
        badge: "border-danger-border bg-danger-soft text-danger",
        label: "HIGH",
      };
    case "MEDIUM":
      return {
        borderLeft: "border-l-[3px] border-l-warn",
        badge: "border-warn-border bg-warn-soft text-warn",
        label: "MEDIUM",
      };
    case "LOW":
      return {
        borderLeft: "border-l-[3px] border-l-info",
        badge: "border-info-border bg-info-soft text-info",
        label: "LOW",
      };
    case "INFO":
      return {
        borderLeft: "border-l-[3px] border-l-safe",
        badge: "border-safe-border bg-safe-soft text-safe",
        label: "VERIFIED",
      };
  }
}

function TrafficStampIcon({ light }: { light: TrafficLight }) {
  if (light === "GREEN") {
    return (
      <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M5.2 8.2 7 10l3.8-4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="square"
        />
      </svg>
    );
  }
  if (light === "YELLOW") {
    return (
      <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 2.2 14.2 13H1.8L8 2.2Z" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M8 6.2v3.2M8 11.2v.4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="square"
        />
      </svg>
    );
  }
  return (
    <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="m5.5 5.5 5 5m0-5-5 5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
    </svg>
  );
}

export function DossierTab({
  externalQuery,
  onExternalQueryConsumed,
  onOpenSwapGuard,
  onMintLoaded,
}: DossierTabProps) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [activeScanQuery, setActiveScanQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [dossier, setDossier] = useState<TokenDossier | null>(null);
  const [memo, setMemo] = useState<GroundedMemo | null>(null);
  const [memoLoading, setMemoLoading] = useState(false);
  const [copiedBlink, setCopiedBlink] = useState(false);
  const [copiedMint, setCopiedMint] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const [highlightedSourceId, setHighlightedSourceId] = useState<string | null>(null);

  const [candidates, setCandidates] = useState<TokenSearchCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const suppressSearchRef = useRef(false);
  const lastMemoLocaleRef = useRef<string>(locale);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    function handleSlashFocus(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || target?.isContentEditable) return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", handleSlashFocus);
    return () => window.removeEventListener("keydown", handleSlashFocus);
  }, []);

  useEffect(() => {
    if (externalQuery) {
      void runScan(externalQuery);
      onExternalQueryConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalQuery]);

  useEffect(() => {
    const trimmed = query.trim();
    if (suppressSearchRef.current) {
      suppressSearchRef.current = false;
      return;
    }

    if (trimmed.length < 2 || SOLANA_ADDRESS_RE.test(trimmed)) {
      setCandidates([]);
      setDropdownOpen(false);
      setSearching(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          setCandidates([]);
          setDropdownOpen(false);
          return;
        }
        const data = (await res.json()) as { candidates?: TokenSearchCandidate[] };
        const list = Array.isArray(data.candidates) ? data.candidates : [];
        setCandidates(list);
        setDropdownOpen(list.length > 0);
        setActiveIndex(list.length > 0 ? 0 : -1);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCandidates([]);
        setDropdownOpen(false);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function generateMemoForDossier(targetDossier: TokenDossier, targetLocale = locale) {
    setMemoLoading(true);
    lastMemoLocaleRef.current = targetLocale;
    try {
      const res = await fetch("/api/memo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dossier: targetDossier, locale: targetLocale }),
      });
      if (res.ok) {
        const data = (await res.json()) as GroundedMemo;
        setMemo(data);
      }
    } catch {
      // Non-fatal: dossier remains visible
    } finally {
      setMemoLoading(false);
    }
  }

  useEffect(() => {
    if (dossier && lastMemoLocaleRef.current !== locale) {
      void generateMemoForDossier(dossier, locale);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  async function runScan(targetQuery: string) {
    const trimmed = targetQuery.trim();
    if (!trimmed) return;

    suppressSearchRef.current = true;
    setDropdownOpen(false);
    setActiveIndex(-1);
    setQuery(trimmed);
    setActiveScanQuery(trimmed);
    setLoading(true);
    setErrorMsg(null);
    setErrorCode(null);
    setMemo(null);

    try {
      const response = await fetch("/api/dossier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
      });

      const payload = (await response.json()) as TokenDossier & {
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        setErrorCode(payload.code ?? null);
        setErrorMsg(payload.error || "Unable to fetch token dossier.");
        setDossier(null);
        return;
      }

      setDossier(payload);
      onMintLoaded?.(payload.token.mintAddress);
      setSourcesOpen(false);
      setExpandedSourceId(null);
      void generateMemoForDossier(payload);
    } catch {
      setErrorMsg(
        "Network error while reaching /api/dossier. Check local server status and try again."
      );
      setDossier(null);
    } finally {
      setLoading(false);
    }
  }

  function selectCandidate(candidate: TokenSearchCandidate) {
    setDropdownOpen(false);
    setCandidates([]);
    setActiveIndex(-1);
    void runScan(candidate.mintAddress);
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!dropdownOpen || candidates.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % candidates.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? candidates.length - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0 && activeIndex < candidates.length) {
      e.preventDefault();
      selectCandidate(candidates[activeIndex]);
    } else if (e.key === "Escape") {
      setDropdownOpen(false);
      setActiveIndex(-1);
    }
  }

  function jumpToCitation(citationId: string) {
    setSourcesOpen(true);
    setExpandedSourceId(citationId);
    setHighlightedSourceId(citationId);
    setTimeout(() => {
      const el = document.getElementById(`dossier-source-${citationId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    setTimeout(() => {
      setHighlightedSourceId((prev) => (prev === citationId ? null : prev));
    }, 1700);
  }

  function jumpToAppendix() {
    setSourcesOpen(true);
    setTimeout(() => {
      document
        .getElementById("dossier-source-appendix")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  function copyBlinkUrl(mintAddress: string) {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3005";
    const blinkUrl = `${origin}/api/actions/guard?mint=${mintAddress}`;
    void navigator.clipboard?.writeText(blinkUrl);
    setCopiedBlink(true);
    setTimeout(() => setCopiedBlink(false), 1800);
  }

  async function handleCopyMint(mintAddress: string) {
    try {
      await navigator.clipboard.writeText(mintAddress);
      setCopiedMint(true);
      setTimeout(() => setCopiedMint(false), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  async function copyMarkdownReport() {
    if (!dossier || !memo) return;
    const sym = dossier.token.symbol || dossier.token.name || "Token";
    const lines: string[] = [
      `# TailGuard Due-Diligence Report: ${dossier.token.name ?? sym} ($${sym})`,
      ``,
      `- **Mint Address:** \`${dossier.token.mintAddress}\``,
      `- **Token Program:** ${dossier.onchainSecurity.tokenProgram}`,
      `- **Safety Score:** ${dossier.risk.score}/100 (${dossier.risk.trafficLight} — ${dossier.risk.summaryLabel})`,
      `- **AI Verdict:** ${memo.verdict.replace(/_/g, " ")} (${memo.model})`,
      `- **Citation Audit:** ${memo.verification.status} (${memo.verification.validCitations}/${memo.verification.totalCitations} refs, ${memo.verification.numericMatches}/${memo.verification.numericClaimsChecked} numeric claims)`,
      `- **Generated At:** ${memo.generatedAt}`,
      ``,
      `## Executive Summary`,
      memo.executiveSummary,
      ``,
    ];

    for (const section of memo.sections) {
      lines.push(`## ${section.title}`);
      for (const bullet of section.bullets) {
        lines.push(`- ${bullet}`);
      }
      lines.push(``);
    }

    lines.push(`## Actionable Guardrail`);
    lines.push(memo.actionableGuardrail);
    lines.push(``);
    lines.push(`## Verified Evidence Sources`);
    for (const src of dossier.sources) {
      lines.push(`- **[${src.id}]** ${src.provider} · \`${src.endpoint}\` — ${src.summary}`);
    }
    lines.push(``);
    lines.push(`_Data provided by [CoinGecko API](https://www.coingecko.com/en/api) & Solana Mainnet RPC._`);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  function handleReset() {
    setDossier(null);
    setMemo(null);
    setErrorMsg(null);
    setErrorCode(null);
    setQuery("");
    inputRef.current?.focus();
  }

  const protocolItems = [
    { step: "01", title: t.dossier.step1Title, detail: t.dossier.step1Detail },
    { step: "02", title: t.dossier.step2Title, detail: t.dossier.step2Detail },
    { step: "03", title: t.dossier.step3Title, detail: t.dossier.step3Detail },
    { step: "04", title: t.dossier.step4Title, detail: t.dossier.step4Detail },
  ];

  const isCompactConsole = Boolean(dossier || loading);

  return (
    <div className="space-y-6">
      {/* Pre-Scan Asymmetric Editorial Hero */}
      {!isCompactConsole && (
        <section className="grid gap-8 border-b border-rule pb-8 lg:grid-cols-12 lg:items-end">
          <div className="space-y-4 lg:col-span-7">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
              {t.dossier.heroEyebrow}
            </div>
            <h1 className="font-serif text-[clamp(2.25rem,4.4vw,3.65rem)] font-medium leading-[1.06] tracking-[-0.025em] text-ink">
              {t.dossier.heroTitleMain}{" "}
              <span className="italic">{t.dossier.heroTitleEmphasis}</span>
            </h1>
            <p className="max-w-[58ch] text-sm leading-relaxed text-ink-secondary sm:text-base">
              {t.dossier.heroDescription}
            </p>
          </div>

          <div className="divide-y divide-rule rounded-[6px] border border-rule bg-sheet lg:col-span-5">
            {protocolItems.map((item) => (
              <div key={item.step} className="flex items-start gap-3.5 px-4 py-3">
                <span className="mt-0.5 font-mono text-[11px] font-semibold text-brand">
                  {item.step}
                </span>
                <div>
                  <div className="text-xs font-semibold text-ink">{item.title}</div>
                  <div className="mt-0.5 text-xs text-ink-muted">{item.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Command Search Console */}
      <section className="rounded-[6px] border border-rule bg-sheet p-4 sm:p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runScan(query);
          }}
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="dossier-token-query"
              className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted"
            >
              {t.dossier.searchLabel}
            </label>
            <span className="hidden font-mono text-[10px] text-ink-muted sm:inline">
              {t.dossier.focusPrefix}{" "}
              <kbd className="rounded-[2px] border border-rule-strong bg-well px-1.5 py-0.5 text-ink">
                /
              </kbd>{" "}
              {t.dossier.focusSuffix}
            </span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div ref={searchBoxRef} className="relative flex-1">
              <input
                ref={inputRef}
                id="dossier-token-query"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => {
                  if (candidates.length > 0 && !SOLANA_ADDRESS_RE.test(query.trim())) {
                    setDropdownOpen(true);
                  }
                }}
                onKeyDown={handleInputKeyDown}
                placeholder={t.dossier.searchPlaceholder}
                className="min-h-[46px] w-full rounded-[4px] border border-rule-strong bg-canvas px-3.5 py-2.5 pr-10 font-mono text-sm text-ink placeholder:font-sans placeholder:text-ink-muted transition focus:border-brand focus:bg-sheet focus:outline-none"
              />
              {searching && (
                <span
                  aria-label="Searching Solana tokens"
                  className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-brand border-t-transparent"
                />
              )}

              {dropdownOpen && candidates.length > 0 && (
                <div className="dropdown-surface absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-[4px] border border-rule-strong bg-sheet">
                  <div className="max-h-80 divide-y divide-rule overflow-y-auto">
                    {candidates.map((candidate, idx) => {
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={candidate.mintAddress}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => selectCandidate(candidate)}
                          className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                            isActive ? "bg-well" : "hover:bg-well/60"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            {candidate.imageUrl ? (
                              <img
                                src={candidate.imageUrl}
                                alt={candidate.symbol || candidate.name}
                                className="h-8 w-8 shrink-0 rounded-[3px] border border-rule bg-well object-cover"
                              />
                            ) : (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[3px] border border-rule bg-well font-mono text-[11px] font-semibold text-ink-secondary">
                                {(candidate.symbol || candidate.name || "?").slice(0, 3)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-ink">
                                  {candidate.name}
                                </span>
                                {candidate.symbol && (
                                  <span className="rounded-[2px] border border-rule bg-well px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary">
                                    ${candidate.symbol}
                                  </span>
                                )}
                                {candidate.coingeckoCoinId && (
                                  <span className="rounded-[2px] border border-safe-border bg-safe-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-safe">
                                    CG Listed
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-muted">
                                <span>{shortenAddress(candidate.mintAddress)}</span>
                                {candidate.dex && (
                                  <>
                                    <span>·</span>
                                    <span className="uppercase">{candidate.dex}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 text-right font-mono tabular-nums-strict">
                            <div className="text-xs font-semibold text-ink">
                              {formatUsd(candidate.priceUsd)}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              Liq {formatUsd(candidate.reserveUsd, true)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="border-t border-rule bg-well/70 px-4 py-1.5 font-mono text-[10px] text-ink-muted">
                    {t.dossier.dropdownHint}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-[4px] bg-brand px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
            >
              {loading ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  {t.dossier.auditingBtn}
                </>
              ) : (
                t.dossier.inspectBtn
              )}
            </button>
          </div>
        </form>

        {/* Specimens Row */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-rule pt-3">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
            {t.dossier.specimensLabel}
          </span>
          {PRESET_TOKENS.map((preset) => (
            <button
              key={preset.mint}
              type="button"
              disabled={loading}
              onClick={() => void runScan(preset.mint)}
              className={`inline-flex min-h-[34px] items-center gap-2 rounded-[3px] border px-3 py-1 text-xs transition disabled:opacity-50 ${
                preset.badge === "BLOCK_DEMO"
                  ? "border-danger-border/70 bg-danger-soft/35 hover:border-danger hover:bg-danger-soft"
                  : "border-rule-strong bg-well/60 hover:border-brand hover:bg-brand-soft"
              }`}
            >
              {preset.badge === "BLOCK_DEMO" && (
                <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden="true" />
              )}
              <span className="font-mono font-semibold text-ink">{preset.label}</span>
              <span className="text-ink-secondary">{preset.subtitle}</span>
              <span className="hidden font-mono text-[10px] text-ink-muted md:inline">
                {preset.mint.slice(0, 4)}…{preset.mint.slice(-4)}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Actionable Error Callout */}
      {errorMsg && !loading && (
        <section
          role="alert"
          className="rounded-[6px] border border-danger-border border-l-[3px] border-l-danger bg-danger-soft p-5 text-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-danger">
                {errorCode === "MISSING_COINGECKO_KEY"
                  ? t.dossier.errorMissingKey
                  : t.dossier.errorUnavailable}
              </div>
              <p className="text-xs leading-relaxed text-ink sm:text-sm">{errorMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => void runScan(PRESET_TOKENS[0].mint)}
              className="shrink-0 rounded-[3px] border border-rule-strong bg-sheet px-3 py-1.5 font-mono text-xs font-medium text-ink transition hover:bg-well"
            >
              {t.dossier.trySpecimenBtn}
            </button>
          </div>
        </section>
      )}

      {/* Live Scan Progress */}
      {loading && <ScanProgress query={activeScanQuery} />}

      {/* Loaded Forensic Dossier */}
      {dossier && !loading && (() => {
        const mint = dossier.token.mintAddress;
        const dossierRef = `TG-${mint.slice(0, 6).toUpperCase()}`;
        const lightMeta = getTrafficLightMeta(dossier.risk.trafficLight);
        const fdvToLiq = computeFdvToLiquidity(
          dossier.market.fdvUsd,
          dossier.market.totalReserveUsd
        );

        const highCount = dossier.risk.flags.filter((f) => f.severity === "HIGH").length;
        const mediumCount = dossier.risk.flags.filter((f) => f.severity === "MEDIUM").length;
        const verifiedCount = dossier.risk.flags.filter((f) => f.severity === "INFO").length;

        const buys24h = dossier.market.buys24h;
        const sells24h = dossier.market.sells24h;
        const totalTx24h = (buys24h ?? 0) + (sells24h ?? 0);
        const buyPct =
          buys24h !== null && sells24h !== null && totalTx24h > 0
            ? Math.round((buys24h / totalTx24h) * 100)
            : null;

        const maxPoolReserve = Math.max(
          ...dossier.market.topPools.map((p) => p.reserveUsd ?? 0),
          1
        );

        const safeWebsite = sanitizeHttpUrl(dossier.token.websites[0]);
        const safeDiscord = sanitizeHttpUrl(dossier.token.discordUrl);

        const hasRpcData =
          dossier.onchainSecurity.isValidMintAccount && !dossier.onchainSecurity.rpcError;
        const cgTopHolders = dossier.onchainSecurity.cgTopHolders ?? [];
        const hasCgHolders = cgTopHolders.length > 0;
        const verificationLabel =
          hasRpcData && hasCgHolders
            ? "Solana RPC + CoinGecko Holders"
            : hasRpcData
              ? "Solana Mainnet RPC"
              : hasCgHolders
                ? "CoinGecko Holders Only"
                : "RPC Unavailable";

        const effectiveTop10Pct =
          dossier.onchainSecurity.adjustedTop10ConcentrationPct ??
          dossier.onchainSecurity.top10ConcentrationPct;
        const isAdjustedTop10 =
          dossier.onchainSecurity.adjustedTop10ConcentrationPct !== null &&
          dossier.onchainSecurity.adjustedTop10ConcentrationPct !== undefined;
        const excludedLabels = dossier.onchainSecurity.excludedHolderLabels ?? [];

        return (
          <div className="animate-dossier-enter space-y-6">
            {/* 1. Document Bar + Executive Masthead + 6-Column Market Strip */}
            <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-well/70 px-5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-ink-secondary">
                  <span className="font-semibold text-ink">AUDIT DOSSIER · {dossierRef}</span>
                  <span className="text-ink-muted">/</span>
                  <span>{formatUtcTimestamp(dossier.fetchedAt)}</span>
                  <span className="text-ink-muted">/</span>
                  <span>{verificationLabel}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyMint(mint)}
                    className="rounded-[3px] border border-rule-strong bg-sheet px-2.5 py-1 font-mono text-[11px] font-medium text-ink transition hover:bg-well"
                  >
                    {copiedMint ? t.dossier.mintCopied : t.dossier.copyMint}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSwapGuard(mint)}
                    className="rounded-[3px] border border-brand/40 bg-brand-soft px-2.5 py-1 font-mono text-[11px] font-semibold text-brand transition hover:bg-brand hover:text-white"
                  >
                    {t.dossier.testSwapGuard}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyBlinkUrl(mint)}
                    className="rounded-[3px] border border-rule-strong bg-sheet px-2.5 py-1 font-mono text-[11px] font-medium text-ink transition hover:bg-well"
                  >
                    {copiedBlink ? t.dossier.blinkCopied : t.dossier.copyBlink}
                  </button>
                  <button
                    type="button"
                    onClick={jumpToAppendix}
                    className="rounded-[3px] border border-rule-strong bg-sheet px-2.5 py-1 font-mono text-[11px] font-medium text-ink transition hover:bg-well"
                  >
                    {t.dossier.evidenceBtn} ({dossier.sources.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="rounded-[3px] border border-transparent px-2 py-1 font-mono text-[11px] text-ink-muted transition hover:border-rule hover:bg-sheet hover:text-ink"
                  >
                    {t.dossier.clearBtn}
                  </button>
                </div>
              </div>

              <div className="grid divide-y divide-rule lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                <div className="flex flex-col justify-between gap-5 p-6 lg:col-span-8">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    {dossier.token.imageUrl ? (
                      <img
                        src={dossier.token.imageUrl}
                        alt={dossier.token.symbol ?? dossier.token.name ?? "Token"}
                        className="h-14 w-14 shrink-0 rounded-[4px] border border-rule bg-well object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[4px] border border-rule bg-well font-serif text-xl font-medium text-ink-secondary">
                        {(dossier.token.symbol ?? "?").slice(0, 3)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="font-serif text-3xl font-medium tracking-tight text-ink sm:text-[2.25rem] sm:leading-[1.08]">
                          {dossier.token.name ?? "Unindexed Solana Token"}
                        </h2>
                        {dossier.token.symbol && (
                          <span className="rounded-[3px] border border-rule bg-well px-2 py-0.5 font-mono text-xs font-semibold text-ink-secondary">
                            ${dossier.token.symbol}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide ${lightMeta.stampClass}`}
                        >
                          <TrafficStampIcon light={dossier.risk.trafficLight} />
                          {lightMeta.label}
                        </span>
                        {dossier.resolvedFrom === "pool_search" && (
                          <span className="rounded-[3px] border border-info-border bg-info-soft px-2 py-0.5 font-mono text-[11px] font-medium text-info">
                            Matched &ldquo;{dossier.query}&rdquo;
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-xs text-ink-secondary">
                        <span className="break-all text-ink">{mint}</span>
                        <span className="text-ink-muted">·</span>
                        <a
                          href={`https://solscan.io/token/${encodeURIComponent(mint)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline decoration-rule-strong underline-offset-2 transition hover:text-brand hover:decoration-brand"
                        >
                          Solscan ↗
                        </a>
                        <a
                          href={`https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(mint)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline decoration-rule-strong underline-offset-2 transition hover:text-brand hover:decoration-brand"
                        >
                          GeckoTerminal ↗
                        </a>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-rule pt-4 text-xs text-ink-secondary">
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                        Program{" "}
                      </span>
                      <span className="font-mono font-medium text-ink">
                        {dossier.onchainSecurity.tokenProgram}
                      </span>
                    </div>
                    {dossier.token.decimals !== null && (
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                          Decimals{" "}
                        </span>
                        <span className="font-mono font-medium text-ink tabular-nums-strict">
                          {dossier.token.decimals}
                        </span>
                      </div>
                    )}
                    {dossier.token.gtScore !== null && (
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                          GT Score{" "}
                        </span>
                        <span className="font-mono font-medium text-ink tabular-nums-strict">
                          {dossier.token.gtScore.toFixed(1)}
                        </span>
                      </div>
                    )}
                    {safeWebsite && (
                      <a
                        href={safeWebsite}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] font-medium text-brand underline-offset-2 hover:underline"
                      >
                        Website ↗
                      </a>
                    )}
                    {dossier.token.twitterHandle && (
                      <a
                        href={`https://x.com/${encodeURIComponent(dossier.token.twitterHandle.replace(/^@/, ""))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] font-medium text-ink underline decoration-rule-strong underline-offset-2 hover:text-brand hover:decoration-brand"
                      >
                        @{dossier.token.twitterHandle.replace(/^@/, "")} ↗
                      </a>
                    )}
                    {dossier.token.telegramHandle && (
                      <a
                        href={`https://t.me/${encodeURIComponent(dossier.token.telegramHandle.replace(/^@/, ""))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] font-medium text-ink underline decoration-rule-strong underline-offset-2 hover:text-brand hover:decoration-brand"
                      >
                        Telegram ↗
                      </a>
                    )}
                    {safeDiscord && (
                      <a
                        href={safeDiscord}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[11px] font-medium text-ink underline decoration-rule-strong underline-offset-2 hover:text-brand hover:decoration-brand"
                      >
                        Discord ↗
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-center bg-well/25 p-6 lg:col-span-4">
                  <ScoreGauge
                    score={dossier.risk.score}
                    trafficLight={dossier.risk.trafficLight}
                    summaryLabel={dossier.risk.summaryLabel}
                  />
                </div>
              </div>

              {/* 6-Column Market & Valuation Strip */}
              <div className="grid grid-cols-2 divide-x divide-y divide-rule border-t border-rule sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
                <div className="p-4">
                  <div className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-muted">
                    {t.dossier.priceUsd}
                  </div>
                  <div className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums-strict">
                    {formatUsd(dossier.market.priceUsd)}
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-muted">
                    {t.dossier.change24h}
                  </div>
                  <div
                    className={`mt-1.5 font-mono text-base font-semibold tabular-nums-strict ${
                      dossier.market.priceChange24hPct === null
                        ? "text-ink-muted"
                        : dossier.market.priceChange24hPct >= 0
                          ? "text-safe"
                          : "text-danger"
                    }`}
                  >
                    {formatPct(dossier.market.priceChange24hPct)}
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-muted">
                    {t.dossier.dexLiquidity}
                  </div>
                  <div className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums-strict">
                    {formatUsd(dossier.market.totalReserveUsd, true)}
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-muted">
                    {t.dossier.fdv}
                  </div>
                  <div className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums-strict">
                    {formatUsd(dossier.market.fdvUsd, true)}
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-muted">
                    {t.dossier.volume24h}
                  </div>
                  <div className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums-strict">
                    {formatUsd(dossier.market.volume24hUsd, true)}
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink-muted">
                    {fdvToLiq ? t.dossier.fdvLiqRatio : t.dossier.buysSells24h}
                  </div>
                  <div className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums-strict">
                    {fdvToLiq
                      ? fdvToLiq
                      : buys24h !== null && sells24h !== null
                        ? `${formatCompactNumber(buys24h)} / ${formatCompactNumber(sells24h)}`
                        : "N/A"}
                  </div>
                </div>
              </div>
            </section>

            {/* 2. AI Grounded Due-Diligence Memo */}
            <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="font-serif text-xl font-medium tracking-tight text-ink">
                    {t.memo.title}
                  </h3>
                  {memo && (
                    <>
                      <span
                        className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                          memo.verdict === "SAFE_TO_REVIEW"
                            ? "border-safe-border bg-safe-soft text-safe"
                            : memo.verdict === "CAUTION"
                              ? "border-warn-border bg-warn-soft text-warn"
                              : "border-danger-border bg-danger-soft text-danger"
                        }`}
                      >
                        {memo.verdict === "SAFE_TO_REVIEW"
                          ? t.memo.verdictSafe
                          : memo.verdict === "CAUTION"
                            ? t.memo.verdictCaution
                            : t.memo.verdictAvoid}
                      </span>
                      <span
                        className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          memo.verification.status === "VERIFIED"
                            ? "border-safe-border bg-safe-soft text-safe"
                            : memo.verification.status === "PARTIAL"
                              ? "border-warn-border bg-warn-soft text-warn"
                              : "border-danger-border bg-danger-soft text-danger"
                        }`}
                      >
                        {t.memo.citationAudit}: {memo.verification.status} ({memo.verification.validCitations}/
                        {memo.verification.totalCitations} · {memo.verification.numericMatches}/
                        {memo.verification.numericClaimsChecked})
                      </span>
                      <span className="rounded-[2px] border border-rule bg-well px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                        {memo.model}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {memo && (
                    <button
                      type="button"
                      onClick={() => void copyMarkdownReport()}
                      className="rounded-[3px] border border-rule-strong bg-sheet px-3 py-1.5 font-mono text-[11px] font-medium text-ink transition hover:border-brand hover:text-brand"
                    >
                      {copiedMarkdown ? t.memo.markdownCopied : t.memo.copyMarkdown}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={memoLoading}
                    onClick={() => void generateMemoForDossier(dossier)}
                    className="rounded-[3px] border border-rule-strong bg-well px-3 py-1.5 font-mono text-[11px] font-medium text-ink transition hover:border-brand hover:text-brand disabled:opacity-50"
                  >
                    {memoLoading ? t.memo.generating : t.memo.regenerate}
                  </button>
                </div>
              </div>

              {memoLoading && !memo && (
                <div className="flex items-center gap-3 p-5 font-mono text-xs text-ink-secondary">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand border-t-transparent" />
                  {t.memo.loadingHint}
                </div>
              )}

              {memo && (
                <div className="divide-y divide-rule">
                  <div className="p-5">
                    <div className="font-serif text-lg font-medium text-ink">{memo.headline}</div>
                    <p className="mt-1.5 max-w-[76ch] text-xs leading-relaxed text-ink-secondary sm:text-sm">
                      <CitedText text={memo.executiveSummary} onCitationClick={jumpToCitation} />
                    </p>
                  </div>

                  <div className="grid divide-y divide-rule md:grid-cols-2 md:divide-x [&>*:nth-child(3)]:md:col-span-2 [&>*:nth-child(3)]:md:border-t [&>*:nth-child(3)]:md:border-rule">
                    {memo.sections.map((section) => (
                      <div key={section.title} className="p-5">
                        <h4 className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
                          {section.title}
                        </h4>
                        <ul className="space-y-2 text-xs leading-relaxed text-ink-secondary">
                          {section.bullets.map((bullet, idx) => (
                            <li key={idx}>
                              • <CitedText text={bullet} onCitationClick={jumpToCitation} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>

                  <div className="border-l-[3px] border-l-brand bg-brand-soft/35 px-5 py-3.5 text-xs leading-relaxed text-ink">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-brand">
                      {t.memo.actionableGuardrail}{" "}
                    </span>
                    <CitedText text={memo.actionableGuardrail} onCitationClick={jumpToCitation} />
                  </div>

                  {memo.verification.numericMismatches.length > 0 && (
                    <div className="border-l-[3px] border-l-warn bg-warn-soft/50 px-5 py-3 font-mono text-xs text-warn">
                      {t.memo.auditWarning} {memo.verification.numericMismatches.join(", ")}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 3. Deterministic Risk & Safety Findings Ledger */}
            <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
                <div>
                  <h3 className="font-serif text-xl font-medium tracking-tight text-ink">
                    {t.dossier.signalsTitle}
                  </h3>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {t.dossier.signalsSubtitle}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums-strict">
                  {highCount > 0 && (
                    <span className="rounded-[3px] border border-danger-border bg-danger-soft px-2 py-0.5 font-semibold text-danger">
                      {highCount} High
                    </span>
                  )}
                  {mediumCount > 0 && (
                    <span className="rounded-[3px] border border-warn-border bg-warn-soft px-2 py-0.5 font-semibold text-warn">
                      {mediumCount} Medium
                    </span>
                  )}
                  <span className="rounded-[3px] border border-safe-border bg-safe-soft px-2 py-0.5 font-semibold text-safe">
                    {verifiedCount} Verified
                  </span>
                </div>
              </div>

              <div className="divide-y divide-rule">
                {dossier.risk.flags.map((flag) => {
                  const meta = getSeverityMeta(flag.severity);
                  const localizedFlag = localizeRiskFlag(flag, locale);
                  return (
                    <div
                      key={flag.id}
                      className={`flex flex-col justify-between gap-3 px-5 py-4 transition-colors hover:bg-well/35 sm:flex-row sm:items-center ${meta.borderLeft}`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${meta.badge}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-sm font-semibold text-ink">{localizedFlag.title}</span>
                        </div>
                        <p className="max-w-[68ch] text-xs leading-relaxed text-ink-secondary">
                          {localizedFlag.detail}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {flag.citationIds.map((cid) => (
                          <button
                            key={cid}
                            type="button"
                            onClick={() => jumpToCitation(cid)}
                            className="inline-flex min-h-[30px] items-center rounded-[3px] border border-rule-strong bg-well px-2.5 py-1 font-mono text-[11px] font-semibold text-ink transition hover:border-brand hover:bg-brand-soft hover:text-brand"
                            title={`Jump to raw evidence ${cid}`}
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

            {/* 4. Two-Column Deep Inspection Spread */}
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left (7 cols): Market Microstructure */}
              <section className="flex flex-col rounded-[6px] border border-rule bg-sheet lg:col-span-7">
                <div className="flex items-center justify-between border-b border-rule px-5 py-4">
                  <h3 className="font-serif text-xl font-medium tracking-tight text-ink">
                    {t.dossier.marketTitle}
                  </h3>
                  <a
                    href="https://www.coingecko.com/en/api"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted hover:text-brand"
                  >
                    {t.dossier.poweredByCg}
                  </a>
                </div>

                <div className="space-y-5 p-5">
                  <OhlcvChart points={dossier.market.ohlcv24h} />

                  {/* 24h Order Flow Split */}
                  {buys24h !== null && sells24h !== null && buyPct !== null && (
                    <div className="space-y-2 border-t border-rule pt-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-muted">
                          24h Order Flow Split
                        </span>
                        <div className="flex items-center gap-3 font-mono text-xs tabular-nums-strict">
                          <span className="text-safe">
                            {formatCompactNumber(buys24h)} Buys ({buyPct}%)
                          </span>
                          <span className="text-ink-muted">·</span>
                          <span className="text-danger">
                            {formatCompactNumber(sells24h)} Sells ({100 - buyPct}%)
                          </span>
                          {dossier.market.buySellRatio24h !== null && (
                            <>
                              <span className="text-ink-muted">·</span>
                              <span className="font-semibold text-ink">
                                Ratio {dossier.market.buySellRatio24h}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex h-2 w-full overflow-hidden rounded-[2px] bg-well">
                        <div
                          className="h-full bg-safe transition-all"
                          style={{ width: `${buyPct}%` }}
                        />
                        <div
                          className="h-full bg-danger transition-all"
                          style={{ width: `${100 - buyPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Recent Top-Pool Trade Flow */}
                  {dossier.market.recentTrades && (
                    <div className="rounded-[4px] border border-rule bg-well/40 p-3.5">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                          {t.dossier.recentFlowTitle} ({dossier.market.recentTrades.recentTradeCount})
                        </span>
                        <span className="font-mono text-[11px] text-ink-secondary">
                          {dossier.market.recentTrades.uniqueTraders} {t.dossier.uniqueTraders}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3 font-mono text-xs tabular-nums-strict">
                        <div>
                          <div className="text-[10px] uppercase text-ink-muted">{t.dossier.buyVolume}</div>
                          <div className="mt-0.5 font-semibold text-safe">
                            {formatUsd(dossier.market.recentTrades.buyVolumeUsd, true)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase text-ink-muted">{t.dossier.sellVolume}</div>
                          <div className="mt-0.5 font-semibold text-danger">
                            {formatUsd(dossier.market.recentTrades.sellVolumeUsd, true)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase text-ink-muted">{t.dossier.largestTrade}</div>
                          <div className="mt-0.5 font-semibold text-ink">
                            {formatUsd(dossier.market.recentTrades.largestTradeUsd, true)}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Top Solana DEX Pools Table */}
                  <div className="border-t border-rule pt-4">
                    <h4 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                      {t.dossier.topPoolsTitle} ({dossier.market.topPools.length})
                    </h4>

                    {dossier.market.topPools.length === 0 ? (
                      <p className="text-xs text-ink-muted">
                        No active Solana DEX liquidity pools indexed.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-rule font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                              <th className="pb-2 pr-3 font-medium">{t.dossier.colPool}</th>
                              <th className="pb-2 pr-3 font-medium">{t.dossier.colDex}</th>
                              <th className="pb-2 pr-3 text-right font-medium">{t.dossier.colLiquidity}</th>
                              <th className="pb-2 pr-3 text-right font-medium">{t.dossier.colVolume24h}</th>
                              <th className="pb-2 text-right font-medium">{t.dossier.colTxns}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-rule">
                            {dossier.market.topPools.map((pool) => {
                              const sharePct =
                                pool.reserveUsd && maxPoolReserve > 0
                                  ? Math.max(
                                      4,
                                      Math.min(100, Math.round((pool.reserveUsd / maxPoolReserve) * 100))
                                    )
                                  : 0;
                              return (
                                <tr
                                  key={pool.address || pool.name}
                                  className="transition-colors hover:bg-well/40"
                                >
                                  <td className="py-2.5 pr-3 font-medium text-ink">{pool.name}</td>
                                  <td className="py-2.5 pr-3 font-mono text-[11px] uppercase text-ink-secondary">
                                    {pool.dex}
                                  </td>
                                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums-strict text-ink">
                                    <div>{formatUsd(pool.reserveUsd, true)}</div>
                                    {sharePct > 0 && (
                                      <div className="ml-auto mt-1 h-1 w-16 overflow-hidden rounded-[1px] bg-well">
                                        <div
                                          className="h-full bg-brand/75"
                                          style={{ width: `${sharePct}%` }}
                                        />
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums-strict text-ink-secondary">
                                    {formatUsd(pool.volume24hUsd, true)}
                                  </td>
                                  <td className="py-2.5 text-right font-mono tabular-nums-strict text-ink-secondary">
                                    {pool.buys24h ?? "-"} / {pool.sells24h ?? "-"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Right (5 cols): On-Chain Security & Labeled Holders */}
              <section className="flex flex-col rounded-[6px] border border-rule bg-sheet lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-4">
                  <h3 className="font-serif text-xl font-medium tracking-tight text-ink">
                    {t.dossier.onchainSecurityTitle}
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-[3px] border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        !hasRpcData && !hasCgHolders
                          ? "border-warn-border bg-warn-soft text-warn"
                          : "border-safe-border bg-safe-soft text-safe"
                      }`}
                    >
                      {verificationLabel}
                    </span>
                    {dossier.onchainSecurity.rpcProviderHost &&
                      !dossier.onchainSecurity.rpcError && (
                        <span className="font-mono text-[10px] text-ink-muted">
                          via {dossier.onchainSecurity.rpcProviderHost}
                        </span>
                      )}
                  </div>
                </div>

                <div className="space-y-5 p-5">
                  {dossier.onchainSecurity.rpcError && (
                    <div className="rounded-[4px] border border-warn-border bg-warn-soft p-3.5 text-xs text-warn">
                      <div className="font-semibold">Solana RPC Connection Issue</div>
                      <p className="mt-1 break-all font-mono text-[11px] opacity-90">
                        {dossier.onchainSecurity.rpcError}
                      </p>
                      <p className="mt-1.5 leading-relaxed opacity-90">
                        If public RPCs are blocked or rate-limited, enable a terminal proxy or set{" "}
                        <code className="rounded bg-well px-1 font-mono text-ink">
                          SOLANA_RPC_URL
                        </code>{" "}
                        in{" "}
                        <code className="rounded bg-well px-1 font-mono text-ink">.env.local</code>.
                      </p>
                    </div>
                  )}

                  {/* Authority Audit Pair */}
                  <div className="grid grid-cols-2 divide-x divide-rule rounded-[4px] border border-rule bg-well/35">
                    <div className="p-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                        {t.dossier.mintAuthority}
                      </div>
                      <div
                        className={`mt-1.5 font-mono text-xs font-semibold ${
                          dossier.onchainSecurity.mintAuthorityRevoked === true
                            ? "text-safe"
                            : dossier.onchainSecurity.mintAuthorityRevoked === false
                              ? "text-danger"
                              : "text-ink-muted"
                        }`}
                      >
                        {dossier.onchainSecurity.mintAuthorityRevoked === true
                          ? t.dossier.revokedSafe
                          : dossier.onchainSecurity.mintAuthorityRevoked === false
                            ? t.dossier.activeRisk
                            : t.dossier.unknown}
                      </div>
                      {dossier.onchainSecurity.mintAuthorityRevoked === false &&
                        dossier.onchainSecurity.mintAuthority && (
                          <div className="mt-1 font-mono text-[10px] text-ink-muted">
                            {shortenAddress(dossier.onchainSecurity.mintAuthority)}
                          </div>
                        )}
                    </div>

                    <div className="p-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                        {t.dossier.freezeAuthority}
                      </div>
                      <div
                        className={`mt-1.5 font-mono text-xs font-semibold ${
                          dossier.onchainSecurity.freezeAuthorityRevoked === true
                            ? "text-safe"
                            : dossier.onchainSecurity.freezeAuthorityRevoked === false
                              ? "text-danger"
                              : "text-ink-muted"
                        }`}
                      >
                        {dossier.onchainSecurity.freezeAuthorityRevoked === true
                          ? t.dossier.revokedSafe
                          : dossier.onchainSecurity.freezeAuthorityRevoked === false
                            ? t.dossier.activeRisk
                            : t.dossier.unknown}
                      </div>
                      {dossier.onchainSecurity.freezeAuthorityRevoked === false &&
                        dossier.onchainSecurity.freezeAuthority && (
                          <div className="mt-1 font-mono text-[10px] text-ink-muted">
                            {shortenAddress(dossier.onchainSecurity.freezeAuthority)}
                          </div>
                        )}
                    </div>
                  </div>

                  {/* Token-2022 Extensions Audit Box */}
                  {(dossier.onchainSecurity.tokenProgram === "Token-2022" ||
                    dossier.onchainSecurity.extensions) && (
                    <div className="rounded-[4px] border border-rule bg-well/35 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                          {t.dossier.extTitle}
                        </span>
                        <span className="font-mono text-[10px] text-ink-secondary">
                          {dossier.onchainSecurity.extensions?.rawExtensionNames.length
                            ? dossier.onchainSecurity.extensions.rawExtensionNames.join(", ")
                            : t.dossier.extNoDangerous}
                        </span>
                      </div>
                      {dossier.onchainSecurity.extensions && (
                        <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px]">
                          <div>
                            {t.dossier.extPermanentDelegate}:{" "}
                            <span
                              className={
                                dossier.onchainSecurity.extensions.permanentDelegate
                                  ? "font-semibold text-danger"
                                  : "text-safe"
                              }
                            >
                              {dossier.onchainSecurity.extensions.permanentDelegate
                                ? shortenAddress(dossier.onchainSecurity.extensions.permanentDelegate)
                                : t.dossier.extNone}
                            </span>
                          </div>
                          <div>
                            {t.dossier.extTransferFee}:{" "}
                            <span
                              className={
                                (dossier.onchainSecurity.extensions.transferFeeBps ?? 0) >= 1000
                                  ? "font-semibold text-danger"
                                  : (dossier.onchainSecurity.extensions.transferFeeBps ?? 0) >= 200
                                    ? "font-semibold text-warn"
                                    : "text-safe"
                              }
                            >
                              {dossier.onchainSecurity.extensions.transferFeeBps !== null
                                ? `${(dossier.onchainSecurity.extensions.transferFeeBps / 100).toFixed(2)}%`
                                : "0%"}
                            </span>
                          </div>
                          <div>
                            {t.dossier.extNonTransferable}:{" "}
                            <span
                              className={
                                dossier.onchainSecurity.extensions.nonTransferable
                                  ? "font-semibold text-danger"
                                  : "text-safe"
                              }
                            >
                              {dossier.onchainSecurity.extensions.nonTransferable
                                ? t.dossier.extYesLocked
                                : t.dossier.extNone}
                            </span>
                          </div>
                          <div>
                            {t.dossier.extTransferHook}:{" "}
                            <span
                              className={
                                dossier.onchainSecurity.extensions.transferHookProgram
                                  ? "font-semibold text-warn"
                                  : "text-safe"
                              }
                            >
                              {dossier.onchainSecurity.extensions.transferHookProgram
                                ? shortenAddress(
                                    dossier.onchainSecurity.extensions.transferHookProgram
                                  )
                                : t.dossier.extNone}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Concentration Threshold Bars */}
                  <div className="space-y-4 border-t border-rule pt-4">
                    <div>
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                          {isAdjustedTop10
                            ? t.dossier.lpAdjustedTop10
                            : t.dossier.rawTop10}
                        </span>
                        <span className="font-mono text-sm font-semibold tabular-nums-strict text-ink">
                          {effectiveTop10Pct !== null && effectiveTop10Pct !== undefined
                            ? `${effectiveTop10Pct}%`
                            : "N/A"}
                        </span>
                      </div>
                      {isAdjustedTop10 && (
                        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-ink-muted">
                          <span>
                            Excl. {excludedLabels.length > 0 ? excludedLabels.length : "known"}{" "}
                            LP/CEX
                          </span>
                          {dossier.onchainSecurity.top10ConcentrationPct !== null && (
                            <span>Raw RPC: {dossier.onchainSecurity.top10ConcentrationPct}%</span>
                          )}
                        </div>
                      )}
                      <div className="relative mt-2 h-2 w-full overflow-hidden rounded-[2px] bg-well">
                        <div
                          className={`h-full transition-all ${
                            (effectiveTop10Pct ?? 0) >= 50
                              ? "bg-danger"
                              : (effectiveTop10Pct ?? 0) >= 30
                                ? "bg-warn"
                                : "bg-safe"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(0, effectiveTop10Pct ?? 0))}%`,
                          }}
                        />
                        <span
                          className="absolute inset-y-0 w-px bg-ink-muted/60"
                          style={{ left: "30%" }}
                          title="30% Elevated threshold"
                        />
                        <span
                          className="absolute inset-y-0 w-px bg-ink-muted/80"
                          style={{ left: "50%" }}
                          title="50% Extreme threshold"
                        />
                      </div>
                      <div className="mt-1 flex justify-between font-mono text-[9px] text-ink-muted">
                        <span>0%</span>
                        <span>30% Warn · 50% High</span>
                        <span>100%</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                          {t.dossier.largestHolder}
                        </span>
                        <span className="font-mono text-sm font-semibold tabular-nums-strict text-ink">
                          {dossier.onchainSecurity.largestHolderPct !== null
                            ? `${dossier.onchainSecurity.largestHolderPct}%`
                            : "N/A"}
                        </span>
                      </div>
                      <div className="relative mt-2 h-2 w-full overflow-hidden rounded-[2px] bg-well">
                        <div
                          className={`h-full transition-all ${
                            (dossier.onchainSecurity.largestHolderPct ?? 0) >= 20
                              ? "bg-warn"
                              : "bg-safe"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(0, dossier.onchainSecurity.largestHolderPct ?? 0))}%`,
                          }}
                        />
                        <span
                          className="absolute inset-y-0 w-px bg-ink-muted/70"
                          style={{ left: "20%" }}
                          title="20% Whale dominance threshold"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Top Token Holders Ledger */}
                  <div className="border-t border-rule pt-4">
                    <div className="mb-2.5 flex items-center justify-between">
                      <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
                        {hasCgHolders ? t.dossier.cgHoldersTitle : t.dossier.rpcHoldersTitle}
                      </h4>
                      <span className="font-mono text-[10px] text-ink-muted">% Supply</span>
                    </div>

                    {hasCgHolders ? (
                      <div className="divide-y divide-rule">
                        {cgTopHolders.slice(0, 6).map((holder) => {
                          const pct = holder.percentage ?? 0;
                          const barWidth = Math.min(100, Math.max(3, pct * 2));
                          const href =
                            sanitizeHttpUrl(holder.explorerUrl) ??
                            `https://solscan.io/account/${encodeURIComponent(holder.address)}`;
                          return (
                            <div
                              key={`${holder.rank}-${holder.address}`}
                              className="flex items-center justify-between gap-3 py-2 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="font-mono text-[11px] text-ink-muted">
                                  #{holder.rank}
                                </span>
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="truncate font-mono text-ink underline decoration-rule-strong underline-offset-2 transition hover:text-brand hover:decoration-brand"
                                >
                                  {shortenAddress(holder.address)}
                                </a>
                                {holder.label && (
                                  <span className="truncate rounded-[2px] border border-rule bg-well px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                                    {holder.label}
                                  </span>
                                )}
                                {holder.isExcludedEntity && (
                                  <span className="shrink-0 rounded-[2px] border border-info-border bg-info-soft px-1 py-0.5 font-mono text-[9px] uppercase text-info">
                                    LP/CEX
                                  </span>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-2.5">
                                <div className="hidden h-1.5 w-14 overflow-hidden rounded-[1px] bg-well sm:block">
                                  <div
                                    className="h-full bg-ink-secondary"
                                    style={{ width: `${barWidth}%` }}
                                  />
                                </div>
                                <span className="w-14 text-right font-mono font-semibold tabular-nums-strict text-ink">
                                  {holder.percentage !== null
                                    ? `${holder.percentage.toFixed(2)}%`
                                    : "N/A"}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : dossier.onchainSecurity.topHolders.length === 0 ? (
                      <p className="text-xs text-ink-muted">{t.dossier.noHolders}</p>
                    ) : (
                      <div className="divide-y divide-rule">
                        {dossier.onchainSecurity.topHolders.slice(0, 5).map((holder, idx) => {
                          const pct = holder.pctOfSupply ?? 0;
                          const barWidth = Math.min(100, Math.max(3, pct * 2));
                          return (
                            <div
                              key={holder.account}
                              className="flex items-center justify-between gap-3 py-2 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="font-mono text-[11px] text-ink-muted">
                                  #{idx + 1}
                                </span>
                                <a
                                  href={`https://solscan.io/account/${encodeURIComponent(holder.account)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="truncate font-mono text-ink underline decoration-rule-strong underline-offset-2 transition hover:text-brand hover:decoration-brand"
                                >
                                  {shortenAddress(holder.account)}
                                </a>
                              </div>
                              <div className="flex shrink-0 items-center gap-2.5">
                                <div className="hidden h-1.5 w-14 overflow-hidden rounded-[1px] bg-well sm:block">
                                  <div
                                    className="h-full bg-ink-secondary"
                                    style={{ width: `${barWidth}%` }}
                                  />
                                </div>
                                <span className="w-14 text-right font-mono font-semibold tabular-nums-strict text-ink">
                                  {holder.pctOfSupply !== null ? `${holder.pctOfSupply}%` : "N/A"}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>

            {/* 5. Category Comparables Strip */}
            {dossier.categoryComparables && dossier.categoryComparables.peers.length > 0 && (
              <section className="overflow-hidden rounded-[6px] border border-rule bg-sheet">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                  <h3 className="font-serif text-lg font-medium text-ink">
                    {t.dossier.comparablesTitle} · {dossier.categoryComparables.categoryName}
                  </h3>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Click any peer to launch a comparative audit
                  </span>
                </div>
                <div className="grid divide-x divide-y divide-rule sm:grid-cols-2 lg:grid-cols-4 lg:divide-y-0">
                  {dossier.categoryComparables.peers.map((peer) => (
                    <button
                      key={peer.id}
                      type="button"
                      onClick={() => void runScan(peer.symbol)}
                      className="group flex flex-col justify-between p-4 text-left transition-colors hover:bg-well/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold text-ink group-hover:text-brand">
                          {peer.symbol}
                        </span>
                        <span
                          className={`font-mono text-xs font-medium tabular-nums-strict ${
                            peer.priceChange24hPct === null
                              ? "text-ink-muted"
                              : peer.priceChange24hPct >= 0
                                ? "text-safe"
                                : "text-danger"
                          }`}
                        >
                          {formatPct(peer.priceChange24hPct)}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-xs text-ink-secondary">{peer.name}</div>
                      <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-ink-muted">
                        <span>MCap {formatUsd(peer.marketCapUsd, true)}</span>
                        <span className="opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-brand">
                          Inspect →
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <EvidenceSourcesPanel
              sources={dossier.sources}
              sourcesOpen={sourcesOpen}
              setSourcesOpen={setSourcesOpen}
              expandedSourceId={expandedSourceId}
              setExpandedSourceId={setExpandedSourceId}
              idPrefix="dossier-source"
              highlightedSourceId={highlightedSourceId}
            />
          </div>
        );
      })()}
    </div>
  );
}
