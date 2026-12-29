// Start aplikace v telefonu:
// 1. service worker (offline) a žádost o trvalé úložiště (iOS jinak může data po čase smazat),
// 2. načtení balíčku z PC a vlastních záznamů z IndexedDB,
// 3. bez balíčku uvítací obrazovka s importem, jinak načtení pohledů přehledu a mobilních obrazovek.
// Testovací režim (?test-balicek=1): syntetický balíček z ../test/balicek-test.json, nic se neukládá;
// ?test-prazdny=1 = testovací režim bez balíčku (uvítací obrazovka). IndexedDB se v testech nepoužívá.
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const q = new URLSearchParams(location.search);
  const TEST = q.has("test-balicek") || q.has("test-prazdny");
  // Pořadí: dashboard.js vytvoří window.TR, ostatní do něj přidávají pohledy.
  TRL.MODULY = ["dashboard.js", "plan.js", "zavody.js", "pc-beh.js", "hlava.js", "pohledy.js", "dnes.js", "trenink.js", "pravidla.js"];

  // Chyby skriptů nesmí skončit prázdnou stránkou – ukázat je červeně nahoře.
  window.addEventListener("error", (e) => TRL.oznam("Chyba: " + (e.message || "neznámá") + (e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ")" : ""), true));
  window.addEventListener("unhandledrejection", (e) => TRL.oznam("Chyba: " + ((e.reason && e.reason.message) || e.reason), true));

  function nactiSkript(src) {
    return new Promise((hotovo, chyba) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = hotovo;
      s.onerror = () => chyba(new Error("Nepodařilo se načíst " + src));
      document.body.appendChild(s);
    });
  }

  // Krátká zpráva nahoře (chyba červeně); klepnutím zmizí.
  TRL.oznam = function (text, chyba) {
    const u = document.getElementById("upozorneni");
    const b = document.createElement("div");
    b.className = "banner" + (chyba ? " chyba" : "");
    b.textContent = text;
    b.addEventListener("click", () => b.remove());
    u.appendChild(b);
  };

  // Nová verze aplikace: nabídnout načtení, data v IndexedDB zůstávají.
  function registrujSW() {
    if (TEST || !("serviceWorker" in navigator)) return;
    let reloadPovolen = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloadPovolen) location.reload(); });
    navigator.serviceWorker.register("sw.js").then((reg) => {
      const nabidni = (w) => {
        const u = document.getElementById("upozorneni");
        if (u.querySelector(".nova-verze")) return;
        const b = document.createElement("div");
        b.className = "banner nova-verze";
        b.innerHTML = 'Je připravená nová verze aplikace. <button type="button">Načíst</button>';
        b.querySelector("button").addEventListener("click", () => { reloadPovolen = true; w.postMessage("aktivuj"); });
        u.appendChild(b);
      };
      if (reg.waiting && navigator.serviceWorker.controller) nabidni(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener("statechange", () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) nabidni(w);
        });
      });
    }).catch(() => { /* bez service workeru aplikace funguje dál, jen ne offline */ });
  }

  // Upozornění na export: když jsou v telefonu záznamy a export je starší než 7 dní (nebo nikdy).
  TRL.upozorneniExport = function () {
    const s = TRL.stav;
    const u = document.getElementById("upozorneni");
    const stare = u.querySelector(".export-upozorneni");
    if (stare) stare.remove();
    const maZaznamy = Object.keys(s.telDny || {}).some((d) => {
      const den = s.telDny[d] || {};
      return den.checkin || (den.treninky || []).length || (den.bolest || []).length;
    });
    const posledni = s.nastaveni.posledni_export;
    if (!maZaznamy || (posledni && TRL.rozdilDni(posledni.slice(0, 10), s.dnes) <= 7)) return;
    const b = document.createElement("div");
    b.className = "banner export-upozorneni";
    b.innerHTML = (posledni ? `Poslední export do PC byl před ${TRL.rozdilDni(posledni.slice(0, 10), s.dnes)} dny.`
                            : "Záznamy z telefonu ještě nejsou v PC.") +
      ' Data žijí jen v telefonu – exportuj je. <button type="button">Exportovat</button>';
    b.querySelector("button").addEventListener("click", async () => {
      try {
        const zprava = await TRL.sync.exportuj();
        TRL.upozorneniExport();
        TRL.oznam(zprava);
      } catch (e) { TRL.oznam("Export se nepovedl: " + e.message, true); }
    });
    u.appendChild(b);
  };

  // Uvítací obrazovka bez balíčku: jak dostat data z PC.
  function ukazUvod() {
    document.querySelector(".app").classList.add("bez-dat");
    const u = document.getElementById("uvod");
    u.hidden = false;
    u.innerHTML = `
      <div class="card">
        <h2>Vítej v aplikaci trenéra</h2>
        <p>V telefonu zatím nejsou žádná data. Na PC spusť <code>python app/trener.py mobil-export</code>,
           přenes balíček ze složky <code>prenos</code> do telefonu a tady ho vyber:</p>
        <label class="tlacitko">Importovat balíček z PC<input type="file" accept=".json,application/json" hidden></label>
        <p class="muted zprava"></p>
        <p class="muted">Data zůstávají jen v tomto telefonu. Nic se neposílá na internet.</p>
      </div>`;
    u.querySelector("input").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const chyba = await TRL.sync.importujSoubor(f);
      if (chyba) u.querySelector(".zprava").textContent = chyba;
      else location.reload();
    });
  }

  async function start() {
    registrujSW();
    // žádost o trvalé úložiště nečekáme – v některých prohlížečích odpověď nepřijde hned
    if (!TEST && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    let balicek = null, telDny = {}, zmeny = [], nastaveni = {}, koncept = null;
    if (TEST) {
      if (q.has("test-balicek")) balicek = await fetch("../test/balicek-test.json").then((r) => r.json());
    } else {
      balicek = await TRL.db.nacti("balicek");
      telDny = (await TRL.db.nacti("telefon_dny")) || {};
      zmeny = (await TRL.db.nacti("zmeny_planu")) || [];
      nastaveni = (await TRL.db.nacti("nastaveni")) || {};
      koncept = await TRL.db.nacti("koncept");          // rozpracovaný trénink
    }
    if (!nastaveni.zarizeni) {
      nastaveni.zarizeni = TRL.noveId();
      if (!TEST) await TRL.db.uloz("nastaveni", nastaveni);
    }
    const dnes = (TEST && q.get("dnes")) || TRL.dnesMistne();
    TRL.stav = { balicek, telDny, zmeny, nastaveni, koncept, test: TEST, dnes };
    if (!balicek) { ukazUvod(); return; }

    // Pohledy přehledu čtou window.__TR_DATA; „dnes“ je datum v telefonu, ne den exportu z PC.
    const data = balicek.data || {};
    data.vygenerovano_pc = data.vygenerovano;
    data.vygenerovano = dnes;
    if (data.plan) data.plan.dnes = dnes;
    window.__TR_DATA = data;
    for (const m of TRL.MODULY) await nactiSkript(m);

    const h = decodeURIComponent((location.hash || "").slice(1));
    const i = h.indexOf("/");
    const [v, c] = i < 0 ? [h, ""] : [h.slice(0, i), h.slice(i + 1)];
    window.TR.go(window.TR.VIEWS[v] ? v : "dnes", c);
    document.querySelector(".sidebar").inert = false;      // dřív by klepnutí otevřelo obrazovku, která se teprve načítá
    TRL.upozorneniExport();
    const novyDen = TRL.hlidejDen(TRL.stav, TRL.dnesMistne, async () => {
      if (TRL.stav.koncept) await TRL.db.uloz("koncept", TRL.stav.koncept);   // rozpracovaný trénink nesmí zmizet
      location.reload();
    });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") novyDen(); });
    window.addEventListener("pageshow", novyDen);
  }

  start().catch((e) => TRL.oznam("Aplikace se nespustila: " + (e && e.message || e), true));
})();
