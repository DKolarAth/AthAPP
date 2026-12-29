"use strict";
// Tréninkový plán, doporučení dne, porada trenérů, vysvětlivky škál a databáze cviků.
(function () {
  const T = window.TR;
  const { D, el, svg, esc, card, empty, legend, showTip, hideTip, fmtD, fmtDY, pd, num, STAV } = T;
  const P = D.plan || null;
  const DNY = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
  const MESICE = ["leden", "únor", "březen", "duben", "květen", "červen", "červenec", "srpen", "září", "říjen", "listopad", "prosinec"];
  const MES3 = ["led", "úno", "bře", "dub", "kvě", "čvn", "čvc", "srp", "zář", "říj", "lis", "pro"];
  const ROLE = { fyzio: "Fyzioterapeut", psycho: "Psycholog", sprint: "Trenér sprintu", sc: "Kondiční trenér (S&C)",
    biomech: "Biomechanik", vyziva: "Nutriční terapeut" };
  const VERDIKT = { ok: "souhlas", uprava: "úprava", stop: "stop" };
  const TYP_TYDNE = { zatez: ["zátěž", "var(--s7)"], odlehceni: ["odlehčení", "var(--int-lo)"], pauza: ["pauza", "var(--unk)"],
    ladeni: ["ladění", "var(--s3)"], zavodni: ["závodní", "var(--s2)"], prechod: ["přechod", "var(--hist)"] };
  const ZMENY = { snizeny_objem: "snížený objem", bez_max_rychlosti: "bez maximální rychlosti", prohozeni: "prohození",
    nahrazeno: "nahrazeno", volno: "volno", stop: "stop" };
  const BEZ_CILE = "Cílový čas po vstupních testech";
  const NEROZEPSANO = "Dny se rozepíšou asi 2 týdny před začátkem bloku.";
  const DUKAZY = "D = doloženo výzkumem, P = praxe / odborný konsenzus, SPOR = důkazy se rozcházejí";
  T.TITLES.plan = "Tréninkový plán";
  T.TITLES.cviky = "Databáze cviků";

  // ---------- datum a ISO týden (stejně jako Python: týden patří roku svého čtvrtka) ----------
  const iso = (d) => d.toISOString().slice(0, 10);
  const addDays = (s, n) => { const d = pd(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  function isoWeek(s) {
    const t = pd(s), day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const y = t.getUTCFullYear();
    const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
    return `${y}-W${String(w).padStart(2, "0")}`;
  }
  function weekStart(code) {
    const m = /^(\d{4})-W(\d{2})$/.exec(code || "");
    if (!m) return null;
    const y = +m[1], w = +m[2], jan4 = new Date(Date.UTC(y, 0, 4)), day = jan4.getUTCDay() || 7;
    jan4.setUTCDate(4 - day + 1 + (w - 1) * 7);
    const s = iso(jan4);
    return w >= 1 && isoWeek(s) === code ? s : null;
  }
  const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(pd(s)) && iso(pd(s)) === s;
  const weekday = (s) => (pd(s).getUTCDay() + 6) % 7;
  const denText = (s) => `${DNY[weekday(s)]} ${fmtD(s)}`;
  const dnes = (P && P.dnes) || D.vygenerovano;

  const JED = (P && P.jednotky) || {};
  const CVIKY = Object.fromEntries(((P && P.cviky) || []).map((c) => [c.id, c]));
  const TYDNY = Object.fromEntries(((P && P.tydny) || []).map((t) => [t.tyden, t]));
  const DNY_PLANU = (P && P.dny) || {};
  const SKUT = (P && P.skutecnost_dny) || {};
  const nazevJ = (kod) => (JED[kod] && JED[kod].nazev) || kod;
  // Co ten den opravdu platí: dnes doporučení podle připravenosti, jindy plán. Měsíc, týden i den to berou odsud.
  const bezVolna = (us) => (us || []).filter((u) => u.kod !== "VOLNO");
  const zmenaDnes = (d) => (d === dnes && P && P.doporuceni && P.doporuceni.doporuceno && (P.doporuceni.zmeny || []).length ? P.doporuceni : null);
  const jednotkyDne = (d) => { const x = zmenaDnes(d); return x ? x.doporuceno : (DNY_PLANU[d] || {}).jednotky || []; };
  const zatezDne = (d) => {
    const us = bezVolna(jednotkyDne(d));
    return !zmenaDnes(d) ? DNY_PLANU[d].zatez : !us.length ? "VOLNO" : us.some((u) => (JED[u.kod] || {}).zatez === "HIGH") ? "HIGH" : "LOW";
  };
  const zatezHtml = (d) => { const z = zatezDne(d); return `<span class="zatez z-${esc(z)}">${z === "VOLNO" ? "volno" : esc(z)}</span>`; };
  const kodyHtml = (us) => (us || []).map((u) => `<b>${esc(u.kod)}</b> ${esc(nazevJ(u.kod))}`).join(" + ") || "volno";
  function fazeDne(s) {
    const f = ((D.faze || {}).faze || []).find((x) => x.od <= s && s <= x.do);
    return f || null;
  }

  // ---------- společné kousky ----------
  function porada(parent, items, title = "Porada trenérů") {
    if (!items || !items.length) return;
    const box = el("div", { class: "porada" });
    box.appendChild(el("div", { class: "lbl" }, esc(title)));
    Object.keys(ROLE).forEach((r) => items.filter((h) => h.role === r).forEach((h) => {
      box.appendChild(el("div", { class: "hlas" },
        `<span class="role r-${r}">${esc(ROLE[r])}</span><span class="grow">${esc(h.text)}</span>` +
        (h.verdikt ? `<span class="verdikt v-${esc(h.verdikt)}">${esc(VERDIKT[h.verdikt] || h.verdikt)}</span>` : "") +
        (h.konec_kdyz ? `<span class="mini muted">platí, dokud: ${esc(h.konec_kdyz)}</span>` : "")));
    }));
    parent.appendChild(box);
  }

  function kartaDoporuceni(root, dop, cls = "c12", sZapisem = true) {
    const c = card(root, cls + " doporuceni");
    const st = STAV[(dop && dop.barva) || "nevim"] || STAV.nevim;
    c.appendChild(el("div", { class: "hd" }, `<h2>Doporučený trénink</h2><span class="pill"><span class="dot" style="background:${st.color}"></span>${st.ico} ${esc(st.label)}</span>`));
    if (!dop || !(dop.planovano || []).length) {
      c.appendChild(el("p", { class: "muted" }, esc((dop && dop.vysvetleni) || "Na dnešek není rozepsaný plán.")));
      return c;
    }
    const zm = (dop.zmeny || []).length;
    c.appendChild(el("div", { class: "co" }, zm
      ? `<span class="puvodni"><s>${(dop.planovano || []).map((u) => esc(u.kod)).join(" + ")}</s></span> → ${kodyHtml(dop.doporuceno)}`
      : `Podle plánu: ${kodyHtml(dop.doporuceno)}`));
    if (dop.vysvetleni) c.appendChild(el("p", {}, esc(dop.vysvetleni)));
    if (dop.prohodit_s) {
      c.appendChild(el("p", { class: "navrh" },
        `Navrhuji prohodit s ${esc(denText(dop.prohodit_s))}. Potvrdíš příkazem <code>python app/trener.py prohodit ${esc(dop.datum)} ${esc(dop.prohodit_s)}</code> nebo v konverzaci s trenérem.`));
    }
    const chips = el("div", { class: "pravidla" });
    (dop.zmeny || []).forEach((z) => chips.appendChild(el("span", { class: "chip zm" }, esc(ZMENY[z] || z))));
    (dop.pravidla || []).forEach((p) => chips.appendChild(el("span", { class: "chip" }, esc(p))));
    c.appendChild(chips);
    if (dop.alternativa) c.appendChild(el("p", { class: "muted" }, `Alternativa: <b>${esc(dop.alternativa.kod)}</b> ${esc(dop.alternativa.nazev || "")}`));
    if (dop.prevence) c.appendChild(el("p", { class: "muted" }, `Prevence dnes: <b>${esc(dop.prevence)}</b> ${esc(nazevJ(dop.prevence))}`));
    porada(c, dop.hlasy);
    c.appendChild(el("p", {}, `<a href="#plan/${esc(dop.datum)}">Rozpis dne v plánu →</a>`));
    if (sZapisem && T.hooks.doporuceni) T.hooks.doporuceni(c, dop);
    return c;
  }

  // ---------- škály ----------
  const SABLONA = { vlastni: "vlastní šablona", turf: "šablona spárovaná na turfu", "rano-odpoledne": "ráno posilovna, odpoledne sprint" };
  const SKALY = Object.fromEntries((((P && P.skaly) || {}).skaly || []).map((s) => [s.pole, s]));
  function skala(pole) { return SKALY[pole] || SKALY[pole.replace(/_(rano|16)$/, "")] || null; }
  function popisStupne(pole, v) { const s = skala(pole); return s && v !== null && v !== undefined ? (s.stupne || {})[String(v)] || "" : ""; }
  function info(pole) {
    const s = skala(pole);
    if (!s) return "";
    const rows = Object.entries(s.stupne || {}).map(([k, t]) => `${k} – ${esc(t)}`).join("<br>");
    return `<span class="info" tabindex="0" data-tip="${esc(`<b>${esc(s.nazev)}</b><br>${rows}`)}">ⓘ</span>`;
  }
  function bindInfo(root) {
    root.querySelectorAll(".info").forEach((i) => {
      i.addEventListener("mousemove", (e) => showTip(e, i.dataset.tip));
      i.addEventListener("mouseleave", hideTip);
      i.addEventListener("focus", () => { const r = i.getBoundingClientRect(); showTip({ clientX: r.right, clientY: r.top }, i.dataset.tip); });
      i.addEventListener("blur", hideTip);
    });
  }
  const CHECKIN_POLE = [["spanek_kvalita", "Kvalita spánku"], ["unava", "Únava a bolestivost svalů"], ["energie", "Energie"],
    ["chut", "Chuť trénovat"], ["nalada", "Nálada"], ["pracovni_stres_rano", "Pracovní den (odhad ráno)"], ["pracovni_stres_16", "Pracovní den (16:00)"]];

  function kartaCheckin(root) {
    const ci = (P && P.checkin) || {};
    const c = card(root, "c12 checkin", "Ranní check-in", "číslo a co znamená · ⓘ ukáže celou škálu");
    T.hooks.checkinForm && T.hooks.checkinForm(c, ci);
    const g = el("div", { class: "ci-grid" });
    let any = false;
    CHECKIN_POLE.forEach(([k, label]) => {
      const v = ci[k];
      if (v === null || v === undefined) return;
      any = true;
      g.appendChild(el("div", { class: "ci" }, `<div class="sub">${esc(label)} ${info(k)}</div><div class="val">${esc(v)}<small>/5</small></div><div class="muted">${esc(popisStupne(k, v))}</div>`));
    });
    if (ci.spanek_h !== null && ci.spanek_h !== undefined) { any = true; g.insertBefore(el("div", { class: "ci" }, `<div class="sub">Spánek</div><div class="val">${num(ci.spanek_h)}<small>h</small></div>`), g.firstChild); }
    if (!any) g.appendChild(el("div", { class: "muted" }, "Dnes zatím bez check-inu."));
    c.appendChild(g);
    bindInfo(c);
  }

  function kartaSkaly(root) {
    const sk = (P && P.skaly) || {};
    const c = card(root, "c12 skaly", "Vysvětlivky škál", "co znamená každé číslo; u únavy a pracovního dne je vyšší číslo horší, u ostatních lepší");
    if (!(sk.skaly || []).length) { empty(c, "Vysvětlivky se načtou z coach-kb/data/skaly.json."); return; }
    const det = el("details", { open: "" });
    det.appendChild(el("summary", {}, "Škály 1–5"));
    const t = el("table", { class: "tab-skaly" });
    t.innerHTML = "<thead><tr><th>Škála</th>" + [1, 2, 3, 4, 5].map((i) => `<th>${i}</th>`).join("") + "</tr></thead><tbody>" +
      sk.skaly.map((s) => `<tr><td><b>${esc(s.nazev)}</b><br><span class="muted">${s.smer === "vyssi_horsi" ? "vyšší = horší" : "vyšší = lepší"}</span></td>` +
        [1, 2, 3, 4, 5].map((i) => `<td>${esc((s.stupne || {})[i])}</td>`).join("") + "</tr>").join("") + "</tbody>";
    det.appendChild(t);
    c.appendChild(det);
    if (sk.rpe) {
      const d2 = el("details", { open: "" });
      d2.appendChild(el("summary", {}, "RPE 1–10 (náročnost celé jednotky, pro sRPE)"));
      const t2 = el("table");
      t2.innerHTML = "<tbody>" + Object.entries(sk.rpe).map(([k, v]) => `<tr><td class="num" style="width:40px"><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join("") + "</tbody>";
      d2.appendChild(t2);
      c.appendChild(d2);
    }
  }

  if (P) {
    T.hooks.dnes.push((root) => { kartaDoporuceni(root, P.doporuceni); kartaCheckin(root); });
    T.hooks.pripravenost.push(kartaSkaly);
  }

  // ---------- záložka Plán ----------
  function parseCesta(c) {
    if (/^\d{4}$/.test(c)) return { lvl: "rok", rok: +c };
    if (/^\d{4}-\d{2}$/.test(c) && +c.slice(5) >= 1 && +c.slice(5) <= 12) return { lvl: "mesic", rok: +c.slice(0, 4), mesic: +c.slice(5) };
    if (weekStart(c)) return { lvl: "tyden", tyden: c };
    if (validDay(c)) return { lvl: "den", den: c };
    return { lvl: "tyden", tyden: isoWeek(dnes) };
  }
  const cestaZ = (x) => x.lvl === "rok" ? String(x.rok) : x.lvl === "mesic" ? `${x.rok}-${String(x.mesic).padStart(2, "0")}`
    : x.lvl === "tyden" ? x.tyden : x.den;
  function posun(x, n) {
    if (x.lvl === "rok") return { lvl: "rok", rok: x.rok + n };
    if (x.lvl === "mesic") { const m = x.rok * 12 + x.mesic - 1 + n; return { lvl: "mesic", rok: Math.floor(m / 12), mesic: m % 12 + 1 }; }
    if (x.lvl === "tyden") return { lvl: "tyden", tyden: isoWeek(addDays(weekStart(x.tyden), 7 * n)) };
    return { lvl: "den", den: addDays(x.den, n) };
  }
  function naDnes(lvl) {
    const d = pd(dnes);
    if (lvl === "rok") return { lvl, rok: +isoWeek(dnes).slice(0, 4) };
    if (lvl === "mesic") return { lvl, rok: d.getUTCFullYear(), mesic: d.getUTCMonth() + 1 };
    if (lvl === "tyden") return { lvl, tyden: isoWeek(dnes) };
    return { lvl: "den", den: dnes };
  }
  const odkaz = (x) => `#plan/${cestaZ(x)}`;

  function navigace(root, x) {
    const c = card(root, "c12 plan-nav");
    let rok, mesic, tyden, den;
    if (x.lvl === "rok") rok = x.rok;
    if (x.lvl === "mesic") { rok = x.rok; mesic = x.mesic; }
    if (x.lvl === "tyden") { const th = addDays(weekStart(x.tyden), 3); rok = +x.tyden.slice(0, 4); mesic = pd(th).getUTCMonth() + 1; tyden = x.tyden; }
    if (x.lvl === "den") { rok = +isoWeek(x.den).slice(0, 4); mesic = pd(x.den).getUTCMonth() + 1; tyden = isoWeek(x.den); den = x.den; }
    const mrok = x.lvl === "den" ? pd(x.den).getUTCFullYear() : x.lvl === "tyden" ? pd(addDays(weekStart(x.tyden), 3)).getUTCFullYear() : rok;
    const parts = [`<a href="${odkaz({ lvl: "rok", rok })}">Rok ${rok}</a>`];
    if (mesic) parts.push(`<a href="${odkaz({ lvl: "mesic", rok: mrok, mesic })}">${MESICE[mesic - 1]} ${mrok}</a>`);
    if (tyden) parts.push(`<a href="${odkaz({ lvl: "tyden", tyden })}">týden ${tyden.slice(6)} (${fmtD(weekStart(tyden))}–${fmtD(addDays(weekStart(tyden), 6))})</a>`);
    if (den) parts.push(`<span>${esc(denText(den))}</span>`);
    const row = el("div", { class: "row" });
    row.appendChild(el("a", { class: "seg sipka", href: odkaz(posun(x, -1)), "aria-label": "předchozí" }, "‹"));
    row.appendChild(el("div", { class: "grow drobecky" }, parts.join(" › ")));
    row.appendChild(el("a", { class: "seg", href: odkaz(naDnes(x.lvl)) }, "Dnes"));
    row.appendChild(el("a", { class: "seg sipka", href: odkaz(posun(x, 1)), "aria-label": "další" }, "›"));
    c.appendChild(row);
    const lv = el("div", { class: "segs", style: "margin:10px 0 0" });
    [["rok", "Rok"], ["mesic", "Měsíc"], ["tyden", "Týden"], ["den", "Den"]].forEach(([k, l]) => {
      const target = k === x.lvl ? x : k === "rok" ? { lvl: "rok", rok } : k === "mesic" ? { lvl: "mesic", rok: mrok, mesic: mesic || pd(dnes).getUTCMonth() + 1 }
        : k === "tyden" ? { lvl: "tyden", tyden: tyden || (mesic ? isoWeek(`${mrok}-${String(mesic).padStart(2, "0")}-01`) : isoWeek(`${rok}-01-04`)) }
          : { lvl: "den", den: den || (tyden ? weekStart(tyden) : dnes) };
      lv.appendChild(el("a", { class: "seg" + (k === x.lvl ? " on" : ""), href: odkaz(target) }, l));
    });
    c.appendChild(lv);
  }

  function weeksOfYear(y) {
    const out = [];
    let w = weekStart(`${y}-W01`);
    while (w && isoWeek(w).startsWith(String(y))) { out.push(isoWeek(w)); w = addDays(w, 7); }
    return out;
  }

  function viewRok(root, y) {
    const c = card(root, "c12", `Rok ${y}`, "výška sloupce = objem týdne v % zatěžovacího týdne fáze · klik na týden nebo měsíc");
    const weeks = weeksOfYear(y);
    legend(c, Object.values(TYP_TYDNE).map(([l, col]) => [l, col]).concat([["bez plánu", "var(--grid)"]]));
    const W = 1000, H = 230, L = 8, R = 8, top = 34, base = 180;
    const sw = (W - L - R) / weeks.length;
    const s = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `plán roku ${y}` });
    // pás fází
    let i0 = 0;
    for (let i = 1; i <= weeks.length; i++) {
      const f0 = (TYDNY[weeks[i0]] || {}).faze || (fazeDne(weekStart(weeks[i0])) || {}).kod;
      const fi = i < weeks.length ? ((TYDNY[weeks[i]] || {}).faze || (fazeDne(weekStart(weeks[i])) || {}).kod) : "__";
      if (fi === f0) continue;
      if (f0) {
        const x = L + sw * i0, w = sw * (i - i0);
        s.appendChild(svg("rect", { x: x + 1, y: 4, width: Math.max(1, w - 2), height: 22, rx: 6, fill: "var(--grid)" }));
        const fz = ((D.faze || {}).faze || []).find((f) => f.kod === f0);
        if (w > 18) { const tx = svg("text", { x: x + w / 2, y: 19, "text-anchor": "middle", style: "font-weight:600;fill:var(--text)" }); tx.textContent = w > 120 && fz ? `${f0} · ${fz.nazev}` : f0; s.appendChild(tx); }
        const hit = svg("rect", { class: "hit", x, y: 4, width: w, height: 22 });
        hit.addEventListener("mousemove", (e) => showTip(e, `<b>Fáze ${esc(f0)}${fz ? " · " + esc(fz.nazev) : ""}</b>${fz ? `<br>${fmtDY(fz.od)} – ${fmtDY(fz.do)}<br>${esc(fz.cil || "")}` : ""}`));
        hit.addEventListener("mouseleave", hideTip);
        s.appendChild(hit);
      }
      i0 = i;
    }
    // sloupce týdnů
    weeks.forEach((wk, i) => {
      const t = TYDNY[wk], x = L + sw * i + 1.5, bw = Math.max(2, sw - 3);
      const h = t ? (base - top - 8) * Math.min(t.objem_pct || 0, 120) / 120 : 0;
      if (t && h > 0) s.appendChild(svg("rect", { x, y: base - h, width: bw, height: h, rx: Math.min(3, bw / 2), fill: (TYP_TYDNE[t.typ] || [, "var(--unk)"])[1] }));
      else s.appendChild(svg("rect", { x, y: base - 3, width: bw, height: 3, fill: "var(--grid)" }));
      const a = svg("a", { href: `#plan/${wk}` });
      const hit = svg("rect", { class: "hit", x: L + sw * i, y: top, width: sw, height: base - top });
      hit.addEventListener("mousemove", (e) => showTip(e, `<b>${wk}</b> · ${fmtD(weekStart(wk))}–${fmtD(addDays(weekStart(wk), 6))}` +
        (t ? `<br>fáze ${esc(t.faze)} · ${esc((TYP_TYDNE[t.typ] || [t.typ])[0])} · objem ${t.objem_pct} %<br>${esc(t.duraz || "")}` : "<br>bez plánu")));
      hit.addEventListener("mouseleave", hideTip);
      a.appendChild(hit); s.appendChild(a);
    });
    s.appendChild(svg("line", { x1: L, x2: W - R, y1: base, y2: base, stroke: "var(--line)" }));
    // měsíce
    let last = -1;
    weeks.forEach((wk, i) => {
      const m = pd(addDays(weekStart(wk), 3)).getUTCMonth();
      if (m === last) return;
      last = m;
      const mr = pd(addDays(weekStart(wk), 3)).getUTCFullYear();
      const a = svg("a", { href: `#plan/${mr}-${String(m + 1).padStart(2, "0")}` });
      const tx = svg("text", { x: L + sw * i + 2, y: base + 18, class: "mesic" }); tx.textContent = MES3[m];
      a.appendChild(tx); s.appendChild(a);
      s.appendChild(svg("line", { x1: L + sw * i, x2: L + sw * i, y1: base, y2: base + 6, stroke: "var(--line)" }));
    });
    // dnes a milníky
    const iw = weeks.indexOf(isoWeek(dnes));
    if (iw >= 0) {
      const x = L + sw * (iw + (weekday(dnes) + 0.5) / 7);
      s.appendChild(svg("line", { x1: x, x2: x, y1: top - 4, y2: base, stroke: "var(--crit)", "stroke-width": 2 }));
      const tx = svg("text", { x, y: base + 34, "text-anchor": "middle", style: "fill:var(--crit);font-weight:600" }); tx.textContent = "dnes"; s.appendChild(tx);
    }
    ((D.faze || {}).milniky || []).forEach((m) => {
      const k = weeks.indexOf(isoWeek(m.datum));
      if (k < 0) return;
      const x = L + sw * (k + (weekday(m.datum) + 0.5) / 7);
      s.appendChild(svg("path", { d: `M${x},${base + 40}l5,-8h-10z`, fill: "var(--accent)" }));
      const hit = svg("circle", { class: "hit", cx: x, cy: base + 36, r: 9 });
      hit.addEventListener("mousemove", (e) => showTip(e, `<b>${esc(m.nazev)}</b><br>${fmtDY(m.datum)}`));
      hit.addEventListener("mouseleave", hideTip);
      s.appendChild(hit);
    });
    c.appendChild(s);
    if (!weeks.some((w) => TYDNY[w])) c.appendChild(el("p", { class: "muted" }, "V tomto roce není plán."));
  }

  function bunkaDne(d, mimo) {
    const pdn = DNY_PLANU[d], b = el("a", { class: "den-bunka" + (mimo ? " mimo" : "") + (d === dnes ? " dnes" : ""), href: `#plan/${d}` });
    if (d === dnes && D.dnes && D.dnes.sp) b.style.setProperty("--sp", (STAV[D.dnes.sp.barva] || STAV.nevim).color);
    let h = `<div class="cislo">${pd(d).getUTCDate()}.</div>`;
    if (pdn) {
      h += zatezHtml(d);
      h += `<div class="kody">${bezVolna(jednotkyDne(d)).map((u) => esc(u.kod)).join(" · ")}</div>`;
      if (pdn.zmena) h += `<div class="muted mini">${pdn.zmena.typ === "nahrazeno" ? "upraveno" : "prohozeno"}</div>`;
    }
    if (SKUT[d]) h += `<div class="zapsano" title="zapsáno v deníku">✓ ${SKUT[d].map((t) => esc(T.TYP[t] || t)).join(", ")}</div>`;
    b.innerHTML = h;
    return b;
  }

  function viewMesic(root, y, m) {
    const c = card(root, "c12", `${MESICE[m - 1]} ${y}`.replace(/^./, (x) => x.toUpperCase()), "HIGH = těžký den · LOW = lehký · ✓ zapsaný trénink");
    const first = `${y}-${String(m).padStart(2, "0")}-01`;
    let d = addDays(first, -weekday(first));
    const g = el("div", { class: "kalendar" });
    g.appendChild(el("div", { class: "hlava" }, "týden"));
    DNY.forEach((x) => g.appendChild(el("div", { class: "hlava" }, x)));
    while (true) {
      const wk = isoWeek(d);
      const t = TYDNY[wk];
      g.appendChild(el("a", { class: "tyden-cislo", href: `#plan/${wk}`, title: t ? `fáze ${t.faze} · ${(TYP_TYDNE[t.typ] || [t.typ])[0]}` : "" },
        `${wk.slice(6)}${t ? `<span class="mini">${esc(t.faze)} · ${esc((TYP_TYDNE[t.typ] || [t.typ])[0])}</span>` : ""}`));
      for (let i = 0; i < 7; i++) { g.appendChild(bunkaDne(d, pd(d).getUTCMonth() + 1 !== m)); d = addDays(d, 1); }
      if (pd(d).getUTCMonth() + 1 !== m || pd(d).getUTCFullYear() !== y) break;
    }
    c.appendChild(g);
  }

  function stropy(c, t) {
    const s = t.stropy || {}, k = t.skutecnost;
    const rows = [["Sprint ≥ 95 %", "sprint_nad95_m", "m"], ["Sprint 90–95 %", "sprint_90_95_m", "m"], ["Odrazy (kontakty)", "kontakty", ""], ["Posilovny", "posilovna", ""]];
    const box = el("div", { class: "stropy" });
    rows.forEach(([l, key, u]) => {
      if (s[key] === undefined && !k) return;
      box.appendChild(el("div", {}, `<div class="sub">${esc(l)}</div><div><b>strop ${s[key] ?? "–"}${u ? " " + u : ""}</b>` +
        `<span class="muted"> · skutečnost ${k ? esc(k[key]) + (u ? " " + u : "") : "zatím nic"}</span></div>`));
    });
    c.appendChild(box);
  }

  function viewTyden(root, wk) {
    const t = TYDNY[wk], od = weekStart(wk);
    const c = card(root, "c12 tyden-hlava", `Týden ${wk.slice(6)} · ${fmtD(od)} – ${fmtDY(addDays(od, 6))}`);
    if (!t) { c.appendChild(el("p", { class: "muted" }, "Tento týden není v plánu.")); }
    else {
      const fz = ((D.faze || {}).faze || []).find((f) => f.kod === t.faze);
      c.appendChild(el("div", { class: "chips" },
        `<span class="chip">Fáze <b>${esc(t.faze)}</b>${fz ? " · " + esc(fz.nazev) : ""}</span><span class="chip">${esc((TYP_TYDNE[t.typ] || [t.typ])[0])}</span>` +
        `<span class="chip">objem <b>${esc(t.objem_pct)} %</b></span>${t.sablona ? `<span class="chip">${esc(SABLONA[t.sablona] || "šablona " + t.sablona)}</span>` : ""}`));
      if (t.duraz) c.appendChild(el("p", {}, esc(t.duraz)));
      stropy(c, t);
      porada(c, t.porada, "Porada k týdnu");
      if (t.poznamka) c.appendChild(el("p", { class: "muted" }, esc(t.poznamka)));
    }
    const days = [...Array(7)].map((_, i) => addDays(od, i));
    if (!days.some((d) => DNY_PLANU[d])) {
      if (t) card(root, "c12").appendChild(el("p", { class: "muted" }, NEROZEPSANO));
      const g = card(root, "c12 tyden-dny");
      const row = el("div", { class: "sedm" });
      days.forEach((d) => row.appendChild(bunkaDne(d, false)));
      g.appendChild(row);
      return;
    }
    const g = card(root, "c12 tyden-dny");
    const row = el("div", { class: "sedm" });
    days.forEach((d) => {
      const pdn = DNY_PLANU[d];
      const b = el("a", { class: "den-sloupec" + (d === dnes ? " dnes" : ""), href: `#plan/${d}` });
      let h = `<div class="sub">${esc(denText(d))}</div>`;
      if (pdn) {
        h += zatezHtml(d);
        jednotkyDne(d).forEach((u) => {
          h += `<div class="jed"><b>${esc(u.kod)}</b> ${esc(nazevJ(u.kod))}${u.cast_dne ? ` <span class="muted mini">${esc(u.cast_dne)}</span>` : ""}` +
            `${u.cil ? `<div class="muted mini">${esc(u.cil)}</div>` : ""}</div>`;
        });
        if (pdn.prevence) h += `<div class="muted mini">+ ${esc(pdn.prevence)}</div>`;
        if (pdn.zmena) h += `<div class="mini zm">${pdn.zmena.typ === "nahrazeno" ? "lehčí náhrada" : `prohozeno s ${esc(denText(pdn.zmena.s))}`}</div>`;
      } else h += `<div class="muted mini">bez rozpisu</div>`;
      if (SKUT[d]) h += `<div class="zapsano">✓ ${SKUT[d].map((x) => esc(T.TYP[x] || x)).join(", ")}</div>`;
      b.innerHTML = h;
      row.appendChild(b);
    });
    g.appendChild(row);
  }

  // Nastavení a provedení: co je v plánu, má přednost před obecným popisem v databázi cviků.
  const START = { polovysoky: "polovysoký", vysoky: "vysoký", bloky: "z bloků", letmy: "letmý" };
  const PUVOD = { D: "doloženo studií", P: "praxe trenérů", N: "náš návrh, dolaď podle sebe" };
  function nastaveniHtml(p, cv) {
    const z = (k) => p[k] || (cv && cv[k]) || "";
    const obecne = cv && cv.nastaveni && p.nastaveni ? cv.nastaveni : "";
    let h = z("nastaveni") ? `<div class="mini nastaveni"><b>Nastavení:</b> ${esc(z("nastaveni"))}</div>` : "";
    const puvod = p.nastaveni ? p.puvod : cv && cv.nastaveni_puvod;
    const dalsi = [["Obecně u cviku", obecne], ["Rozsah", z("rozsah")], ["Typická chyba", z("chyba")],
      ["Konec cviku", !p.ukoncit_kdyz && cv ? cv.stop : ""], ["Příští dávka", !p.progrese && cv ? cv.dalsi_davka : ""],
      ["Zapiš", z("zapsat")], ["Odkud nastavení je", PUVOD[puvod] || ""]].filter((x) => x[1]);
    if (dalsi.length) h += `<details class="mini detail"><summary>Provedení do detailu</summary><dl>${dalsi.map(([a, b]) =>
      `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl></details>`;
    return h;
  }

  function polozkaHtml(p) {
    const cv = p.cvik ? CVIKY[p.cvik] : null;
    const jmeno = cv ? `<a href="#cviky/${esc(p.cvik)}">${esc(cv.nazev)}</a>` : esc(p.popis || "");
    const dav = [];
    if (p.serie || p.opakovani !== undefined && p.opakovani !== null) {
      dav.push(`${p.serie && !(p.serie === 1 && typeof p.opakovani === "string") ? esc(p.serie) + " × " : ""}${esc(p.opakovani ?? "")}${p.vzdalenost_m ? " × " + esc(p.vzdalenost_m) + " m" : ""}`);
    }
    if (p.kg_navrh !== undefined) dav.push(`<b>${num(p.kg_navrh)} kg</b> @ RIR ${esc(p.rir)}`);
    else if (p.rir !== undefined && p.rir !== null) dav.push(`RIR ${esc(p.rir)}`);
    if (p.zatez && !(p.rir !== undefined && p.rir !== null && /^RIR/.test(p.zatez))) dav.push(esc(p.zatez));
    if (p.start) dav.push(`start ${esc(START[p.start] || p.start)}`);
    const tempo = p.tempo || (cv && cv.tempo);
    if (tempo && !dav.some((x) => x.includes(esc(tempo)))) dav.push(`tempo ${esc(tempo)}${/(^|-)X(-|,|$)/.test(tempo) ? " (X = co nejrychleji)" : ""}`);
    if (p.pauza && !/^(–|—)$/.test(p.pauza)) dav.push(/^(bez pauzy|chůze|hned)/.test(p.pauza) ? esc(p.pauza) : `pauza ${esc(p.pauza)}`);
    let h = `<div class="pol-hd"><span class="badge">${esc(p.poradi)}</span><span class="grow"><b>${jmeno}</b>` +
      `${cv && p.popis && p.popis !== cv.nazev ? ` <span class="muted">${esc(p.popis)}</span>` : ""}</span>` +
      `${p.od_min !== undefined && p.od_min !== null ? `<span class="mini muted od-min">od ${esc(p.od_min)}. min</span>` : ""}</div>`;
    h += `<div class="dav">${dav.join(" · ")}</div>`;
    if (p.kalibrace) h += `<div class="kalib">${esc(p.kalibrace)}</div>`;
    if (p.e1rm) h += `<div class="muted mini">odhad maxima ${num(p.e1rm)} kg z ${fmtD(p.e1rm_datum)}${p.e1rm_starsi ? " (starší údaj)" : ""}</div>`;
    if (p.nabeh && p.nabeh.length) h += `<div class="mini">Náběh: ${p.nabeh.map((n) => `${num(n.kg)} kg × ${esc(n.opakovani)}`).join(" → ")}</div>`;
    if (p.vzdalenost_m && p.intenzita_pct) h += `<div class="mini">${p.cil_cas ? `Cílový čas: <b>${num(p.cil_cas, 2)} s</b> (${esc(p.intenzita_pct)} %)` : esc(p.cil_text || BEZ_CILE)}</div>`;
    h += nastaveniHtml(p, cv);
    const myslet = (p.na_co_myslet && p.na_co_myslet.length) ? p.na_co_myslet : (cv && cv.pokyny) || [];
    if (myslet.length) h += `<div class="myslet"><span class="lbl">Na co myslet</span><ul>${myslet.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
    if (p.ukoncit_kdyz) h += `<div class="mini stopka">Ukonči, když ${esc(p.ukoncit_kdyz)}</div>`;
    if (p.progrese) h += `<div class="mini muted">Progrese: ${esc(p.progrese)}</div>`;
    if (cv && cv.pozor) h += `<div class="mini pozor">Pozor: ${esc(cv.pozor)}</div>`;
    return h;
  }

  function jednotkaKarta(parent, u) {
    const j = JED[u.kod] || {};
    const c = el("div", { class: "jednotka" });
    c.appendChild(el("div", { class: "hd" }, `<h2><span class="badge">${esc(u.kod)}</span> ${esc(j.nazev || u.kod)}</h2>` +
      `<span class="muted">${[u.cast_dne, u.delka_min ? `asi ${u.delka_min} min` : ""].filter(Boolean).map(esc).join(" · ")}</span>`));
    if (u.cil) c.appendChild(el("p", { class: "cil" }, esc(u.cil)));
    if (!(u.bloky || []).length && j.popis) c.appendChild(el("p", { class: "muted" }, esc(j.popis)));
    (u.bloky || []).forEach((b) => {
      const bl = el("div", { class: "blok" + (b.hlavni ? " hlavni" : "") });
      bl.appendChild(el("div", { class: "lbl" }, esc(b.nazev)));
      const groups = [];
      (b.polozky || []).forEach((p) => {
        const L = String(p.poradi || "").charAt(0), g = groups[groups.length - 1];
        if (g && g.L === L && L) g.items.push(p); else groups.push({ L, items: [p] });
      });
      groups.forEach((g) => {
        const box = el("div", { class: "skupina" + (g.items.length > 1 ? " superserie" : "") });
        if (g.items.length > 1) box.appendChild(el("div", { class: "mini muted" }, `Supersérie ${esc(g.items.map((x) => x.poradi).join(" → "))}, pak pauza a znovu`));
        g.items.forEach((p) => box.appendChild(el("div", { class: "polozka" }, polozkaHtml(p))));
        bl.appendChild(box);
      });
      c.appendChild(bl);
    });
    T.hooks.jednotka && T.hooks.jednotka(c, u, parent.dataset.datum);
    parent.appendChild(c);
  }

  function skutecnostKarta(root, d, pdn) {
    const c = card(root, "c4 skutecnost", "Zapsáno v deníku");
    const tr = (pdn && pdn.skutecnost) || null;
    const list = tr || [];
    if (!list.length && !SKUT[d]) { empty(c, d > dnes ? "Den ještě nenastal." : "Nic zapsáno."); }
    list.forEach((t) => {
      let h = `<b>${esc(T.TYP[t.typ] || t.typ)}</b>${t.zatez ? ` <span class="zatez z-${esc(t.zatez)}">${esc(t.zatez)}</span>` : ""}`;
      h += `<div class="muted mini">${[t.delka_min ? t.delka_min + " min" : "", t.srpe !== null && t.srpe !== undefined ? "RPE " + t.srpe : "", t.jednotka_kod ? "jednotka " + t.jednotka_kod : ""].filter(Boolean).map(esc).join(" · ")}</div>`;
      (t.useky || []).forEach((u) => { h += `<div class="mini">${esc(u.vzdalenost_m)} m${u.opakovani > 1 ? " × " + esc(u.opakovani) : ""}${u.cas_s ? ` · ${num(u.cas_s, 2)} s (${esc(u.metoda)})` : ""}</div>`; });
      (t.serie || []).forEach((s) => { h += `<div class="mini">${esc(s.cvik)}: ${s.kg !== null && s.kg !== undefined ? num(s.kg) + " kg × " : ""}${esc(s.opakovani ?? "–")}${s.serie > 1 ? ` (${esc(s.serie)} série)` : ""}${s.rir !== null && s.rir !== undefined ? " @ RIR " + esc(s.rir) : ""}${s.rpe !== null && s.rpe !== undefined ? " @ RPE " + esc(s.rpe) : ""}</div>`; });
      if (t.poznamka) h += `<div class="muted mini">${esc(t.poznamka)}</div>`;
      c.appendChild(el("div", { class: "zaznam" }, h));
    });
    ((pdn && pdn.bolest) || []).forEach((b) => c.appendChild(el("div", { class: "mini pozor" }, `Bolest: ${esc(b.misto)} ${esc(b.skore ?? "–")}/10`)));
    T.hooks.skutecnost && T.hooks.skutecnost(c, d);
  }

  function viewDen(root, d) {
    const pdn = DNY_PLANU[d];
    if (d === dnes && P && P.doporuceni) kartaDoporuceni(root, P.doporuceni, "c12", (P.doporuceni.zmeny || []).length > 0);
    const c = card(root, "c8 den-plan", `${denText(d)} ${pd(d).getUTCFullYear()}`);
    c.dataset.datum = d;
    const t = TYDNY[isoWeek(d)];
    if (!pdn) {
      c.appendChild(el("p", { class: "muted" }, t ? NEROZEPSANO : "Na tento den není rozepsaný plán."));
    } else {
      c.appendChild(el("div", { class: "chips" }, zatezHtml(d) +
        (t ? `<span class="chip">fáze ${esc(t.faze)} · ${esc((TYP_TYDNE[t.typ] || [t.typ])[0])}</span>` : "")));
      if (pdn.zmena) c.appendChild(el("p", { class: "zm" }, `${pdn.zmena.typ === "nahrazeno" ? "Lehčí náhrada kvůli změně" : "Prohozeno s"} ${esc(denText(pdn.zmena.s))}${pdn.zmena.duvod ? ": " + esc(pdn.zmena.duvod) : ""} (${esc((pdn.zmena.pravidla || []).join(", "))}).`));
      const us = bezVolna(jednotkyDne(d)), jinak = zmenaDnes(d) && bezVolna(pdn.jednotky);
      if (!jinak) porada(c, pdn.porada);
      us.forEach((u) => jednotkaKarta(c, u));
      if (jinak && jinak.length) {                     // původní trénink i s poradou k němu jen za klepnutím
        const det = el("details", { class: "puvodni-plan" });
        det.appendChild(el("summary", {}, `Původně v plánu: ${esc(jinak.map((u) => nazevJ(u.kod)).join(", "))}`));
        porada(det, pdn.porada);
        jinak.forEach((u) => jednotkaKarta(det, u));
        c.appendChild(det);
      }
      if (!us.length) c.appendChild(el("p", {}, "Volno. Procházka nebo lehký pohyb podle chuti."));
      if (pdn.prevence) c.appendChild(el("p", { class: "prevence" }, `Prevence: <b>${esc(pdn.prevence)}</b> ${esc(nazevJ(pdn.prevence))}`));
      if (pdn.poznamka) c.appendChild(el("p", { class: "muted" }, esc(pdn.poznamka)));
    }
    skutecnostKarta(root, d, pdn);
  }

  function viewPlan(root, cesta) {
    if (!P || !(P.tydny || []).length && !Object.keys(DNY_PLANU).length) {
      empty(card(root, "c12", "Tréninkový plán"), "Plán zatím není (denik/plan/tydny.json).");
      return "";
    }
    const x = parseCesta(cesta || "");
    navigace(root, x);
    if (x.lvl === "rok") viewRok(root, x.rok);
    else if (x.lvl === "mesic") viewMesic(root, x.rok, x.mesic);
    else if (x.lvl === "tyden") viewTyden(root, x.tyden);
    else viewDen(root, x.den);
    return cestaZ(x);
  }
  T.VIEWS.plan = viewPlan;
  T.FRESH.add("plan");

  // ---------- záložka Cviky ----------
  const normal = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const CNS = { nizka: "nízká", stredni: "střední", vysoka: "vysoká" };
  function viewCviky(root, cesta) {
    const all = (P && P.cviky) || [];
    const kat = Object.fromEntries(((P && P.kategorie) || []).map((k) => [k.kod, k.nazev]));
    const c = card(root, "c12 cviky", "Databáze cviků", DUKAZY);
    if (!all.length) { empty(c, "Databáze cviků se načte z coach-kb/data/cviky.json."); return ""; }
    const st = { q: "", kat: "", faze: "", cns: "", dukaz: "" };
    const filtr = el("div", { class: "filtr" });
    const q = el("input", { type: "search", placeholder: "Hledat cvik (česky, anglicky, účel)…", "aria-label": "hledat cvik" });
    filtr.appendChild(q);
    const sel = (key, label, opts) => {
      const s = el("select", { "aria-label": label });
      s.innerHTML = `<option value="">${esc(label)}</option>` + opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
      s.addEventListener("change", () => { st[key] = s.value; draw(); });
      filtr.appendChild(s);
    };
    const faze = [...new Set(all.flatMap((x) => x.faze || []))].sort();
    sel("faze", "Fáze: vše", faze.map((f) => [f, "fáze " + f]));
    sel("cns", "Nervová náročnost: vše", Object.entries(CNS));
    sel("dukaz", "Důkazy: vše", [["D", "D – doloženo"], ["P", "P – praxe"], ["SPOR", "SPOR – rozporné"]]);
    c.appendChild(filtr);
    const chips = el("div", { class: "segs" });
    [["", "Vše"], ...Object.entries(kat)].forEach(([k, l]) => {
      const b = el("button", { class: "seg" + (k === "" ? " on" : ""), "data-k": k }, esc(l));
      b.addEventListener("click", () => { st.kat = k; chips.querySelectorAll(".seg").forEach((x) => x.classList.toggle("on", x.dataset.k === k)); draw(); });
      chips.appendChild(b);
    });
    c.appendChild(chips);
    const pocet = el("p", { class: "muted pocet" });
    c.appendChild(pocet);
    const list = el("div", { class: "cviky-list" });
    c.appendChild(list);
    q.addEventListener("input", () => { st.q = normal(q.value); draw(); });
    function draw(openId) {
      list.innerHTML = "";
      const f = all.filter((x) => (!st.kat || x.kategorie === st.kat) && (!st.faze || (x.faze || []).includes(st.faze)) &&
        (!st.cns || x.intenzita_cns === st.cns) && (!st.dukaz || x.dukaz === st.dukaz) &&
        (!st.q || normal([x.nazev, x.nazev_en, x.ucel, ...(x.aliasy || [])].join(" ")).includes(st.q)));
      pocet.textContent = `Nalezeno ${f.length} z ${all.length} cviků`;
      f.forEach((x) => {
        const d = el("details", { class: "cvik", id: "cvik-" + x.id });
        if (x.id === openId) d.open = true;
        d.appendChild(el("summary", {}, `<b>${esc(x.nazev)}</b> <span class="muted">${esc(x.nazev_en || "")}</span>` +
          `<span class="tags"><span class="badge">${esc(kat[x.kategorie] || x.kategorie)}</span><span class="badge">CNS ${esc(CNS[x.intenzita_cns] || x.intenzita_cns)}</span>` +
          `<span class="badge dukaz-${esc(x.dukaz)}" title="${esc(DUKAZY)}">${esc(x.dukaz)}</span>${(x.faze || []).length ? `<span class="badge">fáze ${esc(x.faze.join(", "))}</span>` : ""}</span>`));
        if (x.pozor) d.appendChild(el("div", { class: "pozor" }, `Pozor: ${esc(x.pozor)}`));
        let h = "";
        if (x.ucel) h += `<p><span class="lbl">Účel</span><br>${esc(x.ucel)}</p>`;
        if (x.davkovani) h += `<p><span class="lbl">Dávkování</span><br>${esc(x.davkovani)}</p>`;
        if ((x.pokyny || []).length) h += `<div class="myslet"><span class="lbl">Na co myslet</span><ul>${x.pokyny.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>`;
        if ((x.pomucky || []).length) h += `<p class="mini"><span class="lbl">Pomůcky</span> ${esc(x.pomucky.join(", "))}</p>`;
        if (x.zdroj) h += `<p class="mini muted">Zdroj: ${esc(x.zdroj)}</p>`;
        d.appendChild(el("div", { class: "telo" }, h));
        list.appendChild(d);
      });
      if (!f.length) empty(list, "Žádný cvik neodpovídá filtru.");
    }
    const openId = CVIKY[cesta] ? cesta : "";
    draw(openId);
    if (openId) setTimeout(() => { const e = document.getElementById("cvik-" + openId); if (e) e.scrollIntoView({ block: "center" }); }, 0);
    return openId;
  }
  T.VIEWS.cviky = viewCviky;
  T.FRESH.add("cviky");
  T.plan = { kartaDoporuceni, porada, isoWeek, weekStart, denText, popisStupne, info, bindInfo, SKALY, JED, CVIKY, DNY_PLANU, TYDNY, TYP_TYDNE, START, NEROZEPSANO, ROLE };
})();
