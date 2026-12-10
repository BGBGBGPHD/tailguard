import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const coingeckoConfigured = Boolean(process.env.COINGECKO_API_KEY?.trim());
  const coingeckoTier = (process.env.COINGECKO_API_TIER?.trim() || "pro").toLowerCase();
  const deepseekConfigured = Boolean(process.env.DEEPSEEK_API_KEY?.trim());
  const solanaRpcUrl = process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";

  return NextResponse.json({
    coingeckoConfigured,
    coingeckoTier,
    deepseekConfigured,
    solanaRpcConfigured: Boolean(solanaRpcUrl),
    jupiterConfigured: true,
    mcpAvailable: true,
  });
}
