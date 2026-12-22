// Základní pomůcky logiky trenéra: datum, zaokrouhlování, medián.
// Všechno visí na jednom objektu window.TRL („trenér – logika“), bez modulů a knihoven.
(function () {
  "use strict";
  const TRL = (window.TRL = window.TRL || {});

  // Dnešní datum "RRRR-MM-DD" podle místního času, nikdy podle UTC.
  // (toISOString() by mezi půlnocí a 1–2 h ráno vrátil včerejšek.)
  // Bez časového pásma bere pásmo telefonu – na soustředění v zahraničí tedy tamní den.
  TRL.dnesMistne = function (ted, pasmo) {
    const d = ted || new Date();
    const f = new Intl.DateTimeFormat("en-CA", {
      timeZone: pasmo || undefined, year: "numeric", month: "2-digit", day: "2-digit",
    });
    const c = {};
    f.formatToParts(d).forEach((p) => { c[p.type] = p.value; });
    return c.year + "-" + c.month + "-" + c.day;
  };

  // Místní čas „RRRR-MM-DDTHH:MM:SS“ (bez časového pásma) – pro `upraveno`, `zapsano`, `vytvoreno`.
  TRL.casMistne = function (ted) {
    const d = ted || new Date();
    const p = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };

  // iOS často vrátí aplikaci z paměti bez načtení: když se mezitím změnil den, `akce` aplikaci načte znovu
  // (jinak by check-in i trénink šly ke včerejšku). Vrací obsluhu pro visibilitychange/pageshow.
  TRL.hlidejDen = function (stav, dnesFn, akce) {
    let probiha = false;
    return function () {
      if (probiha || !stav || stav.test || !stav.dnes) return;
      if ((dnesFn || TRL.dnesMistne)() !== stav.dnes) { probiha = true; akce(); }
    };
  };

  // Obal asynchronní akce (uložení): další volání, dokud předchozí běží, se ignoruje – dvojí klepnutí
  // na „Uložit“ nesmí zapsat trénink dvakrát.
  TRL.jednou = function (fn) {
    let bezi = null;
    return function () {
      if (bezi) return bezi;
      bezi = Promise.resolve().then(() => fn.apply(this, arguments)).finally(() => { bezi = null; });
      return bezi;
    };
  };

  // Nový jedinečný identifikátor záznamu (UUID).
  TRL.noveId = function () {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  };

  // Posun data o n dní. Počítá v UTC, takže změna letního času nic nerozhodí.
  TRL.posun = function (iso, n) {
    const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 86400000;
    return new Date(t).toISOString().slice(0, 10);   // tady je UTC správně – je to jen kalendářní výpočet
  };

  // Rozdíl dvou dat ve dnech (b − a).
  TRL.rozdilDni = function (a, b) {
    return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
  };

  // Zaokrouhlení přesně jako Python round(x, n): polovina k sudé číslici a podle skutečné
  // binární hodnoty čísla (2.675 je ve skutečnosti 2.67499…, proto → 2.67).
  // toFixed(100) vrátí přesný desetinný rozvoj, zaokrouhlíme ho ručně.
  TRL.pyRound = function (x, n) {
    n = n || 0;
    if (typeof x !== "number" || !isFinite(x)) return x;
    const zaporne = x < 0;
    const [cela, desetinna] = Math.abs(x).toFixed(100).split(".");
    const cislice = cela + desetinna.slice(0, n);        // číslo vynásobené 10^n bez zbytku
    const zbytek = desetinna.slice(n);
    let nahoru;
    if (zbytek[0] > "5") nahoru = true;
    else if (zbytek[0] < "5") nahoru = false;
    else if (/[1-9]/.test(zbytek.slice(1))) nahoru = true;
    else nahoru = Number(cislice[cislice.length - 1]) % 2 === 1;   // přesně polovina → k sudé
    const v = Number(BigInt(cislice) + (nahoru ? 1n : 0n)) / Math.pow(10, n);
    return zaporne ? -v : v;
  };

  TRL.median = function (hodnoty) {
    const s = hodnoty.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  TRL.prumer = function (hodnoty) {
    return hodnoty.reduce((a, b) => a + b, 0) / hodnoty.length;
  };

  // Malá písmena bez diakritiky – stejně jako Python _norm (NFD + odstranění háčků a čárek).
  TRL.bezDiakritiky = function (s) {
    return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
  };

  // Python dict.get(k) vrací None i pro chybějící klíč; v JS sjednotíme undefined na null.
  TRL.hodnota = function (obj, klic) {
    const v = obj ? obj[klic] : null;
    return v === undefined ? null : v;
  };
})();
