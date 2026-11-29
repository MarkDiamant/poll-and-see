import { after } from "next/server";

// Share crawlers will not wait for an on-demand OG render (~4.5s cold), so a
// poll's share image is rendered and stored before its link is handed out.
// The OG route does the work: render PNG, upload to the public og-images
// bucket, and record the static URL on the poll row (polls.og_image_url),
// which the page metadata then prefers over the dynamic route.

const PREPARE_TIMEOUT_MS = 8000;

function ogRouteUrl(baseUrl: string, slug: string) {
  return `${baseUrl.replace(/\/+$/, "")}/api/og/${encodeURIComponent(
    slug
  )}.png`;
}

// Waits (bounded) until the poll's OG image is rendered and stored. Returns
// true only when the image request succeeded, meaning the stored static file
// is in place and link previews can load it immediately.
export async function prepareOgImage(
  baseUrl: string,
  slug: string | null | undefined
): Promise<boolean> {
  if (!slug) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PREPARE_TIMEOUT_MS);

  try {
    const response = await fetch(ogRouteUrl(baseUrl, slug), {
      cache: "no-store",
      signal: controller.signal,
    });
    return response.ok && response.headers.get("x-og-stored") === "1";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// Best-effort second attempt once the response has been sent, for cases where
// the bounded prepare did not finish in time. An aborted prepare usually still
// completes server-side, so this mainly covers genuine failures.
export function retryOgPreparationAfterResponse(
  baseUrl: string,
  slug: string | null | undefined
) {
  if (!slug) return;

  const url = ogRouteUrl(baseUrl, slug);

  after(async () => {
    try {
      await fetch(url, { cache: "no-store" });
    } catch {
      // The OG route also renders and stores lazily on the first share.
    }
  });
}
