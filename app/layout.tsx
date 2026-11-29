import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/react";

import "./globals.css";

const SITE_URL = "https://www.pollandsee.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Poll & See",
  description:
    "Create polls in seconds. Vote instantly. See what people really think.",
  icons: {
    icon: "/favicon.ico",
  },
  openGraph: {
    title: "Poll & See",
    description:
      "Create polls in seconds. Vote instantly. See what people really think.",
    url: SITE_URL,
    siteName: "Poll & See",
    type: "website",
    images: [
      {
        url: `${SITE_URL}/og-homepage.jpg?v=1`,
        width: 1200,
        height: 630,
        alt: "Poll & See",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Poll & See",
    description:
      "Create polls in seconds. Vote instantly. See what people really think.",
    images: [`${SITE_URL}/og-homepage.jpg?v=1`],
  },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://www.pollandsee.com/#organization",
      name: "Poll & See",
      url: "https://www.pollandsee.com/",
      logo: "https://www.pollandsee.com/logo.png",
    },
    {
      "@type": "WebSite",
      "@id": "https://www.pollandsee.com/#website",
      name: "Poll & See",
      url: "https://www.pollandsee.com/",
      description:
        "Create polls in seconds. Vote instantly. See what people really think.",
      publisher: { "@id": "https://www.pollandsee.com/#organization" },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body><script defer src="/diamant-portfolio-preview-v2.js" />
  <script
    type="application/ld+json"
    dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
  />
  {children}
  <Analytics />
</body>
    </html>
  );
}
