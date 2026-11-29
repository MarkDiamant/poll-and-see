import { createClient } from "@supabase/supabase-js";
import type { Metadata } from "next";

const SITE_URL = "https://www.pollandsee.com";

function getSupabaseServerClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
const { slug: rawSlug } = await params;
const slug = rawSlug.replace(/^\/+/, "");
  const cleanSlug = slug.trim();

  const supabase = getSupabaseServerClient();

  const { data } = await supabase
    .from("polls")
    .select("question, og_image_url")
    .eq("slug", cleanSlug)
    .maybeSingle();

// No poll row: no canonical, no social tags, just noindex (the page itself is a 404).
if (!data) {
  return {
    title: "Poll & See",
    robots: { index: false, follow: false },
  };
}

const title = data?.question
  ? `${data.question} | Poll & See`
  : "Poll & See";

const description = data?.question
  ? `${data.question} Vote anonymously and see what others think, with instant results, on Poll & See.`
  : "Vote on this poll and see what others think. Anonymous and instant results.";

// The route param arrives percent-encoded; decode once so the canonical is
// not double encoded.
let canonicalSlug = cleanSlug;
try {
  canonicalSlug = decodeURIComponent(cleanSlug);
} catch {
  canonicalSlug = cleanSlug;
}
const encodedSlug = encodeURIComponent(canonicalSlug);
// Prefer the pre-rendered static image (fast for share crawlers on the very
// first share); the dynamic route renders and stores it lazily when missing.
const imageUrl =
  data?.og_image_url || `${SITE_URL}/api/og/${encodedSlug}.png`;

return {
  metadataBase: new URL(SITE_URL),
  title,
  description,
  alternates: {
    canonical: `${SITE_URL}/poll/${encodedSlug}`,
  },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/poll/${encodedSlug}`,
      siteName: "Poll & See",
      type: "website",
images: [
  {
    url: imageUrl,
    secureUrl: imageUrl,
    width: 1200,
    height: 630,
    alt: title,
    type: "image/png",
  },
],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}

export default function PollLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
