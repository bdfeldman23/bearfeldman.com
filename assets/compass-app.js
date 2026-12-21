// Compass builder beta. One sitting: stories -> bearings -> center -> page 2 -> send to Ben.
// The guide's prompts live on the server (worker/). This page only sends the reader's words.
(() => {
"use strict";

// The worker (worker/). Add ?preview to the page address for placeholder replies without the server.
const API_BASE = location.hostname === "localhost" ? (localStorage.getItem("bf-api") || "") : "https://compass-beta-api.bdfeldman23.workers.dev";

const KEY = "bf-compass-beta-v1";
const CODE_KEY = "bf-beta-code";
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const params = new URLSearchParams(location.search);
if (params.get("code")) { try { localStorage.setItem(CODE_KEY, params.get("code")); } catch {} history.replaceState(null, "", location.pathname); }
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
// Easy things go unsaid, so Joy and Resilience get checked first.
const NUDGE_ORDER = ["Joy", "Resilience", "Vitality", "Connection", "Contribution", "Integrity", "Purpose"];

// The approved question set. Ben's scenes show only when a reader asks.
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
    ben: ["Bad, selfish leadership."] , benNote: "Ben’s answer when he tried this question." },
  { key: "thanks", q: "What do people thank you for?",
    hint: "What do they come back to you for?",
    ben: ["Over the course of four months, I would invite friends to “check out” the project, only to get them to pour concrete, drill slats, and pull cable.", "When it was finished, people started using it immediately."] },
  { key: "working", q: "What do you want to be truer of you than it is today?",
    hint: "The part of you that still takes work.",
    ben: ["Some of these come naturally. Playful — that one I’ve never had to work at. Responsible — I’ll put that one up against anyone.", "But compassion? That one takes work for me."] },
  { key: "tuesday", q: "Walk me through your best ordinary Tuesday, from waking up to going to bed.",
    hint: "Not a vacation. A real Tuesday that leaves you full.",
    ben: ["It was Tuesday morning. Ten o’clock. Normal people were working.", "And I was in the woods cutting branches with a couple of old geezers.", "Home at five. Dinner and broccoli complaints at six. Harry Potter with both kids squeezed in beside me at eight. And Pam at ten, reminding me I’m still me."] },
];

const TRAIL = [["Your stories", ["q"]], ["Your bearings", ["propose", "own", "nudge"]], ["Your center", ["purpose"]], ["When you drift", ["page2"]], ["Your compass", ["review", "sent"]]];

// ---------- state ----------
const fresh = () => ({ step: "intro", qi: 0, answers: {}, proposed: [], missed: "", revised: false, bearings: [], nudge: null, purposeOptions: [], purpose: "", p2i: 0, send: { name: "", email: "", charity: "", consent_reply: true, consent_use: false, share_answers: false, feedback: "" } });
let S = fresh();
try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.step) S = Object.assign(fresh(), s); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const kept = () => S.bearings.filter((b) => !b.dropped);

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
const brief = (b) => ({ phrase: b.phrase, meaning: b.meaning, domains: b.domains || [] });

function errText(e) {
  const m = String(e?.message || e);
  if (m === "code") return "This beta needs the link Ben sent you. Open it again from his email.";
  if (m === "limit") return "That’s a lot of back-and-forth for one day. Try again tomorrow, or write to Ben.";
  return "The guide didn’t answer. Check your connection and try again.";
}

// ---------- rendering ----------
const app = $("#app");
function trail() {
  const idx = TRAIL.findIndex(([, steps]) => steps.includes(S.step));
  $("#trail").innerHTML = S.step === "intro" ? "" : TRAIL.map(([t], i) => `<span class="${i === idx ? "on" : i < idx ? "done" : ""}">${t}</span>`).join("");
}
function show(html, wide = false) {
  app.classList.toggle("wide", wide);
  app.innerHTML = html;
  trail();
  save();
  const f = app.querySelector("[autofocus]");
  if (f) f.focus({ preventScroll: true });
}
const thinking = (msg) => `<div class="thinking"><img class="art" src="assets/rose.webp" alt=""><span>${esc(msg)}</span></div>`;
const care = (t) => (t ? `<p class="care">${esc(t)}</p>` : "");
function go(step) { S.step = step; window.scrollTo({ top: 0, behavior: "smooth" }); render(); }

function render() {
  ({ intro, q: question, propose, own, nudge, purpose, page2, review, sent }[S.step] || intro)();
}

// ---------- intro ----------
function intro() {
  const started = Object.keys(S.answers).length > 0;
  show(`<div class="center">
    <img class="art ink hero-art" src="assets/wheel.jpg" alt="The Bear Essentials compass wheel">
    <p class="kicker">Beta · for early readers</p>
    <h1>Build your compass</h1>
    <p class="lead">You finished the book. Now build the page you’ll steer by.</p>
    <p>Seven questions about your life first. Then a guide reads your answers and drafts your bearings, in your words. You keep what’s true, rewrite the rest, and send it to me if you like.</p>
    <p class="meta">About 30 minutes. One sitting. It doesn’t have to be finished or right. It just has to be yours.</p>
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

// ---------- the seven questions ----------
function question() {
  const Q = QS[S.qi], a = S.answers[Q.key] || (S.answers[Q.key] = {});
  const stage = a.followup && a.text ? "follow" : "answer";
  show(`<p class="kicker">Question ${S.qi + 1} of ${QS.length}</p>
    <h1 class="q">${esc(Q.q)}</h1>
    ${stage === "answer" ? `
      <textarea id="ans" placeholder="${esc(Q.hint)}" autofocus>${esc(a.text || "")}</textarea>
      <button class="link" id="stuck">Stuck? See Ben’s</button><div id="scene"></div>
      <div id="msg"></div>
      <div class="row">
        ${S.qi > 0 ? `<button class="link" id="back">Back</button>` : ""}<span class="spacer"></span>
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

  const advance = () => { if (S.qi < QS.length - 1) { S.qi++; go("q"); } else go("propose"); };
  if (stage === "answer") {
    $("#stuck").onclick = () => {
      $("#scene").innerHTML = `<div class="scene">${Q.ben.map((p) => `<p>${esc(p)}</p>`).join("")}<div class="who">${esc(Q.benNote || "From The Bear Essentials")}</div></div>`;
      $("#stuck").remove();
    };
    const b = $("#back"); if (b) b.onclick = () => { S.qi--; go("q"); };
    $("#skip").onclick = () => { a.text = ""; a.followup = ""; advance(); };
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

// ---------- proposed bearings + "what did I miss" ----------
async function propose() {
  if (!S.proposed.length) {
    show(`<p class="kicker">Your bearings</p><h1>Reading your stories</h1>${thinking("The guide is looking for what keeps showing up. This takes a few seconds.")}<div id="msg"></div>`);
    if (busy) return;
    busy = true;
    try {
      const r = await ask("propose", { answers: answersFor() });
      S.proposed = r.bearings; S.proposeCare = r.care || "";
      busy = false; render();
    } catch (e) {
      busy = false;
      $("#msg").innerHTML = `<p class="err">${esc(errText(e))}</p><button class="btn" id="retry">Try again</button>`;
      $("#retry").onclick = render;
    }
    return;
  }
  show(`<p class="kicker">Your bearings · first draft</p>
    <h1>Here’s what I heard</h1>
    <p class="lead">A guide’s first read of your stories. Not the answer. A starting point.</p>
    ${care(S.proposeCare)}
    <div class="cards">${S.proposed.map((b, i) => `<div class="card">
      <div class="n">Bearing ${i + 1}</div><span class="doms">${esc((b.domains || []).join(" · "))}</span>
      <h3>${esc(b.phrase)}</h3><p class="m">${esc(b.meaning)}</p>
      ${b.drawn_from ? `<p class="from">From your words: “${esc(b.drawn_from)}”</p>` : ""}
    </div>`).join("")}</div>
    <h2 class="sub-q" style="margin-top:36px">Read this over. What did I miss about you?</h2>
    <p class="meta">Maybe something that comes so naturally you forgot to mention it.</p>
    <textarea id="missed" class="short" placeholder="Optional. Anything true about you that isn’t here yet.">${esc(S.missed)}</textarea>
    <div id="msg"></div>
    <div class="row"><button class="link" id="back">Back to the questions</button><span class="spacer"></span>
      <button class="btn solid" id="next">${S.missed ? "Revise with this" : "Looks close. Make it mine"}</button></div>`, true);
  const m = $("#missed"), n = $("#next");
  m.oninput = () => { n.textContent = m.value.trim() && m.value.trim() !== S.missedUsed ? "Revise with this" : "Looks close. Make it mine"; };
  $("#back").onclick = () => { S.qi = QS.length - 1; go("q"); };
  n.onclick = async () => {
    const missed = m.value.trim(); S.missed = missed;
    if (missed && missed !== S.missedUsed) {
      if (busy) return; busy = true; n.disabled = true;
      $("#msg").innerHTML = thinking("Folding that in…");
      try {
        const r = await ask("revise", { answers: answersFor(), bearings: S.proposed.map(brief), missed });
        S.proposed = r.bearings; S.proposeCare = r.care || ""; S.missedUsed = missed; S.missed = "";
        busy = false; render();
      } catch (e) { busy = false; n.disabled = false; $("#msg").innerHTML = `<p class="err">${esc(errText(e))}</p>`; }
      return;
    }
    S.bearings = S.proposed.map((b) => ({ ...b, suggested: b.phrase, phrase: "", dropped: false }));
    go("own");
  };
}

// ---------- make them yours ----------
function own() {
  const list = S.bearings;
  show(`<p class="kicker">Your bearings · in your words</p>
    <h1>Make them yours</h1>
    <p class="lead">Rewrite each phrase in your own words. Even a small change makes it yours. Fix the meaning if it’s off. Drop what isn’t you. Add what’s missing.</p>
    <p class="meta">Keep between 4 and 8. Short, like a trail sign.</p>
    <div class="cards" id="cards"></div>
    <div class="row"><button class="btn" id="add">+ Add a bearing of my own</button></div>
    <p class="need" id="need"></p>
    <div class="row"><button class="link" id="back">Back</button><span class="spacer"></span><button class="btn solid" id="next">Next</button></div>`, true);

  const cards = $("#cards");
  const draw = () => {
    cards.innerHTML = list.map((b, i) => `<div class="card${b.dropped ? " dropped" : ""}" data-i="${i}">
      ${b.suggested ? `<p class="suggest">The guide suggested: <b>${esc(b.suggested)}</b></p>` : `<p class="suggest">Your own bearing</p>`}
      ${b.dropped ? "" : `<label class="f" for="ph${i}">Your phrase</label>
      <input type="text" id="ph${i}" data-k="phrase" maxlength="60" value="${esc(b.phrase)}" placeholder="Say it your way">
      <p class="need"></p>
      <label class="f" for="mn${i}">What it means</label>
      <input type="text" id="mn${i}" data-k="meaning" maxlength="160" value="${esc(b.meaning)}" placeholder="One line">`}
      <div class="tools"><button class="link" data-act="${b.dropped ? "keep" : "drop"}">${b.dropped ? "Bring it back" : "Drop this one"}</button></div>
    </div>`).join("");
    check();
  };
  // Never block silently: each card says what it needs, and Next explains instead of going grey.
  const problem = (b) => {
    if (b.dropped) return "";
    if (!b.phrase.trim()) return "Write this bearing in your own words.";
    if (b.suggested && norm(b.phrase) === norm(b.suggested)) return "That’s the guide’s wording. Change at least a word so it’s yours.";
    if (!b.meaning.trim()) return "Add a line on what it means.";
    return "";
  };
  const check = (loud = false) => {
    const k = kept(), n = k.length;
    list.forEach((b, i) => { const el = $(`.card[data-i="${i}"] .need`); if (el) el.textContent = loud || b.touched ? problem(b) : ""; });
    const bad = list.findIndex((b) => problem(b));
    let msg = "";
    if (bad >= 0) msg = "A card above still needs something. Look for the note under it.";
    else if (n < 4) msg = `Keep at least 4 bearings. You have ${n}. Add one of your own, or bring one back.`;
    else if (n > 8) msg = `Eight is the most. You have ${n}. Drop one.`;
    $("#need").textContent = loud ? msg : "";
    $("#add").disabled = n >= 8;
    return { msg, bad };
  };
  cards.oninput = (e) => { const c = e.target.closest(".card"); if (!c || !e.target.dataset.k) return; list[c.dataset.i][e.target.dataset.k] = e.target.value; list[c.dataset.i].touched = true; save(); check(); };
  cards.onclick = (e) => { const a = e.target.dataset.act; if (!a) return; const i = e.target.closest(".card").dataset.i; list[i].dropped = a === "drop"; save(); draw(); };
  $("#add").onclick = () => { list.push({ phrase: "", meaning: "", domains: [], drawn_from: "", suggested: "", dropped: false }); save(); draw(); $(`#ph${list.length - 1}`).focus(); };
  $("#back").onclick = () => go("propose");
  $("#next").onclick = () => {
    const { msg, bad } = check(true);
    if (msg) {
      const card = bad >= 0 ? $(`.card[data-i="${bad}"]`) : $("#need");
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      if (bad >= 0) $(`#ph${bad}`)?.focus({ preventScroll: true });
      return;
    }
    S.bearings = list.filter((b) => !b.dropped).map((b) => ({ ...b, phrase: b.phrase.trim(), meaning: b.meaning.trim() }));
    S.nudge = null; go("nudge");
  };
  draw();
}

// ---------- untouched-domain nudge ----------
async function nudge() {
  if (!S.nudge) {
    const touched = new Set(kept().flatMap((b) => b.domains || []));
    const d = kept().length < 8 ? NUDGE_ORDER.find((x) => !touched.has(x)) : null;
    S.nudge = { domain: d || "", state: d ? "ask" : "none" };
  }
  const N = S.nudge, d = N.domain;
  if (N.state === "none" || N.state === "done") return go("purpose");
  if (N.state === "drafting") {
    show(`<p class="kicker">One more look</p><h1>${esc(d)}</h1>${thinking("Drafting from what you told me…")}<div id="msg"></div>`);
    if (busy) return; busy = true;
    try {
      const r = await ask("domain", { answers: answersFor(), bearings: kept().map(brief), domain: d });
      N.draft = r.bearing; N.state = "rewrite"; busy = false; render();
    } catch (e) { busy = false; N.state = "ask"; $("#msg").innerHTML = `<p class="err">${esc(errText(e))}</p><button class="btn" id="retry">Back</button>`; $("#retry").onclick = render; }
    return;
  }
  if (N.state === "rewrite") {
    show(`<p class="kicker">One more look · ${esc(d)}</p><h1>A bearing for ${esc(d)}</h1>
      <div class="card"><p class="suggest">The guide suggested: <b>${esc(N.draft.phrase)}</b></p><p class="m">${esc(N.draft.meaning)}</p>
      <label class="f" for="ph">Your phrase</label><input type="text" id="ph" maxlength="60" placeholder="Say it your way" autofocus>
      <label class="f" for="mn">What it means</label><input type="text" id="mn" maxlength="160" value="${esc(N.draft.meaning)}"></div>
      <p class="need" id="need"></p>
      <div class="row"><button class="link" id="skip">Leave it out after all</button><span class="spacer"></span><button class="btn solid" id="add">Add it to my compass</button></div>`);
    const ph = $("#ph"), mn = $("#mn"), add = $("#add");
    const why = () => !ph.value.trim() ? "Write it in your own words first." : norm(ph.value) === norm(N.draft.phrase) ? "That’s the guide’s wording. Change at least a word so it’s yours." : !mn.value.trim() ? "Add a line on what it means." : "";
    ph.oninput = mn.oninput = () => { if ($("#need").textContent) $("#need").textContent = why(); };
    $("#skip").onclick = () => { N.state = "done"; go("purpose"); };
    add.onclick = () => { const w = why(); if (w) { $("#need").textContent = w; ph.focus(); return; } S.bearings.push({ phrase: ph.value.trim(), meaning: mn.value.trim(), domains: [d], drawn_from: N.draft.drawn_from, suggested: N.draft.phrase }); N.state = "done"; go("purpose"); };
    return;
  }
  const D = DOMAINS[d];
  show(`<p class="kicker">One more look</p>
    <h1>Your compass doesn’t touch ${esc(d)} yet</h1>
    <div class="nudge"><img class="art ink" src="assets/c_${d.toLowerCase()}.jpg" alt="Ben’s ${esc(d)} bearings from the book">
    <div><p class="kicker">${esc(D.title)}</p><p class="lead" style="font-style:italic">${esc(D.stand)}</p>
    <p>Some compasses don’t need every direction. Yours might. Your call.</p></div></div>
    <div class="row"><button class="link" id="back">Back</button><span class="spacer"></span>
    <button class="btn" id="skip">My compass is right without it</button><button class="btn solid" id="add">Add a bearing for ${esc(d)}</button></div>`);
  $("#back").onclick = () => go("own");
  $("#skip").onclick = () => { N.state = "done"; go("purpose"); };
  $("#add").onclick = () => { N.state = "drafting"; render(); };
}

// ---------- purpose, written last ----------
async function purpose() {
  show(`<p class="kicker">Your center</p>
    <h1>What is it all for?</h1>
    <p class="lead">One line sits at the center of your compass. Your mountain. What all of your bearings serve.</p>
    <p class="meta">You wrote your bearings first on purpose. Now look at them together.</p>
    <div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">${kept().map((b) => `<div class="card" style="padding:12px 14px"><b style="font-family:'Cormorant Garamond',serif;font-size:20px">${esc(b.phrase)}</b></div>`).join("")}</div>
    <div id="opts">${S.purposeOptions.length ? "" : thinking("The guide is drafting a few starting points…")}</div>
    <label class="f" for="pur">Your center, in your words</label>
    <textarea id="pur" class="short" maxlength="140" placeholder="Under fifteen words.">${esc(S.purpose)}</textarea>
    <div class="row"><button class="link" id="back">Back</button><span class="spacer"></span><button class="btn solid" id="next">Next</button></div>`);
  const pur = $("#pur"), next = $("#next");
  const check = () => { next.disabled = !pur.value.trim(); };
  pur.oninput = () => { S.purpose = pur.value; save(); check(); };
  check();
  $("#back").onclick = () => go("own");
  next.onclick = () => { S.purpose = pur.value.trim(); S.p2i = 0; go("page2"); };
  const drawOpts = () => {
    $("#opts").innerHTML = `<p class="meta" style="margin-top:24px">Three starting points. Tap one to edit it, or write your own.</p><div class="options">${S.purposeOptions.map((o, i) => `<button class="option" data-i="${i}">${esc(o)}</button>`).join("")}</div>`;
    $("#opts").onclick = (e) => { const b = e.target.closest(".option"); if (!b) return; pur.value = S.purposeOptions[b.dataset.i]; S.purpose = pur.value; save(); check(); pur.focus(); };
  };
  if (S.purposeOptions.length) return drawOpts();
  if (busy) return; busy = true;
  try {
    const r = await ask("purpose", { answers: answersFor(), bearings: kept().map(brief) });
    S.purposeOptions = r.options; busy = false; save();
    if (S.step === "purpose") drawOpts();
  } catch (e) { busy = false; $("#opts").innerHTML = `<p class="err">${esc(errText(e))} You can still write your own below.</p>`; }
}

// ---------- page 2, one bearing at a time ----------
async function page2() {
  const list = kept();
  if (S.p2i >= list.length) return go("review");
  const b = list[S.p2i];
  const head = `<p class="kicker">When you drift · bearing ${S.p2i + 1} of ${list.length}</p>`;
  if (!b.drift || !b.back) {
    show(`${head}<div class="p2"><h3>${esc(b.phrase)}</h3><p class="m">${esc(b.meaning)}</p></div>${thinking("Drafting an option for this one…")}<div id="msg"></div>`);
    if (busy) return; busy = true;
    try {
      const r = await ask("page2", { answers: answersFor(), purpose: S.purpose, bearings: list.map(brief), target: brief(b), previous: b.previous, feedback: b.feedback });
      b.drift = r.drift; b.back = r.back; b.p2care = r.care || ""; busy = false; render();
    } catch (e) { busy = false; $("#msg").innerHTML = `<p class="err">${esc(errText(e))}</p><button class="btn" id="retry">Try again</button>`; $("#retry").onclick = render; }
    return;
  }
  const pad = (a) => [...a, "", "", ""].slice(0, 3);
  show(`${head}
    <div class="p2"><h3>${esc(b.phrase)}</h3><p class="m">${esc(b.meaning)}</p>
    <p class="lead" style="margin-top:18px">Here’s an option for this bearing. Does it feel right?</p>
    ${care(b.p2care)}
    <div class="lists">
      <div><h4>How I know I’ve drifted</h4>${pad(b.drift).map((x, i) => `<input type="text" data-l="drift" data-i="${i}" value="${esc(x)}" placeholder="${i ? "Optional" : "A question you can check in a moment"}">`).join("")}</div>
      <div><h4>How I get back on course</h4>${pad(b.back).map((x, i) => `<input type="text" data-l="back" data-i="${i}" value="${esc(x)}" placeholder="${i ? "Optional" : "Something you can do this week"}">`).join("")}</div>
    </div>
    <p class="meta">Edit any line directly, or tell the guide what to change.</p>
    <div class="quick no-print">
      <button class="btn solid" id="ok">Feels right</button>
      <button class="btn" id="tweak">Tweak it</button>
      <button class="btn" id="notme">Not me</button>
    </div>
    <div id="tw" hidden><label class="f" for="fb">What would you change?</label><textarea id="fb" class="short" placeholder="e.g. Less about work. More about my kids."></textarea>
      <div class="row"><button class="btn solid" id="redo">Redraft it</button></div></div>
    <div class="row"><button class="link" id="back">Back</button></div></div>`);
  app.oninput = (e) => { const t = e.target; if (!t.dataset.l) return; const arr = pad(b[t.dataset.l]); arr[t.dataset.i] = t.value; b[t.dataset.l] = arr; save(); };
  const redraft = (feedback) => { b.previous = { drift: b.drift, back: b.back }; b.feedback = feedback; b.drift = null; b.back = null; app.oninput = null; render(); };
  $("#ok").onclick = () => {
    b.drift = b.drift.map((x) => x.trim()).filter(Boolean); b.back = b.back.map((x) => x.trim()).filter(Boolean);
    delete b.previous; delete b.feedback; app.oninput = null; S.p2i++; go("page2");
  };
  $("#tweak").onclick = () => { $("#tw").hidden = false; $("#fb").focus(); };
  $("#redo").onclick = () => { const f = $("#fb").value.trim(); if (f) redraft(f); };
  $("#notme").onclick = () => redraft("Not me. Try a clearly different angle.");
  $("#back").onclick = () => { app.oninput = null; if (S.p2i > 0) { S.p2i--; go("page2"); } else go("purpose"); };
}

// ---------- the wheel ----------
function wheel(purposeText, bearings) {
  const C = 400, R = 386, Rin = 214, Rb = 152, N = bearings.length, per = (2 * Math.PI) / N, a0 = -Math.PI / 2 - per / 2;
  const P = (r, a) => [C + r * Math.cos(a), C + r * Math.sin(a)].map((v) => v.toFixed(1));
  let s = `<svg class="wheel" viewBox="0 0 800 800" role="img" aria-label="My compass wheel"><g fill="none" stroke="#1a1816">`;
  s += `<circle cx="${C}" cy="${C}" r="${R}" stroke-width="3"/><circle cx="${C}" cy="${C}" r="${R - 7}" stroke-width=".8"/>`;
  s += `<circle cx="${C}" cy="${C}" r="${Rin}" stroke-width="2"/><circle cx="${C}" cy="${C}" r="${Rin - 6}" stroke-width=".8"/>`;
  s += `<circle cx="${C}" cy="${C}" r="${Rb}" stroke-width="2"/><circle cx="${C}" cy="${C}" r="${Rb - 5}" stroke-width=".6" stroke-dasharray="1.5 3"/>`;
  for (let k = 0; k < 72; k++) { const a = (k * Math.PI) / 36, [x1, y1] = P(Rb + 3, a), [x2, y2] = P(Rb + (k % 6 ? 8 : 14), a); s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${k % 6 ? .6 : 1.2}"/>`; }
  for (let k = 0; k < N; k++) {
    const a = a0 + k * per, off = 0.0085;
    for (const d of [-off, off]) { const [x1, y1] = P(Rin, a + d * (R / Rin) * 0.6), [x2, y2] = P(R - 7, a + d * 0.6); s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="1.3"/>`; }
  }
  s += `</g>`;
  // the band: the book's pattern
  s += `<defs><path id="bandTop" d="M ${C - 177} ${C} A 177 177 0 0 1 ${C + 177} ${C}"/><path id="bandBot" d="M ${C - 191} ${C} A 191 191 0 0 0 ${C + 191} ${C}"/></defs>`;
  const bandText = (id, t) => `<text font-family="Cormorant Garamond, serif" font-size="19" font-weight="600" letter-spacing="5" fill="#1a1816"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${t}</textPath></text>`;
  s += bandText("bandTop", "BUILD · DRIFT · NOTICE · RETURN") + bandText("bandBot", "MY COMPASS");
  // center
  const cw = 196;
  s += `<foreignObject x="${C - cw / 2}" y="${C - cw / 2}" width="${cw}" height="${cw}"><div xmlns="http://www.w3.org/1999/xhtml" class="pur" style="font-size:${purposeText.length > 70 ? 19 : purposeText.length > 40 ? 22 : 26}px">${esc(purposeText)}</div></foreignObject>`;
  // slices
  // Each label box is axis-aligned inside a rotated wedge: wide at top and bottom, narrower at the sides.
  const rm = (Rin + R) / 2 + 2, depth = (R - Rin) * 0.8;
  const chord = Math.min(2 * rm * Math.sin(per / 2) * 0.72, 220);
  const fs = N <= 4 ? 17 : N <= 6 ? 15.5 : 14;
  bearings.forEach((b, k) => {
    const a = a0 + (k + 0.5) * per, [x, y] = P(rm, a);
    const c2 = Math.cos(a) ** 2, s2 = Math.sin(a) ** 2;
    const w = chord * s2 + Math.min(depth, chord) * c2, h = depth * s2 + Math.max(depth, Math.min(chord, 190)) * c2;
    s += `<foreignObject x="${(x - w / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"><div xmlns="http://www.w3.org/1999/xhtml" class="slice" style="font-size:${fs}px"><div class="num">${k + 1}.</div><div class="ph">${esc(b.phrase)}</div><div class="orn"></div><div class="mn">${esc(b.meaning)}</div></div></foreignObject>`;
  });
  return s + `</svg>`;
}

// ---------- review + send ----------
function review() {
  const list = kept(), F = S.send;
  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  show(`<div class="no-print"><p class="kicker">Your compass</p><h1>Here it is</h1>
    <p class="lead">Two pages. The wheel you steer by, and what to do when you drift. Print it, keep it, change it as you go.</p>
    <div class="row"><button class="btn" id="print">Download PDF</button><button class="link" id="edit">Go back and edit</button></div></div>
    <div class="sheets">
      <section class="sheet"><div class="head"><h2>My Compass</h2><span>${F.name ? esc(F.name) + " · " : ""}${today}</span></div>${wheel(S.purpose, list)}
        <p class="foot2">The Bear Essentials · bearfeldman.com · Every bear needs a compass.</p></section>
      <section class="sheet p2sheet"><div class="head"><h2>When I Drift</h2><span>${esc(S.purpose)}</span></div>
        ${list.map((b, i) => `<div class="b"><div><h3>${i + 1}. ${esc(b.phrase)}</h3><div class="mm">${esc(b.meaning)}</div></div>
          <div><h4>How I know I’ve drifted</h4><ul>${(b.drift || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
          <div><h4>How I get back on course</h4><ul>${(b.back || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div></div>`).join("")}
        <p class="foot2">You do not graduate from them. You return to them.</p></section>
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
      <label class="check"><input type="checkbox" id="c3" ${F.share_answers ? "checked" : ""}><span>Include my answers to the seven questions. It helps Ben write back to the real you.</span></label>
      <label class="f" for="fbk">Beta tester? Tell Ben how this felt. What worked, what felt off, where you got stuck.</label>
      <textarea id="fbk" class="short">${esc(F.feedback)}</textarea>
      <div id="msg"></div>
      <div class="row"><button class="btn solid" id="go">Send my compass to Ben</button></div>
      <p class="privacy"><b>A plain promise.</b> Your compass goes to Ben and is stored so he can read it and write back. It is never sold or shared. Nothing is used in his writing unless you checked the box, and then never with your name. The guide that helped you is Claude, an AI from Anthropic; your answers pass through it to draft suggestions. Until you press send, your words stay in this browser. Want something deleted? Email ben@bearfeldman.com.</p>
    </section>`, true);
  const bind = (id, k, prop = "value") => { const el = $(id); el.oninput = el.onchange = () => { F[k] = el[prop]; save(); }; };
  bind("#nm", "name"); bind("#em", "email"); bind("#ch", "charity"); bind("#fbk", "feedback");
  bind("#c1", "consent_reply", "checked"); bind("#c2", "consent_use", "checked"); bind("#c3", "share_answers", "checked");
  if (window.compassPDFPreload) window.compassPDFPreload();
  const pdfData = () => ({ name: F.name.trim(), date: today, purpose: S.purpose, bearings: list.map((b) => ({ phrase: b.phrase, meaning: b.meaning, drift: b.drift || [], back: b.back || [] })) });
  $("#print").onclick = async () => {
    try { (await window.compassPDF(pdfData())).save("My Compass.pdf"); }
    catch (e) { console.error(e); window.print(); }
  };
  $("#edit").onclick = () => { S.p2i = 0; go("own"); };
  $("#go").onclick = async () => {
    const email = F.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $("#msg").innerHTML = `<p class="err">Add your email so Ben can write back.</p>`; $("#em").focus(); return; }
    if (busy) return; busy = true; $("#go").disabled = true; $("#msg").innerHTML = thinking("Sending…");
    const payload = { ...F, email, compass: { purpose: S.purpose, bearings: list.map((b) => ({ phrase: b.phrase, meaning: b.meaning, domains: b.domains || [], drift: b.drift || [], back: b.back || [], suggested: b.suggested || "" })) }, answers: F.share_answers ? answersFor() : null };
    try {
      try { payload.pdf = (await window.compassPDF(pdfData())).output("datauristring").split(",")[1]; }
      catch (e) { console.error("PDF", e); }
      if (PREVIEW) await new Promise((r) => setTimeout(r, 700));
      else {
        const r = await fetch(API_BASE + "/api/send", { method: "POST", headers: { "Content-Type": "application/json", "X-Beta-Code": CODE }, body: JSON.stringify(payload) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) throw new Error(j.error || "network");
        S.lastSend = { at: new Date().toISOString(), emailed: j.emailed, copied: !!j.copied, email_error: j.email_error || "" };
        if (!j.emailed) console.warn("Saved, but the email to Ben did not go out:", j.email_error);
      }
      busy = false; go("sent");
    } catch (e) {
      busy = false; $("#go").disabled = false;
      $("#msg").innerHTML = `<p class="err">${esc(errText(e))} If it keeps failing, print it to PDF and email it to ben@bearfeldman.com.</p>`;
    }
  };
}

function sent() {
  show(`<div class="center"><img class="art ink hero-art" src="assets/rose.webp" alt="">
    <h1>It’s on its way</h1>
    <p class="lead">Thank you. Ben reads every one.</p>
    ${S.lastSend?.copied ? `<p>A copy is on its way to ${esc(S.send.email)}.</p>` : `<p>Print it or save it as a PDF from the compass page to keep your own copy.</p>`}
    <p>Keep your compass somewhere you’ll see it. Check it when something feels off. You do not graduate from it. You return to it.</p>
    <div class="row" style="justify-content:center"><button class="btn" id="see">See my compass again</button><button class="link" id="restart">Start a new one</button></div></div>`);
  $("#see").onclick = () => go("review");
  $("#restart").onclick = restart;
}

// ---------- preview mode: placeholder replies so the page can be walked without the server ----------
function mock(task, d) {
  const pick = (k) => (d.answers?.[k]?.text || "").split(/[.!?\n]/)[0].trim().slice(0, 60);
  switch (task) {
    case "followup": return { followup: d.text.length < 160 ? "What did that feel like in your body, right in that moment?" : "", care: "" };
    case "propose": case "revise": return { care: "", bearings: [
      { phrase: "Build it from scratch", meaning: "I come alive when I make something real with my own hands.", domains: ["Purpose", "Vitality"], drawn_from: pick("alive") || "the basement" },
      { phrase: "Tell it straight", meaning: "The true story is enough. I don't need to make myself bigger.", domains: ["Integrity"], drawn_from: pick("hollow") || "the prince" },
      { phrase: "Gather the crew", meaning: "I'm at my best pulling people into something worth doing.", domains: ["Connection", "Contribution"], drawn_from: pick("thanks") || "organizing" },
      { phrase: "Outside before noon", meaning: "Moving in the woods keeps my head clear and my body honest.", domains: ["Vitality"], drawn_from: pick("tuesday") || "my Tuesday" },
      ...(task === "revise" ? [{ phrase: "Lead with heart", meaning: "Responsibility comes easy. Compassion is the work.", domains: ["Contribution"], drawn_from: d.missed.slice(0, 60) }] : []) ] };
    case "domain": return { care: "", bearing: { phrase: d.domain === "Joy" ? "Catch the joy" : "Build on what remains", meaning: d.domain === "Joy" ? "Notice the good moments and write them down before they slip." : "When things fall apart, start with what still works.", domains: [d.domain], drawn_from: "" } };
    case "purpose": return { care: "", options: ["Build things that bring people together outdoors.", "Live wide awake and bring my people with me.", "Leave every trail a little better than I found it."] };
    case "page2": return { care: "", drift: d.feedback ? ["Have I made anything with my hands this month?", "Am I talking about projects instead of starting them?"] : ["Am I building something I chose?", "When did I last lose track of time making something?", "Am I waiting to be ready?"], back: ["Pick one small project and start it this week.", "Block a Saturday morning for the shop.", "Call a friend to help me build it."] };
  }
}

if (PREVIEW) { const b = $("#banner"); b.hidden = false; b.textContent = "Preview mode. The guide’s replies here are placeholders, not real reads of your answers."; }
render();
})();
