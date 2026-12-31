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
    return { sp, dop, den: days[datum] || {}, hodinky: garmin[datum] };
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

  // Cílové časy počítá PC jen do dat pro zobrazení; Dnes a Zápis čtou plán, proto se sem přenesou.
  function doplnCile() {
    const { plan: a, data } = TRL.stav.balicek, z = ((data || {}).plan || {}).dny || {};
    Object.entries((a || {}).dny || {}).forEach(([d, den]) => (den.jednotky || []).forEach((u, i) => (u.bloky || []).forEach((b, j) => (b.polozky || []).forEach((p, l) => {
      const v = ((z[d] || {}).jednotky || [])[i], q = v && v.kod === u.kod ? (((v.bloky || [])[j] || {}).polozky || [])[l] : null;
      if (q && q.cvik === p.cvik && q.vzdalenost_m === p.vzdalenost_m) ["cil_cas", "cil_od", "cil_do"].forEach((k) => { if (q[k] != null) p[k] = q[k]; });
    }))));
  }

  TRL.dnes = { doplnCile, ulozCheckin, ulozBolest, ulozVysetreni, nahledBolesti, prijmiProhozeni, prohodPlan, aplikujZmeny, vypocet, garminStary, obnovDoporuceniPlanu };

  // ------------------------------------------------------------------ zobrazení (jen v aplikaci)
  const TR = window.TR;
  if (!TR) return;
  const { el, esc, card, num, fmtD, hooks } = TR, { cisti, male, platiDokud } = TR.plan;
  doplnCile();                                           // před prohozením dnů, dokud si oba plány odpovídají
  aplikujZmeny();
  obnovDoporuceniPlanu();
  hooks.denik = () => TRL.sloucene();                                                     // Týden a rozpis dne ukazují i zápisy z telefonu
  hooks.boli = () => TRL.bolest.otevrena(TRL.sloucene(), TRL.stav.dnes).length > 0;       // varování u cviků jen po nahlášené bolesti

  const SKALY = {};
  (((TRL.stav.balicek.plan || {}).skaly || {}).skaly || []).forEach((s) => { SKALY[s.pole] = s; });
  const skala = (pole) => SKALY[pole] || SKALY[pole.replace(/_(rano|16)$/, "")] || null;
  const POLE_15 = [["spanek_kvalita", "Kvalita spánku"], ["unava", "Únava"], ["energie", "Energie"],
    ["chut", "Chuť trénovat"], ["nalada", "Nálada"], ["pracovni_stres_rano", "Pracovní den, odhad ráno"],
    ["pracovni_stres_16", "Pracovní den odpoledne"]];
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
  // připravenost slovy: skóre je jen součet nepříznivých signálů, takže se číslo neukazuje
  const SLOVY = { zelena: ["✓", "Připravenost je v pořádku", "Trénuj podle plánu."], oranzova: ["!", "Dnes uber", "Intenzita zůstává, objem je menší."],
    cervena: ["✕", "Dnes jen lehce", "Místo těžkého tréninku přijde lehký."], nevim: ["?", "Připravenost zatím nevím", "Ještě řekni, jak se cítíš."] };
  const jeN = (v) => v !== null && v !== undefined;
  const cislo = (t) => { const v = parseFloat(String(t).replace(",", ".")); return isNaN(v) ? null : v; };
  const plan = () => TRL.stav.balicek.plan || {};
  const nazevJ = (kod) => ((plan().jednotky || {})[kod] || {}).nazev || kod;
  const nazevCviku = (p) => ((plan().cviky || []).find((c) => c.id === p.cvik) || {}).nazev || p.popis || p.cvik || "";
  const tl = (cls, text, klik) => { const b = el("button", { type: "button", class: cls }, esc(text)); b.addEventListener("click", klik); return b; };
  const odkazTl = (cls, text, href) => el("a", { class: cls, href }, esc(text));

  // --- co se dnes už dělalo a co zbývá ---
  const nazevZapisu = (t) => (t.jednotka_kod ? nazevJ(t.jednotka_kod) : (TR.TYP[t.typ] || t.typ));
  function stavDne(dop, den) {
    const bylo = den.treninky || [], us = (dop.doporuceno || []).filter((u) => u.kod !== "VOLNO");
    const hotova = (u) => bylo.some((t) => (t.jednotka_kod ? t.jednotka_kod === u.kod : t.typ === TRL.trenink.typTreninku(u, plan())));
    return { bylo, zbyva: us.filter((u) => !hotova(u)) };
  }

  // --- trénink: části s dávkou, hlavní část po cvicích ---
  function davka(p) {
    const n = (x) => `<span class="cis">${x}</span>`, kolik = [jeN(p.serie) && !(p.serie === 1 && (typeof p.opakovani === "string" || jeN(p.vzdalenost_m))) ? p.serie : null, p.opakovani, jeN(p.vzdalenost_m) ? `${p.vzdalenost_m} m` : null].filter(jeN).map(esc).join(" × ");
    let h = n(kolik);
    if (jeN(p.kg_navrh)) h += `, ${n(`${num(p.kg_navrh)} kg`)}`;
    const cil = TRL.trenink.cilCasu(p);
    if (cil) h += ` za ${n(esc(cil))}`;
    if (p.pauza && /^\d/.test(p.pauza)) h += `<br>pauza ${esc(p.pauza)}`;
    return h;
  }
  function castiTreninku(u) {
    const bloky = u.bloky || [], start = (b) => ((b.polozky || []).find((p) => jeN(p.od_min)) || {}).od_min, out = [];
    let vic = 0, hlavnich = 0;
    bloky.forEach((b, i) => {
      const dal = i + 1 < bloky.length ? start(bloky[i + 1]) : u.delka_min, od = start(b), min = jeN(od) && dal > od ? dal - od : null;
      const vNazvu = /\(([^()]*\bmin)\)/.exec(b.nazev || ""), nazev = String(b.nazev || "").replace(/\s*\([^()]*\)/g, "").replace(/\s+W\d+$/, "");
      if (!b.hlavni) {
        out.push([nazev, min ? `<span class="cis">${min}</span> min` : vNazvu ? esc(vNazvu[1]) : `${(b.polozky || []).length}×`]);
        return;
      }
      (b.polozky || []).forEach((p) => { if (hlavnich < 4) { hlavnich++; out.push([nazevCviku(p), davka(p)]); } else vic++; });
    });
    return { casti: out, vic };
  }

  function kartaTrenink(root, dop, den, datum, maCheckin) {
    const c = card(root, "c12 doporuceni"), { bylo, zbyva } = stavDne(dop, den), k = TRL.stav.koncept, aktivni = TRL.trenink.konceptAktivni(k, datum);
    c.dataset.kody = (dop.doporuceno || []).filter((u) => u.kod !== "VOLNO").map((u) => u.kod).join(" ");
    const kodu = (us) => (us || []).filter((u) => u.kod !== "VOLNO").map((u) => u.kod).join(" ");
    bylo.forEach((t) => c.appendChild(el("p", { class: "hotovo-dnes" }, `<b>${esc(nazevZapisu(t))}</b><span>${[t.delka_min ? `${esc(t.delka_min)} min` : "", jeN(t.srpe) ? `náročnost ${esc(t.srpe)} z 10` : ""].filter(Boolean).join(", ") || "zapsáno"}</span>`)));
    if (!dop.planovano.length) {
      if (!bylo.length) c.appendChild(el("p", {}, esc(cisti(dop.vysvetleni) || "Na dnešek není rozepsaný plán.")));
    } else if (zbyva.length || !bylo.length) {
      if (dop.zmeny.length) {
        const jinak = kodu(dop.planovano) !== kodu(dop.doporuceno);
        c.appendChild(el("p", { class: "zmena" }, `${jinak ? `Místo <s>${dop.planovano.filter((u) => u.kod !== "VOLNO").map((u) => esc(nazevJ(u.kod))).join(", ")}</s>. ` : ""}${esc(cisti(dop.vysvetleni))} ${esc(platiDokud(dop))}`));
      }
      if (!zbyva.length) c.appendChild(el("p", {}, "Procházka nebo lehký pohyb podle chuti."));
      zbyva.forEach((u) => {
        const { casti, vic } = castiTreninku(u);
        if (zbyva.length > 1) c.appendChild(el("h2", {}, esc(nazevJ(u.kod))));
        if (u.cil) c.appendChild(el("p", { class: "muted" }, esc(TR.plan.cilJ(u))));
        else if (!casti.length && (plan().jednotky[u.kod] || {}).popis) c.appendChild(el("p", { class: "muted" }, esc(cisti(plan().jednotky[u.kod].popis))));
        if (casti.length) c.appendChild(el("ul", { class: "casti" }, casti.map(([a, b]) => `<li><b>${esc(a)}</b><span>${b}</span></li>`).join("") +
          (vic ? `<li><b>${vic === 1 ? "A ještě jeden cvik" : vic < 5 ? `A další ${vic} cviky` : `A dalších ${vic} cviků`}</b><span></span></li>` : "")));
      });
    }
    if (dop.prohodit_s && !bylo.length) {
      const s = TRL.doporuceni.denText(dop.prohodit_s), box = el("div", { class: "radka navrh" }, `<p>Dnešek je lepší prohodit s ${esc(s)}.</p>`);
      box.appendChild(tl("tlacitko vedlejsi", "Prohodit", async () => {
        const proti = await prijmiProhozeni(datum, dop.prohodit_s, `připravenost ${dop.barva}`);
        obnovDoporuceniPlanu();
        TRL.oznam(proti.length ? "Prohození nejde: " + proti.map(cisti).join("; ") : `Prohozeno s ${s}. Do počítače se to dostane exportem.`, proti.length > 0);
        TR.go("dnes");
      }));
      c.appendChild(box);
    }
    const hl = maCheckin || aktivni ? "tlacitko siroke" : "tlacitko siroke vedlejsi";      // dokud chybí check-in, je hlavní krok on
    if (aktivni) c.appendChild(odkazTl(hl, "Pokračovat v zápisu", "#trenink"));
    else if (zbyva.length) c.appendChild(odkazTl(hl, "Začít trénink", "#trenink/" + encodeURIComponent(zbyva[0].kod)));
    else c.appendChild(odkazTl("tlacitko siroke vedlejsi", bylo.length ? "Přidat další trénink" : "Zapsat něco jiného", "#trenink"));
    if (dop.planovano.length && (zbyva.length || dop.zmeny.length)) c.appendChild(odkazTl("odkaz-tl", "Celý rozpis", "#plan/" + datum));
    if (dop.prevence && zbyva.length) c.appendChild(el("p", { class: "muted" }, `K tomu ${esc(male(nazevJ(dop.prevence)))}.`));
    if (dop.alternativa && zbyva.length) c.appendChild(el("p", { class: "muted" }, `Náhradou může být ${esc(male(nazevJ(dop.alternativa.kod)))}.`));
  }

  // --- připravenost slovy, důvody pod ní ---
  function kartaPripravenost(root, sp, den, hodinky, stare) {
    const c = card(root, "c12 stav"), ci = den.checkin || {}, vyplneno = jeN(ci.unava) && jeN(ci.energie), [ico, nadpis, veta] = SLOVY[sp.barva] || SLOVY.nevim;
    c.appendChild(el("div", { class: "stav-hlava" }, `<span class="znak z-${esc(sp.barva)}" aria-hidden="true">${ico}</span><div><h2>${esc(nadpis)}</h2><p>${esc(sp.barva === "nevim" && vyplneno ? (jeN(ci.spanek_h ?? (hodinky || {}).spanek_h) ? "Na odhad je zatím málo dat." : "Chybí spánek. Doplň ho v check-inu.") : veta)}</p></div>`));
    const g = hodinky || {}, v = [["Spánek", ci.spanek_h ?? g.spanek_h, " h"], ["HRV", g.hrv_noc ?? ci.hrv_ms, " ms"], ["Klidový tep", g.klidovy_tep ?? ci.klidovy_tep, ""]].filter((x) => jeN(x[1]));
    if (v.length) c.appendChild(el("dl", { class: "trojice" }, v.map(([a, b, j]) => `<div><dt>${a}</dt><dd>${num(b)}${j}</dd></div>`).join("")));
    const sig = sp.barva === "nevim" ? [] : (sp.slozky || []).map(([k]) => (k === "Garmin" ? "HRV nebo klidový tep mimo tvoje obvyklé rozmezí" : cisti(k))).concat((sp.pojistky || []).map((x) => cisti(x).replace(/\bLOW den\b/, "lehký den")));
    if (sig.length) c.appendChild(el("ul", { class: "signaly" }, sig.map((x) => `<li>${esc(x.replace(/^./, (z) => z.toUpperCase()))}</li>`).join("")));
    if (stare !== null) c.appendChild(el("p", { class: "muted" }, stare ? `Hodinky mají data naposledy z ${esc(fmtD(stare).replace(/\.$/, ""))}. HRV a tep můžeš napsat v check-inu.` : "Z hodinek tu nic není. HRV a tep můžeš napsat v check-inu."));
    if (Object.keys(ci).length) c.appendChild(odkazTl("odkaz-tl", "Upravit check-in", "#checkin"));
  }

  // --- varování do vyšetření: skončí, až se zapíše jeho výsledek ---
  function kartaVysetreni(root, datum) {
    TRL.bolest.cekajici(TRL.sloucene(), datum).forEach((m, i) => {
      const c = card(root, "c12 upozorneni-karta vysetreni");
      c.appendChild(el("h2", {}, esc(mistoText(m).replace(/^./, (x) => x.toUpperCase()))));
      c.appendChild(el("p", {}, esc(m.drzi ? cisti(m.drzi.text) : "Po vyšetření s omezením: bez maximální rychlosti, skoků naplno a treter.")));
      const det = el("details"), f = el("form", { class: "formular", novalidate: "" }), zprava = el("p", { class: "zprava", role: "status" }), popis = el("p", { class: "muted" });
      det.appendChild(el("summary", { class: "tlacitko vedlejsi" }, m.drzi ? "Vyšetřeno" : "Nový výsledek vyšetření"));
      if (m.kdo === "lekar") f.appendChild(el("p", { class: "muted" }, "Trénink tady může povolit jen lékař."));
      const vyber = (jm, nadpis, l) => { const w = el("label", { class: "pole" }, `${nadpis}<select name="${jm}" id="vy-${jm}-${i}"><option value="">vyber</option>${l.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join("")}</select>`); f.appendChild(w); return w.querySelector("select"); };
      const kdo = vyber("kdo", "Kdo tě vyšetřil", [["fyzio", "fyzioterapeut"], ["lekar", "lékař"]]), co = vyber("co", "Co z toho plyne pro trénink", VYSLEDEK);
      co.addEventListener("change", () => { popis.textContent = (VYSLEDEK.find((x) => x[0] === co.value) || [])[2] || ""; });
      f.appendChild(popis); f.appendChild(el("button", { class: "tlacitko siroke", type: "submit" }, "Uložit výsledek")); f.appendChild(zprava);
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

  // --- ranní check-in: vlastní obrazovka, význam čísla se ukáže u vybraného ---
  function volba15(pole, label, hodnota) {
    const st = (skala(pole) || {}).stupne || {}, w = el("fieldset", { class: "volba" }), kraj = (i) => String(st[i] || "").split(",")[0];
    w.appendChild(el("legend", {}, esc(label)));
    const vyz = el("p", { class: "vyznam", "aria-live": "polite" }), r = el("div", { class: "stupne" });
    const ukaz = (i) => { vyz.textContent = i ? st[i] || "" : kraj(1) ? `1 ${kraj(1)}, 5 ${kraj(5)}` : ""; vyz.classList.toggle("vybrano", !!i); };
    [1, 2, 3, 4, 5].forEach((i) => {
      const id = `ci-${pole}-${i}`, vstup = el("input", Object.assign({ type: "radio", name: pole, id, value: String(i), "aria-label": `${i}, ${st[i] || ""}` }, hodnota === i ? { checked: "" } : {}));
      vstup.addEventListener("change", () => ukaz(i));
      r.appendChild(vstup);
      r.appendChild(el("label", { for: id }, String(i)));
    });
    ukaz(hodnota);
    w.appendChild(vyz);
    w.appendChild(r);
    return w;
  }

  function viewCheckin(root) {
    // rozepsaný check-in přežije odskok na jinou obrazovku (třeba zapsat bolest)
    const datum = TRL.stav.dnes, { den } = vypocet(datum), ulozeny = den.checkin || {}, roz = TRL.stav.checkinRozepsany, ci = Object.assign({}, ulozeny, roz && roz.datum === datum ? roz.v : {}), g = (TRL.stav.balicek.garmin || {})[datum] || {}, c = card(root, "c12 checkin-form");
    const zna = [jeN(g.spanek_h) && "spánek", jeN(g.hrv_noc) && "HRV", jeN(g.klidovy_tep) && "tep"].filter(Boolean);
    hooks.hlava(new Date().getHours() < 11 ? "Dobré ráno" : "Jak se dnes cítíš", zna.length ? `Z hodinek už mám: ${zna.join(", ")}` : TRL.denSlovy(datum));
    if (!ulozeny.id && Object.keys(ulozeny).length) c.appendChild(el("p", { class: "muted" }, "Dnešní check-in už je z počítače. Změna odsud ho tam sama nepřepíše, uloží se vedle a rozhodneš, který platí."));
    const f = el("form", { class: "formular", novalidate: "" });
    f.addEventListener("input", () => {
      const v = Object.fromEntries(new FormData(f));
      POLE_15.forEach(([p]) => { if (p in v) v[p] = Number(v[p]); });
      TRL.stav.checkinRozepsany = { datum, v };
    });
    const desetinne = (v) => (jeN(v) ? esc(String(v).replace(".", ",")) : "");
    POLE_15.forEach(([p, l]) => f.appendChild(volba15(p, l, ci[p])));
    f.appendChild(el("label", { class: "pole" }, `Spánek v hodinách<input name="spanek_h" type="text" inputmode="decimal" autocomplete="off" value="${desetinne(ci.spanek_h)}" placeholder="${jeN(g.spanek_h) ? `z hodinek ${desetinne(g.spanek_h)}` : "třeba 7,5"}">`));
    f.appendChild(el("label", { class: "pole" }, "Zdraví<select name=\"nemoc\">" +
      NEMOC.map(([k, t]) => `<option value="${k}"${(ci.nemoc || "") === k ? " selected" : ""}>${esc(t)}</option>`).join("") + "</select>"));
    const hrv = el("details", garminStary(TRL.stav.balicek.garmin, datum) !== null || jeN(ci.hrv_ms) || jeN(ci.klidovy_tep) ? { open: "" } : {});
    hrv.appendChild(el("summary", {}, "HRV a klidový tep ručně"));
    hrv.appendChild(el("label", { class: "pole" }, `HRV v noci (ms)<input name="hrv_ms" type="text" inputmode="decimal" value="${desetinne(ci.hrv_ms)}">`));
    hrv.appendChild(el("label", { class: "pole" }, `Klidový tep (tepů za minutu)<input name="klidovy_tep" type="text" inputmode="numeric" value="${desetinne(ci.klidovy_tep)}">`));
    f.appendChild(hrv);
    const zprava = el("p", { class: "zprava", role: "status" });
    f.appendChild(el("button", { class: "tlacitko siroke", type: "submit" }, "Uložit check-in"));
    f.appendChild(zprava);
    f.appendChild(odkazTl("odkaz-tl", "Něco mě bolí", "#bolest"));
    const odeslat = TRL.jednou(async () => {
      const fd = new FormData(f), z = ci.id ? { id: ci.id } : {}, chyby = [];
      const sp = cislo(fd.get("spanek_h")), h = cislo(fd.get("hrv_ms")), t = cislo(fd.get("klidovy_tep"));
      if (fd.get("spanek_h") && (sp === null || sp < 0 || sp > 24)) chyby.push("spánek 0 až 24 hodin"); else if (sp !== null) z.spanek_h = sp;
      POLE_15.forEach(([p]) => { if (fd.get(p)) z[p] = Number(fd.get(p)); });
      if (fd.get("nemoc")) z.nemoc = fd.get("nemoc");
      if (fd.get("hrv_ms") && (h === null || h < 5 || h > 300)) chyby.push("HRV 5 až 300 ms"); else if (h !== null) z.hrv_ms = h;
      if (fd.get("klidovy_tep") && (t === null || t < 25 || t > 120)) chyby.push("klidový tep 25 až 120"); else if (t !== null) z.klidovy_tep = t;
      if (!chyby.length && !Object.keys(z).some((k) => k !== "id")) { zprava.textContent = "Zatím není co uložit. Vyber aspoň únavu a energii."; return; }
      if (chyby.length) { zprava.textContent = "Zkontroluj: " + chyby.join(", ") + "."; return; }
      const ted = new Date();
      z.cas = `${String(ted.getHours()).padStart(2, "0")}:${String(ted.getMinutes()).padStart(2, "0")}`;
      await ulozCheckin(datum, z);
      TRL.stav.checkinRozepsany = null;
      obnovDoporuceniPlanu();
      TRL.upozorneniExport();
      TR.go("dnes");
    });
    f.addEventListener("submit", (e) => { e.preventDefault(); odeslat(); });
    c.appendChild(f);
  }

  // --- bolest: vlastní obrazovka; číslo i místo vybírá jen sportovec, nic není předvyplněné ---
  function viewBolest(root) {
    const datum = TRL.stav.dnes, f = el("form", { class: "formular", novalidate: "" }), bol = f;
    hooks.hlava("Co tě bolí", TRL.denSlovy(datum));
    const znama = TRL.bolest.otevrena(TRL.sloucene(), datum);   // u známého místa stačí číslo a zápis se s ním spojí
    if (znama.length) bol.appendChild(el("label", { class: "pole" }, "Které místo<select name=\"b_znama\"><option value=\"\">jiné místo</option>" +
      znama.map((b, i) => `<option value="${i}">${esc(mistoText(b))}</option>`).join("") + "</select>"));
    const jine = el("label", { class: "pole" }, 'Místo<input name="b_misto" type="text" placeholder="např. sval nebo kloub a strana">');
    bol.appendChild(jine);
    bol.appendChild(el("fieldset", { class: "volba" }, "<legend>Jak moc, 0 nic a 10 nejhorší</legend><div class=\"stupne jedenact\">" +
      Array.from({ length: 11 }, (_, i) => `<input type="radio" name="b_skore" id="b-skore-${i}" value="${i}"><label for="b-skore-${i}">${i}</label>`).join("") + "</div>"));
    const moznosti = (l) => l.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join("");
    bol.appendChild(el("label", { class: "pole" }, `Jaká je to bolest<select name="b_charakter">${moznosti([["", "nevím"]].concat(CHARAKTER))}</select>`));
    bol.appendChild(el("label", { class: "pole" }, `Jak to začalo<select name="b_vznik">${moznosti(VZNIK)}</select>`));
    const kdy = el("label", { class: "pole", hidden: "" }, `Kdy to luplo<input name="b_kdy" type="date" value="${datum}" max="${datum}" min="${TRL.posun(datum, -10)}">`);
    bol.appendChild(kdy);
    bol.appendChild(el("fieldset", { class: "volba priznaky" }, "<legend>Je tam i něco z tohohle?</legend>" + [["meni_chuzi", "Mění mi krok"]].concat(PRIZNAKY)
      .map(([k, t]) => `<label><input type="checkbox" name="b_priznaky" value="${k}"><span>${esc(t)}</span></label>`).join("")));
    const dnesek = el("p", { class: "dnesek", role: "status" });
    bol.appendChild(dnesek);
    // zápis bolesti z formuláře, nebo null, když chybí místo nebo číslo
    const bolestZFormulare = () => {
      const fd = new FormData(f), z0 = fd.get("b_znama") ? znama[Number(fd.get("b_znama"))] : null;
      const misto = z0 ? z0.misto : String(fd.get("b_misto") || "").trim();
      if (!misto || fd.get("b_skore") === null) return null;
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
      dnesek.innerHTML = n ? `<b>Pro dnešek:</b> ${esc(cisti(n.text))}` : "";
    });
    f.appendChild(el("button", { class: "tlacitko siroke", type: "submit" }, "Uložit"));
    const zprava = el("p", { class: "zprava", role: "status" });
    f.appendChild(zprava);
    const odeslat = TRL.jednou(async () => {
      const b = bolestZFormulare();
      if (!b) { zprava.textContent = "Napiš, kde to bolí, a vyber číslo."; return; }
      await ulozBolest(datum, b);
      obnovDoporuceniPlanu();
      TRL.upozorneniExport();
      TR.go((TRL.stav.checkinRozepsany || {}).datum === datum ? "checkin" : "dnes");      // zpět k rozepsanému check-inu
    });
    f.addEventListener("submit", (e) => { e.preventDefault(); odeslat(); });
    card(root, "c12").appendChild(f);
  }

  // --- Dnes: nahoře co dělat, pod tím proč ---
  function radka(root, text, tlText, href, hlavni) {
    const c = card(root, "c12 radka");
    c.appendChild(el("h2", {}, esc(text)));
    c.appendChild(odkazTl("tlacitko" + (hlavni ? "" : " vedlejsi"), tlText, href));
  }

  function viewDnes(root) {
    const datum = TRL.stav.dnes, { sp, dop, den, hodinky } = vypocet(datum), { bylo, zbyva } = stavDne(dop, den);
    if ((TRL.stav.balicek.data || {}).plan) TRL.stav.balicek.data.plan.doporuceni = dop;
    const minut = zbyva.reduce((a, u) => a + (u.delka_min || 0), 0), jm = (l) => l.map(male).join(" a "), zbyvaJm = jm(zbyva.map((u) => nazevJ(u.kod)));
    hooks.hlava(bylo.length ? `Dnes hotovo: ${jm(bylo.map(nazevZapisu))}` : zbyva.length ? `Dnes ${zbyvaJm}` : dop.planovano.length ? "Dnes je volno" : "Dnes bez plánu",
      bylo.length ? (zbyva.length ? `Ještě zbývá ${zbyvaJm}` : "Teď jídlo a odpočinek") : TRL.denSlovy(datum) + (minut ? `, asi ${minut} minut` : ""));
    const maCheckin = !!den.checkin && Object.keys(den.checkin).length > 0;
    kartaVysetreni(root, datum);
    if (!maCheckin) radka(root, "Jak se dnes cítíš?", "Check-in", "#checkin", true);
    kartaTrenink(root, dop, den, datum, maCheckin);
    kartaPripravenost(root, sp, den, hodinky, garminStary(TRL.stav.balicek.garmin, datum));
    radka(root, "Bolí tě něco?", "Zapsat", "#bolest");
  }

  TR.TITLES.checkin = "Check-in";
  TR.TITLES.bolest = "Co tě bolí";
  Object.assign(TR.VIEWS, { dnes: viewDnes, checkin: viewCheckin, bolest: viewBolest });
  ["dnes", "checkin", "bolest"].forEach((v) => TR.FRESH.add(v));
})();
