import { createClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import PollClient from "./PollClient";

// Server-side exact-row existence check. A slug that matches no polls row is a
// real 404. Any existing row (private, unlisted, scheduled, published) renders
// the same client page as before. If the lookup itself errors we fail open and
// render the client page, so a database hiccup never turns a real poll into a 404.
export default async function PollPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawSlug);
  } catch {
    // Malformed percent-encoding cannot match any slug.
    notFound();
  }

  const slug = decoded.replace(/^\/+/, "").trim();
  if (!slug) notFound();

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  const { data, error } = await supabase
    .from("polls")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();

  if (!error && !data) notFound();

  return <PollClient />;
}
