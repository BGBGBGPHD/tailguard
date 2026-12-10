import { NextResponse } from "next/server";
import { ConfigError, TokenNotFoundError } from "@/lib/coingecko";
import { buildTokenDossier } from "@/lib/dossier";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const rawQuery =
    typeof body === "object" && body !== null && "query" in body
      ? (body as { query?: unknown }).query
      : undefined;

  if (typeof rawQuery !== "string") {
    return NextResponse.json({ error: "Field 'query' must be a string." }, { status: 400 });
  }

  const query = rawQuery.trim();
  if (query.length < 1 || query.length > 100) {
    return NextResponse.json(
      { error: "Query must be between 1 and 100 characters." },
      { status: 400 }
    );
  }

  try {
    const dossier = await buildTokenDossier(query);
    return NextResponse.json(dossier);
  } catch (err) {
    if (err instanceof ConfigError) {
      return NextResponse.json(
        { code: err.code, error: err.message },
        { status: 503 }
      );
    }

    if (err instanceof TokenNotFoundError) {
      return NextResponse.json(
        { code: "TOKEN_NOT_FOUND", error: err.message },
        { status: 404 }
      );
    }

    const message = err instanceof Error ? err.message : "Failed to build token dossier.";
    return NextResponse.json(
      { code: "UPSTREAM_ERROR", error: message },
      { status: 502 }
    );
  }
}
