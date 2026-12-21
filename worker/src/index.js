// Compass beta API: holds the Claude key, saves compasses, emails Ben.
// Routes: POST /api/guide  {task, data}  -> JSON from the guide
//         POST /api/send   {compass, ...} -> saves to D1, emails Ben
// Every request carries the tester's beta code in the X-Beta-Code header.

import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM, TASKS, DOMAINS, buildUserMessage } from "./prompts.js";

const MODEL = "claude-opus-5-5";
const DAILY_CALLS_PER_IP = 150; // a full compass is roughly 15-25 calls
const MAX_FIELD = 4000;

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
    const cors = {
      "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0] || "",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Beta-Code",
      Vary: "Origin",
    };
    const json = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "POST") return json({ error: "not_found" }, 404);
    if (!allowed.includes(origin)) return json({ error: "origin" }, 403);
    if (!env.BETA_CODE || req.headers.get("X-Beta-Code") !== env.BETA_CODE) return json({ error: "code" }, 401);

    let body;
    try {
      body = clip(await req.json());
    } catch {
      return json({ error: "bad_json" }, 400);
    }
    const path = new URL(req.url).pathname;
    try {
      if (path === "/api/guide") {
        if (!(await underLimit(env, req))) return json({ error: "limit" }, 429);
        return json(await guide(env, body.task, body.data || {}));
      }
      if (path === "/api/send") return json(await send(env, body));
      return json({ error: "not_found" }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: "server", detail: String(e?.message || e).slice(0, 200) }, 500);
    }
  },
};

// Trim every string so nobody can stuff huge payloads through the key.
function clip(v, depth = 0) {
  if (depth > 6) return null;
  if (typeof v === "string") return v.slice(0, MAX_FIELD);
  if (Array.isArray(v)) return v.slice(0, 12).map((x) => clip(x, depth + 1));
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v).slice(0, 40)) o[k] = clip(x, depth + 1);
    return o;
  }
  return v;
}

async function underLimit(env, req) {
  if (!env.DB) return true;
  const day = new Date().toISOString().slice(0, 10);
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  const row = await env.DB.prepare(
    "INSERT INTO usage (day, ip, calls) VALUES (?, ?, 1) ON CONFLICT(day, ip) DO UPDATE SET calls = calls + 1 RETURNING calls"
  ).bind(day, ip).first();
  return (row?.calls || 0) <= DAILY_CALLS_PER_IP;
}

async function guide(env, task, data) {
  const t = TASKS[task];
  if (!t) return { error: "task" };
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined }); // base URL only for local tests
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: t.max_tokens,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: t.effort, format: { type: "json_schema", schema: t.schema } },
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: buildUserMessage(task, data) }],
  });
  if (response.stop_reason === "refusal") return { error: "refusal" };
  if (response.stop_reason === "max_tokens") return { error: "too_long" };
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let out;
  try {
    out = JSON.parse(text);
  } catch {
    return { error: "parse" };
  }
  return tidy(task, out);
}

// Enforce the counts and shapes the prompt asks for.
function tidy(task, o) {
  const s = (x) => (typeof x === "string" ? x.trim() : "");
  const arr = (x, n) => (Array.isArray(x) ? x.map(s).filter(Boolean).slice(0, n) : []);
  const bearing = (b = {}) => ({
    phrase: s(b.phrase),
    meaning: s(b.meaning),
    domains: arr(b.domains, 2).filter((d) => DOMAINS.includes(d)),
    drawn_from: s(b.drawn_from),
  });
  const care = s(o.care);
  switch (task) {
    case "followup":
      return { followup: s(o.followup), care };
    case "propose":
    case "revise":
      return { bearings: (o.bearings || []).map(bearing).filter((b) => b.phrase).slice(0, 6), care };
    case "domain":
      return { bearing: bearing(o.bearing), care };
    case "purpose":
      return { options: arr(o.options, 3), care };
    case "page2":
      return { drift: arr(o.drift, 3), back: arr(o.back, 3), care };
  }
  return o;
}

async function send(env, b) {
  const email = String(b.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "email" };
  const c = b.compass || {};
  const bearings = (c.bearings || []).slice(0, 8);
  if (bearings.length < 1) return { error: "empty" };
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const compass = { purpose: c.purpose || "", bearings, version: 1, date: now };
  const answers = b.share_answers ? b.answers || {} : null;

  if (env.DB) {
    await env.DB.prepare(
      `INSERT INTO compasses (id, created_at, version, name, email, charity, consent_reply, consent_use, share_answers, purpose, compass_json, answers_json, feedback)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id, now, b.name || null, email, b.charity || null,
      b.consent_reply ? 1 : 0, b.consent_use ? 1 : 0, b.share_answers ? 1 : 0,
      compass.purpose, JSON.stringify(compass), answers ? JSON.stringify(answers) : null, b.feedback || null
    ).run();
  }

  let emailed = false, email_error = env.RESEND_API_KEY ? "" : "no RESEND_API_KEY";
  if (env.RESEND_API_KEY) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_FROM,
        to: [String(env.BEN_EMAIL || "").trim()],
        reply_to: b.consent_reply ? email : undefined,
        subject: `A compass from ${b.name || email}`,
        html: letter(b, compass, answers),
      }),
    });
    emailed = r.ok;
    if (!r.ok) { email_error = `resend ${r.status}: ${(await r.text()).slice(0, 300)}`; console.error(email_error); }
  }
  // The compass is saved either way; email_error only helps debug delivery to Ben.
  return { ok: true, id, emailed, email_error };
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function letter(b, compass, answers) {
  const yes = (v) => (v ? "yes" : "no");
  let h = `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#1a1816;max-width:640px">`;
  h += `<p><b>${esc(b.name || "A reader")}</b> &lt;${esc(b.email)}&gt;<br>`;
  h += `May you write back: ${yes(b.consent_reply)} · May you use it anonymously: ${yes(b.consent_use)}`;
  if (b.charity) h += `<br>Charity: ${esc(b.charity)}`;
  h += `</p><h2 style="font-weight:normal">${esc(compass.purpose || "(no purpose written)")}</h2><ol>`;
  for (const x of compass.bearings) {
    h += `<li><b>${esc(x.phrase)}</b> ${esc(x.meaning)}`;
    if (x.drift?.length) h += `<br><i>When I drift:</i> ${x.drift.map(esc).join(" · ")}`;
    if (x.back?.length) h += `<br><i>Back on course:</i> ${x.back.map(esc).join(" · ")}`;
    h += `</li>`;
  }
  h += `</ol>`;
  if (b.feedback) h += `<p><b>Beta feedback:</b> ${esc(b.feedback)}</p>`;
  if (answers) {
    h += `<hr><p><b>Their answers</b></p>`;
    for (const [k, a] of Object.entries(answers)) {
      if (!a?.text) continue;
      h += `<p><i>${esc(a.q || k)}</i><br>${esc(a.text)}`;
      if (a.followup_answer) h += `<br><i>${esc(a.followup)}</i><br>${esc(a.followup_answer)}`;
      h += `</p>`;
    }
  }
  return h + `</div>`;
}
