import type { RiskFlag, TrafficLight } from "@/lib/types";

export const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface PresetToken {
  label: string;
  subtitle: string;
  mint: string;
  badge?: "BLOCK_DEMO";
}

export const PRESET_TOKENS: PresetToken[] = [
  {
    label: "BONK",
    subtitle: "Solana Meme",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  },
  {
    label: "WIF",
    subtitle: "dogwifhat",
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  },
  {
    label: "JUP",
    subtitle: "Jupiter",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  },
  {
    label: "FARTCOIN",
    subtitle: "Long-Tail AI Meme",
    mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
  },
  {
    label: "PYUSD",
    subtitle: "Token-2022 Guard Demo",
    mint: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
    badge: "BLOCK_DEMO",
  },
];

export const DEMO_WALLET_ADDRESS = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY";

export function formatUsd(value: number | null | undefined, compact = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  if (compact) {
    const abs = Math.abs(value);
    if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  }
  if (value > 0 && value < 0.0001) return `$${value.toExponential(3)}`;
  if (value > 0 && value < 1) return `$${value.toFixed(6)}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

export function getTrafficLightStyle(light: TrafficLight) {
  if (light === "GREEN") {
    return {
      wrapper: "border-safe-border bg-safe-soft/50",
      badge: "border-safe-border bg-safe-soft text-safe",
      scoreText: "text-safe",
      dot: "bg-safe",
    };
  }
  if (light === "YELLOW") {
    return {
      wrapper: "border-warn-border bg-warn-soft/50",
      badge: "border-warn-border bg-warn-soft text-warn",
      scoreText: "text-warn",
      dot: "bg-warn",
    };
  }
  return {
    wrapper: "border-danger-border bg-danger-soft/50",
    badge: "border-danger-border bg-danger-soft text-danger",
    scoreText: "text-danger",
    dot: "bg-danger",
  };
}

export function getSeverityBadge(severity: RiskFlag["severity"]) {
  switch (severity) {
    case "HIGH":
      return "border-danger-border bg-danger-soft text-danger";
    case "MEDIUM":
      return "border-warn-border bg-warn-soft text-warn";
    case "LOW":
      return "border-info-border bg-info-soft text-info";
    case "INFO":
      return "border-safe-border bg-safe-soft text-safe";
  }
}

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base64ToBase58(base64: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.length === 0) return "";
  const digits = [0];
  for (let i = 0; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let output = "";
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) {
    output += "1";
  }
  for (let i = digits.length - 1; i >= 0; i--) {
    output += BASE58_ALPHABET[digits[i]];
  }
  return output;
}
