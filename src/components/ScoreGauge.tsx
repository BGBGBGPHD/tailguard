"use client";

import React from "react";
import type { TrafficLight } from "@/lib/types";
import { localizeTrafficLightSummary } from "@/lib/i18n";
import { useI18n } from "./I18nProvider";

interface ScoreGaugeProps {
  score: number;
  trafficLight: TrafficLight;
  summaryLabel: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 180) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export function ScoreGauge({ score, trafficLight, summaryLabel }: ScoreGaugeProps) {
  const { t, locale } = useI18n();
  const localizedSummary =
    locale === "en" ? summaryLabel : localizeTrafficLightSummary(trafficLight, locale);
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const cx = 110;
  const cy = 104;
  const radius = 84;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - clamped / 100);

  const strokeColor =
    trafficLight === "GREEN"
      ? "var(--status-safe)"
      : trafficLight === "YELLOW"
        ? "var(--status-warn)"
        : "var(--status-danger)";

  const textColorClass =
    trafficLight === "GREEN"
      ? "text-safe"
      : trafficLight === "YELLOW"
        ? "text-warn"
        : "text-danger";

  const thresholdTicks = [40, 70].map((val) => {
    const angle = (val / 100) * 180;
    const inner = polarToCartesian(cx, cy, radius - 9, angle);
    const outer = polarToCartesian(cx, cy, radius + 7, angle);
    return { val, inner, outer };
  });

  const needleTip = polarToCartesian(cx, cy, radius, (clamped / 100) * 180);

  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
        {t.gauge.safetyIndex}
      </div>

      <div className="relative w-full max-w-[220px]">
        <svg
          viewBox="0 0 220 124"
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label={`Safety score ${clamped} out of 100 (${trafficLight})`}
        >
          {/* Background semicircle track */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="var(--border-rule)"
            strokeWidth="8"
            strokeLinecap="butt"
          />

          {/* Threshold ticks at 40 (RED/YELLOW) and 70 (YELLOW/GREEN) */}
          {thresholdTicks.map((tick) => (
            <line
              key={tick.val}
              x1={tick.inner.x}
              y1={tick.inner.y}
              x2={tick.outer.x}
              y2={tick.outer.y}
              stroke="var(--border-strong)"
              strokeWidth="1.5"
            />
          ))}

          {/* Active score arc */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={strokeColor}
            strokeWidth="8"
            strokeLinecap="butt"
            strokeDasharray={arcLength}
            strokeDashoffset={dashOffset}
            style={{
              transition: "stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          />

          {/* Endpoint indicator dot */}
          <circle
            cx={needleTip.x}
            cy={needleTip.y}
            r="4.5"
            fill="var(--bg-sheet)"
            stroke={strokeColor}
            strokeWidth="2.5"
          />

          {/* Scale labels */}
          <text
            x={cx - radius}
            y={cy + 16}
            textAnchor="middle"
            className="fill-ink-muted font-mono text-[9px]"
          >
            0
          </text>
          <text
            x={thresholdTicks[0].outer.x - 4}
            y={thresholdTicks[0].outer.y - 5}
            textAnchor="end"
            className="fill-ink-muted font-mono text-[9px]"
          >
            40
          </text>
          <text
            x={thresholdTicks[1].outer.x + 4}
            y={thresholdTicks[1].outer.y - 5}
            textAnchor="start"
            className="fill-ink-muted font-mono text-[9px]"
          >
            70
          </text>
          <text
            x={cx + radius}
            y={cy + 16}
            textAnchor="middle"
            className="fill-ink-muted font-mono text-[9px]"
          >
            100
          </text>
        </svg>

        {/* Center Editorial Score Numeral */}
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex items-baseline justify-center gap-1">
          <span
            className={`font-serif text-5xl font-medium leading-none tracking-tight tabular-nums-strict ${textColorClass}`}
          >
            {clamped}
          </span>
          <span className="font-mono text-xs text-ink-muted">/100</span>
        </div>
      </div>

      <p className="mt-1 text-xs font-medium text-ink-secondary">{localizedSummary}</p>
      <div className="mt-1.5 font-mono text-[10px] tracking-wider text-ink-muted">
        0–39 HIGH · 40–69 MODERATE · 70–100 LOWER
      </div>
    </div>
  );
}
