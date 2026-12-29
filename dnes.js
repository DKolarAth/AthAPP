// Obrazovka Dnes v telefonu: ranní check-in → připravenost a doporučený trénink spočítané přímo v telefonu
// (stejná pravidla jako na PC: logika/sp.js a logika/doporuceni.js).
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const POLE_PROHOZENI = ["jednotky", "prevence", "zatez", "porada"];   // stejně jako app/coach/plan_edit.py

  async function ulozDny() {
    if (!TRL.stav.test) await TRL.db.uloz("telefon_dny", TRL.stav.telDny);
  }
  const denTelefonu = (datum) => (TRL.stav.telDny[datum] = TRL.stav.telDny[datum] || {});

  // Uloží check-in zapsaný v telefonu. Nový dostane id; úprava id ponechá. Vrací uložený záznam.
  async function ulozCheckin(datum, checkin) {
    const z = Object.assign({}, checkin, { id: checkin.id || TRL.noveId(), upraveno: TRL.casMistne() });
    denTelefonu(datum).checkin = z;
    await ulozDny();
    return z;
  }

  // Přidá bolest (místo, skóre 0–10, typ). Vrací uložený záznam.
  async function ulozBolest(datum, bolest) {
    const z = Object.assign(bolest.vysetreni ? {} : { zacatek: datum }, bolest, { id: bolest.id || TRL.noveId(), upraveno: TRL.casMistne() });
    const den = denTelefonu(datum);
    den.bolest = (den.bolest || []).filter((b) => b.id !== z.id).concat([z]);
    await ulozDny();
    return z;
  }

  // Výsledek vyšetření u místa s varováním. Vrací null (uloženo) nebo důvod, proč ne.
  // Číslo bolesti se nedoplňuje, to říká jen sportovec.
  async function ulozVysetreni(datum, misto, strana, vysledek, kdo) {
    const c = TRL.bolest.cekajici(TRL.sloucene(), datum).find((x) => x.misto === misto && x.strana === (strana || null));
    if (!c) return "u tohohle místa žádné vyšetření nečeká";
    if (!["bez", "omezene", "ne"].includes(vysledek) || !["fyzio", "lekar"].includes(kdo)) return "vyber výsledek a kdo tě vyšetřil";
    if (c.kdo === "lekar" && kdo !== "lekar" && vysledek !== "ne") return "trénink tady může povolit jen lékař";
    const z = { misto, vysetreni: vysledek, vysetril: kdo };
    ["strana", "oblast", "vrstva"].forEach((k) => { if (c.posledni[k]) z[k] = c.posledni[k]; });
    if (c.posledni.vyreseno) z.vyreseno = datum;   // nebolelo už před vyšetřením
    await ulozBolest(datum, z);
    return null;
  }

  // Co by zápis bolesti udělal s dneškem; nic neuloží.
  function nahledBolesti(datum, bolest) {
    const days = TRL.sloucene(), den = days[datum] || (days[datum] = { datum });
    den.bolest = (den.bolest || []).concat([Object.assign({ zacatek: datum }, bolest)]);
    const mistem = TRL.bolest.kVyhodnoceni(days, datum).filter(([b]) => b.misto === bolest.misto && (b.strana || null) === (bolest.strana || null));
    const v = mistem.length ? TRL.bolest.vyhodnot(...mistem[mistem.length - 1]) : null;
    if (v) return v;
    const s = TRL.stav.balicek, kody = TRL.sp.compute(datum, days, TRL.sp.garminSRucnimi(days, s.garmin || {}), s.meta || {}, s.sp_config).kody;
    return kody.includes("bolest_riziko") ? { uroven: "pozor", text: "Trénuj, ale dnes bez maximální rychlosti." } : { uroven: "ok", text: "Tenhle zápis trénink nemění." };
  }

  // Prohodí v plánu dva dny (pole jako na PC) a označí je změnou.
  function prohodPlan(plan, a, b, duvod, zapsano) {
    const da = plan && plan.dny && plan.dny[a], db = plan && plan.dny && plan.dny[b];
    if (!da || !db) return;
    POLE_PROHOZENI.forEach((k) => {
      const x = da[k] === undefined ? null : da[k];
      da[k] = db[k] === undefined ? null : db[k];
      db[k] = x;
    });
    [[da, b], [db, a]].forEach(([den, s]) => {
      den.zmena = { typ: "prohozeni", s, duvod, pravidla: ["TRE-06", "TRE-12"], zapsano };
    });
  }

  const jizProhozeno = (plan, a, b) => {
    const z = (((plan || {}).dny || {})[a] || {}).zmena;
    return !!(z && z.typ === "prohozeni" && z.s === b);
  };

  // Sportovec přijal návrh prohození. Vrací [] (hotovo) nebo seznam důvodů, proč ne.
  async function prijmiProhozeni(a, b, duvod) {
    const s = TRL.stav, plan = s.balicek.plan;
    if (s.zmeny.some((z) => (z.a === a && z.b === b) || (z.a === b && z.b === a)) || jizProhozeno(plan, a, b)) {
      return ["už prohozeno"];
    }
    const proti = TRL.doporuceni.prohozeniOk(plan, TRL.sloucene(), a, b);
    if (proti.length) return proti;
    s.zmeny.push({ a, b, duvod: duvod || null, zapsano: TRL.casMistne() });
    prohodPlan(plan, a, b, duvod || null, s.dnes);
    prohodPlan((s.balicek.data || {}).plan, a, b, duvod || null, s.dnes);
    if (!s.test) await TRL.db.uloz("zmeny_planu", s.zmeny);
    return [];
  }

  // Po startu: prohození z telefonu, která PC ještě nezná (nový balíček je ještě neobsahuje), znovu použít.
  function aplikujZmeny() {
    const s = TRL.stav;
    s.zmeny.forEach((z) => {
      if (jizProhozeno(s.balicek.plan, z.a, z.b)) return;
      prohodPlan(s.balicek.plan, z.a, z.b, z.duvod, String(z.zapsano || "").slice(0, 10));
      prohodPlan((s.balicek.data || {}).plan, z.a, z.b, z.duvod, String(z.zapsano || "").slice(0, 10));
    });
  }

  // Připravenost a doporučení pro den – živě z dat v telefonu.
  function vypocet(datum) {
    const b = TRL.stav.balicek;
    const days = TRL.sloucene();
    const garmin = TRL.sp.garminSRucnimi(days, b.garmin || {});
    const sp = TRL.sp.compute(datum, days, garmin, b.meta || {}, b.sp_config);
    const dop = TRL.doporuceni.doporuc(datum, b.plan, sp, days);
    return { sp, dop, den: days[datum] || {} };
  }

  // Plán (plan.js z PC) kreslí u dnešního dne doporučení z balíčku – nahradit ho tím z telefonu,
  // jinak by Plán a Dnes ukazovaly pro stejný den dvě různá doporučení.
  function obnovDoporuceniPlanu() {
    const s = TRL.stav, p = (s.balicek.data || {}).plan;
    if (!p) return null;
    p.doporuceni = vypocet(s.dnes).dop;
    return p.doporuceni;
  }

  // Poslední den s Garmin daty, když je starší než předevčírem ("" = žádná data, null = aktuální).
  function garminStary(garmin, dnes) {
    const dny = Object.keys(garmin || {}).sort();
    if (!dny.length) return "";
    const posledni = dny[dny.length - 1];
    return posledni < TRL.posun(dnes, -2) ? posledni : null;
  }

  TRL.dnes = { ulozCheckin, ulozBolest, ulozVysetreni, nahledBolesti, prijmiProhozeni, prohodPlan, aplikujZmeny, vypocet, garminStary, obnovDoporuceniPlanu };

  // ------------------------------------------------------------------ zobrazení (jen v aplikaci)
  const TR = window.TR;
  if (!TR) return;
  const { el, esc, card, num, STAV } = TR;
  aplikujZmeny();
  obnovDoporuceniPlanu();

  const SKALY = {};
  (((TRL.stav.balicek.plan || {}).skaly || {}).skaly || []).forEach((s) => { SKALY[s.pole] = s; });
  const skala = (pole) => SKALY[pole] || SKALY[pole.replace(/_(rano|16)$/, "")] || null;
  const POLE_15 = [["spanek_kvalita", "Kvalita spánku"], ["unava", "Únava a bolestivost svalů"], ["energie", "Energie"],
    ["chut", "Chuť trénovat"], ["nalada", "Nálada"], ["pracovni_stres_rano", "Pracovní den (odhad ráno)"],
    ["pracovni_stres_16", "Pracovní den (16:00)"]];
  const NEMOC = [["", "zdravý"], ["nad_krkem", "nad krkem (rýma, škrábání v krku)"], ["pod_krkem", "pod krkem (kašel, průdušky, svaly)"], ["horecka", "horečka"]];
  // stejné volby jako ve formuláři na PC (app/coach/web/pc-telo.js)
  const CHARAKTER = [["tupa", "tupá"], ["tah", "tah"], ["ostra", "ostrá, bodavá"], ["kost", "přesně na kosti"], ["brneni", "brnění, necitlivost"], ["doms", "svalovice (DOMS)"]];
  const VZNIK = [["", "nevím"], ["postupne", "postupně"], ["po_zatezi", "den po zátěži"], ["nahle", "najednou při pohybu"], ["lupnuti", "lupnutí nebo rána"], ["uraz", "pád nebo náraz"]];
  const PRIZNAKY = [["otok", "Otok nebo modřina"], ["nedoslapnu", "Nejde na nohu došlápnout"], ["nejde_na_spicku", "Nejde výpon na špičku"], ["slabost", "Slabost v noze, padá špička"],
    ["rozkrok", "Necitlivost v rozkroku, potíže s močením"], ["dusnost", "Dušnost nebo tlak na hrudi"], ["horecka", "Horečka"]];
  const VYSLEDEK = [["bez", "Bez omezení", "Varování končí. Zátěž přidávej postupně."],
    ["omezene", "S omezením", "Zatím bez maximální rychlosti, skoků naplno a treter. Přidávej, jen když to bolí nejvýš 2 z 10 a ráno je klid."],
    ["ne", "Zatím ne", "To místo dál nezatěžuj a netrénuj. Po další kontrole zapiš nový výsledek."]];
  const STRANA = { L: "vlevo", P: "vpravo", obe: "obě strany" };
  const mistoText = (b) => b.misto + (b.strana ? ` ${STRANA[b.strana] || b.strana}` : "");
  const ZMENY = { snizeny_objem: "snížený objem", bez_max_rychlosti: "bez maximální rychlosti", prohozeni: "prohození",
    nahrazeno: "nahrazeno", stop: "stop" };
  const ROLE = { fyzio: "Fyzioterapeut", psycho: "Psycholog", sprint: "Trenér sprintu", sc: "Kondiční trenér (S&C)",
    biomech: "Biomechanik", vyziva: "Nutriční terapeut" };
  const cislo = (t) => { const v = parseFloat(String(t).replace(",", ".")); return isNaN(v) ? null : v; };
  const nazevJ = (kod) => ((TRL.stav.balicek.plan.jednotky || {})[kod] || {}).nazev || kod;

  // --- výsledek: semafor ---
  function kartaStav(root, sp, den) {
    const st = STAV[sp.barva] || STAV.nevim;
    const c = card(root, "c12 hero");
    const l = el("div");
    l.appendChild(el("div", { class: "lbl" }, "Skóre připravenosti"));
    l.appendChild(el("div", { class: "big" }, sp.skore === null ? "–" : String(sp.skore)));
    l.appendChild(el("div", { style: "margin-top:10px" },
      `<span class="pill"><span class="dot" style="background:${st.color}"></span>${st.ico} ${esc(st.label)}</span>`));
    l.appendChild(el("p", { class: "muted", style: "margin-top:10px" }, esc(st.text)));
    const parts = el("div", { class: "parts" });
    sp.slozky.forEach(([k, v]) => parts.appendChild(el("span", {}, `${esc(k)} +${v}`)));
    if (!sp.slozky.length && sp.barva !== "nevim") parts.appendChild(el("span", {}, "žádné nepříznivé signály"));
    l.appendChild(parts);
    if (sp.pojistky.length) l.appendChild(el("ul", {}, sp.pojistky.map((p) => `<li>${esc(p)}</li>`).join("")));
    c.appendChild(l);
    const ch = (den.checkin || {}).chut;
    if (ch !== undefined && ch !== null) {
      c.appendChild(el("p", { class: "lbl", style: "font-size:12.5px" }, `Chuť trénovat ${esc(ch)}/5 – samostatná stopa, do skóre nevstupuje.`));
    }
  }

  // --- doporučený trénink s vahami ---
  function rozpisPolozky(p) {
    const rozpis = `${p.serie != null ? esc(p.serie) + " × " : ""}${esc(p.opakovani != null ? p.opakovani : "")}${p.rir != null ? " @ RIR " + esc(p.rir) : ""}`;
    const nazev = esc(((TRL.stav.balicek.plan.cviky || []).find((c) => c.id === p.cvik) || {}).nazev || p.popis || p.cvik || "");
    if (p.kg_navrh != null) {
      const nabeh = (p.nabeh || []).map((n) => `${num(n.kg)} kg × ${esc(n.opakovani)}`).join(", ");
      return `<li><b>${nazev}</b> ${rozpis}: <b>${num(p.kg_navrh)} kg</b>` +
        `<span class="muted"> (e1RM ${num(p.e1rm)} kg${p.e1rm_starsi ? ", starší údaj" : ""})</span>` +
        (nabeh ? `<br><span class="muted">náběh: ${nabeh}</span>` : "") + "</li>";
    }
    if (p.kalibrace) return `<li><b>${nazev}</b> ${rozpis}: <span class="muted">${esc(p.kalibrace)}</span></li>`;
    return "";
  }

  function kartaDoporuceni(root, dop, datum) {
    const st = STAV[dop.barva] || STAV.nevim;
    const c = card(root, "c12 doporuceni");
    c.appendChild(el("div", { class: "hd" }, `<h2>Doporučený trénink</h2><span class="pill"><span class="dot" style="background:${st.color}"></span>${st.ico} ${esc(st.label)}</span>`));
    if (!dop.planovano.length) {
      c.appendChild(el("p", { class: "muted" }, esc(dop.vysvetleni || "Na dnešek není rozepsaný plán.")));
      return;
    }
    const kody = (us) => us.map((u) => `<b>${esc(u.kod)}</b> ${esc(nazevJ(u.kod))}`).join(" + ") || "volno";
    c.appendChild(el("div", { class: "co" }, dop.zmeny.length
      ? `<span class="puvodni"><s>${dop.planovano.map((u) => esc(u.kod)).join(" + ")}</s></span> → ${kody(dop.doporuceno)}`
      : `Podle plánu: ${kody(dop.doporuceno)}`));
    if (dop.vysvetleni) c.appendChild(el("p", {}, esc(dop.vysvetleni)));
    const vahy = dop.doporuceno.map((u) => (u.bloky || []).map((b) => (b.polozky || []).map(rozpisPolozky).join("")).join("")).join("");
    if (vahy) c.appendChild(el("ul", { class: "vahy" }, vahy));
    if (dop.prohodit_s) {
      const box = el("div", { class: "navrh" }, `Navrhuji prohodit s <b>${esc(TRL.doporuceni.denText(dop.prohodit_s))}</b>. `);
      const tl = el("button", { class: "tlacitko", type: "button" }, `Prohodit s ${esc(TRL.doporuceni.denText(dop.prohodit_s))}`);
      tl.addEventListener("click", async () => {
        const proti = await prijmiProhozeni(datum, dop.prohodit_s, `připravenost ${dop.barva}`);
        obnovDoporuceniPlanu();
        if (proti.length) TRL.oznam("Prohození nejde: " + proti.join("; "), true);
        else TRL.oznam(`Prohozeno: ${TRL.doporuceni.denText(datum)} ↔ ${TRL.doporuceni.denText(dop.prohodit_s)}. Do PC se dostane exportem.`);
        TR.go("dnes");
      });
      box.appendChild(tl);
      c.appendChild(box);
    }
    const chips = el("div", { class: "pravidla" });
    dop.zmeny.forEach((z) => chips.appendChild(el("span", { class: "chip zm" }, esc(ZMENY[z] || z))));
    dop.pravidla.forEach((p) => chips.appendChild(el("a", { class: "chip", href: "#pravidla/" + encodeURIComponent(p) }, esc(p))));
    c.appendChild(chips);
    if (dop.alternativa) c.appendChild(el("p", { class: "muted" }, `Alternativa: <b>${esc(dop.alternativa.kod)}</b> ${esc(dop.alternativa.nazev || "")}`));
    if (dop.prevence) c.appendChild(el("p", { class: "muted" }, `Prevence dnes: <b>${esc(dop.prevence)}</b> ${esc(nazevJ(dop.prevence))}`));
    const por = el("div", { class: "porada" });
    por.appendChild(el("div", { class: "lbl" }, "Porada trenérů"));
    Object.keys(ROLE).forEach((r) => dop.hlasy.filter((h) => h.role === r).forEach((h) => {
      por.appendChild(el("div", { class: "hlas" }, `<span class="role r-${r}">${esc(ROLE[r])}</span><span class="grow">${esc(h.text)}</span>`));
    }));
    c.appendChild(por);
    const prvni = dop.doporuceno.find((u) => u.kod !== "VOLNO");
    c.appendChild(el("p", {}, `<a href="#trenink${prvni ? "/" + encodeURIComponent(prvni.kod) : ""}">Zapsat trénink →</a> · <a href="#plan/${esc(datum)}">Rozpis v plánu →</a>`));
  }

  // --- varování do vyšetření: skončí, až se zapíše jeho výsledek ---
  function kartaVysetreni(root, datum) {
    TRL.bolest.cekajici(TRL.sloucene(), datum).forEach((m, i) => {
      const c = card(root, "c12 upozorneni-karta vysetreni");
      c.appendChild(el("h2", {}, esc(mistoText(m).replace(/^./, (x) => x.toUpperCase()))));
      c.appendChild(el("p", {}, esc(m.drzi ? m.drzi.text : "Po vyšetření s omezením: bez maximální rychlosti, skoků naplno a treter.")));
      const det = el("details"), f = el("form", { class: "formular", novalidate: "" }), zprava = el("p", { class: "zprava", role: "status" }), popis = el("p", { class: "muted" });
      det.appendChild(el("summary", { class: "tlacitko vedlejsi" }, m.drzi ? "Vyšetřeno" : "Nový výsledek vyšetření"));
      if (m.kdo === "lekar") f.appendChild(el("p", { class: "muted" }, "Trénink tady může povolit jen lékař."));
      const vyber = (jm, nadpis, l) => { const w = el("label", { class: "pole" }, `${nadpis}<select name="${jm}" id="vy-${jm}-${i}"><option value="">vyber</option>${l.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join("")}</select>`); f.appendChild(w); return w.querySelector("select"); };
      const kdo = vyber("kdo", "Kdo tě vyšetřil", [["fyzio", "fyzioterapeut"], ["lekar", "lékař"]]), co = vyber("co", "Co z toho plyne pro trénink", VYSLEDEK);
      co.addEventListener("change", () => { popis.textContent = (VYSLEDEK.find((x) => x[0] === co.value) || [])[2] || ""; });
      f.appendChild(popis); f.appendChild(el("button", { class: "tlacitko", type: "submit" }, "Uložit výsledek")); f.appendChild(zprava);
      const odeslat = TRL.jednou(async () => {
        const chyba = await ulozVysetreni(datum, m.misto, m.strana, co.value, kdo.value);
        if (chyba) { zprava.textContent = `Neuloženo: ${chyba}.`; return; }
        obnovDoporuceniPlanu();
        TRL.upozorneniExport();
        TR.go("dnes");
      });
      f.addEventListener("submit", (e) => { e.preventDefault(); odeslat(); });
      det.appendChild(f);
      c.appendChild(det);
    });
  }

  // --- formulář check-inu ---
  function volba15(pole, label, hodnota) {
    const s = skala(pole) || { stupne: {} };
    const w = el("fieldset", { class: "volba" });
    w.appendChild(el("legend", {}, esc(label) + (s.smer === "vyssi_horsi" ? ' <span class="muted">(vyšší = horší)</span>' : "")));
    const r = el("div", { class: "stupne" });
    [1, 2, 3, 4, 5].forEach((i) => {
      const id = `ci-${pole}-${i}`;
      r.appendChild(el("input", Object.assign({ type: "radio", name: pole, id, value: String(i) }, hodnota === i ? { checked: "" } : {})));
      r.appendChild(el("label", { for: id }, `<b>${i}</b><span>${esc((s.stupne || {})[i] || "")}</span>`));
    });
    w.appendChild(r);
    return w;
  }

  function kartaCheckin(root, datum, den, otevrena) {
    const ci = den.checkin || {};
    const c = card(root, "c12 checkin-form");
    const det = el("details", otevrena ? { open: "" } : {});
    det.appendChild(el("summary", {}, `<h2>${ci.id || ci.spanek_h != null ? "Upravit ranní check-in" : "Ranní check-in"}</h2>`));
    if (!ci.id && Object.keys(ci).length) {
      det.appendChild(el("p", { class: "muted" }, "Check-in pro dnešek už je z PC. Když ho tady upravíš, při importu na PC se uloží jako konflikt k ručnímu rozhodnutí."));
    }
    const f = el("form", { class: "formular", novalidate: "" });
    f.appendChild(el("label", { class: "pole" }, `Spánek (hodiny)<input name="spanek_h" type="text" inputmode="decimal" autocomplete="off" value="${ci.spanek_h != null ? esc(String(ci.spanek_h).replace(".", ",")) : ""}" placeholder="např. 7,5">`));
    POLE_15.forEach(([p, l]) => f.appendChild(volba15(p, l, ci[p])));
    f.appendChild(el("label", { class: "pole" }, "Nemoc<select name=\"nemoc\">" +
      NEMOC.map(([k, t]) => `<option value="${k}"${(ci.nemoc || "") === k ? " selected" : ""}>${esc(t)}</option>`).join("") + "</select>"));
    const g = garminStary(TRL.stav.balicek.garmin, datum);
    const hrv = el("details", g !== null || ci.hrv_ms != null || ci.klidovy_tep != null ? { open: "" } : {});
    hrv.appendChild(el("summary", {}, "Ruční HRV a klidový tep (když Garmin chybí)"));
    hrv.appendChild(el("label", { class: "pole" }, `HRV v noci (ms)<input name="hrv_ms" type="text" inputmode="decimal" value="${ci.hrv_ms != null ? esc(ci.hrv_ms) : ""}">`));
    hrv.appendChild(el("label", { class: "pole" }, `Klidový tep (tepů/min)<input name="klidovy_tep" type="text" inputmode="numeric" value="${ci.klidovy_tep != null ? esc(ci.klidovy_tep) : ""}">`));
    f.appendChild(hrv);
    const bol = el("details");
    bol.appendChild(el("summary", {}, "Bolest nebo potíž"));
    const znama = TRL.bolest.otevrena(TRL.sloucene(), datum);   // u známého místa stačí číslo a zápis se s ním spojí
    if (znama.length) bol.appendChild(el("label", { class: "pole" }, "Které místo<select name=\"b_znama\"><option value=\"\">jiné místo</option>" +
      znama.map((b, i) => `<option value="${i}">${esc(mistoText(b))}</option>`).join("") + "</select>"));
    const jine = el("label", { class: "pole" }, 'Místo<input name="b_misto" type="text" placeholder="např. sval nebo kloub a strana">');
    bol.appendChild(jine);
    bol.appendChild(el("label", { class: "pole" }, "Skóre 0–10<select name=\"b_skore\">" +
      Array.from({ length: 11 }, (_, i) => `<option value="${i}"${i === 3 ? " selected" : ""}>${i}</option>`).join("") + "</select>"));
    const moznosti = (l) => l.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join("");
    bol.appendChild(el("label", { class: "pole" }, `Jaká je to bolest<select name="b_charakter">${moznosti([["", "nevím"]].concat(CHARAKTER))}</select>`));
    bol.appendChild(el("label", { class: "pole" }, `Jak to začalo<select name="b_vznik">${moznosti(VZNIK)}</select>`));
    const kdy = el("label", { class: "pole", hidden: "" }, `Kdy to luplo<input name="b_kdy" type="date" value="${datum}" max="${datum}" min="${TRL.posun(datum, -10)}">`);
    bol.appendChild(kdy);
    bol.appendChild(el("fieldset", { class: "volba priznaky" }, "<legend>Je tam i něco z tohohle?</legend>" + [["meni_chuzi", "Mění mi krok"]].concat(PRIZNAKY)
      .map(([k, t]) => `<label><input type="checkbox" name="b_priznaky" value="${k}"><span>${esc(t)}</span></label>`).join("")));
    const dnesek = el("p", { class: "dnesek", role: "status" });
    bol.appendChild(dnesek);
    // zápis bolesti z formuláře, nebo null, když není vybrané místo
    const bolestZFormulare = () => {
      const fd = new FormData(f), z0 = fd.get("b_znama") ? znama[Number(fd.get("b_znama"))] : null;
      const misto = z0 ? z0.misto : String(fd.get("b_misto") || "").trim();
      if (!misto) return null;
      const z = { misto, skore: Number(fd.get("b_skore")) }, ch = fd.get("b_charakter"), pr = fd.getAll("b_priznaky");
      if (z0) ["strana", "oblast", "vrstva"].forEach((k) => { if (z0[k]) z[k] = z0[k]; });
      if (["ostra", "tupa", "tah", "doms"].includes(ch)) z.typ = ch;
      if (ch && ch !== "doms") z.charakter = ch;
      if (fd.get("b_vznik")) z.vznik = fd.get("b_vznik");
      if (z.vznik === "lupnuti" && fd.get("b_kdy") && fd.get("b_kdy") <= datum) z.zacatek = fd.get("b_kdy");
      if (pr.includes("meni_chuzi")) z.pohyb = ["meni_chuzi"];
      if (pr.some((x) => x !== "meni_chuzi")) z.priznaky = pr.filter((x) => x !== "meni_chuzi");
      return z;
    };
    bol.addEventListener("input", () => {
      const b = bolestZFormulare(), n = b && nahledBolesti(datum, b);
      jine.hidden = !!new FormData(f).get("b_znama");
      kdy.hidden = f.elements.b_vznik.value !== "lupnuti";
      dnesek.className = `dnesek${n ? ` d-${n.uroven}` : ""}`;
      dnesek.innerHTML = n ? `<b>Pro dnešek:</b> ${esc(n.text)}` : "";
    });
    f.appendChild(bol);
    const zprava = el("p", { class: "zprava", role: "status" });
    f.appendChild(el("button", { class: "tlacitko", type: "submit" }, "Uložit check-in"));
    f.appendChild(zprava);
    const odeslat = TRL.jednou(async () => {
      const fd = new FormData(f);
      const z = ci.id ? { id: ci.id } : {};
      const chyby = [];
      const sp = cislo(fd.get("spanek_h"));
      if (fd.get("spanek_h") && (sp === null || sp < 0 || sp > 24)) chyby.push("spánek 0–24 h");
      else if (sp !== null) z.spanek_h = sp;
      POLE_15.forEach(([p]) => { if (fd.get(p)) z[p] = Number(fd.get(p)); });
      if (fd.get("nemoc")) z.nemoc = fd.get("nemoc");
      const h = cislo(fd.get("hrv_ms")), t = cislo(fd.get("klidovy_tep"));
      if (fd.get("hrv_ms") && (h === null || h < 5 || h > 300)) chyby.push("HRV 5–300 ms"); else if (h !== null) z.hrv_ms = h;
      if (fd.get("klidovy_tep") && (t === null || t < 25 || t > 120)) chyby.push("tep 25–120"); else if (t !== null) z.klidovy_tep = t;
      if (chyby.length) { zprava.textContent = "Zkontroluj: " + chyby.join(", ") + "."; return; }
      const ted = new Date();
      z.cas = `${String(ted.getHours()).padStart(2, "0")}:${String(ted.getMinutes()).padStart(2, "0")}`;
      await ulozCheckin(datum, z);
      const bolest = bolestZFormulare();
      if (bolest) await ulozBolest(datum, bolest);
      obnovDoporuceniPlanu();
      TRL.upozorneniExport();
      TR.go("dnes");
      window.scrollTo(0, 0);
    });
    f.addEventListener("submit", (e) => { e.preventDefault(); odeslat(); });
    det.appendChild(f);
    c.appendChild(det);
  }

  function viewDnes(root) {
    const datum = TRL.stav.dnes;
    const { sp, dop, den } = vypocet(datum);
    if ((TRL.stav.balicek.data || {}).plan) TRL.stav.balicek.data.plan.doporuceni = dop;
    const g = garminStary(TRL.stav.balicek.garmin, datum);
    if (g !== null) {
      const c = card(root, "c12 upozorneni-karta");
      c.appendChild(el("p", {}, g ? `Garmin data jsou naposledy z ${esc(TR.fmtDY(g))}. Zapiš HRV a klidový tep ručně v check-inu.`
        : "Bez Garmin dat. HRV a klidový tep můžeš zapsat ručně v check-inu."));
    }
    const maCheckin = !!den.checkin && Object.keys(den.checkin).length > 0;
    if (!maCheckin) kartaCheckin(root, datum, den, true);
    kartaStav(root, sp, den);
    kartaVysetreni(root, datum);
    kartaDoporuceni(root, dop, datum);
    if (maCheckin) kartaCheckin(root, datum, den, false);
  }

  TR.VIEWS.dnes = viewDnes;
  TR.FRESH.add("dnes");
})();
