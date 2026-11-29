import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const MAX_VOTES_PER_IP_PER_POLL = 4;
const BURST_WINDOW_SECONDS = 120;
const MAX_BURST_VOTES = 50;

function getIpAddress(request: NextRequest) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");

  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }

  if (realIp) {
    return realIp.trim();
  }

  return "unknown";
}

function hashIp(ip: string) {
  return createHash("sha256").update(ip).digest("hex");
}

export async function POST(request: NextRequest) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Server vote protection is not configured." },
        { status: 500 }
      );
    }

      const body = await request.json();
    const pollId = Number(body.pollId);
    const optionId = Number(body.optionId);
    const embedToken =
      typeof body.embedToken === "string" && body.embedToken.trim().length > 0
        ? body.embedToken.trim()
        : null;

    if (!Number.isInteger(pollId) || !Number.isInteger(optionId)) {
      return NextResponse.json(
        { error: "Invalid vote request." },
        { status: 400 }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: optionRow } = await supabaseAdmin
      .from("poll_options")
      .select("id, poll_id")
      .eq("id", optionId)
      .eq("poll_id", pollId)
      .maybeSingle();

    if (!optionRow) {
      return NextResponse.json(
        { error: "That option is not valid for this poll." },
        { status: 400 }
      );
    }

    if (embedToken) {
      const { data: embedPoll } = await supabaseAdmin
        .from("polls")
        .select("id, is_embeddable, embed_active, embed_voting_enabled, embed_token")
        .eq("id", pollId)
        .eq("embed_token", embedToken)
        .maybeSingle();

      if (!embedPoll || !embedPoll.is_embeddable) {
        return NextResponse.json(
          { error: "This embedded poll is unavailable." },
          { status: 403 }
        );
      }

      if (!embedPoll.embed_active || !embedPoll.embed_voting_enabled) {
        return NextResponse.json(
          { error: "Voting is closed for this embedded poll." },
          { status: 403 }
        );
      }
    }

    const ipAddress = getIpAddress(request);
    const ipHash = hashIp(ipAddress);

    const now = new Date();

    const burstCutoff = new Date(
      now.getTime() - BURST_WINDOW_SECONDS * 1000
    ).toISOString();

    const [samePollIpVotes, burstVotes] = await Promise.all([
      supabaseAdmin
        .from("votes")
        .select("id", { count: "exact", head: true })
        .eq("poll_id", pollId)
        .eq("ip_hash", ipHash),

      supabaseAdmin
        .from("votes")
        .select("id", { count: "exact", head: true })
        .eq("ip_hash", ipHash)
        .gte("created_at", burstCutoff),
    ]);

    if ((samePollIpVotes.count || 0) >= MAX_VOTES_PER_IP_PER_POLL) {
      return NextResponse.json({ ok: true, counted: false });
    }

    if ((burstVotes.count || 0) >= MAX_BURST_VOTES) {
      return NextResponse.json({ ok: true, counted: false });
    }

    const { error: insertError } = await supabaseAdmin
      .from("votes")
      .insert({
        poll_id: pollId,
        option_id: optionId,
        ip_hash: ipHash,
      });

    if (insertError) {
      return NextResponse.json(
        { error: "Could not save vote." },
        { status: 500 }
      );
    }

    // The insert succeeded. A snapshot read failure must not turn that into a
    // retryable error (which could create another vote).
    let voteCounts: Record<number, number> = {};
    try {
      const { data: updatedOptions } = await supabaseAdmin
        .from("poll_options")
        .select("id, vote_count")
        .eq("poll_id", pollId);
      voteCounts = Object.fromEntries(
        (updatedOptions || []).map((option) => [option.id, option.vote_count || 0])
      );
    } catch {
      // Acceptance is final even if refreshing its displayed totals fails.
    }
    return NextResponse.json({ ok: true, counted: true, voteCounts });
  } catch {
    return NextResponse.json(
      { error: "Could not submit vote." },
      { status: 500 }
    );
  }
}
