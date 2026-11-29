import { ImageResponse } from "next/og";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "edge";
export const dynamic = "force-dynamic";

const OG_BUCKET = "og-images";
// Stored images are served from Supabase's CDN. This route only redirects to
// them, so a short cache keeps edits fresh without a render per request.
const REDIRECT_CACHE_CONTROL =
  "public, max-age=300, s-maxage=300, stale-while-revalidate=600";
const ERROR_CACHE_CONTROL = "public, max-age=60";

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

// Versioning by question text means an edited question produces a new stored
// file, so cached previews refresh instead of going stale.
function hashQuestion(question: string) {
  let hash = 5381;
  for (let i = 0; i < question.length; i += 1) {
    hash = ((hash << 5) + hash + question.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

// The background is a 327KB static asset. Fetching and decoding it on every
// render dominates the cold path, so cache it as a data URL per edge instance
// and let the fetch overlap the poll query. On failure the promise resets and
// the plain URL is used, which makes satori fetch it directly as before.
let bgDataUrlPromise: Promise<string> | null = null;

function getBackgroundDataUrl(requestUrl: string): Promise<string> {
  if (!bgDataUrlPromise) {
    const fallbackUrl = new URL("/og-bg.png", requestUrl).toString();
    bgDataUrlPromise = (async () => {
      const res = await fetch(fallbackUrl);
      if (!res.ok) throw new Error(`og-bg fetch failed: ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      let bin = "";
      const CHUNK = 0x8000;
      for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
      }
      return `data:image/png;base64,${btoa(bin)}`;
    })().catch(() => {
      bgDataUrlPromise = null;
      return fallbackUrl;
    });
  }
  return bgDataUrlPromise;
}

function getFontSize(question: string) {
  const length = question.length;
  if (length <= 30) return 110;
  if (length <= 50) return 92;
  if (length <= 80) return 72;
  if (length <= 120) return 58;
  return 48;
}

function getLineLimit(question: string) {
  const length = question.length;
  if (length <= 40) return 18;
  if (length <= 80) return 25;
  if (length <= 120) return 32;
  return 39;
}

function splitQuestion(question: string) {
  const words = question.trim().split(/\s+/).filter(Boolean);
  const maxChars = getLineLimit(question);
  const lines: string[][] = [];
  let current: string[] = [];

  for (const word of words) {
    const next = [...current, word].join(" ");

    if (next.length <= maxChars || current.length === 0) {
      current.push(word);
    } else {
      lines.push(current);
      current = [word];
    }
  }

  if (current.length > 0) lines.push(current);

  while (lines.length > 4) {
    const extra = lines.pop();
    if (extra) lines[lines.length - 1] = [...lines[lines.length - 1], ...extra];
  }

  if (
    lines.length > 1 &&
    lines[lines.length - 1].length === 1 &&
    lines[lines.length - 2].length > 2
  ) {
    const moved = lines[lines.length - 2].pop();
    if (moved) lines[lines.length - 1] = [moved, ...lines[lines.length - 1]];
  }

  return lines;
}

function getGradientColour(index: number, total: number) {
  if (total <= 1) return "#22d3ee";

  const colours = ["#a5f545", "#7ee75b", "#22d3ee", "#38bdf8"];
  const colourIndex = Math.min(
    colours.length - 1,
    Math.floor((index / Math.max(total - 1, 1)) * colours.length)
  );

  return colours[colourIndex];
}

function renderOgImage(question: string, backgroundSrc: string) {
  const lines = splitQuestion(question);
  const fontSize = getFontSize(question);
  const flattenedWords = lines.flat();

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          position: "relative",
          overflow: "hidden",
          fontFamily: "Arial, Helvetica, sans-serif",
        }}
      >
<img
  src={backgroundSrc}
  width="1200"
  height="630"
  style={{
    position: "absolute",
    left: "-60px",
    top: "-32px",
    width: "1320px",
    height: "694px",
    objectFit: "cover",
  }}
/>

<div
  style={{
    position: "absolute",
    left: "70px",
    right: "70px",
    top: "165px", // 👈 move UP (was 185)
    height: "230px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    textAlign: "center",
  lineHeight: 1.04,
    fontWeight: 900, // 👈 thicker (max weight)
    fontSize: fontSize,
    letterSpacing: "-3px",
    color: "#ffffff",
textShadow: "0 3px 10px rgba(0,0,0,0.45)",
  }}
>
          {lines.map((line, lineIndex) => (
            <div
              key={`line-${lineIndex}`}
              style={{
                display: "flex",
                justifyContent: "center",
                flexWrap: "wrap",
                gap: "0.25em",
                marginBottom: "4px",
              }}
            >
              {line.map((word, wordIndex) => {
                const currentWordIndex =
                  lines.slice(0, lineIndex).reduce((sum, currentLine) => sum + currentLine.length, 0) +
                  wordIndex;

                const isLast = currentWordIndex === flattenedWords.length - 1;
                const letters = word.split("");

                if (!isLast) {
                  return (
                    <span key={`${lineIndex}-${wordIndex}`}>
                      {word}
                    </span>
                  );
                }

                return (
                  <span
                    key={`${lineIndex}-${wordIndex}`}
                    style={{
                      display: "flex",
                    }}
                  >
                    {letters.map((letter, letterIndex) => (
                      <span
                        key={`${lineIndex}-${wordIndex}-${letterIndex}`}
                        style={{
                          color: getGradientColour(letterIndex, letters.length),
                        }}
                      >
                        {letter}
                      </span>
                    ))}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    ),
{
  width: 1200,
  height: 630,
}
  );
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug: rawSlug } = await context.params;
 const slug = rawSlug.replace(/^\/+/, "").replace(/\.png$/, "").trim();

  const supabase = getSupabaseServerClient();

// Start the background load immediately so it overlaps the poll query.
const backgroundPromise = getBackgroundDataUrl(request.url);

const { data, error } = await supabase
  .from("polls")
  .select("id, question, slug, og_image_url")
  .eq("slug", slug)
  .maybeSingle();

const question = error
  ? `OG error: ${error.message}`
  : data?.question || `Poll not found: ${slug}`;

  // Serve the stored static image when it exists: fast for share crawlers in
  // any region, including the first share right after a poll is created.
  if (!error && data) {
    const objectPath = `${slug}-${hashQuestion(question)}.png`;
    const publicUrl = `${process.env
      .NEXT_PUBLIC_SUPABASE_URL!}/storage/v1/object/public/${OG_BUCKET}/${objectPath}`;

    // The column is written only after the upload completes, so a stored URL
    // means the file is in place. A stale column from before question edits is
    // handled below: a mismatch just re-renders and replaces it.
    if (data.og_image_url === publicUrl) {
      return NextResponse.redirect(publicUrl, {
        status: 302,
        headers: {
          "Cache-Control": REDIRECT_CACHE_CONTROL,
          "X-Robots-Tag": "noindex",
          "X-OG-Stored": "1",
        },
      });
    }

    const png = await renderOgImage(question, await backgroundPromise).arrayBuffer();

    let stored = false;

    try {
      const { error: uploadError } = await supabase.storage
        .from(OG_BUCKET)
        .upload(objectPath, png, {
          contentType: "image/png",
          cacheControl: "3600",
          upsert: true,
        });

      if (!uploadError) {
        const { error: linkError } = await supabase
          .from("polls")
          .update({ og_image_url: publicUrl })
          .eq("id", data.id);
        stored = !linkError;
      }
    } catch {
      // Storing is best-effort; the freshly rendered image is still returned.
    }

    return new Response(png, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": REDIRECT_CACHE_CONTROL,
        "X-Robots-Tag": "noindex",
        // Writers wait on this header to know the static image is ready.
        ...(stored ? { "X-OG-Stored": "1" } : {}),
      },
    });
  }

  const rendered = renderOgImage(question, await backgroundPromise);
  rendered.headers.set("Cache-Control", ERROR_CACHE_CONTROL);
  rendered.headers.set("X-Robots-Tag", "noindex");
  return rendered;
}
