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
    const path = new URL(req.url).pathname;
    // A reader's private link is its own key; everything else needs the beta code.
    const viaLink = path.startsWith("/api/compass/");
    if (!viaLink && (!env.BETA_CODE || req.headers.get("X-Beta-Code") !== env.BETA_CODE)) return json({ error: "code" }, 401);

    let body, pdf = null;
    try {
      const raw = await req.json();
      // The compass PDF (made in the reader's browser) is the one field allowed to be large.
      if (typeof raw?.pdf === "string" && raw.pdf.length < 6_000_000 && /^JVBERi0/.test(raw.pdf)) pdf = raw.pdf;
      if (raw) delete raw.pdf;
      body = clip(raw);
    } catch {
      return json({ error: "bad_json" }, 400);
    }
    try {
      if (viaLink) {
        if (!(await underLimit(env, req))) return json({ error: "limit" }, 429);
        const row = await byToken(env, body.token);
        if (!row) return json({ error: "link" }, 404);
        if (path === "/api/compass/get") return json(openCompass(row));
        if (path === "/api/compass/save") return json(await saveCompass(env, row, body.compass));
        if (path === "/api/compass/send") return json(await sendRevision(env, row, body, pdf));
        return json({ error: "not_found" }, 404);
      }
      if (path === "/api/guide") {
        if (!(await underLimit(env, req))) return json({ error: "limit" }, 429);
        return json(await guide(env, body.task, body.data || {}));
      }
      if (path === "/api/send") return json(await send(env, body, pdf));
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
  const offers = (x, n) => {
    const seen = new Set();
    return (Array.isArray(x) ? x : [])
      .map((v) => ({ value: s(v?.value), why: s(v?.why) }))
      .filter((v) => v.value && !seen.has(v.value.toLowerCase()) && seen.add(v.value.toLowerCase()))
      .slice(0, n);
  };
  const care = s(o.care);
  switch (task) {
    case "followup":
      return { followup: s(o.followup), care };
    case "values":
      return { heard: s(o.heard), offers: offers(o.offers, 12), care };
    case "missed":
      return { reply: s(o.reply), offers: offers(o.offers, 3), care };
    case "mnemonic":
      return {
        options: (Array.isArray(o.options) ? o.options : [])
          .map((x) => ({ order: arr(x?.order, 5), mnemonic: s(x?.mnemonic) }))
          .filter((x) => x.mnemonic && x.order.length === 5)
          .slice(0, 3),
        care,
      };
    case "mission":
      return { options: arr(o.options, 2), care };
    case "pie":
      return { kind: o.kind === "question" ? "question" : "sentence", text: s(o.text), care };
    case "review":
      return { target: s(o.target), note: s(o.note), care };
  }
  return o;
}

async function send(env, b, pdf) {
  const email = String(b.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "email" };
  const now = new Date().toISOString();
  const compass = cleanCompass(b.compass, now);
  if (!compass) return { error: "empty" };
  const id = crypto.randomUUID();
  const token = newToken();
  const link = env.DB ? linkFor(env, token) : "";
  const answers = b.share_answers ? b.answers || {} : null;

  if (env.DB) {
    await env.DB.prepare(
      `INSERT INTO compasses (id, created_at, version, name, email, charity, consent_reply, consent_use, share_answers, purpose, compass_json, answers_json, feedback)
       VALUES (?, ?, 2, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id, now, b.name || null, email, b.charity || null,
      b.consent_reply ? 1 : 0, b.consent_use ? 1 : 0, b.share_answers ? 1 : 0,
      compass.mission, JSON.stringify(compass), answers ? JSON.stringify(answers) : null, b.feedback || null
    ).run();
    await env.DB.prepare("INSERT INTO links (token, compass_id, created_at) VALUES (?, ?, ?)").bind(token, id, now).run();
  }

  let emailed = false, email_error = env.RESEND_API_KEY ? "" : "no RESEND_API_KEY";
  let copied = false;
  if (env.RESEND_API_KEY) {
    const sendMail = (msg) =>
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(msg),
      });
    const r = await sendMail({
      from: env.MAIL_FROM,
      to: [String(env.BEN_EMAIL || "").trim()],
      reply_to: b.consent_reply ? email : undefined,
      subject: `A compass from ${b.name || email}`,
      html: letter(b, compass, answers, link),
      attachments: pdf ? [{ filename: `Compass - ${(b.name || email).replace(/[^\w @.-]/g, "")}.pdf`, content: pdf }] : undefined,
    });
    emailed = r.ok;
    if (!r.ok) { email_error = `resend ${r.status}: ${(await r.text()).slice(0, 300)}`; console.error(email_error); }

    // The reader's own copy. Needs bearfeldman.com verified in Resend; READER_FROM is set once it is.
    if (env.READER_FROM) {
      const c2 = await sendMail({
        from: env.READER_FROM,
        to: [email],
        reply_to: String(env.REPLY_TO || env.BEN_EMAIL || "").trim() || undefined,
        subject: "Your compass",
        html: readerCopy(b, compass, !!pdf, link),
        attachments: pdf ? [{ filename: "My Compass.pdf", content: pdf }] : undefined,
      });
      copied = c2.ok;
      if (!c2.ok) console.error("reader copy", c2.status, (await c2.text()).slice(0, 300));
    }
  }
  // The compass is saved either way; email_error only helps debug delivery to Ben.
  return { ok: true, id, link, emailed, copied, email_error };
}

// ---------- the reader's private link ----------
function cleanCompass(c, date) {
  c = c || {};
  const str = (x) => String(x ?? "").trim();
  const values = (Array.isArray(c.values) ? c.values : []).map(str).filter(Boolean).slice(0, 5);
  const pies = (Array.isArray(c.pies) ? c.pies : [])
    .map((p) => ({ domain: str(p?.domain), sentence: str(p?.sentence) }))
    .filter((p) => DOMAINS.includes(p.domain))
    .slice(0, 7);
  if (!str(c.mission) && !values.length) return null;
  return { mission: str(c.mission), values, mnemonic: str(c.mnemonic), pies, version: 2, date };
}
function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const linkFor = (env, token) => `${env.SITE_URL || "https://bearfeldman.com/compass.html"}#k=${token}`;
async function byToken(env, token) {
  if (!env.DB || typeof token !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  return env.DB.prepare(
    "SELECT c.id, c.name, c.email, c.consent_reply, c.compass_json, c.created_at, l.token FROM links l JOIN compasses c ON c.id = l.compass_id WHERE l.token = ?"
  ).bind(token).first();
}
function openCompass(row) {
  const compass = JSON.parse(row.compass_json);
  return { ok: true, name: row.name || "", compass, first_sent: row.created_at, saved_at: compass.date };
}
async function saveCompass(env, row, c) {
  const now = new Date().toISOString();
  const compass = cleanCompass(c, now);
  if (!compass) return { error: "empty" };
  const same = (x) => JSON.stringify({ ...x, date: "" });
  if (same(JSON.parse(row.compass_json)) === same(compass)) return { ok: true, saved_at: JSON.parse(row.compass_json).date, unchanged: true };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO revisions (compass_id, saved_at, compass_json) VALUES (?, ?, ?)").bind(row.id, now, row.compass_json),
    env.DB.prepare("UPDATE compasses SET compass_json = ?, purpose = ? WHERE id = ?").bind(JSON.stringify(compass), compass.mission, row.id),
  ]);
  return { ok: true, saved_at: now };
}
// The reader chooses to send Ben their revised compass. It is saved first.
async function sendRevision(env, row, b, pdf) {
  const saved = await saveCompass(env, row, b.compass);
  if (saved.error) return saved;
  if (!env.RESEND_API_KEY) return { ok: true, emailed: false, email_error: "no RESEND_API_KEY" };
  const compass = cleanCompass(b.compass, saved.saved_at);
  const name = row.name || row.email;
  const note = String(b.note || "").trim();
  let h = `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#1a1816;max-width:640px">`;
  h += `<p><b>${esc(row.name || "A reader")}</b> &lt;${esc(row.email)}&gt; sent a revised compass. First sent ${esc(row.created_at.slice(0, 10))}.</p>`;
  if (note) h += `<p><b>Their note:</b> ${esc(note)}</p>`;
  h += compassHtml(compass) + linkLine(linkFor(env, row.token), true) + `</div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [String(env.BEN_EMAIL || "").trim()],
      reply_to: row.consent_reply ? row.email : undefined,
      subject: `A revised compass from ${name}`,
      html: h,
      attachments: pdf ? [{ filename: `Compass - ${String(name).replace(/[^\w @.-]/g, "")} (revised).pdf`, content: pdf }] : undefined,
    }),
  });
  if (!r.ok) { const e = `resend ${r.status}: ${(await r.text()).slice(0, 300)}`; console.error(e); return { ok: true, saved_at: saved.saved_at, emailed: false, email_error: e }; }
  return { ok: true, saved_at: saved.saved_at, emailed: true };
}
function linkLine(link, forBen) {
  return forBen
    ? `<p style="font-size:14px;color:#5b544c">Their compass, as they keep it: <a href="${esc(link)}" style="color:#2f4a3b">${esc(link)}</a><br>The link is private to them. Don't share it.</p>`
    : `<p>Your compass lives here: <a href="${esc(link)}" style="color:#2f4a3b">open my compass</a>. Come back to it any time and change it. Anyone who has this link can open your compass, so keep it to yourself.</p>`;
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// One block of the compass as email HTML, shared by Ben's letter and the reader's copy.
function compassHtml(compass) {
  let h = `<p style="font-size:13px;letter-spacing:.12em;color:#5b544c;margin:0">MY COMPASS · FIRST DRAFT</p>`;
  h += `<h2 style="font-weight:normal;font-style:italic;margin:6px 0 10px">${esc(compass.mission || "(no mission written)")}</h2>`;
  if (compass.values.length) h += `<p style="margin:0 0 4px"><b>${compass.values.map(esc).join(" · ")}</b></p>`;
  if (compass.mnemonic) h += `<p style="margin:0 0 18px;color:#5b544c"><i>${esc(compass.mnemonic)}</i></p>`;
  for (const p of compass.pies) {
    h += `<p style="margin:0 0 12px"><span style="font-size:13px;letter-spacing:.1em;color:#5b544c">${esc(p.domain.toUpperCase())}</span><br>${esc(p.sentence || "(left blank)")}</p>`;
  }
  return h;
}

function letter(b, compass, answers, link) {
  const yes = (v) => (v ? "yes" : "no");
  let h = `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#1a1816;max-width:640px">`;
  h += `<p><b>${esc(b.name || "A reader")}</b> &lt;${esc(b.email)}&gt;<br>`;
  h += `May you write back: ${yes(b.consent_reply)} · May you use it anonymously: ${yes(b.consent_use)}`;
  if (b.charity) h += `<br>Charity: ${esc(b.charity)}`;
  h += `</p>` + compassHtml(compass);
  if (link) h += linkLine(link, true);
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

// The reader's copy: a short note (draft wording for Ben to rewrite) and the compass as text.
function readerCopy(b, compass, hasPdf, link) {
  const first = String(b.name || "").trim().split(/\s+/)[0];
  let h = `<div style="font-family:Georgia,serif;font-size:17px;line-height:1.55;color:#1a1816;max-width:620px">`;
  h += `<p>${first ? esc(first) + "," : "Hi,"}</p>`;
  h += `<p>Here is your compass.${hasPdf ? " The PDF is attached." : ""} It is a first draft, the start of the work, not the end of it.</p>`;
  h += `<p>Print it. Put it somewhere you will see it. Live with it for a few weeks. When a line feels off, that is the compass working. Change it.</p>`;
  if (link) h += linkLine(link, false);
  h += b.consent_reply ? `<p>I read every one. I will write back.</p>` : `<p>Thank you for sending it. I read every one.</p>`;
  h += `<p>Ben</p><hr style="border:0;border-top:1px solid #cfc3b3;margin:28px 0">`;
  h += compassHtml(compass);
  h += `<p style="font-size:14px;color:#5b544c;font-style:italic">You do not graduate from it. You return to it.<br><a href="https://bearfeldman.com/compass.html" style="color:#2f4a3b">bearfeldman.com</a></p>`;
  return h + `</div>`;
}
