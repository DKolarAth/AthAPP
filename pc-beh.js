"use strict";
// Tenhle soubor má i telefon: bere si z něj jen postavu (TR.bezec), stadion si kreslí sám.
// Běžec a stadion: postava z kloubů, která při přepnutí obrazovky nebo odškrtnutí vyběhne a zase se zastaví. Stejná postava běží v souboji závodů.
(function () {
  const T = window.TR, { svg } = T;
  const R = Math.PI / 180, bod = (x, y, u, d) => [x + Math.sin(u * R) * d, y + Math.cos(u * R) * d];   // úhel od svislice dolů, dopředu kladný

  // ---------- krok sprintu po klíčových polohách jedné nohy (0 = došlap) ----------
  const FAZE = [0, .1, .22, .32, .46, .6, .72, .87], KYCEL = [26, 6, -26, -29, 4, 52, 70, 48], KOLENO = [18, 34, 20, 62, 122, 112, 74, 26], SPICKA = [8, -20, 24, 30, 20, 6, 0, 4];
  function klic(h, p) {   // plynule mezi polohami, dokola
    p = ((p % 1) + 1) % 1; const n = FAZE.length; let i = n - 1; while (i > 0 && FAZE[i] > p) i--;
    const d = FAZE[(i + 1) % n] + (i === n - 1 ? 1 : 0), t = (p - FAZE[i]) / (d - FAZE[i]), a = h[(i + n - 1) % n], b = h[i], c = h[(i + 1) % n], e = h[(i + 2) % n];
    return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a)));
  }
  function kapsle(a, ra, b, rb, bri = 0) {   // zúžený díl těla, bri = vyklenutí svalu
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l, f = (v) => v.toFixed(2);
    const q = (s) => `${f((a[0] + b[0]) / 2 - y * s * (ra + rb + bri) / 1.9)} ${f((a[1] + b[1]) / 2 + x * s * (ra + rb + bri) / 1.9)}`;
    return `M${f(a[0] - y * ra)} ${f(a[1] + x * ra)}Q${q(1)} ${f(b[0] - y * rb)} ${f(b[1] + x * rb)}A${rb} ${rb} 0 0 0 ${f(b[0] + y * rb)} ${f(b[1] - x * rb)}Q${q(-1)} ${f(a[0] + y * ra)} ${f(a[1] - x * ra)}A${ra} ${ra} 0 0 0 ${f(a[0] - y * ra)} ${f(a[1] + x * ra)}Z`;
  }
  function bezec(o = {}) {   // výška postavy 100 jednotek, počátek na zemi pod kyčlí
    const g = svg("g", { class: "bezec" + (o.duch ? " duch" : "") }), dil = (c) => { const p = svg("path", { class: c }); g.appendChild(p); return p; };
    const stin = svg("ellipse", { class: "b-stin", cx: 0, cy: 1, rx: 20, ry: 2.6 }); g.appendChild(stin);
    const ruka = (t) => ({ p: dil("b-kuze" + t), l: dil("b-kuze" + t) }), noha = (t) => ({ l: dil("b-kuze" + t), s: dil("b-kuze" + t), k: dil("b-trenky" + t), b: dil("b-bota" + t) });
    const r2 = ruka(" vzadu"), n2 = noha(" vzadu"), krk = dil("b-kuze"), tric = dil("b-dres"), n1 = noha(""), panev = dil("b-trenky"), hl = svg("g", {}), r1 = ruka("");
    hl.innerHTML = '<path class="b-kuze" d="M-5.6 -1C-6 -7 -3 -10 1 -9.6C5 -9.2 6.6 -6 6.2 -2.4L7.6 .6L6.2 1.4C6.2 4.4 5 6.6 2.4 6.6C-2 6.6 -5.2 4 -5.6 -1Z"/><path class="b-vlasy" d="M6.4 -4.6C6.6 -9.6 3 -11.8 -1 -11C-6 -10.4 -8.2 -6 -7 -1C-6.6 1 -5.6 2.4 -4.4 3L-3.4 -1.4C-3 -3 -1.6 -2.8 -1.6 -4.8C1 -4.2 4 -4.8 6.4 -4.6Z"/>';
    g.insertBefore(hl, tric);
    g.krok = (p, k = 1) => {   // p = fáze kroku, k = 0 stojí, 1 běží naplno
      const m = (a, b) => a * (1 - k) + b * k, naklon = m(1, 9), nohy = [0, .5].map((q, i) => {
        const th = m(i ? 3 : -3, klic(KYCEL, p + q)), sh = th - m(3, klic(KOLENO, p + q)), sp = m(90, sh + 90 - klic(SPICKA, p + q));
        const kol = bod(0, 0, th, 24.5), kot = bod(...kol, sh, 23.5), pal = bod(...kot, sp, 10), pat = bod(...kot, sp - 90, 4); return { th, sh, sp, kol, kot, dno: Math.max(pal[1] + 3, pat[1]) };
      });
      const let_ = k * 3.2 * Math.max(0, Math.sin((p * 2 - .22) * 2 * Math.PI)), H = -(Math.max(nohy[0].dno, nohy[1].dno) + let_), po = (b) => [b[0], b[1] + H];
      const ram = [Math.sin(naklon * R) * 27, H - Math.cos(naklon * R) * 27], usi = [ram[0] + Math.sin(naklon * R) * 13, ram[1] - Math.cos(naklon * R) * 13];
      stin.setAttribute("rx", 20 - let_ * 1.6);
      [[n1, nohy[0]], [n2, nohy[1]]].forEach(([d, n]) => {
        const ky = [0, H], kol = po(n.kol), kot = po(n.kot), pul = [kol[0] * .56, H + (kol[1] - H) * .56];
        d.s.setAttribute("d", kapsle(ky, 6.2, kol, 4, 2.6)); d.k.setAttribute("d", kapsle(ky, 7, pul, 6.7, 1)); d.l.setAttribute("d", kapsle(kol, 3.9, kot, 2.3, 2.2));
        d.b.setAttribute("d", "M-4.4 -3.4Q-5.6 2.4 -4.2 4H9.2Q12.6 4 10.8 1.2Q6.4 -.4 3.2 -4Z"); d.b.setAttribute("transform", `translate(${kot[0].toFixed(2)} ${kot[1].toFixed(2)}) rotate(${(90 - n.sp).toFixed(1)})`);
      });
      [[r1, p + .5], [r2, p]].forEach(([d, q], i) => {   // paže jde proti noze na stejné straně
        const c = Math.cos(2 * Math.PI * (q - .72)), a = m(i ? 6 : -4, -10 + 50 * c), l = a + m(12, 96 + 14 * c), lok = bod(...ram, a, 16), za = bod(...lok, l, 17);
        d.p.setAttribute("d", kapsle(ram, 3.9, lok, 2.9, .8)); d.l.setAttribute("d", kapsle(lok, 2.9, za, 2.3, .8));
      });
      krk.setAttribute("d", kapsle(ram, 3.4, usi, 2.8)); tric.setAttribute("d", kapsle([0, H + 1], 6.6, [ram[0] - .4, ram[1] + 4], 7.6, 1.4));
      panev.setAttribute("d", kapsle([ram[0] * .1, H - 3], 6.6, [0, H + 1], 7)); hl.setAttribute("transform", `translate(${usi[0].toFixed(2)} ${(usi[1] - 1.5).toFixed(2)}) rotate(${(naklon * .4).toFixed(1)})`);
    };
    g.krok(o.faze || 0, o.k ?? 0);
    return g;
  }

  T.bezec = bezec;
  if (!T.pc) return;
  const klid = T.pc.klid;

  // ---------- stadion: vrstvy ujíždějí různou rychlostí ----------
  const S = document.getElementById("stadion"), VRSTVY = [[".v-mraky", .06, 1400], [".v-tribuna", .3, 480], [".v-draha", 1, 180]].map(([q, r, per]) => [S.querySelector(q), r, per]);
  (function lide() {
    const g = S.querySelector("#lide"), b = ["#fff", "#ffd45c", "#ff7a59", "#7fc4ff", "#f4f7fd", "#ffb3c1"];
    let h = "", n = 7; const nah = () => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < 5; r++) for (let x = 0; x < 48; x++) if (nah() > .16) h += `<circle cx="${x * 10 + (r % 2 ? 5 : 0) + nah() * 2}" cy="${6 + r * 10}" r="3.1" fill="${b[Math.floor(nah() * b.length)]}"/>`;
    g.innerHTML = h;
  })();
  const ja = bezec(); S.querySelector("#ja").appendChild(ja);
  let posun = 0, faze = 0, v = 0, do_ = 0, t0 = 0, bezi = false;
  function snimek(t) {
    const dt = Math.min(.05, (t - t0) / 1000); t0 = t;
    v += ((t < do_ ? 1 : 0) - v) * Math.min(1, dt * (t < do_ ? 5 : 3.4)); if (t >= do_ && v < .02) v = 0;
    posun += v * 620 * dt; faze += (v ? .9 + v * 1.3 : 0) * dt * Math.min(1, v * 3);
    VRSTVY.forEach(([e, r, per]) => e.setAttribute("transform", `translate(${-((posun * r) % per).toFixed(1)} 0)`));
    ja.krok(faze, Math.min(1, v * 1.25));
    if (v || t < do_) requestAnimationFrame(snimek); else bezi = false;
  }
  T.pc.sprint = (ms = 1500) => {
    if (klid) return; do_ = Math.max(do_, performance.now() + ms);
    if (!bezi) { bezi = true; t0 = performance.now(); requestAnimationFrame(snimek); }
  };
  T.pc.bezec = bezec;
  document.getElementById("bez").addEventListener("click", () => T.pc.sprint(2600));
})();
