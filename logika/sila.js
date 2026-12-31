// Váhy v posilovně podle úsilí – přepis app/coach/sila.py.
// e1RM = kg × (1 + (opakování + RIR) / 30), jen když opakování + RIR ≤ 12.
// Aktuální e1RM = nejvyšší e1RM z posledního tréninku s cvikem za 28 dní,
// jinak z posledního do 84 dní („starší údaj“), jinak nic.
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const h = TRL.hodnota;
  const MAX_OPAK = 12, DNY_AKTUALNI = 28, DNY_STARSI = 84, OSA_KG = 20;

  // Název cviku pro porovnání: malá písmena, bez diakritiky, jedna mezera mezi slovy.
  const norm = (s) => TRL.bezDiakritiky(s).split(/\s+/).filter(Boolean).join(" ");

  // Slovník „jakýkoli název cviku → id cviku“ (id, český i anglický název, aliasy). První výskyt vyhrává.
  function parovani(cviky) {
    const par = {};
    cviky.forEach((c) => {
      [c.id, c.nazev, c.nazev_en].concat(c.aliasy || []).forEach((jmeno) => {
        if (jmeno && !(norm(jmeno) in par)) par[norm(jmeno)] = c.id;
      });
    });
    return par;
  }

  // Odhad maxima na 1 opakování. RPE se převede na RIR (RIR = 10 − RPE), když RIR chybí.
  function e1rm(kg, opakovani, rir, rpe) {
    if (rir == null && rpe != null) rir = 10 - rpe;
    if (kg == null || !opakovani || rir == null || rir < 0 || opakovani + rir > MAX_OPAK) return null;
    return kg * (1 + (opakovani + rir) / 30);
  }

  function aktualniE1rm(cvikId, days, dnes, par) {
    const poDnech = {};
    Object.keys(days).forEach((d) => {
      if (d > dnes) return;
      ((days[d] && days[d].treninky) || []).forEach((t) => {
        (t.serie || []).forEach((s) => {
          if (h(par, norm(s.cvik)) !== cvikId) return;
          const v = e1rm(h(s, "kg"), h(s, "opakovani"), h(s, "rir"), h(s, "rpe"));
          if (v !== null) poDnech[d] = Math.max(v, poDnech[d] || 0);
        });
      });
    });
    const dny = Object.keys(poDnech).sort();
    if (!dny.length) return null;
    const posledni = dny[dny.length - 1];
    const stari = TRL.rozdilDni(posledni, dnes);
    if (stari > DNY_STARSI) return null;
    return { e1rm: poDnech[posledni], datum: posledni, starsi: stari > DNY_AKTUALNI };
  }

  // Počet pro výpočet váhy a zda platí na jednu stranu: 8, „6–8“ (spodní číslo), „8 na stranu“, „10 + 10“. Metry a čas ne.
  function opakovaniZPlanu(op) {
    if (Number.isInteger(op)) return [op, false];
    const m = String(op == null ? "" : op).match(/^(\d+)(?:[–-]\d+)?( na stranu| ?\+ ?\1)?$/);
    return m ? [Number(m[1]), !!m[2]] : null;
  }

  // Shyby s vlastní vahou a cviky s gumou: kg nevystihuje celou zátěž, váha se nenavrhuje.
  const bezKg = (cvik) => String((cvik && cvik.zapsat) || "").startsWith("guma");

  // Zaokrouhlení dolů na krok kotoučů (2,5 kg); nejdřív na 0,1 kg kvůli chybám plovoucí čárky.
  const dolu = (kg, krok) => Math.floor(TRL.pyRound(kg, 1) / krok + 1e-9) * krok;

  // Pracovní váha pro zadaná opakování a RIR z e1RM.
  function predpisKg(e1rmKg, opakovani, rir, krok) {
    return dolu(e1rmKg / (1 + (opakovani + rir) / 30), krok == null ? 2.5 : krok);
  }

  // Náběhové série: osa 20 kg × 8, pak 50 % × 5, 70 % × 3, 85 % × 1–2 – jen když jsou těžší
  // než předchozí série a lehčí než pracovní váha.
  function nabehoveSerie(kg, krok) {
    krok = krok == null ? 2.5 : krok;
    const out = [{ kg: OSA_KG, opakovani: 8 }];
    [[50, 5], [70, 3], [85, "1–2"]].forEach(([pct, op]) => {
      const v = dolu(kg * pct / 100, krok);
      if (v > out[out.length - 1].kg && v < kg) out.push({ pct, kg: v, opakovani: op });
    });
    return out;
  }

  // Text pro cvik, u kterého ještě neznáme e1RM (není z čeho spočítat váhu).
  function kalibraceText(opakovani, rir) {
    const s = (x) => (x == null ? "None" : String(x));   // stejný text jako Python f-string
    const o = opakovaniZPlanu(opakovani);
    const kolik = o ? s(opakovani).replace(/ na stranu| ?\+.*/, "") + " opakování" + (o[1] ? " na stranu" : "") : s(opakovani);
    return `Kalibrační série: zvol váhu, kterou zvládneš na ${kolik} s rezervou ${s(rir)}. ` +
           "Zapiš kg, opakování a RIR.";
  }

  TRL.sila = { norm, parovani, e1rm, aktualniE1rm, predpisKg, nabehoveSerie, kalibraceText, opakovaniZPlanu, bezKg, MAX_OPAK };
})();
