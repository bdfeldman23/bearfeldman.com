// Compass builder beta, script v2. One sitting, a first draft:
// stories -> five values -> mnemonic -> mission -> seven slices -> review -> send to Ben.
// The guide's prompts live on the server (worker/). This page only sends the reader's words.
(() => {
"use strict";

// The worker (worker/). Add ?preview to the page address for placeholder replies without the server.
const API_BASE = location.hostname === "localhost" ? (localStorage.getItem("bf-api") || "") : "https://compass-beta-api.bdfeldman23.workers.dev";

const KEY = "bf-compass-beta-v2";
const CODE_KEY = "bf-beta-code";
const LINK_KEY = "bf-compass-link";
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const params = new URLSearchParams(location.search);
if (params.get("code")) { try { localStorage.setItem(CODE_KEY, params.get("code")); } catch {} history.replaceState(null, "", location.pathname + (params.has("preview") ? "?preview" : "")); }
const CODE = (() => { try { return localStorage.getItem(CODE_KEY) || ""; } catch { return ""; } })();
const PREVIEW = !API_BASE || params.has("preview");

// ---------- the book ----------
const DOMAINS = {
  Purpose:      { title: "Find Your Mountain",     stand: "Choose your mountain. No one is coming to assign one to you." },
  Integrity:    { title: "Stand Upright",          stand: "Define your values. Do not let the room define them." },
  Vitality:     { title: "Move the Bear",          stand: "Move the bear. Don’t wait. Aliveness lives on the uphill." },
  Connection:   { title: "Tend the Campfire",      stand: "Show up. Stay connected. Do the small things." },
  Contribution: { title: "Leave the Woods Better", stand: "Someone gave you a shot. Do the same." },
  Resilience:   { title: "Weather the Winter",     stand: "Winter strips away illusion. Stay present. Build on what remains." },
  Joy:          { title: "Roll in the Grass",      stand: "Stay playful. Life fills up with chaos. Choose joy anyway." },
};
const DOMAIN_ORDER = Object.keys(DOMAINS);

// The large list behind the guide's offers (same list the server uses).
const VALUES = [
  "Acceptance", "Accountability", "Adventure", "Authenticity", "Balance", "Belonging", "Boldness", "Bravery", "Calm", "Candor",
  "Care", "Challenge", "Clarity", "Commitment", "Community", "Compassion", "Connection", "Courage", "Craft", "Creativity",
  "Curiosity", "Dependability", "Determination", "Devotion", "Dignity", "Discipline", "Discovery", "Empathy", "Encouragement", "Energy",
  "Enthusiasm", "Excellence", "Exploration", "Fairness", "Faith", "Family", "Freedom", "Friendship", "Fun", "Generosity",
  "Gentleness", "Genuineness", "Gratitude", "Growth", "Harmony", "Health", "Honesty", "Hope", "Hospitality", "Humility",
  "Humor", "Imagination", "Independence", "Initiative", "Integrity", "Intention", "Joy", "Justice", "Kindness", "Leadership",
  "Learning", "Love", "Loyalty", "Mastery", "Mentorship", "Mindfulness", "Nature", "Openness", "Optimism", "Patience",
  "Peace", "Perseverance", "Play", "Playfulness", "Presence", "Purpose", "Resilience", "Resourcefulness", "Respect", "Responsibility",
  "Risk", "Self-respect", "Service", "Simplicity", "Spirit", "Stewardship", "Strength", "Teamwork", "Tenacity", "Thoughtfulness",
  "Tradition", "Trust", "Truth", "Understanding", "Vitality", "Warmth", "Wisdom", "Wonder", "Zest",
];

// Script v2. Stories first (part 1), then the two mission questions (part 3). Ben's scenes show only when a reader asks.
const QS = [
  { key: "alive", q: "Tell me about a time you felt most alive.",
    hint: "Where were you? What were you doing? What did it feel like?",
    ben: ["I started a recycling company for bars and restaurants in Washington, D.C.", "By any financial measure, it was an epic failure.", "And it was the most alive I had felt in years.", "I set up in the basement of the 1920s mill house I shared with friends. Folding chair. Cinder block walls. I spent the first two days painting the walls."] },
  { key: "hollow", q: "Tell me about a decision that left you hollow. What did you trade away?",
    hint: "Big or small. What did you choose, and what did it cost you?",
    ben: ["I told John that Josh and I had met the Prince of Monaco.", "We didn’t.", "When John asked about it, Josh looked confused. Then I watched him put it together. And in that moment, I felt myself shrink.", "I tried to make myself bigger on the outside and ended up feeling smaller on the inside."] },
  { key: "cost", q: "What have you kept doing even when it cost you money, status or approval?",
    hint: "The thing you keep choosing anyway.",
    ben: ["I had spent my whole life climbing, but no one had ever asked whether I liked the terrain.", "I quit.", "I could not make one more of those phone calls.", "No job. No real plan."] },
  { key: "anger", q: "What makes you angrier than it seems to make other people?",
    hint: "What gets under your skin when others shrug?",
    ben: ["Bad, selfish leadership."], benNote: "Ben’s answer when he tried this question." },
  { key: "feel", q: "What do you hope people feel after they’ve spent time with you?",
    hint: "Think of the people you spend the most time with.",
    ben: ["Tamika, one of my mentees, telling me she had a strange feeling she hadn’t recognized in a while.", "It was happiness."] },
  { key: "working", q: "What do you want to be truer of you than it is today?",
    hint: "The part of you that still takes work.",
    ben: ["Some of these come naturally. Playful — that one I’ve never had to work at. Responsible — I’ll put that one up against anyone.", "But compassion? That one takes work for me."] },
  { key: "tuesday", q: "Walk me through your best ordinary Tuesday, from waking up to going to bed.",
    hint: "Not a vacation. A real Tuesday that leaves you full.",
    ben: ["It was Tuesday morning. Ten o’clock. Normal people were working.", "And I was in the woods cutting branches with a couple of old geezers.", "Home at five. Dinner and broccoli complaints at six. Harry Potter with both kids squeezed in beside me at eight. And Pam at ten, reminding me I’m still me."] },
  { key: "genius", q: "What is your genius? Something you love to do and are really good at.",
    hint: "Not your job title. The thing you do that comes alive in your hands." },
  { key: "missing", q: "What would be missing if you stopped?",
    hint: "From the people around you. From your corner of the world." },
];
const STORIES = 7; // QS[0..6] are part 1; QS[7..8] lead into the mission

const TRAIL = [["Your stories", (s) => s.step === "q" && s.qi < STORIES], ["Your values", (s) => ["values", "missed", "mnemonic"].includes(s.step)],
  ["Your mission", (s) => (s.step === "q" && s.qi >= STORIES) || s.step === "mission"], ["Your seven", (s) => s.step === "pie"], ["Your compass", (s) => ["review", "sent"].includes(s.step)]];

// ---------- state ----------
const freshSend = () => ({ name: "", email: "", charity: "", consent_reply: true, consent_use: false, share_answers: false, feedback: "" });
const fresh = () => ({ step: "intro", qi: 0, answers: {}, heard: "", offers: [], values: [], missed: "", missedReply: null, mnemonics: [], avoid: [], mnemonic: "",
  missionOptions: [], missionPrev: [], mission: "", pi: 0, pies: {}, reviewNote: null, send: freshSend() });
let S = fresh();
try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.step) S = Object.assign(fresh(), s); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const cur = () => ({ mission: S.mission, values: S.values, mnemonic: S.mnemonic, pies: piesList() });
const piesList = () => DOMAIN_ORDER.map((d) => ({ domain: d, sentence: (S.pies[d]?.sentence || "").trim() }));

// ---------- talking to the guide ----------
let busy = false;
async function ask(task, data) {
  if (PREVIEW) { await new Promise((r) => setTimeout(r, 700)); return mock(task, data); }
  const r = await fetch(API_BASE + "/api/guide", { method: "POST", headers: { "Content-Type": "application/json", "X-Beta-Code": CODE }, body: JSON.stringify({ task, data }) });
  const j = await r.json().catch(() => ({ error: "network" }));
  if (!r.ok || j.error) throw new Error(j.error || "network");
  return j;
}
const answersFor = () => Object.fromEntries(QS.map((x) => [x.key, { ...(S.answers[x.key] || {}), q: x.q }]));

function errText(e) {
  const m = String(e?.message || e);
  if (m === "code") return "This beta needs the link Ben sent you. Open it again from his email.";
  if (m === "limit") return "That’s a lot of back-and-forth for one day. Try again tomorrow, or write to Ben.";
  return "The guide didn’t answer. Check your connection and try again.";
}

// ---------- rendering ----------
const app = $("#app");
function trail() {
  const idx = TRAIL.findIndex(([, on]) => on(S));
  $("#trail").innerHTML = S.step === "intro" ? "" : TRAIL.map(([t], i) => `<span class="${i === idx ? "on" : i < idx ? "done" : ""}">${t}</span>`).join("");
}
function show(html, wide = false) {
  app.classList.toggle("wide", wide);
  app.oninput = app.onclick = null;
  app.innerHTML = html;
  trail();
  save();
  const f = app.querySelector("[autofocus]");
  if (f) f.focus({ preventScroll: true });
}
const thinking = (msg) => `<div class="thinking"><img class="art" src="assets/rose.webp" alt=""><span>${esc(msg)}</span></div>`;
const care = (t) => (t ? `<p class="care">${esc(t)}</p>` : "");
function go(step) { S.step = step; window.scrollTo({ top: 0, behavior: "smooth" }); render(); }
// A guide call that shows a retry when it fails.
async function load(fn, onFail) {
  if (busy) return; busy = true;
  try { await fn(); busy = false; render(); }
  catch (e) {
    busy = false; console.error(e);
    const m = $("#msg"); if (!m) return;
    m.innerHTML = `<p class="err">${esc(errText(e))}</p><div class="row"><button class="btn" id="retry">Try again</button>${onFail ? `<button class="link" id="nofail">${esc(onFail[0])}</button>` : ""}</div>`;
    $("#retry").onclick = render;
    if (onFail) $("#nofail").onclick = onFail[1];
  }
}

function render() {
  ({ intro, q: question, values, missed, mnemonic, mission, pie, review, sent }[S.step] || intro)();
}

// ---------- intro (first-draft framing: Claude's draft wording for Ben to rewrite) ----------
function intro() {
  const started = Object.keys(S.answers).length > 0;
  show(`<div class="center">
    <img class="art ink hero-art" src="assets/wheel.jpg" alt="The Bear Essentials compass wheel">
    <p class="kicker">Beta · for early readers</p>
    <h1>Start your compass</h1>
    <p class="lead">This is a first draft. It takes about 30 minutes to start, and much longer to get right.</p>
    <p>Seven questions about your life come first. From your stories, a guide offers words for your five core values. Then you write your mission, and one sentence for each of the seven parts of the compass in the book. The guide drafts. You decide.</p>
    <p>When you finish, you’ll have one page. Live with it. Notice what’s off. Change it. That’s how a compass gets right.</p>
    <p class="meta">The guide is an AI. It suggests. You decide. I read every compass you send me. — Ben</p>
    ${!PREVIEW && !CODE ? `<p class="care">The compass builder is in early testing. If Ben sent you a link, open it from his email to begin.</p>` : `<div class="row" style="justify-content:center">
      <button class="btn solid" id="go">${started ? "Pick up where you left off" : "Begin"}</button>
      ${started ? `<button class="link" id="restart">Start over</button>` : ""}
    </div>`}
  </div>`);
  if (!$("#go")) return;
  $("#go").onclick = () => go(started ? (S.step === "intro" ? "q" : S.step) : "q");
  const r = $("#restart"); if (r) r.onclick = restart;
}
function restart() {
  if (!confirmTwice($("#restart"), "Tap again to erase your answers")) return;
  S = fresh(); save(); render();
}
function confirmTwice(btn, msg) {
  if (btn.dataset.arm === "1") return true;
  btn.dataset.arm = "1"; const old = btn.textContent; btn.textContent = msg;
  setTimeout(() => { btn.dataset.arm = ""; btn.textContent = old; }, 4000);
  return false;
}

// ---------- questions (stories, then genius and missing) ----------
function question() {
  const Q = QS[S.qi], a = S.answers[Q.key] || (S.answers[Q.key] = {});
  const stage = a.followup && a.text ? "follow" : "answer";
  const kicker = S.qi < STORIES ? `Your stories · question ${S.qi + 1} of ${STORIES}` : `Your mission · question ${S.qi - STORIES + 1} of ${QS.length - STORIES}`;
  show(`<p class="kicker">${kicker}</p>
    ${S.qi === STORIES && stage === "answer" ? `<p class="lead">Your values are set. Now the line at the very center: your mission, the thread through your whole life. Two questions first.</p>` : ""}
    <h1 class="q">${esc(Q.q)}</h1>
    ${stage === "answer" ? `
      <textarea id="ans" placeholder="${esc(Q.hint)}" autofocus>${esc(a.text || "")}</textarea>
      ${Q.ben ? `<button class="link" id="stuck">Stuck? See Ben’s</button><div id="scene"></div>` : ""}
      <div id="msg"></div>
      <div class="row">
        <button class="link" id="back">Back</button><span class="spacer"></span>
        <button class="link" id="skip">Skip this one</button>
        <button class="btn solid" id="next">Next</button>
      </div>` : `
      <div class="scene" style="font-style:normal;font-family:'EB Garamond',serif;font-size:17px">${esc(a.text)}</div>
      ${care(a.care)}
      <p class="sub-q">${esc(a.followup)}</p>
      <textarea id="fu" class="short" placeholder="A sentence or two is plenty." autofocus>${esc(a.followup_answer || "")}</textarea>
      <div class="row">
        <button class="link" id="edit">Change my answer</button><span class="spacer"></span>
        <button class="link" id="skipfu">Skip</button>
        <button class="btn solid" id="nextfu">Next</button>
      </div>`}`);

  const advance = () => {
    if (S.qi === STORIES - 1) return go("values");
    if (S.qi === QS.length - 1) return go("mission");
    S.qi++; go("q");
  };
  if (stage === "answer") {
    const st = $("#stuck");
    if (st) st.onclick = () => {
      $("#scene").innerHTML = `<div class="scene">${Q.ben.map((p) => `<p>${esc(p)}</p>`).join("")}<div class="who">${esc(Q.benNote || "From The Bear Essentials")}</div></div>`;
      st.remove();
    };
    $("#back").onclick = () => { if (S.qi === 0) go("intro"); else if (S.qi === STORIES) go("mnemonic"); else { S.qi--; go("q"); } };
    $("#skip").onclick = () => { a.text = ""; a.followup = ""; a.asked = false; advance(); };
    $("#next").onclick = async () => {
      const text = $("#ans").value.trim();
      if (!text) { $("#msg").innerHTML = `<p class="err">Write a little, or skip this one.</p>`; return; }
      if (busy) return;
      const changed = text !== a.text;
      a.text = text; save();
      if (!changed && a.asked) return advance();
      busy = true; $("#next").disabled = true;
      $("#msg").innerHTML = thinking("Reading what you wrote…");
      try {
        const earlier = Object.fromEntries(QS.slice(0, S.qi).map((x) => [x.key, S.answers[x.key] || {}]));
        const r = await ask("followup", { key: Q.key, text, earlier });
        a.asked = true; a.followup = r.followup || ""; a.followup_answer = ""; a.care = r.care || "";
        busy = false;
        if (a.followup) render(); else advance();
      } catch (e) {
        busy = false; $("#next").disabled = false;
        $("#msg").innerHTML = `<p class="err">${esc(errText(e))}</p><button class="link" id="nofu">Keep going without the guide’s follow-up</button>`;
        $("#nofu").onclick = advance;
      }
    };
  } else {
    $("#edit").onclick = () => { a.followup = ""; a.asked = false; render(); };
    $("#skipfu").onclick = () => { a.followup_answer = ""; advance(); };
    $("#nextfu").onclick = () => { a.followup_answer = $("#fu").value.trim(); advance(); };
  }
}

// ---------- values: the guide offers about ten words; the reader picks five ----------
function chip(v, on, extra = "") { return `<button class="chip${on ? " on" : ""}" data-v="${esc(v)}" ${extra}>${esc(v)}</button>`; }
function pickValue(v) {
  const i = S.values.findIndex((x) => norm(x) === norm(v));
  if (i >= 0) { S.values.splice(i, 1); return ""; }
  if (S.values.length >= 5) return "You have five. Tap one of your five to let it go first.";
  S.values.push(v); return "";
}
function values() {
  if (!S.offers.length) {
    show(`<p class="kicker">Your values</p><h1>Reading your stories</h1>${thinking("The guide is looking for what keeps showing up. This takes a few seconds.")}<div id="msg"></div>`);
    load(async () => {
      const r = await ask("values", { answers: answersFor() });
      S.heard = r.heard || ""; S.offers = r.offers || []; S.valuesCare = r.care || "";
    }, ["Pick from the full list instead", () => { S.offers = [{ value: "", why: "" }]; render(); }]);
    return;
  }
  const offers = S.offers.filter((o) => o.value);
  const extra = S.values.filter((v) => !offers.some((o) => norm(o.value) === norm(v)));
  show(`<p class="kicker">Your values</p>
    <h1>Pick your five</h1>
    ${S.heard ? `<p class="lead">${esc(S.heard)}</p>` : ""}
    ${care(S.valuesCare)}
    ${offers.length ? `<p class="meta">From what you told me, these seem to ring true for you. Tap the five that feel most like you. It’s fine to pick ones I didn’t offer.</p>` : `<p class="meta">Tap the five that feel most like you.</p>`}
    <div class="offers" id="offers">${offers.map((o) => `<button class="offer${S.values.some((v) => norm(v) === norm(o.value)) ? " on" : ""}" data-v="${esc(o.value)}"><b>${esc(o.value)}</b><span>${esc(o.why)}</span></button>`).join("")}</div>
    ${extra.length ? `<p class="meta" style="margin-top:14px">Also picked:</p><div class="chips" id="extra">${extra.map((v) => chip(v, true)).join("")}</div>` : ""}
    <div class="row"><button class="link" id="full">${offers.length ? "See the full list" : "Hide the full list"}</button></div>
    <div class="chips" id="list" ${offers.length ? "hidden" : ""}>${VALUES.map((v) => chip(v, S.values.some((x) => norm(x) === norm(v)))).join("")}</div>
    <label class="f" for="own">Or type your own</label>
    <div class="row" style="margin-top:0"><input type="text" id="own" maxlength="30" placeholder="A word that’s missing" style="flex:1"><button class="btn" id="addown">Add</button></div>
    <p class="count" id="count"></p><p class="need" id="need"></p>
    <div class="row"><button class="link" id="back">Back to the questions</button><span class="spacer"></span><button class="btn solid" id="next">Next</button></div>`, true);
  const count = () => { $("#count").textContent = `${S.values.length} of 5 picked${S.values.length ? ": " + S.values.join(", ") : ""}`; };
  count();
  app.onclick = (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    $("#need").textContent = pickValue(b.dataset.v); save();
    app.querySelectorAll(`[data-v]`).forEach((el) => el.classList.toggle("on", S.values.some((v) => norm(v) === norm(el.dataset.v))));
    count();
  };
  $("#full").onclick = () => { const l = $("#list"); l.hidden = !l.hidden; $("#full").textContent = l.hidden ? "See the full list" : "Hide the full list"; };
  $("#addown").onclick = () => {
    const v = $("#own").value.trim().replace(/^\w/, (c) => c.toUpperCase()); if (!v) return;
    if (S.values.some((x) => norm(x) === norm(v))) { $("#own").value = ""; return; }
    const w = pickValue(v); $("#need").textContent = w; if (!w) { save(); render(); }
  };
  $("#own").onkeydown = (e) => { if (e.key === "Enter") $("#addown").click(); };
  $("#back").onclick = () => { S.qi = STORIES - 1; go("q"); };
  $("#next").onclick = () => {
    if (S.values.length !== 5) { $("#need").textContent = `Pick five. You have ${S.values.length}.`; $("#need").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    S.missedReply = null; S.mnemonics = []; go("missed");
  };
}

// ---------- "What did I miss about you?" on its own ----------
function missed() {
  const R = S.missedReply;
  show(`<p class="kicker">Your values</p>
    <h1 class="q">What did I miss about you?</h1>
    <p class="lead">Maybe something that comes so naturally you forgot to mention it.</p>
    <div class="chips">${S.values.map((v) => `<span class="chip on static">${esc(v)}</span>`).join("")}</div>
    <textarea id="m" class="short" placeholder="Optional. Anything true about you that isn’t here yet." ${R ? "" : "autofocus"}>${esc(S.missed)}</textarea>
    <div id="msg"></div>
    ${R ? `${care(R.care)}<p class="sub-q">${esc(R.reply)}</p>
      ${R.offers?.length ? `<p class="meta">If one of these belongs in your five, tap it, then tap the value it replaces.</p>
      <div class="offers" id="new">${R.offers.map((o) => `<button class="offer${S.values.includes(o.value) ? " on" : ""}" data-n="${esc(o.value)}"><b>${esc(o.value)}</b><span>${esc(o.why)}</span></button>`).join("")}</div>
      <div class="chips" id="five">${S.values.map((v) => `<button class="chip on" data-o="${esc(v)}">${esc(v)}</button>`).join("")}</div><p class="need" id="need"></p>` : ""}` : ""}
    <div class="row"><button class="link" id="back">Back</button><span class="spacer"></span>
      <button class="btn${R ? "" : " solid"}" id="tell">${R ? "Tell the guide again" : "Tell the guide"}</button>
      <button class="btn${R ? " solid" : ""}" id="next">${R ? "Next" : "Nothing missing. Next"}</button></div>`, true);
  let swapIn = null;
  $("#back").onclick = () => go("values");
  $("#next").onclick = () => { S.missed = $("#m").value.trim(); S.mnemonics = []; go("mnemonic"); };
  $("#tell").onclick = async () => {
    const text = $("#m").value.trim();
    if (!text) { $("#msg").innerHTML = `<p class="err">Write a little first, or press Next.</p>`; return; }
    if (busy) return; busy = true; S.missed = text; save();
    $("#msg").innerHTML = thinking("Taking that in…");
    try { const r = await ask("missed", { answers: answersFor(), values: S.values, missed: text }); S.missedReply = r; busy = false; render(); }
    catch (e) { busy = false; $("#msg").innerHTML = `<p class="err">${esc(errText(e))}</p>`; }
  };
  const nw = $("#new"); if (!nw) return;
  nw.onclick = (e) => {
    const b = e.target.closest("[data-n]"); if (!b || S.values.includes(b.dataset.n)) return;
    swapIn = b.dataset.n; nw.querySelectorAll("[data-n]").forEach((x) => x.classList.toggle("pick", x === b));
    $("#need").textContent = `Now tap the value ${swapIn} replaces.`;
  };
  $("#five").onclick = (e) => {
    const b = e.target.closest("[data-o]"); if (!b || !swapIn) return;
    S.values[S.values.indexOf(b.dataset.o)] = swapIn; S.mnemonics = []; save(); render();
  };
}

// ---------- mnemonic ----------
function mnemonic() {
  if (!S.mnemonics.length) {
    show(`<p class="kicker">Your values</p><h1>Something to remember them by</h1>${thinking("Playing with the letters…")}<div id="msg"></div>`);
    load(async () => {
      const r = await ask("mnemonic", { values: S.values, avoid: S.avoid });
      S.mnemonics = r.options || [];
      if (!S.mnemonics.length) S.mnemonics = [{ order: S.values.slice(), mnemonic: "" }];
    }, ["Skip the mnemonic", () => { S.mnemonics = [{ order: S.values.slice(), mnemonic: "" }]; render(); }]);
    return;
  }
  show(`<p class="kicker">Your values</p>
    <h1>Something to remember them by</h1>
    <p class="lead">Five values are easier to carry with a hook. Tap one, change it, or write your own.</p>
    <div class="options">${S.mnemonics.filter((m) => m.mnemonic).map((m, i) => `<button class="option${norm(m.mnemonic) === norm(S.mnemonic) ? " on" : ""}" data-i="${i}">${esc(m.mnemonic)}<span class="ord">${esc(m.order.join(" · "))}</span></button>`).join("")}</div>
    <label class="f" for="mn">Your mnemonic</label>
    <input type="text" id="mn" maxlength="80" value="${esc(S.mnemonic)}" placeholder="Optional">
    <p class="count">${esc(S.values.join(" · "))}</p>
    <p class="need" id="need"></p>
    <div id="msg"></div>
    <div class="row"><button class="link" id="back">Back</button><button class="link" id="more">Show me others</button><span class="spacer"></span><button class="btn solid" id="next">Next</button></div>`);
  const mn = $("#mn");
  mn.oninput = () => { S.mnemonic = mn.value; save(); };
  app.onclick = (e) => {
    const b = e.target.closest(".option"); if (!b) return;
    const m = S.mnemonics.filter((x) => x.mnemonic)[b.dataset.i];
    // The values stay the same; only the order follows the mnemonic.
    if (m.order.length === 5 && m.order.every((v) => S.values.includes(v))) S.values = m.order.slice();
    S.mnemonic = m.mnemonic; save(); render();
  };
  $("#more").onclick = () => { S.avoid = [...S.avoid, ...S.mnemonics.map((m) => m.mnemonic).filter(Boolean)].slice(-9); S.mnemonics = []; render(); };
  $("#back").onclick = () => go("missed");
  // Never move on with an empty mnemonic by accident: ask once, then let them go without one.
  $("#next").onclick = (e) => {
    S.mnemonic = mn.value.trim();
    if (!S.mnemonic && e.currentTarget.dataset.arm !== "1") {
      e.currentTarget.dataset.arm = "1";
      $("#need").textContent = "You haven’t chosen one yet. Tap one above or write your own. Or press Next again to go on without one.";
      return;
    }
    save(); S.qi = STORIES; go("q");
  };
}

// ---------- mission ----------
function mission() {
  show(`<p class="kicker">Your mission</p>
    <h1>To ____ so that ____</h1>
    <p class="lead">The line at the center of your compass. Not a job. The thread through your whole life.</p>
    <div id="opts">${S.missionOptions.length ? "" : thinking("The guide is drafting two versions from everything you told it…")}</div>
    <div id="msg"></div>
    <label class="f" for="mi">Your mission, in your words</label>
    <textarea id="mi" class="short" maxlength="200" placeholder="To … so that …">${esc(S.mission)}</textarea>
    <p class="need" id="need"></p>
    <div class="row"><button class="link" id="back">Back</button><button class="link" id="more">Try two more</button><span class="spacer"></span><button class="btn solid" id="next">Next</button></div>`);
  const mi = $("#mi");
  mi.oninput = () => { S.mission = mi.value; save(); };
  $("#back").onclick = () => { S.qi = QS.length - 1; go("q"); };
  $("#next").onclick = () => {
    if (!mi.value.trim()) { $("#need").textContent = "Write your mission, even a rough one. You can change it later."; mi.focus(); return; }
    S.mission = mi.value.trim(); S.pi = 0; go("pie");
  };
  $("#more").onclick = () => { if (busy) return; S.missionPrev = [...S.missionPrev, ...S.missionOptions].slice(-6); S.missionOptions = []; render(); };
  const draw = () => {
    $("#opts").innerHTML = `<p class="meta" style="margin-top:20px">Two starting points. Tap the closest, then make it yours.</p><div class="options">${S.missionOptions.map((o, i) => `<button class="option" data-i="${i}">${esc(o)}</button>`).join("")}</div>`;
    $("#opts").onclick = (e) => { const b = e.target.closest(".option"); if (!b) return; mi.value = S.missionOptions[b.dataset.i]; S.mission = mi.value; save(); mi.focus(); };
  };
  if (S.missionOptions.length) return draw();
  if (busy) return; busy = true;
  ask("mission", { answers: answersFor(), values: S.values, previous: S.missionPrev })
    .then((r) => { busy = false; S.missionOptions = r.options || []; save(); if (S.step === "mission") draw(); })
    .catch((e) => { busy = false; if (S.step === "mission") $("#opts").innerHTML = `<p class="err">${esc(errText(e))} You can still write your own below.</p>`; });
}

// ---------- the seven slices, one at a time ----------
function pie() {
  if (S.pi >= DOMAIN_ORDER.length) { S.reviewNote = null; return go("review"); }
  const d = DOMAIN_ORDER[S.pi], D = DOMAINS[d], p = S.pies[d] || (S.pies[d] = {});
  const head = `<p class="kicker">Your seven · ${S.pi + 1} of 7</p>
    <div class="nudge"><img class="art ink" src="assets/c_${d.toLowerCase()}.jpg" alt="Ben’s ${esc(d)} slice from the book">
    <div><h1 style="margin-bottom:6px">${esc(d)}</h1><p class="kicker">${esc(D.title)}</p><p class="lead" style="font-style:italic">${esc(D.stand)}</p></div></div>`;
  const others = () => piesList().filter((x) => x.domain !== d && x.sentence);
  const draft = (extra = {}) => ask("pie", { answers: answersFor(), values: S.values, mission: S.mission, pies: others(), domain: d, question: p.question, answer: p.answer, ...extra });

  if (!p.draft && p.kind !== "question") {
    show(`${head}${thinking("Drafting a sentence from what you told me…")}<div id="msg"></div>`, true);
    load(async () => { const r = await draft(); p.kind = r.kind; if (r.kind === "question") p.question = r.text; else p.draft = p.sentence = r.text; p.care = r.care || ""; },
      ["Write this one myself", () => { p.draft = " "; p.sentence = ""; render(); }]);
    return;
  }
  if (p.kind === "question" && !p.draft) {
    show(`${head}<p class="meta">You haven’t said much about this one yet. One question first.</p>
      <p class="sub-q">${esc(p.question)}</p>
      <textarea id="an" class="short" autofocus placeholder="A sentence or two is plenty.">${esc(p.answer || "")}</textarea>
      <div id="msg"></div>
      <div class="row"><button class="link" id="back">Back</button><span class="spacer"></span><button class="link" id="self">Write it myself</button><button class="btn solid" id="go">Draft it</button></div>`, true);
    $("#back").onclick = back;
    $("#self").onclick = () => { p.draft = " "; p.sentence = ""; render(); };
    $("#go").onclick = () => {
      const t = $("#an").value.trim(); if (!t) { $("#msg").innerHTML = `<p class="err">Write a little, or write the sentence yourself.</p>`; return; }
      p.answer = t; save(); $("#msg").innerHTML = thinking("Drafting…");
      load(async () => { const r = await draft(); p.kind = "sentence"; p.draft = p.sentence = r.text; p.care = r.care || ""; });
    };
    return;
  }
  show(`${head}
    ${care(p.care)}
    <label class="f" for="se">${p.draft.trim() ? "A first draft. Does it feel right?" : "Your sentence"}</label>
    <textarea id="se" class="short" maxlength="220" placeholder="One sentence. How you live your values here.">${esc(p.sentence || "")}</textarea>
    <p class="meta">Edit it right here, or ask for another draft.</p>
    <div class="quick">
      <button class="btn solid" id="ok">Feels right</button>
      <button class="btn" id="tweak">Change it</button>
      <button class="btn" id="notme">Not me</button>
    </div>
    <div id="tw" hidden><label class="f" for="fb">What would you change?</label><textarea id="fb" class="short" placeholder="e.g. Shorter. Less about work."></textarea>
      <div class="row"><button class="btn solid" id="redo">Redraft it</button></div></div>
    <div id="msg"></div>
    <div class="row"><button class="link" id="back">Back</button><span class="spacer"></span><button class="link" id="blank">Leave it blank for now</button></div>`, true);
  const se = $("#se");
  se.oninput = () => { p.sentence = se.value; save(); };
  const redraft = (feedback) => {
    p.sentence = se.value; save(); $("#msg").innerHTML = thinking("Redrafting…");
    load(async () => { const r = await draft({ previous: p.sentence || p.draft, feedback }); if (r.kind === "question") { p.kind = "question"; p.question = r.text; p.draft = ""; } else { p.draft = p.sentence = r.text; } p.care = r.care || ""; });
  };
  $("#ok").onclick = () => { if (!se.value.trim()) { $("#msg").innerHTML = `<p class="err">Write a sentence, or leave it blank for now.</p>`; return; } p.sentence = se.value.trim(); S.pi++; go("pie"); };
  $("#tweak").onclick = () => { $("#tw").hidden = false; $("#fb").focus(); };
  $("#redo").onclick = () => { const f = $("#fb").value.trim(); if (f) redraft(f); };
  $("#notme").onclick = () => redraft("Not me. Try a clearly different angle.");
  $("#blank").onclick = () => { p.sentence = ""; S.pi++; go("pie"); };
  $("#back").onclick = back;
  function back() { if (S.pi > 0) { S.pi--; go("pie"); } else go("mission"); }
}

// ---------- the wheel ----------
// The axis-aligned box inside one wedge of the ring (centered on angle a) that lets this text be largest.
// Rough type estimate: an italic character is about 0.42em wide; the name and ornament take about 2.4em.
function fitBox(a, per, Rin, R, pad, chars = 80, name = 10) {
  const inside = (dx, dy) => {
    const r = Math.hypot(dx, dy);
    if (r < Rin + pad || r > R - pad) return false;
    let d = Math.atan2(dy, dx) - a; d = Math.atan2(Math.sin(d), Math.cos(d));
    const room = per / 2 - Math.abs(d);
    return room > 0 && r * Math.sin(room) >= pad;
  };
  const fits = (cx, cy, w, h) => {
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, x = cx - w / 2 + w * t, y = cy - h / 2 + h * t;
      if (!inside(x, cy - h / 2) || !inside(x, cy + h / 2) || !inside(cx - w / 2, y) || !inside(cx + w / 2, y)) return false;
    }
    return true;
  };
  let best = { s: 0 };
  for (let f = 0.3; f <= 0.71; f += 0.05) {
    const rc = Rin + (R - Rin) * f, cx = rc * Math.cos(a), cy = rc * Math.sin(a);
    for (let w = (R - Rin) * 0.4; w <= (R - Rin) * 2; w += (R - Rin) / 40) {
      let lo = 0, hi = (R - Rin) * 1.6;
      for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (fits(cx, cy, w, m)) lo = m; else hi = m; }
      const h = lo;
      if (!h) continue;
      let fs = 40;
      for (; fs > 4; fs -= 0.25) { const per1 = Math.max(1, Math.floor(w / (0.42 * fs))); if (name * 0.8 * fs <= w && 2.4 * fs + Math.ceil(chars / per1 + 0.3) * 1.2 * fs <= h) break; }
      if (fs > best.s) best = { s: fs, dx: cx, dy: cy, w, h };
    }
  }
  return best;
}
function wheel(c, band = "A FIRST DRAFT") {
  const pies = DOMAIN_ORDER.map((d) => ({ domain: d, sentence: String(c.pies.find((p) => p.domain === d)?.sentence || "").trim() }));
  const C = 400, R = 386, Rin = 232, Rb = 200, N = 7, per = (2 * Math.PI) / N, a0 = -Math.PI / 2 - per / 2;
  const P = (r, a) => [C + r * Math.cos(a), C + r * Math.sin(a)].map((v) => v.toFixed(1));
  let s = `<svg class="wheel" viewBox="0 0 800 800" role="img" aria-label="My compass wheel"><g fill="none" stroke="#1a1816">`;
  s += `<circle cx="${C}" cy="${C}" r="${R}" stroke-width="3"/><circle cx="${C}" cy="${C}" r="${R - 7}" stroke-width=".8"/>`;
  s += `<circle cx="${C}" cy="${C}" r="${Rin}" stroke-width="2"/><circle cx="${C}" cy="${C}" r="${Rin - 5}" stroke-width=".8"/>`;
  s += `<circle cx="${C}" cy="${C}" r="${Rb}" stroke-width="1.8"/><circle cx="${C}" cy="${C}" r="${Rb - 4}" stroke-width=".6" stroke-dasharray="1.5 3"/>`;
  for (let k = 0; k < N; k++) {
    const a = a0 + k * per, off = 0.0085;
    for (const d of [-off, off]) { const [x1, y1] = P(Rin, a + d * (R / Rin) * 0.6), [x2, y2] = P(R - 7, a + d * 0.6); s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="1.3"/>`; }
  }
  s += `</g>`;
  const bm = (Rb + Rin) / 2;
  s += `<defs><path id="bandTop" d="M ${C - bm + 5} ${C} A ${bm - 5} ${bm - 5} 0 0 1 ${C + bm - 5} ${C}"/><path id="bandBot" d="M ${C - bm - 5} ${C} A ${bm + 5} ${bm + 5} 0 0 0 ${C + bm + 5} ${C}"/></defs>`;
  const bandText = (id, t) => `<text font-family="Cormorant Garamond, serif" font-size="15" font-weight="600" letter-spacing="4" fill="#1a1816"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${t}</textPath></text>`;
  s += bandText("bandTop", "BUILD · DRIFT · NOTICE · RETURN") + bandText("bandBot", band);
  // center: mission, values, mnemonic
  const cw = 300, ch = 230, len = c.mission.length;
  s += `<foreignObject x="${C - cw / 2}" y="${C - ch / 2}" width="${cw}" height="${ch}"><div xmlns="http://www.w3.org/1999/xhtml" class="mid" style="font-size:${len > 130 ? 17 : len > 90 ? 19 : len > 50 ? 22 : 25}px">
    <div class="mis">${esc(c.mission)}</div><div class="orn"></div>
    <div class="vals">${c.values.map(esc).join(" · ")}</div>${c.mnemonic ? `<div class="mnem">${esc(c.mnemonic)}</div>` : ""}</div></foreignObject>`;
  // slices: the biggest box that fits each wedge; fitText() shrinks the type after drawing if needed
  pies.forEach((p, k) => {
    const a = a0 + (k + 0.5) * per, B = fitBox(a, per, Rin, R - 7, 9, p.sentence.length, p.domain.length), x = C + B.dx, y = C + B.dy;
    s += `<foreignObject x="${(x - B.w / 2).toFixed(1)}" y="${(y - B.h / 2).toFixed(1)}" width="${B.w.toFixed(1)}" height="${B.h.toFixed(1)}"><div xmlns="http://www.w3.org/1999/xhtml" class="slice" style="font-size:16px"><div class="dn">${esc(p.domain)}</div><div class="orn"></div><div class="mn">${esc(p.sentence)}</div></div></foreignObject>`;
  });
  return s + `</svg>`;
}

// ---------- review: one honest pushback, every line editable, then send ----------
function fitText(root) {
  root.querySelectorAll(".wheel .slice, .wheel .mid").forEach((el) => {
    let fs = parseFloat(el.style.fontSize) || 16;
    const box = el.parentNode.getAttribute("height");
    const bw = +el.parentNode.getAttribute("width");
    while ((el.scrollHeight > +box + 0.5 || el.scrollWidth > bw + 0.5) && fs > 7) { fs -= 0.5; el.style.fontSize = fs + "px"; }
  });
}
function review() {
  const F = S.send;
  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const N = S.reviewNote;
  show(`<div class="no-print"><p class="kicker">Your compass · first draft</p><h1>Here it is</h1>
    <p class="lead">One page. Your mission and values at the center, the seven parts of your life around them. Change anything below. It updates as you type.</p></div>
    <section class="sheet"><div class="head"><h2>My Compass</h2><span>First draft · ${F.name ? esc(F.name) + " · " : ""}${today}</span></div><div id="wheel">${wheel(cur())}</div>
      <p class="foot2">This is a first draft. Live with it. Notice what’s off. Change it.</p></section>
    <div class="no-print">
      <div id="note">${N ? (N.note ? `<div class="push"><p class="kicker">One honest pushback from the guide${N.target ? ` · ${esc(N.target)}` : ""}</p><p>${esc(N.note)}</p></div>` : "") : thinking("The guide is reading the whole compass once more…")}</div>
      <div class="edit">
        <label class="f" for="e-mission">Mission</label><textarea id="e-mission" class="short" data-k="mission" maxlength="200">${esc(S.mission)}</textarea>
        <label class="f">Values</label><div class="two5">${S.values.map((v, i) => `<input type="text" data-val="${i}" maxlength="30" value="${esc(v)}">`).join("")}</div>
        <label class="f" for="e-mn">Mnemonic</label><input type="text" id="e-mn" data-k="mnemonic" maxlength="80" value="${esc(S.mnemonic)}">
        ${DOMAIN_ORDER.map((d) => `<label class="f" for="e-${d}">${esc(d)}</label><textarea id="e-${d}" class="line" data-pie="${d}" maxlength="220">${esc(S.pies[d]?.sentence || "")}</textarea>`).join("")}
      </div>
      <div class="row"><button class="btn" id="print">Download PDF</button><button class="link" id="edit">Go back through the seven</button></div>
    </div>
    <section class="send no-print" id="send">
      <h2>Send it to Ben</h2>
      <p>I read every compass that comes in, and I write back. For every compass I receive, I’ll donate the price of the book to a charity of your choice. — Ben</p>
      <div class="two">
        <div><label class="f" for="nm">Your name</label><input type="text" id="nm" autocomplete="name" value="${esc(F.name)}"></div>
        <div><label class="f" for="em">Your email (so Ben can write back)</label><input type="email" id="em" autocomplete="email" value="${esc(F.email)}"></div>
      </div>
      <label class="f" for="ch">Your charity</label><input type="text" id="ch" value="${esc(F.charity)}" placeholder="e.g. your local food bank">
      <label class="check"><input type="checkbox" id="c1" ${F.consent_reply ? "checked" : ""}><span>Ben may write back to me.</span></label>
      <label class="check"><input type="checkbox" id="c2" ${F.consent_use ? "checked" : ""}><span>Ben may use my compass, without my name, in future writing.</span></label>
      <label class="check"><input type="checkbox" id="c3" ${F.share_answers ? "checked" : ""}><span>Include my answers to the questions. It helps Ben write back to the real you.</span></label>
      <label class="f" for="fbk">Beta tester? Tell Ben how this felt. What worked, what felt off, where you got stuck.</label>
      <textarea id="fbk" class="short">${esc(F.feedback)}</textarea>
      <div id="msg"></div>
      <div class="row"><button class="btn solid" id="go">Send my compass to Ben</button></div>
      <p class="privacy"><b>A plain promise.</b> Your compass goes to Ben and is stored so he can read it and write back. It is never sold or shared. Nothing is used in his writing unless you checked the box, and then never with your name. The guide that helped you is Claude, an AI from Anthropic; your answers pass through it to draft suggestions. Until you press send, your words stay in this browser. Want something deleted? Email ben@bearfeldman.com.</p>
    </section>`, true);

  // live edits redraw the wheel
  let t = null;
  app.oninput = (e) => {
    const el = e.target;
    if (el.dataset.k) S[el.dataset.k] = el.value;
    else if (el.dataset.val) S.values[+el.dataset.val] = el.value;
    else if (el.dataset.pie) (S.pies[el.dataset.pie] ||= {}).sentence = el.value;
    else return;
    save(); clearTimeout(t); t = setTimeout(() => { $("#wheel").innerHTML = wheel(cur()); fitText($("#wheel")); }, 150);
  };
  const bind = (id, k, prop = "value") => { const el = $(id); el.oninput = el.onchange = (e) => { e.stopPropagation(); F[k] = el[prop]; save(); }; };
  bind("#nm", "name"); bind("#em", "email"); bind("#ch", "charity"); bind("#fbk", "feedback");
  bind("#c1", "consent_reply", "checked"); bind("#c2", "consent_use", "checked"); bind("#c3", "share_answers", "checked");
  fitText($("#wheel"));
  if (window.compassPDFPreload) window.compassPDFPreload();
  const tidy = () => ({ mission: S.mission.trim(), values: S.values.map((v) => v.trim()).filter(Boolean), mnemonic: S.mnemonic.trim(), pies: piesList() });
  const pdfData = () => ({ name: F.name.trim(), date: today, ...tidy() });
  $("#print").onclick = async () => {
    try { (await window.compassPDF(pdfData())).save("My Compass.pdf"); }
    catch (e) { console.error(e); window.print(); }
  };
  $("#edit").onclick = () => { S.pi = 0; go("pie"); };
  $("#go").onclick = async () => {
    const email = F.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $("#msg").innerHTML = `<p class="err">Add your email so Ben can write back.</p>`; $("#em").focus(); return; }
    if (busy) return; busy = true; $("#go").disabled = true; $("#msg").innerHTML = thinking("Sending…");
    const payload = { ...F, email, compass: tidy(), answers: F.share_answers ? answersFor() : null };
    try {
      try { payload.pdf = (await window.compassPDF(pdfData())).output("datauristring").split(",")[1]; }
      catch (e) { console.error("PDF", e); }
      if (PREVIEW) await new Promise((r) => setTimeout(r, 700));
      else {
        const r = await fetch(API_BASE + "/api/send", { method: "POST", headers: { "Content-Type": "application/json", "X-Beta-Code": CODE }, body: JSON.stringify(payload) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) throw new Error(j.error || "network");
        S.lastSend = { at: new Date().toISOString(), emailed: j.emailed, copied: !!j.copied, email_error: j.email_error || "", link: j.link || "" };
        if (j.link) { try { localStorage.setItem(LINK_KEY, j.link); } catch {} }
        if (!j.emailed) console.warn("Saved, but the email to Ben did not go out:", j.email_error);
      }
      busy = false; go("sent");
    } catch (e) {
      busy = false; $("#go").disabled = false;
      $("#msg").innerHTML = `<p class="err">${esc(errText(e))} If it keeps failing, download the PDF and email it to ben@bearfeldman.com.</p>`;
    }
  };

  if (N) return;
  if (busy) return; busy = true;
  ask("review", { answers: answersFor(), ...tidy() })
    .then((r) => { busy = false; S.reviewNote = r; save(); if (S.step === "review") $("#note").innerHTML = r.note ? `<div class="push"><p class="kicker">One honest pushback from the guide${r.target ? ` · ${esc(r.target)}` : ""}</p><p>${esc(r.note)}</p></div>` : ""; })
    .catch(() => { busy = false; if (S.step === "review") $("#note").innerHTML = ""; });
}

// ---------- the end (first-draft framing: Claude's draft wording for Ben to rewrite) ----------
function sent() {
  const link = S.lastSend?.link || "";
  show(`<div class="center"><img class="art ink hero-art" src="assets/rose.webp" alt="">
    <h1>It’s on its way</h1>
    <p class="lead">Thank you. Ben reads every one, and he’ll write back.</p>
    ${S.lastSend?.copied ? `<p>A copy is on its way to ${esc(S.send.email)}, with the PDF.</p>` : `<p>Download the PDF from your compass page to keep your own copy.</p>`}
    <p>Remember, this is a first draft. Print it. Put it somewhere you’ll see it. Live with it for a few weeks. When a line feels off, that’s the compass working. Come back and change it.</p>
    ${link ? `<div class="keep-link"><p><b>Your compass has its own page.</b> Come back to it any time to change it, and send Ben your new version when you’re ready. The link is in your email too.</p>
      <div class="row" style="justify-content:center"><a class="btn solid" href="${esc(link)}" id="open">Open my compass</a><button class="btn" id="copy">Copy the link</button></div>
      <p class="meta">Anyone who has this link can open your compass, so keep it to yourself.</p></div>` : ""}
    <p class="meta">You do not graduate from it. You return to it.</p>
    <div class="row" style="justify-content:center"><button class="link" id="see">See this draft again</button><button class="link" id="restart">Start a new one</button></div></div>`);
  $("#see").onclick = () => go("review");
  $("#restart").onclick = restart;
  const c = $("#copy"); if (c) c.onclick = async () => { try { await navigator.clipboard.writeText(link); c.textContent = "Copied"; } catch { prompt("Copy your link:", link); } };
  const o = $("#open"); if (o) o.onclick = (e) => { e.preventDefault(); location.href = link; location.reload(); };
}

// ---------- the reader's own page: their saved compass, opened from a private link ----------
// No login. The link is the key. Editing is by hand; the guide isn't here.
const K = { token: "", compass: null, name: "", saved_at: "", dirty: false, sentNote: "" };
async function linkApi(path, body) {
  const r = await fetch(API_BASE + "/api/compass/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: K.token, ...body }) });
  const j = await r.json().catch(() => ({ error: "network" }));
  if (!r.ok || j.error) throw new Error(j.error || "network");
  return j;
}
const when = (iso) => { try { return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }); } catch { return ""; } };
async function keep() {
  $("#trail").innerHTML = "";
  if (!K.compass) {
    app.innerHTML = `<p class="kicker">Your compass</p><h1>Opening your compass</h1>${thinking("One moment…")}<div id="msg"></div>`;
    try {
      const j = PREVIEW ? { name: "Pat", compass: { mission: "To start things worth doing, together, so that we all grow.", values: ["Growth", "Courage", "Intention", "Enthusiasm", "Connection"], mnemonic: "Grizzlies Eat Ice Cream Cones", pies: DOMAIN_ORDER.map((d) => ({ domain: d, sentence: "A line for " + d.toLowerCase() + "." })), date: new Date().toISOString() }, first_sent: new Date().toISOString(), saved_at: new Date().toISOString() } : await linkApi("get", {});
      K.compass = j.compass; K.name = j.name; K.saved_at = j.saved_at; K.first_sent = j.first_sent;
      K.compass.pies = DOMAIN_ORDER.map((d) => ({ domain: d, sentence: (K.compass.pies || []).find((p) => p.domain === d)?.sentence || "" }));
      while (K.compass.values.length < 5) K.compass.values.push("");
      try { localStorage.setItem(LINK_KEY, location.href.split("#")[0] + "#k=" + K.token); } catch {}
    } catch (e) {
      const m = String(e.message);
      $("#msg").innerHTML = `<p class="err">${m === "link" ? "This link doesn’t open a compass. Check that you copied all of it, or write to ben@bearfeldman.com." : m === "limit" ? "Too many tries today. Try again tomorrow." : "Your compass didn’t load. Check your connection and try again."}</p>`;
      return;
    }
  }
  const c = K.compass;
  app.classList.add("wide");
  app.oninput = app.onclick = null;
  app.innerHTML = `<div class="no-print"><p class="kicker">Your compass${K.name ? " · " + esc(K.name) : ""}</p><h1>Keep it true</h1>
    <p class="lead">This page is yours. Live with your compass. When a line feels off, change it here and save. Send Ben your new version whenever you want his eyes on it.</p>
    <p class="meta">Anyone who has this link can open your compass. Keep it to yourself, and bookmark it so you can find it again.</p></div>
    <section class="sheet"><div class="head"><h2>My Compass</h2><span>${K.name ? esc(K.name) + " · " : ""}<span id="when">${esc(when(K.saved_at))}</span></span></div><div id="wheel">${wheel(c, "MY COMPASS")}</div>
      <p class="foot2">Live with it. Notice what’s off. Change it.</p></section>
    <div class="no-print">
      <div class="edit">
        <label class="f" for="e-mission">Mission</label><textarea id="e-mission" class="short" data-k="mission" maxlength="200">${esc(c.mission)}</textarea>
        <label class="f">Values</label><div class="two5">${c.values.map((v, i) => `<input type="text" data-val="${i}" maxlength="30" value="${esc(v)}">`).join("")}</div>
        <label class="f" for="e-mn">Mnemonic</label><input type="text" id="e-mn" data-k="mnemonic" maxlength="80" value="${esc(c.mnemonic || "")}">
        ${c.pies.map((p, i) => `<label class="f" for="e-${p.domain}">${esc(p.domain)}</label><textarea id="e-${p.domain}" class="line" data-pie="${i}" maxlength="220">${esc(p.sentence)}</textarea>`).join("")}
      </div>
      <div class="savebar"><span id="state" class="meta"></span><span class="spacer"></span><button class="btn" id="print">Download PDF</button><button class="btn solid" id="save">Save changes</button></div>
      <section class="send" id="send">
        <h2>Send this version to Ben</h2>
        <p>Only when you want to. Ben reads every one and writes back.</p>
        <label class="f" for="note">A note to Ben (optional)</label>
        <textarea id="note" class="short" placeholder="What changed, and why it feels truer now.">${esc(K.sentNote)}</textarea>
        <div id="msg"></div>
        <div class="row"><button class="btn solid" id="go">Save and send to Ben</button></div>
      </section>
    </div>`;
  fitText($("#wheel"));
  const state = () => { $("#state").textContent = K.dirty ? "You have changes that aren’t saved yet." : K.saved_at ? `Saved ${when(K.saved_at)}.` : ""; };
  state();
  let t = null;
  app.oninput = (e) => {
    const el = e.target;
    if (el.dataset.k) c[el.dataset.k] = el.value;
    else if (el.dataset.val) c.values[+el.dataset.val] = el.value;
    else if (el.dataset.pie) c.pies[+el.dataset.pie].sentence = el.value;
    else return;
    K.dirty = true; state();
    clearTimeout(t); t = setTimeout(() => { $("#wheel").innerHTML = wheel(c, "MY COMPASS"); fitText($("#wheel")); }, 150);
  };
  $("#note").oninput = (e) => { e.stopPropagation(); K.sentNote = e.target.value; };
  const clean = () => ({ mission: c.mission.trim(), values: c.values.map((v) => v.trim()).filter(Boolean), mnemonic: (c.mnemonic || "").trim(), pies: c.pies.map((p) => ({ domain: p.domain, sentence: p.sentence.trim() })) });
  const pdfData = () => ({ name: K.name, date: when(new Date().toISOString()), ...clean() });
  const save = async () => {
    if (!clean().mission && !clean().values.length) throw new Error("empty");
    const j = PREVIEW ? { saved_at: new Date().toISOString() } : await linkApi("save", { compass: clean() });
    K.saved_at = j.saved_at; K.dirty = false; state(); $("#when").textContent = when(K.saved_at);
  };
  $("#save").onclick = async () => {
    if (busy) return; busy = true; $("#save").disabled = true; $("#state").textContent = "Saving…";
    try { await save(); } catch (e) { $("#state").textContent = e.message === "empty" ? "Write a mission or at least one value first." : "That didn’t save. Check your connection and try again."; }
    busy = false; $("#save").disabled = false;
  };
  $("#print").onclick = async () => { try { (await window.compassPDF(pdfData())).save("My Compass.pdf"); } catch (e) { console.error(e); window.print(); } };
  $("#go").onclick = async () => {
    if (busy) return; busy = true; $("#go").disabled = true; $("#msg").innerHTML = thinking("Sending…");
    try {
      let pdf = null;
      try { pdf = (await window.compassPDF(pdfData())).output("datauristring").split(",")[1]; } catch (e) { console.error("PDF", e); }
      const j = PREVIEW ? { saved_at: new Date().toISOString(), emailed: true } : await linkApi("send", { compass: clean(), note: K.sentNote.trim(), pdf });
      K.saved_at = j.saved_at || K.saved_at; K.dirty = false; state(); $("#when").textContent = when(K.saved_at);
      $("#msg").innerHTML = j.emailed ? `<p class="care">Sent. Ben has your new version.</p>` : `<p class="err">Your changes are saved, but the email to Ben didn’t go out. Try again later, or write to ben@bearfeldman.com.</p>`;
      if (j.emailed) { K.sentNote = ""; $("#note").value = ""; }
    } catch (e) { $("#msg").innerHTML = `<p class="err">${e.message === "empty" ? "Write a mission or at least one value first." : "That didn’t go through. Check your connection and try again."}</p>`; }
    busy = false; $("#go").disabled = false;
  };
  if (window.compassPDFPreload) window.compassPDFPreload();
}
window.addEventListener("beforeunload", (e) => { if (K.dirty) { e.preventDefault(); e.returnValue = ""; } });

// ---------- preview mode: placeholder replies so the page can be walked without the server ----------
function mock(task, d) {
  switch (task) {
    case "followup": return { followup: d.text.length < 160 ? "What did that feel like, right in that moment?" : "", care: "" };
    case "values": return { care: "", heard: "You come alive when you start something with other people. You can’t stand people who hoard the credit.", offers: [
      ["Courage", "You keep starting things that might not work."], ["Initiative", "You’re the one who organizes the trip."], ["Connection", "The friends are what you’d miss most."],
      ["Growth", "Bad leaders anger you because people stop growing."], ["Generosity", "You wish you had given the credit away."], ["Humility", "The hollow story was about taking too much."],
      ["Curiosity", "New places and new ideas light you up."], ["Nature", "Your best days happen outside."], ["Intention", "You want to choose, not drift."], ["Enthusiasm", "You get excited and pull others in."],
    ].map(([value, why]) => ({ value, why })) };
    case "missed": return { care: "", reply: "That one runs quietly under a lot of what you wrote.", offers: [{ value: "Playfulness", why: "The banter shows up all through your Tuesday." }] };
    case "mnemonic": return { care: "", options: [{ order: d.values, mnemonic: d.values.map((v) => v[0]).join("") + " (a sentence goes here)" }, { order: [...d.values].reverse(), mnemonic: "Grizzlies Eat Ice Cream Cones" }] };
    case "mission": return { care: "", options: ["To start things worth doing, together, so that we all grow in ways none of us would alone.", "To gather people for something new so that we leave more alive than we came."] };
    case "pie":
      if (d.domain === "Resilience" && !d.answer) return { care: "", kind: "question", text: "When things fall apart, what gets you back up?" };
      return { care: "", kind: "sentence", text: d.feedback ? `A different angle on ${d.domain.toLowerCase()}, plainer this time.` : {
        Purpose: "I choose my next mountain even when it might not work out.", Integrity: "When something in me feels off, I stop and set it right.",
        Vitality: "I get outside, keep moving and say yes to new things.", Connection: "I make time every day for the people I love and respect.",
        Contribution: "I help people do what they didn’t think they could, and I give them the credit.", Resilience: "When things fall apart, I lean on my people and get moving.",
        Joy: "I seek fresh air, new experiences and plenty of banter." }[d.domain] };
    case "review": return { care: "", target: "Vitality", note: "Your stories put people at the center of your best days. This line is all about you alone." };
  }
}

if (PREVIEW) { const b = $("#banner"); b.hidden = false; b.textContent = "Preview mode. The guide’s replies here are placeholders, not real reads of your answers."; }
const hashToken = (location.hash.match(/[#&]k=([A-Za-z0-9_-]{32})/) || [])[1];
if (hashToken) {
  // A reader's own page: keep it out of search engines.
  const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex, nofollow"; document.head.appendChild(m);
  K.token = hashToken; keep();
} else render();
window.addEventListener("hashchange", () => location.reload());
})();
