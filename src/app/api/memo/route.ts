import { NextResponse } from "next/server";
import { generateGroundedMemo } from "@/lib/agent";
import { ConfigError, TokenNotFoundError } from "@/lib/coingecko";
import { buildTokenDossier } from "@/lib/dossier";
import { normalizeLocale } from "@/lib/i18n";
import type { TokenDossier } from "@/lib/types";

export const dynamic = "force-dynamic";

function isMinimalDossier(val: unknown): val is TokenDossier {
  if (typeof val !== "object" || val === null) return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.token === "object" &&
    obj.token !== null &&
    typeof obj.market === "object" &&
    obj.market !== null &&
    typeof obj.risk === "object" &&
    obj.risk !== null &&
    Array.isArray(obj.sources)
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Request body must be a JSON object." }, { status: 400 });
  }

  const {
    dossier: rawDossier,
    query: rawQuery,
    locale: rawLocale,
  } = body as {
    dossier?: unknown;
    query?: unknown;
    locale?: unknown;
  };
  const locale = normalizeLocale(rawLocale);

  try {
    let dossier: TokenDossier;
    if (isMinimalDossier(rawDossier)) {
      dossier = rawDossier;
    } else if (typeof rawQuery === "string" && rawQuery.trim().length > 0) {
      dossier = await buildTokenDossier(rawQuery.trim());
    } else {
      return NextResponse.json(
        { error: "Provide either a valid 'dossier' object or a 'query' string." },
        { status: 400 }
      );
    }

    const memo = await generateGroundedMemo(dossier, locale);
    return NextResponse.json(memo);
  } catch (err) {
    if (err instanceof ConfigError) {
      return NextResponse.json({ code: err.code, error: err.message }, { status: 503 });
    }
    if (err instanceof TokenNotFoundError) {
      return NextResponse.json({ code: "TOKEN_NOT_FOUND", error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Failed to generate grounded memo.";
    return NextResponse.json({ code: "MEMO_ERROR", error: message }, { status: 502 });
  }
}
