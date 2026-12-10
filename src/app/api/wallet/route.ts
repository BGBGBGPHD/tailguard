import { NextResponse } from "next/server";
import { ConfigError } from "@/lib/coingecko";
import { InvalidWalletError, auditSolanaWallet } from "@/lib/wallet";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const rawAddress =
    typeof body === "object" && body !== null && "walletAddress" in body
      ? (body as { walletAddress?: unknown }).walletAddress
      : undefined;

  if (typeof rawAddress !== "string" || !rawAddress.trim()) {
    return NextResponse.json(
      { error: "Field 'walletAddress' must be a non-empty Solana address." },
      { status: 400 }
    );
  }

  try {
    const result = await auditSolanaWallet(rawAddress);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof InvalidWalletError) {
      return NextResponse.json({ code: "INVALID_WALLET", error: err.message }, { status: 400 });
    }
    if (err instanceof ConfigError) {
      return NextResponse.json({ code: err.code, error: err.message }, { status: 503 });
    }
    const message = err instanceof Error ? err.message : "Failed to audit Solana wallet.";
    return NextResponse.json({ code: "WALLET_AUDIT_ERROR", error: message }, { status: 502 });
  }
}
