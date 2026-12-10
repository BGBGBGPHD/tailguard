# TailGuard Design System — "Institutional Forensic Dossier"

## 1. Visual Theme & Atmosphere

TailGuard is a zero-hallucination Solana token due-diligence workstation styled as an **Institutional Forensic Dossier** — merging the quiet editorial authority of a Financial Times intelligence memo with the archival precision of a Swiss audit sheet.

Where typical Web3/crypto dashboards default to cold `#070b14` dark navy screens, neon emerald glows, and bubbly rounded-2xl cards, TailGuard launches by default in **Warm Archival Paper** (`data-theme="paper"`) with a 1-click **Nocturnal Ink** (`data-theme="ink"`) warm-charcoal dark mode in the masthead. Depth is built through subtle surface stepping (`canvas` → `sheet` → `well`) and crisp 1px architectural hairlines (`--border-rule`), never glassmorphism or nested cards-inside-cards.

**Core Signatures:**
- **Editorial Authority + Machine Precision**: `Newsreader` serif for display headlines, token names, and the safety score numeral; `Instrument Sans` for crisp UI controls; `IBM Plex Mono` (`tabular-nums`) for mint addresses, `[S1]` citations, and financial tables.
- **Tinted Warm Neutrals**: Zero pure `#000` or `#fff`, zero blue-slate casts. Every neutral carries warm paper/ink undertones.
- **Deliberate Signal Vermilion**: `#c84b24` (Paper) / `#e26a44` (Ink) reserved strictly for primary actions, focus rings, and interactive accents.
- **Sharp Architectural Geometry**: `2px–6px` corner radii (`rounded-[2px]` to `rounded-[6px]`), flat ledger borders, and left-border severity accents (`3px`).

---

## 2. Color Palette & Roles

### Paper Theme (`html[data-theme="paper"]` — Default)
| Token | Hex | Role |
|---|---|---|
| `--bg-canvas` | `#f6f3ec` | Primary archival parchment page canvas |
| `--bg-sheet` | `#fbf9f4` | Elevated ivory dossier sheet surface |
| `--bg-well` | `#efeae0` | Recessed linen well (inputs, headers, code blocks) |
| `--bg-well-hover` | `#e6dfd2` | Interactive hover state on wells |
| `--ink-primary` | `#171513` | Primary obsidian ink (>15:1 contrast on paper) |
| `--ink-secondary` | `#4d463e` | Secondary warm umber body text (>7.5:1 contrast) |
| `--ink-muted` | `#746c61` | Stone metadata, timestamps, column headers (≥4.6:1) |
| `--border-rule` | `#ddd6c7` | Standard 1px architectural hairline |
| `--border-strong` | `#b9b09f` | Emphasized input & dropdown borders |
| `--accent-brand` | `#c84b24` | Signal vermilion primary CTA & focus indicator |
| `--accent-brand-soft` | `#f8e8e2` | Selection & citation flash tint |
| `--status-safe` | `#146346` | Green light / revoked authority / positive delta |
| `--status-warn` | `#9a5a08` | Yellow light / medium risk / caution |
| `--status-danger` | `#b4232c` | Red light / active authority / high risk |
| `--status-info` | `#23527c` | Fallback telemetry / informational badge |

### Ink Theme (`html[data-theme="ink"]`)
| Token | Hex | Role |
|---|---|---|
| `--bg-canvas` | `#141311` | Warm obsidian charcoal canvas |
| `--bg-sheet` | `#1c1a17` | Elevated dark dossier sheet |
| `--bg-well` | `#25221e` | Recessed charcoal well |
| `--bg-well-hover` | `#2f2b26` | Interactive hover state on wells |
| `--ink-primary` | `#f3efe6` | Warm ivory primary text |
| `--ink-secondary` | `#c4bcb0` | Secondary muted parchment text |
| `--ink-muted` | `#968e82` | Metadata & labels |
| `--border-rule` | `#312d27` | Crisp dark hairline |
| `--border-strong` | `#4a443b` | Emphasized borders |
| `--accent-brand` | `#e26a44` | Warm vermilion accent |
| `--accent-brand-soft` | `#341d16` | Selection & flash tint |

---

## 3. Typography Rules

- **Editorial Serif (`--font-serif`)**: `"Newsreader", Georgia, "Times New Roman", serif`
  - Hero `h1`: `clamp(2.25rem, 4.2vw, 3.6rem)`, `line-height: 1.06`, `letter-spacing: -0.025em`
  - Dossier Token Name: `1.875rem–2.25rem`, `font-weight: 500`, `line-height: 1.1`
  - Score Numeral: `2.75rem`, `font-weight: 500`, `tabular-nums`
  - Section Headings: `1.25rem–1.375rem`, `font-weight: 500`
- **UI Sans (`--font-sans`)**: `"Instrument Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
  - Body / findings copy: `0.875rem–1rem`, `line-height: 1.55`, measure capped at `68ch`
  - Overlines & column headers: `0.6875rem` (`11px`), uppercase, `letter-spacing: 0.08em`, `font-weight: 600`
- **Technical Mono (`--font-mono`)**: `"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace`
  - Mint addresses, `[S1]` citations, prices, ratios, raw JSON payloads (`font-variant-numeric: tabular-nums`)

---

## 4. Architectural Layout & Component Rules

1. **Flat Sheet Discipline**: Never nest cards inside cards. Separate regions inside a dossier sheet using `1px solid var(--border-rule)` horizontal and vertical dividers.
2. **Asymmetric Pre-Scan Hero → Compact Post-Scan Console**: Before a scan, the 12-column editorial hero pairs a bold value proposition with a 3-row Audit Protocol index. Once a scan begins or completes, the hero collapses cleanly into a single-row Command Search Bar so the Forensic Dossier owns the viewport.
3. **Interactive Evidence Lineage**: Every deterministic risk signal renders clickable `[S1]` `[S2]` citation chips that open the Evidence Appendix, expand the exact JSON snippet, smoothly scroll to `#source-Sx`, and trigger a brief vermilion highlight flash.
4. **Motion & Accessibility**: Transitions use `150ms–300ms cubic-bezier(0.16, 1, 0.3, 1)` on non-layout properties only, respect `@media (prefers-reduced-motion: reduce)`, and enforce `2px solid var(--accent-brand)` `:focus-visible` rings and `≥44px` primary touch targets.

---

## 5. Day 2 Integration Guardrails (DeepSeek AI Summary)

When adding the Day 2 AI Executive Brief inside `DossierView`:
- Place it directly beneath the 6-column Market & Valuation Strip as a full-width editorial memo block (`bg-sheet border border-rule`) with an explicit `"AI-SYNTHESIZED BRIEF · CITES S1–Sn ONLY"` micro-overline.
- Render inline `[S1]` tokens as the exact same interactive citation buttons used in the Audit Findings Ledger.
