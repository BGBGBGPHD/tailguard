#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  console.log(`TailGuard Headless Autonomous Pool Scout

Usage:
  node scripts/scout-daemon.mjs [options]

Options:
  --once                 Run a single scout sweep and exit
  --interval=<seconds>   Polling interval in seconds (default: 60)
  --mode=<mode>          new_pools | trending | high_volume (default: new_pools)
  --min-liq=<usd>        Minimum pool reserve in USD (default: 25000)
  --webhook=<url>        Optional Discord or Telegram webhook URL
  --base-url=<url>       TailGuard API base URL (default: http://localhost:3000)
  --help, -h             Show this help message
`);
  process.exit(0);
}

function getArgValue(prefix, fallback) {
  const match = args.find((a) => a.startsWith(prefix));
  if (!match) return fallback;
  return match.slice(prefix.length).trim() || fallback;
}

const once = args.includes("--once");
const intervalSec = Math.max(
  10,
  Number(getArgValue("--interval=", process.env.SCOUT_INTERVAL_SEC || "60")) || 60
);
const mode = getArgValue("--mode=", process.env.SCOUT_MODE || "new_pools");
const minLiquidityUsd =
  Number(getArgValue("--min-liq=", process.env.SCOUT_MIN_LIQ_USD || "25000")) || 25000;
const webhookUrl = getArgValue("--webhook=", process.env.SCOUT_WEBHOOK_URL || "") || undefined;
const baseUrl = (
  getArgValue("--base-url=", process.env.TAILGUARD_BASE_URL || "http://localhost:3000") ||
  "http://localhost:3000"
).replace(/\/+$/, "");

const logPath = path.resolve(process.cwd(), ".tailguard-scout-log.jsonl");

let stopping = false;
let timer = null;

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  if (timer) clearTimeout(timer);
  console.log(`\n[TailGuard Scout] Received ${signal}, shutting down cleanly.`);
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

async function runSweep() {
  const startedAt = new Date().toISOString();
  try {
    const res = await fetch(`${baseUrl}/api/scout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        minLiquidityUsd,
        webhookUrl,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      console.error(`[${startedAt}] Scout API error (${res.status}): ${data?.error || "Unknown"}`);
      return false;
    }

    const passedList = Array.isArray(data.passed) ? data.passed : [];
    const rejectedList = Array.isArray(data.rejected) ? data.rejected : [];
    const topPassed = passedList
      .slice(0, 3)
      .map((p) => `${p.tokenSymbol}(${p.mintAddress.slice(0, 6)}..)`)
      .join(", ");
    const topReject = rejectedList[0]?.reasons?.[0] || "none";

    console.log(
      `[${data.ranAt || startedAt}] mode=${mode} scanned=${data.scannedCount} passed=${passedList.length} blocked=${rejectedList.length}${topPassed ? ` | topPassed=[${topPassed}]` : ""} | sampleBlock="${topReject}"`
    );
    if (data.brief) {
      console.log(`  Brief: ${data.brief}`);
    }

    const logEntry = {
      runId: data.runId,
      ranAt: data.ranAt || startedAt,
      mode,
      minLiquidityUsd,
      scannedCount: data.scannedCount,
      passedCount: passedList.length,
      rejectedCount: rejectedList.length,
      passedMints: passedList.map((p) => ({
        symbol: p.tokenSymbol,
        mintAddress: p.mintAddress,
        reserveUsd: p.reserveUsd,
      })),
      brief: data.brief,
    };
    fs.appendFileSync(logPath, JSON.stringify(logEntry) + "\n", "utf8");
    return true;
  } catch (err) {
    console.error(
      `[${startedAt}] Scout request failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return false;
  }
}

async function main() {
  console.log(
    `[TailGuard Scout] Starting autonomous ${once ? "single sweep" : `loop (${intervalSec}s)`} against ${baseUrl} (mode=${mode}, minLiq=$${minLiquidityUsd})`
  );

  const ok = await runSweep();
  if (once) {
    process.exit(ok ? 0 : 1);
  }

  const scheduleNext = () => {
    if (stopping) return;
    timer = setTimeout(async () => {
      await runSweep();
      scheduleNext();
    }, intervalSec * 1000);
  };
  scheduleNext();
}

void main();
