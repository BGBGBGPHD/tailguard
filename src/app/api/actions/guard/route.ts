import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/coingecko";
import { buildTokenDossier } from "@/lib/dossier";
import { USDC_MINT, WSOL_MINT, evaluateSwapGuard } from "@/lib/guard";
import { buildJupiterSwapTransaction } from "@/lib/jupiter";

export const dynamic = "force-dynamic";

const DEFAULT_BLINK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // BONK

const ACTIONS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "X-Action-Version": "2.1.3",
  "X-Blockchain-Ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};

function fmtCompactUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "N/A";
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (value < 0.01) return `$${value.toPrecision(4)}`;
  return `$${value.toFixed(2)}`;
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTIONS_HEADERS });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mintParam = url.searchParams.get("mint")?.trim() || DEFAULT_BLINK_MINT;
  const fallbackIcon = `${url.origin}/tailguard-icon.png`;

  try {
    const dossier = await buildTokenDossier(mintParam);
    const sym = dossier.token.symbol || "TOKEN";
    const mint = dossier.token.mintAddress;
    const exts = dossier.onchainSecurity.extensions;
    const isBlocked =
      dossier.risk.trafficLight === "RED" ||
      dossier.onchainSecurity.freezeAuthorityRevoked === false ||
      Boolean(exts?.permanentDelegate) ||
      Boolean(exts?.nonTransferable) ||
      (exts?.transferFeeBps !== null &&
        exts?.transferFeeBps !== undefined &&
        exts.transferFeeBps >= 1000);

    const mintStatus = dossier.onchainSecurity.mintAuthorityRevoked ? "Revoked" : "ACTIVE";
    const freezeStatus = dossier.onchainSecurity.freezeAuthorityRevoked ? "Revoked" : "ACTIVE";
    const description = [
      `Price: ${fmtCompactUsd(dossier.market.priceUsd)} | DEX Reserve: ${fmtCompactUsd(dossier.market.totalReserveUsd)}.`,
      `Mint Authority: ${mintStatus} | Freeze Authority: ${freezeStatus}.`,
      `TailGuard Safety: ${dossier.risk.score}/100 (${dossier.risk.trafficLight}). Data by CoinGecko API & Solana Mainnet RPC.`,
    ].join(" ");

    const icon = dossier.token.imageUrl || fallbackIcon;

    if (isBlocked) {
      return NextResponse.json(
        {
          type: "action",
          icon,
          title: `TailGuard Swap Gate: ${sym} (${dossier.risk.score}/100 ${dossier.risk.trafficLight})`,
          description,
          label: "BLOCKED BY TAILGUARD",
          disabled: true,
          error: {
            message: `Blocked: High on-chain risk detected by TailGuard (${dossier.risk.summaryLabel}).`,
          },
        },
        { status: 200, headers: ACTIONS_HEADERS }
      );
    }

    return NextResponse.json(
      {
        type: "action",
        icon,
        title: `TailGuard Swap Gate: ${sym} (${dossier.risk.score}/100 ${dossier.risk.trafficLight})`,
        description,
        label: `Guarded Buy ${sym}`,
        links: {
          actions: [
            {
              type: "transaction",
              label: `Buy 0.1 SOL`,
              href: `/api/actions/guard?mint=${encodeURIComponent(mint)}&amount=0.1`,
            },
            {
              type: "transaction",
              label: `Buy 0.5 SOL`,
              href: `/api/actions/guard?mint=${encodeURIComponent(mint)}&amount=0.5`,
            },
            {
              type: "transaction",
              label: `Guarded Swap`,
              href: `/api/actions/guard?mint=${encodeURIComponent(mint)}&amount={amount}`,
              parameters: [
                {
                  name: "amount",
                  label: "Amount in SOL",
                  required: true,
                },
              ],
            },
          ],
        },
      },
      { status: 200, headers: ACTIONS_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to inspect token for Blink.";
    return NextResponse.json(
      {
        type: "action",
        icon: fallbackIcon,
        title: "TailGuard Swap Gate",
        description: "Unable to resolve token metadata from CoinGecko / Solana RPC.",
        label: "Unavailable",
        disabled: true,
        error: { message },
      },
      { status: 200, headers: ACTIONS_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const mint = url.searchParams.get("mint")?.trim() || DEFAULT_BLINK_MINT;
  const rawInputMint = url.searchParams.get("inputMint")?.trim();
  const inputMint =
    rawInputMint === USDC_MINT || rawInputMint?.toUpperCase() === "USDC" ? USDC_MINT : WSOL_MINT;
  const amountRaw = Number(url.searchParams.get("amount") || "0.1");
  const amountUi = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : 0.1;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Invalid JSON body." },
      { status: 400, headers: ACTIONS_HEADERS }
    );
  }

  const account =
    typeof body === "object" && body !== null && "account" in body
      ? (body as { account?: unknown }).account
      : undefined;

  if (typeof account !== "string" || !isSolanaAddress(account)) {
    return NextResponse.json(
      { message: "Valid Solana wallet 'account' public key is required." },
      { status: 400, headers: ACTIONS_HEADERS }
    );
  }

  try {
    const guard = await evaluateSwapGuard({
      inputMint,
      outputMint: mint,
      inputAmountUi: amountUi,
    });

    if (guard.decision === "BLOCK") {
      return NextResponse.json(
        {
          message: `TailGuard BLOCKED this swap: ${guard.reasons[0]?.detail || guard.summary}`,
        },
        { status: 400, headers: ACTIONS_HEADERS }
      );
    }

    if (!guard.jupiterQuote?.rawQuote) {
      return NextResponse.json(
        {
          message: "Jupiter quote unavailable to construct swap transaction.",
        },
        { status: 400, headers: ACTIONS_HEADERS }
      );
    }

    const { swapTransaction } = await buildJupiterSwapTransaction({
      quoteResponse: guard.jupiterQuote.rawQuote,
      userPublicKey: account,
    });

    const gapText =
      guard.priceGapPct !== null ? `${guard.priceGapPct.toFixed(2)}%` : "verified";

    return NextResponse.json(
      {
        type: "transaction",
        transaction: swapTransaction,
        message: `TailGuard verified (${guard.decision}): ${guard.outputSymbol} safety ${guard.dossier.risk.score}/100, CoinGecko price gap ${gapText}.`,
      },
      { status: 200, headers: ACTIONS_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to build guarded swap transaction.";
    return NextResponse.json({ message }, { status: 500, headers: ACTIONS_HEADERS });
  }
}
