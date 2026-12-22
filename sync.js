// Výměna dat s PC přes soubor (iCloud Drive/Trener):
//   PC → telefon: balíček trener-balicek-*.json (příkaz `trener.py mobil-export`), tady „Importovat balíček“;
//   telefon → PC: trener-export-*.json („Exportovat“), na PC `trener.py mobil-import`.
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const FORMAT_BALICEK = "trener-balicek", FORMAT_EXPORT = "trener-export", VERZE = 1;

  // null = balíček je v pořádku, jinak česká hláška, proč ho nepřijmout.
  function kontrolaBalicku(obj) {
    if (!obj || typeof obj !== "object") return "Soubor je prázdný nebo poškozený.";
    if (obj.format !== FORMAT_BALICEK) return "Tohle není balíček z PC (čekám soubor trener-balicek-….json).";
    if (typeof obj.verze !== "number" || obj.verze > VERZE) {
      return "Balíček je z novější verze aplikace na PC – nejdřív aktualizuj aplikaci v telefonu (zavři ji a otevři znovu).";
    }
    if (obj.verze < VERZE) return "Balíček je ze starší verze aplikace na PC – vytvoř na PC nový (trener.py mobil-export).";
    if (!obj.data || !obj.plan || !obj.dny) return "Balíček neobsahuje data přehledu, plán nebo deník.";
    return null;
  }

  // Začátek exportu: posledních 30 dní, ale když poslední export byl dřív, tak od něj (s týdenní rezervou
  // pro export, který se do Souborů nakonec neuložil). Bez předchozího exportu všechno z telefonu.
  function zacatekExportu(dnes, posledniExport) {
    if (!posledniExport) return "0000-00-00";
    const od = TRL.posun(dnes, -29), pos = TRL.posun(String(posledniExport).slice(0, 10), -7);
    return pos < od ? pos : od;
  }

  // Export vlastních záznamů z telefonu (formát čte app/coach/mobil.py). Import na PC je opakovatelný,
  // takže delší okno nic nezdvojí.
  function sestavExport(telDny, zmeny, dnes, zarizeni, vytvoreno, posledniExport) {
    const od = zacatekExportu(dnes, posledniExport);
    const dny = {};
    Object.keys(telDny || {}).sort().forEach((d) => {
      if (d < od || d > dnes) return;
      const den = telDny[d] || {};
      const ven = {};
      if (den.checkin) ven.checkin = den.checkin;
      ven.treninky = den.treninky || [];
      ven.bolest = den.bolest || [];
      if (ven.checkin || ven.treninky.length || ven.bolest.length) dny[d] = ven;
    });
    const zmenyPlanu = (zmeny || []).filter((z) => String(z.zapsano || "").slice(0, 10) >= od);
    return { format: FORMAT_EXPORT, verze: VERZE, zarizeni, vytvoreno, dny, zmeny_planu: zmenyPlanu };
  }

  // Načte vybraný soubor s balíčkem a uloží ho. Vrací null (hotovo) nebo hlášku chyby; uložená data při chybě nemění.
  async function importujSoubor(soubor) {
    let obj;
    try {
      obj = JSON.parse(await soubor.text());
    } catch (e) {
      return "Soubor není platný JSON – vyber trener-balicek-….json z iCloud Drive/Trener.";
    }
    const chyba = kontrolaBalicku(obj);
    if (chyba) return chyba;
    await TRL.db.uloz("balicek", obj);
    return null;
  }

  // Vytvoří export a nabídne ho ke sdílení (Uložit do Souborů → iCloud Drive/Trener), jinak ho stáhne.
  // Vrací text pro sportovce.
  async function exportuj() {
    const s = TRL.stav;
    const posledni = s.nastaveni.posledni_export;
    const exp = sestavExport(s.telDny, s.zmeny, s.dnes, s.nastaveni.zarizeni, TRL.casMistne(), posledni);
    const nazev = `trener-export-${s.dnes}.json`;
    const text = JSON.stringify(exp);
    const soubor = new File([text], nazev, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [soubor] })) {
      try {
        await navigator.share({ files: [soubor], title: nazev });
      } catch (e) {
        if (e && e.name === "AbortError") return "Export zrušen.";
        throw e;
      }
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(soubor);
      a.download = nazev;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
    s.nastaveni.posledni_export = TRL.casMistne();
    if (!s.test) await TRL.db.uloz("nastaveni", s.nastaveni);
    const n = Object.keys(exp.dny).length;
    const od = zacatekExportu(s.dnes, posledni);
    const starsi = od < TRL.posun(s.dnes, -29) ? " Obsahuje i starší dny – poslední export byl dávno." : "";
    return `Export hotový: ${nazev} (${n} ${n === 1 ? "den" : n >= 2 && n <= 4 ? "dny" : "dní"}).${starsi} Ulož ho do iCloud Drive/Trener a na PC spusť mobil-import.`;
  }

  TRL.sync = { kontrolaBalicku, sestavExport, zacatekExportu, importujSoubor, exportuj, FORMAT_BALICEK, FORMAT_EXPORT, VERZE };
})();
