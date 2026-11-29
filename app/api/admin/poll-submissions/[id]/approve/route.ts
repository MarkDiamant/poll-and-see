import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  prepareOgImage,
  retryOgPreparationAfterResponse,
} from "@/lib/og-prepare";

function getAppBaseUrl() {
  return process.env.APP_BASE_URL || "https://www.pollandsee.com";
}

// Render and store the share image before the approval completes, so the live
// link previews with its image on the very first share.
async function prepareOgForSlug(slug: string | null | undefined) {
  const ogReady = await prepareOgImage(getAppBaseUrl(), slug);
  if (!ogReady) retryOgPreparationAfterResponse(getAppBaseUrl(), slug);
  return ogReady;
}

type SubmissionRow = {
  id: number;
  poll_id: number | null;
  email: string | null;
  question: string;
  description: string | null;
  category: string | null;
  region: "UK" | "US" | "Universal" | null;
  options: string[] | null;
  option_image_urls: string[] | null;
  is_private: boolean | null;
  status: "pending" | "ready" | "scheduled" | "hidden";
  created_at: string | null;
};

function getAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Supabase admin environment variables are not configured.");
  return createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

function isAuthorized(request: NextRequest) {
  const expectedKey = process.env.POLL_ADMIN_KEY;
  const providedKey = request.headers.get("x-admin-key");
  if (!expectedKey) return { ok: false, error: "POLL_ADMIN_KEY is not configured." };
  if (!providedKey || providedKey !== expectedKey) return { ok: false, error: "Unauthorized." };
  return { ok: true };
}

function generateShortId(length = 6) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  for (let i = 0; i < length; i += 1) result += chars[Math.floor(Math.random() * chars.length)];
  return result;
}

async function generateUniqueSlug(supabaseAdmin: ReturnType<typeof getAdminClient>) {
  for (let i = 0; i < 20; i += 1) {
    const candidate = generateShortId(6);
    const { data } = await supabaseAdmin.from("polls").select("id").eq("slug", candidate).maybeSingle();
    if (!data) return candidate;
  }
  throw new Error("Could not generate a unique short ID.");
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
}

function buildPollApprovedEmail(params: { pollUrl: string; appBaseUrl: string }) {
  const logoUrl = `${params.appBaseUrl}/logo.png`;
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#020617;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#020617;"><tr><td align="center" style="padding:28px 14px 36px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;"><tr><td align="center" style="padding-bottom:24px;"><a href="${params.appBaseUrl}" target="_blank"><img src="${logoUrl}" alt="Poll & See" width="180" style="display:block;width:180px;max-width:100%;height:auto;border:0;" /></a></td></tr><tr><td style="background:#111827;border:1px solid #1f2937;border-radius:24px;padding:28px 22px;font-family:Arial,sans-serif;color:#fff;"><p>Hi,</p><p>Your poll is now live:</p><p><a href="${escapeHtml(params.pollUrl)}" style="color:#67e8f9;">${escapeHtml(params.pollUrl)}</a></p><p>To get votes quickly, post it on your WhatsApp status and share it with a few groups or friends. That’s where most polls pick up fast.</p><p>Got more questions in mind? Put them out there:<br /><a href="${params.appBaseUrl}/submit-poll" style="color:#67e8f9;">${params.appBaseUrl}/submit-poll</a></p><p>Best,<br />Poll & See<br /><span style="color:#9ca3af;">See what people really think</span></p></td></tr></table></td></tr></table></body></html>`;
  const text = `Hi,\n\nYour poll is now live:\n${params.pollUrl}\n\nTo get votes quickly, post it on your WhatsApp status and share it with a few groups or friends. That’s where most polls pick up fast.\n\nGot more questions in mind? Put them out there:\n${params.appBaseUrl}/submit-poll\n\nBest,\nPoll & See\nSee what people really think`;
  return { html, text };
}

async function sendApprovedEmail(params: { to: string; pollUrl: string }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  const emailFrom = process.env.EMAIL_FROM;
  const appBaseUrl = process.env.APP_BASE_URL || "https://www.pollandsee.com";
  if (!resendApiKey || !emailFrom) return;
  const emailContent = buildPollApprovedEmail({ pollUrl: params.pollUrl, appBaseUrl });
  const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: emailFrom, to: params.to, subject: "Your Poll & See poll is live 🚀", html: emailContent.html, text: emailContent.text }) });
  if (!response.ok) console.error("Approved poll email failed:", await response.text());
}

async function preserveSubmitterEmail(supabaseAdmin: ReturnType<typeof getAdminClient>, pollId: number, email: string | null) {
  const cleaned = email?.trim();
  if (!cleaned) return;
  await supabaseAdmin.from("polls").update({ submitter_email: cleaned }).eq("id", pollId);
  await supabaseAdmin.from("poll_submitter_contacts").upsert({ poll_id: pollId, email: cleaned, source: "poll_submission" }, { onConflict: "poll_id" });
}

async function syncOptions(supabaseAdmin: ReturnType<typeof getAdminClient>, pollId: number, options: string[], imageUrls: string[]) {
  const { data: existingOptions } = await supabaseAdmin.from("poll_options").select("id").eq("poll_id", pollId).order("id", { ascending: true });
  const optionRows = existingOptions || [];
  const limit = Math.max(options.length, optionRows.length);
  for (let index = 0; index < limit; index += 1) {
    const existingOption = optionRows[index];
    const nextText = options[index];
    const nextImageUrl = imageUrls[index] || null;
    if (existingOption && nextText) await supabaseAdmin.from("poll_options").update({ option_text: nextText, image_url: nextImageUrl }).eq("id", existingOption.id);
    else if (!existingOption && nextText) await supabaseAdmin.from("poll_options").insert({ poll_id: pollId, option_text: nextText, vote_count: 0, image_url: nextImageUrl });
    else if (existingOption && !nextText) await supabaseAdmin.from("poll_options").delete().eq("id", existingOption.id);
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = isAuthorized(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const { id } = await context.params;
    const submissionId = Number(id);
    if (!Number.isInteger(submissionId)) return NextResponse.json({ error: "Invalid submission id." }, { status: 400 });
    const supabaseAdmin = getAdminClient();
    const { data: submission, error: submissionError } = await supabaseAdmin.from("poll_submissions").select("id, poll_id, email, question, description, category, region, options, option_image_urls, is_private, status, created_at").eq("id", submissionId).single();
    if (submissionError || !submission) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
    const typedSubmission = submission as SubmissionRow;
    const options = typedSubmission.options || [];
    const optionImageUrls = typedSubmission.option_image_urls || [];
    if (options.length < 2) return NextResponse.json({ error: "Submission must have at least 2 options." }, { status: 400 });

    if (typedSubmission.poll_id) {
      const pollId = typedSubmission.poll_id;
      // A linked poll may have been edited by an administrator after submission.
      // Publishing must change visibility only, never overwrite its content or creation date.
      const { data: existingPoll } = await supabaseAdmin.from("polls").select("is_publicly_listed, published_at").eq("id", pollId).single();
      const isBecomingPublic = !Boolean(typedSubmission.is_private) && !existingPoll?.is_publicly_listed;
      const { data: updatedPoll, error: pollUpdateError } = await supabaseAdmin.from("polls")
        .update({ is_private: Boolean(typedSubmission.is_private), is_publicly_listed: !Boolean(typedSubmission.is_private), ...(isBecomingPublic ? { published_at: new Date().toISOString() } : {}) })
        .eq("id", pollId)
        .select("id, question, description, slug, is_private, featured, embed_token, is_embeddable, embed_active, embed_voting_enabled, created_at, is_publicly_listed")
        .single();
      if (pollUpdateError || !updatedPoll) return NextResponse.json({ error: pollUpdateError?.message || "Could not approve submission." }, { status: 500 });
      await preserveSubmitterEmail(supabaseAdmin, pollId, typedSubmission.email);
      if (typedSubmission.email && updatedPoll.slug) await sendApprovedEmail({ to: typedSubmission.email, pollUrl: `https://www.pollandsee.com/poll/${updatedPoll.slug}` });
      const { error: preserveSubmissionError } = await supabaseAdmin.from("poll_submissions").update({ status: "ready" }).eq("id", submissionId);
      if (preserveSubmissionError) return NextResponse.json({ error: "Poll approved, but submission status could not be updated." }, { status: 500 });
      const ogReady = await prepareOgForSlug(updatedPoll.slug);
      return NextResponse.json({ poll: updatedPoll, ogReady });
    }

    const slug = await generateUniqueSlug(supabaseAdmin);
    const { data: insertedPoll, error: pollInsertError } = await supabaseAdmin.from("polls").insert({ question: typedSubmission.question, description: typedSubmission.description || "", category: typedSubmission.category || "General", region: typedSubmission.region || "Universal", slug, featured: false, is_private: Boolean(typedSubmission.is_private), is_publicly_listed: !Boolean(typedSubmission.is_private), total_votes: 0, created_at: new Date().toISOString(), published_at: typedSubmission.is_private ? null : new Date().toISOString(), ...(typedSubmission.email ? { submitter_email: typedSubmission.email.trim() } : {}) }).select("id, question, description, slug, is_private, featured, embed_token, is_embeddable, embed_active, embed_voting_enabled, created_at, is_publicly_listed").single();
    if (pollInsertError || !insertedPoll) return NextResponse.json({ error: pollInsertError?.message || "Could not create poll." }, { status: 500 });
    await syncOptions(supabaseAdmin, insertedPoll.id, options, optionImageUrls);
    await preserveSubmitterEmail(supabaseAdmin, insertedPoll.id, typedSubmission.email);
    if (typedSubmission.email && insertedPoll.slug) await sendApprovedEmail({ to: typedSubmission.email, pollUrl: `https://www.pollandsee.com/poll/${insertedPoll.slug}` });
    const { error: preserveSubmissionError } = await supabaseAdmin.from("poll_submissions").update({ status: "ready", poll_id: insertedPoll.id }).eq("id", submissionId);
    if (preserveSubmissionError) return NextResponse.json({ error: "Poll created, but submission status could not be updated." }, { status: 500 });
    const ogReady = await prepareOgForSlug(insertedPoll.slug);
    return NextResponse.json({ poll: insertedPoll, ogReady });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not approve submission." }, { status: 500 });
  }
}
