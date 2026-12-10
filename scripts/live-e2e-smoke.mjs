#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";

const BONK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const PYUSD_MINT = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
const DEMO_WALLET = "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg";

function parseBaseUrl() {
  const idx = process.argv.indexOf("--base-url");
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1].replace(/\/$/, "");
  }
  return (process.env.TAILGUARD_BASE_URL || "http://127.0.0.1:3011").replace(/\/$/, "");
}

const baseUrl = parseBaseUrl();

async function fetchJson(url, options = {}) {
  const started = Date.now();
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(45_000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { rawText: text.slice(0, 300) };
  }
  return { status: res.status, ok: res.ok, headers: res.headers, json, ms: Date.now() - started };
}

function callMcpCheckSwap(mintAddress) {
  return new Promise((resolve, reject) => {
    const child = spawn("node", [path.resolve(process.cwd(), "mcp/tailguard-mcp.mjs")], {
      env: { ...process.env, TAILGUARD_BASE_URL: baseUrl },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`MCP check_swap timed out. stderr=${stderr}`));
    }, 30_000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      const lines = stdout.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length >= 2) {
        clearTimeout(timer);
        child.kill("SIGTERM");
        try {
          resolve(lines.map((l) => JSON.parse(l)));
        } catch (err) {
          reject(err);
        }
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    const initMsg = {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "live-smoke", version: "1.0.0" },
      },
    };
    const initializedNote = {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    };
    const callMsg = {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "tailguard_check_swap",
        arguments: {
          outputMint: mintAddress,
          inputMint: "SOL",
          inputAmountUi: 0.5,
        },
      },
    };
    child.stdin.write(`${JSON.stringify(initMsg)}\n${JSON.stringify(initializedNote)}\n${JSON.stringify(callMsg)}\n`);
  });
}

async function main() {
  console.log(`=== TailGuard Live E2E Smoke Test (${baseUrl}) ===`);

  // 1. Health
  const health = await fetchJson(`${baseUrl}/api/health`);
  assert.equal(health.status, 200, `/api/health failed: ${JSON.stringify(health.json)}`);
  console.log(`[1/10] /api/health -> 200 (${health.ms}ms)`, health.json);

  // 2. Dossier (BONK)
  const bonkDossierRes = await fetchJson(`${baseUrl}/api/dossier`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: "BONK" }),
  });
  assert.equal(bonkDossierRes.status, 200, `BONK dossier failed: ${JSON.stringify(bonkDossierRes.json)}`);
  const bonkDossier = bonkDossierRes.json;
  assert.equal(bonkDossier.token.mintAddress, BONK_MINT);
  assert.equal(bonkDossier.onchainSecurity.mintAuthorityRevoked, true);
  assert.ok(bonkDossier.sources.some((s) => s.provider === "CoinGecko API" && s.status === "ok"));
  assert.ok(bonkDossier.sources.some((s) => s.provider === "Solana Mainnet RPC" && s.status === "ok"));
  console.log(
    `[2/10] /api/dossier?q=BONK -> 200 (${bonkDossierRes.ms}ms) | score=${bonkDossier.risk.score} (${bonkDossier.risk.trafficLight}) | price=$${bonkDossier.market.priceUsd} | liq=$${bonkDossier.market.totalReserveUsd} | sources=${bonkDossier.sources.length}`
  );

  // 3. Dossier (PYUSD Token-2022)
  const pyusdDossierRes = await fetchJson(`${baseUrl}/api/dossier`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: PYUSD_MINT }),
  });
  assert.equal(pyusdDossierRes.status, 200, `PYUSD dossier failed: ${JSON.stringify(pyusdDossierRes.json)}`);
  const pyusdDossier = pyusdDossierRes.json;
  assert.equal(pyusdDossier.onchainSecurity.tokenProgram, "Token-2022");
  assert.equal(pyusdDossier.onchainSecurity.freezeAuthorityRevoked, false);
  assert.ok(pyusdDossier.onchainSecurity.extensions?.permanentDelegate, "Expected PYUSD permanentDelegate");
  console.log(
    `[3/10] /api/dossier?q=PYUSD -> 200 (${pyusdDossierRes.ms}ms) | program=${pyusdDossier.onchainSecurity.tokenProgram} | freezeRevoked=${pyusdDossier.onchainSecurity.freezeAuthorityRevoked} | permDelegate=${pyusdDossier.onchainSecurity.extensions?.permanentDelegate}`
  );

  // 4. Memo (EN & ZH)
  const memoResults = {};
  for (const locale of ["en", "zh"]) {
    const memoRes = await fetchJson(`${baseUrl}/api/memo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dossier: bonkDossier, locale }),
    });
    assert.equal(memoRes.status, 200, `Memo (${locale}) failed: ${JSON.stringify(memoRes.json)}`);
    const memo = memoRes.json;
    memoResults[locale] = memo;
    const allText = [
      memo.headline,
      memo.executiveSummary,
      ...(memo.sections?.flatMap((s) => [s.title, ...(s.bullets || [])]) ?? []),
      memo.actionableGuardrail,
    ].join("\n");
    const hasEmDash = allText.includes("—");
    assert.equal(hasEmDash, false, `Em dash found in ${locale} memo`);
    assert.equal(
      memo.verification.status,
      "VERIFIED",
      `Expected ${locale} memo VERIFIED, got ${memo.verification.status} (mismatches=${JSON.stringify(memo.verification.numericMismatches)})`
    );
    console.log(
      `[4/10] /api/memo (${locale}) -> 200 (${memoRes.ms}ms) | model=${memo.model} | audit=${memo.verification.status} (${memo.verification.validCitations}/${memo.verification.totalCitations} cites, ${memo.verification.numericMatches}/${memo.verification.numericClaimsChecked} nums, mismatches=${JSON.stringify(memo.verification.numericMismatches)}) | emDash=${hasEmDash}`
    );
  }

  // 5. Autonomous Scout (ZH)
  const scoutRes = await fetchJson(`${baseUrl}/api/scout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "new_pools", locale: "zh", maxPoolsToInspect: 8 }),
  });
  assert.equal(scoutRes.status, 200, `Scout failed: ${JSON.stringify(scoutRes.json)}`);
  assert.ok(scoutRes.json.scannedCount > 0, "Expected scannedCount > 0");
  assert.ok(scoutRes.json.sources.length >= 2, "Expected >= 2 sources");
  console.log(
    `[5/10] /api/scout (zh) -> 200 (${scoutRes.ms}ms) | scanned=${scoutRes.json.scannedCount} | passed=${scoutRes.json.passed.length} | rejected=${scoutRes.json.rejected.length} | briefModel=${scoutRes.json.briefModel} | brief=${scoutRes.json.brief}`
  );

  // 6. Swap Guard (BONK + PYUSD BLOCK)
  const bonkGuardRes = await fetchJson(`${baseUrl}/api/guard`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inputMint: "SOL", outputMint: BONK_MINT, inputAmountUi: 0.5 }),
  });
  assert.equal(bonkGuardRes.status, 200, `BONK guard failed: ${JSON.stringify(bonkGuardRes.json)}`);
  const jupAvailable = Boolean(bonkGuardRes.json.jupiterQuote);
  if (jupAvailable) {
    console.log(
      `[6a/10] /api/guard (BONK) -> 200 (${bonkGuardRes.ms}ms) | decision=${bonkGuardRes.json.decision} | gap=${bonkGuardRes.json.priceGapPct}% | route=${bonkGuardRes.json.jupiterQuote.routeLabels.join(",")}`
    );
  } else {
    const jupErr =
      bonkGuardRes.json.sources?.find((s) => s.provider === "Jupiter Swap API")?.summary ??
      "Jupiter unavailable";
    assert.ok(
      bonkGuardRes.json.reasons.some((r) => r.code === "JUPITER_QUOTE_UNAVAILABLE"),
      "Expected graceful JUPITER_QUOTE_UNAVAILABLE reason when Jupiter is blocked on local network"
    );
    console.log(
      `[6a/10] /api/guard (BONK) -> 200 (${bonkGuardRes.ms}ms) | decision=${bonkGuardRes.json.decision} | graceful fallback: ${jupErr}`
    );
  }

  const pyusdGuardRes = await fetchJson(`${baseUrl}/api/guard`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inputMint: "SOL", outputMint: PYUSD_MINT, inputAmountUi: 0.5 }),
  });
  assert.equal(pyusdGuardRes.status, 200, `PYUSD guard failed: ${JSON.stringify(pyusdGuardRes.json)}`);
  assert.equal(pyusdGuardRes.json.decision, "BLOCK", `Expected PYUSD BLOCK, got ${pyusdGuardRes.json.decision}`);
  const pyusdCodes = pyusdGuardRes.json.reasons.map((r) => r.code);
  assert.ok(pyusdCodes.includes("ACTIVE_FREEZE_AUTHORITY"));
  assert.ok(pyusdCodes.includes("TOKEN2022_PERMANENT_DELEGATE"));
  console.log(
    `[6b/10] /api/guard (PYUSD) -> 200 (${pyusdGuardRes.ms}ms) | decision=${pyusdGuardRes.json.decision} | reasons=${pyusdCodes.join(",")}`
  );

  // 7. Swap Simulate (PYUSD hard block 400 + BONK simulate 200 or 422 if Jupiter TLS blocked)
  const pyusdSimRes = await fetchJson(`${baseUrl}/api/guard/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inputMint: "SOL", outputMint: PYUSD_MINT, inputAmountUi: 0.5 }),
  });
  assert.equal(pyusdSimRes.status, 400, `Expected PYUSD simulate to refuse with 400, got ${pyusdSimRes.status}`);
  assert.equal(pyusdSimRes.json.decision, "BLOCK");

  const simRes = await fetchJson(`${baseUrl}/api/guard/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inputMint: "SOL", outputMint: BONK_MINT, inputAmountUi: 0.5 }),
  });
  if (jupAvailable) {
    assert.equal(simRes.status, 200, `Simulate failed: ${JSON.stringify(simRes.json)}`);
    console.log(
      `[7/10] /api/guard/simulate (PYUSD=400 BLOCK, BONK=200) -> (${simRes.ms}ms) | ok=${simRes.json.ok} | cu=${simRes.json.unitsConsumed} | rpcHost=${simRes.json.rpcHost}`
    );
  } else {
    assert.equal(simRes.status, 422, `Expected 422 when Jupiter quote unavailable, got ${simRes.status}`);
    console.log(
      `[7/10] /api/guard/simulate (PYUSD=400 BLOCK, BONK=422 graceful no-quote) -> (${simRes.ms}ms) | message=${simRes.json.message}`
    );
  }

  // 8. Solana Blink GET (BONK + PYUSD)
  const bonkBlinkRes = await fetchJson(`${baseUrl}/api/actions/guard?mint=${BONK_MINT}`);
  assert.equal(bonkBlinkRes.status, 200);
  assert.equal(bonkBlinkRes.headers.get("x-action-version"), "2.1.3");
  assert.ok(bonkBlinkRes.headers.get("x-blockchain-ids")?.includes("solana:"));
  const pyusdBlinkRes = await fetchJson(`${baseUrl}/api/actions/guard?mint=${PYUSD_MINT}`);
  assert.equal(pyusdBlinkRes.status, 200);
  assert.equal(pyusdBlinkRes.json.disabled, true);
  assert.ok(pyusdBlinkRes.json.label.includes("BLOCK"));
  console.log(
    `[8/10] /api/actions/guard (BONK + PYUSD Blink) -> 200 | x-action-version=${bonkBlinkRes.headers.get("x-action-version")} | PYUSD disabled=${pyusdBlinkRes.json.disabled} | label=${pyusdBlinkRes.json.label}`
  );

  // 9. Wallet Audit & Cron Safety Guard
  const walletRes = await fetchJson(`${baseUrl}/api/wallet`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ walletAddress: DEMO_WALLET }),
  });
  assert.equal(walletRes.status, 200, `Wallet audit failed: ${JSON.stringify(walletRes.json)}`);
  assert.ok(walletRes.json.solBalance !== null);
  console.log(
    `[9a/10] /api/wallet -> 200 (${walletRes.ms}ms) | sol=${walletRes.json.solBalance} | tokens=${walletRes.json.totalTokensFound} | highRisk=${walletRes.json.highRiskCount} | totalUsd=${walletRes.json.totalPortfolioUsd}`
  );

  const cronRes = await fetchJson(`${baseUrl}/api/cron/scout`);
  console.log(
    `[9b/10] /api/cron/scout (unauthenticated check) -> ${cronRes.status} (${JSON.stringify(cronRes.json).slice(0, 120)})`
  );

  // 10. Live MCP Stdio Call -> tailguard_check_swap on PYUSD
  const mcpResponses = await callMcpCheckSwap(PYUSD_MINT);
  const callReply = mcpResponses.find((m) => m.id === 2);
  assert.ok(callReply?.result?.content?.[0]?.text, "Expected MCP tool text response");
  const mcpText = callReply.result.content[0].text;
  assert.ok(mcpText.includes("BLOCK"), `Expected BLOCK in MCP response, got: ${mcpText.slice(0, 200)}`);
  console.log(`[10/10] MCP tailguard_check_swap (PYUSD) -> PASS (returned BLOCK verdict)`);

  console.log("ALL 10 LIVE E2E CHECKS PASSED.");
}

main().catch((err) => {
  console.error("LIVE E2E FAILED:", err);
  process.exit(1);
});
