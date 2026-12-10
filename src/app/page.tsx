"use client";

import React, { useEffect, useState } from "react";
import { DossierTab } from "@/components/DossierTab";
import { I18nProvider, LanguageSwitcher, useI18n } from "@/components/I18nProvider";
import { ScoutTab } from "@/components/ScoutTab";
import { SwapGuardTab } from "@/components/SwapGuardTab";
import { WalletTab } from "@/components/WalletTab";

type ActiveTab = "dossier" | "scout" | "guard" | "wallet";

interface HealthStatus {
  coingeckoConfigured: boolean;
  coingeckoTier: string;
  deepseekConfigured: boolean;
  solanaRpcConfigured: boolean;
  jupiterConfigured?: boolean;
  mcpAvailable?: boolean;
}

const TABS: Array<{ id: ActiveTab; index: string; label: string; subtitle: string }> = [
  { id: "dossier", index: "01", label: "Token Due Diligence", subtitle: "Grounded Memo & Audit" },
  { id: "scout", index: "02", label: "Autonomous Scout", subtitle: "Megafilter + RPC Loop" },
  { id: "guard", index: "03", label: "Swap Guard & Blink", subtitle: "Jupiter vs CoinGecko" },
  { id: "wallet", index: "04", label: "Wallet Risk Audit", subtitle: "Holdings & Authorities" },
];

export default function HomePage() {
  return (
    <I18nProvider>
      <TailGuardApp />
    </I18nProvider>
  );
}

function TailGuardApp() {
  const { t } = useI18n();
  const [theme, setTheme] = useState<"paper" | "ink">("paper");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("dossier");
  const [externalDossierQuery, setExternalDossierQuery] = useState<string | null>(null);
  const [externalGuardMint, setExternalGuardMint] = useState<string | null>(null);
  const [externalWalletAddress, setExternalWalletAddress] = useState<string | null>(null);

  const tabs: Array<{ id: ActiveTab; index: string; label: string; subtitle: string }> = [
    { id: "dossier", index: "01", label: t.tabs.dossierLabel, subtitle: t.tabs.dossierSubtitle },
    { id: "scout", index: "02", label: t.tabs.scoutLabel, subtitle: t.tabs.scoutSubtitle },
    { id: "guard", index: "03", label: t.tabs.guardLabel, subtitle: t.tabs.guardSubtitle },
    { id: "wallet", index: "04", label: t.tabs.walletLabel, subtitle: t.tabs.walletSubtitle },
  ];

  function syncUrl(tab: ActiveTab, mint?: string | null) {
    if (typeof window === "undefined") return;
    const currentParams = new URLSearchParams(window.location.search);
    const params = new URLSearchParams();
    params.set("tab", tab);
    if (mint && mint.trim()) {
      params.set("mint", mint.trim());
    }
    const existingLang = currentParams.get("lang");
    if (existingLang) {
      params.set("lang", existingLang);
    }
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, "", nextUrl);
  }

  useEffect(() => {
    const current = document.documentElement.dataset.theme === "ink" ? "ink" : "paper";
    setTheme(current);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const mintParam = params.get("mint")?.trim() || null;

    if (tabParam === "dossier" || tabParam === "scout" || tabParam === "guard" || tabParam === "wallet") {
      setActiveTab(tabParam);
      if (mintParam) {
        if (tabParam === "guard") setExternalGuardMint(mintParam);
        else if (tabParam === "wallet") setExternalWalletAddress(mintParam);
        else if (tabParam === "dossier") setExternalDossierQuery(mintParam);
      }
    } else if (mintParam) {
      setActiveTab("dossier");
      setExternalDossierQuery(mintParam);
    }
  }, []);

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data: HealthStatus) => setHealth(data))
      .catch(() => setHealth(null));
  }, []);

  function toggleTheme() {
    const next = theme === "paper" ? "ink" : "paper";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("tailguard-theme", next);
    } catch {
      // Ignore storage errors
    }
  }

  function handleTabChange(tab: ActiveTab) {
    setActiveTab(tab);
    syncUrl(tab);
  }

  function openTokenDossier(mintAddress: string) {
    setExternalDossierQuery(mintAddress);
    setActiveTab("dossier");
    syncUrl("dossier", mintAddress);
  }

  function openSwapGuard(mintAddress: string) {
    setExternalGuardMint(mintAddress);
    setActiveTab("guard");
    syncUrl("guard", mintAddress);
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[3px] focus:bg-brand focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Editorial Masthead + 4-Tab Index */}
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <button
            type="button"
            onClick={() => handleTabChange("dossier")}
            className="flex items-center gap-3 text-left transition-opacity hover:opacity-80"
          >
            {/* Geometric Architectural Monogram Seal */}
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-ink bg-ink text-canvas">
              <svg
                className="h-4.5 w-4.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M4 5h16M12 5v14M7 11h10" strokeLinecap="square" />
              </svg>
            </div>
            <div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-serif text-xl font-medium tracking-tight text-ink">
                  TailGuard
                </span>
                <span className="hidden font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted sm:inline">
                  {t.header.badge}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted">
                {t.header.brandSubtitle}
              </p>
            </div>
          </button>

          {/* Right: Inline Live Telemetry + Paper/Ink Theme Toggle */}
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="hidden items-center gap-3.5 font-mono text-[11px] text-ink-secondary lg:flex">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health?.coingeckoConfigured ? "bg-safe" : "bg-warn"
                  }`}
                />
                CoinGecko ({health?.coingeckoTier ?? "pro"})
              </span>
              <span className="text-rule-strong">/</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-safe" />
                Solana RPC
              </span>
              <span className="text-rule-strong">/</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-info" />
                Jupiter + Blink
              </span>
              <span className="text-rule-strong">/</span>
              <span className="inline-flex items-center gap-1.5 text-ink-muted">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health?.deepseekConfigured ? "bg-info" : "bg-ink-muted/50"
                  }`}
                />
                {health?.deepseekConfigured ? t.header.groundedAiActive : t.header.deterministicMode}
              </span>
            </div>

            <LanguageSwitcher />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "paper" ? t.header.switchToDark : t.header.switchToLight
              }
              className="inline-flex min-h-[36px] items-center gap-2 rounded-[4px] border border-rule-strong bg-well px-3 py-1.5 font-mono text-[11px] font-medium text-ink transition hover:bg-well-hover"
            >
              {theme === "paper" ? (
                <>
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                  <span>{t.header.inkLabel}</span>
                </>
              ) : (
                <>
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                  </svg>
                  <span>{t.header.paperLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* 4-Tab Architectural Index Bar */}
        <nav aria-label="TailGuard Workstations" className="border-t border-rule bg-well/45">
          <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-y divide-rule sm:grid-cols-4 sm:divide-y-0 sm:px-8">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`group relative flex items-start gap-2.5 px-4 py-3 text-left transition-colors ${
                    isActive
                      ? "bg-sheet text-ink"
                      : "text-ink-secondary hover:bg-sheet/60 hover:text-ink"
                  }`}
                >
                  <span
                    className={`mt-0.5 font-mono text-[10px] font-semibold ${
                      isActive ? "text-brand" : "text-ink-muted"
                    }`}
                  >
                    {tab.index}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold sm:text-[13px]">
                      {tab.label}
                    </div>
                    <div className="truncate font-mono text-[10px] text-ink-muted">
                      {tab.subtitle}
                    </div>
                  </div>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-brand"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-5 py-7 sm:px-8 sm:py-9"
      >
        {/* Missing API Key Onboarding Callout */}
        {health && !health.coingeckoConfigured && (
          <section className="rounded-[6px] border border-warn-border border-l-[3px] border-l-warn bg-warn-soft p-4 sm:p-5">
            <div className="space-y-1 text-xs sm:text-sm">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-warn">
                {t.header.setupTitle} .env.local
              </div>
              <p className="text-ink">
                {t.header.setupBody}
              </p>
            </div>
          </section>
        )}

        <div className={activeTab === "dossier" ? "block" : "hidden"}>
          <DossierTab
            externalQuery={externalDossierQuery}
            onExternalQueryConsumed={() => setExternalDossierQuery(null)}
            onOpenSwapGuard={openSwapGuard}
            onMintLoaded={(mint) => syncUrl("dossier", mint)}
          />
        </div>

        <div className={activeTab === "scout" ? "block" : "hidden"}>
          <ScoutTab onInspectToken={openTokenDossier} onGuardSwap={openSwapGuard} />
        </div>

        <div className={activeTab === "guard" ? "block" : "hidden"}>
          <SwapGuardTab
            externalOutputMint={externalGuardMint}
            onExternalMintConsumed={() => setExternalGuardMint(null)}
            onInspectDossier={openTokenDossier}
            onMintChecked={(mint) => syncUrl("guard", mint)}
          />
        </div>

        <div className={activeTab === "wallet" ? "block" : "hidden"}>
          <WalletTab
            externalWallet={externalWalletAddress}
            onExternalWalletConsumed={() => setExternalWalletAddress(null)}
            onWalletAudited={(addr) => syncUrl("wallet", addr)}
            onInspectToken={openTokenDossier}
            onGuardSwap={openSwapGuard}
          />
        </div>
      </main>

      {/* Mandatory CoinGecko Attribution Colophon */}
      <footer className="mt-10 border-t border-rule bg-sheet/60 py-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 text-xs text-ink-muted sm:px-8">
          <p>
            {t.footer.dataProvidedBy}{" "}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-ink underline decoration-rule-strong underline-offset-2 transition hover:text-brand hover:decoration-brand"
            >
              CoinGecko API
            </a>{" "}
            • {t.footer.onchainVerification} • {t.footer.swapRouting}
          </p>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em]">
            {t.footer.colophon}
          </span>
        </div>
      </footer>
    </div>
  );
}
