import { NextResponse } from "next/server";
import { ConfigError, TokenNotFoundError } from "@/lib/coingecko";
import { USDC_MINT, WSOL_MINT, evaluateSwapGuard } from "@/lib/guard";

export const dynamic = "force-dynamic";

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
    inputMint,
    outputMint,
    inputAmountUi,
    slippageBps,
    maxPriceGapPct,
    minSafetyScore,
  } = body as {
    inputMint?: unknown;
    outputMint?: unknown;
    inputAmountUi?: unknown;
    slippageBps?: unknown;
    maxPriceGapPct?: unknown;
    minSafetyScore?: unknown;
  };

  if (typeof outputMint !== "string" || !outputMint.trim()) {
    return NextResponse.json(
      { error: "Field 'outputMint' (Solana mint address or ticker) is required." },
      { status: 400 }
    );
  }

  const parsedAmount =
    typeof inputAmountUi === "number" && Number.isFinite(inputAmountUi) && inputAmountUi > 0
      ? inputAmountUi
      : 0.5;

  const resolvedInputMint =
    inputMint === USDC_MINT || inputMint === "USDC" ? USDC_MINT : WSOL_MINT;

  try {
    const result = await evaluateSwapGuard({
      inputMint: resolvedInputMint,
      outputMint: outputMint.trim(),
      inputAmountUi: parsedAmount,
      slippageBps: typeof slippageBps === "number" ? slippageBps : 100,
      maxPriceGapPct: typeof maxPriceGapPct === "number" ? maxPriceGapPct : 5,
      minSafetyScore: typeof minSafetyScore === "number" ? minSafetyScore : 40,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ConfigError) {
      return NextResponse.json({ code: err.code, error: err.message }, { status: 503 });
    }
    if (err instanceof TokenNotFoundError) {
      return NextResponse.json({ code: "TOKEN_NOT_FOUND", error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Swap guard evaluation failed.";
    return NextResponse.json({ code: "GUARD_ERROR", error: message }, { status: 502 });
  }
}
