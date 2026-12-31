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
    if (p.serie != null && !(p.serie === 1 && (typeof p.opakovani === "string" || p.vzdalenost_m != null))) casti.push(`${p.serie} ×`);
    if (p.opakovani != null) casti.push(String(p.opakovani));
    if (p.vzdalenost_m != null) casti.push(`× ${p.vzdalenost_m} m`);
    return [casti.join(" "), p.kg_navrh != null ? `${String(p.kg_navrh).replace(".", ",")} kg` : "", p.rir != null ? `RIR ${p.rir}` : "",
      p.pauza && /\w/.test(p.pauza) && p.pauza !== "bez pauzy" ? (/^\d/.test(String(p.pauza)) ? `pauza ${p.pauza}` : String(p.pauza)) : ""].filter(Boolean).join(", ");
  }

  // Cílový čas slovy: „16,4 s“, u rozmezí „16,0–17,2 s“. Je to nápověda, nikdy ne hodnota.
  function cilCasu(p) {
    const f = (v) => String(v).replace(".", ",");
    return p.cil_cas ? `${f(p.cil_cas)} s` : p.cil_od && p.cil_do ? `${f(p.cil_od)}–${f(p.cil_do)} s` : null;
  }

  // Nová položka konceptu z položky plánu.
  function novaPolozka(p, plan, hlavni, blok) {
    const druh = druhZapisu(p, plan, hlavni);
    const cvik = najdiCvik(p.cvik, plan);
    const pol = { klic: TRL.noveId(), cvik: cvik ? cvik.id : (p.cvik || null), nazev: (cvik && cvik.nazev) || p.popis || p.cvik || "Cvik",
      kategorie: kategoriePolozky(p, plan), druh, blok: blok || "", cil: popisCile(p), cil_cas: cilCasu(p), pauza_s: pauzaS(p.pauza),
      hlavni: !!hlavni, pokyny: (cvik && cvik.pokyny) || [], radky: [] };
    const serie = cele(p.serie) || 1, opak = cele(p.opakovani);
    const radek = () => {
      switch (druh) {
        case "useky": return { vzdalenost_m: p.vzdalenost_m == null ? null : p.vzdalenost_m, start: p.start || null, intenzita_pct: p.intenzita_pct == null ? null : p.intenzita_pct, cas_s: null, rpe: null, metoda: "ruka" };
        case "serie": return { kg: null, opakovani: opak, rir: null, plan: { kg: p.kg_navrh == null ? null : p.kg_navrh, rir: p.rir == null ? null : p.rir, ...(opak === null && p.opakovani != null ? { opakovani: p.opakovani } : {}) } };
        case "plyo": return { kontakty: opak, vzdalenost_m: null, vyska_cm: null };
        case "sane": return { kg: null, vzdalenost_m: p.vzdalenost_m == null ? null : p.vzdalenost_m, cas_s: null };
        case "balistika": return { kg: null, vzdalenost_m: null };
        case "vydrz": return { cas_s: null, strana: null, plan: { cas_s: sekundy(p.opakovani) } };
        case "splneno": return { strana: null };
        default: return { opakovani: opak, vzdalenost_m: p.vzdalenost_m == null ? null : p.vzdalenost_m, rpe: null };
      }
    };
    if (druh === "serie") {
      (p.nabeh || []).forEach((n) => pol.radky.push({ kg: n.kg, opakovani: typeof n.opakovani === "number" ? n.opakovani : null,
        rir: null, nabeh: true, hotovo: false }));
    }
    if (druh === "useky" && serie > 1 && opak > 1) Object.assign(pol, { v_serii: opak, serii: serie });
    const pocet = druh === "splneno" ? 1 : druh === "useky" ? serie * (opak || 1) : serie;
    for (let i = 0; i < pocet; i++) pol.radky.push(Object.assign(radek(), { hotovo: false }));
    return pol;
  }

  // Koncept tréninku z jednotky plánu (nebo prázdný vlastní trénink, když jednotka chybí).
  function novyKoncept(datum, u, plan, typ) {
    const pr = u ? TRL.doporuceni.priznaky(u, plan) : {};
    const lib = u && String(u.kod).startsWith("VL-") ? (plan.jednotky || {})[u.kod] || {} : {};   // vlastní sport je v deníku pod jménem z plánu
    const k = { verze: 2, datum, jednotka_kod: u ? u.kod : null, ...(lib.druh === "jine" ? { nazev: lib.nazev } : {}), cil: (u && u.cil) || "", typ: u ? typTreninku(u, plan) : (typ || "jine"),
      zatez: ["HIGH", "LOW"].includes(pr.zatez) ? pr.zatez : null, polozky: [], srpe: null, delka_min: null, poznamka: "",
      zacatek: TRL.casMistne() };
    ((u && u.bloky) || []).forEach((b) => (b.polozky || []).forEach((p) => {
      k.polozky.push(novaPolozka(p, plan, b.hlavni !== false, b.nazev));
    }));
    return k;
  }

  // Úseky rozdělené do sérií podle plánu; co je navíc, patří k poslední sérii.
  function poSeriich(pol) {
    const n = pol.v_serii, l = pol.radky;
    if (!n || l.length <= n) return [l];
    const s = Math.min(pol.serii || Infinity, Math.ceil(l.length / n));
    return Array.from({ length: s }, (_, i) => l.slice(i * n, i === s - 1 ? undefined : (i + 1) * n));
  }

  // Odškrtnutá série znamená váhu (výdrž) z plánu, pokud atlet nenapsal jinou. RIR je pocit, ten se nedomýšlí.
  function oznacRadek(r, ano) {
    r.hotovo = ano;
    if (ano) ["kg", "cas_s"].forEach((x) => { if (r.plan && r[x] == null && r.plan[x] != null) r[x] = r.plan[x]; });
  }

  // „Mám odtrénováno“: celá hlavní část proběhla podle plánu. Čísla, která nikdo nenapsal, zůstanou prázdná.
  function odtrenovano(k) {
    if (!k.polozky.some((p) => p.radky.some((r) => r.hotovo || napsanyCas(k, p, r)))) k.zacatek = null;      // zapisuje se až potom, čas otevření není začátek
    k.polozky.filter((p) => p.hlavni).forEach((p) => {
      p.radky = p.radky.filter((r) => r.hotovo || !r.nabeh);
      p.radky.forEach((r) => {
        if (r.hotovo || r.neplati) return;
        if (p.druh === "useky" && !napsanyCas(k, p, r)) r.cas_s = null;      // starý koncept: čas neplatného pokusu
        r.hotovo = true;
      });
    });
    return k;
  }

  // Neplatný úsek se nezapíše, ani když atlet potom řekne, že má odtrénováno.
  function zneplatni(r) { r.hotovo = false; r.cas_s = null; r.neplati = true; }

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
    if (k.nazev) z.nazev = k.nazev;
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
          cas_s: r.cas_s, metoda: r.cas_s == null ? "nemereno" : r.metoda && r.metoda !== "nemereno" ? r.metoda : "ruka", start: r.start,
          intenzita_pct: r.intenzita_pct, rpe: r.rpe })));
      } else if (p.druh === "serie") {
        hotove.forEach((r) => serie.push(ocisti({ cvik: p.cvik || p.nazev, kg: r.kg, opakovani: r.opakovani, serie: 1, rir: r.rir,
          poznamka: r.nabeh ? "náběh" : null })));
      } else {
        cviky.push({ cvik: p.cvik || p.nazev, kategorie: p.kategorie, pokusy: hotove.map((r) => {
          const o = Object.assign({}, r);
          delete o.hotovo; delete o.plan; delete o.neplati;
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

  // Napsaný čas úseku bez „Uložit úsek“. Ve starých konceptech (bez verze) čas u neodškrtnutého úseku znamená neplatný pokus.
  const napsanyCas = (k, p, r) => k.verze === 2 && p.druh === "useky" && r.cas_s != null;

  // Rozpracovaný trénink se zobrazí, když je dnešní – nebo starší, ale s něčím odškrtnutým
  // (neuložený trénink ze včerejška se nesmí schovat ani přepsat novým).
  function konceptAktivni(k, dnes) {
    if (!k) return false;
    if (k.datum === dnes) return true;
    return (k.polozky || []).some((p) => (p.radky || []).some((r) => r.hotovo || napsanyCas(k, p, r)));
  }

  // ručně napsané číslo: tečka i čárka, bez zaokrouhlení (čas i na tisíciny)
  function cisloZPole(text, cele) {
    const t = String(text).trim().replace(",", "."), n = t === "" ? NaN : cele ? parseInt(t, 10) : Number(t);
    return isNaN(n) ? null : n;
  }
  TRL.trenink = { cisloZPole, kategoriePolozky, druhZapisu, pauzaS, typUseku, novyKoncept, pridejCvik, zaznam, kontrola, uloz, najdiCvik, smaz, konceptAktivni };

  // Čas úseku psaný rukou: 16,153 i 16.153. null = prázdné pole, NaN = nejde přečíst.
  function casZPole(text) {
    const t = String(text).trim().replace(",", ".");
    if (t === "") return null;
    return /^\d{1,3}(\.\d{1,3})?$/.test(t) && Number(t) >= .5 ? Number(t) : NaN;
  }

  // Víc časů vložených najednou („16,1 16,2 16,3“). null = jen jeden čas, nebo některý nejde přečíst.
  function casyZTextu(text) {
    const c = String(text).trim().split(/[\s;]+/).filter(Boolean).map(casZPole);
    return c.length > 1 && c.every((x) => x !== null && !Number.isNaN(x)) ? c : null;
  }

  // Napsaný čas je odběhnutý úsek, i když se u něj zapomnělo na „Uložit úsek“.
  function dopisUseky(k) {
    k.polozky.forEach((p) => p.radky.forEach((r) => { if (napsanyCas(k, p, r)) r.hotovo = true; }));
    return k;
  }
  Object.assign(TRL.trenink, { typTreninku, casZPole, casyZTextu, dopisUseky, cilCasu, poSeriich, oznacRadek, odtrenovano, zneplatni });

  // ------------------------------------------------------------------ zobrazení (jen v aplikaci)
  const TR = window.TR;
  if (!TR) return;
  const { el, esc, card, num, hooks } = TR, { cisti, velke } = TR.plan;
  const plan = () => TRL.stav.balicek.plan;
  const nazevJ = (kod) => ((plan().jednotky || {})[kod] || {}).nazev || kod;
  const fmt = (v) => (v === null || v === undefined ? "" : String(v).replace(".", ","));
  const tl = (cls, text, klik) => { const b = el("button", { type: "button", class: cls }, esc(text)); if (klik) b.addEventListener("click", klik); return b; };
  const FAJFKA = '<svg class="fajfka" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const POLE = {
    serie: [["kg", "kg", "dec"], ["opakovani", "opak.", "int"], ["rir", "RIR", "dec"]],
    plyo: [["kontakty", "kontakty", "int"], ["vzdalenost_m", "délka m", "dec"], ["vyska_cm", "výška cm", "dec"]],
    drily: [["opakovani", "opak.", "int"], ["vzdalenost_m", "m", "dec"], ["rpe", "RPE", "rpe"]],
    sane: [["kg", "kg", "dec"], ["vzdalenost_m", "m", "dec"], ["cas_s", "čas s", "dec"]],
    balistika: [["kg", "kg", "dec"], ["vzdalenost_m", "hod m", "dec"]],
    vydrz: [["cas_s", "výdrž s", "dec"], ["strana", "strana", "strana"]],
  };
  const METODA_TXT = { ruka: "stopky", video: "video", elektronicky: "elektronicky", nemereno: "neměřeno" };
  const STRANA_TXT = { "": "–", L: "levá", P: "pravá", obe: "obě" };
  const RPE_VOLBY = [["", "–"]].concat(Array.from({ length: 10 }, (_, j) => [String(j + 1), String(j + 1)]));
  const vyberHtml = (volby, v) => volby.map(([k, t]) => `<option value="${k}"${String(v == null ? "" : v) === k ? " selected" : ""}>${esc(t)}</option>`).join("");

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
      lista.innerHTML = zbyva ? `<span>Pauza</span><b>${Math.floor(zbyva / 60)}:${String(zbyva % 60).padStart(2, "0")}</b><button type="button">Přeskočit</button>`
        : "<span>Pauza skončila, můžeš dál</span>";
      const b = lista.querySelector("button");
      if (b) b.addEventListener("click", () => { clearInterval(casovacPauzy); lista.remove(); });
      if (!zbyva) { clearInterval(casovacPauzy); setTimeout(() => lista.remove(), 4000); }
    };
    kresli();
    casovacPauzy = setInterval(kresli, 1000);
  }

  // --- úseky na dráze: nahoře pole na čas po sériích, pod nimi vybraný úsek s velkým časem a stopkami ---
  function usekyEl(host, pol, zmena) {
    const w = el("div", { class: "beh" }), mrizka = el("div", { class: "mrizka" }), ted = el("div", { class: "ted" }), konec = el("div", { class: "radek akce-useku" });
    [mrizka, ted, konec].forEach((x) => w.appendChild(x));
    host.appendChild(w);
    let upravuji = null, tik = null, pole1 = [];
    const kresli = (naCas) => { kresliMrizku(); kresliTed(naCas); };
    const kresliTed = (naCas) => {
      clearInterval(tik); tik = null;
      ted.innerHTML = "";
      const n = pol.radky.length, dalsi = pol.radky.findIndex((r) => !r.hotovo), i = upravuji === null ? dalsi : upravuji;
      ted.appendChild(el("h3", {}, i < 0 ? (n === 1 ? "Úsek je hotový" : `Všech ${n} úseků hotových`) : !pol.radky[i].hotovo ? `Úsek ${i + 1} z ${n}` : `Oprava ${i + 1}. úseku`));
      pole1.forEach((p, x) => p.classList.toggle("akt", x === i));
      if (i >= 0) aktualni(pol.radky[i], i, naCas);
    };
    function kresliMrizku() {
      const serie = poSeriich(pol); let x = 0;
      mrizka.innerHTML = ""; pole1 = [];
      serie.forEach((s, j) => {
        const g = el("div", { class: "serie-useku" });
        if (serie.length > 1) g.appendChild(el("span", {}, `${j + 1}. série`));
        s.forEach((r) => {
          const i = x++, p = el("input", { type: "text", inputmode: "decimal", autocomplete: "off", enterkeyhint: "next", "aria-label": `${i + 1}. úsek, čas v sekundách`, value: fmt(r.cas_s) });
          const ukaz = () => { p.classList.toggle("hot", !!r.hotovo); p.placeholder = r.hotovo ? "–" : String(i + 1); };
          p.addEventListener("focus", () => { if (upravuji !== i) { upravuji = i; kresliTed(); } p.select(); });
          p.addEventListener("input", () => {
            const c = casyZTextu(p.value), v = casZPole(p.value.replace(/[.,]$/, ""));       // „16,“ je rozepsané číslo, ne chyba
            if (c) {                                              // víc časů najednou se rozdělí do dalších polí
              while (pol.radky.length < i + c.length) pridej();
              c.forEach((y, k) => zapisCas(pol.radky[i + k], y));
              upravuji = i + c.length - 1; ulozKoncept(); zmena(true); kresli(); pole1[upravuji].focus(); return;
            }
            p.setAttribute("aria-invalid", String(Number.isNaN(v)));
            zapisCas(r, Number.isNaN(v) ? null : v); r.hotovo = r.cas_s !== null;
            ukaz(); ulozKoncept(); zmena(true); kresliTed();
          });
          p.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (pole1[i + 1]) pole1[i + 1].focus(); else p.blur(); } });
          ukaz(); g.appendChild(p); pole1.push(p);
        });
        mrizka.appendChild(g);
      });
      ubrat.disabled = pol.radky.length < 2 || !!pol.radky[pol.radky.length - 1].hotovo;
    }
    const zapisCas = (r, v) => { r.cas_s = v; delete r.neplati; if (v !== null) { r.hotovo = true; if (r.metoda === "nemereno") r.metoda = "ruka"; } };
    const pridej = () => {
      const vzor = pol.radky[pol.radky.length - 1] || {};
      pol.radky.push({ vzdalenost_m: vzor.vzdalenost_m == null ? null : vzor.vzdalenost_m, start: vzor.start || null, intenzita_pct: vzor.intenzita_pct == null ? null : vzor.intenzita_pct, cas_s: null, rpe: null, metoda: vzor.metoda || "ruka", hotovo: false });
    };
    const zmenPocet = (f) => () => { f(); upravuji = null; ulozKoncept(); zmena(true); kresli(); };
    const ubrat = tl("odkaz-tl", "Ubrat úsek", zmenPocet(() => pol.radky.pop()));
    konec.appendChild(tl("odkaz-tl", "Přidat úsek", zmenPocet(pridej))); konec.appendChild(ubrat);
    function aktualni(r, i, naCas) {
      const minuly = pol.radky.slice(0, i).reverse().find((x) => x.cas_s != null), puvodni = r.cas_s;
      const cas = el("div", { class: "cas" }), minus = tl("krok", "−"), plus = tl("krok", "+"), napoveda = el("p", { class: "muted", id: `n-${pol.klic}`, role: "status" });
      const vstup = el("input", { type: "text", inputmode: "decimal", autocomplete: "off", enterkeyhint: "done", "aria-label": "Čas v sekundách, i na tisíciny", "aria-describedby": napoveda.id, placeholder: minuly ? num(minuly.cas_s, 3) : "0,000", value: fmt(r.cas_s) });
      const uloz1 = tl("tlacitko siroke", "");
      let t0 = null;                                          // začátek měření na stopkách
      minus.setAttribute("aria-label", "O desetinu méně"); plus.setAttribute("aria-label", "O desetinu více");
      cas.appendChild(minus); cas.appendChild(vstup); cas.appendChild(plus);
      const popis = () => {
        const v = casZPole(vstup.value), spatne = Number.isNaN(v);
        vstup.setAttribute("aria-invalid", String(spatne));
        napoveda.textContent = spatne ? "Napiš čas jako 16,153 nebo 16.153" : pol.cil_cas ? `Cíl ${pol.cil_cas}` : "Čas napiš, nebo ho nech prázdný";
        uloz1.textContent = t0 !== null ? "Zastavit a uložit" : r.hotovo ? "Hotovo" : v === null ? "Uložit bez času" : "Uložit úsek";
        minus.disabled = plus.disabled = v === null || spatne || t0 !== null;      // doladí naměřený čas, nový nevymyslí
        return spatne;
      };
      const dej = (v) => { r.cas_s = v; delete r.neplati; if (v !== null && r.metoda === "nemereno") r.metoda = "ruka"; pole1[i].value = fmt(v); pole1[i].removeAttribute("aria-invalid"); ulozKoncept(); };
      vstup.addEventListener("input", () => dej(popis() ? puvodni : casZPole(vstup.value)));      // z nečitelného textu nezůstane jeho začátek
      vstup.addEventListener("focus", () => vstup.select());
      vstup.addEventListener("keydown", (e) => { if (e.key === "Enter") uloz1.click(); });
      [[minus, -1], [plus, 1]].forEach(([b, o]) => b.addEventListener("click", () => {
        const n = Math.max(.5, Math.round((casZPole(vstup.value) + o / 10) * 1000) / 1000);
        dej(n); vstup.value = fmt(n); popis();
      }));
      uloz1.addEventListener("click", () => {
        if (t0 !== null) zastav();
        if (popis()) { vstup.focus(); return; }
        const oprava = !!r.hotovo;
        dej(casZPole(vstup.value));
        r.hotovo = true;
        if (!oprava) pol.radky.slice(i + 1).forEach((x) => { if (!x.hotovo) x.metoda = r.metoda; });   // měří se pořád stejně
        upravuji = null; ulozKoncept();
        if (!oprava && pol.radky.some((x) => !x.hotovo)) spustPauzu(pol.pauza_s);
        zmena(); kresli();
      });
      ted.appendChild(cas); ted.appendChild(napoveda); ted.appendChild(uloz1);

      const st = tl("tlacitko vedlejsi siroke", "Spustit stopky");
      // Dokud stopky běží, nejde v tomhle cviku nic jiného než je zastavit, jinak by se čas ztratil.
      const jen = (ano) => { w.classList.toggle("meri", ano); vstup.disabled = ano; pole1.forEach((p) => { p.disabled = ano; }); w.querySelectorAll("button").forEach((b) => { if (b !== st && b !== uloz1) b.disabled = ano; }); if (!ano) ubrat.disabled = pol.radky.length < 2 || !!pol.radky[pol.radky.length - 1].hotovo; };
      function zastav() {
        clearInterval(tik); tik = null;
        const s = Math.round((performance.now() - t0) / 10) / 100;     // ruka na stopkách: setiny stačí
        t0 = null; jen(false); st.classList.remove("bezi"); st.textContent = "Spustit stopky";
        if (s >= .5) { dej(s); vstup.value = fmt(s); }
        popis();
      }
      st.addEventListener("click", () => {
        if (t0 === null) {
          t0 = performance.now(); st.classList.add("bezi"); jen(true); popis();
          tik = setInterval(() => { st.textContent = `Zastavit ${((performance.now() - t0) / 1000).toFixed(1).replace(".", ",")} s`; }, 100);
        } else zastav();
      });
      ted.appendChild(st);

      const vic = el("div", { class: "radek" }), pole = (cls, l, v) => { const o = el("label", { class: `pole-radku ${cls}` }, `<span>${l}</span>`); o.appendChild(v); vic.appendChild(o); return v; };
      pole("", "Metrů", el("input", { type: "text", inputmode: "decimal", value: fmt(r.vzdalenost_m) })).addEventListener("input", (e) => {
        const v = cisloZPole(e.target.value, false), puvodni = r.vzdalenost_m;
        pol.radky.slice(i).forEach((x) => { if (x === r || (!x.hotovo && x.vzdalenost_m === puvodni)) x.vzdalenost_m = v; }); ulozKoncept();
      });
      pole("", "Úsilí 1–10", el("select", {}, vyberHtml(RPE_VOLBY, r.rpe))).addEventListener("change", (e) => { r.rpe = e.target.value ? Number(e.target.value) : null; ulozKoncept(); });
      pole("", "Měření", el("select", {}, vyberHtml(METODY.map((m) => [m, METODA_TXT[m]]), r.metoda))).addEventListener("change", (e) => { r.metoda = e.target.value; ulozKoncept(); });
      ted.appendChild(vic);
      if (r.hotovo) ted.appendChild(tl("odkaz-tl", "Tenhle úsek neplatí", () => { zneplatni(r); upravuji = null; ulozKoncept(); zmena(); kresli(); }));
      popis();
      if (naCas) vstup.focus();
    }
    kresli();
  }

  // --- jeden řádek (série / pokus) ---
  function radekEl(pol, r, zmena) {
    const w = el("div", { class: "radek" + (r.hotovo ? " hotovo" : "") + (r.nabeh ? " nabeh" : "") });
    w.appendChild(el("span", { class: "cislo-radku" }, r.nabeh ? "náběh" : String(pol.radky.filter((x) => !x.nabeh).indexOf(r) + 1)));
    const ok = el("button", { type: "button", class: "hotovo-tl", "aria-label": "Hotovo", "aria-pressed": String(!!r.hotovo) }, FAJFKA);
    const pole1 = {}, plan1 = r.plan || {};
    const napoveda = () => Object.keys(pole1).forEach((x) => { pole1[x].placeholder = r.hotovo ? (plan1[x] != null ? "–" : "") : fmt(plan1[x]); if (document.activeElement !== pole1[x]) pole1[x].value = fmt(r[x]); });
    const oznac = (ano, pise, pole) => { if (pole && pole in plan1 && pole !== "rir") r.hotovo = ano; else oznacRadek(r, ano); napoveda(); w.classList.toggle("hotovo", ano); ok.setAttribute("aria-pressed", String(ano)); ulozKoncept(); zmena(pise); };
    POLE[pol.druh].forEach(([k, popis, typ]) => {
      let vstup;
      if (typ === "rpe" || typ === "strana") {
        vstup = el("select", { "aria-label": popis }, vyberHtml(typ === "rpe" ? RPE_VOLBY : Object.entries(STRANA_TXT), r[k]));
        vstup.addEventListener("change", () => { r[k] = vstup.value === "" ? null : typ === "rpe" ? Number(vstup.value) : vstup.value; oznac(true, true, k); });
      } else {
        vstup = el("input", { type: "text", inputmode: typ === "int" ? "numeric" : "decimal", "aria-label": popis, value: fmt(r[k]) });
        pole1[k] = vstup;
        vstup.addEventListener("input", () => {
          r[k] = cisloZPole(vstup.value, typ === "int");
          if (k === "kg" && r.plan && r[k] !== null) dalsiVaha(pol, r);
          oznac(true, true, k);
        });
      }
      const l = el("label", { class: "pole-radku" }, `<span>${esc(popis)}</span>`);
      l.appendChild(vstup);
      w.appendChild(l);
    });
    ok.addEventListener("click", () => { oznac(!r.hotovo); if (r.hotovo) spustPauzu(pol.pauza_s); });
    w.appendChild(ok); w.napoveda = napoveda; napoveda();
    return w;
  }

  // Změněná váha platí i pro další série, které ještě nezačaly.
  const dalsiVaha = (pol, r) => pol.radky.slice(pol.radky.indexOf(r) + 1).forEach((x) => { if (x.plan && !x.hotovo) x.plan.kg = r.kg; });

  function radkyEl(host, pol, zmena) {
    const radky = el("div", { class: "radky" });
    const pridejRadek = (r) => radky.appendChild(radekEl(pol, r, (pise) => { radky.childNodes.forEach((x) => x.napoveda()); zmena(pise); }));
    pol.radky.forEach(pridejRadek);
    host.appendChild(radky);
    host.appendChild(tl("odkaz-tl", pol.druh === "serie" ? "Přidat sérii" : "Přidat pokus", () => {
      const vzor = pol.radky.filter((x) => !x.nabeh).slice(-1)[0] || {};
      const r = Object.assign({}, vzor, { hotovo: false }, vzor.plan ? { plan: Object.assign({}, vzor.plan, vzor.kg != null ? { kg: vzor.kg } : {}), kg: null, rir: null } : {});
      ["cas_s", "rpe"].forEach((k) => { if (k in r) r[k] = null; });
      pol.radky.push(r);
      pridejRadek(r);
      ulozKoncept(); zmena();
    }));
  }

  // Rozcvička a jiné položky bez čísel: jedno klepnutí na řádek.
  function odskrtavaniEl(host, pols, zmena) {
    const ul = el("ul", { class: "odskrtnout" });
    pols.forEach((pol) => {
      const r = pol.radky[0], li = el("li"), b = el("button", { type: "button", "aria-pressed": String(!!r.hotovo) },
        `<span class="ctverec">${FAJFKA}</span><span><b>${esc(pol.nazev)}</b>${pol.cil ? `<span class="muted">${esc(pol.cil)}</span>` : ""}</span>`);
      b.addEventListener("click", () => { const ano = !pol.radky.every((x) => x.hotovo); pol.radky.forEach((x) => { x.hotovo = ano; }); b.setAttribute("aria-pressed", String(ano)); ulozKoncept(); zmena(); });
      li.appendChild(b); ul.appendChild(li);
    });
    host.appendChild(ul);
  }

  // Skupiny na obrazovce: položky jen na odškrtnutí z jednoho bloku patří k sobě, ostatní stojí samy.
  function skupiny(polozky) {
    const out = [];
    polozky.forEach((p) => {
      const g = out[out.length - 1];
      if (p.druh === "splneno" && g && g.odskrt && g.blok === p.blok) g.pols.push(p);
      else out.push({ odskrt: p.druh === "splneno", blok: p.blok, pols: [p] });
    });
    return out;
  }

  // Otevřená je jen skupina, na které se pracuje; když je hotová, otevře se další.
  function kartySkupin(root, k) {
    const sk = skupiny(k.polozky).map((g) => ({ g, stav: () => { const r = g.pols.flatMap((p) => p.radky); return [r.filter((x) => x.hotovo).length, r.length]; } }));
    const hotova = (s) => { const [a, b] = s.stav(); return b > 0 && a === b; };
    sk.forEach((s, i) => {
      const { g } = s, c = card(root, "c12 polozka-treninku"), det = el("details"), pocet = el("span", { class: "pocet" });
      const nazev = g.odskrt ? String(g.blok || "Příprava").replace(/\s*\([^()]*\)/g, "").replace(/\s+W\d+$/, "") : g.pols[0].nazev;
      const sum = el("summary", {}, `<span class="co"><b>${esc(nazev)}</b>${!g.odskrt && g.pols[0].cil ? `<span class="muted">${esc(g.pols[0].cil)}</span>` : ""}</span>`);
      sum.appendChild(pocet); det.appendChild(sum); c.appendChild(det);
      s.det = det;
      const ukaz = () => { const [a, b] = s.stav(); pocet.innerHTML = a === b && b ? `${FAJFKA}<span class="jen-ctecka">hotovo</span>` : `<span class="jen-ctecka">hotovo </span>${a} z ${b}`; };
      let bylaHotova = hotova(s);
      const zmena = (pise) => {
        ukaz();
        if (pise) return;                                     // karta se nesmí zavřít uprostřed psaní
        if (hotova(s) && !bylaHotova) { det.open = false; const dal = sk.slice(i + 1).find((x) => !hotova(x)); if (dal) { dal.det.open = true; dal.det.scrollIntoView({ block: "center" }); } }
        bylaHotova = hotova(s);
      };
      if (g.odskrt) odskrtavaniEl(det, g.pols, zmena);
      else {
        const pol = g.pols[0];
        if (pol.druh === "useky") usekyEl(det, pol, zmena); else radkyEl(det, pol, zmena);
        if (pol.pokyny.length) {
          const d = el("details", { class: "detail" });
          d.appendChild(el("summary", {}, "Na co myslet"));
          d.appendChild(el("ul", {}, pol.pokyny.map((x) => `<li>${esc(cisti(x))}</li>`).join("")));
          det.appendChild(d);
        }
      }
      ukaz();
    });
    const prvni = sk.find((s) => !hotova(s));
    if (prvni) prvni.det.open = true;
  }

  // Po tréninku: jedno klepnutí označí celou hlavní část, zbývá náročnost.
  function kartaOdtrenovano(root, k) {
    if (!k.jednotka_kod || !k.polozky.some((p) => p.hlavni && p.radky.some((r) => !r.hotovo && !r.neplati))) return;
    const c = card(root, "c12 odtrenovano"), useky = k.polozky.some((p) => p.hlavni && p.druh === "useky");
    c.appendChild(tl("tlacitko vedlejsi siroke", "Mám odtrénováno", () => poOdtrenovani(k)));
    c.appendChild(el("p", { class: "muted" }, `Označí hlavní část podle plánu.${useky ? " Časy můžeš dopsat, jinak je počítač vezme z hodinek." : ""}`));
  }
  function poOdtrenovani(k) {
    odtrenovano(k); ulozKoncept(); TR.go("trenink");
    const s = document.querySelector("#trenink [name=srpe]");
    if (s) s.scrollIntoView({ block: "center" });
  }

  function kartaPridat(root, k) {
    const c = card(root, "c12 polozka-treninku"), det = el("details", k.polozky.length ? {} : { open: "" });
    det.appendChild(el("summary", {}, "<b>Přidat cvik</b>"));
    const hledani = el("input", { type: "search", placeholder: "Najdi cvik", "aria-label": "Hledat cvik" }), l = el("label", { class: "pole" }), vysl = el("div", { class: "vysledky" });
    l.appendChild(hledani); det.appendChild(l); det.appendChild(vysl); c.appendChild(det);
    hledani.addEventListener("input", () => {
      const q = TRL.bezDiakritiky(hledani.value.trim());
      vysl.innerHTML = "";
      if (q.length < 2) return;
      const nalez = (plan().cviky || []).filter((cv) => [cv.id, cv.nazev, cv.nazev_en].concat(cv.aliasy || []).some((x) => x && TRL.bezDiakritiky(x).includes(q))).slice(0, 12);
      nalez.forEach((cv) => {
        const b = el("button", { type: "button", class: "odkaz-karta" }, `<b>${esc(cv.nazev)}</b>`);
        b.addEventListener("click", () => { pridejCvik(k, cv.id, plan()); ulozKoncept(); TR.go("trenink"); });
        vysl.appendChild(b);
      });
      if (!nalez.length) vysl.appendChild(el("p", { class: "muted" }, "Takový cvik v databázi není."));
    });
  }

  function kartaKonec(root, k) {
    const c = card(root, "c12", "Konec tréninku");
    const rpe = ((plan().skaly || {}).rpe) || {};
    const f = el("div", { class: "formular" });
    f.appendChild(el("label", { class: "pole" }, "Jak náročný byl celý trénink<select name=\"srpe\"><option value=\"\">vyber</option>" +
      Array.from({ length: 10 }, (_, j) => j + 1).map((j) => `<option value="${j}"${k.srpe === j ? " selected" : ""}>${j}${rpe[j] ? " – " + esc(rpe[j]) : ""}</option>`).join("") + "</select>"));
    f.appendChild(el("label", { class: "pole" }, `Délka v minutách<input name="delka_min" type="text" inputmode="numeric" value="${fmt(k.delka_min)}">`));
    f.appendChild(el("label", { class: "pole" }, `Poznámka<textarea name="poznamka" rows="2">${esc(k.poznamka || "")}</textarea>`));
    f.querySelector("[name=srpe]").addEventListener("change", (e) => { k.srpe = e.target.value ? Number(e.target.value) : null; ulozKoncept(); });
    f.querySelector("[name=delka_min]").addEventListener("input", (e) => { const v = parseInt(e.target.value, 10); k.delka_min = isNaN(v) ? null : v; ulozKoncept(); });
    f.querySelector("[name=poznamka]").addEventListener("input", (e) => { k.poznamka = e.target.value; ulozKoncept(); });
    const zprava = el("p", { class: "zprava", role: "status" });
    const ulozit = tl("tlacitko siroke", "Uložit trénink", TRL.jednou(async () => {
      if (document.querySelector('.beh [aria-invalid="true"]')) { zprava.textContent = "Jeden čas nejde přečíst. Napiš ho jako 16,153."; return; }
      if (document.querySelector(".beh.meri")) { zprava.textContent = "Stopky ještě běží. Nejdřív je zastav."; return; }
      const z = zaznam(dopisUseky(k));
      const chyby = kontrola(z);
      if (!z.useky && !z.serie && !z.cviky && k.delka_min == null) chyby.push("zatím nic zapsaného, odškrtni aspoň jednu věc nebo napiš délku");
      if (chyby.length) { zprava.textContent = "Zkontroluj: " + chyby.join("; ") + "."; return; }
      ulozit.disabled = true;
      await uloz(k.datum, z);
      TRL.stav.koncept = null;
      if (!TRL.stav.test) await TRL.db.uloz("koncept", null);
      TRL.upozorneniExport();
      TRL.oznam("Trénink je uložený v telefonu. Do počítače ho dostaneš exportem.");
      TR.go("dnes");
    }));
    f.appendChild(ulozit);
    f.appendChild(zprava);
    f.appendChild(tl("odkaz-tl", "Zahodit rozepsaný trénink", () => {
      if (!window.confirm("Zahodit rozepsaný trénink? Zapsané hodnoty se smažou.")) return;
      TRL.stav.koncept = null;
      ulozKoncept();
      TR.go("trenink");
    }));
    c.appendChild(f);
  }

  function vyber(root) {
    const s = TRL.stav, { dop } = TRL.dnes.vypocet(s.dnes);
    hooks.hlava("Zápis", "Co dnes trénuješ?");
    const c = card(root, "c12"), zacni = (u, typ) => { s.koncept = novyKoncept(s.dnes, u, plan(), typ); ulozKoncept(); TR.go("trenink"); };
    const jednotky = (dop.doporuceno || []).filter((u) => u.kod !== "VOLNO");
    jednotky.forEach((u) => {
      c.appendChild(el("h2", {}, esc(nazevJ(u.kod))));
      if (u.cil) c.appendChild(el("p", { class: "muted" }, esc(TR.plan.cilJ(u))));
      c.appendChild(tl("tlacitko siroke", "Začít trénink", () => zacni(u)));
      c.appendChild(tl("tlacitko vedlejsi siroke", "Mám odtrénováno", () => { s.koncept = novyKoncept(s.dnes, u, plan()); poOdtrenovani(s.koncept); }));
    });
    if (!jednotky.length) c.appendChild(el("p", {}, "Na dnešek není v plánu trénink."));
    const vl = card(root, "c12", "Něco jiného"), f = el("div", { class: "formular" });
    f.appendChild(el("label", { class: "pole" }, "Druh tréninku<select name=\"typ\">" + TYPY_TRENINKU.map((t) => `<option value="${t}">${esc((TR.TYP || {})[t] || t)}</option>`).join("") + "</select>"));
    f.appendChild(tl("tlacitko vedlejsi siroke", "Začít vlastní trénink", () => zacni(null, f.querySelector("select").value)));
    vl.appendChild(f);
    const ulozene = ((s.telDny[s.dnes] || {}).treninky || []);
    if (!ulozene.length) return;
    const u = card(root, "c12", "Dnes zapsáno v telefonu"), ul = el("ul", { class: "casti" });
    ulozene.forEach((t) => {
      const pocty = [[t.useky, "úseky"], [t.serie, "série"], [t.cviky, "další cviky"]].filter(([l]) => (l || []).length).map(([l, n]) => `${n} ${l.length}`);
      const li = el("li", {}, `<span class="co"><b>${esc(t.jednotka_kod ? nazevJ(t.jednotka_kod) : (TR.TYP || {})[t.typ] || t.typ)}</b><span class="muted">${esc(velke([t.delka_min != null ? `${t.delka_min} min` : "", t.srpe != null ? `náročnost ${t.srpe} z 10` : ""].concat(pocty).filter(Boolean).join(", ")))}</span></span>`);
      li.appendChild(tl("odkaz-tl", "Smazat", async () => {
        if (!window.confirm("Smazat tenhle trénink z telefonu? Jestli už je v počítači, smaž ho i tam.")) return;
        await smaz(s.dnes, t.id);
        TR.go("trenink");
      }));
      ul.appendChild(li);
    });
    u.appendChild(ul);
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
    hooks.hlava(k.jednotka_kod ? nazevJ(k.jednotka_kod) : "Vlastní trénink", TR.plan.cilJ({ kod: k.jednotka_kod, cil: k.cil }) || (TR.TYP || {})[k.typ] || "");
    if (k.datum !== s.dnes) card(root, "c12").appendChild(el("p", {}, `Tohle je neuložený trénink z ${esc(TR.fmtDY(k.datum))}. Ulož ho, zapíše se k tomu dni, nebo ho dole zahoď.`));
    kartaOdtrenovano(root, k);
    kartySkupin(root, k);
    kartaPridat(root, k);
    kartaKonec(root, k);
    return "";
  }

  TR.TITLES.trenink = "Zápis";
  TR.VIEWS.trenink = viewTrenink;
  TR.FRESH.add("trenink");
})();
