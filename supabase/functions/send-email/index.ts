// SpinPro Portal — send an email, optionally with file attachments.
//
// Why this exists: the portal is a static site on GitHub Pages and sends mail
// through EmailJS, which delivers template variables only. Receipt Sender has
// to attach a PDF, so that path cannot work. This function is the small piece
// of backend that can: the provider key lives here as a Supabase secret and
// never reaches the browser.
//
// Authentication is done here, in the body, not by verify_jwt. verify_jwt
// accepts the project's publishable key, and that key is in the portal's page
// source for anyone to read -- a request carrying only it reached this code in
// testing. Left that way the function would be an open mail relay. So every
// request must carry a signed-in user's access token, which is checked against
// the Auth API below before anything is sent.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const FROM = Deno.env.get("MAIL_FROM") ?? "onboarding@resend.dev";
const RESEND_KEY = Deno.env.get("RESEND_API_KEY");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  // Who is calling? The publishable key is public, so it proves nothing: ask
  // the Auth API to turn the bearer token into a user, and refuse if it cannot.
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!bearer || bearer === Deno.env.get("SUPABASE_ANON_KEY")) {
    return json({ error: "Sign in to send email." }, 401);
  }
  const who = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${bearer}`,
      apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    },
  }).catch(() => null);
  if (!who || !who.ok) return json({ error: "Sign in to send email." }, 401);
  const user = await who.json().catch(() => ({}));
  if (!user?.email) return json({ error: "Sign in to send email." }, 401);

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Body must be JSON." }, 400);
  }

  // Recipients: accept a string or a list, and keep only what looks like an address.
  const to = ([] as unknown[])
    .concat(payload.to ?? payload.to_email ?? [])
    .map((v) => String(v ?? "").trim())
    .filter((v) => v.includes("@"));
  if (!to.length) return json({ error: "No recipient." }, 400);

  const subject = String(payload.subject ?? "").trim();
  if (!subject) return json({ error: "No subject." }, 400);

  const html = String(payload.html ?? payload.html_body ?? "");
  const text = String(payload.text ?? "");
  if (!html && !text) return json({ error: "No message body." }, 400);

  // Attachments arrive base64-encoded, as the browser read them.
  const rawAttachments = Array.isArray(payload.attachments) ? payload.attachments : [];
  const attachments = [];
  let totalBytes = 0;
  for (const a of rawAttachments) {
    const filename = String((a as Record<string, unknown>)?.filename ?? "").trim();
    const content = String((a as Record<string, unknown>)?.content ?? "");
    if (!filename || !content) {
      return json({ error: "Each attachment needs a filename and base64 content." }, 400);
    }
    // 3/4 of the base64 length is the decoded size, near enough to check a cap.
    totalBytes += Math.floor(content.length * 0.75);
    attachments.push({ filename, content });
  }
  // Most providers reject a message over ~25MB once encoded; stop earlier with
  // a message the user can act on rather than a provider error they cannot.
  if (totalBytes > 20 * 1024 * 1024) {
    return json({ error: "Attachments total more than 20MB. Send fewer at a time." }, 413);
  }

  // dry_run lets the portal (and a deploy check) exercise everything above
  // without sending anything or needing the provider key.
  if (payload.dry_run) {
    return json({
      dry_run: true,
      would_send: { to, subject, attachments: attachments.map((a) => a.filename) },
      provider_configured: Boolean(RESEND_KEY),
      from: FROM,
    });
  }

  if (!RESEND_KEY) {
    return json({
      error: "Email is not configured on this portal.",
      detail: "RESEND_API_KEY is not set on this function. Add it in Supabase " +
              "under Edge Functions -> Secrets, then try again.",
    }, 503);
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: FROM,
      to,
      subject,
      ...(html ? { html } : {}),
      ...(text ? { text } : {}),
      ...(attachments.length ? { attachments } : {}),
    }),
  }).catch((e) => {
    return new Response(JSON.stringify({ message: String(e) }), { status: 502 });
  });

  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    return json({
      error: "The email provider refused the message.",
      status: res.status,
      detail: (out as Record<string, unknown>)?.message ?? out,
    }, res.status === 502 ? 502 : 400);
  }
  return json({ sent: true, id: (out as Record<string, unknown>)?.id ?? null, to });
});
