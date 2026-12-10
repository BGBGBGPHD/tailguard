import type { EvidenceSource, JupiterQuoteSummary } from "./types";

const PRIMARY_JUPITER_API_URL = "https://api.jup.ag/swap/v1";
const LEGACY_JUPITER_API_URL = "https://lite-api.jup.ag/swap/v1";
const REQUEST_TIMEOUT_MS = 10_000;

function getJupiterCandidates(preferredBaseUrl?: string): string[] {
  const configured = process.env.JUPITER_API_URL?.trim();
  const rawList = [
    preferredBaseUrl?.trim(),
    configured,
    PRIMARY_JUPITER_API_URL,
    LEGACY_JUPITER_API_URL,
  ];
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const item of rawList) {
    if (!item) continue;
    const normalized = item.replace(/\/+$/, "");
    if (!seen.has(normalized)) {
      seen.add(normalized);
      deduped.push(normalized);
    }
  }
  return deduped;
}

function getJupiterHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...extra,
  };
  const apiKey = process.env.JUPITER_API_KEY?.trim();
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }
  return headers;
}

function sanitizeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

interface JupiterQuoteApiResponse {
  inputMint?: string;
  outputMint?: string;
  inAmount?: string;
  outAmount?: string;
  priceImpactPct?: string | number;
  slippageBps?: number;
  routePlan?: Array<{
    swapInfo?: {
      label?: string;
    };
  }>;
  error?: string;
}

export async function fetchJupiterQuote(params: {
  inputMint: string;
  outputMint: string;
  amountRaw: string;
  slippageBps?: number;
  outputDecimals?: number | null;
}): Promise<{
  quote: JupiterQuoteSummary | null;
  source: EvidenceSource;
  jupiterBaseUrl?: string;
  error?: string;
}> {
  const candidates = getJupiterCandidates();
  const slippageBps = params.slippageBps ?? 100;
  const now = new Date().toISOString();
  const errors: string[] = [];
  let lastStatus = 0;

  for (const baseUrl of candidates) {
    const host = sanitizeHost(baseUrl);
    const queryUrl = `${baseUrl}/quote?inputMint=${encodeURIComponent(params.inputMint)}&outputMint=${encodeURIComponent(params.outputMint)}&amount=${encodeURIComponent(params.amountRaw)}&slippageBps=${slippageBps}`;

    try {
      const res = await fetch(queryUrl, {
        method: "GET",
        headers: getJupiterHeaders(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        cache: "no-store",
      });

      lastStatus = res.status;
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        errors.push(
          `${host}: HTTP ${res.status} ${res.statusText}${errText ? ` (${errText.slice(0, 80)})` : ""}`
        );
        continue;
      }

      const data = (await res.json()) as JupiterQuoteApiResponse;
      if (!data.outAmount) {
        errors.push(`${host}: ${data.error || "No swap route returned"}`);
        continue;
      }

      const outRawNum = Number(data.outAmount);
      const outAmountUi =
        params.outputDecimals !== null &&
        params.outputDecimals !== undefined &&
        Number.isFinite(outRawNum)
          ? outRawNum / Math.pow(10, params.outputDecimals)
          : null;

      // Jupiter returns priceImpactPct as a decimal fraction (e.g. "0.01" === 1%).
      const rawImpact = Number(data.priceImpactPct);
      const priceImpactPct = Number.isFinite(rawImpact)
        ? Number((Math.abs(rawImpact) * 100).toFixed(4))
        : null;

      const routeLabels = Array.from(
        new Set(
          (data.routePlan ?? [])
            .map((step) => step.swapInfo?.label)
            .filter((label): label is string => Boolean(label))
        )
      );

      const quote: JupiterQuoteSummary = {
        inputMint: data.inputMint || params.inputMint,
        outputMint: data.outputMint || params.outputMint,
        inAmountRaw: data.inAmount || params.amountRaw,
        outAmountRaw: data.outAmount,
        outAmountUi,
        priceImpactPct,
        slippageBps: data.slippageBps ?? slippageBps,
        routeLabels,
        rawQuote: data,
      };

      return {
        quote,
        jupiterBaseUrl: baseUrl,
        source: {
          id: "jup_quote",
          provider: "Jupiter Swap API",
          endpoint: "GET /swap/v1/quote",
          fetchedAt: now,
          status: "ok",
          summary: `Jupiter quote via ${host}: ${outAmountUi !== null ? outAmountUi.toLocaleString(undefined, { maximumFractionDigits: 4 }) : data.outAmount} out (${routeLabels.join(" -> ") || "Jupiter"}, impact: ${priceImpactPct ?? "N/A"}%).`,
          rawSnippet: {
            jupiter_host: host,
            inAmount: quote.inAmountRaw,
            outAmount: quote.outAmountRaw,
            outAmountUi: quote.outAmountUi,
            priceImpactPct: quote.priceImpactPct,
            routeLabels: quote.routeLabels,
          },
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error";
      errors.push(`${host}: ${msg}`);
    }
  }

  const combinedError = errors.join(" | ") || "Jupiter quote unavailable";
  return {
    quote: null,
    error: combinedError,
    source: {
      id: "jup_quote",
      provider: "Jupiter Swap API",
      endpoint: "GET /swap/v1/quote",
      fetchedAt: now,
      status: lastStatus === 400 || lastStatus === 404 ? "not_found" : "error",
      summary: `Jupiter quote unavailable (${combinedError}).`,
      rawSnippet: { error: combinedError },
    },
  };
}

export async function buildJupiterSwapTransaction(params: {
  quoteResponse: unknown;
  userPublicKey: string;
  preferredBaseUrl?: string;
}): Promise<{ swapTransaction: string; host: string }> {
  const candidates = getJupiterCandidates(params.preferredBaseUrl);
  const errors: string[] = [];

  for (const baseUrl of candidates) {
    const host = sanitizeHost(baseUrl);
    try {
      const res = await fetch(`${baseUrl}/swap`, {
        method: "POST",
        headers: getJupiterHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          quoteResponse: params.quoteResponse,
          userPublicKey: params.userPublicKey,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        errors.push(`${host}: HTTP ${res.status} ${errText.slice(0, 100)}`);
        continue;
      }

      const data = (await res.json()) as { swapTransaction?: string; error?: string };
      if (!data.swapTransaction) {
        errors.push(`${host}: ${data.error || "No swapTransaction returned"}`);
        continue;
      }

      return { swapTransaction: data.swapTransaction, host };
    } catch (err) {
      errors.push(`${host}: ${err instanceof Error ? err.message : "Request failed"}`);
    }
  }

  throw new Error(`Jupiter swap build failed (${errors.join(" | ")})`);
}
