import { NextResponse } from "next/server";
import {
  ConfigError,
  TokenNotFoundError,
  isSolanaAddress,
  searchSolanaTokens,
} from "@/lib/coingecko";
import type { TokenSearchCandidate } from "@/lib/types";

export const dynamic = "force-dynamic";

const SEARCH_CACHE_TTL_MS = 30_000;
const searchCache = new Map<string, { expiresAt: number; candidates: TokenSearchCandidate[] }>();

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawQuery = searchParams.get("q") ?? "";
  const query = rawQuery.trim();

  if (query.length < 2 || query.length > 64 || isSolanaAddress(query)) {
    return NextResponse.json({ candidates: [] });
  }

  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ candidates: cached.candidates });
  }

  try {
    const { candidates } = await searchSolanaTokens(query);
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      candidates,
    });
    return NextResponse.json({ candidates });
  } catch (err) {
    if (err instanceof ConfigError) {
      return NextResponse.json(
        { code: err.code, error: err.message },
        { status: 503 }
      );
    }

    if (err instanceof TokenNotFoundError) {
      return NextResponse.json({ candidates: [] });
    }

    const message = err instanceof Error ? err.message : "Search request failed.";
    return NextResponse.json(
      { code: "SEARCH_ERROR", error: message },
      { status: 502 }
    );
  }
}
