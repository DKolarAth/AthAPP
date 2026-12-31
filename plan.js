"use strict";
// Tréninkový plán, doporučení dne, porada trenérů, vysvětlivky škál a databáze cviků.
(function () {
  const T = window.TR;
  const { D, el, svg, esc, card, empty, legend, showTip, hideTip, fmtD, fmtDY, pd, num, STAV } = T;
  const P = D.plan || null;
  const DNY = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
  const MESICE = ["leden", "únor", "březen", "duben", "květen", "červen", "červenec", "srpen", "září", "říjen", "listopad", "prosinec"];
  const MESICE2 = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"];
  const DNY_DLOUHE = ["Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota", "Neděle"];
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
  const ZATEZ = { HIGH: "těžký den", LOW: "lehký den" };
  const zatezHtml = (d) => { const z = zatezDne(d); return `<i class="zatez z-${esc(z)}" role="img" aria-label="${esc(ZATEZ[z] || "volno")}"></i>`; };
  const kodyDne = (d) => bezVolna(jednotkyDne(d)).map((u) => u.kod).join(" ");
  // Texty pro atleta: bez interních kódů; varování u cviku jen když je hlášená bolest.
  const male = (n) => /^[A-ZÁ-Ž][a-zá-ž]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n;
  // Kód jednotky nahradí její název (na začátku věty s velkým písmenem), kódy pravidel zmizí.
  const nazvyMistoKodu = (s) => s.replace(/(^|[^\w-])([A-Z]{2,}(?:-[0-9A-Z]+)?)(?![\w-])/g, (cele, pred, kod, i) => {
    if (!Object.prototype.hasOwnProperty.call(JED, kod)) return cele;
    return pred + (/(^|[.!?]\s*)$/.test(s.slice(0, i) + pred) ? nazevJ(kod) : male(nazevJ(kod)));
  });
  const cisti = (s) => nazvyMistoKodu(String(s ?? "").replace(/\s*\((?:[^()]*\b(?:KB \d|[A-Z]{3}-\d{2}|SP-[a-z]+)[^()]*|pojistka SP)\)/g, "").replace(/^[A-Z]{2,4}-\d{2}:\s*/, "")
    .replace(/\s+podle (?:checklistu v |checklistu )?KB \d+(?: §\d+)?/g, "")).trim();
  // U pokynu stop patří na obrazovku i to, kdy skončí.
  const platiDokud = (dop) => { const h = ((dop || {}).hlasy || []).find((x) => x.verdikt === "stop" && x.konec_kdyz); return h ? `Konec zákazu: ${cisti(h.konec_kdyz).replace(/\.$/, "")}.` : ""; };
  const cilJ = (u) => String(u.kod).startsWith("VL-") ? String(u.cil || "") : cisti(u.cil);   // co napsal atlet, se nepřepisuje
  const vetaZmeny = (z) => !z ? "" : z.typ === "navic" ? "K plánu máš vlastní trénink navíc." : z.typ === "vlastni" ? `Upraveno podle tebe.${z.duvod && z.duvod !== "Volno" ? ` V plánu bylo: ${z.duvod}.` : ""}` : "";
  const velke = (s) => s.replace(/^./, (x) => x.toUpperCase());
  const nazvy = (us) => velke(us.map((u, i) => (i ? male(nazevJ(u.kod)) : nazevJ(u.kod))).join(" a "));
  const hlava = (nadpis, pod) => T.hooks.hlava && T.hooks.hlava(nadpis, pod);
  let DENIK = {};                                             // zápisy z telefonu i z PC (doplní T.hooks.denik)
  const zapsane = (d) => { const z = ((DENIK[d] || {}).treninky || []).map((x) => x.typ); return z.length ? z : SKUT[d] || []; };
  const typy = (l) => velke([...new Set(l)].map((x) => (T.TYP[x] || x).toLowerCase()).join(", "));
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
        (h.konec_kdyz ? `<span class="mini muted">konec zákazu: ${esc(h.konec_kdyz)}</span>` : "")));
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
  const datumSlovy = (s) => `${pd(s).getUTCDate()}. ${MESICE2[pd(s).getUTCMonth()]}`;

  // Jeden řádek: předchozí, Týden / Měsíc / Rok, další. Na den se jde klepnutím v týdnu nebo měsíci.
  function navigace(root, x) {
    const od = x.lvl === "tyden" ? addDays(weekStart(x.tyden), 3) : x.lvl === "den" ? x.den : x.lvl === "mesic" ? `${x.rok}-${String(x.mesic).padStart(2, "0")}-01` : `${x.rok}-01-04`;
    const zaklad = x.lvl === "rok" && isoWeek(dnes).startsWith(String(x.rok)) || x.lvl === "mesic" && dnes.startsWith(cestaZ(x)) ? dnes : od, z = pd(zaklad);
    const cile = { tyden: { lvl: "tyden", tyden: isoWeek(zaklad) }, mesic: { lvl: "mesic", rok: z.getUTCFullYear(), mesic: z.getUTCMonth() + 1 }, rok: { lvl: "rok", rok: +isoWeek(zaklad).slice(0, 4) } };
    const n = el("nav", { class: "plan-nav c12", "aria-label": "Období" }), seg = el("div", { class: "segs" });
    n.appendChild(el("a", { class: "seg sipka", href: odkaz(posun(x, -1)), "aria-label": "Předchozí" }, "‹"));
    [["tyden", "Týden"], ["mesic", "Měsíc"], ["rok", "Rok"]].forEach(([k, l]) =>
      seg.appendChild(el("a", { class: "seg" + (k === x.lvl ? " on" : ""), href: odkaz(cile[k]), ...(k === x.lvl ? { "aria-current": "true" } : {}) }, l)));
    n.appendChild(seg);
    n.appendChild(el("a", { class: "seg sipka", href: odkaz(posun(x, 1)), "aria-label": "Další" }, "›"));
    root.appendChild(n);
  }
  function zpetNaDnesek(root, x) {
    if (cestaZ(x) !== cestaZ(naDnes(x.lvl))) root.appendChild(el("a", { class: "na-dnesek c12", href: odkaz(naDnes(x.lvl)) }, "Zpět na dnešek"));
  }

  function weeksOfYear(y) {
    const out = [];
    let w = weekStart(`${y}-W01`);
    while (w && isoWeek(w).startsWith(String(y))) { out.push(isoWeek(w)); w = addDays(w, 7); }
    return out;
  }

  function viewRok(root, y) {
    hlava(`Rok ${y}`, "Sloupec je objem týdne");
    const c = card(root, "c12 rok");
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
    const box = el("div", { class: "posuvne" });               // na úzké obrazovce se posouvá do strany, ať jdou čísla přečíst
    box.appendChild(s); c.appendChild(box);
    if (iw >= 0) setTimeout(() => { box.scrollLeft = (iw / weeks.length) * box.scrollWidth - box.clientWidth / 2; }, 0);
    if (!weeks.some((w) => TYDNY[w])) c.appendChild(el("p", { class: "muted" }, "V tomto roce není plán."));
  }

  function bunkaDne(d, mimo) {
    const pdn = DNY_PLANU[d], zap = zapsane(d);
    return el("a", { class: "den-bunka" + (mimo ? " mimo" : "") + (d === dnes ? " dnes" : ""), href: `#plan/${d}`, "data-kody": kodyDne(d) },
      `<span class="cislo">${pd(d).getUTCDate()}</span>${pdn ? zatezHtml(d) : ""}${zap.length ? FAJFKA : ""}`);
  }
  const FAJFKA = '<svg class="fajfka" viewBox="0 0 24 24" role="img" aria-label="zapsáno"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const LEGENDA = '<span><i class="zatez z-HIGH"></i>těžký</span><span><i class="zatez z-LOW"></i>lehký</span>';

  function viewMesic(root, y, m) {
    hlava(velke(`${MESICE[m - 1]} ${y}`), "Klepni na den nebo číslo týdne");
    const c = card(root, "c12 mesic-karta");
    const first = `${y}-${String(m).padStart(2, "0")}-01`;
    let d = addDays(first, -weekday(first));
    const g = el("div", { class: "kalendar" });
    g.appendChild(el("div", { class: "hlava" }));
    DNY.forEach((x) => g.appendChild(el("div", { class: "hlava" }, x)));
    while (true) {
      const wk = isoWeek(d);
      const t = TYDNY[wk];
      g.appendChild(el("a", { class: "tyden-cislo", href: `#plan/${wk}`, "aria-label": `Týden ${+wk.slice(6)}${t ? ", " + (TYP_TYDNE[t.typ] || [t.typ])[0] : ""}` }, String(+wk.slice(6))));
      for (let i = 0; i < 7; i++) { g.appendChild(bunkaDne(d, pd(d).getUTCMonth() + 1 !== m)); d = addDays(d, 1); }
      if (pd(d).getUTCMonth() + 1 !== m || pd(d).getUTCFullYear() !== y) break;
    }
    c.appendChild(g);
    c.appendChild(el("p", { class: "legenda" }, LEGENDA));
  }

  function stropy(c, t) {
    const s = t.stropy || {}, k = t.skutecnost;
    const rows = [["Sprint ≥ 95 %", "sprint_nad95_m", "m"], ["Sprint 90–95 %", "sprint_90_95_m", "m"], ["Odrazy (kontakty)", "kontakty", ""], ["Posilovny", "posilovna", ""]];
    const box = el("div", { class: "stropy" });
    rows.forEach(([l, key, u]) => {
      if (s[key] === undefined && !k) return;
      box.appendChild(el("div", {}, `<div class="sub">${esc(l)}</div><div>${k ? `<b>${esc(k[key])}</b> z nejvýš` : "nejvýš"} ${esc(s[key] ?? "–")}${u ? " " + u : ""}</div>`));
    });
    c.appendChild(box);
  }

  function viewTyden(root, wk) {
    const t = TYDNY[wk], od = weekStart(wk), dny = [...Array(7)].map((_, i) => addDays(od, i)), konec = addDays(od, 6);
    const rozsah = pd(od).getUTCMonth() === pd(konec).getUTCMonth() ? `${pd(od).getUTCDate()}. až ${datumSlovy(konec)}` : `${datumSlovy(od)} až ${datumSlovy(konec)}`;
    hlava(wk === isoWeek(dnes) ? "Tento týden" : `Týden ${+wk.slice(6)}`, rozsah);
    const c = card(root, "c12 tyden-karta"), ul = el("ul", { class: "tyden" });
    if (t && t.duraz) c.appendChild(el("p", { class: "duraz" }, esc(cisti(t.duraz))));
    dny.forEach((d) => {
      const pdn = DNY_PLANU[d], us = pdn ? bezVolna(jednotkyDne(d)) : [], zap = zapsane(d), min = us.reduce((a, u) => a + (u.delka_min || 0), 0);
      // den, který už je zapsaný, ukazuje, co se opravdu dělalo
      const co = zap.length ? typy(zap) : !pdn ? "Zatím nerozepsáno" : us.length ? nazvy(us) : "Volno";
      const pod = zap.length ? "" : us.length ? [min ? `Asi ${min} minut` : "", cilJ(us[0])].filter(Boolean).join(". ") : "";
      const li = el("li", d === dnes ? { class: "dnes" } : {});
      li.appendChild(el("a", { href: `#plan/${d}`, "data-kody": kodyDne(d), ...(d === dnes ? { "aria-current": "date" } : {}) },
        `<span class="d"><b>${pd(d).getUTCDate()}</b>${DNY[weekday(d)].toLowerCase()}</span>${pdn ? zatezHtml(d) : "<i></i>"}` +
        `<span class="co"><b>${esc(co)}</b>${pod ? `<span class="muted">${esc(pod)}</span>` : ""}</span>${zap.length ? FAJFKA : ""}`));
      ul.appendChild(li);
    });
    c.appendChild(ul);
    c.appendChild(el("p", { class: "legenda" }, LEGENDA));
    if (!t) return;
    const o = card(root, "c12"), det = el("details", { class: "vic" }), fz = ((D.faze || {}).faze || []).find((f) => f.kod === t.faze);
    det.appendChild(el("summary", {}, "O tomhle týdnu"));
    det.appendChild(el("p", {}, `${fz ? esc(fz.nazev) + ", " : ""}${esc((TYP_TYDNE[t.typ] || [t.typ])[0])}. Objem ${esc(t.objem_pct)} % běžného týdne.`));
    stropy(det, t);
    if (t.poznamka) det.appendChild(el("p", { class: "muted" }, esc(cisti(t.poznamka))));
    o.appendChild(det);
  }

  // Nastavení a provedení: co je v plánu, má přednost před obecným popisem v databázi cviků.
  const START = { polovysoky: "polovysoký", vysoky: "vysoký", bloky: "z bloků", letmy: "letmý" };
  const PUVOD = { D: "doloženo studií", P: "praxe trenérů", N: "náš návrh, dolaď podle sebe" };
  function nastaveniHtml(p, cv) {
    const z = (k) => p[k] || (cv && cv[k]) || "";
    const obecne = cv && cv.nastaveni && p.nastaveni ? cv.nastaveni : "";
    let h = z("nastaveni") ? `<div class="nastaveni"><b>Nastavení:</b> ${esc(cisti(z("nastaveni")))}</div>` : "";
    const puvod = p.nastaveni ? p.puvod : cv && cv.nastaveni_puvod;
    const dalsi = [["Obecně u cviku", obecne], ["Rozsah", z("rozsah")], ["Typická chyba", z("chyba")],
      ["Konec cviku", !p.ukoncit_kdyz && cv ? cv.stop : ""], ["Příští dávka", !p.progrese && cv ? cv.dalsi_davka : ""],
      ["Zapiš", z("zapsat")], ["Odkud nastavení je", PUVOD[puvod] || ""]].filter((x) => x[1]);
    if (dalsi.length) h += `<dl>${dalsi.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(cisti(b))}</dd>`).join("")}</dl>`;
    return h;
  }

  function polozkaHtml(p) {
    const cv = p.cvik ? CVIKY[p.cvik] : null;
    const jmeno = cv ? `<a href="#cviky/${esc(p.cvik)}">${esc(cv.nazev)}</a>` : esc(p.popis || "");
    const dav = [];
    if (p.serie || p.opakovani !== undefined && p.opakovani !== null) {
      dav.push(`${p.serie && !(p.serie === 1 && (typeof p.opakovani === "string" || p.vzdalenost_m)) ? esc(p.serie) + " × " : ""}${esc(p.opakovani ?? "")}${p.vzdalenost_m ? " × " + esc(p.vzdalenost_m) + " m" : ""}`);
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
    h += `<div class="dav">${dav.join(", ")}</div>`;
    if (p.kalibrace) h += `<div class="kalib">${esc(cisti(p.kalibrace))}</div>`;
    if (p.e1rm) h += `<div class="muted mini">odhad maxima ${num(p.e1rm)} kg z ${fmtD(p.e1rm_datum)}${p.e1rm_starsi ? " (starší údaj)" : ""}</div>`;
    if (p.nabeh && p.nabeh.length) h += `<div class="mini">Náběh: ${p.nabeh.map((n) => `${num(n.kg)} kg × ${esc(n.opakovani)}`).join(" → ")}</div>`;
    if (p.vzdalenost_m && p.intenzita_pct) h += `<div class="mini">${p.cil_cas ? `Cílový čas: <b>${num(p.cil_cas, 2)} s</b> (${esc(p.intenzita_pct)} %)` : esc(p.cil_text || BEZ_CILE)}</div>`;
    if (p.ukoncit_kdyz) h += `<div class="mini stopka">Ukonči, když ${esc(cisti(p.ukoncit_kdyz))}</div>`;
    if (cv && cv.pozor && (!T.hooks.boli || T.hooks.boli())) h += `<div class="mini pozor">Pozor: ${esc(cisti(cv.pozor))}</div>`;
    const myslet = (p.na_co_myslet && p.na_co_myslet.length) ? p.na_co_myslet : (cv && cv.pokyny) || [];
    const jak = (myslet.length ? `<ul>${myslet.map((x) => `<li>${esc(cisti(x))}</li>`).join("")}</ul>` : "") + nastaveniHtml(p, cv) +
      (p.progrese ? `<div class="mini muted">Příště: ${esc(cisti(p.progrese))}</div>` : "");
    return jak ? h + `<details class="detail"><summary>Jak na to</summary>${jak}</details>` : h;
  }

  function jednotkaKarta(parent, u) {
    const j = JED[u.kod] || {};
    const c = el("div", { class: "jednotka", "data-kod": u.kod });
    c.appendChild(el("div", { class: "hd" }, `<h2>${esc(j.nazev || u.kod)}</h2>` +
      `<span class="muted">${[u.cast_dne, u.delka_min ? `asi ${u.delka_min} min` : ""].filter(Boolean).map(esc).join(" · ")}</span>`));
    if (u.cil) c.appendChild(el("p", { class: "cil" }, esc(cilJ(u))));
    if (!(u.bloky || []).length && j.popis) c.appendChild(el("p", { class: "muted" }, esc(j.popis)));
    (u.bloky || []).forEach((b) => {
      const bl = el("details", { class: "blok" + (b.hlavni ? " hlavni" : ""), ...(b.hlavni ? { open: "" } : {}) });   // rozcvička a závěr jen na klepnutí
      bl.appendChild(el("summary", {}, esc(b.nazev)));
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
    const den = DENIK[d] || {}, list = (den.treninky || []).length ? den.treninky : (pdn && pdn.skutecnost) || [], bol = (den.bolest || []).length ? den.bolest : (pdn && pdn.bolest) || [];
    if (!list.length && !bol.length) return;
    const c = card(root, "c4 skutecnost", "Zapsáno"), jeN = (v) => v !== null && v !== undefined;
    list.forEach((t) => {
      let h = `<b>${esc(t.jednotka_kod ? nazevJ(t.jednotka_kod) : T.TYP[t.typ] || t.typ)}</b>`;
      h += `<div class="muted">${[t.delka_min ? `${t.delka_min} min` : "", jeN(t.srpe) ? `náročnost ${t.srpe} z 10` : ""].filter(Boolean).map(esc).join(", ")}</div>`;
      (t.useky || []).forEach((u) => { h += `<div>${esc(u.vzdalenost_m)} m${u.opakovani > 1 ? " × " + esc(u.opakovani) : ""}${u.cas_s ? ` <span class="cis">${num(u.cas_s, 3)} s</span>${u.metoda === "ruka" ? " na stopkách" : ""}` : ""}</div>`; });
      (t.serie || []).forEach((s) => { h += `<div>${esc((CVIKY[s.cvik] || {}).nazev || s.cvik)}: ${jeN(s.kg) ? num(s.kg) + " kg × " : ""}${esc(s.opakovani ?? "–")}${s.serie > 1 ? ` (${esc(s.serie)} série)` : ""}${jeN(s.rir) ? ", RIR " + esc(s.rir) : ""}${jeN(s.rpe) ? ", RPE " + esc(s.rpe) : ""}</div>`; });
      if (t.poznamka) h += `<div class="muted">${esc(t.poznamka)}</div>`;
      c.appendChild(el("div", { class: "zaznam" }, h));
    });
    bol.forEach((b) => c.appendChild(el("div", { class: "pozor" }, `Bolest: ${esc(b.misto)}${jeN(b.skore) ? ` ${esc(b.skore)} z 10` : ""}`)));
    T.hooks.skutecnost && T.hooks.skutecnost(c, d);
  }

  function viewDen(root, d) {
    const pdn = DNY_PLANU[d], us = pdn ? bezVolna(jednotkyDne(d)) : [], min = us.reduce((a, u) => a + (u.delka_min || 0), 0);
    hlava(!pdn ? "Zatím nerozepsáno" : us.length ? nazvy(us) : "Volno", `${DNY_DLOUHE[weekday(d)]} ${datumSlovy(d)}${min ? `, asi ${min} minut` : ""}`);
    const c = card(root, "c8 den-plan");
    c.dataset.datum = d;
    if (!pdn) {
      c.appendChild(el("p", { class: "muted" }, TYDNY[isoWeek(d)] ? NEROZEPSANO : "Na tento den není rozepsaný plán."));
    } else {
      const zm = zmenaDnes(d), vPlanu = bezVolna(pdn.jednotky), jinak = zm && kodyDne(d) !== vPlanu.map((u) => u.kod).join(" ") ? vPlanu : [];
      if (us.length) c.appendChild(el("p", { class: "legenda" }, `<span>${zatezHtml(d)}${esc(ZATEZ[zatezDne(d)] || "")}</span>`));
      if (zm) c.appendChild(el("p", { class: "zmena" }, `${jinak.length ? `Místo <s>${jinak.map((u) => esc(nazevJ(u.kod))).join(", ")}</s>. ` : ""}${esc(cisti(zm.vysvetleni))} ${esc(platiDokud(zm))}`));
      if (pdn.zmena) c.appendChild(el("p", { class: "zmena" }, esc(vetaZmeny(pdn.zmena)) || `${pdn.zmena.typ === "nahrazeno" ? "Lehčí náhrada kvůli změně" : "Prohozeno s"} ${esc(denText(pdn.zmena.s))}${pdn.zmena.duvod ? ": " + esc(cisti(pdn.zmena.duvod)) : ""}.`));
      if (pdn.poznamka && !jinak.length) c.appendChild(el("p", {}, esc(cisti(pdn.poznamka))));
      us.forEach((u) => jednotkaKarta(c, u));
      if (jinak.length) {                              // původní trénink jen za klepnutím
        const det = el("details", { class: "puvodni-plan" });
        det.appendChild(el("summary", {}, `Původně v plánu: ${esc(jinak.map((u) => nazevJ(u.kod)).join(", "))}`));
        if (pdn.poznamka) det.appendChild(el("p", { class: "muted" }, esc(cisti(pdn.poznamka))));
        jinak.forEach((u) => jednotkaKarta(det, u));
        c.appendChild(det);
      }
      if (!us.length) c.appendChild(el("p", {}, "Procházka nebo lehký pohyb podle chuti."));
      if (pdn.prevence) c.appendChild(el("p", { class: "prevence" }, `K tomu <b>${esc(male(nazevJ(pdn.prevence)))}</b>.`));
    }
    skutecnostKarta(root, d, pdn);
  }

  function viewPlan(root, cesta) {
    if (!P || !(P.tydny || []).length && !Object.keys(DNY_PLANU).length) {
      empty(card(root, "c12", "Tréninkový plán"), "Plán zatím není (denik/plan/tydny.json).");
      return "";
    }
    const x = parseCesta(cesta || "");
    DENIK = T.hooks.denik ? T.hooks.denik() : {};
    navigace(root, x);
    if (x.lvl === "rok") viewRok(root, x.rok);
    else if (x.lvl === "mesic") viewMesic(root, x.rok, x.mesic);
    else if (x.lvl === "tyden") viewTyden(root, x.tyden);
    else viewDen(root, x.den);
    zpetNaDnesek(root, x);
    window.scrollTo(0, 0);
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
  T.plan = { cisti, cilJ, vetaZmeny, platiDokud, male, velke, kartaDoporuceni, porada, isoWeek, weekStart, denText, popisStupne, info, bindInfo, SKALY, JED, CVIKY, DNY_PLANU, TYDNY, TYP_TYDNE, START, NEROZEPSANO, ROLE };
})();
