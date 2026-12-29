"use strict";
(function () {
  const D = window.__TR_DATA || JSON.parse(document.getElementById("data").textContent);   // telefon dodá data z úložiště
  const NS = "http://www.w3.org/2000/svg";
  const tip = document.getElementById("tip");
  const DNY = ["Ne", "Po", "Út", "St", "Čt", "Pá", "So"];
  const DNY_DLOUHE = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];
  const STAV = {
    zelena: { label: "Zelená", ico: "✓", color: "var(--good)", text: "Plánovaná jednotka." },
    oranzova: { label: "Oranžová", ico: "!", color: "var(--warn)", text: "Oranžová verze: intenzita zůstává, objem −30–50 %, delší pauzy." },
    cervena: { label: "Červená", ico: "✕", color: "var(--crit)", text: "Těžkou jednotku vyměnit za lehkou nebo volno." },
    nevim: { label: "Chybí data", ico: "?", color: "var(--unknown)", text: "Chybí spánek nebo únava a energie – doplň check-in." },
  };
  const TYP = { akcelerace: "Akcelerace", max_rychlost: "Max. rychlost", rychlostni_vytrvalost: "Rychlostní vytrvalost",
    specialni_vytrvalost: "Speciální vytrvalost", technika: "Technika", tempo: "Tempo", kopce: "Kopce",
    posilovna: "Posilovna", plyometrie: "Plyometrie", regenerace: "Regenerace", jine: "Jiné" };

  // ---------- pomocníci ----------
  const pd = (s) => new Date(s + "T00:00:00Z");
  const fmtD = (s) => { const d = pd(s); return `${d.getUTCDate()}. ${d.getUTCMonth() + 1}.`; };
  const fmtDY = (s) => { const d = pd(s); return `${d.getUTCDate()}. ${d.getUTCMonth() + 1}. ${d.getUTCFullYear()}`; };
  const num = (v, nd = 1) => (v === null || v === undefined) ? "–" :
    Number(v).toLocaleString("cs-CZ", { minimumFractionDigits: 0, maximumFractionDigits: nd });
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function el(tag, attrs = {}, html = "") {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (html) e.innerHTML = html;
    return e;
  }
  function svg(tag, attrs = {}) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  }
  function card(parent, cls, title, sub) {
    const c = el("div", { class: "card " + cls });
    if (title) c.appendChild(el("h2", {}, esc(title)));
    if (sub) c.appendChild(el("p", { class: "muted", style: "margin:-6px 0 10px;font-size:12.5px" }, esc(sub)));
    parent.appendChild(c);
    return c;
  }
  function empty(c, text = "Zatím bez dat") { c.appendChild(el("div", { class: "empty" }, esc(text))); }
  function legend(c, items) {
    const l = el("div", { class: "legend" });
    items.forEach(([label, color]) => l.appendChild(el("span", {}, `<i style="background:${color}"></i>${esc(label)}`)));
    c.appendChild(l);
  }
  function table(c, cols, rows, summary = "Zobrazit tabulku") {
    const det = el("details");
    det.appendChild(el("summary", {}, esc(summary)));
    const t = el("table");
    t.appendChild(el("thead", {}, "<tr>" + cols.map((x) => `<th class="${x.num ? "num" : ""}">${esc(x.label)}</th>`).join("") + "</tr>"));
    const tb = el("tbody");
    rows.forEach((r) => tb.appendChild(el("tr", {}, cols.map((x) => `<td class="${x.num ? "num" : ""}">${esc(x.f ? x.f(r) : r[x.key])}</td>`).join(""))));
    t.appendChild(tb);
    det.appendChild(t);
    c.appendChild(det);
  }
  function showTip(evt, html) {
    tip.innerHTML = html;
    tip.classList.add("on");
    const x = Math.min(evt.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
    const y = Math.max(evt.clientY - tip.offsetHeight - 12, 8);
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  const hideTip = () => tip.classList.remove("on");
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }
  // kulaté dílky osy (1, 2, 2,5, 5 × 10^n) uvnitř rozsahu
  function niceStep(span, n) {
    const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  function ticks(lo, hi, n = 4) {
    if (!(hi > lo)) return [lo];
    const st = niceStep(hi - lo, n), out = [];
    for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + 1e-9; v += st) out.push((Math.round(v * 1e6) / 1e6) || 0);
    return out;
  }
  function roundTopRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    if (h <= 0) return "";
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }

  // ---------- grafy ----------
  // Na úzké obrazovce telefonu by se široký graf zmenšil i s písmem; hooks.sirkaGrafu mu dá strop.
  const sirka = (w) => Math.min(w, hooks.sirkaGrafu || w);
  // Sloupce: items [{label, segs:[{v,color,name}], tip}] – jeden i skládaný sloupec.
  function bars(c, items, o = {}) {
    const W = sirka(o.width || 560), H = o.height || 190, L = 36, B = hooks.sirkaGrafu ? 30 : 22, T = 8;
    const tot = items.map((it) => it.segs.reduce((a, s) => a + (s.v || 0), 0));
    const max = o.max || niceMax(Math.max(0, ...tot));
    const tk = ticks(0, max, 4);
    const s = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": o.aria || "sloupcový graf" });
    const g = svg("g", { class: "grid" });
    tk.forEach((t) => {
      const y = T + (H - T - B) * (1 - t / max);
      g.appendChild(svg("line", { x1: L, x2: W, y1: y, y2: y }));
      const tx = svg("text", { x: L - 6, y: y + 3.5, "text-anchor": "end" }); tx.textContent = num(t, 1); s.appendChild(tx);
    });
    s.appendChild(g);
    const n = items.length || 1, slot = (W - L) / n, bw = Math.max(6, Math.min(o.barW || 26, slot * 0.6));
    items.forEach((it, i) => {
      const x = L + slot * i + (slot - bw) / 2;
      let y0 = H - B;
      const visible = it.segs.filter((sg) => sg.v > 0);
      visible.forEach((sg, j) => {
        const h = (H - T - B) * sg.v / max;
        const top = j === visible.length - 1;
        const gap = j > 0 ? 2 : 0;
        const p = top ? svg("path", { d: roundTopRect(x, y0 - h, bw, h - gap, 4), fill: sg.color })
          : svg("rect", { x, y: y0 - h, width: bw, height: Math.max(0, h - gap), fill: sg.color });
        s.appendChild(p);
        y0 -= h;
      });
      if (!visible.length && it.zero) {
        s.appendChild(svg("rect", { x, y: H - B - 2, width: bw, height: 2, fill: "var(--line)" }));
      }
      const lb = svg("text", { x: L + slot * i + slot / 2, y: H - 6, "text-anchor": "middle" });
      lb.textContent = it.label; s.appendChild(lb);
      const hit = svg("rect", { class: "hit", x: L + slot * i, y: T, width: slot, height: H - T - B });
      hit.addEventListener("mousemove", (e) => showTip(e, it.tip));
      hit.addEventListener("mouseleave", hideTip);
      if (it.klik) { hit.style.cursor = "pointer"; hit.addEventListener("click", it.klik); }
      s.appendChild(hit);
    });
    c.appendChild(s);
  }

  // Čáry v čase: series [{name, color, pts:[{x:"YYYY-MM-DD", y}]}], o.band [{x, lo, hi}]
  function lines(c, dates, series, o = {}) {
    const W = sirka(o.width || 560), H = o.height || 190, L = 36, B = hooks.sirkaGrafu ? 30 : 22, T = 10, R = 8;
    const all = series.flatMap((sr) => sr.pts.map((p) => p.y)).concat((o.band || []).flatMap((b) => [b.lo, b.hi]))
      .filter((v) => v !== null && v !== undefined);
    if (!all.length) { empty(c); return; }
    let lo = o.yMin !== undefined ? o.yMin : Math.min(...all), hi = o.yMax !== undefined ? o.yMax : Math.max(...all);
    if (o.yMin === undefined) { const pad = (hi - lo) * 0.15 || 1, st = niceStep(hi - lo + 2 * pad, 4); lo = Math.floor((lo - pad) / st) * st; hi = Math.ceil((hi + pad) / st) * st; }
    const X = (i) => L + (W - L - R) * (dates.length === 1 ? 0.5 : i / (dates.length - 1));
    const Y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
    const s = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": o.aria || "čárový graf" });
    const g = svg("g", { class: "grid" });
    ticks(lo, hi, 4).forEach((t) => {
      g.appendChild(svg("line", { x1: L, x2: W - R, y1: Y(t), y2: Y(t) }));
      const tx = svg("text", { x: L - 6, y: Y(t) + 3.5, "text-anchor": "end" }); tx.textContent = num(t, 1); s.appendChild(tx);
    });
    s.appendChild(g);
    const idx = Object.fromEntries(dates.map((d, i) => [d, i]));
    if (o.band) {
      let dTop = "", dBot = "", started = false;
      const pts = o.band.filter((b) => b.lo !== null && b.hi !== null && idx[b.x] !== undefined);
      pts.forEach((b, k) => { dTop += `${k ? "L" : "M"}${X(idx[b.x])},${Y(b.hi)}`; started = true; });
      pts.slice().reverse().forEach((b) => { dBot += `L${X(idx[b.x])},${Y(b.lo)}`; });
      if (started) s.appendChild(svg("path", { d: dTop + dBot + "Z", fill: "var(--band)" }));
    }
    const step = Math.max(1, Math.ceil(dates.length / (hooks.sirkaGrafu ? 5 : 8))), konec = dates.length - 1;
    dates.forEach((d, i) => {
      if (i % step && i !== konec) return;
      if (hooks.sirkaGrafu && i !== konec && konec - i < step * .7) return;   // poslední popisek má přednost
      const tx = svg("text", { x: X(i), y: H - 6, "text-anchor": "middle" }); tx.textContent = fmtD(d); s.appendChild(tx);
    });
    series.forEach((sr) => {
      let d = "", pen = false;
      const byX = Object.fromEntries(sr.pts.map((p) => [p.x, p.y]));
      dates.forEach((x, i) => {
        const v = byX[x];
        if (v === null || v === undefined) { pen = false; return; }
        d += `${pen ? "L" : "M"}${X(i)},${Y(v)}`; pen = true;
      });
      s.appendChild(svg("path", { d, fill: "none", stroke: sr.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      dates.forEach((x, i) => {
        const v = byX[x];
        if (v === null || v === undefined) return;
        const prev = byX[dates[i - 1]], next = byX[dates[i + 1]];
        if ((prev === null || prev === undefined) && (next === null || next === undefined))
          s.appendChild(svg("circle", { cx: X(i), cy: Y(v), r: 3, fill: sr.color }));
      });
    });
    const cross = svg("line", { y1: T, y2: H - B, stroke: "var(--muted)", "stroke-dasharray": "3 3", opacity: 0 });
    s.appendChild(cross);
    const hit = svg("rect", { class: "hit", x: L, y: T, width: W - L - R, height: H - T - B });
    hit.addEventListener("mousemove", (e) => {
      const r = s.getBoundingClientRect();
      const px = (e.clientX - r.left) * W / r.width;
      const i = Math.max(0, Math.min(dates.length - 1, Math.round((px - L) / ((W - L - R) / Math.max(1, dates.length - 1)))));
      cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("opacity", 0.6);
      const rows = series.map((sr) => {
        const p = sr.pts.find((q) => q.x === dates[i]);
        return `<span class="dot" style="background:${sr.color}"></span> ${esc(sr.name)}: <b>${p && p.y !== null ? num(p.y, 1) : "–"}</b>${o.unit ? " " + o.unit : ""}`;
      });
      const b = (o.band || []).find((q) => q.x === dates[i]);
      if (b && b.lo !== null) rows.push(`pásmo ${num(b.lo)}–${num(b.hi)}`);
      showTip(e, `<b>${fmtDY(dates[i])}</b><br>${rows.join("<br>")}`);
    });
    hit.addEventListener("mouseleave", () => { cross.setAttribute("opacity", 0); hideTip(); });
    s.appendChild(hit);
    c.appendChild(s);
  }

  // Body v čase (časy úseků): pts [{x, y, shape, color, op, tip}]
  function scatter(c, pts, o = {}) {
    const W = o.width || 760, H = o.height || 260, L = 42, B = 22, T = 10, R = 10;
    if (!pts.length) { empty(c); return; }
    const xs = pts.map((p) => pd(p.x).getTime()), ys = pts.map((p) => p.y);
    let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) { x0 -= 864e5 * 15; x1 += 864e5 * 15; }
    const pad = (Math.max(...ys) - Math.min(...ys)) * 0.12 || 0.2;
    const st = niceStep(Math.max(...ys) - Math.min(...ys) + 2 * pad, 4);
    const lo = Math.floor((Math.min(...ys) - pad) / st) * st, hi = Math.ceil((Math.max(...ys) + pad) / st) * st;
    const X = (t) => L + (W - L - R) * (t - x0) / (x1 - x0);
    const Y = (v) => T + (H - T - B) * (o.vyssiLepsi ? 1 - (v - lo) / (hi - lo) : (v - lo) / (hi - lo));   // čas: nižší = výš
    const s = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": o.aria || "časy v čase" });
    const g = svg("g", { class: "grid" });
    ticks(lo, hi, 4).forEach((t) => {
      g.appendChild(svg("line", { x1: L, x2: W - R, y1: Y(t), y2: Y(t) }));
      const tx = svg("text", { x: L - 6, y: Y(t) + 3.5, "text-anchor": "end" }); tx.textContent = num(t, 2); s.appendChild(tx);
    });
    s.appendChild(g);
    const yrs = []; for (let y = new Date(x0).getUTCFullYear(); y <= new Date(x1).getUTCFullYear(); y++) yrs.push(y);
    yrs.forEach((y) => {
      const t = Date.UTC(y, 0, 1); if (t < x0 || t > x1) return;
      const tx = svg("text", { x: X(t), y: H - 6, "text-anchor": "middle" }); tx.textContent = String(y); s.appendChild(tx);
      s.appendChild(svg("line", { x1: X(t), x2: X(t), y1: T, y2: H - B, stroke: "var(--grid)" }));
    });
    pts.forEach((p) => {
      const cx = X(pd(p.x).getTime()), cy = Y(p.y);
      const m = p.shape === "diamond"
        ? svg("path", { d: `M${cx},${cy - 6}L${cx + 6},${cy}L${cx},${cy + 6}L${cx - 6},${cy}Z`, fill: p.color, stroke: "var(--card)", "stroke-width": 2, opacity: p.op })
        : svg("circle", { cx, cy, r: 5, fill: p.hollow ? "var(--card)" : p.color, stroke: p.hollow ? p.color : "var(--card)", "stroke-width": 2, opacity: p.op });
      s.appendChild(m);
      const hit = svg("circle", { class: "hit", cx, cy, r: 10 });
      hit.addEventListener("mousemove", (e) => showTip(e, p.tip));
      hit.addEventListener("mouseleave", hideTip);
      s.appendChild(hit);
    });
    c.appendChild(s);
  }

  function donut(c, frac, center, sub) {
    const s = svg("svg", { class: "chart", viewBox: "0 0 160 160", style: "max-width:170px;margin:0 auto", role: "img", "aria-label": center });
    const r = 62, C = 2 * Math.PI * r;
    s.appendChild(svg("circle", { cx: 80, cy: 80, r, fill: "none", stroke: "var(--grid)", "stroke-width": 14 }));
    const defs = svg("defs"); const lg = svg("linearGradient", { id: "dg", x1: 0, y1: 0, x2: 1, y2: 1 });
    lg.appendChild(svg("stop", { offset: "0", "stop-color": "#7b5cff" })); lg.appendChild(svg("stop", { offset: "1", "stop-color": "#5b8cff" }));
    defs.appendChild(lg); s.appendChild(defs);
    s.appendChild(svg("circle", { cx: 80, cy: 80, r, fill: "none", stroke: "url(#dg)", "stroke-width": 14, "stroke-linecap": "round",
      "stroke-dasharray": `${C * Math.max(0.01, Math.min(1, frac))} ${C}`, transform: "rotate(-90 80 80)" }));
    const t1 = svg("text", { x: 80, y: 80, "text-anchor": "middle", style: "font-size:26px;font-weight:700;fill:var(--text)" }); t1.textContent = center;
    const t2 = svg("text", { x: 80, y: 100, "text-anchor": "middle" }); t2.textContent = sub;
    s.appendChild(t1); s.appendChild(t2);
    c.appendChild(s);
  }

  // Mapa těla: oblasti zepředu a zezadu, úroveň 1 = svalovina (DOMS), 2 = bolest < 5, 3 = bolest ≥ 5
  const REGIONY = {
    stehno_predni: [["F", "M58,150h18v62h-18z"], ["F", "M84,150h18v62h-18z"]],
    hamstring: [["Z", "M158,150h18v62h-18z"], ["Z", "M184,150h18v62h-18z"]],
    lytko: [["F", "M60,218h14v56h-14z"], ["F", "M86,218h14v56h-14z"], ["Z", "M160,218h14v56h-14z"], ["Z", "M186,218h14v56h-14z"]],
    achillovka: [["Z", "M163,276h8v14h-8z"], ["Z", "M189,276h8v14h-8z"]],
    trislo: [["F", "M72,138h16v14h-16z"]],
    hyzde: [["Z", "M158,124h44v26h-44z"]],
    zada: [["Z", "M156,64h48v58h-48z"]],
    trup: [["F", "M56,64h48v72h-48z"]],
    rameno: [["F", "M40,62h16v20h-16z"], ["F", "M104,62h16v20h-16z"], ["Z", "M140,62h16v20h-16z"], ["Z", "M204,62h16v20h-16z"]],
    paze: [["F", "M38,84h14v60h-14z"], ["F", "M108,84h14v60h-14z"], ["Z", "M138,84h14v60h-14z"], ["Z", "M208,84h14v60h-14z"]],
    chodidlo: [["F", "M58,278h18v10h-18z"], ["F", "M84,278h18v10h-18z"]],
  };
  const ALIAS = { nohy: ["stehno_predni", "hamstring", "lytko"], stehno: ["stehno_predni"], stehna: ["stehno_predni"],
    kvadriceps: ["stehno_predni"], hamstring: ["hamstring"], lytko: ["lytko"], lytka: ["lytko"], achillovka: ["achillovka"],
    trislo: ["trislo"], adduktor: ["trislo"], hyzde: ["hyzde"], kycel: ["trislo", "hyzde"], panev: ["trislo", "hyzde"],
    zada: ["zada"], trup: ["trup"], bricho: ["trup"], rameno: ["rameno"], ramena: ["rameno"], paze: ["paze"], chodidlo: ["chodidlo"] };
  function regionsFor(misto) {
    const m = String(misto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const key = Object.keys(ALIAS).find((k) => m.startsWith(k));
    return key ? ALIAS[key] : [];
  }
  function bodyMap(c, items) {
    const lvl = {};
    items.forEach((b) => {
      const l = b.typ === "doms" || b.skore === null || b.skore === undefined ? 1 : (b.skore >= 5 ? 3 : 2);
      regionsFor(b.misto).forEach((r) => { lvl[r] = Math.max(lvl[r] || 0, l); });
    });
    const s = svg("svg", { viewBox: "0 0 260 300", role: "img", "aria-label": "mapa těla" });
    const head = (cx) => { s.appendChild(svg("circle", { class: "region", cx, cy: 36, r: 20 })); };
    head(80); head(180);
    const lbl = (x, t) => { const tx = svg("text", { x, y: 298, "text-anchor": "middle", style: "font-size:10px;fill:var(--muted)" }); tx.textContent = t; s.appendChild(tx); };
    lbl(80, "zepředu"); lbl(180, "zezadu");
    Object.entries(REGIONY).forEach(([k, parts]) => parts.forEach(([, d]) => {
      s.appendChild(svg("path", { d, class: "region" + (lvl[k] ? " l" + lvl[k] : "") }));
    }));
    c.appendChild(s);
  }

  // ---------- obrazovky ----------
  const dnes = D.dnes || {};
  const sp = dnes.sp || { barva: "nevim", slozky: [], pojistky: [] };

  const TITLES = { dnes: "Dnes", pripravenost: "Připravenost", rychlost: "Rychlost", zatizeni: "Zatížení",
    testy: "Testy a zdraví", cesta: "Cesta k cíli" };
  const hooks = { dnes: [], pripravenost: [] };   // doplňky z dalších modulů (plan.js)
  const PRESMEROVANI = {};   // starý pohled -> [nový pohled, část cesty]; plní PC aplikace
  function header(view) {
    if (hooks.header) { hooks.header(view); return; }
    document.getElementById("nadpis").textContent = TITLES[view] || "";
    const d = pd(D.vygenerovano);
    document.getElementById("podnadpis").textContent =
      `${DNY_DLOUHE[d.getUTCDay()]} ${fmtDY(D.vygenerovano)} · data k dnešnímu ránu`;
    const f = D.faze || {};
    const ch = document.getElementById("hlavicka-chipy");
    ch.innerHTML = "";
    if (f.aktualni) ch.appendChild(el("span", { class: "chip" }, `Fáze <b>${esc(f.aktualni.kod)}</b> · ${esc(f.aktualni.nazev)}`));
    if (f.dni_do !== null && f.dni_do !== undefined) ch.appendChild(el("span", { class: "chip" }, `Do haly <b>${f.dni_do}</b> dní`));
  }

  function tile(parent, cls, ico, label, val, unit, sub) {
    const c = card(parent, cls + " tile");
    c.appendChild(el("div", { class: "ico" }, ico));
    c.appendChild(el("div", { class: "sub" }, esc(label)));
    c.appendChild(el("div", { class: "val" }, `${esc(val)}${unit ? `<small>${esc(unit)}</small>` : ""}`));
    if (sub) c.appendChild(el("div", { class: "sub" }, esc(sub)));
    return c;
  }
  const I = {
    moon: '<svg viewBox="0 0 24 24"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/></svg>',
    wave: '<svg viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
    bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
    smile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></svg>',
  };

  function viewDnes(root) {
    const st = STAV[sp.barva] || STAV.nevim;
    const hero = card(root, "c8 hero");
    const left = el("div");
    left.appendChild(el("div", { class: "lbl" }, "Skóre připravenosti"));
    left.appendChild(el("div", { class: "big" }, sp.skore === null || sp.skore === undefined ? "–" : String(sp.skore)));
    left.appendChild(el("div", { style: "margin-top:10px" },
      `<span class="pill"><span class="dot" style="background:${st.color}"></span>${st.ico} ${esc(st.label)}</span>`));
    left.appendChild(el("p", { class: "muted", style: "margin-top:10px" }, esc(st.text)));
    const parts = el("div", { class: "parts" });
    (sp.slozky || []).forEach(([k, v]) => parts.appendChild(el("span", {}, `${esc(k)} +${v}`)));
    if (!(sp.slozky || []).length && sp.barva !== "nevim") parts.appendChild(el("span", {}, "žádné nepříznivé signály"));
    left.appendChild(parts);
    if ((sp.pojistky || []).length) left.appendChild(el("ul", {}, sp.pojistky.map((p) => `<li>${esc(p)}</li>`).join("")));
    hero.appendChild(left);
    const reco = el("div", { class: "reco" });
    reco.appendChild(el("div", { class: "lbl" }, "Doporučení trenéra"));
    const dop = (D.plan || {}).doporuceni;
    reco.appendChild(el("p", {}, esc(dnes.doporuceni || (dop && dop.vysvetleni) || "Zatím bez doporučení – napiš ranní check-in.")));
    if (dnes.chut !== null && dnes.chut !== undefined)
      reco.appendChild(el("p", { class: "lbl", style: "margin-top:12px;font-size:12.5px" }, `Chuť trénovat ${dnes.chut}/5 – samostatná stopa, do skóre nevstupuje.`));
    hero.appendChild(reco);

    const wk = card(root, "c4", "Posledních 7 dní", "délka tréninků v minutách");
    legend(wk, [["těžký den", "var(--s7)"], ["lehký den", "var(--s3)"], ["bez označení", "var(--unk)"]]);
    bars(wk, (dnes.poslednich7 || []).map((d) => {
      const segs = [];
      const sum = (z) => d.treninky.filter((t) => (t.zatez || null) === z).reduce((a, t) => a + (t.delka_min || 0), 0);
      segs.push({ v: sum("HIGH"), color: "var(--s7)" }, { v: sum("LOW"), color: "var(--s3)" }, { v: sum(null), color: "var(--unk)" });
      const tipRows = d.treninky.map((t) => `${esc(TYP[t.typ] || t.typ)} · ${t.delka_min ?? "–"} min${t.srpe !== null && t.srpe !== undefined ? " · RPE " + t.srpe : ""}${t.zatez ? " · " + t.zatez : ""}`);
      return { label: DNY[pd(d.datum).getUTCDay()], segs, zero: true,
        tip: `<b>${fmtDY(d.datum)}</b><br>${tipRows.length ? tipRows.join("<br>") : "bez tréninku"}` };
    }), { width: 360, height: 170, barW: 22, aria: "tréninky za posledních 7 dní" });
    hooks.dnes.forEach((f) => f(root));
    if (D.zapis) stavHodinek(root);

    const g = dnes.garmin || {}, ci = dnes.checkin || {}, s7 = dnes.souhrn_7d || {};
    const spanek = ci.spanek_h ?? g.spanek_h;
    const hrvStav = { LOW: "nízké", BALANCED: "vyrovnané", UNBALANCED: "nevyrovnané", POOR: "slabé" }[g.hrv_stav] || "";
    tile(root, "c3", I.moon, "Spánek", num(spanek), "h", `ø 7 dní ${num(s7.spanek_prumer)} h${g.spanek_skore ? " · skóre " + g.spanek_skore : ""}`);
    tile(root, "c3", I.wave, "HRV v noci", num(g.hrv_noc, 0), "ms",
      g.hrv_pasmo_dolni ? `7 dní ${num(g.hrv_7d, 0)} · pásmo ${g.hrv_pasmo_dolni}–${g.hrv_pasmo_horni}${hrvStav ? " · " + hrvStav : ""}` : "bez dat z hodinek");
    tile(root, "c3", I.heart, "Klidový tep", num(g.klidovy_tep, 0), "bpm", g.bb_max ? `Body Battery max ${g.bb_max}` : "");
    tile(root, "c3", I.smile, "Únava · energie", `${ci.unava ?? "–"} · ${ci.energie ?? "–"}`, "/5",
      `${s7.treninku ?? 0} tréninků a ${num(s7.minut, 0)} min za 7 dní`);

    const f = D.faze || {};
    const ph = card(root, "c4", "Aktuální fáze");
    if (f.aktualni) {
      const total = (pd(f.aktualni.do) - pd(f.aktualni.od)) / 864e5 + 1;
      const done = (pd(D.vygenerovano) - pd(f.aktualni.od)) / 864e5 + 1;
      donut(ph, done / total, `${Math.round(done)}/${Math.round(total)}`, "den fáze");
      ph.appendChild(el("p", { style: "text-align:center;margin:6px 0 0" }, `<b>${esc(f.aktualni.kod)} · ${esc(f.aktualni.nazev)}</b>`));
      if (f.aktualni.cil) ph.appendChild(el("p", { class: "muted", style: "text-align:center" }, esc(f.aktualni.cil)));
    } else empty(ph);

    const hc = card(root, "c4", "HRV posledních 28 dní", "noční průměr a pásmo, které Garmin považuje za vyrovnané");
    const pr = (D.pripravenost || []).slice(-28);
    lines(hc, pr.map((p) => p.datum), [{ name: "HRV noc", color: "var(--s7)", pts: pr.map((p) => ({ x: p.datum, y: p.hrv_noc })) }],
      { band: pr.map((p) => ({ x: p.datum, lo: p.pasmo_dolni, hi: p.pasmo_horni })), unit: "ms", width: 380, height: 170, aria: "HRV za 28 dní" });

    const bc = card(root, "c4", "Bolest a svalovina", "posledních 7 dní");
    const since = (D.pripravenost || []).slice(-7)[0]?.datum || D.vygenerovano;
    const recent = (D.bolest || []).filter((b) => b.datum >= since && !b.vyreseno);
    const wrap = el("div", { class: "body-wrap" });
    bodyMap(wrap, recent);
    const lst = el("div", { class: "list" });
    if (!recent.length) lst.appendChild(el("div", { class: "muted" }, "Nic nehlášeno."));
    recent.forEach((b) => lst.appendChild(el("div", {}, `<b>${esc(b.misto)}</b>${b.strana ? " · " + esc(b.strana) : ""}<br><span class="muted">${b.typ === "doms" ? "svalovina" : (b.skore ?? "–") + "/10"} · ${fmtD(b.datum)}</span>`)));
    lst.appendChild(el("div", { class: "legend", style: "flex-direction:column;gap:4px" },
      '<span><i style="background:#f6c48f"></i>svalovina</span><span><i style="background:#f18a59"></i>bolest do 4/10</span><span><i style="background:#dc3c3d"></i>bolest 5/10 a víc</span>'));
    wrap.appendChild(lst);
    bc.appendChild(wrap);

    const ac = card(root, "c12", "Poslední aktivity z Garminu");
    const acts = (D.aktivity || []).slice(0, 6);
    if (!acts.length) empty(ac);
    const al = el("div", { class: "list" });
    acts.forEach((a) => al.appendChild(el("div", { class: "row" },
      `<span class="badge">${fmtD(a.datum)}</span><div class="grow"><b>${esc(a.nazev || a.typ)}</b> <span class="meta">${esc(a.zacatek || "")}</span></div>` +
      `<span class="meta">${a.delka_min ?? "–"} min · tep ø ${a.tep_prumer ?? "–"} / max ${a.tep_max ?? "–"}</span>`)));
    ac.appendChild(al);
  }

  // řádek o stažení z hodinek (jen v lokálním režimu); nová data nabídne, stránku sám nepřekreslí
  function stavHodinek(root) {
    const c = card(root, "c12");
    const nacteno = (D.garmin_stav || {}).verze || 0;
    const ukaz = (s) => {
      if (!s) return;
      c.innerHTML = "";
      const text = s.chyba ? `Hodinky ${s.cas}: ${esc(s.chyba)}` : s.cas ? `Data z hodinek stažena v ${s.cas}.` : "Data z hodinek se stahují ráno od 6:45.";
      c.appendChild(el("span", { class: "muted" }, text));
      if (s.verze > nacteno) {
        const b = el("button", { type: "button", style: "margin-left:12px" }, "Ukázat nová data");
        b.addEventListener("click", () => location.reload());
        c.appendChild(b);
      }
    };
    ukaz(D.garmin_stav);
    setInterval(() => fetch("/api/stav").then((r) => r.json()).then((j) => ukaz(j.garmin)).catch(() => {}), 60000);
  }

  function viewPripravenost(root) {
    const pr = D.pripravenost || [];
    const dates = pr.map((p) => p.datum);
    const c1 = card(root, "c12", "Skóre připravenosti po dnech", "výška = počet nepříznivých signálů, barva = výsledek včetně pojistek");
    legend(c1, Object.values(STAV).map((s) => [`${s.ico} ${s.label}`, s.color]));
    bars(c1, pr.map((p) => ({ label: pd(p.datum).getUTCDate() === 1 || p === pr[0] ? fmtD(p.datum) : "",
      segs: [{ v: p.barva === "nevim" ? 0 : Math.max(p.sp || 0, 0.25), color: (STAV[p.barva] || STAV.nevim).color }], zero: true,
      tip: `<b>${fmtDY(p.datum)}</b><br>${(STAV[p.barva] || STAV.nevim).label}${p.sp !== null ? " · SP " + p.sp : ""}` })),
    { width: 1000, height: 170, barW: 12, max: 8, aria: "skóre připravenosti po dnech" });
    table(c1, [{ label: "Datum", f: (r) => fmtDY(r.datum) }, { label: "SP", key: "sp", num: true }, { label: "Barva", f: (r) => (STAV[r.barva] || STAV.nevim).label }],
      pr.filter((p) => p.barva !== "nevim").slice().reverse());

    const c2 = card(root, "c6", "Spánek", "hodiny (check-in, jinak Garmin)");
    bars(c2, pr.slice(-28).map((p) => ({ label: pd(p.datum).getUTCDay() === 1 ? fmtD(p.datum) : "",
      segs: [{ v: p.spanek_h || 0, color: "var(--s7)" }], tip: `<b>${fmtDY(p.datum)}</b><br>${num(p.spanek_h)} h` })),
    { width: 480, height: 170, barW: 10, max: 10, aria: "spánek" });

    const c3 = card(root, "c6", "HRV", "noční průměr, 7denní průměr a pásmo Garminu");
    legend(c3, [["noc", "var(--s7)"], ["7denní průměr", "var(--s1)"]]);
    lines(c3, dates, [
      { name: "noc", color: "var(--s7)", pts: pr.map((p) => ({ x: p.datum, y: p.hrv_noc })) },
      { name: "7 dní", color: "var(--s1)", pts: pr.map((p) => ({ x: p.datum, y: p.hrv_7d })) }],
    { band: pr.map((p) => ({ x: p.datum, lo: p.pasmo_dolni, hi: p.pasmo_horni })), unit: "ms", width: 480, height: 170, aria: "HRV" });

    const c4 = card(root, "c6", "Klidový tep");
    lines(c4, dates, [{ name: "klidový tep", color: "var(--s2)", pts: pr.map((p) => ({ x: p.datum, y: p.klidovy_tep })) }],
      { unit: "bpm", width: 480, height: 170, aria: "klidový tep" });

    const c5 = card(root, "c6", "Jak se cítíš", "škála 1–5 z ranního check-inu");
    legend(c5, [["únava", "var(--s1)"], ["energie", "var(--s2)"], ["chuť trénovat", "var(--s3)"]]);
    lines(c5, dates, [
      { name: "únava", color: "var(--s1)", pts: pr.map((p) => ({ x: p.datum, y: p.unava })) },
      { name: "energie", color: "var(--s2)", pts: pr.map((p) => ({ x: p.datum, y: p.energie })) },
      { name: "chuť", color: "var(--s3)", pts: pr.map((p) => ({ x: p.datum, y: p.chut })) }],
    { yMin: 1, yMax: 5, width: 480, height: 170, aria: "únava, energie, chuť" });
    table(c5, [{ label: "Datum", f: (r) => fmtDY(r.datum) }, { label: "Spánek", f: (r) => num(r.spanek_h), num: true },
      { label: "Únava", key: "unava", num: true }, { label: "Energie", key: "energie", num: true },
      { label: "Chuť", key: "chut", num: true }, { label: "Prac. stres", key: "stres", num: true },
      { label: "HRV", key: "hrv_noc", num: true }, { label: "Klid. tep", key: "klidovy_tep", num: true }],
    pr.filter((p) => p.unava !== null || p.hrv_noc !== null).slice().reverse());
    hooks.pripravenost.forEach((f) => f(root));
  }

  function viewRychlost(root) {
    const R = D.rychlost || { body: [], nejlepsi: {}, procenta: [] };
    const dists = [...new Set(R.body.map((b) => b.vzdalenost_m))].sort((a, b) => a - b);
    const c = card(root, "c12", "Časy podle vzdálenosti", "nižší čas je výš · ruka a video se nikdy nespojují");
    if (!dists.length) { empty(c); return; }
    const segs = el("div", { class: "segs" });
    const plot = el("div");
    let cur = dists.includes(60) ? 60 : dists[0];
    const draw = () => {
      plot.innerHTML = "";
      segs.querySelectorAll(".seg").forEach((b) => b.classList.toggle("on", Number(b.dataset.d) === cur));
      legend(plot, [["ruka (deník)", "var(--s1)"], ["video", "var(--s2)"], ["historie (ruka)", "var(--hist)"], ["neplatný čas = prázdné kolečko", "var(--muted)"]]);
      const pts = R.body.filter((b) => b.vzdalenost_m === cur).map((b) => ({
        x: b.datum, y: b.cas_s, shape: b.metoda === "video" ? "diamond" : "circle",
        color: b.zdroj === "historie" ? "var(--hist)" : (b.metoda === "video" ? "var(--s2)" : "var(--s1)"),
        hollow: !b.platny, op: 1,
        tip: `<b>${fmtDY(b.datum)}</b><br>${b.vzdalenost_m} m · <b>${num(b.cas_s, 3)} s</b><br>${esc(b.metoda)}${b.zdroj === "historie" ? " · historie" : ""}${b.poznamka ? "<br>" + esc(b.poznamka) : ""}${b.platny ? "" : "<br>neplatný"}` }));
      scatter(plot, pts, { aria: `časy na ${cur} m` });
      table(plot, [{ label: "Datum", f: (r) => fmtDY(r.datum) }, { label: "Čas (s)", f: (r) => num(r.cas_s, 3), num: true },
        { label: "Metoda", key: "metoda" }, { label: "Zdroj", key: "zdroj" }, { label: "Poznámka", key: "poznamka" }],
      R.body.filter((b) => b.vzdalenost_m === cur).slice().reverse());
    };
    dists.forEach((d) => {
      const b = el("button", { class: "seg", "data-d": d }, `${d} m`);
      b.addEventListener("click", () => { cur = d; draw(); });
      segs.appendChild(b);
    });
    c.appendChild(segs); c.appendChild(plot); draw();

    const pc = card(root, "c7", "Tabulka cílových časů", "nejlepší platný ruční čas ÷ (procento / 100)");
    if (!R.procenta.length) empty(pc);
    else {
      const t = el("table");
      t.innerHTML = "<thead><tr><th>Vzdálenost</th><th class='num'>Nejlepší</th><th class='num'>70 %</th><th class='num'>80 %</th><th class='num'>90 %</th><th class='num'>95 %</th></tr></thead>" +
        "<tbody>" + R.procenta.map((r) => `<tr><td>${r.vzdalenost_m} m</td><td class="num"><b>${num(r.nejlepsi, 3)}</b></td><td class="num">${num(r.p70, 2)}</td><td class="num">${num(r.p80, 2)}</td><td class="num">${num(r.p90, 2)}</td><td class="num">${num(r.p95, 2)}</td></tr>`).join("") + "</tbody>";
      pc.appendChild(t);
    }
    const vc = card(root, "c5", "Nejlepší časy z videa", "video se měří jinak než stopky, proto zvlášť");
    const vid = Object.entries(R.nejlepsi).filter(([k]) => k.endsWith("|video"));
    if (!vid.length) empty(vc, "Zatím žádné časy z videa – vstupní testy je přinesou.");
    vid.forEach(([k, v]) => vc.appendChild(el("div", { class: "row" }, `<span class="grow">${k.split("|")[0]} m</span><b>${num(v, 3)} s</b>`)));
  }

  function viewZatizeni(root) {
    const Z = D.zatizeni || [];
    const label = (w) => w.tyden.split("-")[1].replace("W", "t");
    const c1 = card(root, "c12", "Metry sprintu po týdnech", "podle intenzity; úseky bez zadané intenzity jsou „neurčeno“");
    const K = [["nad95", "> 95 %", "var(--int-hi)"], ["90_95", "90–95 %", "var(--int-mid)"], ["pod90", "< 90 %", "var(--int-lo)"],
      ["tempo", "tempo", "var(--tempo)"], ["neurceno", "neurčeno", "var(--unk)"]];
    legend(c1, K.map(([, l, col]) => [l, col]));
    bars(c1, Z.map((w) => ({ label: label(w), zero: true, segs: K.map(([k, , col]) => ({ v: w.sprint_m[k], color: col })),
      tip: `<b>${w.tyden}</b><br>` + K.map(([k, l]) => `${l}: ${w.sprint_m[k]} m`).join("<br>") })),
    { width: 1000, height: 200, barW: 30, aria: "metry sprintu po týdnech" });
    table(c1, [{ label: "Týden", key: "tyden" }, ...K.map(([k, l]) => ({ label: l, f: (r) => r.sprint_m[k], num: true })),
      { label: "Odrazy", key: "kontakty", num: true }, { label: "Posilovna AU", key: "posilovna_au", num: true },
      { label: "Těžké dny", key: "high", num: true }, { label: "Lehké dny", key: "low", num: true }], Z.slice().reverse());

    const c2 = card(root, "c6", "Posilovna", "náročnost × minuty (AU)");
    bars(c2, Z.map((w) => ({ label: label(w), zero: true, segs: [{ v: w.posilovna_au, color: "var(--s7)" }], tip: `<b>${w.tyden}</b><br>${w.posilovna_au} AU` })),
      { width: 480, height: 170, barW: 18, aria: "posilovna po týdnech" });
    const c3 = card(root, "c6", "Těžké a lehké dny", "počet dní v týdnu");
    legend(c3, [["těžký", "var(--s7)"], ["lehký", "var(--s3)"]]);
    bars(c3, Z.map((w) => ({ label: label(w), zero: true, segs: [{ v: w.high, color: "var(--s7)" }, { v: w.low, color: "var(--s3)" }],
      tip: `<b>${w.tyden}</b><br>těžké ${w.high} · lehké ${w.low}` })), { width: 480, height: 170, barW: 18, max: 7, aria: "těžké a lehké dny" });
  }

  function viewTesty(root) {
    const T = D.testy || {};
    const NAZ = { cmj: "CMJ (výskok)", skok_z_mista: "Skok z místa", desetiskok: "Desetiskok", trojskok_z_mista: "Trojskok z místa",
      copenhagen: "Copenhagen", vypon: "Jednonožný výpon", koleno_ke_zdi: "Koleno ke zdi", abq: "ABQ (dotazník)" };
    const keys = Object.keys(T);
    if (!keys.length) empty(card(root, "c12", "Testy"), "Zatím žádné testy – vstupní testy jsou naplánované.");
    keys.forEach((k) => {
      const c = card(root, "c4", NAZ[k] || k, T[k][0]?.jednotka ? `jednotka: ${T[k][0].jednotka}` : "");
      const pts = T[k].map((r) => ({ x: r.datum, y: r.hodnota, color: r.zdroj === "historie" ? "var(--hist)" : "var(--s7)", op: 1,
        tip: `<b>${fmtDY(r.datum)}</b><br>${num(r.hodnota, 3)} ${esc(r.jednotka || "")}${r.zdroj === "historie" ? " · historie" : ""}` }));
      const last = T[k][T[k].length - 1];
      c.appendChild(el("div", { class: "tile" }, `<div class="val">${num(last.hodnota, 3)}<small>${esc(last.jednotka || "")}</small></div><div class="sub">naposledy ${fmtDY(last.datum)}</div>`));
      if (pts.length > 1) scatter(c, pts, { width: 380, height: 150, vyssiLepsi: true, aria: NAZ[k] || k });
    });
    const gm = card(root, "c6", "Posilovna – nejvyšší zátěž", "z deníku; „reference“ = orientační hodnoty z minulé sezóny");
    const M = Object.entries(D.posilovna_maxima || {});
    if (!M.length) empty(gm);
    else table(gm, [{ label: "Cvik", f: (r) => r[0] }, { label: "kg", f: (r) => num(r[1].kg, 1), num: true },
      { label: "Kdy", f: (r) => r[1].datum ? fmtDY(r[1].datum) : "–" }, { label: "Zdroj", f: (r) => r[1].zdroj }],
    M.sort((a, b) => a[0].localeCompare(b[0], "cs")), "Zobrazit cviky");
    if (M.length) gm.querySelector("details").open = true;
    const bc = card(root, "c6", "Bolest a svalovina", "celá historie, nejnovější nahoře");
    const B = D.bolest || [];
    if (!B.length) empty(bc, "Nic nehlášeno.");
    else table(bc, [{ label: "Datum", f: (r) => fmtDY(r.datum) }, { label: "Místo", key: "misto" }, { label: "Strana", key: "strana" },
      { label: "Síla", f: (r) => r.typ === "doms" ? "svalovina" : (r.skore ?? "–") + "/10" },
      { label: "Vyřešeno", f: (r) => r.vyreseno ? "ano" : "" }], B, "Zobrazit záznamy");
    if (B.length) bc.querySelector("details").open = true;
  }

  function viewCesta(root) {
    const f = D.faze || {};
    const cd = card(root, "c4", "Do cílové sezóny");
    cd.appendChild(el("div", { class: "countdown" }, f.dni_do ?? "–"));
    cd.appendChild(el("p", { class: "muted" }, `dní · start ${f.odpocet_k ? fmtDY(f.odpocet_k) : "–"}`));
    if (f.aktualni) cd.appendChild(el("p", {}, `Teď: <b>fáze ${esc(f.aktualni.kod)} – ${esc(f.aktualni.nazev)}</b><br><span class="muted">${esc(f.aktualni.cil || "")}</span>`));
    const ml = card(root, "c8", "Milníky");
    const ms = f.milniky || [];
    if (!ms.length) empty(ml);
    ms.forEach((m) => ml.appendChild(el("div", { class: "row", style: "margin-bottom:8px" },
      `<span class="badge">${fmtDY(m.datum)}</span><span class="grow">${esc(m.nazev)}</span><span class="meta">za ${Math.round((pd(m.datum) - pd(D.vygenerovano)) / 864e5)} dní</span>`)));
    const tl = card(root, "c12", "Časová osa fází", hooks.sirkaGrafu ? "" : "najetím myší uvidíš cíl fáze");
    const F = f.faze || [];
    if (!F.length) { empty(tl); return; }
    const W = 1000, H = 120, L = 6, R = 6;
    const t0 = pd(F[0].od).getTime(), t1 = pd(F[F.length - 1].do).getTime() + 864e5;
    const X = (t) => L + (W - L - R) * (t - t0) / (t1 - t0);
    const s = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "časová osa fází" });
    F.forEach((p, i) => {
      const x = X(pd(p.od).getTime()), x2 = X(pd(p.do).getTime() + 864e5);
      const curr = f.aktualni_kod === p.kod;
      const r = svg("rect", { x: x + 1, y: 30, width: Math.max(2, x2 - x - 2), height: 34, rx: 8,
        fill: curr ? "url(#tg)" : (i % 2 ? "var(--grid)" : "var(--line)") });
      s.appendChild(r);
      if (x2 - x > 22) {
        const tx = svg("text", { x: (x + x2) / 2, y: 52, "text-anchor": "middle", style: `font-weight:600;fill:${curr ? "#fff" : "var(--text)"}` });
        tx.textContent = p.kod; s.appendChild(tx);
      }
      const hit = svg("rect", { class: "hit", x, y: 24, width: x2 - x, height: 46 });
      hit.addEventListener("mousemove", (e) => showTip(e, `<b>${esc(p.kod)} · ${esc(p.nazev)}</b><br>${fmtDY(p.od)} – ${fmtDY(p.do)}<br>${esc(p.cil || "")}`));
      hit.addEventListener("mouseleave", hideTip);
      s.appendChild(hit);
    });
    const defs = svg("defs"); const lg = svg("linearGradient", { id: "tg", x1: 0, y1: 0, x2: 1, y2: 0 });
    lg.appendChild(svg("stop", { offset: "0", "stop-color": "#7b5cff" })); lg.appendChild(svg("stop", { offset: "1", "stop-color": "#5b8cff" }));
    defs.appendChild(lg); s.appendChild(defs);
    for (let y = pd(F[0].od).getUTCFullYear(); y <= pd(F[F.length - 1].do).getUTCFullYear(); y++) {
      [0, 3, 6, 9].forEach((m) => {
        const t = Date.UTC(y, m, 1); if (t < t0 || t > t1) return;
        s.appendChild(svg("line", { x1: X(t), x2: X(t), y1: 70, y2: 78, stroke: "var(--muted)" }));
        const tx = svg("text", { x: X(t), y: 92, "text-anchor": "middle" }); tx.textContent = `${m + 1}/${String(y).slice(2)}`; s.appendChild(tx);
      });
    }
    const now = X(pd(D.vygenerovano).getTime());
    s.appendChild(svg("line", { x1: now, x2: now, y1: 18, y2: 70, stroke: "var(--crit)", "stroke-width": 2 }));
    const nt = svg("text", { x: now, y: 13, "text-anchor": "middle", style: "fill:var(--crit);font-weight:600" }); nt.textContent = "dnes"; s.appendChild(nt);
    ms.forEach((m) => {
      const x = X(pd(m.datum).getTime());
      s.appendChild(svg("path", { d: `M${x},104l5,8h-10z`, fill: "var(--accent)" }));
      const hit = svg("circle", { class: "hit", cx: x, cy: 108, r: 10 });
      hit.addEventListener("mousemove", (e) => showTip(e, `<b>${esc(m.nazev)}</b><br>${fmtDY(m.datum)}`));
      hit.addEventListener("mouseleave", hideTip);
      s.appendChild(hit);
    });
    if (hooks.sirkaGrafu) { const p = el("div", { class: "posuvne siroka" }); p.appendChild(s); tl.appendChild(p); requestAnimationFrame(() => { p.scrollLeft = now - 160; }); } else tl.appendChild(s);
  }

  // ---------- přepínání ----------
  // Adresa: #pohled nebo #pohled/cesta (např. #plan/2027-W02, #cviky/nordic).
  const VIEWS = { dnes: viewDnes, pripravenost: viewPripravenost, rychlost: viewRychlost, zatizeni: viewZatizeni, testy: viewTesty, cesta: viewCesta };
  const FRESH = new Set();   // pohledy, které se překreslují při každé změně cesty
  const done = {};
  function render(view, root, cesta) {
    try { return VIEWS[view](root, cesta); } catch (e) {
      root.appendChild(el("div", { class: "card c12 err chyba-vykresleni" }, "Chyba vykreslení: " + esc(e.message)));
    }
  }
  function show(view, cesta = "") {
    const p = PRESMEROVANI[view];
    if (p) { view = p[0]; cesta = [p[1], cesta].filter(Boolean).join("/"); }
    if (!VIEWS[view]) { view = "dnes"; cesta = ""; }
    document.querySelectorAll(".nav").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    document.querySelectorAll(".view").forEach((s) => s.classList.toggle("active", s.id === view));
    header(view);
    const root = document.getElementById(view);
    let nc = cesta;
    if (FRESH.has(view)) { root.innerHTML = ""; done[view] = true; const r = render(view, root, cesta); if (typeof r === "string") nc = r; }
    else if (!done[view]) { done[view] = true; render(view, root, cesta); }
    const h = "#" + view + (nc ? "/" + nc : "");
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  function fromHash() {
    const h = decodeURIComponent((location.hash || "").slice(1)), i = h.indexOf("/");
    return i < 0 ? [h, ""] : [h.slice(0, i), h.slice(i + 1)];
  }
  const go = (view, cesta = "") => show(view, cesta);
  window.TR = { D, el, svg, esc, card, empty, legend, table, showTip, hideTip, fmtD, fmtDY, pd, num, bars, scatter, ticks, niceStep,
    STAV, TYP, VIEWS, TITLES, FRESH, PRESMEROVANI, hooks, go };
  document.querySelectorAll(".nav").forEach((b) => b.addEventListener("click", () => show(b.dataset.view)));
  window.addEventListener("hashchange", () => { const [v, c] = fromHash(); show(v, c); });
  document.addEventListener("DOMContentLoaded", () => {
    const [v, c] = fromHash();
    show(VIEWS[v] || PRESMEROVANI[v] ? v : "dnes", c);
    if (new URLSearchParams(location.search).has("vse")) Object.keys(VIEWS).forEach((x) => {
      if (!done[x] && document.getElementById(x)) { done[x] = true; render(x, document.getElementById(x), ""); }
    });
  });
})();
