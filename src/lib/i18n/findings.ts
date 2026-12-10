import type {
  GuardDecision,
  GuardReason,
  RiskFlag,
  SwapGuardResult,
  TrafficLight,
} from "../types";
import type { LocaleCode } from "./types";

interface TrafficSummaryCopy {
  green: string;
  yellow: string;
  red: string;
}

const TRAFFIC_SUMMARY: Record<LocaleCode, TrafficSummaryCopy> = {
  en: {
    green: "Lower On-Chain Risk Profile",
    yellow: "Moderate Risk: Verify Before Interacting",
    red: "High Risk / Red Flags Detected",
  },
  zh: {
    green: "链上风险较低",
    yellow: "中等风险，交互前请二次核实",
    red: "高风险，存在明确红旗警报",
  },
  es: {
    green: "Perfil de menor riesgo on-chain",
    yellow: "Riesgo moderado: verificar antes de operar",
    red: "Riesgo alto: señales críticas detectadas",
  },
  de: {
    green: "Geringeres On-Chain-Risikoprofil",
    yellow: "Moderates Risiko: Vor Interaktion prüfen",
    red: "Hohes Risiko: kritische Warnsignale erkannt",
  },
  ja: {
    green: "オンチェーンリスク低め",
    yellow: "中程度のリスク: 実行前に要確認",
    red: "高リスク: 重大な警告を検出",
  },
  ko: {
    green: "온체인 위험도 낮음",
    yellow: "중간 위험: 거래 전 확인 필요",
    red: "고위험: 치명적 경고 신호 감지",
  },
  vi: {
    green: "Hồ sơ rủi ro on-chain thấp hơn",
    yellow: "Rủi ro trung bình: kiểm tra kỹ trước khi giao dịch",
    red: "Rủi ro cao: phát hiện cảnh báo nghiêm trọng",
  },
  pt: {
    green: "Perfil de menor risco on-chain",
    yellow: "Risco moderado: verificar antes de interagir",
    red: "Alto risco: alertas críticos detectados",
  },
  fr: {
    green: "Profil de risque on-chain faible",
    yellow: "Risque modéré: vérifier avant d'interagir",
    red: "Risque élevé: signaux critiques détectés",
  },
  tr: {
    green: "Daha Düşük Zincir İçi Risk Profili",
    yellow: "Orta Risk: İşlem Öncesi Doğrulayın",
    red: "Yüksek Risk: Kritik Uyarı İşaretleri",
  },
};

export function localizeTrafficLightSummary(
  light: TrafficLight,
  locale: LocaleCode
): string {
  const table = TRAFFIC_SUMMARY[locale] ?? TRAFFIC_SUMMARY.en;
  if (light === "GREEN") return table.green;
  if (light === "YELLOW") return table.yellow;
  return table.red;
}

type FindingKey =
  | "active_mint_authority"
  | "revoked_mint_authority"
  | "active_freeze_authority"
  | "revoked_freeze_authority"
  | "token2022_permanent_delegate"
  | "token2022_non_transferable"
  | "token2022_extreme_transfer_fee"
  | "token2022_elevated_transfer_fee"
  | "token2022_transfer_hook"
  | "unverified_mint_account"
  | "lp_entities_excluded"
  | "extreme_top10_concentration"
  | "elevated_top10_concentration"
  | "single_whale_concentration"
  | "critical_low_liquidity"
  | "moderate_low_liquidity"
  | "healthy_liquidity"
  | "extreme_fdv_liquidity_mismatch"
  | "elevated_fdv_liquidity_mismatch"
  | "missing_liquidity_data"
  | "severe_24h_drawdown"
  | "heavy_sell_pressure"
  | "low_trader_diversity"
  | "heavy_recent_dump_flow"
  | "weak_metadata_socials"
  | "weak_metadata_gt_score";

type NonEnLocale = Exclude<LocaleCode, "en">;

interface FindingTemplate {
  title: string;
  detail: string;
}

function fillParams(template: string, params: Record<string, string>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k: string) => params[k] ?? `{${k}}`);
}

function firstMatch(input: string, regex: RegExp, fallback = "N/A"): string {
  const m = input.match(regex);
  return m?.[1] ?? fallback;
}

const LP_ADJ_SUFFIX: Record<NonEnLocale, string> = {
  zh: "（已剔除 LP）",
  es: " (ajustado por LP)",
  de: " (LP-bereinigt)",
  ja: "（LP除外済み）",
  ko: " (LP 제외 기준)",
  vi: " (đã loại trừ LP)",
  pt: " (ajustado por LP)",
  fr: " (hors LP)",
  tr: " (LP hariç)",
};

const RISK_FLAG_TEMPLATES: Record<NonEnLocale, Record<FindingKey, FindingTemplate>> = {
  zh: {
    active_mint_authority: {
      title: "增发权限 (Mint Authority) 仍处于激活状态",
      detail: "权限地址 {auth} 可随时无限增发代币并稀释持有人权益。",
    },
    revoked_mint_authority: {
      title: "增发权限已永久销毁",
      detail: "无法通过 mintAuthority 增发通胀。",
    },
    active_freeze_authority: {
      title: "冻结权限 (Freeze Authority) 仍处于激活状态（蜜罐风险）",
      detail: "权限地址 {auth} 可随时冻结持币账户，阻止用户卖出。",
    },
    revoked_freeze_authority: {
      title: "冻结权限已永久销毁",
      detail: "管理权限无法冻结用户代币账户。",
    },
    token2022_permanent_delegate: {
      title: "Token-2022 永久委托人 (Permanent Delegate) 已启用",
      detail: "委托地址 {auth} 无需持有人签名即可划转或销毁任意账户内的代币。",
    },
    token2022_non_transferable: {
      title: "Token-2022 不可转移限制 (Soulbound)",
      detail: "已启用 nonTransferable 扩展，买入后无法卖出或转账。",
    },
    token2022_extreme_transfer_fee: {
      title: "Token-2022 极高转账税 ({pct}%)",
      detail: "TransferFeeConfig 对每笔转账收取 {pct}% 税费（达到 >= 10% 高危阈值）。",
    },
    token2022_elevated_transfer_fee: {
      title: "Token-2022 转账税偏高 ({pct}%)",
      detail: "TransferFeeConfig 对每笔转账收取 {pct}% 税费（达到 >= 2% 警示阈值）。",
    },
    token2022_transfer_hook: {
      title: "检测到 Token-2022 自定义转账钩子程序",
      detail: "每次转账都会触发自定义程序 {auth} 执行额外逻辑。",
    },
    unverified_mint_account: {
      title: "链上未能确认标准的 Mint 账户结构",
      detail: "Solana 主网 RPC 未返回标准的 SPL Token 或 Token-2022 Mint 数据。",
    },
    lp_entities_excluded: {
      title: "已自动剔除 {count} 个 LP 池 / 交易所 / 黑洞地址",
      detail: "计算持仓集中度时已排除非巨鲸实体（{entities}）。",
    },
    extreme_top10_concentration: {
      title: "前十大地址筹码极度集中{adj}",
      detail: "剔除 LP 后的前 10 大地址控制了 {pct}% 总供应量（>= 50% 阈值）。",
    },
    elevated_top10_concentration: {
      title: "前十大地址筹码集中度偏高{adj}",
      detail: "剔除 LP 后的前 10 大地址控制了 {pct}% 总供应量（>= 30% 阈值）。",
    },
    single_whale_concentration: {
      title: "单一巨鲸地址持仓过高",
      detail: "单个非 LP 最大持仓地址占总供应量的 {pct}%（>= 20% 阈值）。",
    },
    critical_low_liquidity: {
      title: "DEX 流动池深度极低",
      detail: "当前 DEX 总流动性仅 {usd}（< $25K），面临极高滑点与撤池风险。",
    },
    moderate_low_liquidity: {
      title: "DEX 流动池深度较浅",
      detail: "当前 DEX 总流动性为 {usd}（< $100K）。",
    },
    healthy_liquidity: {
      title: "DEX 流动池深度充足",
      detail: "当前可观测 DEX 流动性为 {usd}（>= $100K）。",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "FDV 与流动性严重失衡",
      detail: "FDV ({fdv}) 达到 DEX 流动性的 {ratio}x（超过 50x 阈值）。",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "FDV 与流动性比值偏高",
      detail: "FDV ({fdv}) 为 DEX 流动性的 {ratio}x（超过 20x 阈值）。",
    },
    missing_liquidity_data: {
      title: "尚未索引到活跃 DEX 流动性数据",
      detail: "CoinGecko Onchain API 未返回该代币的活跃 DEX 储备数据。",
    },
    severe_24h_drawdown: {
      title: "24 小时价格出现剧烈回撤",
      detail: "过去 24 小时代币价格下跌 {pct}%。",
    },
    heavy_sell_pressure: {
      title: "24 小时抛压显著高于买盘",
      detail: "24 小时买卖笔数比为 {ratio}（买入 {buys} 笔，卖出 {sells} 笔）。",
    },
    low_trader_diversity: {
      title: "近期活跃交易地址过少（疑似刷量）",
      detail: "最近 {trades} 笔 DEX 交易仅来自 {traders} 个独立钱包地址。",
    },
    heavy_recent_dump_flow: {
      title: "主流动池近期呈现单边大额抛售",
      detail: "近期卖出额 ({sellUsd}) 超过买入额 ({buyUsd}) 的 3 倍。",
    },
    weak_metadata_socials: {
      title: "缺少项目官网或官方社交资料",
      detail: "CoinGecko 代币信息库未索引到该项目官网或社交账号。",
    },
    weak_metadata_gt_score: {
      title: "GeckoTerminal 综合质量评分偏低",
      detail: "GeckoTerminal 质量评分为 {score}（低于 40 分阈值）。",
    },
  },
  es: {
    active_mint_authority: {
      title: "Autoridad de emisión (Mint) activa",
      detail: "La autoridad {auth} puede emitir tokens sin límite y diluir a los titulares.",
    },
    revoked_mint_authority: {
      title: "Autoridad de emisión revocada",
      detail: "El suministro no puede inflarse mediante mintAuthority.",
    },
    active_freeze_authority: {
      title: "Autoridad de congelación (Freeze) activa (riesgo honeypot)",
      detail: "La autoridad {auth} puede congelar cuentas y bloquear ventas.",
    },
    revoked_freeze_authority: {
      title: "Autoridad de congelación revocada",
      detail: "Ningún administrador puede congelar cuentas de este token.",
    },
    token2022_permanent_delegate: {
      title: "Delegado permanente Token-2022 activo",
      detail: "El delegado {auth} puede transferir o quemar tokens de cualquier billetera sin firma.",
    },
    token2022_non_transferable: {
      title: "Token-2022 no transferible (Soulbound)",
      detail: "La extensión nonTransferable impide vender o transferir el token.",
    },
    token2022_extreme_transfer_fee: {
      title: "Comisión de transferencia extrema en Token-2022 ({pct}%)",
      detail: "TransferFeeConfig cobra {pct}% por transferencia (>= 10%).",
    },
    token2022_elevated_transfer_fee: {
      title: "Comisión de transferencia Token-2022 elevada ({pct}%)",
      detail: "TransferFeeConfig cobra {pct}% por transferencia (>= 2%).",
    },
    token2022_transfer_hook: {
      title: "Transfer Hook personalizado en Token-2022",
      detail: "El programa {auth} se ejecuta en cada transferencia del token.",
    },
    unverified_mint_account: {
      title: "Cuenta Mint sin verificar on-chain",
      detail: "El RPC de Solana Mainnet no confirmó un esquema estándar SPL o Token-2022.",
    },
    lp_entities_excluded: {
      title: "Excluidas {count} direcciones de LP / exchange / quema",
      detail: "Concentración ajustada excluyendo entidades no ballena ({entities}).",
    },
    extreme_top10_concentration: {
      title: "Concentración extrema en el Top 10{adj}",
      detail: "Las 10 principales cuentas no-LP controlan el {pct}% del suministro (>= 50%).",
    },
    elevated_top10_concentration: {
      title: "Concentración elevada en el Top 10{adj}",
      detail: "Las 10 principales cuentas no-LP controlan el {pct}% del suministro (>= 30%).",
    },
    single_whale_concentration: {
      title: "Dominio de una sola billetera",
      detail: "La mayor billetera no-LP posee el {pct}% del suministro (>= 20%).",
    },
    critical_low_liquidity: {
      title: "Liquidez DEX críticamente baja",
      detail: "La reserva DEX observada es {usd} (< $25K), con alto riesgo de deslizamiento o rug.",
    },
    moderate_low_liquidity: {
      title: "Profundidad DEX limitada",
      detail: "La reserva DEX observada es {usd} (< $100K).",
    },
    healthy_liquidity: {
      title: "Liquidez DEX sólida",
      detail: "La reserva DEX observada es {usd} (>= $100K).",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "Desajuste extremo entre FDV y liquidez",
      detail: "El FDV ({fdv}) es {ratio}x la liquidez DEX (> 50x).",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "Ratio FDV / liquidez elevado",
      detail: "El FDV ({fdv}) es {ratio}x la liquidez DEX (> 20x).",
    },
    missing_liquidity_data: {
      title: "Liquidez DEX no indexada",
      detail: "CoinGecko Onchain API no devolvió reservas DEX activas para este token.",
    },
    severe_24h_drawdown: {
      title: "Fuerte caída de precio en 24h",
      detail: "El precio cayó un {pct}% en las últimas 24 horas.",
    },
    heavy_sell_pressure: {
      title: "Fuerte presión vendedora en 24h",
      detail: "El ratio compra/venta de 24h es {ratio} ({buys} compras vs {sells} ventas).",
    },
    low_trader_diversity: {
      title: "Baja diversidad de traders recientes (riesgo de wash-trading)",
      detail: "{trades} operaciones DEX recientes provienen de solo {traders} billeteras.",
    },
    heavy_recent_dump_flow: {
      title: "Fuerte flujo de ventas recientes en el pool principal",
      detail: "El volumen vendedor reciente ({sellUsd}) supera en 3x al comprador ({buyUsd}).",
    },
    weak_metadata_socials: {
      title: "Faltan redes sociales o sitio web oficial",
      detail: "CoinGecko no indexa sitio web ni redes oficiales para este token.",
    },
    weak_metadata_gt_score: {
      title: "Puntuación GeckoTerminal baja",
      detail: "La puntuación de calidad en GeckoTerminal es {score} (< 40).",
    },
  },
  de: {
    active_mint_authority: {
      title: "Mint-Authority ist noch aktiv",
      detail: "Die Adresse {auth} kann unbegrenzt neue Token prägen und Halter verwässern.",
    },
    revoked_mint_authority: {
      title: "Mint-Authority widerrufen",
      detail: "Das Angebot lässt sich nicht beliebig über mintAuthority erhöhen.",
    },
    active_freeze_authority: {
      title: "Freeze-Authority ist noch aktiv (Honeypot-Risiko)",
      detail: "Die Adresse {auth} kann Token-Konten einfrieren und Verkäufe blockieren.",
    },
    revoked_freeze_authority: {
      title: "Freeze-Authority widerrufen",
      detail: "Keine Admin-Adresse kann Halterkonten einfrieren.",
    },
    token2022_permanent_delegate: {
      title: "Token-2022 Permanent Delegate aktiv",
      detail: "Der Delegierte {auth} kann Token aus jeder Wallet ohne Signatur übertragen oder verbrennen.",
    },
    token2022_non_transferable: {
      title: "Token-2022 nicht übertragbar (Soulbound)",
      detail: "Die Erweiterung nonTransferable verhindert jeden Verkauf oder Transfer.",
    },
    token2022_extreme_transfer_fee: {
      title: "Extreme Token-2022-Transfergebühr ({pct}%)",
      detail: "TransferFeeConfig erhebt {pct}% pro Transfer (>= 10%).",
    },
    token2022_elevated_transfer_fee: {
      title: "Erhöhte Token-2022-Transfergebühr ({pct}%)",
      detail: "TransferFeeConfig erhebt {pct}% pro Transfer (>= 2%).",
    },
    token2022_transfer_hook: {
      title: "Benutzerdefinierter Token-2022 Transfer-Hook",
      detail: "Das Programm {auth} wird bei jedem Transfer ausgeführt.",
    },
    unverified_mint_account: {
      title: "Mint-Konto on-chain nicht verifiziert",
      detail: "Solana Mainnet RPC bestätigte kein Standard-SPL- oder Token-2022-Layout.",
    },
    lp_entities_excluded: {
      title: "{count} LP- / Börsen- / Burn-Wallets ausgeschlossen",
      detail: "Konzentration um Nicht-Wal-Entitäten bereinigt ({entities}).",
    },
    extreme_top10_concentration: {
      title: "Extreme Top-10-Halterkonzentration{adj}",
      detail: "Die Top-10-Nicht-LP-Konten halten {pct}% des Gesamtangebots (>= 50%).",
    },
    elevated_top10_concentration: {
      title: "Erhöhte Top-10-Halterkonzentration{adj}",
      detail: "Die Top-10-Nicht-LP-Konten halten {pct}% des Gesamtangebots (>= 30%).",
    },
    single_whale_concentration: {
      title: "Dominanz einer einzelnen Wallet",
      detail: "Die größte Nicht-LP-Wallet hält {pct}% des Gesamtangebots (>= 20%).",
    },
    critical_low_liquidity: {
      title: "Kritisch dünne DEX-Liquidität",
      detail: "Die beobachtete DEX-Reserve beträgt {usd} (< $25K) mit hohem Slippage-Risiko.",
    },
    moderate_low_liquidity: {
      title: "Geringe DEX-Pooltiefe",
      detail: "Die beobachtete DEX-Reserve beträgt {usd} (< $100K).",
    },
    healthy_liquidity: {
      title: "Solide DEX-Pool-Liquidität",
      detail: "Die beobachtete DEX-Reserve beträgt {usd} (>= $100K).",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "Extremes Missverhältnis zwischen FDV und Liquidität",
      detail: "FDV ({fdv}) entspricht dem {ratio}-Fachen der DEX-Liquidität (> 50x).",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "Hohes FDV-zu-Liquiditäts-Verhältnis",
      detail: "FDV ({fdv}) entspricht dem {ratio}-Fachen der DEX-Liquidität (> 20x).",
    },
    missing_liquidity_data: {
      title: "Keine DEX-Liquiditätsdaten indexiert",
      detail: "Die CoinGecko Onchain API lieferte keine aktiven DEX-Reserven.",
    },
    severe_24h_drawdown: {
      title: "Starker 24h-Kursrückgang",
      detail: "Der Token-Preis fiel in den letzten 24 Stunden um {pct}%.",
    },
    heavy_sell_pressure: {
      title: "Starker 24h-Verkaufsdruck",
      detail: "Das 24h-Kauf/Verkauf-Verhältnis liegt bei {ratio} ({buys} Käufe vs. {sells} Verkäufe).",
    },
    low_trader_diversity: {
      title: "Geringe Trader-Vielfalt (Wash-Trading-Risiko)",
      detail: "{trades} aktuelle DEX-Trades stammen von nur {traders} eindeutigen Wallets.",
    },
    heavy_recent_dump_flow: {
      title: "Hoher aktueller Verkaufsfluss im Top-Pool",
      detail: "Aktuelles Verkaufsvolumen ({sellUsd}) übersteigt das Kaufvolumen ({buyUsd}) um mehr als das 3-Fache.",
    },
    weak_metadata_socials: {
      title: "Fehlende Projekt-Socials / Website",
      detail: "In CoinGecko sind keine Website oder Social-Media-Kanäle hinterlegt.",
    },
    weak_metadata_gt_score: {
      title: "Niedriger GeckoTerminal-Score",
      detail: "Der GeckoTerminal-Qualitätsscore beträgt {score} (< 40).",
    },
  },
  ja: {
    active_mint_authority: {
      title: "ミント権限 (Mint Authority) が有効なままです",
      detail: "権限アドレス {auth} がトークンを無制限に新規発行でき、希薄化リスクがあります。",
    },
    revoked_mint_authority: {
      title: "ミント権限は放棄済み",
      detail: "mintAuthority による追加発行はできません。",
    },
    active_freeze_authority: {
      title: "凍結権限 (Freeze Authority) が有効です（ハニーポットリスク）",
      detail: "権限アドレス {auth} がアカウントを凍結し、売却を阻止できます。",
    },
    revoked_freeze_authority: {
      title: "凍結権限は放棄済み",
      detail: "管理者がユーザーのアカウントを凍結することはできません。",
    },
    token2022_permanent_delegate: {
      title: "Token-2022 恒久委任者 (Permanent Delegate) が有効",
      detail: "委任先 {auth} は保有者の署名なしに任意ウォレットの残高を移動・焼却できます。",
    },
    token2022_non_transferable: {
      title: "Token-2022 譲渡不可トークン (Soulbound)",
      detail: "nonTransferable 拡張により、取得後の売却や送金ができません。",
    },
    token2022_extreme_transfer_fee: {
      title: "Token-2022 高額送金税 ({pct}%)",
      detail: "TransferFeeConfig により送金ごとに {pct}% が徴収されます（>= 10%）。",
    },
    token2022_elevated_transfer_fee: {
      title: "Token-2022 送金手数料あり ({pct}%)",
      detail: "TransferFeeConfig により送金ごとに {pct}% が徴収されます（>= 2%）。",
    },
    token2022_transfer_hook: {
      title: "Token-2022 カスタム Transfer Hook を検出",
      detail: "すべての送金時にカスタムプログラム {auth} が実行されます。",
    },
    unverified_mint_account: {
      title: "オンチェーンで Mint アカウントを検証できません",
      detail: "Solana Mainnet RPC で標準の SPL または Token-2022 構造が確認できませんでした。",
    },
    lp_entities_excluded: {
      title: "LP / 取引所 / バーンアドレス {count} 件を除外",
      detail: "大口保有比率の計算から非クジラ主体を除外しました（{entities}）。",
    },
    extreme_top10_concentration: {
      title: "上位10アドレスの集中度が極めて高い{adj}",
      detail: "LP 除く上位10口座が総供給量の {pct}% を保有しています（>= 50%）。",
    },
    elevated_top10_concentration: {
      title: "上位10アドレスの集中度がやや高い{adj}",
      detail: "LP 除く上位10口座が総供給量の {pct}% を保有しています（>= 30%）。",
    },
    single_whale_concentration: {
      title: "単一大口ウォレットの偏重",
      detail: "LP 除く最大ウォレットが総供給量の {pct}% を保有しています（>= 20%）。",
    },
    critical_low_liquidity: {
      title: "DEX 流動性が極めて薄い",
      detail: "観測された DEX 準備金は {usd}（< $25K）で、スリッページと流動性引き抜きリスクが高い状態です。",
    },
    moderate_low_liquidity: {
      title: "DEX 流動性がやや浅い",
      detail: "観測された DEX 準備金は {usd}（< $100K）です。",
    },
    healthy_liquidity: {
      title: "十分な DEX プール流動性",
      detail: "観測された DEX 準備金は {usd}（>= $100K）です。",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "FDV と流動性の極端な乖離",
      detail: "FDV ({fdv}) が DEX 流動性の {ratio}x に達しています（> 50x）。",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "FDV 対 流動性比率が高め",
      detail: "FDV ({fdv}) が DEX 流動性の {ratio}x です（> 20x）。",
    },
    missing_liquidity_data: {
      title: "DEX 流動性データが未取得",
      detail: "CoinGecko Onchain API で有効な DEX プール準備金が返却されませんでした。",
    },
    severe_24h_drawdown: {
      title: "24時間で大幅下落",
      detail: "過去24時間でトークン価格が {pct}% 下落しました。",
    },
    heavy_sell_pressure: {
      title: "24時間の売り圧力が優勢",
      detail: "24時間売買比率は {ratio}（買い {buys} 件 / 売り {sells} 件）です。",
    },
    low_trader_diversity: {
      title: "直近の取引参加ウォレット数が少ない（ウォッシュ取引注意）",
      detail: "直近 {trades} 件の DEX 取引がわずか {traders} ウォレットに集中しています。",
    },
    heavy_recent_dump_flow: {
      title: "主要プールで直近の売りフローが急増",
      detail: "直近の売り出来高 ({sellUsd}) が買い出来高 ({buyUsd}) の3倍を超えています。",
    },
    weak_metadata_socials: {
      title: "公式サイト・SNS情報が不足",
      detail: "CoinGecko のトークン情報に公式サイトや SNS が登録されていません。",
    },
    weak_metadata_gt_score: {
      title: "GeckoTerminal スコアが低水準",
      detail: "GeckoTerminal 品質スコアは {score}（< 40）です。",
    },
  },
  ko: {
    active_mint_authority: {
      title: "발행 권한 (Mint Authority) 활성 상태",
      detail: "권한 주소 {auth} 가 토큰을 무제한 발행해 보유 지분을 희석할 수 있습니다.",
    },
    revoked_mint_authority: {
      title: "발행 권한 소각 완료",
      detail: "mintAuthority 를 통한 임의 공급량 증가가 불가능합니다.",
    },
    active_freeze_authority: {
      title: "동결 권한 (Freeze Authority) 활성 상태 (허니팟 위험)",
      detail: "권한 주소 {auth} 가 토큰 계정을 동결하고 매도를 막을 수 있습니다.",
    },
    revoked_freeze_authority: {
      title: "동결 권한 소각 완료",
      detail: "관리자가 사용자 토큰 계정을 동결할 수 없습니다.",
    },
    token2022_permanent_delegate: {
      title: "Token-2022 영구 위임자 (Permanent Delegate) 활성",
      detail: "위임 주소 {auth} 가 소유자 서명 없이 토큰을 전송하거나 소각할 수 있습니다.",
    },
    token2022_non_transferable: {
      title: "Token-2022 전송 불가 (Soulbound)",
      detail: "nonTransferable 확장으로 인해 매수 후 매도나 전송이 차단됩니다.",
    },
    token2022_extreme_transfer_fee: {
      title: "Token-2022 과도한 전송 수수료 ({pct}%)",
      detail: "TransferFeeConfig 가 전송마다 {pct}% 를 부과합니다 (>= 10%).",
    },
    token2022_elevated_transfer_fee: {
      title: "Token-2022 높은 전송 수수료 ({pct}%)",
      detail: "TransferFeeConfig 가 전송마다 {pct}% 를 부과합니다 (>= 2%).",
    },
    token2022_transfer_hook: {
      title: "Token-2022 커스텀 Transfer Hook 감지",
      detail: "모든 전송 시 사용자 지정 프로그램 {auth} 가 실행됩니다.",
    },
    unverified_mint_account: {
      title: "온체인 Mint 계정 검증 실패",
      detail: "Solana 메인넷 RPC 에서 표준 SPL 또는 Token-2022 구조를 확인하지 못했습니다.",
    },
    lp_entities_excluded: {
      title: "LP / 거래소 / 소각 지갑 {count} 개 제외됨",
      detail: "고래 집중도 계산에서 비고래 엔티티를 제외했습니다 ({entities}).",
    },
    extreme_top10_concentration: {
      title: "상위 10개 지갑 집중도 매우 높음{adj}",
      detail: "LP 제외 상위 10개 계정이 총 공급량의 {pct}% 를 보유 중입니다 (>= 50%).",
    },
    elevated_top10_concentration: {
      title: "상위 10개 지갑 집중도 주의{adj}",
      detail: "LP 제외 상위 10개 계정이 총 공급량의 {pct}% 를 보유 중입니다 (>= 30%).",
    },
    single_whale_concentration: {
      title: "단일 고래 지갑 편중",
      detail: "가장 큰 비-LP 지갑이 총 공급량의 {pct}% 를 보유하고 있습니다 (>= 20%).",
    },
    critical_low_liquidity: {
      title: "DEX 유동성 매우 부족",
      detail: "관측된 DEX 유동성이 {usd} (< $25K) 로 슬리피지 및 러그 위험이 큽니다.",
    },
    moderate_low_liquidity: {
      title: "DEX 풀 유동성 부족",
      detail: "관측된 DEX 유동성이 {usd} (< $100K) 입니다.",
    },
    healthy_liquidity: {
      title: "충분한 DEX 풀 유동성",
      detail: "관측된 DEX 유동성이 {usd} (>= $100K) 입니다.",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "FDV 대비 유동성 극심한 불균형",
      detail: "FDV ({fdv}) 가 DEX 유동성의 {ratio}x 입니다 (> 50x).",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "FDV 대비 유동성 비율 높음",
      detail: "FDV ({fdv}) 가 DEX 유동성의 {ratio}x 입니다 (> 20x).",
    },
    missing_liquidity_data: {
      title: "DEX 유동성 데이터 미색인",
      detail: "CoinGecko Onchain API 가 활성 DEX 풀 준비금을 반환하지 않았습니다.",
    },
    severe_24h_drawdown: {
      title: "24시간 급락 경고",
      detail: "최근 24시간 동안 토큰 가격이 {pct}% 하락했습니다.",
    },
    heavy_sell_pressure: {
      title: "24시간 강한 매도세",
      detail: "24시간 매수/매도 비율이 {ratio} 입니다 (매수 {buys}건 vs 매도 {sells}건).",
    },
    low_trader_diversity: {
      title: "최근 거래 참여 지갑 수 부족 (자전거래 위험)",
      detail: "최근 {trades} 건의 DEX 거래가 단 {traders} 개 지갑에서 발생했습니다.",
    },
    heavy_recent_dump_flow: {
      title: "주요 풀 최근 대규모 매도 유입",
      detail: "최근 매도 규모 ({sellUsd}) 가 매수 규모 ({buyUsd}) 의 3배를 넘습니다.",
    },
    weak_metadata_socials: {
      title: "공식 웹사이트 / 소셜 정보 누락",
      detail: "CoinGecko 토큰 정보에 공식 웹사이트나 소셜 링크가 등록되지 않았습니다.",
    },
    weak_metadata_gt_score: {
      title: "낮은 GeckoTerminal 점수",
      detail: "GeckoTerminal 품질 점수가 {score} 입니다 (< 40).",
    },
  },
  vi: {
    active_mint_authority: {
      title: "Quyền phát hành (Mint) vẫn đang hoạt động",
      detail: "Địa chỉ quyền {auth} có thể đúc thêm token vô hạn và làm pha loãng nguồn cung.",
    },
    revoked_mint_authority: {
      title: "Đã hủy bỏ quyền phát hành",
      detail: "Không thể tự ý tăng nguồn cung thông qua mintAuthority.",
    },
    active_freeze_authority: {
      title: "Quyền đóng băng (Freeze) vẫn hoạt động (rủi ro honeypot)",
      detail: "Địa chỉ quyền {auth} có thể đóng băng tài khoản và chặn người dùng bán.",
    },
    revoked_freeze_authority: {
      title: "Đã hủy bỏ quyền đóng băng",
      detail: "Quản trị viên không thể đóng băng tài khoản token của bạn.",
    },
    token2022_permanent_delegate: {
      title: "Ủy quyền vĩnh viễn Token-2022 đang bật",
      detail: "Địa chỉ ủy quyền {auth} có thể chuyển hoặc đốt token từ bất kỳ ví nào mà không cần chữ ký.",
    },
    token2022_non_transferable: {
      title: "Token-2022 không thể chuyển nhượng (Soulbound)",
      detail: "Tiện ích nonTransferable chặn việc bán hoặc chuyển token sau khi nhận.",
    },
    token2022_extreme_transfer_fee: {
      title: "Phí chuyển Token-2022 quá cao ({pct}%)",
      detail: "TransferFeeConfig thu {pct}% trên mỗi lần chuyển (>= 10%).",
    },
    token2022_elevated_transfer_fee: {
      title: "Phí chuyển Token-2022 cao ({pct}%)",
      detail: "TransferFeeConfig thu {pct}% trên mỗi lần chuyển (>= 2%).",
    },
    token2022_transfer_hook: {
      title: "Phát hiện Transfer Hook tùy chỉnh trên Token-2022",
      detail: "Chương trình {auth} sẽ tự động chạy mỗi khi token được chuyển.",
    },
    unverified_mint_account: {
      title: "Chưa xác minh được tài khoản Mint trên chuỗi",
      detail: "Solana Mainnet RPC không xác nhận cấu trúc chuẩn SPL Token hoặc Token-2022.",
    },
    lp_entities_excluded: {
      title: "Đã loại trừ {count} ví LP / sàn giao dịch / đốt token",
      detail: "Đã điều chỉnh tỷ lệ tập trung bằng cách loại trừ thực thể không phải cá voi ({entities}).",
    },
    extreme_top10_concentration: {
      title: "Mức tập trung Top 10 ví quá cao{adj}",
      detail: "10 ví ngoài LP lớn nhất đang giữ {pct}% tổng cung (>= 50%).",
    },
    elevated_top10_concentration: {
      title: "Mức tập trung Top 10 ví ở mức cao{adj}",
      detail: "10 ví ngoài LP lớn nhất đang giữ {pct}% tổng cung (>= 30%).",
    },
    single_whale_concentration: {
      title: "Một ví đơn lẻ nắm giữ quá nhiều",
      detail: "Ví ngoài LP lớn nhất nắm giữ {pct}% tổng cung (>= 20%).",
    },
    critical_low_liquidity: {
      title: "Thanh khoản DEX quá mỏng",
      detail: "Dự trữ DEX quan sát được chỉ {usd} (< $25K), rủi ro trượt giá và rút thanh khoản rất cao.",
    },
    moderate_low_liquidity: {
      title: "Độ sâu thanh khoản DEX còn nông",
      detail: "Dự trữ DEX quan sát được là {usd} (< $100K).",
    },
    healthy_liquidity: {
      title: "Thanh khoản pool DEX dồi dào",
      detail: "Dự trữ DEX quan sát được là {usd} (>= $100K).",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "Chênh lệch FDV và thanh khoản quá lớn",
      detail: "FDV ({fdv}) gấp {ratio}x thanh khoản DEX (> 50x).",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "Tỷ lệ FDV trên thanh khoản cao",
      detail: "FDV ({fdv}) gấp {ratio}x thanh khoản DEX (> 20x).",
    },
    missing_liquidity_data: {
      title: "Chưa lập chỉ mục dữ liệu thanh khoản DEX",
      detail: "CoinGecko Onchain API không trả về dự trữ DEX hoạt động cho token này.",
    },
    severe_24h_drawdown: {
      title: "Giá giảm mạnh trong 24h",
      detail: "Giá token đã giảm {pct}% trong 24 giờ qua.",
    },
    heavy_sell_pressure: {
      title: "Áp lực bán mạnh trong 24h",
      detail: "Tỷ lệ Mua/Bán 24h là {ratio} ({buys} lệnh mua so với {sells} lệnh bán).",
    },
    low_trader_diversity: {
      title: "Ít ví giao dịch gần đây (rủi ro wash-trading)",
      detail: "{trades} giao dịch DEX gần đây chỉ đến từ {traders} ví độc lập.",
    },
    heavy_recent_dump_flow: {
      title: "Lực xả lớn gần đây tại pool chính",
      detail: "Khối lượng bán gần đây ({sellUsd}) vượt quá 3x khối lượng mua ({buyUsd}).",
    },
    weak_metadata_socials: {
      title: "Thiếu website hoặc kênh mạng xã hội dự án",
      detail: "CoinGecko chưa ghi nhận website hoặc tài khoản xã hội chính thức nào.",
    },
    weak_metadata_gt_score: {
      title: "Điểm GeckoTerminal thấp",
      detail: "Điểm chất lượng GeckoTerminal đạt {score} (< 40).",
    },
  },
  pt: {
    active_mint_authority: {
      title: "Autoridade de emissão (Mint) ainda ativa",
      detail: "A autoridade {auth} pode emitir novos tokens sem limite e diluir detentores.",
    },
    revoked_mint_authority: {
      title: "Autoridade de emissão revogada",
      detail: "O fornecimento não pode ser inflacionado via mintAuthority.",
    },
    active_freeze_authority: {
      title: "Autoridade de congelamento (Freeze) ativa (risco honeypot)",
      detail: "A autoridade {auth} pode congelar contas e impedir vendas.",
    },
    revoked_freeze_authority: {
      title: "Autoridade de congelamento revogada",
      detail: "Nenhuma conta administrativa pode congelar saldos dos usuários.",
    },
    token2022_permanent_delegate: {
      title: "Delegado permanente Token-2022 ativo",
      detail: "O delegado {auth} pode transferir ou queimar tokens de qualquer carteira sem assinatura.",
    },
    token2022_non_transferable: {
      title: "Token-2022 intransferível (Soulbound)",
      detail: "A extensão nonTransferable impede vender ou transferir os tokens.",
    },
    token2022_extreme_transfer_fee: {
      title: "Taxa de transferência extrema Token-2022 ({pct}%)",
      detail: "TransferFeeConfig cobra {pct}% por transferência (>= 10%).",
    },
    token2022_elevated_transfer_fee: {
      title: "Taxa de transferência elevada Token-2022 ({pct}%)",
      detail: "TransferFeeConfig cobra {pct}% por transferência (>= 2%).",
    },
    token2022_transfer_hook: {
      title: "Transfer Hook customizado Token-2022",
      detail: "O programa {auth} executa em toda transferência do token.",
    },
    unverified_mint_account: {
      title: "Conta Mint não verificada on-chain",
      detail: "O RPC da Solana Mainnet não confirmou o layout padrão SPL ou Token-2022.",
    },
    lp_entities_excluded: {
      title: "Excluídas {count} carteiras de LP / corretora / queima",
      detail: "Concentração ajustada sem entidades não baleia ({entities}).",
    },
    extreme_top10_concentration: {
      title: "Concentração extrema no Top 10{adj}",
      detail: "As 10 maiores contas fora de LP controlam {pct}% do fornecimento (>= 50%).",
    },
    elevated_top10_concentration: {
      title: "Concentração elevada no Top 10{adj}",
      detail: "As 10 maiores contas fora de LP controlam {pct}% do fornecimento (>= 30%).",
    },
    single_whale_concentration: {
      title: "Domínio de uma única carteira",
      detail: "A maior carteira fora de LP detém {pct}% do fornecimento (>= 20%).",
    },
    critical_low_liquidity: {
      title: "Liquidez DEX criticamente baixa",
      detail: "A reserva DEX observada é {usd} (< $25K), gerando forte derrapagem e risco de rug.",
    },
    moderate_low_liquidity: {
      title: "Profundidade DEX reduzida",
      detail: "A reserva DEX observada é {usd} (< $100K).",
    },
    healthy_liquidity: {
      title: "Boa liquidez nos pools DEX",
      detail: "A reserva DEX observada é {usd} (>= $100K).",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "Desequilíbrio extremo entre FDV e liquidez",
      detail: "O FDV ({fdv}) é {ratio}x a liquidez DEX (> 50x).",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "Relação FDV / liquidez elevada",
      detail: "O FDV ({fdv}) é {ratio}x a liquidez DEX (> 20x).",
    },
    missing_liquidity_data: {
      title: "Liquidez DEX não indexada",
      detail: "A CoinGecko Onchain API não retornou reservas DEX ativas para este token.",
    },
    severe_24h_drawdown: {
      title: "Queda acentuada em 24h",
      detail: "O preço do token caiu {pct}% nas últimas 24 horas.",
    },
    heavy_sell_pressure: {
      title: "Forte pressão vendedora em 24h",
      detail: "A proporção compra/venda em 24h é {ratio} ({buys} compras vs {sells} vendas).",
    },
    low_trader_diversity: {
      title: "Baixa diversidade de traders recentes (risco de wash-trading)",
      detail: "{trades} negociações recentes vieram de apenas {traders} carteiras distintas.",
    },
    heavy_recent_dump_flow: {
      title: "Forte fluxo vendedor recente no pool principal",
      detail: "O volume vendedor recente ({sellUsd}) excede em 3x o comprador ({buyUsd}).",
    },
    weak_metadata_socials: {
      title: "Sem site ou redes sociais do projeto",
      detail: "A CoinGecko não indexou site oficial ou perfis sociais para este token.",
    },
    weak_metadata_gt_score: {
      title: "Pontuação GeckoTerminal baixa",
      detail: "A pontuação de qualidade GeckoTerminal é {score} (< 40).",
    },
  },
  fr: {
    active_mint_authority: {
      title: "Autorité d'émission (Mint) toujours active",
      detail: "L'adresse {auth} peut émettre des jetons sans limite et diluer les détenteurs.",
    },
    revoked_mint_authority: {
      title: "Autorité d'émission révoquée",
      detail: "L'offre ne peut pas être augmentée arbitrairement via mintAuthority.",
    },
    active_freeze_authority: {
      title: "Autorité de gel (Freeze) active (risque honeypot)",
      detail: "L'adresse {auth} peut geler les comptes et empêcher la revente.",
    },
    revoked_freeze_authority: {
      title: "Autorité de gel révoquée",
      detail: "Aucun administrateur ne peut geler les comptes des détenteurs.",
    },
    token2022_permanent_delegate: {
      title: "Délégué permanent Token-2022 actif",
      detail: "Le délégué {auth} peut transférer ou brûler les jetons de tout portefeuille sans signature.",
    },
    token2022_non_transferable: {
      title: "Token-2022 non transférable (Soulbound)",
      detail: "L'extension nonTransferable empêche toute vente ou transfert.",
    },
    token2022_extreme_transfer_fee: {
      title: "Taxe de transfert Token-2022 extrême ({pct}%)",
      detail: "TransferFeeConfig prélève {pct}% par transfert (>= 10%).",
    },
    token2022_elevated_transfer_fee: {
      title: "Frais de transfert Token-2022 élevés ({pct}%)",
      detail: "TransferFeeConfig prélève {pct}% par transfert (>= 2%).",
    },
    token2022_transfer_hook: {
      title: "Hook de transfert personnalisé Token-2022",
      detail: "Le programme {auth} s'exécute à chaque transfert du jeton.",
    },
    unverified_mint_account: {
      title: "Compte Mint non vérifié on-chain",
      detail: "Le RPC Solana Mainnet n'a pas confirmé un format SPL Token ou Token-2022 standard.",
    },
    lp_entities_excluded: {
      title: "{count} adresses LP / exchange / burn exclues",
      detail: "Concentration ajustée hors entités non-baleines ({entities}).",
    },
    extreme_top10_concentration: {
      title: "Concentration extrême du Top 10{adj}",
      detail: "Les 10 principaux comptes hors LP contrôlent {pct}% de l'offre (>= 50%).",
    },
    elevated_top10_concentration: {
      title: "Concentration élevée du Top 10{adj}",
      detail: "Les 10 principaux comptes hors LP contrôlent {pct}% de l'offre (>= 30%).",
    },
    single_whale_concentration: {
      title: "Domination d'un seul portefeuille",
      detail: "Le plus gros portefeuille hors LP détient {pct}% de l'offre (>= 20%).",
    },
    critical_low_liquidity: {
      title: "Liquidité DEX très faible",
      detail: "La réserve DEX observée est de {usd} (< $25K), avec fort risque de glissement ou rug.",
    },
    moderate_low_liquidity: {
      title: "Profondeur de pool DEX limitée",
      detail: "La réserve DEX observée est de {usd} (< $100K).",
    },
    healthy_liquidity: {
      title: "Liquidité DEX solide",
      detail: "La réserve DEX observée atteint {usd} (>= $100K).",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "Déséquilibre extrême FDV / liquidité",
      detail: "Le FDV ({fdv}) représente {ratio}x la liquidité DEX (> 50x).",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "Ratio FDV / liquidité élevé",
      detail: "Le FDV ({fdv}) représente {ratio}x la liquidité DEX (> 20x).",
    },
    missing_liquidity_data: {
      title: "Données de liquidité DEX non indexées",
      detail: "CoinGecko Onchain API n'a pas renvoyé de réserve DEX active pour ce jeton.",
    },
    severe_24h_drawdown: {
      title: "Forte baisse sur 24h",
      detail: "Le cours du jeton a chuté de {pct}% sur les dernières 24 heures.",
    },
    heavy_sell_pressure: {
      title: "Forte pression vendeuse sur 24h",
      detail: "Le ratio achats/ventes sur 24h est de {ratio} ({buys} achats contre {sells} ventes).",
    },
    low_trader_diversity: {
      title: "Faible diversité des traders récents (risque de wash-trading)",
      detail: "{trades} transactions DEX récentes proviennent de seulement {traders} adresses distinctes.",
    },
    heavy_recent_dump_flow: {
      title: "Important flux vendeur récent sur le pool principal",
      detail: "Le volume vendeur récent ({sellUsd}) dépasse 3x le volume acheteur ({buyUsd}).",
    },
    weak_metadata_socials: {
      title: "Site web ou réseaux officiels absents",
      detail: "CoinGecko ne recense aucun site ou compte social officiel pour ce jeton.",
    },
    weak_metadata_gt_score: {
      title: "Score GeckoTerminal faible",
      detail: "Le score qualité GeckoTerminal est de {score} (< 40).",
    },
  },
  tr: {
    active_mint_authority: {
      title: "Basım Yetkisi (Mint Authority) Hâlâ Aktif",
      detail: "{auth} yetkili adresi sınırsız yeni token basıp payları sulandırabilir.",
    },
    revoked_mint_authority: {
      title: "Basım Yetkisi İptal Edildi",
      detail: "Arz mintAuthority üzerinden keyfi olarak artırılamaz.",
    },
    active_freeze_authority: {
      title: "Dondurma Yetkisi (Freeze) Aktif (Honeypot Riski)",
      detail: "{auth} yetkili adresi hesapları dondurup satışı engelleyebilir.",
    },
    revoked_freeze_authority: {
      title: "Dondurma Yetkisi İptal Edildi",
      detail: "Yönetici yetkisi kullanıcı token hesaplarını donduramaz.",
    },
    token2022_permanent_delegate: {
      title: "Token-2022 Kalıcı Vekil (Permanent Delegate) Aktif",
      detail: "{auth} vekil adresi imza olmadan herhangi bir cüzdandan token aktarabilir veya yakabilir.",
    },
    token2022_non_transferable: {
      title: "Token-2022 Transfer Edilemez (Soulbound)",
      detail: "nonTransferable uzantısı kullanıcıların token satmasını veya göndermesini engeller.",
    },
    token2022_extreme_transfer_fee: {
      title: "Token-2022 Aşırı Transfer Vergisi ({pct}%)",
      detail: "TransferFeeConfig transferlerde {pct}% kesinti uygular (>= 10%).",
    },
    token2022_elevated_transfer_fee: {
      title: "Token-2022 Transfer Ücreti ({pct}%)",
      detail: "TransferFeeConfig transferlerde {pct}% kesinti uygular (>= 2%).",
    },
    token2022_transfer_hook: {
      title: "Token-2022 Özel Transfer Hook Programı",
      detail: "{auth} özel programı her token transferinde çalışır.",
    },
    unverified_mint_account: {
      title: "Mint Hesabı Zincirde Doğrulanamadı",
      detail: "Solana Mainnet RPC standart bir SPL Token veya Token-2022 yapısı doğrulamadı.",
    },
    lp_entities_excluded: {
      title: "{count} LP / Borsa / Yakım Cüzdanı Hariç Tutuldu",
      detail: "Balina dışı varlıklar hariç tutularak yoğunlaşma düzeltildi ({entities}).",
    },
    extreme_top10_concentration: {
      title: "Aşırı İlk-10 Cüzdan Yoğunlaşması{adj}",
      detail: "LP dışı ilk 10 hesap toplam arzın {pct}% kısmını kontrol ediyor (>= 50%).",
    },
    elevated_top10_concentration: {
      title: "Yüksek İlk-10 Cüzdan Yoğunlaşması{adj}",
      detail: "LP dışı ilk 10 hesap toplam arzın {pct}% kısmını kontrol ediyor (>= 30%).",
    },
    single_whale_concentration: {
      title: "Tek Büyük Cüzdan Baskınlığı",
      detail: "En büyük LP dışı cüzdan toplam arzın {pct}% kısmını tutuyor (>= 20%).",
    },
    critical_low_liquidity: {
      title: "Kritik Düzeyde Düşük DEX Likiditesi",
      detail: "Gözlenen DEX rezervi {usd} (< $25K); yüksek kayma ve rug riski taşır.",
    },
    moderate_low_liquidity: {
      title: "Sığ DEX Havuz Derinliği",
      detail: "Gözlenen DEX rezervi {usd} (< $100K).",
    },
    healthy_liquidity: {
      title: "Güçlü DEX Havuz Likiditesi",
      detail: "Gözlenen DEX rezervi {usd} (>= $100K).",
    },
    extreme_fdv_liquidity_mismatch: {
      title: "Aşırı FDV / Likidite Dengesizliği",
      detail: "FDV ({fdv}), DEX likiditesinin {ratio}x katı (> 50x).",
    },
    elevated_fdv_liquidity_mismatch: {
      title: "Yüksek FDV / Likidite Oranı",
      detail: "FDV ({fdv}), DEX likiditesinin {ratio}x katı (> 20x).",
    },
    missing_liquidity_data: {
      title: "DEX Likidite Verisi İndekslenmedi",
      detail: "CoinGecko Onchain API bu token için aktif DEX rezervi döndürmedi.",
    },
    severe_24h_drawdown: {
      title: "24 Saatlik Sert Fiyat Düşüşü",
      detail: "Token fiyatı son 24 saatte {pct}% düştü.",
    },
    heavy_sell_pressure: {
      title: "24 Saatlik Yoğun Satış Baskısı",
      detail: "24 saatlik Alım/Satım oranı {ratio} ({buys} alım, {sells} satış).",
    },
    low_trader_diversity: {
      title: "Düşük Yatırımcı Çeşitliliği (Wash-Trading Riski)",
      detail: "Son {trades} DEX işlemi yalnızca {traders} farklı cüzdandan geldi.",
    },
    heavy_recent_dump_flow: {
      title: "Ana Havuzda Yoğun Son Satış Akışı",
      detail: "Son satış hacmi ({sellUsd}), alım hacminin ({buyUsd}) 3 katını aşıyor.",
    },
    weak_metadata_socials: {
      title: "Proje Sosyal Medya / Web Sitesi Eksik",
      detail: "CoinGecko token bilgisinde resmi web sitesi veya sosyal hesap yok.",
    },
    weak_metadata_gt_score: {
      title: "Düşük GeckoTerminal Puanı",
      detail: "GeckoTerminal kalite puanı {score} (< 40).",
    },
  },
};

export function localizeRiskFlag(
  flag: RiskFlag,
  locale: LocaleCode
): { title: string; detail: string } {
  if (locale === "en") {
    return { title: flag.title, detail: flag.detail };
  }

  const dict = RISK_FLAG_TEMPLATES[locale] ?? RISK_FLAG_TEMPLATES.zh;
  let key: FindingKey | null = null;
  const params: Record<string, string> = {};

  switch (flag.id) {
    case "active_mint_authority":
      key = "active_mint_authority";
      params.auth = firstMatch(flag.detail, /^Authority\s+(\S+)/);
      break;
    case "revoked_mint_authority":
      key = "revoked_mint_authority";
      break;
    case "active_freeze_authority":
      key = "active_freeze_authority";
      params.auth = firstMatch(flag.detail, /^Authority\s+(\S+)/);
      break;
    case "revoked_freeze_authority":
      key = "revoked_freeze_authority";
      break;
    case "token2022_permanent_delegate":
      key = "token2022_permanent_delegate";
      params.auth = firstMatch(flag.detail, /^Delegate\s+(\S+)/);
      break;
    case "token2022_non_transferable":
      key = "token2022_non_transferable";
      break;
    case "token2022_extreme_transfer_fee":
      key = "token2022_extreme_transfer_fee";
      params.pct = firstMatch(flag.title, /\(([\d.]+)%\)/);
      break;
    case "token2022_elevated_transfer_fee":
      key = "token2022_elevated_transfer_fee";
      params.pct = firstMatch(flag.title, /\(([\d.]+)%\)/);
      break;
    case "token2022_transfer_hook":
      key = "token2022_transfer_hook";
      params.auth = firstMatch(flag.detail, /^Custom program\s+(\S+)/);
      break;
    case "unverified_mint_account":
      key = "unverified_mint_account";
      break;
    case "lp_entities_excluded":
      key = "lp_entities_excluded";
      params.count = firstMatch(flag.title, /Excluded\s+(\d+)/, "0");
      params.entities = firstMatch(flag.detail, /\(([^)]+)\)\.?$/, "");
      break;
    case "extreme_top10_concentration":
      key = "extreme_top10_concentration";
      params.adj = flag.title.includes("(LP-adjusted)") ? LP_ADJ_SUFFIX[locale] : "";
      params.pct = firstMatch(flag.detail, /control\s+([\d.]+)%/);
      break;
    case "elevated_top10_concentration":
      key = "elevated_top10_concentration";
      params.adj = flag.title.includes("(LP-adjusted)") ? LP_ADJ_SUFFIX[locale] : "";
      params.pct = firstMatch(flag.detail, /control\s+([\d.]+)%/);
      break;
    case "single_whale_concentration":
      key = "single_whale_concentration";
      params.pct = firstMatch(flag.detail, /holds\s+([\d.]+)%/);
      break;
    case "critical_low_liquidity":
      key = "critical_low_liquidity";
      params.usd = firstMatch(flag.detail, /reserve is\s+(\$[^\s(]+)/);
      break;
    case "moderate_low_liquidity":
      key = "moderate_low_liquidity";
      params.usd = firstMatch(flag.detail, /reserve is\s+(\$[^\s(]+)/);
      break;
    case "healthy_liquidity":
      key = "healthy_liquidity";
      params.usd = firstMatch(flag.detail, /reserve is\s+(\$[^\s(]+)/);
      break;
    case "extreme_fdv_liquidity_mismatch":
      key = "extreme_fdv_liquidity_mismatch";
      params.fdv = firstMatch(flag.detail, /FDV\s+\((\$[^)]+)\)/);
      params.ratio = firstMatch(flag.detail, /is\s+([\d.]+)x/);
      break;
    case "elevated_fdv_liquidity_mismatch":
      key = "elevated_fdv_liquidity_mismatch";
      params.fdv = firstMatch(flag.detail, /FDV\s+\((\$[^)]+)\)/);
      params.ratio = firstMatch(flag.detail, /is\s+([\d.]+)x/);
      break;
    case "missing_liquidity_data":
      key = "missing_liquidity_data";
      break;
    case "severe_24h_drawdown":
      key = "severe_24h_drawdown";
      params.pct = firstMatch(flag.detail, /dropped\s+([+-]?[\d.]+)%/);
      break;
    case "heavy_sell_pressure":
      key = "heavy_sell_pressure";
      params.ratio = firstMatch(flag.detail, /ratio is\s+([\d.]+)/);
      params.buys = firstMatch(flag.detail, /\((\d+)\s+buys/);
      params.sells = firstMatch(flag.detail, /vs\s+(\d+)\s+sells/);
      break;
    case "low_trader_diversity":
      key = "low_trader_diversity";
      params.trades = firstMatch(flag.detail, /^(\d+)\s+recent/);
      params.traders = firstMatch(flag.detail, /only\s+(\d+)\s+unique/);
      break;
    case "heavy_recent_dump_flow":
      key = "heavy_recent_dump_flow";
      params.sellUsd = firstMatch(flag.detail, /sell volume\s+\((\$[^)]+)\)/i);
      params.buyUsd = firstMatch(flag.detail, /buy volume\s+\((\$[^)]+)\)/i);
      break;
    case "weak_metadata_or_score":
      if (flag.title.includes("Socials")) {
        key = "weak_metadata_socials";
      } else {
        key = "weak_metadata_gt_score";
        params.score = firstMatch(flag.detail, /score is\s+([^\s(]+)/);
      }
      break;
  }

  if (!key) {
    return { title: flag.title, detail: flag.detail };
  }

  const tpl = dict[key];
  return {
    title: fillParams(tpl.title, params),
    detail: fillParams(tpl.detail, params),
  };
}

type GuardCode =
  | "ACTIVE_FREEZE_AUTHORITY"
  | "ACTIVE_MINT_AUTHORITY"
  | "TOKEN2022_PERMANENT_DELEGATE"
  | "TOKEN2022_NON_TRANSFERABLE"
  | "TOKEN2022_EXTREME_TRANSFER_FEE"
  | "TOKEN2022_TRANSFER_HOOK"
  | "SAFETY_SCORE_BELOW_THRESHOLD"
  | "MODERATE_RISK_SCORE"
  | "CRITICAL_LOW_LIQUIDITY"
  | "JUPITER_QUOTE_UNAVAILABLE"
  | "PRICE_GAP_EXCEEDED"
  | "ELEVATED_PRICE_GAP"
  | "EXTREME_PRICE_IMPACT"
  | "HIGH_PRICE_IMPACT"
  | "ALL_CHECKS_PASSED";

const GUARD_REASON_TEMPLATES: Record<NonEnLocale, Record<GuardCode, FindingTemplate>> = {
  zh: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "冻结权限仍激活: 硬拦截",
      detail: "冻结权限 ({auth}) 可在买入后锁定买家账户，阻止卖出。",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "增发权限仍激活",
      detail: "铸币权限尚未销毁，存在供应通胀稀释风险。",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Token-2022 永久委托人激活: 硬拦截",
      detail: "永久委托人 ({auth}) 可在成交后直接转走或销毁持仓代币。",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 不可转移限制: 硬拦截",
      detail: "买入后代币无法转账或再次卖出。",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Token-2022 转账税高达 {pct}%: 硬拦截",
      detail: "转账税超过 10% 上限（{bps} bps）。",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "检测到 Token-2022 自定义转账钩子",
      detail: "每次转账都会执行自定义程序 {auth}。",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "安全评分 {score}/100 低于策略下限 ({floor})",
      detail: "共触发 {highCount} 项高危警报。",
    },
    MODERATE_RISK_SCORE: {
      title: "中等安全评分 ({score}/100)",
      detail: "中等风险，执行前请人工核对风险明细。",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "DEX 流动性极低 (< $25K)",
      detail: "当前可观测 DEX 流动性仅 {usd}，滑点与撤池风险极高。",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "暂无法获取 Jupiter 实时报价",
      detail: "未能获得可用于比对 CoinGecko 基准价的 Jupiter 兑换路由报价。",
    },
    PRICE_GAP_EXCEEDED: {
      title: "执行价差 {gap}% 超过 {limit}% 拦截阈值",
      detail: "Jupiter 实际成交价 ({jupUsd}) 较 CoinGecko 基准价 ({cgUsd}) 偏离 {gap}%。",
    },
    ELEVATED_PRICE_GAP: {
      title: "CoinGecko 与 Jupiter 价差偏高 ({gap}%)",
      detail: "成交报价与 CoinGecko 参考价偏离 {gap}%（超过 2% 警戒线）。",
    },
    EXTREME_PRICE_IMPACT: {
      title: "兑换价格冲击过高 ({impact}%)",
      detail: "当前交易规模在可用 Jupiter 路由上产生超过 10% 的价格冲击。",
    },
    HIGH_PRICE_IMPACT: {
      title: "兑换价格冲击偏高 ({impact}%)",
      detail: "当前交易规模在路由上产生超过 3% 的价格冲击。",
    },
    ALL_CHECKS_PASSED: {
      title: "全部交易前风控检查已通过",
      detail: "增发/冻结权限已销毁，安全分 {score}/100，Jupiter 报价与 CoinGecko 基准价偏差 {gap} 在策略范围内。",
    },
  },
  es: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "Autoridad de congelación activa: bloqueo",
      detail: "La autoridad ({auth}) puede congelar las cuentas compradoras tras el swap.",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "Autoridad de emisión activa",
      detail: "El suministro todavía puede inflarse desde mintAuthority.",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Delegado permanente Token-2022 activo: bloqueo",
      detail: "El delegado ({auth}) puede retirar o quemar tokens tras la compra.",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 no transferible: bloqueo",
      detail: "Los tokens no pueden venderse ni transferirse tras comprarlos.",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Impuesto Token-2022 {pct}%: bloqueo",
      detail: "La comisión de transferencia supera el 10% ({bps} bps).",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "Transfer Hook Token-2022 detectado",
      detail: "El programa {auth} ejecuta lógica personalizada en cada transferencia.",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "Puntuación {score}/100 por debajo del mínimo ({floor})",
      detail: "Se activaron {highCount} alertas de severidad HIGH.",
    },
    MODERATE_RISK_SCORE: {
      title: "Puntuación de seguridad moderada ({score}/100)",
      detail: "Riesgo moderado: verifica las señales antes de ejecutar.",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "Liquidez DEX críticamente baja (< $25K)",
      detail: "Liquidez observada de {usd}, expuesta a fuerte deslizamiento.",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "Cotización de Jupiter no disponible",
      detail: "No se pudo obtener ruta en Jupiter para comparar frente a CoinGecko.",
    },
    PRICE_GAP_EXCEEDED: {
      title: "Diferencia de precio {gap}% supera el límite de {limit}%",
      detail: "El precio en Jupiter ({jupUsd}) es {gap}% peor que en CoinGecko ({cgUsd}).",
    },
    ELEVATED_PRICE_GAP: {
      title: "Diferencia CoinGecko vs Jupiter elevada ({gap}%)",
      detail: "La cotización difiere un {gap}% del precio de referencia CoinGecko (> 2%).",
    },
    EXTREME_PRICE_IMPACT: {
      title: "Impacto en precio extremo ({impact}%)",
      detail: "El tamaño de la orden genera más de 10% de impacto en la ruta Jupiter.",
    },
    HIGH_PRICE_IMPACT: {
      title: "Impacto en precio elevado ({impact}%)",
      detail: "El tamaño de la orden genera más de 3% de impacto en la ruta.",
    },
    ALL_CHECKS_PASSED: {
      title: "Todos los controles pre-swap superados",
      detail: "Autoridades revocadas, puntuación {score}/100 y brecha frente a CoinGecko dentro del límite ({gap}).",
    },
  },
  de: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "Freeze-Authority aktiv: Harte Blockade",
      detail: "Freeze-Authority ({auth}) kann Käuferkonten nach dem Swap einfrieren.",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "Mint-Authority aktiv",
      detail: "Das Angebot kann weiterhin über die Mint-Authority erhöht werden.",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Token-2022 Permanent Delegate aktiv: Harte Blockade",
      detail: "Permanent Delegate ({auth}) kann gekaufte Token einziehen oder verbrennen.",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 nicht übertragbar: Harte Blockade",
      detail: "Token lassen sich nach dem Kauf weder verkaufen noch übertragen.",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Token-2022 Transfersteuer {pct}%: Harte Blockade",
      detail: "Transfergebühr überschreitet 10% ({bps} bps).",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "Token-2022 Transfer-Hook erkannt",
      detail: "Das Hook-Programm {auth} führt bei jedem Transfer Code aus.",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "Safety-Score {score}/100 unter Richtlinien-Minimum ({floor})",
      detail: "{highCount} Warnung(en) mit Schweregrad HIGH ausgelöst.",
    },
    MODERATE_RISK_SCORE: {
      title: "Moderater Safety-Score ({score}/100)",
      detail: "Moderates Risiko: Details vor der Ausführung prüfen.",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "Kritisch dünne DEX-Liquidität (< $25K)",
      detail: "Beobachtete DEX-Liquidität {usd} mit hohem Slippage-Risiko.",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "Jupiter-Quote nicht verfügbar",
      detail: "Kein Live-Jupiter-Quote zum Abgleich gegen den CoinGecko-Referenzpreis verfügbar.",
    },
    PRICE_GAP_EXCEEDED: {
      title: "Ausführungsspread {gap}% überschreitet {limit}%-Limit",
      detail: "Effektiver Jupiter-Preis ({jupUsd}) liegt {gap}% schlechter als CoinGecko ({cgUsd}).",
    },
    ELEVATED_PRICE_GAP: {
      title: "Erhöhter Spread CoinGecko vs. Jupiter ({gap}%)",
      detail: "Quote weicht um {gap}% vom CoinGecko-Referenzpreis ab (> 2%).",
    },
    EXTREME_PRICE_IMPACT: {
      title: "Extremer Preis-Impact ({impact}%)",
      detail: "Die Ordergröße verursacht > 10% Preis-Impact auf der Jupiter-Route.",
    },
    HIGH_PRICE_IMPACT: {
      title: "Erhöhter Preis-Impact ({impact}%)",
      detail: "Die Ordergröße verursacht > 3% Preis-Impact auf der Route.",
    },
    ALL_CHECKS_PASSED: {
      title: "Alle Pre-Trade-Prüfungen bestanden",
      detail: "Mint/Freeze widerrufen, Score {score}/100, Jupiter-Quote innerhalb von {gap} zu CoinGecko.",
    },
  },
  ja: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "凍結権限が有効: 強制ブロック",
      detail: "凍結権限 ({auth}) によりスワップ後に買い手口座が凍結される恐れがあります。",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "ミント権限が有効",
      detail: "供給量が追加発行される可能性があります。",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Token-2022 恒久委任者が有効: 強制ブロック",
      detail: "委任先 ({auth}) が購入後のトークンを回収または焼却できます。",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 譲渡不可: 強制ブロック",
      detail: "購入後の売却・送金が仕様上できません。",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Token-2022 送金税 {pct}%: 強制ブロック",
      detail: "送金手数料が 10% を超えています（{bps} bps）。",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "Token-2022 カスタム Transfer Hook 検出",
      detail: "送金ごとにフックプログラム {auth} が実行されます。",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "安全スコア {score}/100 がポリシー下限 ({floor}) 未満",
      detail: "HIGH 重要度の警告が {highCount} 件発生しています。",
    },
    MODERATE_RISK_SCORE: {
      title: "中程度の安全スコア ({score}/100)",
      detail: "中程度のリスクがあります。詳細を確認してください。",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "DEX 流動性が極めて薄い (< $25K)",
      detail: "観測された流動性は {usd} で、大きなスリッページとラグの危険があります。",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "Jupiter ルート見積もり取得不可",
      detail: "CoinGecko 基準価格と比較するライブ見積もりを取得できませんでした。",
    },
    PRICE_GAP_EXCEEDED: {
      title: "執行価格差 {gap}% が上限 {limit}% を超過",
      detail: "Jupiter 実効価格 ({jupUsd}) が CoinGecko 基準価格 ({cgUsd}) より {gap}% 割高です。",
    },
    ELEVATED_PRICE_GAP: {
      title: "CoinGecko との価格差が拡大 ({gap}%)",
      detail: "見積価格が CoinGecko 参照価格と {gap}% 乖離しています（> 2%）。",
    },
    EXTREME_PRICE_IMPACT: {
      title: "価格インパクトが極大 ({impact}%)",
      detail: "注文サイズにより Jupiter ルート上で 10% 超の価格インパクトが生じます。",
    },
    HIGH_PRICE_IMPACT: {
      title: "価格インパクトが高め ({impact}%)",
      detail: "注文サイズによりルート上で 3% 超の価格インパクトが生じます。",
    },
    ALL_CHECKS_PASSED: {
      title: "全トレード前ガードレール通過",
      detail: "発行/凍結権限は放棄済み、安全スコア {score}/100、価格乖離は {gap} で許容内です。",
    },
  },
  ko: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "동결 권한 활성: 강제 차단",
      detail: "동결 권한 ({auth}) 이 스왑 직후 구매자 계정을 동결할 수 있습니다.",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "발행 권한 활성",
      detail: "발행 권한으로 공급량이 추가 발행될 수 있습니다.",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Token-2022 영구 위임자 활성: 강제 차단",
      detail: "영구 위임자 ({auth}) 가 매수 후 토큰을 탈취하거나 소각할 수 있습니다.",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 전송 불가: 강제 차단",
      detail: "매수 후 토큰을 매도하거나 전송할 수 없습니다.",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Token-2022 전송 세율 {pct}%: 강제 차단",
      detail: "전송 수수료가 10% 를 초과합니다 ({bps} bps).",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "Token-2022 커스텀 Transfer Hook 감지",
      detail: "전송마다 훅 프로그램 {auth} 가 임의 로직을 실행합니다.",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "안전 점수 {score}/100 이 정책 하한 ({floor}) 미달",
      detail: "HIGH 심각도 경고 {highCount} 건이 감지되었습니다.",
    },
    MODERATE_RISK_SCORE: {
      title: "중간 안전 점수 ({score}/100)",
      detail: "중간 위험 신호가 감지되어 실행 전 확인이 필요합니다.",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "DEX 유동성 매우 부족 (< $25K)",
      detail: "관측된 DEX 유동성이 {usd} 로 슬리피지 및 러그 위험이 큽니다.",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "Jupiter 경로 견적 조회 불가",
      detail: "CoinGecko 기준가와 대조할 실시간 Jupiter 스왑 견적을 받지 못했습니다.",
    },
    PRICE_GAP_EXCEEDED: {
      title: "체결 괴리율 {gap}% 가 허용치 {limit}% 초과",
      detail: "Jupiter 실효 체결가 ({jupUsd}) 가 CoinGecko 현물가 ({cgUsd}) 보다 {gap}% 불리합니다.",
    },
    ELEVATED_PRICE_GAP: {
      title: "CoinGecko 대비 Jupiter 가격 괴리 ({gap}%)",
      detail: "실행 견적이 CoinGecko 기준가 대비 {gap}% 차이납니다 (> 2%).",
    },
    EXTREME_PRICE_IMPACT: {
      title: "극심한 가격 충격 ({impact}%)",
      detail: "주문 규모가 Jupiter 경로에서 10% 이상의 가격 충격을 유발합니다.",
    },
    HIGH_PRICE_IMPACT: {
      title: "높은 가격 충격 ({impact}%)",
      detail: "주문 규모가 경로에서 3% 이상의 가격 충격을 유발합니다.",
    },
    ALL_CHECKS_PASSED: {
      title: "모든 스왑 전 가드레일 통과",
      detail: "권한 소각 확인, 안전 점수 {score}/100, Jupiter 견적과 CoinGecko 기준가 괴리 ({gap}) 정상.",
    },
  },
  vi: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "Quyền đóng băng đang bật: Chặn cứng",
      detail: "Quyền đóng băng ({auth}) có thể khóa tài khoản người mua ngay sau khi swap.",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "Quyền phát hành đang bật",
      detail: "Nguồn cung vẫn có thể bị đúc thêm bởi mintAuthority.",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Ủy quyền vĩnh viễn Token-2022: Chặn cứng",
      detail: "Địa chỉ ủy quyền ({auth}) có thể thu hồi hoặc đốt token sau khi mua.",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 không thể chuyển: Chặn cứng",
      detail: "Không thể bán hoặc chuyển token sau khi mua.",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Thuế chuyển Token-2022 {pct}%: Chặn cứng",
      detail: "Phí chuyển vượt ngưỡng 10% ({bps} bps).",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "Phát hiện Transfer Hook Token-2022",
      detail: "Chương trình {auth} chạy logic tùy chỉnh trên mỗi lần chuyển.",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "Điểm an toàn {score}/100 dưới mức tối thiểu ({floor})",
      detail: "Kích hoạt {highCount} cảnh báo mức độ HIGH.",
    },
    MODERATE_RISK_SCORE: {
      title: "Điểm an toàn trung bình ({score}/100)",
      detail: "Rủi ro trung bình: cần kiểm tra kỹ trước khi giao dịch.",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "Thanh khoản DEX quá mỏng (< $25K)",
      detail: "Thanh khoản DEX quan sát được là {usd}, rủi ro trượt giá và rug rất cao.",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "Không lấy được báo giá Jupiter",
      detail: "Không thể lấy báo giá swap trực tiếp từ Jupiter để đối chiếu với CoinGecko.",
    },
    PRICE_GAP_EXCEEDED: {
      title: "Chênh lệch giá {gap}% vượt giới hạn {limit}%",
      detail: "Giá thực thi Jupiter ({jupUsd}) kém hơn {gap}% so với giá tham chiếu CoinGecko ({cgUsd}).",
    },
    ELEVATED_PRICE_GAP: {
      title: "Chênh lệch giá CoinGecko vs Jupiter cao ({gap}%)",
      detail: "Báo giá thực thi chênh {gap}% so với giá tham chiếu CoinGecko (> 2%).",
    },
    EXTREME_PRICE_IMPACT: {
      title: "Tác động giá quá lớn ({impact}%)",
      detail: "Khối lượng lệnh gây tác động giá > 10% trên tuyến Jupiter.",
    },
    HIGH_PRICE_IMPACT: {
      title: "Tác động giá cao ({impact}%)",
      detail: "Khối lượng lệnh gây tác động giá > 3% trên tuyến hoán đổi.",
    },
    ALL_CHECKS_PASSED: {
      title: "Đã đạt toàn bộ kiểm tra an toàn",
      detail: "Quyền Mint/Freeze đã hủy, điểm an toàn {score}/100, chênh lệch giá ({gap}) trong ngưỡng cho phép.",
    },
  },
  pt: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "Autoridade de congelamento ativa: bloqueio",
      detail: "A autoridade ({auth}) pode congelar a conta do comprador após a troca.",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "Autoridade de emissão ativa",
      detail: "O fornecimento ainda pode ser inflacionado pela autoridade de emissão.",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Delegado permanente Token-2022 ativo: bloqueio",
      detail: "O delegado ({auth}) pode confiscar ou queimar tokens após a compra.",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 intransferível: bloqueio",
      detail: "Os tokens não podem ser vendidos ou transferidos após a compra.",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Taxa Token-2022 de {pct}%: bloqueio",
      detail: "A taxa de transferência ultrapassa 10% ({bps} bps).",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "Transfer Hook Token-2022 detectado",
      detail: "O programa {auth} executa lógica customizada em toda transferência.",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "Pontuação {score}/100 abaixo do mínimo ({floor})",
      detail: "Foram acionados {highCount} alertas de severidade HIGH.",
    },
    MODERATE_RISK_SCORE: {
      title: "Pontuação de segurança moderada ({score}/100)",
      detail: "Risco moderado: revise os alertas antes de executar.",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "Liquidez DEX criticamente baixa (< $25K)",
      detail: "Liquidez DEX observada de {usd}, sujeita a alta derrapagem ou rug.",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "Cotação Jupiter indisponível",
      detail: "Não foi possível obter cotação ao vivo na Jupiter para comparar com a CoinGecko.",
    },
    PRICE_GAP_EXCEEDED: {
      title: "Diferença de execução {gap}% excede limite de {limit}%",
      detail: "O preço efetivo na Jupiter ({jupUsd}) está {gap}% pior que na CoinGecko ({cgUsd}).",
    },
    ELEVATED_PRICE_GAP: {
      title: "Diferença CoinGecko vs Jupiter elevada ({gap}%)",
      detail: "A cotação difere {gap}% do preço de referência CoinGecko (> 2%).",
    },
    EXTREME_PRICE_IMPACT: {
      title: "Impacto de preço extremo ({impact}%)",
      detail: "O valor da ordem causa mais de 10% de impacto na rota Jupiter.",
    },
    HIGH_PRICE_IMPACT: {
      title: "Impacto de preço elevado ({impact}%)",
      detail: "O valor da ordem causa mais de 3% de impacto na rota.",
    },
    ALL_CHECKS_PASSED: {
      title: "Todas as travas pré-swap aprovadas",
      detail: "Autoridades revogadas, pontuação {score}/100 e spread frente à CoinGecko ({gap}) dentro da política.",
    },
  },
  fr: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "Autorité de gel active: blocage strict",
      detail: "L'autorité ({auth}) peut geler le compte acheteur après le swap.",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "Autorité d'émission active",
      detail: "L'offre du jeton peut encore être gonflée via mintAuthority.",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Délégué permanent Token-2022 actif: blocage strict",
      detail: "Le délégué ({auth}) peut saisir ou brûler les jetons après l'achat.",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 non transférable: blocage strict",
      detail: "Les jetons ne peuvent être ni revendus ni transférés après achat.",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Taxe de transfert Token-2022 {pct}%: blocage strict",
      detail: "Les frais de transfert dépassent 10% ({bps} bps).",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "Transfer Hook Token-2022 détecté",
      detail: "Le programme {auth} exécute un code arbitraire à chaque transfert.",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "Score de sécurité {score}/100 sous le seuil ({floor})",
      detail: "{highCount} alerte(s) de gravité HIGH déclenchée(s).",
    },
    MODERATE_RISK_SCORE: {
      title: "Score de sécurité modéré ({score}/100)",
      detail: "Risque modéré: vérifiez les signaux avant d'exécuter.",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "Liquidité DEX critique (< $25K)",
      detail: "Liquidité DEX observée de {usd}, exposée à un fort glissement.",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "Devis Jupiter indisponible",
      detail: "Impossible d'obtenir un devis Jupiter pour comparer au prix CoinGecko.",
    },
    PRICE_GAP_EXCEEDED: {
      title: "Écart d'exécution {gap}% supérieur au plafond de {limit}%",
      detail: "Le prix effectif Jupiter ({jupUsd}) est {gap}% plus élevé que CoinGecko ({cgUsd}).",
    },
    ELEVATED_PRICE_GAP: {
      title: "Écart CoinGecko vs Jupiter élevé ({gap}%)",
      detail: "Le devis diffère de {gap}% du prix de référence CoinGecko (> 2%).",
    },
    EXTREME_PRICE_IMPACT: {
      title: "Impact de prix extrême ({impact}%)",
      detail: "La taille d'ordre provoque > 10% d'impact sur la route Jupiter.",
    },
    HIGH_PRICE_IMPACT: {
      title: "Impact de prix élevé ({impact}%)",
      detail: "La taille d'ordre provoque > 3% d'impact sur la route.",
    },
    ALL_CHECKS_PASSED: {
      title: "Tous les contrôles pré-swap validés",
      detail: "Autorités révoquées, score {score}/100 et écart Jupiter/CoinGecko ({gap}) conforme.",
    },
  },
  tr: {
    ACTIVE_FREEZE_AUTHORITY: {
      title: "Dondurma Yetkisi Aktif: Sert Engel",
      detail: "Dondurma yetkisi ({auth}) takastan sonra alıcı hesabını dondurabilir.",
    },
    ACTIVE_MINT_AUTHORITY: {
      title: "Basım Yetkisi Aktif",
      detail: "Token arzı basım yetkisiyle hâlâ artırılabilir.",
    },
    TOKEN2022_PERMANENT_DELEGATE: {
      title: "Token-2022 Kalıcı Vekil Aktif: Sert Engel",
      detail: "Kalıcı vekil ({auth}) alım sonrası tokenları çekebilir veya yakabilir.",
    },
    TOKEN2022_NON_TRANSFERABLE: {
      title: "Token-2022 Transfer Edilemez: Sert Engel",
      detail: "Tokenlar satın alındıktan sonra satılamaz veya aktarılamaz.",
    },
    TOKEN2022_EXTREME_TRANSFER_FEE: {
      title: "Token-2022 Transfer Vergisi {pct}%: Sert Engel",
      detail: "Transfer ücreti %10 sınırını aşıyor ({bps} bps).",
    },
    TOKEN2022_TRANSFER_HOOK: {
      title: "Token-2022 Özel Transfer Hook Tespit Edildi",
      detail: "{auth} hook programı her transferde özel mantık çalıştırır.",
    },
    SAFETY_SCORE_BELOW_THRESHOLD: {
      title: "Güvenlik Puanı {score}/100 Politika Alt Sınırının ({floor}) Altında",
      detail: "{highCount} adet HIGH seviyesinde uyarı tetiklendi.",
    },
    MODERATE_RISK_SCORE: {
      title: "Orta Güvenlik Puanı ({score}/100)",
      detail: "Orta risk: işlem öncesi uyarıları doğrulayın.",
    },
    CRITICAL_LOW_LIQUIDITY: {
      title: "Kritik Düzeyde Düşük DEX Likiditesi (< $25K)",
      detail: "Gözlenen DEX likiditesi {usd}; yüksek kayma ve rug riski oluşturuyor.",
    },
    JUPITER_QUOTE_UNAVAILABLE: {
      title: "Jupiter Rota Teklifi Alınamadı",
      detail: "CoinGecko spot fiyatıyla karşılaştırılacak canlı Jupiter teklifi alınamadı.",
    },
    PRICE_GAP_EXCEEDED: {
      title: "İşlem Fiyat Farkı {gap}%, {limit}% Sınırını Aşıyor",
      detail: "Jupiter efektif fiyatı ({jupUsd}), CoinGecko spot fiyatından ({cgUsd}) {gap}% daha kötü.",
    },
    ELEVATED_PRICE_GAP: {
      title: "Yüksek CoinGecko - Jupiter Farkı ({gap}%)",
      detail: "Teklif fiyatı CoinGecko referans fiyatından {gap}% sapıyor (> 2%).",
    },
    EXTREME_PRICE_IMPACT: {
      title: "Aşırı Fiyat Etkisi ({impact}%)",
      detail: "İşlem büyüklüğü mevcut Jupiter rotasında > %10 fiyat etkisi yaratıyor.",
    },
    HIGH_PRICE_IMPACT: {
      title: "Yüksek Fiyat Etkisi ({impact}%)",
      detail: "İşlem büyüklüğü rotada > %3 fiyat etkisi yaratıyor.",
    },
    ALL_CHECKS_PASSED: {
      title: "Tüm İşlem Öncesi Korumalar Geçildi",
      detail: "Yetkiler iptal edildi, güvenlik puanı {score}/100 ve fiyat farkı ({gap}) politika içinde.",
    },
  },
};

export function localizeGuardReason(
  reason: GuardReason,
  locale: LocaleCode
): { title: string; detail: string } {
  if (locale === "en") {
    return { title: reason.title, detail: reason.detail };
  }

  const dict = GUARD_REASON_TEMPLATES[locale] ?? GUARD_REASON_TEMPLATES.zh;
  const code = reason.code as GuardCode;
  const tpl = dict[code];
  if (!tpl) {
    return { title: reason.title, detail: reason.detail };
  }

  const params: Record<string, string> = {};
  switch (code) {
    case "ACTIVE_FREEZE_AUTHORITY":
      params.auth = firstMatch(reason.detail, /\(([^)]+)\)/);
      break;
    case "TOKEN2022_PERMANENT_DELEGATE":
      params.auth = firstMatch(reason.detail, /\(([^)]+)\)/);
      break;
    case "TOKEN2022_EXTREME_TRANSFER_FEE":
      params.pct = firstMatch(reason.title, /([\d.]+)%/);
      params.bps = firstMatch(reason.detail, /\((\d+)\s+bps\)/);
      break;
    case "TOKEN2022_TRANSFER_HOOK":
      params.auth = firstMatch(reason.detail, /program\s+(\S+)/);
      break;
    case "SAFETY_SCORE_BELOW_THRESHOLD":
      params.score = firstMatch(reason.title, /Score\s+(\d+)\/100/);
      params.floor = firstMatch(reason.title, /\((\d+)\)/);
      params.highCount = firstMatch(reason.detail, /Triggered\s+(\d+)/, "1");
      break;
    case "MODERATE_RISK_SCORE":
      params.score = firstMatch(reason.title, /\((\d+)\/100\)/);
      break;
    case "CRITICAL_LOW_LIQUIDITY":
      params.usd = firstMatch(reason.detail, /liquidity is\s+(\$[^,]+)/);
      break;
    case "PRICE_GAP_EXCEEDED":
      params.gap = firstMatch(reason.title, /Spread\s+([+-]?[\d.]+)%/);
      params.limit = firstMatch(reason.title, /Exceeds\s+([\d.]+)%/);
      params.jupUsd = firstMatch(reason.detail, /price\s+\(([^)]+)\)/);
      params.cgUsd = firstMatch(reason.detail, /spot price\s+\(([^)]+)\)/);
      break;
    case "ELEVATED_PRICE_GAP":
      params.gap = firstMatch(reason.title, /\(([+-]?[\d.]+)%\)/);
      break;
    case "EXTREME_PRICE_IMPACT":
    case "HIGH_PRICE_IMPACT":
      params.impact = firstMatch(reason.title, /\(([+-]?[\d.]+)%\)/);
      break;
    case "ALL_CHECKS_PASSED":
      params.score = firstMatch(reason.detail, /score\s+(\d+)\/100/);
      params.gap = firstMatch(reason.detail, /within\s+([^.\s]+\.?[^.]*)/, "policy");
      break;
  }

  return {
    title: fillParams(tpl.title, params),
    detail: fillParams(tpl.detail, params),
  };
}

const GUARD_DECISION_SUMMARY: Record<
  NonEnLocale,
  Record<GuardDecision, string>
> = {
  zh: {
    BLOCK: "已拦截买入 {sym}: {reason}。",
    WARN: "买入 {sym} 风险提示: {reason}。",
    ALLOW: "已放行买入 {sym}: 链上权限已验证安全，且 CoinGecko 与 Jupiter 价差可控。",
  },
  es: {
    BLOCK: "Swap hacia {sym} BLOQUEADO: {reason}.",
    WARN: "PRECAUCIÓN al hacer swap a {sym}: {reason}.",
    ALLOW: "Swap hacia {sym} PERMITIDO: autoridades seguras y diferencial CoinGecko vs Jupiter controlado.",
  },
  de: {
    BLOCK: "Swap in {sym} BLOCKIERT: {reason}.",
    WARN: "VORSICHT bei Swap in {sym}: {reason}.",
    ALLOW: "Swap in {sym} FREIGEGEBEN: On-Chain-Rechte sicher und geringer CoinGecko-Jupiter-Spread.",
  },
  ja: {
    BLOCK: "{sym} へのスワップをブロック: {reason}。",
    WARN: "{sym} へのスワップに注意: {reason}。",
    ALLOW: "{sym} へのスワップを許可: オンチェーン権限は安全で CoinGecko との価格差も適正です。",
  },
  ko: {
    BLOCK: "{sym} 스왑 차단됨: {reason}.",
    WARN: "{sym} 스왑 주의: {reason}.",
    ALLOW: "{sym} 스왑 허용됨: 온체인 권한 안전 및 CoinGecko 대비 가격 괴리 정상.",
  },
  vi: {
    BLOCK: "ĐÃ CHẶN swap sang {sym}: {reason}.",
    WARN: "CẢNH BÁO khi swap sang {sym}: {reason}.",
    ALLOW: "CHO PHÉP swap sang {sym}: quyền on-chain an toàn và chênh lệch giá CoinGecko-Jupiter thấp.",
  },
  pt: {
    BLOCK: "Swap para {sym} BLOQUEADO: {reason}.",
    WARN: "ATENÇÃO ao fazer swap para {sym}: {reason}.",
    ALLOW: "Swap para {sym} LIBERADO: autoridades seguras e spread CoinGecko vs Jupiter controlado.",
  },
  fr: {
    BLOCK: "Swap vers {sym} BLOQUÉ: {reason}.",
    WARN: "PRUDENCE sur le swap vers {sym}: {reason}.",
    ALLOW: "Swap vers {sym} AUTORISÉ: autorités sûres et écart CoinGecko/Jupiter maîtrisé.",
  },
  tr: {
    BLOCK: "{sym} takası ENGELLENDİ: {reason}.",
    WARN: "{sym} takası için UYARI: {reason}.",
    ALLOW: "{sym} takasına İZİN VERİLDİ: zincir içi yetkiler güvenli ve CoinGecko-Jupiter makası dar.",
  },
};

export function localizeGuardSummary(
  result: SwapGuardResult,
  locale: LocaleCode
): string {
  if (locale === "en") return result.summary;
  const templates = GUARD_DECISION_SUMMARY[locale] ?? GUARD_DECISION_SUMMARY.zh;
  const tpl = templates[result.decision];
  const sym = result.outputSymbol || "Token";

  const targetSeverity = result.decision === "BLOCK" ? "HIGH" : "MEDIUM";
  const matchedReason = result.reasons.find((r) => r.severity === targetSeverity);
  const localizedReasonTitle = matchedReason
    ? localizeGuardReason(matchedReason, locale).title
    : result.reasons[0]
      ? localizeGuardReason(result.reasons[0], locale).title
      : "";

  return fillParams(tpl, { sym, reason: localizedReasonTitle });
}

type ScoutReasonKey =
  | "unverified_mint"
  | "active_mint"
  | "active_freeze"
  | "low_liquidity"
  | "high_fdv_liq"
  | "low_buy_sell"
  | "revoked_both"
  | "reserve_ok"
  | "ratio_ok";

const SCOUT_REASON_TEMPLATES: Record<NonEnLocale, Record<ScoutReasonKey, string>> = {
  zh: {
    unverified_mint: "Solana 主网 RPC 未能验证 Mint 账户结构。",
    active_mint: "增发权限仍激活（存在通胀增发风险）。",
    active_freeze: "冻结权限仍激活（存在蜜罐风险）。",
    low_liquidity: "流动性 {liq} 低于策略下限 {floor}。",
    high_fdv_liq: "FDV/流动性比值 {ratio}x 超过上限 {cap}x。",
    low_buy_sell: "24小时买卖笔数比 {ratio} 低于下限 {floor}。",
    revoked_both: "链上增发与冻结权限均已销毁。",
    reserve_ok: "流动池储备 {liq} 符合策略要求。",
    ratio_ok: "24小时买卖笔数比 {ratio}。",
  },
  es: {
    unverified_mint: "Mint no verificado en Solana Mainnet RPC.",
    active_mint: "Autoridad Mint aún ACTIVA (riesgo de inflación).",
    active_freeze: "Autoridad Freeze aún ACTIVA (riesgo honeypot).",
    low_liquidity: "Liquidez {liq} inferior al mínimo {floor}.",
    high_fdv_liq: "Ratio FDV/Liquidez {ratio}x supera el tope {cap}x.",
    low_buy_sell: "Ratio Compra/Venta 24h {ratio} inferior a {floor}.",
    revoked_both: "Autoridades Mint y Freeze revocadas on-chain.",
    reserve_ok: "Reserva {liq} cumple el mínimo.",
    ratio_ok: "Ratio Compra/Venta 24h {ratio}.",
  },
  de: {
    unverified_mint: "Mint-Konto über Solana Mainnet RPC nicht verifiziert.",
    active_mint: "Mint-Authority noch AKTIV (Inflationsrisiko).",
    active_freeze: "Freeze-Authority noch AKTIV (Honeypot-Risiko).",
    low_liquidity: "Liquidität {liq} unter Minimum {floor}.",
    high_fdv_liq: "FDV/Liquiditäts-Verhältnis {ratio}x über Cap {cap}x.",
    low_buy_sell: "24h Kauf/Verkauf-Verhältnis {ratio} unter {floor}.",
    revoked_both: "Mint- und Freeze-Rechte on-chain widerrufen.",
    reserve_ok: "Reserve {liq} erfüllt Mindestanforderung.",
    ratio_ok: "24h Kauf/Verkauf-Verhältnis {ratio}.",
  },
  ja: {
    unverified_mint: "Solana Mainnet RPC で Mint アカウントを確認できませんでした。",
    active_mint: "ミント権限が有効のままです（インフレリスク）。",
    active_freeze: "凍結権限が有効のままです（ハニーポットリスク）。",
    low_liquidity: "流動性 {liq} が下限 {floor} を下回っています。",
    high_fdv_liq: "FDV/流動性比率 {ratio}x が上限 {cap}x を超過。",
    low_buy_sell: "24時間売買比率 {ratio} が下限 {floor} 未満です。",
    revoked_both: "オンチェーンでミント/凍結権限とも放棄済み。",
    reserve_ok: "準備金 {liq} はポリシー基準を満たしています。",
    ratio_ok: "24時間売買比率 {ratio}。",
  },
  ko: {
    unverified_mint: "Solana 메인넷 RPC 에서 Mint 계정을 확인하지 못했습니다.",
    active_mint: "발행 권한이 활성 상태입니다 (인플레이션 위험).",
    active_freeze: "동결 권한이 활성 상태입니다 (허니팟 위험).",
    low_liquidity: "유동성 {liq} 이 최소 기준 {floor} 미만입니다.",
    high_fdv_liq: "FDV/유동성 비율 {ratio}x 가 상한 {cap}x 를 초과했습니다.",
    low_buy_sell: "24시간 매수/매도 비율 {ratio} 이 기준 {floor} 미만입니다.",
    revoked_both: "온체인 발행 및 동결 권한 소각 확인.",
    reserve_ok: "유동성 {liq} 이 정책 하한을 충족합니다.",
    ratio_ok: "24시간 매수/매도 비율 {ratio}.",
  },
  vi: {
    unverified_mint: "Không xác minh được tài khoản Mint trên Solana Mainnet RPC.",
    active_mint: "Quyền Mint vẫn BẬT (rủi ro lạm phát nguồn cung).",
    active_freeze: "Quyền Freeze vẫn BẬT (rủi ro honeypot).",
    low_liquidity: "Thanh khoản {liq} thấp hơn mức tối thiểu {floor}.",
    high_fdv_liq: "Tỷ lệ FDV/Thanh khoản {ratio}x vượt trần {cap}x.",
    low_buy_sell: "Tỷ lệ Mua/Bán 24h {ratio} thấp hơn {floor}.",
    revoked_both: "Quyền Mint và Freeze đã hủy bỏ on-chain.",
    reserve_ok: "Dự trữ {liq} đạt ngưỡng chính sách.",
    ratio_ok: "Tỷ lệ Mua/Bán 24h {ratio}.",
  },
  pt: {
    unverified_mint: "Conta Mint não verificada no RPC da Solana Mainnet.",
    active_mint: "Autoridade Mint ainda ATIVA (risco de inflação).",
    active_freeze: "Autoridade Freeze ainda ATIVA (risco honeypot).",
    low_liquidity: "Liquidez {liq} abaixo do mínimo {floor}.",
    high_fdv_liq: "Relação FDV/Liquidez {ratio}x excede teto de {cap}x.",
    low_buy_sell: "Proporção Compra/Venda 24h {ratio} abaixo de {floor}.",
    revoked_both: "Autoridades Mint e Freeze revogadas on-chain.",
    reserve_ok: "Reserva {liq} atende ao piso da política.",
    ratio_ok: "Proporção Compra/Venda 24h {ratio}.",
  },
  fr: {
    unverified_mint: "Compte Mint non vérifié sur Solana Mainnet RPC.",
    active_mint: "Autorité Mint toujours ACTIVE (risque d'inflation).",
    active_freeze: "Autorité Freeze toujours ACTIVE (risque honeypot).",
    low_liquidity: "Liquidité {liq} inférieure au seuil {floor}.",
    high_fdv_liq: "Ratio FDV/Liquidité {ratio}x supérieur au plafond {cap}x.",
    low_buy_sell: "Ratio Achats/Ventes 24h {ratio} sous {floor}.",
    revoked_both: "Autorités Mint et Freeze révoquées on-chain.",
    reserve_ok: "Réserve {liq} conforme au plancher défini.",
    ratio_ok: "Ratio Achats/Ventes 24h {ratio}.",
  },
  tr: {
    unverified_mint: "Mint hesabı Solana Mainnet RPC üzerinde doğrulanamadı.",
    active_mint: "Mint yetkisi hâlâ AKTİF (enflasyon riski).",
    active_freeze: "Freeze yetkisi hâlâ AKTİF (honeypot riski).",
    low_liquidity: "Likidite {liq}, alt sınır olan {floor} altında.",
    high_fdv_liq: "FDV/Likidite oranı {ratio}x, {cap}x üst sınırını aşıyor.",
    low_buy_sell: "24 saatlik Alım/Satım oranı {ratio}, {floor} altında.",
    revoked_both: "Mint ve Freeze yetkileri zincirde iptal edildi.",
    reserve_ok: "Rezerv {liq} politika alt sınırını karşılıyor.",
    ratio_ok: "24 saatlik Alım/Satım oranı {ratio}.",
  },
};

export function localizeScoutReason(reason: string, locale: LocaleCode): string {
  if (locale === "en") return reason;
  const dict = SCOUT_REASON_TEMPLATES[locale] ?? SCOUT_REASON_TEMPLATES.zh;

  if (reason.startsWith("Mint account could not be verified")) {
    return dict.unverified_mint;
  }
  if (reason.startsWith("Mint authority is still ACTIVE")) {
    return dict.active_mint;
  }
  if (reason.startsWith("Freeze authority is still ACTIVE")) {
    return dict.active_freeze;
  }
  if (reason.startsWith("Liquidity ")) {
    const liq = firstMatch(reason, /^Liquidity\s+(\S+)/);
    const floor = firstMatch(reason, /minimum\s+([^\s.]+)/);
    return fillParams(dict.low_liquidity, { liq, floor });
  }
  if (reason.startsWith("FDV/Liquidity ratio")) {
    const ratio = firstMatch(reason, /ratio\s+([\d.]+)x/);
    const cap = firstMatch(reason, /exceeds\s+([\d.]+)x/);
    return fillParams(dict.high_fdv_liq, { ratio, cap });
  }
  if (reason.includes("Buy/Sell ratio") && reason.includes("below")) {
    const ratio = firstMatch(reason, /ratio\s+([\d.]+)/);
    const floor = firstMatch(reason, /below\s+([^\s.]+)/);
    return fillParams(dict.low_buy_sell, { ratio, floor });
  }
  if (reason.startsWith("Mint & Freeze authorities revoked")) {
    return dict.revoked_both;
  }
  if (reason.startsWith("Reserve ")) {
    const liq = firstMatch(reason, /^Reserve\s+(\S+)/);
    return fillParams(dict.reserve_ok, { liq });
  }
  if (reason.startsWith("24h Buy/Sell ratio")) {
    const ratio = firstMatch(reason, /ratio\s+([^\s.]+)/);
    return fillParams(dict.ratio_ok, { ratio });
  }

  return reason;
}

type WalletReasonKey =
  | "unverified_mint"
  | "active_freeze"
  | "perm_delegate"
  | "non_transferable"
  | "transfer_fee"
  | "active_mint"
  | "thin_liquidity"
  | "no_price"
  | "safe";

const WALLET_REASON_TEMPLATES: Record<NonEnLocale, Record<WalletReasonKey, string>> = {
  zh: {
    unverified_mint: "Solana RPC 未能验证该代币 Mint 账户。",
    active_freeze: "冻结权限激活（存在蜜罐或资金冻结风险）。",
    perm_delegate: "Token-2022 永久委托人激活（存在钱包资产被转走风险）。",
    non_transferable: "Token-2022 不可转移限制（无法卖出）。",
    transfer_fee: "Token-2022 转账税达 {pct}% (>= 10%)。",
    active_mint: "增发权限激活（存在无限增发稀释风险）。",
    thin_liquidity: "DEX 流动性极薄 (< $25K)。",
    no_price: "CoinGecko 链上暂未索引到价格（流动性过低或未验证）。",
    safe: "增发与冻结权限已销毁，且具备 CoinGecko 报价与活跃 DEX 流动性。",
  },
  es: {
    unverified_mint: "Cuenta Mint no verificada en Solana RPC.",
    active_freeze: "Autoridad Freeze ACTIVA (riesgo de congelación / honeypot).",
    perm_delegate: "Delegado permanente Token-2022 ACTIVO (riesgo de vaciado).",
    non_transferable: "Token-2022 no transferible (no se puede vender).",
    transfer_fee: "Comisión Token-2022 del {pct}% (>= 10%).",
    active_mint: "Autoridad Mint ACTIVA (riesgo de inflación).",
    thin_liquidity: "Liquidez DEX muy baja (< $25K).",
    no_price: "Sin precio on-chain indexado en CoinGecko.",
    safe: "Autoridades Mint y Freeze revocadas; con precio y liquidez DEX activa.",
  },
  de: {
    unverified_mint: "Mint-Konto über Solana RPC nicht verifiziert.",
    active_freeze: "Freeze-Authority AKTIV (Honeypot-Risiko).",
    perm_delegate: "Token-2022 Permanent Delegate AKTIV (Abflussrisiko).",
    non_transferable: "Token-2022 nicht übertragbar (unverkäuflich).",
    transfer_fee: "Token-2022-Transfergebühr {pct}% (>= 10%).",
    active_mint: "Mint-Authority AKTIV (Inflationsrisiko).",
    thin_liquidity: "Kritisch dünne DEX-Liquidität (< $25K).",
    no_price: "Kein On-Chain-Preis auf CoinGecko indexiert.",
    safe: "Mint/Freeze widerrufen; mit aktivem DEX-Preis und Liquidität.",
  },
  ja: {
    unverified_mint: "Solana RPC で Mint アカウントを確認できません。",
    active_freeze: "凍結権限が有効（ハニーポット・凍結リスク）。",
    perm_delegate: "Token-2022 恒久委任者が有効（資産抜き取りリスク）。",
    non_transferable: "Token-2022 譲渡不可（売却不可）。",
    transfer_fee: "Token-2022 送金手数料 {pct}% (>= 10%)。",
    active_mint: "ミント権限が有効（供給希薄化リスク）。",
    thin_liquidity: "DEX 流動性が極めて薄い (< $25K)。",
    no_price: "CoinGecko 上に価格データがありません（流動性不足または未検証）。",
    safe: "ミント/凍結権限とも放棄済みで、DEX 流動性と価格が確認されています。",
  },
  ko: {
    unverified_mint: "Solana RPC 에서 Mint 계정을 확인하지 못했습니다.",
    active_freeze: "동결 권한 활성 (허니팟 / 동결 위험).",
    perm_delegate: "Token-2022 영구 위임자 활성 (지갑 인출 위험).",
    non_transferable: "Token-2022 전송 불가 (매도 불가).",
    transfer_fee: "Token-2022 전송 수수료 {pct}% (>= 10%).",
    active_mint: "발행 권한 활성 (공급 희석 위험).",
    thin_liquidity: "DEX 유동성 매우 부족 (< $25K).",
    no_price: "CoinGecko 온체인 가격 미색인 (유동성 부족 또는 미검증).",
    safe: "발행/동결 권한 소각 확인 및 활성 DEX 유동성 보유.",
  },
  vi: {
    unverified_mint: "Không xác minh được Mint trên Solana RPC.",
    active_freeze: "Quyền Freeze ĐANG BẬT (rủi ro honeypot/khóa ví).",
    perm_delegate: "Ủy quyền vĩnh viễn Token-2022 ĐANG BẬT (rủi ro rút ví).",
    non_transferable: "Token-2022 không thể chuyển (không bán được).",
    transfer_fee: "Phí chuyển Token-2022 {pct}% (>= 10%).",
    active_mint: "Quyền Mint ĐANG BẬT (rủi ro lạm phát).",
    thin_liquidity: "Thanh khoản DEX quá mỏng (< $25K).",
    no_price: "Chưa có giá on-chain trên CoinGecko.",
    safe: "Đã hủy quyền Mint/Freeze và có thanh khoản DEX hoạt động.",
  },
  pt: {
    unverified_mint: "Conta Mint não verificada no Solana RPC.",
    active_freeze: "Autoridade Freeze ATIVA (risco de honeypot/congelamento).",
    perm_delegate: "Delegado permanente Token-2022 ATIVO (risco de drenagem).",
    non_transferable: "Token-2022 intransferível (não pode ser vendido).",
    transfer_fee: "Taxa Token-2022 de {pct}% (>= 10%).",
    active_mint: "Autoridade Mint ATIVA (risco de inflação).",
    thin_liquidity: "Liquidez DEX criticamente baixa (< $25K).",
    no_price: "Sem preço on-chain indexado na CoinGecko.",
    safe: "Autoridades Mint e Freeze revogadas; com liquidez DEX ativa.",
  },
  fr: {
    unverified_mint: "Compte Mint non vérifié sur Solana RPC.",
    active_freeze: "Autorité Freeze ACTIVE (risque de gel/honeypot).",
    perm_delegate: "Délégué permanent Token-2022 ACTIF (risque de drainage).",
    non_transferable: "Token-2022 non transférable (vente impossible).",
    transfer_fee: "Taxe Token-2022 de {pct}% (>= 10%).",
    active_mint: "Autorité Mint ACTIVE (risque d'inflation).",
    thin_liquidity: "Liquidité DEX très faible (< $25K).",
    no_price: "Aucun prix on-chain indexé sur CoinGecko.",
    safe: "Autorités Mint et Freeze révoquées; prix et liquidité DEX actifs.",
  },
  tr: {
    unverified_mint: "Mint hesabı Solana RPC üzerinde doğrulanamadı.",
    active_freeze: "Freeze yetkisi AKTİF (honeypot/dondurma riski).",
    perm_delegate: "Token-2022 Kalıcı Vekil AKTİF (cüzdan boşaltma riski).",
    non_transferable: "Token-2022 transfer edilemez (satılamaz).",
    transfer_fee: "Token-2022 transfer ücreti {pct}% (>= 10%).",
    active_mint: "Mint yetkisi AKTİF (arz sulanma riski).",
    thin_liquidity: "Kritik derecede zayıf DEX likiditesi (< $25K).",
    no_price: "CoinGecko üzerinde fiyat indekslenmemiş.",
    safe: "Mint ve Freeze yetkileri iptal edildi; aktif DEX likiditesi mevcut.",
  },
};

export function localizeWalletReason(reason: string, locale: LocaleCode): string {
  if (locale === "en") return reason;
  const dict = WALLET_REASON_TEMPLATES[locale] ?? WALLET_REASON_TEMPLATES.zh;

  if (reason.startsWith("Mint account could not be verified")) return dict.unverified_mint;
  if (reason.startsWith("Freeze authority ACTIVE")) return dict.active_freeze;
  if (reason.startsWith("Token-2022 Permanent Delegate ACTIVE")) return dict.perm_delegate;
  if (reason.startsWith("Token-2022 Non-Transferable")) return dict.non_transferable;
  if (reason.startsWith("Token-2022 transfer fee")) {
    const pct = firstMatch(reason, /fee\s+([\d.]+)%/);
    return fillParams(dict.transfer_fee, { pct });
  }
  if (reason.startsWith("Mint authority ACTIVE")) return dict.active_mint;
  if (reason.startsWith("Critically thin DEX liquidity")) return dict.thin_liquidity;
  if (reason.startsWith("No CoinGecko on-chain price indexed")) return dict.no_price;
  if (reason.startsWith("Mint & Freeze authorities revoked")) return dict.safe;

  return reason;
}

const MOVE_SECTION_TITLES: Record<LocaleCode, string> = {
  en: "Why Did It Move? (Price Action & Order Flow)",
  zh: "异动与资金流归因",
  es: "¿Por qué se movió? (Precio y flujo)",
  de: "Kursbewegung & Orderflow-Treiber",
  ja: "価格変動の要因（売買フロー・競合比較）",
  ko: "가격 변동 원인 (수급 및 동종 비교)",
  vi: "Nguyên nhân biến động giá & dòng tiền",
  pt: "Por que se moveu? (Preço e fluxo)",
  fr: "Pourquoi ça bouge ? (Prix et flux)",
  tr: "Neden Hareket Etti? (Fiyat ve Akış)",
};

export function localizeMoveSectionTitle(locale: LocaleCode): string {
  return MOVE_SECTION_TITLES[locale] ?? MOVE_SECTION_TITLES.en;
}
