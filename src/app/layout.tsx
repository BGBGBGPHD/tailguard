import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TailGuard — Autonomous Solana Trade & Token Guard Agent",
  description:
    "Citation-verified Solana token due diligence, autonomous CoinGecko Megafilter pool scout, Jupiter pre-trade swap guardrail, Solana Blink, and wallet risk audit.",
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var saved = localStorage.getItem("tailguard-theme");
    if (saved === "ink" || saved === "paper") {
      document.documentElement.dataset.theme = saved;
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="paper" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Instrument+Sans:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400;1,6..72,500&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-canvas font-sans text-ink antialiased selection:bg-brand-soft selection:text-ink">
        {children}
      </body>
    </html>
  );
}
