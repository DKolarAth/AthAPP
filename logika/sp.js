// Skóre připravenosti (SP) – přepis app/coach/sp.py do JS, aby ho telefon spočítal sám.
// Vyšší skóre = víc nepříznivých signálů. Pojistky barvu jen zhoršují (nikdy nezlepší).
// Shodu s Pythonem hlídají testy mobil/test/test.html (vektory z Pythonu).
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const h = TRL.hodnota;
  const PORADI = ["zelena", "oranzova", "cervena"];

  const checkin = (days, d) => (days[d] && days[d].checkin) || {};

  // Spánek: z check-inu, jinak z Garminu.
  function spanek(days, garmin, d) {
    const v = h(checkin(days, d), "spanek_h");
    return v !== null ? v : h(garmin[d], "spanek_h");
  }

  // Nejvyšší sRPE ze všech tréninků dne (nebo null).
  function maxSrpe(days, d) {
    const hodnoty = ((days[d] && days[d].treninky) || []).map((t) => h(t, "srpe")).filter((v) => v !== null);
    return hodnoty.length ? Math.max.apply(null, hodnoty) : null;
  }

  // Byl v předchozích dvou dnech trénink a u šlachy bolest 2–3/10? (FYZ-25)
  function slachaDozniva(days, datum) {
    return [1, 2].some((n) => {
      const den = days[TRL.posun(datum, -n)] || {};
      return (den.treninky || []).length > 0 && (den.bolest || []).some((b) => {
        const skore = h(b, "skore");
        return !b.vyreseno && skore !== null && skore >= 2 && skore <= 3 && b.typ !== "doms" &&
               (b.vrstva === "slacha" || TRL.bezDiakritiky(b.misto).includes("achil"));
      });
    });
  }

  // Pracovní stres: odpolední hodnota, jinak ranní, jinak 0 (volno i nevyplněno).
  function pracovniStres(days, d) {
    const ch = checkin(days, d);
    let v = h(ch, "pracovni_stres_16");
    if (v === null) v = h(ch, "pracovni_stres_rano");
    return v !== null ? v : 0;
  }

  // Základna klidového tepu: medián z 28 předchozích dní, aspoň 7 hodnot.
  function zakladnaTepu(garmin, d, cfg) {
    const hodnoty = [];
    for (let i = 1; i <= cfg.garmin_tep_dny; i++) {
      const v = h(garmin[TRL.posun(d, -i)], "klidovy_tep");
      if (v !== null) hodnoty.push(v);
    }
    return hodnoty.length >= cfg.garmin_tep_min_dni ? TRL.median(hodnoty) : null;
  }

  const horsi = (a, b) => (PORADI.indexOf(a) >= PORADI.indexOf(b) ? a : b);

  // Doplní Garmin data o ruční HRV a klidový tep z check-inu (když Garmin chybí).
  // Garmin má přednost; chybějící 7denní průměr HRV se dopočítá (aspoň 3 hodnoty za 7 dní)
  // a dolní hranice pásma se vezme z posledního Garmin dne za 30 dní. Vstup se nemění.
  function garminSRucnimi(days, garmin) {
    const out = {};
    Object.keys(garmin).forEach((d) => { out[d] = Object.assign({}, garmin[d]); });
    Object.keys(days).forEach((d) => {
      const ch = (days[d] && days[d].checkin) || {};
      if (h(ch, "hrv_ms") === null && h(ch, "klidovy_tep") === null) return;
      const g = (out[d] = out[d] || {});
      if (h(ch, "hrv_ms") !== null && h(g, "hrv_noc") === null) g.hrv_noc = ch.hrv_ms;
      if (h(ch, "klidovy_tep") !== null && h(g, "klidovy_tep") === null) g.klidovy_tep = ch.klidovy_tep;
    });
    Object.keys(out).sort().forEach((d) => {
      const g = out[d];
      if (h(g, "hrv_7d") !== null || h(g, "hrv_noc") === null) return;
      const hodnoty = [];
      for (let i = 0; i < 7; i++) {
        const v = h(out[TRL.posun(d, -i)], "hrv_noc");
        if (v !== null) hodnoty.push(v);
      }
      if (hodnoty.length < 3) return;
      g.hrv_7d = TRL.pyRound(TRL.prumer(hodnoty));
      if (h(g, "hrv_pasmo_dolni") === null) {
        g.hrv_pasmo_dolni = null;
        for (let i = 1; i <= 30; i++) {
          const v = h(garmin[TRL.posun(d, -i)], "hrv_pasmo_dolni");
          if (v !== null) { g.hrv_pasmo_dolni = v; break; }
        }
      }
    });
    return out;
  }

  // Hlavní výpočet. Vrací {skore, barva, slozky: [[popis, body]], pojistky, bez_max_rychlosti, low_den, kody}.
  function compute(datum, days, garmin, meta, cfg) {
    const ch = checkin(days, datum);
    const g = garmin[datum] || {};
    const sp = spanek(days, garmin, datum);
    const unava = h(ch, "unava"), energie = h(ch, "energie");
    const slozky = [], pojistky = [], kody = [];
    let podlaha = "zelena", bezMax = false, low = false;
    const pridej = (popis, body) => { if (body) slozky.push([popis, body]); };

    // spánek
    if (sp !== null) {
      const hit = cfg.spanek_dnes.find(([mez]) => sp < mez);
      pridej("spánek", hit ? hit[1] : 0);
    }
    const spVcera = spanek(days, garmin, TRL.posun(datum, -1));
    if (spVcera !== null && spVcera < cfg.spanek_vcera_pod) pridej("spánek včera", 1);
    // subjektivní stav
    if (unava !== null) pridej("únava", cfg.unava[String(unava)] || 0);
    if (energie !== null) pridej("energie", cfg.energie[String(energie)] || 0);
    // pracovní stres
    const s0 = pracovniStres(days, datum);
    const s1 = pracovniStres(days, TRL.posun(datum, -1));
    const s2 = pracovniStres(days, TRL.posun(datum, -2));
    if (s0 >= cfg.stres_prah) {
      pridej("pracovní stres", s1 >= cfg.stres_prah ? cfg.stres_druhy_den_body : cfg.stres_body);
      if (s1 >= cfg.stres_prah && s2 >= cfg.stres_prah) {
        low = bezMax = true;
        podlaha = horsi(podlaha, "oranzova");
        pojistky.push("3. den po sobě s pracovním stresem ≥ 4 → LOW den, bez maximální rychlosti");
        kody.push("stres3");
      }
    }
    // zátěž
    const r1 = maxSrpe(days, TRL.posun(datum, -1)), r2 = maxSrpe(days, TRL.posun(datum, -2));
    if (r1 !== null && r1 >= cfg.srpe_vcera_prah) pridej("zátěž včera", 1);
    if (r2 !== null && r2 >= cfg.srpe_predevcirem_prah) pridej("zátěž předevčírem", 1);
    // Garmin (nejvýš +1)
    const zaklad = zakladnaTepu(garmin, datum, cfg);
    const hrvNizke = h(g, "hrv_7d") !== null && h(g, "hrv_pasmo_dolni") !== null && g.hrv_7d < g.hrv_pasmo_dolni;
    const tepNahore = zaklad !== null && h(g, "klidovy_tep") !== null && g.klidovy_tep >= zaklad + cfg.garmin_tep_skok;
    if (hrvNizke || tepNahore) pridej("Garmin", 1);

    // pojistky
    if (sp !== null && (sp < cfg.spanek_kriticky ||
                        (sp < cfg.spanek_nizky && spVcera !== null && spVcera < cfg.spanek_nizky))) {
      podlaha = horsi(podlaha, "oranzova");
      bezMax = true;
      pojistky.push("málo spánku → max. oranžová, bez maximální rychlosti");
      kody.push("spanek");
    }
    TRL.bolest.kVyhodnoceni(days, datum).forEach(([b, dnu]) => {
      if (!b.drzi && (b.vyreseno || h(b, "skore") === null)) return;
      const varovani = TRL.bolest.vyhodnot(b, dnu);
      const misto = h(b, "misto") === null ? "None" : b.misto;   // stejný text jako Python
      if (varovani && (b.drzi || b.skore < cfg.bolest_cervena)) {   // varovný příznak platí i při malém čísle
        podlaha = "cervena";
        pojistky.push(`${misto}: ${varovani.text}`);
        kody.push("bolest_stop");
      } else if (b.skore >= cfg.bolest_cervena) {
        podlaha = "cervena";
        pojistky.push(`bolest ${b.skore}/10 (${misto}) → červená, pravidla FYZ`);
        kody.push("bolest_stop");
      } else if (b.skore >= cfg.bolest_oranzova && b.typ !== "doms" &&
                 cfg.mista_rizikova.some((m) => TRL.bezDiakritiky(b.misto).includes(m))) {
        podlaha = horsi(podlaha, "oranzova");
        bezMax = true;
        pojistky.push(`bolest ${b.skore}/10 (${misto}) → bez maximální rychlosti (FYZ-02)`);
        kody.push("bolest_riziko");
      }
    });
    TRL.bolest.omezena(days, datum).forEach((misto) => {
      podlaha = horsi(podlaha, "oranzova");
      bezMax = true;
      pojistky.push(`${misto === null ? "None" : misto}: po vyšetření s omezením → bez maximální rychlosti, skoků naplno a treter`);
      kody.push("bolest_riziko");
    });
    if (slachaDozniva(days, datum)) {
      podlaha = horsi(podlaha, "oranzova");
      bezMax = true;
      pojistky.push("šlacha po tréninku s bolestí 2–3/10 → dva lehčí dny, bez maximální rychlosti a tvrdých skoků (FYZ-25)");
      kody.push("slacha_dozniva");
    }
    if (ch.nemoc === "pod_krkem" || ch.nemoc === "horecka") {
      podlaha = "cervena";
      pojistky.push("nemoc pod krkem / horečka → netrénovat (FYZ-40/41)");
      kody.push("nemoc");
    } else if (ch.nemoc === "nad_krkem") {
      kody.push("nemoc_nad_krkem");
    }
    const gv = garmin[TRL.posun(datum, -1)] || {};
    const zakladVcera = zakladnaTepu(garmin, TRL.posun(datum, -1), cfg);
    if (zaklad !== null && zakladVcera !== null && h(g, "klidovy_tep") !== null && h(gv, "klidovy_tep") !== null &&
        g.klidovy_tep >= zaklad + cfg.tep_nemoc_skok && gv.klidovy_tep >= zakladVcera + cfg.tep_nemoc_skok) {
      podlaha = "cervena";
      pojistky.push("klidový tep ≥ +10 dva dny → netrénovat (FYZ-41)");
      kody.push("tep");
    }
    if (energie === 1 || unava === 5) {
      podlaha = "cervena";
      pojistky.push("energie 1/5 nebo únava 5/5 → červená");
      kody.push("vycerpani");
    }

    const vysledek = { slozky, pojistky, bez_max_rychlosti: bezMax, low_den: low, kody };
    if (sp === null || (unava === null && energie === null)) {
      // pojistka (zdraví) má přednost před „nevím“
      return Object.assign(vysledek, { skore: null, barva: podlaha !== "zelena" ? podlaha : "nevim" });
    }
    const skore = slozky.reduce((s, [, b]) => s + b, 0);
    const barva = skore <= cfg.barva_zelena_max ? "zelena" : skore <= cfg.barva_oranzova_max ? "oranzova" : "cervena";
    return Object.assign(vysledek, { skore, barva: horsi(barva, podlaha) });
  }

  TRL.sp = { compute, garminSRucnimi, PORADI };
})();
