// Mobilní pohledy „Vývoj“ (rozcestník na grafy z PC) a „Data“ (import balíčku, export do PC).
(function () {
  "use strict";
  const TR = window.TR, TRL = window.TRL;
  const { el, esc, card } = TR;

  const fmtCas = (iso) => {
    if (!iso) return "–";
    const [d, t] = iso.split("T");
    return `${TR.fmtDY(d)}${t ? " " + t.slice(0, 5) : ""}`;
  };

  // ---------- Vývoj ----------
  const PREHLEDY = [
    ["pripravenost", "Připravenost", "Skóre připravenosti, spánek, HRV a klidový tep v čase."],
    ["zavody", "Závody", "Výsledky z atletika.cz, vývoj časů a „Kde ztrácím“."],
    ["rychlost", "Rychlost", "Časy úseků a testů rychlosti."],
    ["zatizeni", "Zatížení", "Objem a intenzita tréninků po týdnech."],
    ["testy", "Testy a zdraví", "Silové maximum, testy a bolesti."],
    ["cesta", "Cesta k cíli", "Fáze přípravy až k cílové sezóně."],
    ["cviky", "Cviky", "Databáze cviků s pokyny."],
  ];

  TR.TITLES.vyvoj = "Vývoj";
  TR.VIEWS.vyvoj = function (root) {
    const b = TRL.stav.balicek;
    const info = card(root, "c12");
    info.appendChild(el("p", { class: "muted" },
      `Grafy jsou z PC k ${esc(fmtCas(b.vytvoreno))}. Záznamy z telefonu se v nich objeví po exportu do PC a novém balíčku.`));
    const mrizka = el("div", { class: "rozcestnik" });
    PREHLEDY.forEach(([id, nazev, popis]) => {
      mrizka.appendChild(el("a", { class: "odkaz-karta", href: "#" + id }, `<b>${esc(nazev)}</b><span>${esc(popis)}</span>`));
    });
    info.appendChild(mrizka);
  };

  // ---------- Data a synchronizace ----------
  TR.TITLES.data = "Data a synchronizace";
  TR.FRESH.add("data");
  TR.VIEWS.data = function (root) {
    const s = TRL.stav, b = s.balicek;
    const pc = card(root, "c6", "Balíček z PC");
    pc.appendChild(el("p", {}, `Vytvořen ${esc(fmtCas(b.vytvoreno))} (den na PC ${esc(TR.fmtDY(b.dnes_pc))}).`));
    pc.appendChild(el("p", { class: "muted" },
      "Nový balíček: na PC <code>python app/trener.py mobil-export</code>, přenes ho ze složky <code>prenos</code> do telefonu a tady ho vyber."));
    const lbl = el("label", { class: "tlacitko" }, 'Importovat balíček<input type="file" accept=".json,application/json" hidden>');
    pc.appendChild(lbl);
    const zpr1 = el("p", { class: "muted zprava" });
    pc.appendChild(zpr1);
    lbl.querySelector("input").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (s.test) { zpr1.textContent = "Testovací režim – nic se neukládá."; return; }
      const chyba = await TRL.sync.importujSoubor(f);
      if (chyba) zpr1.textContent = chyba;
      else location.reload();
    });

    const ven = card(root, "c6", "Export do PC");
    const pocet = Object.values(s.telDny || {}).reduce((n, den) =>
      n + (den.checkin ? 1 : 0) + (den.treninky || []).length + (den.bolest || []).length, 0);
    ven.appendChild(el("p", {}, `Záznamy z telefonu: <b>${pocet}</b> · poslední export: <b>${esc(fmtCas(s.nastaveni.posledni_export))}</b>`));
    ven.appendChild(el("p", { class: "muted" },
      "Export obsahuje tvoje záznamy z posledních 30 dní. Na PC ho ulož do složky <code>prenos</code> a spusť " +
      "<code>python app/trener.py mobil-import</code>. Opakovaný import nic nezdvojí."));
    const tl = el("button", { class: "tlacitko", type: "button" }, "Exportovat");
    ven.appendChild(tl);
    const zpr2 = el("p", { class: "muted zprava" });
    ven.appendChild(zpr2);
    tl.addEventListener("click", async () => {
      try {
        zpr2.textContent = await TRL.sync.exportuj();
        TRL.upozorneniExport();
      } catch (e) { zpr2.textContent = "Export se nepovedl: " + e.message; }
    });

    const ul = card(root, "c12", "Úložiště");
    const p = el("p", { class: "muted" }, "Zjišťuji…");
    ul.appendChild(p);
    const trvale = navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(null);
    trvale.then((ano) => {
      p.textContent = (ano ? "Úložiště je trvalé – iOS data samo nesmaže." :
        "Úložiště není označené jako trvalé. Přidej aplikaci na plochu (Sdílet → Přidat na plochu) a exportuj pravidelně.") +
        ` Zařízení: ${String(s.nastaveni.zarizeni).slice(0, 8)}…`;
    });
  };

  // ---------- podnadpis: co je spočítané v telefonu a co jsou data z PC ----------
  const ZIVE = ["dnes", "trenink", "data", "pravidla"];
  const DNY = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];
  const pod = document.getElementById("podnadpis");
  function podnadpis() {
    const v = (document.querySelector(".view.active") || {}).id || "dnes";
    const s = TRL.stav;
    const den = `${DNY[TR.pd(s.dnes).getUTCDay()]} ${TR.fmtDY(s.dnes)}`;
    const t = v === "pravidla" ? `${den} · pravidla z PC k ${fmtCas(s.balicek.vytvoreno)}`
      : ZIVE.includes(v) ? `${den} · počítáno v telefonu` : `${den} · data z PC k ${fmtCas(s.balicek.vytvoreno)}`;
    if (pod.textContent !== t) pod.textContent = t;
  }
  new MutationObserver(podnadpis).observe(pod, { childList: true, characterData: true, subtree: true });
  podnadpis();
})();
