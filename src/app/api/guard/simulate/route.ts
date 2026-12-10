import { NextResponse } from "next/server";
import { ConfigError, TokenNotFoundError, isSolanaAddress } from "@/lib/coingecko";
import { USDC_MINT, WSOL_MINT, evaluateSwapGuard } from "@/lib/guard";
import { buildJupiterSwapTransaction } from "@/lib/jupiter";
import { simulateSolanaTransaction } from "@/lib/solana";

export const dynamic = "force-dynamic";

const DEFAULT_SIMULATION_PAYER = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";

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
    userPublicKey,
    slippageBps,
    maxPriceGapPct,
    minSafetyScore,
  } = body as {
    inputMint?: unknown;
    outputMint?: unknown;
    inputAmountUi?: unknown;
    userPublicKey?: unknown;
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

  const feePayer =
    typeof userPublicKey === "string" && isSolanaAddress(userPublicKey)
      ? userPublicKey.trim()
      : DEFAULT_SIMULATION_PAYER;

  try {
    const guard = await evaluateSwapGuard({
      inputMint: resolvedInputMint,
      outputMint: outputMint.trim(),
      inputAmountUi: parsedAmount,
      slippageBps: typeof slippageBps === "number" ? slippageBps : 100,
      maxPriceGapPct: typeof maxPriceGapPct === "number" ? maxPriceGapPct : 5,
      minSafetyScore: typeof minSafetyScore === "number" ? minSafetyScore : 40,
    });

    if (guard.decision === "BLOCK") {
      return NextResponse.json(
        {
          blocked: true,
          decision: "BLOCK",
          message: guard.summary,
          reasons: guard.reasons,
        },
        { status: 400 }
      );
    }

    if (!guard.jupiterQuote?.rawQuote) {
      return NextResponse.json(
        {
          simulated: false,
          decision: guard.decision,
          message: "Jupiter route quote unavailable to build simulation transaction.",
        },
        { status: 422 }
      );
    }

    const { swapTransaction, host: jupiterHost } = await buildJupiterSwapTransaction({
      quoteResponse: guard.jupiterQuote.rawQuote,
      userPublicKey: feePayer,
    });

    const sim = await simulateSolanaTransaction(swapTransaction);

    return NextResponse.json({
      simulated: true,
      decision: guard.decision,
      ok: sim.ok,
      unitsConsumed: sim.unitsConsumed,
      err: sim.err,
      logs: sim.logs.slice(0, 12),
      rpcHost: sim.rpcHost,
      jupiterHost,
    });
  } catch (err) {
    if (err instanceof ConfigError) {
      return NextResponse.json({ code: err.code, error: err.message }, { status: 503 });
    }
    if (err instanceof TokenNotFoundError) {
      return NextResponse.json({ code: "TOKEN_NOT_FOUND", error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Swap simulation failed.";
    return NextResponse.json({ code: "SIMULATION_ERROR", error: message }, { status: 502 });
  }
}
