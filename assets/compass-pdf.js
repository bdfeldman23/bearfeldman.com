// Draws the one-page compass as a real PDF in the reader's browser (jsPDF, fonts embedded).
// window.compassPDF({ name, date, mission, values[5], mnemonic, pies:[{domain, sentence}] }) -> Promise<jsPDF doc>
(() => {
"use strict";
const BASE = "assets/pdf/";
const INK = [26, 24, 22], SOFT = [91, 84, 76];
let ready = null;

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("load " + src)); document.head.appendChild(s); });
}
async function b64(url) {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}
function load() {
  if (!ready) ready = (async () => {
    if (!window.jspdf) await loadScript(BASE + "jspdf.umd.min.js");
    const [a, b, c] = await Promise.all(["cg-700.ttf", "cg-500i.ttf", "eb-400.ttf"].map((f) => b64(BASE + f)));
    return { a, b, c };
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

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

async function compassPDF(d) {
  const f = await load();
  const doc = new window.jspdf.jsPDF({ unit: "pt", format: "letter", compress: true });
  doc.addFileToVFS("cg-700.ttf", f.a); doc.addFont("cg-700.ttf", "CormorantBold", "normal");
  doc.addFileToVFS("cg-500i.ttf", f.b); doc.addFont("cg-500i.ttf", "CormorantItalic", "normal");
  doc.addFileToVFS("eb-400.ttf", f.c); doc.addFont("eb-400.ttf", "EBGaramond", "normal");
  doc.setProperties({ title: "My Compass", author: d.name || "", creator: "bearfeldman.com" });
  const W = 612, M = 44;
  const font = (fam, size, col = INK) => { doc.setFont(fam, "normal"); doc.setFontSize(size); doc.setTextColor(...col); };

  // header
  font("CormorantBold", 26); doc.text("My Compass", M, 64);
  font("CormorantItalic", 11, SOFT); doc.text(["First draft", d.name, d.date].filter(Boolean).join(" · "), W - M, 64, { align: "right", maxWidth: 320 });
  doc.setDrawColor(...INK); doc.setLineWidth(0.8); doc.line(M, 74, W - M, 74);

  // the wheel: mission, values and mnemonic in the center; seven domains around it
  const cx = W / 2, cy = 410, R = 262, k = R / 386, Rin = 232 * k, Rb = 200 * k;
  const pies = d.pies, N = pies.length || 7, per = (2 * Math.PI) / N, a0 = -Math.PI / 2 - per / 2;
  const P = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  doc.setDrawColor(...INK);
  const ring = (r, w) => { doc.setLineWidth(w); doc.circle(cx, cy, r, "S"); };
  ring(R, 2); ring(R - 4.5, 0.6); ring(Rin, 1.4); ring(Rin - 3.5, 0.6); ring(Rb, 1.2);
  doc.setLineDashPattern([1, 2], 0); ring(Rb - 3, 0.4); doc.setLineDashPattern([], 0);
  doc.setLineWidth(0.9);
  for (let s = 0; s < N; s++) {
    const a = a0 + s * per, nx = -Math.sin(a), ny = Math.cos(a);
    for (const o of [-1.7, 1.7]) { const [x1, y1] = P(Rin, a), [x2, y2] = P(R - 4.5, a); doc.line(x1 + nx * o, y1 + ny * o, x2 + nx * o, y2 + ny * o); }
  }
  // band lettering, set one character at a time along the arc
  const arcText = (txt, r, top) => {
    font("CormorantBold", 8.5); const sp = 2.4;
    const widths = [...txt].map((ch) => doc.getTextWidth(ch) + sp), total = widths.reduce((x, y) => x + y, 0) - sp;
    let th = top ? -Math.PI / 2 - total / r / 2 : Math.PI / 2 + total / r / 2;
    [...txt].forEach((ch, i) => {
      const [x, y] = P(r, th), deg = (th * 180) / Math.PI;
      doc.text(ch, x, y, { angle: top ? -(deg + 90) : 90 - deg });
      th += (top ? 1 : -1) * widths[i] / r;
    });
  };
  const bandMid = (Rb + Rin) / 2;
  arcText("BUILD · DRIFT · NOTICE · RETURN", bandMid - 3, true);
  arcText("A FIRST DRAFT", bandMid + 3, false);

  // center: mission, then the five values, then the mnemonic; shrink together until it fits
  const cw = Rb * 1.5, ch = Rb * 1.12;
  const values = (d.values || []).join("  ·  ").toUpperCase();
  let z = 1, ml, vl, nl, total;
  for (; z > 0.5; z -= 0.04) {
    font("CormorantItalic", 15 * z); ml = doc.splitTextToSize(d.mission || "", cw);
    font("CormorantBold", 9.5 * z); vl = doc.splitTextToSize(values, cw * 0.95);
    font("CormorantItalic", 11 * z); nl = d.mnemonic ? doc.splitTextToSize(d.mnemonic, cw * 0.9) : [];
    total = ml.length * 15 * z * 1.15 + 12 * z + vl.length * 9.5 * z * 1.35 + (nl.length ? 5 * z + nl.length * 11 * z * 1.2 : 0);
    if (total <= ch) break;
  }
  let y = cy - total / 2;
  font("CormorantItalic", 15 * z); ml.forEach((ln) => { y += 15 * z * 1.15; doc.text(ln, cx, y - 15 * z * 0.25, { align: "center" }); });
  y += 6 * z; doc.setLineWidth(0.5); doc.line(cx - cw * 0.18, y, cx + cw * 0.18, y); y += 6 * z;
  font("CormorantBold", 9.5 * z); vl.forEach((ln) => { y += 9.5 * z * 1.35; doc.text(ln, cx, y - 9.5 * z * 0.3, { align: "center", charSpace: 0.6 * z }); });
  if (nl.length) { y += 5 * z; font("CormorantItalic", 11 * z, SOFT); nl.forEach((ln) => { y += 11 * z * 1.2; doc.text(ln, cx, y - 11 * z * 0.25, { align: "center" }); }); }

  // the seven slices
  pies.forEach((p, s) => {
    const a = a0 + (s + 0.5) * per, B = fitBox(a, per, Rin, R - 4.5, 6, (p.sentence || "").length, p.domain.length), x = cx + B.dx, yc = cy + B.dy, w = B.w, h = B.h;
    const name = p.domain.toUpperCase();
    let fs = 11, sl, tot;
    for (; fs > 6; fs -= 0.25) {
      font("CormorantItalic", fs); sl = doc.splitTextToSize(p.sentence || "", w);
      tot = 10 + 9 + sl.length * fs * 1.18;
      if (tot <= h) break;
    }
    let yy = yc - tot / 2;
    font("CormorantBold", 9); doc.text(name, x, yy + 8, { align: "center", charSpace: 1 }); yy += 10;
    yy += 4; doc.setLineWidth(0.5); doc.line(x - w * 0.22, yy, x + w * 0.22, yy);
    doc.setFillColor(255, 255, 255); const dm = 2.2; doc.lines([[dm, dm], [dm, -dm], [-dm, -dm], [-dm, dm]], x - dm, yy, [1, 1], "FD", true);
    yy += 5;
    font("CormorantItalic", fs); sl.forEach((ln) => { yy += fs * 1.18; doc.text(ln, x, yy - fs * 0.22, { align: "center" }); });
  });

  // footer: the first-draft reminder (draft wording for Ben)
  font("CormorantItalic", 12); doc.text("This is a first draft. Live with it. Notice what’s off. Change it.", W / 2, 712, { align: "center" });
  font("CormorantItalic", 9.5, SOFT); doc.text("The Bear Essentials · bearfeldman.com · You do not graduate from it. You return to it.", W / 2, 752, { align: "center" });
  return doc;
}

window.compassPDF = compassPDF;
window.compassPDFPreload = () => load().catch(() => {});
})();
