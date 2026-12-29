"use strict";
// Závody: oficiální výsledky z atletika.cz, graf vývoje po disciplínách, osobní rekordy, diagnostika slabin.
(function () {
  const T = window.TR;
  const { D, el, svg, esc, card, empty, legend, table, showTip, hideTip, fmtDY, pd } = T;
  const Z = D.zavody || { discipliny: {}, osobni_rekordy: [] };
  const PORADI = ["60 m", "100 m", "200 m", "150 m", "300 m", "400 m"];
  const BARVA = { hala: "var(--s2)", draha: "var(--s1)", nevim: "var(--unk)" };
  const t2 = (v) => (v === null || v === undefined) ? "–" :
    Number(v).toLocaleString("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const vitr = (v) => (v === null || v === undefined) ? "–" :
    (v > 0 ? "+" : "") + Number(v).toLocaleString("cs-CZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const druh = (b) => b.hala === true ? "hala" : (b.hala === false ? "draha" : "nevim");
  const DRUH = { hala: "hala", draha: "dráha", nevim: "neznámé" };

  function popisBodu(b) {
    const f = [];
    if (b.platny_vitr === false) f.push("nedovolený vítr");
    if (b.platny_vitr === null) f.push("vítr neznámý");
    if (b.rucne) f.push("ruční měření");
    if (b.hala_odvozeno) f.push("hala odvozena");
    return f.join(", ");
  }

  function tip(b) {
    return `<b>${fmtDY(b.datum)}</b> · ${esc(b.misto || "")}<br>${esc(b.souteze || "")}${b.beh ? " · " + esc(b.beh) : ""}` +
      `<br><b>${t2(b.vykon_s)} s</b> · ${DRUH[druh(b)]}${b.hala ? "" : " · vítr " + vitr(b.vitr_ms)}` +
      (b.reakce_s !== null && b.reakce_s !== undefined ? ` · reakce ${t2(b.reakce_s * 1).replace(/^0/, "0")} s` : "") +
      (popisBodu(b) ? `<br><i>${esc(popisBodu(b))}</i>` : "");
  }

  // Graf vývoje: osa X čas, osa Y výkon (nižší čas = výš), čáry nejlepších platných výkonů roku zvlášť hala / dráha.
  function vyvoj(c, body, aria, klik) {
    const W = 760, H = 290, L = 46, B = 22, Tp = 14, R = 14;
    const xs = body.map((b) => pd(b.datum).getTime()), ys = body.map((b) => b.vykon_s);
    let x0 = Math.min(...xs), x1 = Math.max(...xs);
    if (x0 === x1) { x0 -= 864e5 * 180; x1 += 864e5 * 180; }
    const lo0 = Math.min(...ys), hi0 = Math.max(...ys), pad = (hi0 - lo0) * 0.08 || 0.2;
    const lo = lo0 - pad, hi = hi0 + pad;
    const X = (t) => L + (W - L - R) * (t - x0) / (x1 - x0);
    const Y = (v) => Tp + (H - Tp - B) * (v - lo) / (hi - lo);
    const s = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": aria });
    const g = svg("g", { class: "grid" });
    const krok = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2].find((k) => (hi - lo) / k <= 6) || 5;
    for (let v = Math.ceil(lo / krok) * krok; v <= hi; v += krok) {
      g.appendChild(svg("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v) }));
      const tx = svg("text", { x: L - 6, y: Y(v) + 3.5, "text-anchor": "end" }); tx.textContent = t2(v); s.appendChild(tx);
    }
    s.appendChild(g);
    const r0 = new Date(x0).getUTCFullYear(), r1 = new Date(x1).getUTCFullYear(), kr = r1 - r0 > 10 ? 2 : 1;
    for (let r = r0; r <= r1; r++) {
      const t = Date.UTC(r, 0, 1); if (t < x0 || t > x1 || (r - r0) % kr) continue;
      const tx = svg("text", { x: X(t), y: H - 6, "text-anchor": "middle" }); tx.textContent = String(r); s.appendChild(tx);
    }
    ["draha", "hala"].forEach((k) => {
      const nej = {};
      body.filter((b) => druh(b) === k && b.platny_vitr === true && !b.rucne).forEach((b) => {
        const r = b.datum.slice(0, 4); if (!nej[r] || b.vykon_s < nej[r].vykon_s) nej[r] = b;
      });
      const pts = Object.keys(nej).sort().map((r) => nej[r]);
      if (pts.length > 1) s.appendChild(svg("path", { d: pts.map((b, i) => `${i ? "L" : "M"}${X(pd(b.datum).getTime())},${Y(b.vykon_s)}`).join(""),
        fill: "none", stroke: BARVA[k], "stroke-width": 2, "stroke-linejoin": "round" }));
    });
    const pb = {};
    body.filter((b) => b.platny_vitr === true && !b.rucne && b.hala !== null).forEach((b) => {
      const k = druh(b); if (!pb[k] || b.vykon_s < pb[k].vykon_s) pb[k] = b;
    });
    body.forEach((b) => {
      const cx = X(pd(b.datum).getTime()), cy = Y(b.vykon_s), col = BARVA[druh(b)];
      let m;
      if (b.rucne) m = svg("rect", { x: cx - 4.5, y: cy - 4.5, width: 9, height: 9, rx: 1.5, fill: col, stroke: "var(--card)", "stroke-width": 2 });
      else if (b.platny_vitr === null) m = svg("path", { d: `M${cx},${cy - 6}L${cx + 6},${cy}L${cx},${cy + 6}L${cx - 6},${cy}Z`, fill: "var(--card)", stroke: col, "stroke-width": 2 });
      else m = svg("circle", { cx, cy, r: 4.5, fill: b.platny_vitr ? col : "var(--card)", stroke: b.platny_vitr ? "var(--card)" : col, "stroke-width": 2 });
      s.appendChild(m);
      const hit = svg("circle", { class: "hit", cx, cy, r: 9 });
      hit.addEventListener("mousemove", (e) => showTip(e, tip(b)));
      hit.addEventListener("mouseleave", hideTip);
      if (klik) { hit.style.cursor = "pointer"; hit.addEventListener("click", () => klik(b)); }
      s.appendChild(hit);
    });
    Object.entries(pb).forEach(([k, b]) => {
      const cx = X(pd(b.datum).getTime()), cy = Y(b.vykon_s);
      s.appendChild(svg("circle", { cx, cy, r: 9, fill: "none", stroke: BARVA[k], "stroke-width": 1.5 }));
      const tx = svg("text", { x: Math.min(cx + 12, W - R - 70), y: cy - 10, class: "pb-label" });
      tx.textContent = `OR ${DRUH[k]} ${t2(b.vykon_s)}`;
      s.appendChild(tx);
    });
    c.appendChild(s);
  }

  function viewZavody(root) {
    const disc = PORADI.filter((d) => Z.discipliny[d]);
    const c = card(root, "c12", "Vývoj výkonnosti", "oficiální výsledky ČAS · nižší čas je výš · čára = nejlepší platný výkon roku");
    if (!disc.length) {
      empty(c, "Zatím žádné závody – spusť python app/trener.py atletika");
      kdeZtracim(root);
      return;
    }
    const segs = el("div", { class: "segs" }), plot = el("div");
    let cur = disc[0];
    const draw = () => {
      plot.innerHTML = "";
      segs.querySelectorAll(".seg").forEach((b) => b.classList.toggle("on", b.dataset.d === cur));
      const X = Z.discipliny[cur], body = X.body;
      legend(plot, [["dráha", BARVA.draha], ["hala", BARVA.hala], ["neznámé hala/dráha", BARVA.nevim]]);
      plot.appendChild(el("p", { class: "muted tvary" },
        "● platný výkon · ○ nedovolený vítr · ◇ vítr neznámý · ■ ruční měření · kroužek = osobní rekord (OR) z platných výkonů"));
      vyvoj(plot, body, `vývoj výkonnosti na ${cur}`);
      const roky = Object.keys(X.sezonni).sort().reverse();
      table(plot, [{ label: "Rok", key: "rok" }, { label: "Dráha (s)", f: (r) => t2(r.draha), num: true },
        { label: "Hala (s)", f: (r) => t2(r.hala), num: true }],
      roky.map((r) => ({ rok: r, ...X.sezonni[r] })), "Nejlepší platné výkony po letech");
      table(plot, [{ label: "Datum", f: (r) => fmtDY(r.datum) }, { label: "Soutěž", key: "souteze" }, { label: "Běh", key: "beh" },
        { label: "Výkon (s)", f: (r) => t2(r.vykon_s), num: true }, { label: "Vítr", f: (r) => r.hala ? "hala" : vitr(r.vitr_ms), num: true },
        { label: "Reakce (s)", f: (r) => r.reakce_s === null || r.reakce_s === undefined ? "–" : Number(r.reakce_s).toLocaleString("cs-CZ", { minimumFractionDigits: 3 }), num: true },
        { label: "Poznámka", f: popisBodu }],
      body.slice().reverse(), `Všechny závody na ${cur} (${body.length})`);
    };
    disc.forEach((d) => {
      const b = el("button", { class: "seg", "data-d": d }, esc(d));
      b.addEventListener("click", () => { cur = d; draw(); });
      segs.appendChild(b);
    });
    c.appendChild(segs); c.appendChild(plot); draw();

    const pr = card(root, "c5", "Osobní rekordy podle ČAS", Z.stazeno ? `staženo ${fmtDY(Z.stazeno)}` : "");
    const sprint = (Z.osobni_rekordy || []).filter((r) => PORADI.includes(r.disciplina));
    if (!sprint.length) empty(pr);
    sprint.forEach((r) => pr.appendChild(el("div", { class: "row" },
      `<span class="grow">${esc(r.disciplina)} <span class="muted">${r.hala ? "hala" : "dráha"} · ${esc(r.misto || "")} · ${r.datum ? fmtDY(r.datum) : ""}</span></span><b>${t2(r.vykon_s)} s</b>`)));
    kdeZtracim(root);
    T.hooks.zavody.forEach((f) => f(root));
  }

  // Karta „Kde ztrácím“: ukazatele DIA-xx z coach/diagnostika.py, seřazené podle odchylky v sekundách.
  const JISTOTA = { "vysoká": "var(--good)", "střední": "var(--warn)", "nízká": "var(--unk)" };
  const t3 = (v) => Number(v).toLocaleString("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const jed = (u) => (u.jednotka === undefined || u.jednotka === "s") ? " s" : (u.jednotka ? " " + esc(u.jednotka) : "");
  const zn = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + t3(Math.abs(v));
  function kdeZtracim(root) {
    const G = D.diagnostika || { ukazatele: [], chybi: [] };
    const sub = G.obdobi ? `závody ${fmtDY(G.obdobi[0])} – ${fmtDY(G.obdobi[1])} · tréninkové úseky ${fmtDY(G.obdobi_useku[0])} – ${fmtDY(G.obdobi_useku[1])}`
      : "zatím bez závodů";
    const c = card(root, "c7", "Kde ztrácím", sub);
    if (G.reference_100) c.appendChild(el("p", { class: "mini muted" },
      `Referenční 100 m: <b>${t2(G.reference_100.vykon_s)} s</b> (${esc(G.reference_100.misto || "")}, ${fmtDY(G.reference_100.datum)}) – nejlepší platný elektronický čas v období.`));
    if (G.zaver) c.appendChild(el("div", { class: "doporuceni" }, `<div class="navrh"><b>${esc(G.zaver)}</b></div>`));
    if (!G.ukazatele.length) empty(c, "Z dostupných dat se zatím žádný ukazatel spočítat nedá – viz Co změřit.");
    const list = el("div", { class: "list diag" });
    G.ukazatele.forEach((u) => {
      const barva = JISTOTA[u.jistota] || "var(--unk)";
      list.appendChild(el("div", { class: "diag-u" + (u.kandidat ? " kandidat" : "") },
        `<div class="row"><span class="badge">${esc(u.kod)}</span><b class="grow">${esc(u.nazev)}</b>` +
        `<span class="verdikt${u.kandidat ? " v-uprava" : ""}">${esc(u.zaver)}</span></div>` +
        `<div class="mini">hodnota <b>${t3(u.hodnota)}${jed(u)}</b> · reference ${t3(u.reference)}${jed(u)} · odchylka <b>${zn(u.odchylka)} s</b>` +
        `${u.metoda ? " · měření " + esc(u.metoda) : ""}${u.pocet ? ` (${u.pocet}×)` : ""}</div>` +
        `<div class="mini"><span class="pill"><span class="dot" style="background:${barva}"></span>jistota ${esc(u.jistota)}</span> ` +
        `<span class="badge" title="D = doloženo výzkumem, P = praxe / heuristika">${esc(u.uroven)}</span></div>` +
        (u.poznamka ? `<div class="mini muted">${esc(u.poznamka)}</div>` : "") +
        `<details class="mini"><summary>Zdroje a co změřit</summary><ul>${u.zdroje.map((z) => `<li>${esc(z)}</li>`).join("")}</ul>` +
        `<div>Přesnější závěr: ${esc(u.co_zmerit)}</div></details>`));
    });
    c.appendChild(list);
    if ((G.chybi || []).length) {
      c.appendChild(el("div", { class: "lbl", style: "margin-top:12px" }, "Co změřit"));
      const ul = el("ul", { class: "mini" });
      G.chybi.forEach((x) => ul.appendChild(el("li", {}, esc(x))));
      c.appendChild(ul);
    }
  }
  T.hooks.zavody = T.hooks.zavody || [];
  T.zavody = { vyvoj, t2, vitr, popisBodu, PORADI, BARVA };
  T.VIEWS.zavody = viewZavody;
  T.TITLES.zavody = "Závody";
})();
