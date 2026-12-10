"use client";

import React, { useState } from "react";
import { formatCompactNumber, formatUsd } from "@/lib/format";
import type { OhlcvPoint } from "@/lib/types";

interface OhlcvChartProps {
  points: OhlcvPoint[];
}

function formatCandleTime(timestampSec: number): string {
  const ms = timestampSec > 10_000_000_000 ? timestampSec : timestampSec * 1000;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const min = String(date.getUTCMinutes()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${min} UTC`;
}

export function OhlcvChart({ points }: OhlcvChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="flex h-40 flex-col items-center justify-center rounded-[4px] border border-rule bg-well/60 px-4 text-center">
        <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
          24H Hourly Price Action
        </div>
        <p className="mt-1 text-xs text-ink-secondary">
          No 24h OHLCV candles returned for the primary DEX pool.
        </p>
      </div>
    );
  }

  const width = 560;
  const height = 166;
  const padLeft = 6;
  const padRight = 6;
  const padTop = 12;
  const padBottom = 22;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const closes = points.map((p) => p.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const mid = (min + max) / 2;
  const range = max - min || 1;

  const coords = points.map((pt, idx) => {
    const x = padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + (1 - (pt.close - min) / range) * plotH;
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const baselineY = (padTop + plotH).toFixed(1);
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`;

  const isUp = closes[closes.length - 1] >= closes[0];
  const strokeColor = isUp ? "var(--status-safe)" : "var(--status-danger)";
  const gradientId = isUp ? "ohlcv-grad-safe" : "ohlcv-grad-danger";

  const activePoint =
    hoveredIdx !== null && coords[hoveredIdx] ? coords[hoveredIdx] : null;

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(padLeft + plotW, relX));
    const ratio = (clampedX - padLeft) / plotW;
    const idx = Math.round(ratio * (points.length - 1));
    setHoveredIdx(Math.max(0, Math.min(points.length - 1, idx)));
  }

  const startLabel = formatCandleTime(points[0].timestamp);
  const endLabel = formatCandleTime(points[points.length - 1].timestamp);

  return (
    <div className="rounded-[4px] border border-rule bg-well/40 p-3.5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-muted">
          24H Hourly Close · {points.length} Candles
        </span>
        {activePoint ? (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums-strict text-ink">
            <span className="text-ink-muted">{formatCandleTime(activePoint.pt.timestamp)}</span>
            <span className="font-semibold">{formatUsd(activePoint.pt.close)}</span>
            <span className="text-ink-muted">
              Vol {formatCompactNumber(activePoint.pt.volume)}
            </span>
          </div>
        ) : (
          <span className="font-mono text-[11px] tabular-nums-strict text-ink-secondary">
            Range {formatUsd(min)} – {formatUsd(max)}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-40 w-full cursor-crosshair select-none overflow-visible"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoveredIdx(null)}
        role="img"
        aria-label="24-hour hourly close price chart"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.18" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal dashed architectural rules */}
        {[padTop, padTop + plotH / 2, padTop + plotH].map((y, idx) => (
          <line
            key={idx}
            x1={padLeft}
            y1={y}
            x2={width - padRight}
            y2={y}
            stroke="var(--border-rule)"
            strokeDasharray={idx === 2 ? undefined : "3 3"}
            strokeWidth="1"
          />
        ))}

        {/* Area & Line */}
        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Reference high/mid/low labels on left */}
        <text
          x={padLeft + 2}
          y={padTop - 3}
          className="fill-ink-muted font-mono text-[9px] tabular-nums-strict"
        >
          {formatUsd(max)}
        </text>
        <text
          x={padLeft + 2}
          y={padTop + plotH / 2 - 3}
          className="fill-ink-muted font-mono text-[9px] tabular-nums-strict"
        >
          {formatUsd(mid)}
        </text>

        {/* Start / End timestamps along baseline */}
        <text
          x={padLeft}
          y={height - 4}
          textAnchor="start"
          className="fill-ink-muted font-mono text-[9px]"
        >
          {startLabel}
        </text>
        <text
          x={width - padRight}
          y={height - 4}
          textAnchor="end"
          className="fill-ink-muted font-mono text-[9px]"
        >
          {endLabel}
        </text>

        {/* Interactive hover crosshair & active dot */}
        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={padTop + plotH}
              stroke="var(--border-strong)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.5"
              fill="var(--bg-sheet)"
              stroke={strokeColor}
              strokeWidth="2.5"
            />
          </>
        )}
      </svg>
    </div>
  );
}
