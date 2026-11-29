import { createClient } from "@supabase/supabase-js";
import type { MetadataRoute } from "next";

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

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = getSupabaseServerClient();

  const polls: { slug: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("polls")
      .select("slug, created_at")
      .eq("is_private", false)
      .eq("is_publicly_listed", true)
      .order("created_at", { ascending: false })
      .order("slug", { ascending: true })
      .range(from, from + 999);
    if (error || !data) break;
    polls.push(...data);
    if (data.length < 1000) break;
  }

  const staticPages: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${SITE_URL}/submit-poll`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...["about", "guidelines", "contact", "privacy", "terms"].map((p) => ({
      url: `${SITE_URL}/${p}`,
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
  ];

  const pollPages: MetadataRoute.Sitemap = polls
  .filter((poll) => /^[a-z0-9-]+$/i.test(poll.slug || ""))
  .map((poll) => ({
    url: `${SITE_URL}/poll/${encodeURIComponent(poll.slug)}`,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  return [...staticPages, ...pollPages];
}
