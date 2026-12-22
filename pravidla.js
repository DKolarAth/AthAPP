// Obrazovka Pravidla: texty knowledge base (coach-kb/0*.md) z balíčku PC – čtení a hledání.
// Texty jsou jen v telefonu (v balíčku), nikdy v repozitáři aplikace.
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ID_PRAVIDLA = /^[A-Z]{2,4}-[0-9A-Za-z]+(?:-[0-9A-Za-z]+)?$/;      // TRE-12, FYZ-02, SP-zelena

  // Kotva nadpisu: malá písmena bez diakritiky, pomlčky.
  const kotva = (t) => "k-" + TRL.bezDiakritiky(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  // Formátování uvnitř řádku. Nejdřív se všechno escapuje, takže HTML z textu se nikdy neprovede.
  function radkove(t) {
    let s = esc(t);
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text, url) =>
      /^https?:\/\//i.test(url) ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>` : text);
    return s;
  }

  const bunky = (r) => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((x) => x.trim());
  const jeTabulka = (r, dalsi) => /^\s*\|/.test(r) && /^\s*\|?\s*:?-{2,}/.test(dalsi || "");
  const jeSeznam = (r) => /^\s*([-*+]|\d+\.)\s+/.test(r);

  // Markdown → HTML prvek: nadpisy, odstavce, odrážky, tabulky, citace, kód, tučné, odkazy.
  function vykresli(text) {
    const radky = String(text == null ? "" : text).replace(/\r/g, "").split("\n");
    const out = [];
    let i = 0;
    while (i < radky.length) {
      const r = radky[i];
      let m;
      if (/^\s*$/.test(r)) { i++; continue; }
      if (/^```/.test(r)) {
        const kod = [];
        for (i++; i < radky.length && !/^```/.test(radky[i]); i++) kod.push(radky[i]);
        out.push(`<pre><code>${esc(kod.join("\n"))}</code></pre>`);
        i++;
        continue;
      }
      if ((m = /^(#{1,6})\s+(.*)$/.exec(r))) {
        const n = m[1].length;
        out.push(`<h${n} id="${kotva(m[2])}">${radkove(m[2])}</h${n}>`);
        i++;
        continue;
      }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(r)) { out.push("<hr>"); i++; continue; }
      if (jeTabulka(r, radky[i + 1])) {
        const hlava = bunky(r);
        let t = "<div class=\"tabulka\"><table><thead><tr>" + hlava.map((x) => `<th>${radkove(x)}</th>`).join("") + "</tr></thead><tbody>";
        for (i += 2; i < radky.length && /^\s*\|/.test(radky[i]); i++) {
          const b = bunky(radky[i]);
          const id = ID_PRAVIDLA.test(b[0]) ? ` id="pravidlo-${esc(b[0])}"` : "";
          t += `<tr${id}>` + b.map((x) => `<td>${radkove(x)}</td>`).join("") + "</tr>";
        }
        out.push(t + "</tbody></table></div>");
        continue;
      }
      if (jeSeznam(r)) {
        const cislovany = /^\s*\d+\./.test(r);
        const polozky = [];
        for (; i < radky.length && jeSeznam(radky[i]); i++) polozky.push(radky[i].replace(/^\s*([-*+]|\d+\.)\s+/, ""));
        const tag = cislovany ? "ol" : "ul";
        out.push(`<${tag}>` + polozky.map((x) => `<li>${radkove(x)}</li>`).join("") + `</${tag}>`);
        continue;
      }
      if (/^>\s?/.test(r)) {
        const cit = [];
        for (; i < radky.length && /^>\s?/.test(radky[i]); i++) cit.push(radky[i].replace(/^>\s?/, ""));
        out.push(`<blockquote>${radkove(cit.join(" "))}</blockquote>`);
        continue;
      }
      const odst = [];
      for (; i < radky.length && !/^\s*$/.test(radky[i]) && !/^(#{1,6}\s|```|>)/.test(radky[i]) &&
             !jeSeznam(radky[i]) && !jeTabulka(radky[i], radky[i + 1]); i++) odst.push(radky[i]);
      out.push(`<p>${radkove(odst.join(" "))}</p>`);
    }
    const div = document.createElement("div");
    div.className = "md";
    div.innerHTML = out.join("\n");
    return div;
  }

  // Hledání bez ohledu na diakritiku a velikost písmen. Vrací [{soubor, nadpis, kotva, ukazka}].
  function hledej(kb, dotaz) {
    const q = TRL.bezDiakritiky(String(dotaz || "").trim());
    if (q.length < 2) return [];
    const out = [];
    Object.keys(kb || {}).sort().forEach((soubor) => {
      let nadpis = soubor, kot = "";
      String(kb[soubor]).replace(/\r/g, "").split("\n").forEach((r) => {
        const h = /^#{1,6}\s+(.*)$/.exec(r);
        if (h) { nadpis = h[1].trim(); kot = kotva(h[1]); }
        if (out.length >= 60 || !TRL.bezDiakritiky(r).includes(q)) return;
        const bunka0 = /^\s*\|/.test(r) ? bunky(r)[0] : "";
        out.push({ soubor, nadpis, kotva: ID_PRAVIDLA.test(bunka0) ? "pravidlo-" + bunka0 : kot,
          ukazka: r.replace(/\*\*/g, "").replace(/^\s*\|/, "").replace(/\|\s*$/, "").replace(/\s*\|\s*/g, " · ").replace(/^#+\s*/, "").trim().slice(0, 220) });
      });
    });
    return out;
  }

  // Ve kterém souboru je řádek tabulky s daným ID pravidla.
  function souborPravidla(kb, id) {
    const vzor = new RegExp("^\\s*\\|\\s*" + id.replace(/[-]/g, "\\-") + "\\s*\\|", "m");
    return Object.keys(kb || {}).sort().find((s) => vzor.test(kb[s])) || null;
  }

  TRL.md = { vykresli, hledej, souborPravidla, kotva };

  // ------------------------------------------------------------------ zobrazení (jen v aplikaci)
  const TR = window.TR;
  if (!TR) return;
  const { el, card } = TR;
  const nadpisSouboru = (kb, s) => ((/^#\s+(.*)$/m.exec(kb[s] || "") || [])[1] || s);

  function vysledky(box, kb, dotaz) {
    box.innerHTML = "";
    const r = hledej(kb, dotaz);
    if (!dotaz || dotaz.trim().length < 2) return;
    if (!r.length) { box.appendChild(el("p", { class: "muted" }, "Nic nenalezeno.")); return; }
    r.forEach((x) => box.appendChild(el("a", { class: "odkaz-karta", href: `#pravidla/${encodeURIComponent(x.soubor)}/${encodeURIComponent(x.kotva)}` },
      `<b>${esc(x.nadpis)}</b><span>${esc(x.ukazka)}</span><span class="mini">${esc(nadpisSouboru(kb, x.soubor))}</span>`)));
  }

  TR.TITLES.pravidla = "Pravidla trenérů";
  TR.FRESH.add("pravidla");
  TR.VIEWS.pravidla = function (root, cesta) {
    const kb = TRL.stav.balicek.kb || {};
    const casti = String(cesta || "").split("/").map((x) => decodeURIComponent(x));
    let soubor = kb[casti[0]] !== undefined ? casti[0] : null;
    let cil = soubor ? casti[1] || "" : "";
    let dotaz = soubor ? "" : casti[0] || "";
    if (!soubor && ID_PRAVIDLA.test(dotaz)) {                     // #pravidla/TRE-12 → rovnou řádek pravidla
      const s = souborPravidla(kb, dotaz);
      if (s) { soubor = s; cil = "pravidlo-" + dotaz; dotaz = ""; }
    }
    const hledani = card(root, "c12 hledani-kb");
    const vstup = el("input", { type: "search", placeholder: "hledat pravidlo, např. TRE-12 nebo únava", "aria-label": "hledat v pravidlech", value: dotaz });
    const l = el("label", { class: "pole" });
    l.appendChild(vstup);
    hledani.appendChild(l);
    const box = el("div", { class: "vysledky" });
    hledani.appendChild(box);
    let cas = null;
    vstup.addEventListener("input", () => { clearTimeout(cas); cas = setTimeout(() => vysledky(box, kb, vstup.value), 200); });
    vysledky(box, kb, dotaz);

    if (soubor) {
      const c = card(root, "c12 kb-text");
      c.appendChild(el("p", {}, '<a href="#pravidla">← všechny části</a>'));
      c.appendChild(vykresli(kb[soubor]));
      if (cil) {
        requestAnimationFrame(() => {
          const t = c.querySelector("#" + CSS.escape(cil));
          if (t) { t.classList.add("zvyrazneno"); t.scrollIntoView({ block: "center" }); }
        });
      }
      return `${encodeURIComponent(soubor)}${cil ? "/" + encodeURIComponent(cil) : ""}`;
    }
    if (!dotaz) {
      const c = card(root, "c12", "Části knowledge base");
      if (!Object.keys(kb).length) c.appendChild(el("p", { class: "muted" }, "Balíček neobsahuje texty pravidel."));
      const m = el("div", { class: "rozcestnik" });
      Object.keys(kb).sort().forEach((s) => m.appendChild(el("a", { class: "odkaz-karta", href: "#pravidla/" + encodeURIComponent(s) },
        `<b>${esc(nadpisSouboru(kb, s))}</b><span>${esc(s)}</span>`)));
      c.appendChild(m);
    }
    return dotaz ? encodeURIComponent(dotaz) : "";
  };
})();
