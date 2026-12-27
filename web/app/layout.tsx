import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Hanken_Grotesk } from "next/font/google";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ConsentCard } from "@/components/ConsentCard";
import { OutboundLinkTracker } from "@/components/OutboundLinkTracker";
import { siteConfig } from "@/site.config";
import { themeScript } from "@/lib/theme";
import { accessLinkScript } from "@/lib/access";
import { feedAlternateTypes } from "@/lib/metadata";
import { platformScript } from "@/lib/platform";
import { gtm, gtmBootScript, gtmNoscriptUrl } from "@/lib/gtm";
import "./globals.css";
import "@/styles/prose.css";

// The one typeface; globals.css maps it to font-sans and sets the type scale.
const hanken = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-hanken", display: "swap" });

// Site-wide defaults only. Descriptions belong to each page (constructMetadata), so a Private Post can have
// none at all; Next can't take an inherited description back off a page.
export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: { default: siteConfig.name, template: `%s | ${siteConfig.name}` },
  authors: [{ name: siteConfig.author.name, url: siteConfig.url }],
  creator: siteConfig.author.name,
  alternates: { types: feedAlternateTypes },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={hanken.variable} suppressHydrationWarning>
      <head>
        {/* Sets the theme class before first paint; see lib/theme.ts */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Moves an emailed link's Access Code out of the URL before GTM can read it; see lib/access.ts */}
        <script dangerouslySetInnerHTML={{ __html: accessLinkScript }} />
        {/* Marks Apple platforms before first paint, for the search button's ⌘K; see lib/platform.ts */}
        <script dangerouslySetInnerHTML={{ __html: platformScript }} />
        {/* Consent default, then GTM; nothing renders when no container is configured. See lib/gtm.ts */}
        {gtm && <script dangerouslySetInnerHTML={{ __html: gtmBootScript(gtm) }} />}
      </head>
      <body className="font-sans">
        {gtm && (
          <noscript>
            <iframe
              src={gtmNoscriptUrl(gtm)}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        )}
        <div className="flex min-h-screen flex-col">
          <Header />
          <main className="flex-1">{children}</main>
          <Footer />
        </div>
        {gtm && <ConsentCard />}
        {gtm && <OutboundLinkTracker />}
        <Analytics />
      </body>
    </html>
  );
}
