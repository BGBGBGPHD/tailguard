#!/usr/bin/env node
import readline from "node:readline";

const BASE_URL = (process.env.TAILGUARD_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");

const TOOLS = [
  {
    name: "tailguard_due_diligence",
    description:
      "Run full Solana token due diligence using CoinGecko Onchain API and Solana Mainnet RPC, returning safety score, LP-adjusted concentration, cited risk flags, and optional AI grounded memo.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Solana token mint address or ticker/name (e.g. BONK, JUP, DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263)",
        },
        includeMemo: {
          type: "boolean",
          description: "If true, also generates a citation-verified due-diligence memo.",
          default: true,
        },
      },
      required: ["query"],
    },
  },
  {
    name: "tailguard_check_swap",
    description:
      "Pre-trade execution guardrail for Solana AI agents. Compares a live Jupiter swap quote against CoinGecko market price, verifies Mint/Freeze authorities and liquidity, and returns ALLOW, WARN, or BLOCK.",
    inputSchema: {
      type: "object",
      properties: {
        outputMint: {
          type: "string",
          description: "Target Solana token mint address or ticker to buy.",
        },
        inputAmountSol: {
          type: "number",
          description: "Amount of SOL to swap (default 0.5).",
          default: 0.5,
        },
        maxPriceGapPct: {
          type: "number",
          description: "Maximum acceptable % gap between Jupiter execution price and CoinGecko spot price (default 5).",
          default: 5,
        },
        minSafetyScore: {
          type: "number",
          description: "Minimum TailGuard safety score 0-100 required to avoid BLOCK (default 40).",
          default: 40,
        },
      },
      required: ["outputMint"],
    },
  },
  {
    name: "tailguard_scout_pools",
    description:
      "Run TailGuard's autonomous Solana pool scout via CoinGecko Megafilter and Solana RPC batch authority checks to separate safe pools from high-risk/honeypot pools.",
    inputSchema: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["new_pools", "trending", "high_volume"],
          description: "Pool screening mode (default new_pools).",
          default: "new_pools",
        },
        minLiquidityUsd: {
          type: "number",
          description: "Minimum DEX pool reserve in USD (default 25000).",
          default: 25000,
        },
      },
    },
  },
];

function sendMessage(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function sendResult(id, result) {
  sendMessage({ jsonrpc: "2.0", id, result });
}

function sendError(id, code, message) {
  sendMessage({ jsonrpc: "2.0", id, error: { code, message } });
}

async function callTailGuardApi(path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    throw new Error(parsed?.error || `TailGuard API ${path} returned HTTP ${res.status}`);
  }
  return parsed;
}

async function handleToolCall(name, args) {
  if (name === "tailguard_due_diligence") {
    const query = typeof args?.query === "string" ? args.query.trim() : "";
    if (!query) throw new Error("Missing required argument 'query'.");
    const dossier = await callTailGuardApi("/api/dossier", { query });
    if (args?.includeMemo === false) {
      return dossier;
    }
    const memo = await callTailGuardApi("/api/memo", { dossier });
    return { dossier, memo };
  }

  if (name === "tailguard_check_swap") {
    const outputMint = typeof args?.outputMint === "string" ? args.outputMint.trim() : "";
    if (!outputMint) throw new Error("Missing required argument 'outputMint'.");
    return await callTailGuardApi("/api/guard", {
      inputMint: "SOL",
      outputMint,
      inputAmountUi: typeof args?.inputAmountSol === "number" ? args.inputAmountSol : 0.5,
      maxPriceGapPct: typeof args?.maxPriceGapPct === "number" ? args.maxPriceGapPct : 5,
      minSafetyScore: typeof args?.minSafetyScore === "number" ? args.minSafetyScore : 40,
    });
  }

  if (name === "tailguard_scout_pools") {
    return await callTailGuardApi("/api/scout", {
      mode: args?.mode || "new_pools",
      minLiquidityUsd: typeof args?.minLiquidityUsd === "number" ? args.minLiquidityUsd : 25000,
    });
  }

  throw new Error(`Unknown tool: ${name}`);
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    sendError(null, -32700, "Parse error");
    return;
  }

  const { id, method, params } = req;

  if (method === "notifications/initialized" || id === undefined) {
    return;
  }

  try {
    if (method === "initialize") {
      sendResult(id, {
        protocolVersion: "2024-11-05",
        capabilities: {
          tools: {},
        },
        serverInfo: {
          name: "tailguard-mcp",
          version: "2.0.0",
        },
      });
      return;
    }

    if (method === "ping") {
      sendResult(id, {});
      return;
    }

    if (method === "tools/list") {
      sendResult(id, { tools: TOOLS });
      return;
    }

    if (method === "tools/call") {
      const toolName = params?.name;
      const toolArgs = params?.arguments ?? {};
      const data = await handleToolCall(toolName, toolArgs);
      sendResult(id, {
        content: [
          {
            type: "text",
            text: JSON.stringify(data, null, 2),
          },
        ],
      });
      return;
    }

    sendError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Tool execution failed";
    if (method === "tools/call") {
      sendResult(id, {
        isError: true,
        content: [{ type: "text", text: message }],
      });
    } else {
      sendError(id, -32603, message);
    }
  }
});
