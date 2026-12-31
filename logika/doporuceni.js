// Doporučení dne a porada trenérů – přepis app/coach/doporuceni.py.
// Kroky: 2. STOP (zdraví) → 3. „nevím“ → 4. červená / LOW den → 5. oranžová → 6. bez maximální rychlosti.
// Výstup je jen návrh: plán ani deník se tady nemění (pracuje se na kopiích).
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const h = TRL.hodnota;

  const NERVOVE_TYPY = ["akcelerace", "max_rychlost", "rychlostni_vytrvalost", "specialni_vytrvalost", "kopce"];
  const STOP_KODY = { bolest_stop: "FYZ-03", nemoc: "FYZ-40", tep: "FYZ-41" };
  const BEZ_MAX_KODY = { bolest_riziko: "FYZ-02", slacha_dozniva: "FYZ-25", spanek: "SP-spanek", stres3: "PRI-07" };
  const DNY = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
  const PRIZNAKY = ["zatez", "nervova", "tezka_dolni", "max_rychlost"];

  const kopie = (x) => JSON.parse(JSON.stringify(x));
  const ma = (obj, k) => obj != null && Object.prototype.hasOwnProperty.call(obj, k);
  // Python dict.get(k, výchozí): výchozí hodnota jen když klíč úplně chybí.
  const ziskej = (obj, k, vychozi) => (ma(obj, k) ? obj[k] : vychozi);

  // Den v týdnu 0 = pondělí … 6 = neděle.
  const denVTydnu = (iso) => (new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7;

  // „Po 11. 1.“
  function denText(iso) {
    return DNY[denVTydnu(iso)] + " " + Number(iso.slice(8, 10)) + ". " + Number(iso.slice(5, 7)) + ".";
  }

  // ISO týden „2027-W02“ (týden patří do roku, ve kterém leží jeho čtvrtek).
  function isoTyden(iso) {
    const ctvrtek = TRL.posun(iso, 3 - denVTydnu(iso));
    const rok = Number(ctvrtek.slice(0, 4));
    const tyden = Math.floor(TRL.rozdilDni(rok + "-01-01", ctvrtek) / 7) + 1;
    return rok + "-W" + String(tyden).padStart(2, "0");
  }

  // Příznaky jednotky: z knihovny, přebité příznaky přímo v plánu.
  function priznaky(u, plan) {
    const lib = plan.jednotky[u.kod] || {};
    const out = { zatez: ziskej(lib, "zatez", "LOW"), nervova: !!lib.nervova, tezka_dolni: !!lib.tezka_dolni,
                  max_rychlost: !!lib.max_rychlost, druh: h(lib, "druh"), garant: h(lib, "garant") };
    Object.keys(u.priznaky || {}).forEach((k) => {
      if (PRIZNAKY.includes(k) && u.priznaky[k] != null) out[k] = u.priznaky[k];
    });
    return out;
  }

  function jednotkaZKnihovny(kod, plan) {
    const j = plan.jednotky[kod] || {};
    return { kod, cil: j.popis || j.nazev || kod, bloky: [], z_knihovny: true };
  }

  // Jak Python vypíše hodnotu ve větě (None/True/False).
  const pyStr = (x) => (x == null ? "None" : x === true ? "True" : x === false ? "False" : String(x));
  // Formát {x:g} – bez zbytečných nul (100.0 → „100“, 102.5 → „102.5“).
  const fmtG = (x) => String(Number(Number(x).toPrecision(6)));

  // ---------- 48 h a TRE-12 ----------

  const jednotkyDne = (plan, d, swap) => ((plan.dny[ziskej(swap, d, d)] || {}).jednotky) || [];

  function nervova(plan, days, d, swap) {
    const tr = (days[d] && days[d].treninky) || [];
    if (!ma(swap, d) && tr.length) {
      return tr.some((t) => (NERVOVE_TYPY.includes(t.typ) || t.jednotka_kod === "VL-6") && t.zatez !== "LOW");
    }
    return jednotkyDne(plan, d, swap).some((u) => priznaky(u, plan).nervova);
  }
  const maxv = (plan, d, swap) => jednotkyDne(plan, d, swap).some((u) => {
    const p = priznaky(u, plan);
    return p.max_rychlost || p.druh === "rychl_vytrvalost";
  });
  const tezka = (plan, d, swap) => jednotkyDne(plan, d, swap).some((u) => priznaky(u, plan).tezka_dolni);

  // Vrátí seznam porušených pravidel, kdyby se dny a, b prohodily (prázdný = prohození je v pořádku).
  function prohozeniOk(plan, days, a, b) {
    if (isoTyden(a) !== isoTyden(b)) return ["jiný ISO týden"];
    if (!ma(plan.dny, a) || !ma(plan.dny, b)) return ["týden není rozepsaný"];
    const swap = { [a]: b, [b]: a };
    const out = [];
    const pridej = (msg) => { if (!out.includes(msg)) out.push(msg); };
    Array.from(new Set([a, b])).sort().forEach((d) => {
      [TRL.posun(d, -1), TRL.posun(d, 1)].forEach((n) => {
        const pred = d < n ? d : n, po = d < n ? n : d;
        if (nervova(plan, days, d, swap) && nervova(plan, days, n, swap)) {
          pridej(`TRE-06: ${denText(pred)} a ${denText(po)} by byly nervově náročné méně než 48 h od sebe`);
        }
        // TRE-12: po těžké dolní polovině ≥ 48 h do maximální rychlosti; opačně stačí 24 h
        if (tezka(plan, pred, swap) && maxv(plan, po, swap)) {
          pridej(`TRE-12: maximální rychlost by byla méně než 48 h po těžké posilovně dolní poloviny ` +
                 `(${denText(pred)}, ${denText(po)})`);
        }
      });
    });
    return out;
  }

  // ---------- váhy (S&C) ----------

  // Silovým položkám doplní kg_navrh (nebo kalibrační text), první hlavní položce dne náběhové série.
  function doplnitVahy(units, plan, days, dnes) {
    const cviky = {};
    (plan.cviky || []).forEach((c) => { cviky[c.id] = c; });
    const par = TRL.sila.parovani(plan.cviky || []);
    let nabeh = false;
    units.forEach((u) => (u.bloky || []).forEach((b) => (b.polozky || []).forEach((p) => {
      if (h(p, "rir") === null || !p.cvik) return;
      const cvik = cviky[p.cvik] || {}, op = TRL.sila.opakovaniZPlanu(h(p, "opakovani")), krok = cvik.krok_kg || 2.5;
      const e = TRL.sila.aktualniE1rm(p.cvik, days, dnes, par);
      if (e === null || op === null || TRL.sila.bezKg(cvik)) {
        delete p.kg_navrh;
        if (!TRL.sila.bezKg(cvik)) p.kalibrace = TRL.sila.kalibraceText(h(p, "opakovani"), p.rir);
        return;
      }
      delete p.kalibrace;
      p.kg_navrh = TRL.sila.predpisKg(e.e1rm, op[0], p.rir, krok);
      p.e1rm = TRL.pyRound(e.e1rm, 1);
      p.e1rm_datum = e.datum;
      p.e1rm_starsi = e.starsi;
      if (b.hlavni && !nabeh && krok === 2.5 && !op[1]) {   // náběh začíná prázdnou osou, jednoručky ji nemají
        p.nabeh = TRL.sila.nabehoveSerie(p.kg_navrh, krok);
        nabeh = true;
      }
    })));
  }

  // ---------- úpravy ----------

  // Oranžová: hlavní část zkrátit na ~60 % sérií (nebo opakování, když je jen jedna série).
  function zkratit(u) {
    (u.bloky || []).forEach((b) => {
      if (!b.hlavni) return;
      (b.polozky || []).forEach((p) => {
        const s = p.serie, op = p.opakovani;
        if (Number.isInteger(s) && s >= 2) p.serie = Math.max(1, TRL.pyRound(s * 0.6));
        else if (Number.isInteger(op)) p.opakovani = Math.max(1, TRL.pyRound(op * 0.6));
      });
    });
  }

  // Náhradní jednotka stejného druhu, která není náročnější (a respektuje pojistky).
  function alternativa(units, plan, sp, bezMax) {
    const hlavni = units.filter((u) => ![null, undefined, "volno", "prevence"].includes((plan.jednotky[u.kod] || {}).druh));
    if (!hlavni.length) return null;
    const rank = (z) => ({ VOLNO: 0, LOW: 1, HIGH: 2 }[z] ?? 1);
    const u = hlavni.reduce((nej, x) => (rank(priznaky(x, plan).zatez) > rank(priznaky(nej, plan).zatez) ? x : nej));
    const pr = priznaky(u, plan);
    for (const kod of Object.keys(plan.jednotky).sort()) {
      const j = plan.jednotky[kod];
      if (kod === u.kod || kod.startsWith("VL-") || h(j, "druh") !== pr.druh) continue;      // VL-: zadal si atlet sám
      if (rank(j.zatez) > rank(pr.zatez)) continue;
      if (bezMax && j.max_rychlost) continue;
      if (sp.barva === "cervena" && j.zatez === "HIGH") continue;
      return { kod, nazev: ziskej(j, "nazev", kod) };
    }
    return null;
  }

  const nazev = (kod, plan) => ziskej(plan.jednotky[kod] || {}, "nazev", kod);
  const kodyText = (units) => units.map((u) => u.kod).join(" + ") || "volno";
  const unikatni = (xs) => xs.filter((x, i) => xs.indexOf(x) === i);

  function doporuc(datum, plan, sp, days) {
    const den = (plan.dny || {})[datum];
    const out = { datum, barva: sp.barva, planovano: [], doporuceno: [], zmeny: [], prohodit_s: null,
                  pravidla: [], vysvetleni: "", alternativa: null, hlasy: [], prevence: null };
    if (!den || !Object.keys(den).length) {
      out.vysvetleni = "Na dnešek není rozepsaný plán.";
      return out;
    }
    const planovano = kopie(den.jednotky || []);
    let units = kopie(planovano);
    out.planovano = planovano;
    out.prevence = h(den, "prevence");
    const kody = new Set(sp.kody || []);
    const zmeny = [], pravidla = [], vety = [], sprintVety = [], scVety = [];
    const chut = h((days[datum] && days[datum].checkin) || {}, "chut");
    const zatez = (u) => priznaky(u, plan).zatez;

    function finish(unitsF, stop) {
      doplnitVahy(unitsF, plan, days, datum);
      if (chut !== null && chut <= 2) vety.push("Chuť je nízká. Zkrácená verze nebo volno je v pořádku.");
      const bez = Object.keys(BEZ_MAX_KODY).some((k) => kody.has(k)) || sp.bez_max_rychlosti;
      Object.assign(out, { doporuceno: unitsF, zmeny, pravidla: unikatni(pravidla), vysvetleni: vety.join(" "),
                           alternativa: stop ? null : alternativa(unitsF, plan, sp, bez) });
      out.hlasy = hlasy(plan, sp, den, planovano, unitsF, zmeny, sprintVety, scVety, stop);
      return out;
    }

    // 2. STOP
    const stop = Object.keys(STOP_KODY).filter((k) => kody.has(k));
    if (stop.length) {
      stop.forEach((k) => pravidla.push(STOP_KODY[k]));
      zmeny.push("stop");
      const kod = stop.length === 1 && stop[0] === "bolest_stop" && ma(plan.jednotky, "REGEN") ? "REGEN" : "VOLNO";
      vety.push(kod === "VOLNO" ? "Dnes netrénuj." : "Dnes bez tréninku, jen procházka a mobilita.");
      return finish([jednotkaZKnihovny(kod, plan)], true);
    }
    if (kody.has("nemoc_nad_krkem")) {
      pravidla.push("FYZ-39");
      const nahr = ma(plan.jednotky, "TEM-6") ? "TEM-6" : "REGEN";
      if (units.some((u) => zatez(u) === "HIGH")) {
        zmeny.push("nahrazeno");
        sprintVety.push(`Nemoc nad krkem: ${kodyText(units.filter((u) => zatez(u) === "HIGH"))} ` +
                        `dnes nahrazuji ${nahr}, bez intervalů a maximální rychlosti.`);
        units = units.map((u) => (zatez(u) !== "HIGH" ? u : jednotkaZKnihovny(nahr, plan)));
      }
      vety.push("Nemoc nad krkem: jen lehký pohyb bez intenzity (FYZ-39).");
      return finish(units);
    }
    // 3. nevím
    if (sp.barva === "nevim") {
      pravidla.push("SP-nevim");
      vety.push("Vyplň ranní check-in, doporučení se upřesní.");
      return finish(units);
    }

    // 4. červená nebo LOW den
    if (sp.barva === "cervena" || sp.low_den) {
      pravidla.push(sp.barva === "cervena" ? "SP-cervena" : "PRI-07");
      if (units.some((u) => zatez(u) === "HIGH")) {
        let cand = null, d = datum;
        for (;;) {
          d = TRL.posun(d, 1);
          if (isoTyden(d) !== isoTyden(datum) || denVTydnu(d) === 6) break;
          const pd = plan.dny[d];
          if (pd && ["LOW", "VOLNO"].includes(pd.zatez) && !prohozeniOk(plan, days, datum, d).length) {
            cand = d;
            break;
          }
        }
        if (cand) {
          zmeny.push("prohozeni");
          out.prohodit_s = cand;
          pravidla.push("TRE-06");
          const novy = kopie(plan.dny[cand].jednotky || []);
          vety.push(`Dnešní ${kodyText(units)} navrhuji prohodit s ${denText(cand)} (${kodyText(novy)}), ` +
                    `aby zůstalo 48 h mezi nervově náročnými dny.`);
          sprintVety.push(`${kodyText(units)} přesouvám na ${denText(cand)}, dnes ${kodyText(novy)}.`);
          units = novy;
        } else {
          zmeny.push("nahrazeno");
          pravidla.push("PSY-09");
          const high = units.filter((u) => zatez(u) === "HIGH");
          const nove = [];
          units.forEach((u) => {
            if (zatez(u) !== "HIGH") { nove.push(u); return; }
            const n = (plan.jednotky[u.kod] || {}).cervena_nahrada;
            if (n) nove.push(jednotkaZKnihovny(n, plan));
          });
          units = nove.length ? nove : [jednotkaZKnihovny("VOLNO", plan)];
          vety.push(`Prohození v tomto týdnu nesplní 48 h, proto ${kodyText(high)} dnes nahrazuji ` +
                    `${kodyText(units)}. Vynechaná jednotka se nedohání.`);
          sprintVety.push(`${kodyText(high)} dnes nahrazuji ${kodyText(units)}, nedoháníme (PSY-09).`);
        }
      } else {
        vety.push("Dnešní plán je lehký: jdi lehce, případně volno.");
      }
    }

    // 5. oranžová
    if (sp.barva === "oranzova" && units.some((u) => zatez(u) === "HIGH")) {
      zmeny.push("snizeny_objem");
      pravidla.push("SP-oranzova");
      vety.push("Oranžová: stejná intenzita, méně objemu v hlavní části.");
      units.forEach((u) => {
        if (zatez(u) !== "HIGH") return;
        zkratit(u);
        const txt = (plan.jednotky[u.kod] || {}).oranzova;
        if (txt) vety.push(txt);
        if (priznaky(u, plan).druh === "posilovna") {
          (u.bloky || []).forEach((b) => (b.polozky || []).forEach((p) => {
            if (h(p, "rir") !== null) p.rir += 1;
          }));
          scVety.push("Oranžová: méně sérií a cílový RIR o 1 vyšší.");
        } else {
          sprintVety.push(`${u.kod}: stejná intenzita, méně sérií.`);
        }
      });
    }

    // 6. bez maximální rychlosti
    const duvody = Object.keys(BEZ_MAX_KODY).filter((k) => kody.has(k)).map((k) => BEZ_MAX_KODY[k]);
    if (duvody.length || sp.bez_max_rychlosti) {
      const maxU = units.filter((u) => priznaky(u, plan).max_rychlost);
      if (maxU.length) {
        zmeny.push("bez_max_rychlosti");
        (duvody.length ? duvody : ["SP-bez-max"]).forEach((x) => pravidla.push(x));
        const nove = [];
        units.forEach((u) => {
          if (!priznaky(u, plan).max_rychlost) { nove.push(u); return; }
          const n = ma(plan.jednotky, "TECH-2") ? "TECH-2" : (plan.jednotky[u.kod] || {}).cervena_nahrada;
          if (n) nove.push(jednotkaZKnihovny(n, plan));
        });
        units = nove.length ? nove : [jednotkaZKnihovny("VOLNO", plan)];
        vety.push(`Dnes bez maximální rychlosti (${(duvody.length ? duvody : ["pojistka SP"]).join(", ")}): ` +
                  `${kodyText(maxU)} → ${kodyText(units.filter((u) => u.z_knihovny))}.`);
        sprintVety.push(`Bez maximální rychlosti: ${kodyText(maxU)} měním na technickou jednotku.`);
      }
    }

    if (!zmeny.length) {
      if (sp.barva === "zelena") {
        pravidla.push("SP-zelena");
        vety.unshift("Stav je zelený, trénuj podle plánu.");
      } else if (sp.barva === "oranzova") {
        pravidla.push("SP-oranzova");
        vety.unshift("Oranžová, ale dnešní plán je lehký: beze změny.");
      }
    }
    return finish(units);
  }

  // Hlasy trenérů: fyzio (vždy), sprint a S&C (jen když se jich den týká).
  function hlasy(plan, sp, den, planovano, units, zmeny, sprintVety, scVety, stop) {
    const hl = [];
    const poj = (sp.pojistky || []).join("; ");
    const prev = h(den, "prevence");
    if (stop) {
      hl.push({ role: "fyzio", text: `STOP: ${poj || "zdravotní pojistka"}. Ostatní trénink dnes neřešíme; ` +
                                     `pokud potíže neustupují, lékař.` });
      return hl;
    }
    const f = [poj ? `Pojistky: ${poj}.` : "Bez zdravotních omezení."];
    if (prev) f.push(`Prevence dnes: ${prev} (${nazev(prev, plan)}).`);
    hl.push({ role: "fyzio", text: f.join(" ") });
    const vse = planovano.concat(units);
    if (vse.some((u) => priznaky(u, plan).garant === "sprint")) {
      if (!sprintVety.length) {
        const spU = units.filter((u) => priznaky(u, plan).garant === "sprint");
        sprintVety.push(spU.length ? `Podle plánu: ${kodyText(spU)}.` : "Dnes bez sprintu.");
      }
      hl.push({ role: "sprint", text: sprintVety.join(" ") });
    }
    if (vse.some((u) => priznaky(u, plan).druh === "posilovna")) {
      const cviky = {};
      (plan.cviky || []).forEach((c) => { cviky[c.id] = c; });
      units.forEach((u) => (u.bloky || []).forEach((b) => (b.polozky || []).forEach((p) => {
        if (h(p, "rir") === null) return;
        const n = (cviky[p.cvik] || {}).nazev || p.popis || h(p, "cvik");
        const rozpis = `${pyStr(p.serie)} × ${pyStr(p.opakovani)} @ RIR ${pyStr(p.rir)}`;
        if (ma(p, "kg_navrh")) {
          const starsi = p.e1rm_starsi ? ", starší údaj" : "";
          scVety.push(`${pyStr(n)} ${rozpis}: ${fmtG(p.kg_navrh)} kg (e1RM ${fmtG(p.e1rm)} kg z ${denText(p.e1rm_datum)}${starsi}).`);
        } else if (TRL.sila.bezKg(cviky[p.cvik])) {
          scVety.push(`${pyStr(n)} ${rozpis}: zapiš opakování a RIR.`);
        } else {
          scVety.push(`${pyStr(n)} ${rozpis}: kalibrační série, zapiš kg, opakování a RIR.`);
        }
      })));
      if (!scVety.length) {
        scVety.push(units.some((u) => priznaky(u, plan).druh === "posilovna") ? "Posilovna podle plánu." : "Posilovna dnes odpadá.");
      }
      hl.push({ role: "sc", text: scVety.join(" ") });
    }
    return hl;
  }

  TRL.doporuceni = { doporuc, prohozeniOk, denText, isoTyden, priznaky, doplnitVahy, NERVOVE_TYPY };
})();
