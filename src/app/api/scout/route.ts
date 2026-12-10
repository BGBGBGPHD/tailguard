import { NextResponse } from "next/server";
import { ConfigError } from "@/lib/coingecko";
import { normalizeLocale } from "@/lib/i18n";
import { DEFAULT_SCOUT_POLICY, getScoutHistory, runAutonomousScout } from "@/lib/scout";
import type { ScoutPolicy } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    defaultPolicy: DEFAULT_SCOUT_POLICY,
    history: getScoutHistory(),
  });
}

export async function POST(request: Request) {
  let body: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Request body must be a JSON object." }, { status: 400 });
  }

  const rawBody = body as Partial<ScoutPolicy> & { locale?: unknown };
  const locale = normalizeLocale(rawBody.locale);

  try {
    const result = await runAutonomousScout({ ...rawBody, locale });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ConfigError) {
      return NextResponse.json({ code: err.code, error: err.message }, { status: 503 });
    }
    const message = err instanceof Error ? err.message : "Failed to run autonomous scout.";
    return NextResponse.json({ code: "SCOUT_ERROR", error: message }, { status: 502 });
  }
}
