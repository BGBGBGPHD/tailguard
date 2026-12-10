"use client";

import React, { useEffect, useState } from "react";
import { useI18n } from "./I18nProvider";

export function ScanProgress({ query }: { query: string }) {
  const { t } = useI18n();
  const [activeStage, setActiveStage] = useState(0);

  const stages = [
    {
      code: "01",
      label: t.progress.stage1,
      source: "Solana Mainnet / Pool Index",
    },
    {
      code: "02",
      label: t.progress.stage2,
      source: "CoinGecko Onchain API",
    },
    {
      code: "03",
      label: t.progress.stage3,
      source: "Solana JSON-RPC + Onchain",
    },
    {
      code: "04",
      label: t.progress.stage4,
      source: "TailGuard Risk Engine",
    },
  ];

  useEffect(() => {
    setActiveStage(0);
    const interval = setInterval(() => {
      setActiveStage((prev) => (prev < 3 ? prev + 1 : prev));
    }, 900);
    return () => clearInterval(interval);
  }, [query]);

  return (
    <section
      aria-live="polite"
      className="animate-dossier-enter rounded-[6px] border border-rule bg-sheet"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-well/60 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 animate-pulse rounded-full bg-brand" />
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink">
            {t.progress.executingAudit}
          </span>
        </div>
        <span className="font-mono text-xs text-ink-secondary">{query}</span>
      </div>

      <div className="grid divide-y divide-rule lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left: 4-Stage Pipeline */}
        <div className="divide-y divide-rule lg:col-span-7">
          {stages.map((stage, idx) => {
            const isDone = idx < activeStage;
            const isCurrent = idx === activeStage;
            return (
              <div
                key={stage.code}
                className={`flex items-center justify-between gap-4 px-5 py-3.5 transition-colors ${
                  isCurrent ? "bg-well/40" : ""
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] border font-mono text-[11px] font-semibold ${
                      isDone
                        ? "border-safe-border bg-safe-soft text-safe"
                        : isCurrent
                          ? "border-brand bg-brand-soft text-brand"
                          : "border-rule bg-well text-ink-muted"
                    }`}
                  >
                    {isDone ? "✓" : stage.code}
                  </span>
                  <span
                    className={`text-sm ${
                      isCurrent
                        ? "font-semibold text-ink"
                        : isDone
                          ? "text-ink-secondary"
                          : "text-ink-muted"
                    }`}
                  >
                    {stage.label}
                  </span>
                </div>
                <span className="hidden font-mono text-[11px] text-ink-muted sm:inline">
                  {stage.source}
                </span>
              </div>
            );
          })}
        </div>

        {/* Right: Quiet Structural Dossier Preview */}
        <div className="flex flex-col justify-between gap-4 p-5 lg:col-span-5">
          <div className="space-y-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
              {t.progress.assemblingLedger}
            </div>
            <div className="h-7 w-2/3 animate-pulse rounded-[3px] bg-well" />
            <div className="h-4 w-full animate-pulse rounded-[3px] bg-well" />
            <div className="h-4 w-4/5 animate-pulse rounded-[3px] bg-well" />
          </div>
          <div className="grid grid-cols-3 gap-2 border-t border-rule pt-4">
            <div className="h-10 animate-pulse rounded-[3px] bg-well" />
            <div className="h-10 animate-pulse rounded-[3px] bg-well" />
            <div className="h-10 animate-pulse rounded-[3px] bg-well" />
          </div>
        </div>
      </div>
    </section>
  );
}
