export type LocaleCode =
  | "en"
  | "zh"
  | "es"
  | "de"
  | "ja"
  | "ko"
  | "vi"
  | "pt"
  | "fr"
  | "tr";

export interface LocaleMeta {
  code: LocaleCode;
  shortLabel: string;
  nativeName: string;
  englishName: string;
}

export const SUPPORTED_LOCALES: LocaleMeta[] = [
  { code: "en", shortLabel: "EN", nativeName: "English", englishName: "English" },
  { code: "zh", shortLabel: "中文", nativeName: "简体中文", englishName: "Simplified Chinese" },
  { code: "es", shortLabel: "ES", nativeName: "Español", englishName: "Spanish" },
  { code: "de", shortLabel: "DE", nativeName: "Deutsch", englishName: "German" },
  { code: "ja", shortLabel: "JA", nativeName: "日本語", englishName: "Japanese" },
  { code: "ko", shortLabel: "KO", nativeName: "한국어", englishName: "Korean" },
  { code: "vi", shortLabel: "VI", nativeName: "Tiếng Việt", englishName: "Vietnamese" },
  { code: "pt", shortLabel: "PT", nativeName: "Português", englishName: "Portuguese" },
  { code: "fr", shortLabel: "FR", nativeName: "Français", englishName: "French" },
  { code: "tr", shortLabel: "TR", nativeName: "Türkçe", englishName: "Turkish" },
];

const SUPPORTED_SET = new Set<string>(SUPPORTED_LOCALES.map((l) => l.code));

export function normalizeLocale(input: unknown): LocaleCode {
  if (typeof input !== "string") return "en";
  const cleaned = input.trim().toLowerCase();
  if (!cleaned) return "en";
  if (SUPPORTED_SET.has(cleaned)) return cleaned as LocaleCode;
  const base = cleaned.split(/[-_]/)[0];
  if (SUPPORTED_SET.has(base)) return base as LocaleCode;
  return "en";
}

export interface TranslationDictionary {
  header: {
    brandSubtitle: string;
    badge: string;
    groundedAiActive: string;
    deterministicMode: string;
    switchToDark: string;
    switchToLight: string;
    paperLabel: string;
    inkLabel: string;
    languageLabel: string;
    setupTitle: string;
    setupBody: string;
  };
  tabs: {
    dossierLabel: string;
    dossierSubtitle: string;
    scoutLabel: string;
    scoutSubtitle: string;
    guardLabel: string;
    guardSubtitle: string;
    walletLabel: string;
    walletSubtitle: string;
  };
  footer: {
    dataProvidedBy: string;
    onchainVerification: string;
    swapRouting: string;
    colophon: string;
  };
  dossier: {
    heroEyebrow: string;
    heroTitleMain: string;
    heroTitleEmphasis: string;
    heroDescription: string;
    step1Title: string;
    step1Detail: string;
    step2Title: string;
    step2Detail: string;
    step3Title: string;
    step3Detail: string;
    step4Title: string;
    step4Detail: string;
    searchLabel: string;
    searchPlaceholder: string;
    focusPrefix: string;
    focusSuffix: string;
    inspectBtn: string;
    auditingBtn: string;
    specimensLabel: string;
    dropdownHint: string;
    errorMissingKey: string;
    errorUnavailable: string;
    trySpecimenBtn: string;
    copyMint: string;
    mintCopied: string;
    testSwapGuard: string;
    copyBlink: string;
    blinkCopied: string;
    evidenceBtn: string;
    clearBtn: string;
    priceUsd: string;
    change24h: string;
    dexLiquidity: string;
    fdv: string;
    volume24h: string;
    fdvLiqRatio: string;
    buysSells24h: string;
    signalsTitle: string;
    signalsSubtitle: string;
    marketTitle: string;
    poweredByCg: string;
    recentFlowTitle: string;
    uniqueTraders: string;
    buyVolume: string;
    sellVolume: string;
    largestTrade: string;
    topPoolsTitle: string;
    colPool: string;
    colDex: string;
    colLiquidity: string;
    colVolume24h: string;
    colTxns: string;
    onchainSecurityTitle: string;
    mintAuthority: string;
    freezeAuthority: string;
    revokedSafe: string;
    activeRisk: string;
    unknown: string;
    extTitle: string;
    extNoDangerous: string;
    extPermanentDelegate: string;
    extTransferFee: string;
    extNonTransferable: string;
    extTransferHook: string;
    extNone: string;
    extYesLocked: string;
    lpAdjustedTop10: string;
    rawTop10: string;
    largestHolder: string;
    cgHoldersTitle: string;
    rpcHoldersTitle: string;
    noHolders: string;
    comparablesTitle: string;
  };
  memo: {
    title: string;
    regenerate: string;
    generating: string;
    copyMarkdown: string;
    markdownCopied: string;
    loadingHint: string;
    actionableGuardrail: string;
    citationAudit: string;
    auditWarning: string;
    verdictSafe: string;
    verdictCaution: string;
    verdictAvoid: string;
    secSectionTitle: string;
    liqSectionTitle: string;
    guardrailAvoid: string;
    guardrailCaution: string;
    guardrailSafe: string;
  };
  scout: {
    eyebrow: string;
    title: string;
    subtitle: string;
    autoScoutOn: string;
    startAutoScout: string;
    runNow: string;
    sweeping: string;
    feedMode: string;
    modeNewPools: string;
    modeTrending: string;
    modeHighVolume: string;
    minLiquidity: string;
    maxFdvLiq: string;
    minBuySell: string;
    requireMintRevoked: string;
    requireFreezeRevoked: string;
    webhookPlaceholder: string;
    poolsScanned: string;
    passedPolicy: string;
    autoBlocked: string;
    lastSweep: string;
    briefTitle: string;
    passedTitle: string;
    noPassed: string;
    blockedTitle: string;
    noBlocked: string;
    runLogTitle: string;
    inspectDossier: string;
    guardSwap: string;
  };
  guard: {
    eyebrow: string;
    title: string;
    subtitle: string;
    payAsset: string;
    amount: string;
    targetMint: string;
    targetPlaceholder: string;
    checkSwap: string;
    checking: string;
    quickTarget: string;
    maxPriceGap: string;
    minSafetyScore: string;
    viewDossier: string;
    executionGap: string;
    cgBenchmark: string;
    jupQuote: string;
    jupImpact: string;
    jupRoutes: string;
    noRoute: string;
    execLockedHint: string;
    execClearedHint: string;
    hardBlockedBtn: string;
    simulateBtn: string;
    simulatingBtn: string;
    phantomBtn: string;
    waitingPhantomBtn: string;
    simSuccess: string;
    simError: string;
    guardrailLedger: string;
    blinkTitle: string;
    blinkSubtitle: string;
    openDialTo: string;
    blinkEndpoint: string;
    agentCall: string;
    copyUrl: string;
    copyCurl: string;
    copied: string;
  };
  wallet: {
    eyebrow: string;
    title: string;
    subtitle: string;
    connectPhantom: string;
    loadDemo: string;
    placeholder: string;
    auditBtn: string;
    auditingBtn: string;
    portfolioValue: string;
    solBalance: string;
    highRiskHoldings: string;
    activeFreezeNote: string;
    cautionHoldings: string;
    holdingsTitle: string;
    valuedVia: string;
    noHoldings: string;
    colToken: string;
    colBalance: string;
    colValueAndLiq: string;
    colAuthorities: string;
    colRisk: string;
    colActions: string;
    dossierBtn: string;
    guardBtn: string;
  };
  sources: {
    appendixTitle: string;
    appendixSubtitle: string;
    collapse: string;
    expand: string;
    viewJson: string;
    hideJson: string;
    copyJson: string;
    copied: string;
  };
  progress: {
    executingAudit: string;
    assemblingLedger: string;
    stage1: string;
    stage2: string;
    stage3: string;
    stage4: string;
  };
  gauge: {
    safetyIndex: string;
  };
}
