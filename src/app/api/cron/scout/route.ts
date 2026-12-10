import { NextResponse } from "next/server";
import { ConfigError } from "@/lib/coingecko";
import { normalizeLocale } from "@/lib/i18n";
import { DEFAULT_SCOUT_POLICY, runAutonomousScout } from "@/lib/scout";
import type { ScoutMode } from "@/lib/types";

export const dynamic = "force-dynamic";

function resolveCronMode(raw: string | undefined): ScoutMode {
  if (raw === "trending" || raw === "high_volume") return raw;
  return "new_pools";
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");

  if (cronSecret) {
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized cron invocation." }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "CRON_SECRET is required in production." },
      { status: 503 }
    );
  }

  const mode = resolveCronMode(process.env.SCOUT_CRON_MODE?.trim());
  const rawMinLiq = Number(process.env.SCOUT_CRON_MIN_LIQUIDITY_USD);
  const minLiquidityUsd =
    Number.isFinite(rawMinLiq) && rawMinLiq >= 1000
      ? rawMinLiq
      : DEFAULT_SCOUT_POLICY.minLiquidityUsd;
  const webhookUrl = process.env.SCOUT_WEBHOOK_URL?.trim() || undefined;
  const locale = normalizeLocale(process.env.SCOUT_CRON_LOCALE);

  try {
    const result = await runAutonomousScout({
      mode,
      minLiquidityUsd,
      webhookUrl,
      locale,
    });

    return NextResponse.json({
      ok: true,
      runId: result.runId,
      ranAt: result.ranAt,
      scannedCount: result.scannedCount,
      passedCount: result.passed.length,
      rejectedCount: result.rejected.length,
      webhookDispatched: result.webhookDispatched,
      webhookError: result.webhookError,
      brief: result.brief,
      briefModel: result.briefModel,
    });
  } catch (err) {
    if (err instanceof ConfigError) {
      return NextResponse.json({ code: err.code, error: err.message }, { status: 503 });
    }
    const message = err instanceof Error ? err.message : "Failed to run cron scout sweep.";
    return NextResponse.json({ code: "CRON_SCOUT_ERROR", error: message }, { status: 502 });
  }
}
