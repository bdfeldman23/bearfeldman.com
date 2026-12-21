// Draws the two-page compass as a real PDF in the reader's browser (jsPDF, fonts embedded).
// window.compassPDF({ name, date, purpose, bearings:[{phrase, meaning, drift[], back[]}] }) -> Promise<jsPDF doc>
(() => {
"use strict";
const BASE = "assets/pdf/";
const INK = [26, 24, 22], SOFT = [91, 84, 76], RULE = [207, 195, 179];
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

async function compassPDF(d) {
  const f = await load();
  const doc = new window.jspdf.jsPDF({ unit: "pt", format: "letter", compress: true });
  doc.addFileToVFS("cg-700.ttf", f.a); doc.addFont("cg-700.ttf", "CormorantBold", "normal");
  doc.addFileToVFS("cg-500i.ttf", f.b); doc.addFont("cg-500i.ttf", "CormorantItalic", "normal");
  doc.addFileToVFS("eb-400.ttf", f.c); doc.addFont("eb-400.ttf", "EBGaramond", "normal");
  doc.setProperties({ title: "My Compass", author: d.name || "", creator: "bearfeldman.com" });
  const W = 612, M = 44;
  const font = (fam, size, col = INK) => { doc.setFont(fam, "normal"); doc.setFontSize(size); doc.setTextColor(...col); };
  const header = (title, right) => {
    font("CormorantBold", 26); doc.text(title, M, 64);
    font("CormorantItalic", 11, SOFT); doc.text(right, W - M, 64, { align: "right", maxWidth: 300 });
    doc.setDrawColor(...INK); doc.setLineWidth(0.8); doc.line(M, 74, W - M, 74);
  };
  const footer = (t) => { font("CormorantItalic", 9.5, SOFT); doc.text(t, W / 2, 752, { align: "center" }); };

  // ---------- page 1: the wheel ----------
  header("My Compass", [d.name, d.date].filter(Boolean).join(" · "));
  const cx = W / 2, cy = 418, R = 254, k = R / 386, Rin = 214 * k, Rb = 152 * k;
  const N = d.bearings.length, per = (2 * Math.PI) / N, a0 = -Math.PI / 2 - per / 2;
  const P = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  doc.setDrawColor(...INK);
  const ring = (r, w) => { doc.setLineWidth(w); doc.circle(cx, cy, r, "S"); };
  ring(R, 2); ring(R - 4.5, 0.6); ring(Rin, 1.4); ring(Rin - 4, 0.6); ring(Rb, 1.4);
  doc.setLineDashPattern([1, 2], 0); ring(Rb - 3, 0.4); doc.setLineDashPattern([], 0);
  for (let t = 0; t < 72; t++) {
    const a = (t * Math.PI) / 36, [x1, y1] = P(Rb + 1.5, a), [x2, y2] = P(Rb + (t % 6 ? 4.5 : 8), a);
    doc.setLineWidth(t % 6 ? 0.4 : 0.8); doc.line(x1, y1, x2, y2);
  }
  doc.setLineWidth(0.9);
  for (let s = 0; s < N; s++) {
    const a = a0 + s * per, nx = -Math.sin(a), ny = Math.cos(a);
    for (const o of [-1.7, 1.7]) { const [x1, y1] = P(Rin, a), [x2, y2] = P(R - 4.5, a); doc.line(x1 + nx * o, y1 + ny * o, x2 + nx * o, y2 + ny * o); }
  }
  // band lettering, set one character at a time along the arc
  const arcText = (txt, r, top) => {
    font("CormorantBold", 9.5); const sp = 2.6;
    const widths = [...txt].map((ch) => doc.getTextWidth(ch) + sp), total = widths.reduce((x, y) => x + y, 0) - sp;
    let th = top ? -Math.PI / 2 - total / r / 2 : Math.PI / 2 + total / r / 2;
    [...txt].forEach((ch, i) => {
      const [x, y] = P(r, th), deg = (th * 180) / Math.PI;
      doc.text(ch, x, y, { angle: top ? -(deg + 90) : 90 - deg });
      th += (top ? 1 : -1) * widths[i] / r;
    });
  };
  arcText("BUILD · DRIFT · NOTICE · RETURN", Rb + 12, true);
  arcText("MY COMPASS", Rin - 12, false);
  // purpose at the center
  const fitBlock = (lines, size, lead) => lines.length * size * lead;
  let ps = 16, pl;
  for (; ps > 9; ps -= 0.5) { font("CormorantItalic", ps); pl = doc.splitTextToSize(d.purpose || "", (Rb - 6) * 1.35); if (fitBlock(pl, ps, 1.15) <= (Rb - 6) * 1.3) break; }
  font("CormorantItalic", ps);
  let py = cy - fitBlock(pl, ps, 1.15) / 2 + ps * 0.8;
  pl.forEach((ln) => { doc.text(ln, cx, py, { align: "center" }); py += ps * 1.15; });
  // the slices
  const rm = (Rin + R) / 2 + 1, depth = (R - Rin) * 0.82, chord = Math.min(2 * rm * Math.sin(per / 2) * 0.74, 150);
  d.bearings.forEach((b, s) => {
    const a = a0 + (s + 0.5) * per, [x, y] = P(rm, a), c2 = Math.cos(a) ** 2, s2 = Math.sin(a) ** 2;
    const w = chord * s2 + Math.min(depth, chord) * 0.88 * c2, h = depth * s2 + Math.max(depth, Math.min(chord, 120)) * c2;
    let fs = N <= 4 ? 15 : N <= 6 ? 13.5 : 12.5, ph, mn, total;
    for (; fs > 7; fs -= 0.5) {
      font("CormorantBold", fs); ph = doc.splitTextToSize(b.phrase, w);
      font("CormorantItalic", fs * 0.78); mn = doc.splitTextToSize(b.meaning, w);
      total = 9 + ph.length * fs * 1.05 + 9 + mn.length * fs * 0.78 * 1.2;
      if (total <= h) break;
    }
    let yy = y - total / 2;
    font("CormorantBold", 8.5); doc.text(`${s + 1}.`, x, yy + 6.5, { align: "center" }); yy += 9;
    font("CormorantBold", fs); ph.forEach((ln) => { yy += fs * 1.05; doc.text(ln, x, yy - fs * 0.22, { align: "center" }); });
    yy += 4.5; doc.setLineWidth(0.5); doc.line(x - w * 0.27, yy, x + w * 0.27, yy);
    doc.setFillColor(255, 255, 255); const dm = 2.4; doc.lines([[dm, dm], [dm, -dm], [-dm, -dm], [-dm, dm]], x - dm, yy, [1, 1], "FD", true);
    yy += 4.5;
    font("CormorantItalic", fs * 0.78); mn.forEach((ln) => { yy += fs * 0.78 * 1.2; doc.text(ln, x, yy - fs * 0.2, { align: "center" }); });
  });
  footer("The Bear Essentials · bearfeldman.com · Every bear needs a compass.");

  // ---------- page 2: when I drift ----------
  doc.addPage();
  header("When I Drift", d.purpose || "");
  const colW = (W - 2 * M - 24) / 2;
  // Pick the largest type size that fits page 2 on one sheet; past the smallest, it runs onto more pages.
  const sizes = [1, 0.94, 0.88, 0.82];
  const layout = (z, draw) => {
    let y = 96;
    const T = 15 * z, Mn = 11.5 * z, L = 10 * z, LH = 12.5 * z, H = 7.5 * z;
    const listH = (items) => { font("EBGaramond", L); return items.reduce((t, it) => t + doc.splitTextToSize(it, colW - 10).length * LH + 2 * z, 0); };
    d.bearings.forEach((b, i) => {
      font("CormorantBold", T); const tl = doc.splitTextToSize(`${i + 1}. ${b.phrase}`, W - 2 * M);
      font("CormorantItalic", Mn); const ml = doc.splitTextToSize(b.meaning, W - 2 * M);
      const need = 16 * z + tl.length * T * 1.13 + ml.length * Mn * 1.22 + 19 * z + Math.max(listH(b.drift || []), listH(b.back || [])) + 4 * z;
      if (draw && y + need > 735) { footer("You do not graduate from them. You return to them."); doc.addPage(); header("When I Drift", d.purpose || ""); y = 96; }
      if (!draw) { y += need; return; }
      doc.setDrawColor(...RULE); doc.setLineWidth(0.6); doc.line(M, y, W - M, y); y += 16 * z;
      font("CormorantBold", T); tl.forEach((ln) => { doc.text(ln, M, y); y += T * 1.13; });
      font("CormorantItalic", Mn, SOFT); ml.forEach((ln) => { doc.text(ln, M, y - 2); y += Mn * 1.22; });
      const col = (title, items, x) => {
        let yy = y + 5 * z; font("EBGaramond", H, SOFT); doc.text(title, x, yy, { charSpace: 0.9 }); yy += 14 * z;
        font("EBGaramond", L);
        items.forEach((it) => { const ls = doc.splitTextToSize(it, colW - 10); doc.text("•", x, yy); ls.forEach((ln) => { doc.text(ln, x + 9, yy); yy += LH; }); yy += 2 * z; });
        return yy;
      };
      const y1 = col("HOW I KNOW I'VE DRIFTED", b.drift || [], M), y2 = col("HOW I GET BACK ON COURSE", b.back || [], M + colW + 24);
      y = Math.max(y1, y2) + 4 * z;
    });
    return y;
  };
  const z = sizes.find((zz) => layout(zz, false) <= 735) || sizes[sizes.length - 1];
  layout(z, true);
  footer("You do not graduate from them. You return to them.");
  return doc;
}

window.compassPDF = compassPDF;
window.compassPDFPreload = () => load().catch(() => {});
})();
