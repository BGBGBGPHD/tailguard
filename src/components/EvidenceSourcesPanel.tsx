"use client";

import React, { useState } from "react";
import { formatUtcTimestamp } from "@/lib/format";
import type { EvidenceSource } from "@/lib/types";
import { useI18n } from "./I18nProvider";

interface EvidenceSourcesPanelProps {
  sources: EvidenceSource[];
  sourcesOpen: boolean;
  setSourcesOpen: React.Dispatch<React.SetStateAction<boolean>>;
  expandedSourceId: string | null;
  setExpandedSourceId: React.Dispatch<React.SetStateAction<string | null>>;
  idPrefix?: string;
  highlightedSourceId?: string | null;
}

export function EvidenceSourcesPanel({
  sources,
  sourcesOpen,
  setSourcesOpen,
  expandedSourceId,
  setExpandedSourceId,
  idPrefix = "source",
  highlightedSourceId = null,
}: EvidenceSourcesPanelProps) {
  const { t } = useI18n();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (sources.length === 0) return null;

  const cgCount = sources.filter((s) => s.provider === "CoinGecko API").length;
  const rpcCount = sources.filter((s) => s.provider === "Solana Mainnet RPC").length;
  const jupCount = sources.filter((s) => s.provider === "Jupiter Swap API").length;

  const providerBreakdown = [
    cgCount > 0 ? `${cgCount} CoinGecko` : null,
    rpcCount > 0 ? `${rpcCount} Solana RPC` : null,
    jupCount > 0 ? `${jupCount} Jupiter` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  async function handleCopyJson(source: EvidenceSource) {
    if (source.rawSnippet === undefined) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(source.rawSnippet, null, 2));
      setCopiedId(source.id);
      setTimeout(() => setCopiedId((prev) => (prev === source.id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  }

  return (
    <section
      id={`${idPrefix}-appendix`}
      className="overflow-hidden rounded-[6px] border border-rule bg-sheet"
    >
      <button
        type="button"
        onClick={() => setSourcesOpen((prev) => !prev)}
        aria-expanded={sourcesOpen}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-well/40"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-serif text-xl font-medium tracking-tight text-ink">
              {t.sources.appendixTitle} ({sources.length})
            </h3>
            {providerBreakdown && (
              <span className="font-mono text-[11px] text-ink-muted">{providerBreakdown}</span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            {t.sources.appendixSubtitle}
          </p>
        </div>
        <span className="shrink-0 rounded-[3px] border border-rule-strong bg-well px-3 py-1.5 font-mono text-[11px] font-semibold text-ink">
          {sourcesOpen ? t.sources.collapse : t.sources.expand}
        </span>
      </button>

      {sourcesOpen && (
        <div className="divide-y divide-rule border-t border-rule">
          {sources.map((source) => {
            const isExpanded = expandedSourceId === source.id;
            const isHighlighted = highlightedSourceId === source.id;
            const statusClass =
              source.status === "ok"
                ? "border-safe-border bg-safe-soft text-safe"
                : source.status === "not_found"
                  ? "border-warn-border bg-warn-soft text-warn"
                  : "border-danger-border bg-danger-soft text-danger";

            return (
              <div
                id={`${idPrefix}-${source.id}`}
                key={source.id}
                className={`p-5 transition-colors ${isHighlighted ? "animate-citation-flash" : ""}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-[2px] border border-brand/30 bg-brand-soft px-2 py-0.5 font-mono text-xs font-semibold text-brand">
                      {source.id}
                    </span>
                    <span className="text-xs font-semibold text-ink">{source.provider}</span>
                    <span
                      className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${statusClass}`}
                    >
                      {source.status}
                    </span>
                    <span className="break-all font-mono text-xs text-ink-secondary">
                      {source.endpoint}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-ink-muted">
                      {formatUtcTimestamp(source.fetchedAt)}
                    </span>
                    {source.rawSnippet !== undefined && (
                      <button
                        type="button"
                        onClick={() => setExpandedSourceId(isExpanded ? null : source.id)}
                        className="rounded-[3px] border border-rule-strong bg-well px-2.5 py-1 font-mono text-[11px] font-medium text-ink transition hover:bg-well-hover"
                      >
                        {isExpanded ? t.sources.hideJson : t.sources.viewJson}
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-ink-secondary">{source.summary}</p>

                {isExpanded && source.rawSnippet !== undefined && (
                  <div className="mt-3 overflow-hidden rounded-[4px] border border-rule bg-well/70">
                    <div className="flex items-center justify-between border-b border-rule px-3 py-1.5">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                        Raw Payload Snippet · {source.id}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyJson(source)}
                        className="font-mono text-[10px] font-medium text-ink-secondary hover:text-brand"
                      >
                        {copiedId === source.id ? t.sources.copied : t.sources.copyJson}
                      </button>
                    </div>
                    <pre className="max-h-80 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-ink">
                      {JSON.stringify(source.rawSnippet, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
