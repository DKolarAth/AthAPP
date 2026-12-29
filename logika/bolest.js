// Bolest: co z podrobností plyne podle pravidel fyzioterapeuta – přepis app/coach/bolest.py do JS.
// Není to diagnóza, jen rozcestník. Varování k vyšetření platí, dokud se nezapíše jeho výsledek.
// Shodu s Pythonem hlídají testy mobil/test/test.html (vektory z Pythonu).
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const h = TRL.hodnota;
  const SKORE_STOP = 5, KLID_DNU = 2, LUPNUTI_DNU = 10;
  const TRUP = ["zada", "krk", "bricho", "bok,", "zebra", "hrud", "prsa", "trap", "bedra"];
  const PAZE = ["ramen", "paze", "predlokti", "loket", "zapesti", "ruka", "klicni"];
  const PANEV = ["krizova kost", "krizokycelni"];
  const JEN_LEKAR = ["FYZ-10", "FYZ-11", "FYZ-12", "FYZ-27", "FYZ-45"];
  const IHNED = "Tohle nepočká. Volej 155 nebo jeď na urgentní příjem.";
  const LEKAR = "Netrénuj a nech to vyšetřit";

  const norm = (s) => TRL.bezDiakritiky(s || "").split(/\s+/).filter(Boolean).join(" ");
  const zacina = (m, l) => l.some((x) => m.startsWith(x));
  const ma = (b, k, ...v) => [].concat(h(b, k) === null ? [] : b[k]).some((x) => v.includes(x));
  const skore = (b) => h(b, "skore") || 0;
  const bez = (o, klic) => { const x = Object.assign({}, o); delete x[klic]; return x; };

  // Co znamená lupnutí: "lekar", "klid", nebo null. Neznámé místo se bere přísněji.
  function lupnuti(b) {
    if (b.vznik !== "lupnuti") return null;
    if (ma(b, "charakter", "ostra", "brneni") || ma(b, "priznaky", "otok", "slabost", "nedoslapnu") ||
        ma(b, "pohyb", "meni_chuzi") || skore(b) >= SKORE_STOP) return "lekar";
    const m = norm(b.misto);
    if (zacina(m, PAZE) || m === "hlava") return null;
    return zacina(m, TRUP) && !PANEV.some((x) => m.includes(x)) ? "klid" : "lekar";
  }

  // Všechna pravidla, která na zápis sedí, od nejpřísnějšího.
  function vsechna(b, dnu) {
    const l = lupnuti(b);
    return [
      [ma(b, "priznaky", "rozkrok"), "ihned", "FYZ-11", IHNED],
      [ma(b, "priznaky", "dusnost"), "ihned", "FYZ-12", IHNED],
      [ma(b, "priznaky", "slabost"), "ihned", "FYZ-11", "Rychle narůstající slabost nebo padající špička nepočká. Volej 155 nebo jeď na urgentní příjem."],
      [ma(b, "priznaky", "nejde_na_spicku"), "lekar", "FYZ-27", "Netrénuj a dojdi si na urgentní ošetření ještě dnes."],
      [l === "lekar" || (b.vznik === "nahle" && b.charakter === "ostra") || ma(b, "priznaky", "nedoslapnu"), "lekar", "FYZ-08", `${LEKAR} do 24 až 48 hodin.`],
      [ma(b, "priznaky", "otok"), "lekar", "FYZ-09", `${LEKAR} do 24 až 48 hodin. Teplý oteklý bérec na jedné noze patří k lékaři ještě dnes.`],
      [ma(b, "charakter", "kost") || (ma(b, "pohyb", "klid_noc") && b.vrstva === "kost"), "lekar", "FYZ-10", `Žádné dopady ani běh. ${LEKAR} co nejdřív.`],
      [ma(b, "charakter", "brneni"), "lekar", "FYZ-45", "Žádný sprint. Brnění nebo necitlivost ukaž lékaři v nejbližších dnech."],
      [ma(b, "priznaky", "horecka"), "stop", "FYZ-40", "S horečkou netrénuj. Začni až 24 hodin po ní, bez léků."],
      [l === "klid" && dnu < KLID_DNU, "klid", "FYZ-58", "48 hodin od lupnutí nesprintuj, neskákej a to místo nezatěžuj. Chůze a lehké cviky do 2 z 10 jsou v pořádku."],
      [l === "klid" && skore(b) > 2 && b.bez_dneska, "klid", "FYZ-58", "Od lupnutí je to přes 48 hodin. Zapiš, jak to bolí dnes, a podle toho se vrátíš k tréninku, nebo půjdeš na vyšetření."],
      [l === "klid" && dnu >= KLID_DNU && skore(b) > 2 && !b.bez_dneska, "lekar", "FYZ-58", "Po 48 hodinách to pořád bolí víc než 2 z 10. Netrénuj a nech to vyšetřit."],
      [ma(b, "pohyb", "meni_chuzi"), "stop", "FYZ-03", "Dokud ti to mění krok, to místo nezatěžuj."],
      [skore(b) >= SKORE_STOP, "stop", "FYZ-03", "Od 5 z 10 to místo nezatěžuj, dokud neklesne na 2 a ráno nebude v klidu."],
    ].filter((x) => x[0]).map(([, uroven, kod, text]) => ({ uroven, kod, text }));
  }

  // Pravidla ze zápisu, která končí až vyšetřením. Brnění v ruce k nim nepatří.
  function drzici(b, dnu) {
    if (b.typ === "doms") return [];
    const paze = zacina(norm(b.misto), PAZE);
    const z = Object.assign({}, b, { skore: Math.max(skore(b), h(b, "nejvic") || 0) });
    return vsechna(z, dnu || 0).filter((x) => (x.uroven === "lekar" || x.uroven === "ihned") && !(x.kod === "FYZ-45" && paze));
  }

  const jenLekar = (misto, pravidla) => pravidla.some((x) => JEN_LEKAR.includes(x.kod)) ||
    (pravidla.some((x) => x.kod === "FYZ-09") && ["lytk", "berec", "holen"].some((x) => norm(misto).includes(x)));

  // Nejpřísnější pravidlo, které sedí, nebo null.
  function vyhodnot(b, dnu) {
    if (b.drzi) return b.drzi;
    if (b.vyreseno || b.typ === "doms") return null;
    const kryto = b.vysetreni === "bez" || b.vysetreni === "omezene";
    return vsechna(b, dnu || 0).find((x) => !(kryto && ["lekar", "ihned", "klid"].includes(x.uroven))) || null;
  }

  // Každé místo k danému dni: poslední zápis, lupnutí z posledních dní, varování do vyšetření a omezení po něm.
  function stav(days, datum) {
    const st = new Map();
    Object.keys(days).filter((d) => d <= datum).sort().forEach((d) => ((days[d] || {}).bolest || []).forEach((b) => {
      if (b.typ === "doms") return;
      const klic = JSON.stringify([h(b, "misto"), h(b, "strana")]);
      if (!st.has(klic)) st.set(klic, { misto: h(b, "misto"), strana: h(b, "strana"), luplo: null, drzi: null, omezeno: false, kdo: null, minule: null });
      const s = st.get(klic);
      s.posledni = [b, d];
      if (s.luplo && TRL.rozdilDni(s.luplo[2], d) > LUPNUTI_DNU) s.luplo = null;
      if (b.vznik === "lupnuti") {
        const zac = b.zacatek || d;
        s.luplo = [b, s.luplo && !b.zacatek && s.luplo[1] < zac ? s.luplo[1] : zac, d];
      } else if (b.vznik) s.luplo = null;
      let z = b, dnu = 0;
      if (s.luplo) {
        z = Object.assign({}, s.luplo[0], b, { vznik: "lupnuti" });
        dnu = Math.max(0, TRL.rozdilDni(s.luplo[1], d));
      }
      const nove = drzici(z, dnu);
      if (nove.length) {
        const stare = s.drzi || { od: d, pravidla: [] };
        const pravidla = nove.concat(stare.pravidla.filter((x) => !nove.some((n) => n.kod === x.kod)));
        s.drzi = { b: Object.assign({}, stare.b, z), od: stare.od, pravidla, ne: !!stare.ne && !drzici(b).length };
        s.kdo = jenLekar(b.misto, pravidla) ? "lekar" : "fyzio";
        s.omezeno = false;
      }
      if (b.vysetreni === "bez" || b.vysetreni === "omezene") {
        Object.assign(s, { minule: s.drzi || s.minule, luplo: null, drzi: null, omezeno: b.vysetreni === "omezene" });
      } else if (b.vysetreni === "ne" && (s.drzi || s.omezeno)) {
        Object.assign(s, { drzi: Object.assign({}, s.drzi || s.minule, { ne: true }), omezeno: false });
      }
    }));
    st.forEach((s) => { if (s.luplo && TRL.rozdilDni(s.luplo[2], datum) > LUPNUTI_DNU) s.luplo = null; });
    return st;
  }

  // Text varování, které platí do vyšetření.
  function drzene(s, datum) {
    const p = s.drzi.pravidla, v = p.find((x) => x.uroven === "ihned") || p[0], b = s.posledni[0], ihned = v.uroven === "ihned";
    const s_textem = (text) => ({ uroven: v.uroven, kod: v.kod, text });
    if (s.drzi.ne) return s_textem((ihned ? "Zatím netrénuj." : "To místo dál nezatěžuj a netrénuj.") + " Po další kontrole zapiš nový výsledek.");
    if (s.drzi.od === datum && !b.vyreseno && !b.nejvic) return v;
    const neboli = b.vyreseno || b.skore === 0;
    const zaklad = ihned ? "Bez vyšetření volej 155 nebo jeď na urgentní příjem." : v.kod === "FYZ-58" ? `${LEKAR}.` : v.text;
    return s_textem(`${zaklad} Varování platí dál${neboli ? ", i když už to nebolí" : ""}. Skončí, až zapíšeš výsledek vyšetření.`);
  }

  // Bolesti, které rozhodují o tomto dni: [[záznam, kolik dní od lupnutí]].
  function kVyhodnoceni(days, datum) {
    const st = stav(days, datum), zvlast = [...st.values()].filter((s) => s.drzi || s.luplo);
    const out = ((days[datum] || {}).bolest || []).filter((b) => !zvlast.some((s) => s.misto === h(b, "misto") && s.strana === h(b, "strana"))).map((b) => [b, 0]);
    zvlast.forEach((s) => {
      const [p, kdy] = s.posledni;
      if (s.drzi) { out.push([bez(Object.assign({}, s.drzi.b, p, { drzi: drzene(s, datum) }), "vyreseno"), 0]); return; }
      const dnu = Math.max(0, TRL.rozdilDni(s.luplo[1], datum)), z = Object.assign({}, s.luplo[0], p, { vznik: "lupnuti" }), l = lupnuti(z);
      if (l === "klid" && dnu < KLID_DNU) out.push([bez(z, "vyreseno"), dnu]);
      else if (l === "klid" || kdy === datum) out.push([kdy === datum ? z : Object.assign({}, z, { bez_dneska: true }), dnu]);
    });
    return out;
  }

  const omezena = (days, datum) => [...stav(days, datum).values()].filter((s) => s.omezeno).map((s) => s.misto);

  // Místa, která čekají na výsledek vyšetření nebo mají po něm omezení.
  const cekajici = (days, datum) => [...stav(days, datum).values()].filter((s) => s.drzi || s.omezeno)
    .map((s) => ({ misto: s.misto, strana: s.strana, kdo: s.kdo, drzi: s.drzi ? drzene(s, datum) : null, posledni: s.posledni[0] }));

  // Místa z posledních 10 dní, která ještě bolí (pro výběr ve formuláři).
  const otevrena = (days, datum) => [...stav(days, datum).values()]
    .filter((s) => !s.posledni[0].vyreseno && s.posledni[0].skore !== 0 && s.posledni[1] >= TRL.posun(datum, -9))
    .map((s) => s.posledni[0]);

  TRL.bolest = { lupnuti, vyhodnot, drzici, kVyhodnoceni, omezena, cekajici, otevrena };
})();
