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
    const z = Object.assign({ zacatek: datum }, bolest, { id: bolest.id || TRL.noveId(), upraveno: TRL.casMistne() });
    const den = denTelefonu(datum);
    den.bolest = (den.bolest || []).filter((b) => b.id !== z.id).concat([z]);
    await ulozDny();
    return z;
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

  TRL.dnes = { ulozCheckin, ulozBolest, prijmiProhozeni, prohodPlan, aplikujZmeny, vypocet, garminStary, obnovDoporuceniPlanu };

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
  const TYP_BOLESTI = [["ostra", "ostrá"], ["tupa", "tupá"], ["tah", "tah"], ["doms", "svalovice (DOMS)"]];
  const ZMENY = { snizeny_objem: "snížený objem", bez_max_rychlosti: "bez maximální rychlosti", prohozeni: "prohození",
    nahrazeno: "nahrazeno", stop: "stop" };
  const ROLE = { fyzio: "Fyzioterapeut", sprint: "Trenér sprintu", sc: "Kondiční trenér (S&C)" };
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
    const rozpis = `${p.serie != null ? p.serie + " × " : ""}${esc(p.opakovani != null ? p.opakovani : "")}${p.rir != null ? " @ RIR " + p.rir : ""}`;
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
    ["fyzio", "sprint", "sc"].forEach((r) => dop.hlasy.filter((h) => h.role === r).forEach((h) => {
      por.appendChild(el("div", { class: "hlas" }, `<span class="role r-${r}">${esc(ROLE[r])}</span><span class="grow">${esc(h.text)}</span>`));
    }));
    c.appendChild(por);
    const prvni = dop.doporuceno.find((u) => u.kod !== "VOLNO");
    c.appendChild(el("p", {}, `<a href="#trenink${prvni ? "/" + encodeURIComponent(prvni.kod) : ""}">Zapsat trénink →</a> · <a href="#plan/${esc(datum)}">Rozpis v plánu →</a>`));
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
    bol.appendChild(el("label", { class: "pole" }, 'Místo<input name="b_misto" type="text" placeholder="např. hamstring levý">'));
    bol.appendChild(el("label", { class: "pole" }, "Skóre 0–10<select name=\"b_skore\">" +
      Array.from({ length: 11 }, (_, i) => `<option value="${i}"${i === 3 ? " selected" : ""}>${i}</option>`).join("") + "</select>"));
    bol.appendChild(el("label", { class: "pole" }, "Typ<select name=\"b_typ\">" +
      TYP_BOLESTI.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join("") + "</select>"));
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
      const misto = String(fd.get("b_misto") || "").trim();
      if (misto) await ulozBolest(datum, { misto, skore: Number(fd.get("b_skore")), typ: fd.get("b_typ") });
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
    kartaDoporuceni(root, dop, datum);
    if (maCheckin) kartaCheckin(root, datum, den, false);
  }

  TR.VIEWS.dnes = viewDnes;
  TR.FRESH.add("dnes");
})();
