// Hlavička se stadionem: nadpis obrazovky, cesta zpět a běžec, který při otevření jednou doběhne na své místo.
(function () {
  "use strict";
  const TR = window.TR, TRL = window.TRL, { hooks, TITLES } = TR;
  const $ = (id) => document.getElementById(id), hlava = $("hlava"), zpet = $("zpet");
  const DNY = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];
  const MESICE = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"];

  // „Úterý 12. ledna“
  TRL.denSlovy = (s) => { const d = TR.pd(s); return `${DNY[d.getUTCDay()]} ${d.getUTCDate()}. ${MESICE[d.getUTCMonth()]}`.replace(/^./, (x) => x.toUpperCase()); };

  // ---------- nadpis: obrazovka si ho může při kreslení upřesnit přes TR.hooks.hlava ----------
  hooks.hlava = (nadpis, pod = "") => { $("nadpis").textContent = nadpis; $("podnadpis").textContent = pod; };
  const GRAFY = ["pripravenost", "zavody", "rychlost", "zatizeni", "testy", "cesta"];        // kreslí se z balíčku, ne živě
  const RODIC = { checkin: "dnes", bolest: "dnes" };
  GRAFY.concat(["cviky", "pravidla", "data"]).forEach((v) => { RODIC[v] = "vyvoj"; });
  let posledni = null;
  hooks.sirkaGrafu = 480;
  hooks.header = (view) => {
    const rodic = RODIC[view];
    document.querySelectorAll(".nav").forEach((b) => {
      const je = b.dataset.view === (rodic || view);
      b.classList.toggle("active", je);
      if (je) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    hlava.classList.toggle("nizky", view !== "dnes");
    zpet.hidden = !rodic;
    if (rodic) { zpet.textContent = TITLES[rodic]; zpet.href = "#" + rodic; }
    hooks.hlava(TITLES[view] || "", GRAFY.includes(view) ? `Data z počítače k ${TR.fmtD(TRL.stav.balicek.vytvoreno.slice(0, 10))}` : "");
    if (view !== posledni) window.scrollTo(0, 0);
    posledni = view;
  };

  // ---------- diváci a běžec ----------
  const BARVY = ["#fff", "#ffd45c", "#ff7a59", "#7fc4ff", "#f4f7fd", "#ffb3c1"];
  let n = 7, lide = "";
  const nah = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let r = 0; r < 4; r++) for (let x = 0; x < 38; x++) if (nah() > .16) lide += `<circle cx="${x * 10 + (r % 2 ? 5 : 0)}" cy="${123 + r * 9}" r="2.8" fill="${BARVY[Math.floor(nah() * BARVY.length)]}"/>`;
  $("lide").innerHTML = lide;

  const CIL = 296, POSTOJ = .44, g = $("bezec"), ja = TR.bezec({ faze: POSTOJ, k: 1 });
  const kam = (x) => g.setAttribute("transform", `translate(${x.toFixed(1)} 222) scale(1.12)`);
  g.appendChild(ja);
  kam(CIL);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const t0 = performance.now(), DOBA = 1100;
  (function snimek(t) {
    const u = Math.min(1, Math.max(0, (t - t0) / DOBA)), v = 1 - Math.pow(1 - u, 2);        // ke konci zpomalí
    kam(-40 + (CIL + 40) * v);
    ja.krok(POSTOJ + 3 * (v - 1), 1);                                                       // skončí přesně v postoji
    if (u < 1) requestAnimationFrame(snimek);
  })(t0);
})();
