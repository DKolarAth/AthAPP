// Úložiště v telefonu: IndexedDB (databáze „trener“, tabulka „data“).
// Klíče: balicek (poslední balíček z PC), telefon_dny ({datum: den} – jen záznamy zapsané v telefonu),
//        zmeny_planu ([{a, b, duvod, zapsano}]), nastaveni ({zarizeni, posledni_export}).
// Data zůstávají v telefonu i při nové verzi aplikace – service worker IndexedDB nemaže.
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const kopie = (x) => JSON.parse(JSON.stringify(x));

  // Otevření databáze občas na iOS nikdy neodpoví (zvlášť hned po spuštění) – bez limitu by zůstala prázdná
  // stránka. Proto pokus po 4 s zopakujeme (3×) a pak řekneme, co se děje.
  const POKUSY = 3, LIMIT_MS = 4000;
  let spojeni = null;
  function otevri() {
    if (!spojeni) {
      spojeni = new Promise((hotovo, chyba) => {
        let skonceno = false;
        const selhani = (e) => { if (skonceno) return; skonceno = true; spojeni = null; chyba(e); };
        const pokus = (n) => {
          let r;
          try { r = indexedDB.open("trener", 1); } catch (e) { selhani(e); return; }
          const casovac = setTimeout(() => {
            if (skonceno) return;
            if (n < POKUSY) pokus(n + 1);
            else selhani(new Error("Úložiště v telefonu neodpovídá. Zavři aplikaci úplně (přejetím nahoru) a otevři ji znovu. " +
              "V soukromém prohlížení Safari úložiště nefunguje – otevři aplikaci z ikony na ploše."));
          }, LIMIT_MS);
          r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("data")) r.result.createObjectStore("data"); };
          r.onsuccess = () => {
            clearTimeout(casovac);
            if (skonceno) { r.result.close(); return; }
            skonceno = true;
            hotovo(r.result);
          };
          r.onerror = () => { clearTimeout(casovac); selhani(r.error || new Error("Úložiště v telefonu nejde otevřít.")); };
        };
        pokus(1);
      });
    }
    return spojeni;
  }

  TRL.db = {
    // Vrátí uloženou hodnotu, nebo null.
    async nacti(klic) {
      const db = await otevri();
      return new Promise((hotovo, chyba) => {
        const r = db.transaction("data", "readonly").objectStore("data").get(klic);
        r.onsuccess = () => hotovo(r.result === undefined ? null : r.result);
        r.onerror = () => chyba(r.error);
      });
    },
    // Uloží hodnotu; slib se splní až po zápisu na disk.
    async uloz(klic, hodnota) {
      const db = await otevri();
      return new Promise((hotovo, chyba) => {
        const t = db.transaction("data", "readwrite");
        t.objectStore("data").put(hodnota, klic);
        t.oncomplete = () => hotovo();
        t.onerror = () => chyba(t.error);
      });
    },
  };

  // Spojí dny z PC (balíček) se záznamy z telefonu. Vstupy nemění.
  // Trénink nebo bolest s `id`, které už PC má (vrátily se z PC v novém balíčku), se nepřidají podruhé.
  // Check-in z telefonu má v telefonu přednost (je to poslední, co sportovec zadal).
  TRL.slucDny = function (pcDny, telDny) {
    const out = {};
    Object.keys(pcDny || {}).forEach((d) => { out[d] = kopie(pcDny[d]); });
    Object.keys(telDny || {}).forEach((d) => {
      const tel = telDny[d] || {};
      const den = out[d] || (out[d] = { datum: d });
      if (tel.checkin) den.checkin = kopie(tel.checkin);
      ["treninky", "bolest"].forEach((druh) => {
        if (!(tel[druh] || []).length) return;
        const seznam = den[druh] || (den[druh] = []);
        const zname = new Set(seznam.map((z) => z.id).filter(Boolean));
        tel[druh].forEach((z) => { if (!zname.has(z.id)) seznam.push(kopie(z)); });
      });
    });
    return out;
  };

  // Sloučené dny aktuálního stavu aplikace (nastaví start.js).
  TRL.sloucene = function () {
    const s = TRL.stav || {};
    return TRL.slucDny((s.balicek || {}).dny, s.telDny);
  };
})();
