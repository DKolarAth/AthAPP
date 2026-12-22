// Obrazovka Trénink: zápis po opakováních pro každou kategorii cviků.
// Rozpracovaný trénink („koncept“) se průběžně ukládá do telefonu, takže se neztratí,
// když iOS aplikaci na pozadí zavře. Hotový trénink jde do deníku telefonu (telefon_dny).
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});

  const SILOVE = ["sila", "olymp", "horni", "trup", "hamstringy", "adduktory", "flexory", "lytko"];
  const TYP_DLE_DRUHU = { akcelerace: "akcelerace", max_rychlost: "max_rychlost", rychl_vytrvalost: "rychlostni_vytrvalost",
    tempo: "tempo", technika: "technika", posilovna: "posilovna", regenerace: "regenerace", volno: "regenerace",
    prevence: "jine", test: "jine" };
  const TYP_USEKU = { AKC: "akcelerace", MAX: "letmy", TEM: "tempo", RV: "rv", SV: "sv", KOP: "kopec" };
  // povolené hodnoty – stejné jako app/coach/schema.py
  const TYPY_TRENINKU = ["akcelerace", "max_rychlost", "rychlostni_vytrvalost", "specialni_vytrvalost", "technika",
    "tempo", "kopce", "posilovna", "plyometrie", "regenerace", "jine"];
  const TYPY_USEKU = ["akcelerace", "letmy", "kopec", "tempo", "rv", "sv", "zavod", "test", "jine"];
  const METODY = ["ruka", "video", "elektronicky", "nemereno"];
  const STARTY = ["bloky", "polovysoky", "vysoky", "letmy"];
  const STRANY = ["L", "P", "obe"];

  // ---------- cviky a kategorie ----------
  const parovaniCache = new WeakMap();
  function najdiCvik(jmeno, plan) {
    if (!jmeno || !plan) return null;
    const cviky = plan.cviky || [];
    if (!parovaniCache.has(cviky)) parovaniCache.set(cviky, TRL.sila.parovani(cviky));
    const id = parovaniCache.get(cviky)[TRL.sila.norm(jmeno)];
    return id ? cviky.find((c) => c.id === id) || null : null;
  }

  // Kategorie položky plánu: 1. úsek (vzdálenost nebo start) bez skutečných saní → sprint
  // (i „kopce-akcelerace“, který má v knihovně kategorii saně); 2. kategorie cviku; 3. „jine“.
  function kategoriePolozky(p, plan) {
    const cvik = najdiCvik(p.cvik, plan);
    const id = cvik ? cvik.id : String(p.cvik || "");
    if ((p.vzdalenost_m != null || p.start) && !id.startsWith("sane-")) return "sprint";
    if (cvik && cvik.kategorie) return cvik.kategorie;
    return "jine";
  }

  // Jaký formulář položka dostane.
  function druhZapisu(p, plan, hlavni) {
    const kat = kategoriePolozky(p, plan);
    const cvik = najdiCvik(p.cvik, plan);
    if (kat === "sprint") return "useky";
    if (!hlavni && !p.cvik) return "splneno";                    // rozcvička bez cviku: jen odškrtnout
    if (kat === "mobilita" || kat === "rozcvicka") return "splneno";
    const vSekundach = /\d\s*s\b/.test(String(p.opakovani == null ? "" : p.opakovani));
    const vydrz = cvik && !["sila", "olymp"].includes(kat) &&
      (cvik.pokyny || []).some((x) => TRL.bezDiakritiky(x).includes("vydrz"));
    if (vSekundach || vydrz) return "vydrz";
    if (SILOVE.includes(kat)) return "serie";
    if (kat === "plyo") return "plyo";
    if (kat === "sane") return "sane";
    if (kat === "balistika") return "balistika";
    return "drily";                                              // drily a jiné
  }

  // „3 min“ → 180, „90 s“ → 90, „2–3 min“ → 150 (střed), jinak null.
  function pauzaS(text) {
    const m = /(\d+(?:\.\d+)?)\s*(?:[–-]\s*(\d+(?:\.\d+)?))?\s*(min|s)\b/.exec(String(text == null ? "" : text).replace(/,/g, "."));
    if (!m) return null;
    const v = m[2] ? (Number(m[1]) + Number(m[2])) / 2 : Number(m[1]);
    return Math.round(m[3] === "min" ? v * 60 : v);
  }

  // Typ úseku podle kódu jednotky.
  const typUseku = (kod) => TYP_USEKU[String(kod || "").split("-")[0]] || "jine";

  function typTreninku(u, plan) {
    if (!u) return "jine";
    if (String(u.kod).startsWith("SV-")) return "specialni_vytrvalost";
    return TYP_DLE_DRUHU[TRL.doporuceni.priznaky(u, plan).druh] || "jine";
  }

  const cele = (v) => (Number.isInteger(v) && v > 0 ? v : null);
  const sekundy = (t) => { const m = /(\d+(?:[.,]\d+)?)\s*s\b/.exec(String(t == null ? "" : t)); return m ? Number(m[1].replace(",", ".")) : null; };

  function popisCile(p) {
    const casti = [];
    if (p.serie != null) casti.push(`${p.serie} ×`);
    if (p.opakovani != null) casti.push(String(p.opakovani));
    if (p.vzdalenost_m != null) casti.push(`× ${p.vzdalenost_m} m`);
    if (p.rir != null) casti.push(`@ RIR ${p.rir}`);
    if (p.kg_navrh != null) casti.push(`· ${String(p.kg_navrh).replace(".", ",")} kg`);
    if (p.pauza) casti.push(/^\d/.test(String(p.pauza)) ? `· pauza ${p.pauza}` : `· ${p.pauza}`);
    return casti.join(" ");
  }

  // Nová položka konceptu z položky plánu.
  function novaPolozka(p, plan, hlavni, blok) {
    const druh = druhZapisu(p, plan, hlavni);
    const cvik = najdiCvik(p.cvik, plan);
    const pol = { klic: TRL.noveId(), cvik: cvik ? cvik.id : (p.cvik || null), nazev: (cvik && cvik.nazev) || p.popis || p.cvik || "Cvik",
      kategorie: kategoriePolozky(p, plan), druh, blok: blok || "", cil: popisCile(p), pauza_s: pauzaS(p.pauza),
      pokyny: (cvik && cvik.pokyny) || [], radky: [] };
    const serie = cele(p.serie) || 1, opak = cele(p.opakovani);
    const radek = () => {
      switch (druh) {
        case "useky": return { vzdalenost_m: p.vzdalenost_m == null ? null : p.vzdalenost_m, start: p.start || null, cas_s: null, rpe: null, metoda: "ruka" };
        case "serie": return { kg: p.kg_navrh == null ? null : p.kg_navrh, opakovani: opak, rir: p.rir == null ? null : p.rir };
        case "plyo": return { kontakty: opak, vzdalenost_m: null, vyska_cm: null };
        case "sane": return { kg: null, vzdalenost_m: p.vzdalenost_m == null ? null : p.vzdalenost_m, cas_s: null };
        case "balistika": return { kg: null, vzdalenost_m: null };
        case "vydrz": return { cas_s: sekundy(p.opakovani), strana: null };
        case "splneno": return { strana: null };
        default: return { opakovani: opak, vzdalenost_m: p.vzdalenost_m == null ? null : p.vzdalenost_m, rpe: null };
      }
    };
    if (druh === "serie") {
      (p.nabeh || []).forEach((n) => pol.radky.push({ kg: n.kg, opakovani: typeof n.opakovani === "number" ? n.opakovani : null,
        rir: null, nabeh: true, hotovo: false }));
    }
    const pocet = druh === "splneno" ? 1 : druh === "useky" ? serie * (opak || 1) : serie;
    for (let i = 0; i < pocet; i++) pol.radky.push(Object.assign(radek(), { hotovo: false }));
    return pol;
  }

  // Koncept tréninku z jednotky plánu (nebo prázdný vlastní trénink, když jednotka chybí).
  function novyKoncept(datum, u, plan, typ) {
    const pr = u ? TRL.doporuceni.priznaky(u, plan) : {};
    const k = { datum, jednotka_kod: u ? u.kod : null, typ: u ? typTreninku(u, plan) : (typ || "jine"),
      zatez: ["HIGH", "LOW"].includes(pr.zatez) ? pr.zatez : null, polozky: [], srpe: null, delka_min: null, poznamka: "",
      zacatek: TRL.casMistne() };
    ((u && u.bloky) || []).forEach((b) => (b.polozky || []).forEach((p) => {
      k.polozky.push(novaPolozka(p, plan, b.hlavni !== false, b.nazev));
    }));
    return k;
  }

  // „+ cvik“: přidá cvik z databáze (3 série / pokusy).
  function pridejCvik(k, cvikId, plan) {
    const pol = novaPolozka({ cvik: cvikId, serie: 3 }, plan, true, "Navíc");
    k.polozky.push(pol);
    return pol;
  }

  const ocisti = (o) => {
    const out = {};
    Object.keys(o).forEach((k) => { if (o[k] !== null && o[k] !== undefined && o[k] !== "") out[k] = o[k]; });
    return out;
  };

  // Záznam do deníku (formát TRENINK z app/coach/schema.py) – jen hotové řádky.
  function zaznam(k) {
    const z = { typ: k.typ };
    if (k.jednotka_kod) z.jednotka_kod = k.jednotka_kod;
    if (k.zatez) z.zatez = k.zatez;
    if (k.zacatek) z.zacatek = k.zacatek.slice(11, 16);
    if (k.delka_min != null) z.delka_min = k.delka_min;
    if (k.srpe != null) z.srpe = k.srpe;
    if (k.poznamka) z.poznamka = k.poznamka;
    const useky = [], serie = [], cviky = [];
    k.polozky.forEach((p) => {
      const hotove = p.radky.filter((r) => r.hotovo);
      if (!hotove.length) return;
      if (p.druh === "useky") {
        hotove.forEach((r) => useky.push(ocisti({ poradi: useky.length + 1, typ: typUseku(k.jednotka_kod), vzdalenost_m: r.vzdalenost_m,
          cas_s: r.cas_s, metoda: r.metoda || "ruka", start: r.start, rpe: r.rpe })));
      } else if (p.druh === "serie") {
        hotove.forEach((r) => serie.push(ocisti({ cvik: p.cvik || p.nazev, kg: r.kg, opakovani: r.opakovani, serie: 1, rir: r.rir,
          poznamka: r.nabeh ? "náběh" : null })));
      } else {
        cviky.push({ cvik: p.cvik || p.nazev, kategorie: p.kategorie, pokusy: hotove.map((r) => {
          const o = Object.assign({}, r);
          delete o.hotovo;
          if (p.druh === "splneno") o.splneno = true;
          return ocisti(o);
        }) });
      }
    });
    if (useky.length) z.useky = useky;
    if (serie.length) z.serie = serie;
    if (cviky.length) z.cviky = cviky;
    return z;
  }

  // Kontrola povinných polí a rozsahů (stejná pravidla jako PC). Vrací seznam chyb.
  function kontrola(z) {
    const ch = [];
    const cislo = (v, od, doo) => typeof v === "number" && isFinite(v) && v >= od && (doo === undefined || v <= doo);
    const cele0 = (v) => Number.isInteger(v) && v >= 0;
    if (!TYPY_TRENINKU.includes(z.typ)) ch.push("chybí typ tréninku");
    if (z.srpe != null && !cislo(z.srpe, 0, 10)) ch.push("RPE tréninku 0–10");
    if (z.delka_min != null && !cislo(z.delka_min, 0, 600)) ch.push("délka 0–600 min");
    (z.useky || []).forEach((u, i) => {
      const n = `úsek ${i + 1}`;
      if (!cislo(u.vzdalenost_m, 1)) ch.push(`${n}: chybí vzdálenost`);
      if (!TYPY_USEKU.includes(u.typ)) ch.push(`${n}: typ úseku`);
      if (!METODY.includes(u.metoda)) ch.push(`${n}: způsob měření`);
      if (u.cas_s != null && !cislo(u.cas_s, 0.5)) ch.push(`${n}: čas aspoň 0,5 s`);
      if (u.rpe != null && !cislo(u.rpe, 0, 10)) ch.push(`${n}: RPE 0–10`);
      if (u.start != null && !STARTY.includes(u.start)) ch.push(`${n}: start`);
    });
    (z.serie || []).forEach((s, i) => {
      const n = `série ${i + 1}`;
      if (!s.cvik) ch.push(`${n}: chybí cvik`);
      if (s.kg != null && !cislo(s.kg, 0)) ch.push(`${n}: kg`);
      if (s.opakovani != null && !cele0(s.opakovani)) ch.push(`${n}: opakování celé číslo`);
      if (s.rir != null && !cislo(s.rir, 0, 10)) ch.push(`${n}: RIR 0–10`);
    });
    (z.cviky || []).forEach((c, i) => {
      const n = c.cvik || `cvik ${i + 1}`;
      if (!c.cvik || !c.kategorie || !Array.isArray(c.pokusy)) ch.push(`${n}: neúplný záznam`);
      (c.pokusy || []).forEach((p) => {
        if (p.kontakty != null && !cele0(p.kontakty)) ch.push(`${n}: kontakty celé číslo`);
        if (p.opakovani != null && !cele0(p.opakovani)) ch.push(`${n}: opakování celé číslo`);
        if (p.strana != null && !STRANY.includes(p.strana)) ch.push(`${n}: strana`);
        ["kg", "cas_s", "vzdalenost_m", "vyska_cm"].forEach((k) => { if (p[k] != null && !cislo(p[k], 0)) ch.push(`${n}: ${k}`); });
        if (p.rpe != null && !cislo(p.rpe, 0, 10)) ch.push(`${n}: RPE 0–10`);
      });
    });
    return ch;
  }

  // Uloží trénink do deníku telefonu (nový dostane id, úprava nahradí stejné id).
  async function uloz(datum, trenink) {
    const z = Object.assign({}, trenink, { id: trenink.id || TRL.noveId(), upraveno: TRL.casMistne() });
    const den = (TRL.stav.telDny[datum] = TRL.stav.telDny[datum] || {});
    den.treninky = (den.treninky || []).filter((t) => t.id !== z.id).concat([z]);
    if (!TRL.stav.test) await TRL.db.uloz("telefon_dny", TRL.stav.telDny);
    return z;
  }

  // Smaže trénink zapsaný v telefonu (např. omylem uložený dvakrát).
  async function smaz(datum, id) {
    const den = TRL.stav.telDny[datum];
    if (!den || !den.treninky) return;
    den.treninky = den.treninky.filter((t) => t.id !== id);
    if (!TRL.stav.test) await TRL.db.uloz("telefon_dny", TRL.stav.telDny);
  }

  // Rozpracovaný trénink se zobrazí, když je dnešní – nebo starší, ale s něčím odškrtnutým
  // (neuložený trénink ze včerejška se nesmí schovat ani přepsat novým).
  function konceptAktivni(k, dnes) {
    if (!k) return false;
    if (k.datum === dnes) return true;
    return (k.polozky || []).some((p) => (p.radky || []).some((r) => r.hotovo));
  }

  TRL.trenink = { kategoriePolozky, druhZapisu, pauzaS, typUseku, novyKoncept, pridejCvik, zaznam, kontrola, uloz, najdiCvik, smaz, konceptAktivni };

  // ------------------------------------------------------------------ zobrazení (jen v aplikaci)
  const TR = window.TR;
  if (!TR) return;
  const { el, esc, card } = TR;
  const plan = () => TRL.stav.balicek.plan;
  const fmt = (v) => (v === null || v === undefined ? "" : String(v).replace(".", ","));
  const POLE = {
    useky: [["vzdalenost_m", "m", "dec"], ["cas_s", "čas s", "dec"], ["rpe", "RPE", "rpe"], ["metoda", "měření", "metoda"]],
    serie: [["kg", "kg", "dec"], ["opakovani", "opak.", "int"], ["rir", "RIR", "dec"]],
    plyo: [["kontakty", "kontakty", "int"], ["vzdalenost_m", "délka m", "dec"], ["vyska_cm", "výška cm", "dec"]],
    drily: [["opakovani", "opak.", "int"], ["vzdalenost_m", "m", "dec"], ["rpe", "RPE", "rpe"]],
    sane: [["kg", "kg", "dec"], ["vzdalenost_m", "m", "dec"], ["cas_s", "čas s", "dec"]],
    balistika: [["kg", "kg", "dec"], ["vzdalenost_m", "hod m", "dec"]],
    vydrz: [["cas_s", "výdrž s", "dec"], ["strana", "strana", "strana"]],
    splneno: [["strana", "strana", "strana"]],
  };
  const METODA_TXT = { ruka: "stopky", video: "video", elektronicky: "elektronicky", nemereno: "neměřeno" };
  const STRANA_TXT = { "": "–", L: "levá", P: "pravá", obe: "obě" };

  // --- průběžné ukládání konceptu ---
  let casovacUlozeni = null;
  function ulozKoncept() {
    if (TRL.stav.test) return;
    clearTimeout(casovacUlozeni);
    casovacUlozeni = setTimeout(() => TRL.db.uloz("koncept", TRL.stav.koncept || null), 400);
  }

  // --- pauza mezi opakováními ---
  let casovacPauzy = null;
  function spustPauzu(s) {
    if (!s) return;
    let lista = document.getElementById("pauza-lista");
    if (!lista) {
      lista = el("div", { id: "pauza-lista", class: "pauza-lista", role: "timer", "aria-live": "off" });
      document.body.appendChild(lista);
    }
    clearInterval(casovacPauzy);
    const konec = Date.now() + s * 1000;
    const kresli = () => {
      const zbyva = Math.max(0, Math.round((konec - Date.now()) / 1000));
      lista.innerHTML = zbyva ? `Pauza <b>${Math.floor(zbyva / 60)}:${String(zbyva % 60).padStart(2, "0")}</b> <button type="button">Přeskočit</button>`
        : "<b>Pauza hotová – další opakování.</b>";
      const tl = lista.querySelector("button");
      if (tl) tl.addEventListener("click", () => { clearInterval(casovacPauzy); lista.remove(); });
      if (!zbyva) { clearInterval(casovacPauzy); setTimeout(() => lista.remove(), 4000); }
    };
    kresli();
    casovacPauzy = setInterval(kresli, 1000);
  }

  // --- jeden řádek (opakování / série / pokus) ---
  function radekEl(pol, r, i) {
    const w = el("div", { class: `radek radek-${pol.druh}` + (r.hotovo ? " hotovo" : "") + (r.nabeh ? " nabeh" : "") });
    w.appendChild(el("span", { class: "cislo-radku" }, r.nabeh ? "náb." : String(pol.radky.filter((x) => !x.nabeh).indexOf(r) + 1) + "."));
    const oznac = () => { r.hotovo = true; w.classList.add("hotovo"); ulozKoncept(); };
    const pole = pol.druh === "splneno" && !pol.cvik ? [] : POLE[pol.druh];   // rozcvička bez cviku: jen ✓
    if (!pole.length) w.appendChild(el("span", { class: "grow muted" }, "splněno?"));
    pole.forEach(([k, popis, typ]) => {
      let vstup;
      if (typ === "rpe" || typ === "metoda" || typ === "strana") {
        const moznosti = typ === "rpe" ? [["", "–"]].concat(Array.from({ length: 10 }, (_, j) => [String(j + 1), String(j + 1)]))
          : typ === "metoda" ? METODY.map((m) => [m, METODA_TXT[m]]) : Object.entries(STRANA_TXT);
        vstup = el("select", { "aria-label": popis }, moznosti.map(([v, t]) =>
          `<option value="${v}"${String(r[k] == null ? "" : r[k]) === v ? " selected" : ""}>${esc(t)}</option>`).join(""));
        vstup.addEventListener("change", () => { r[k] = vstup.value === "" ? null : typ === "rpe" ? Number(vstup.value) : vstup.value; oznac(); });
      } else {
        vstup = el("input", { type: "text", inputmode: typ === "int" ? "numeric" : "decimal", "aria-label": popis, placeholder: popis, value: fmt(r[k]) });
        vstup.addEventListener("input", () => {
          const t = vstup.value.trim().replace(",", ".");
          r[k] = t === "" ? null : typ === "int" ? parseInt(t, 10) : Number(t);
          if (r[k] !== null && isNaN(r[k])) r[k] = null;
          oznac();
        });
      }
      const l = el("label", { class: `pole-radku pole-${k}` }, `<span>${esc(popis)}</span>`);
      l.appendChild(vstup);
      w.appendChild(l);
    });
    if (pol.druh === "useky") {                           // stopky
      const st = el("button", { type: "button", class: "stopky", "aria-label": "stopky" }, "⏱");
      let t0 = null, tik = null;
      st.addEventListener("click", () => {
        if (t0 === null) {
          t0 = performance.now();
          st.classList.add("bezi");
          tik = setInterval(() => { st.textContent = ((performance.now() - t0) / 1000).toFixed(2).replace(".", ","); }, 50);
        } else {
          clearInterval(tik);
          r.cas_s = Math.round((performance.now() - t0) / 10) / 100;
          t0 = null;
          st.classList.remove("bezi");
          st.textContent = "⏱";
          const vstup = w.querySelector('input[aria-label="čas s"]');
          if (vstup) vstup.value = fmt(r.cas_s);
          oznac();
          spustPauzu(pol.pauza_s);
        }
      });
      w.appendChild(st);
    }
    const ok = el("button", { type: "button", class: "hotovo-tl", "aria-label": "hotovo", "aria-pressed": String(!!r.hotovo) }, "✓");
    ok.addEventListener("click", () => {
      r.hotovo = !r.hotovo;
      w.classList.toggle("hotovo", r.hotovo);
      ok.setAttribute("aria-pressed", String(r.hotovo));
      ulozKoncept();
      if (r.hotovo) spustPauzu(pol.pauza_s);
    });
    w.appendChild(ok);
    return w;
  }

  function polozkaEl(root, pol) {
    const c = card(root, "c12 polozka-treninku");
    c.appendChild(el("div", { class: "hd" }, `<h2>${esc(pol.nazev)}</h2><span class="muted">${esc(pol.blok)}</span>`));
    if (pol.cil) c.appendChild(el("p", { class: "muted cil" }, esc(pol.cil)));
    if (pol.pokyny.length) {
      const d = el("details", { class: "pokyny" });
      d.appendChild(el("summary", {}, "Na co myslet"));
      d.appendChild(el("ul", {}, pol.pokyny.map((x) => `<li>${esc(x)}</li>`).join("")));
      c.appendChild(d);
    }
    const radky = el("div", { class: "radky" });
    pol.radky.forEach((r, i) => radky.appendChild(radekEl(pol, r, i)));
    c.appendChild(radky);
    if (pol.druh !== "splneno") {
      const dalsi = el("button", { type: "button", class: "tlacitko vedlejsi" }, "+ opakování");
      dalsi.addEventListener("click", () => {
        const vzor = pol.radky.filter((x) => !x.nabeh).slice(-1)[0] || {};
        const r = Object.assign({}, vzor, { hotovo: false, cas_s: null, rpe: vzor.rpe === undefined ? undefined : null });
        Object.keys(r).forEach((k) => r[k] === undefined && delete r[k]);
        pol.radky.push(r);
        radky.appendChild(radekEl(pol, r, pol.radky.length - 1));
        ulozKoncept();
      });
      c.appendChild(dalsi);
    }
  }

  function kartaPridat(root, k) {
    const c = card(root, "c12", "+ cvik");
    const hledani = el("input", { type: "search", placeholder: "hledat v databázi cviků", "aria-label": "hledat cvik" });
    const l = el("label", { class: "pole" });
    l.appendChild(hledani);
    c.appendChild(l);
    const vysl = el("div", { class: "vysledky" });
    c.appendChild(vysl);
    hledani.addEventListener("input", () => {
      const q = TRL.bezDiakritiky(hledani.value.trim());
      vysl.innerHTML = "";
      if (q.length < 2) return;
      (plan().cviky || []).filter((cv) => [cv.id, cv.nazev, cv.nazev_en].concat(cv.aliasy || [])
        .some((x) => x && TRL.bezDiakritiky(x).includes(q))).slice(0, 12).forEach((cv) => {
        const b = el("button", { type: "button", class: "odkaz-karta" }, `<b>${esc(cv.nazev)}</b><span>${esc(cv.kategorie)}</span>`);
        b.addEventListener("click", () => { pridejCvik(k, cv.id, plan()); ulozKoncept(); TR.go("trenink"); });
        vysl.appendChild(b);
      });
    });
  }

  function kartaKonec(root, k) {
    const c = card(root, "c12", "Konec tréninku");
    const rpe = ((plan().skaly || {}).rpe) || {};
    const f = el("div", { class: "formular" });
    f.appendChild(el("label", { class: "pole" }, "Náročnost celé jednotky (RPE 1–10)<select name=\"srpe\"><option value=\"\">–</option>" +
      Array.from({ length: 10 }, (_, j) => j + 1).map((j) => `<option value="${j}"${k.srpe === j ? " selected" : ""}>${j}${rpe[j] ? " – " + esc(rpe[j]) : ""}</option>`).join("") + "</select>"));
    f.appendChild(el("label", { class: "pole" }, `Délka (min)<input name="delka_min" type="text" inputmode="numeric" value="${fmt(k.delka_min)}">`));
    f.appendChild(el("label", { class: "pole" }, `Poznámka<textarea name="poznamka" rows="2">${esc(k.poznamka || "")}</textarea>`));
    f.querySelector("[name=srpe]").addEventListener("change", (e) => { k.srpe = e.target.value ? Number(e.target.value) : null; ulozKoncept(); });
    f.querySelector("[name=delka_min]").addEventListener("input", (e) => { const v = parseInt(e.target.value, 10); k.delka_min = isNaN(v) ? null : v; ulozKoncept(); });
    f.querySelector("[name=poznamka]").addEventListener("input", (e) => { k.poznamka = e.target.value; ulozKoncept(); });
    const zprava = el("p", { class: "zprava", role: "status" });
    const ulozit = el("button", { type: "button", class: "tlacitko" }, "Uložit trénink");
    ulozit.addEventListener("click", TRL.jednou(async () => {
      const z = zaznam(k);
      const chyby = kontrola(z);
      if (!z.useky && !z.serie && !z.cviky && k.delka_min == null) chyby.push("zatím nic zapsaného (odškrtni hotová opakování ✓)");
      if (chyby.length) { zprava.textContent = "Zkontroluj: " + chyby.join("; ") + "."; return; }
      ulozit.disabled = true;
      await uloz(k.datum, z);
      TRL.stav.koncept = null;
      if (!TRL.stav.test) await TRL.db.uloz("koncept", null);
      TRL.upozorneniExport();
      TRL.oznam("Trénink uložen do telefonu. Do PC ho dostaneš exportem.");
      TR.go("dnes");
    }));
    f.appendChild(ulozit);
    f.appendChild(zprava);
    c.appendChild(f);
  }

  function vyber(root) {
    const s = TRL.stav;
    const { dop } = TRL.dnes.vypocet(s.dnes);
    const c = card(root, "c12", "Co dnes trénuješ?");
    const jednotky = (dop.doporuceno || []).filter((u) => u.kod !== "VOLNO");
    jednotky.forEach((u) => {
      const j = (plan().jednotky || {})[u.kod] || {};
      const b = el("button", { type: "button", class: "odkaz-karta" }, `<b>${esc(u.kod)} ${esc(j.nazev || "")}</b><span>${dop.zmeny.length ? "doporučeno dnes" : "podle plánu"}</span>`);
      b.addEventListener("click", () => { s.koncept = novyKoncept(s.dnes, u, plan()); ulozKoncept(); TR.go("trenink"); });
      c.appendChild(b);
    });
    if (!jednotky.length) c.appendChild(el("p", { class: "muted" }, "Na dnešek není v plánu trénink."));
    const vl = el("div", { class: "formular" });
    vl.appendChild(el("label", { class: "pole" }, "Vlastní trénink<select name=\"typ\">" +
      TYPY_TRENINKU.map((t) => `<option value="${t}">${esc((TR.TYP || {})[t] || t)}</option>`).join("") + "</select>"));
    const tl = el("button", { type: "button", class: "tlacitko vedlejsi" }, "Začít vlastní trénink");
    tl.addEventListener("click", () => { s.koncept = novyKoncept(s.dnes, null, plan(), vl.querySelector("select").value); ulozKoncept(); TR.go("trenink"); });
    vl.appendChild(tl);
    c.appendChild(vl);
    const ulozene = ((s.telDny[s.dnes] || {}).treninky || []);
    if (ulozene.length) {
      const u = card(root, "c12", "Dnes zapsáno v telefonu");
      const ul = el("ul", { class: "ulozene" });
      ulozene.forEach((t) => {
        const li = el("li", {}, `<b>${esc((TR.TYP || {})[t.typ] || t.typ)}</b>${t.jednotka_kod ? " " + esc(t.jednotka_kod) : ""}` +
          `${t.srpe != null ? " · RPE " + esc(t.srpe) : ""}${t.delka_min != null ? " · " + esc(t.delka_min) + " min" : ""}` +
          ` · ${(t.useky || []).length} úseků, ${(t.serie || []).length} sérií, ${(t.cviky || []).length} dalších cviků `);
        const sm = el("button", { type: "button", class: "odkaz-tl" }, "Smazat");
        sm.addEventListener("click", async () => {
          if (!window.confirm("Smazat tento trénink z telefonu? (Když už je naimportovaný v PC, smaž ho i tam.)")) return;
          await smaz(s.dnes, t.id);
          TR.go("trenink");
        });
        li.appendChild(sm);
        ul.appendChild(li);
      });
      u.appendChild(ul);
    }
  }

  // #trenink/AKC-3 = rovnou začít zápis dnešní jednotky (odkaz z obrazovky Dnes).
  function viewTrenink(root, cesta) {
    const s = TRL.stav;
    if (cesta && !konceptAktivni(s.koncept, s.dnes)) {
      const u = (TRL.dnes.vypocet(s.dnes).dop.doporuceno || []).find((x) => x.kod === cesta);
      if (u) { s.koncept = novyKoncept(s.dnes, u, plan()); ulozKoncept(); }
    }
    const k = s.koncept;
    if (!konceptAktivni(k, s.dnes)) { vyber(root); return ""; }
    const h = card(root, "c12");
    if (k.datum !== s.dnes) {
      h.appendChild(el("p", { class: "upozorneni-text" }, `Neuložený trénink z ${esc(TR.fmtDY(k.datum))}. Ulož ho (zapíše se k tomu dni), nebo zahoď.`));
    }
    const j = (plan().jednotky || {})[k.jednotka_kod] || {};
    h.appendChild(el("div", { class: "hd" }, `<h2>${esc(k.jednotka_kod ? k.jednotka_kod + " " + (j.nazev || "") : "Vlastní trénink")}</h2>` +
      `<span class="muted">${esc((TR.TYP || {})[k.typ] || k.typ)}</span>`));
    h.appendChild(el("p", { class: "muted" }, "Zapisuj průběžně; každé opakování odškrtni ✓ (spustí se pauza). Rozpracovaný trénink zůstane uložený i po zavření aplikace."));
    const zrusit = el("button", { type: "button", class: "tlacitko vedlejsi" }, "Zahodit rozpracovaný");
    zrusit.addEventListener("click", () => {
      if (!window.confirm("Zahodit rozpracovaný trénink? Zapsané hodnoty se smažou.")) return;
      s.koncept = null;
      ulozKoncept();
      TR.go("trenink");
    });
    h.appendChild(zrusit);
    k.polozky.forEach((p) => polozkaEl(root, p));
    kartaPridat(root, k);
    kartaKonec(root, k);
    return "";
  }

  TR.TITLES.trenink = "Trénink";
  TR.VIEWS.trenink = viewTrenink;
  TR.FRESH.add("trenink");
})();
