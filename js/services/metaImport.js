/* Import postów z eksportu CSV z Meta Business Suite.
   Czyta: identyfikator posta, nazwę strony, tytuł, opis, czas publikacji, link i typ oraz (opcjonalnie) wartości łączne wyników:
   zasięg („Odbiorcy”), wyświetlenia, reakcje, komentarze, udostępnienia, kliknięcia. Wyniki tylko z wierszy „Cały okres”.
   Kolumna „Czas publikacji” jest w czasie Pacyfiku (America/Los_Angeles), nie warszawskim (kalibracja: film z 1.12.2026
   miał w pliku 07:00, a opublikowano go 16:00 w Warszawie). Przeliczamy przez UTC, żeby uwzględnić czas letni po obu stronach.
   Plik jest czytany w przeglądarce i nigdzie nie jest wysyłany; do bazy trafiają dopiero wybrane posty po zatwierdzeniu. */
CT.metaImport = (() => {
  /* Parser CSV (RFC 4180): cudzysłowy, "" jako cudzysłów, przecinki i nowe linie wewnątrz pól, BOM. */
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const rows = []; let row = []; let f = ""; let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; if (row.length > 1 || row[0] !== "") rows.push(row); row = []; }
      else f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows;
  }

  /* Czas lokalny w strefie -> chwila UTC (ms). Dwa przybliżenia wystarczą, także przy zmianie czasu. */
  const dtfCache = {};
  function parts(ms, tz) {
    const f = dtfCache[tz] || (dtfCache[tz] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }));
    const o = {}; f.formatToParts(new Date(ms)).forEach((p) => { if (p.type !== "literal") o[p.type] = p.value; });
    return o;
  }
  function zonedToUtc(y, mo, d, h, mi, tz) {
    const naive = Date.UTC(y, mo - 1, d, h, mi);
    let guess = naive;
    for (let i = 0; i < 2; i++) {
      const p = parts(guess, tz);
      const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
      guess += naive - shown;
    }
    return guess;
  }
  /* "MM/DD/YYYY HH:MM" (Pacyfik) -> { iso (UTC), date "RRRR-MM-DD" i time "GG:MM" w Europe/Warsaw }. */
  function convertTime(s, srcTz) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})/.exec((s || "").trim());
    if (!m) return null;
    const ms = zonedToUtc(+m[3], +m[1], +m[2], +m[4], +m[5], srcTz || "America/Los_Angeles");
    const p = parts(ms, "Europe/Warsaw");
    return { iso: new Date(ms).toISOString(), date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  }

  const stripDia = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L");
  const norm = (s) => stripDia(s).toLowerCase().replace(/[^a-z0-9]/g, "");

  /* Wyniki posta. Tylko wartości łączne („Data” = „Cały okres”): przy rozbiciu na dni sumy byłyby niepełne, więc pomijamy.
     Puste pole = brak danych (null), nie zero. „Odbiorcy” to zasięg, „Wyświetlenia” to wyświetlenia. Zapisania Meta nie podaje. */
  const toNum = (s) => { const t = String(s == null ? "" : s).replace(/\s| /g, "").replace(",", "."); if (t === "" || !/^-?\d+(\.\d+)?$/.test(t)) return null; const n = Number(t); return n >= 0 ? Math.round(n) : null; };
  function metricsOf(g, col) {
    if (col.scope >= 0 && !/ca[łl]y okres/i.test(g(col.scope))) return null;
    const m = { reach: toNum(g(col.reach)), impressions: toNum(g(col.impressions)), reactions: toNum(g(col.reactions)), comments: toNum(g(col.comments)), shares: toNum(g(col.shares)), clicks: toNum(g(col.clicks)) };
    return Object.values(m).some((x) => x != null) ? m : null;
  }

  /* Kolumny po nazwie (nagłówki są po polsku i różnią się między plikami). */
  function readMeta(text, fileName) {
    const rows = parseCSV(text); if (rows.length < 2) return { fileName, items: [], skipped: [], error: "Plik jest pusty." };
    const head = rows[0].map((h) => h.trim()); const ix = (name) => head.indexOf(name);
    const col = { id: ix("Identyfikator posta"), page: ix("Nazwa strony"), title: ix("Tytuł"), desc: ix("Opis"), when: ix("Czas publikacji"), link: ix("Link bezpośredni"), type: ix("Typ posta"), dur: ix("Czas trwania (s)"),
      scope: ix("Data"), impressions: ix("Wyświetlenia"), reach: ix("Odbiorcy"), reactions: ix("Reakcje"), comments: ix("Komentarze"), shares: ix("Udostępnienia"), clicks: ix("Całkowita liczba kliknięć") };
    if (col.id < 0 || col.when < 0 || col.page < 0) return { fileName, items: [], skipped: [], error: "To nie wygląda na eksport postów z Meta Business Suite (brak kolumn: identyfikator, strona, czas publikacji)." };
    const items = []; const skipped = [];
    rows.slice(1).forEach((r, n) => {
      const g = (i) => (i >= 0 && r[i] != null ? r[i].trim() : "");
      const id = g(col.id);
      if (!/^\d+$/.test(id)) { skipped.push({ row: n + 2, why: "brak identyfikatora posta" }); return; }
      const t = convertTime(g(col.when)); if (!t) { skipped.push({ row: n + 2, id, why: "nieczytelna data publikacji" }); return; }
      const title = g(col.title); const desc = g(col.desc);
      items.push({ metaPostId: id, page: g(col.page), titleRaw: title, descRaw: desc, link: g(col.link), type: g(col.type), duration: Number(g(col.dur)) || 0, when: g(col.when), ...t, file: fileName, metrics: metricsOf(g, col) });
    });
    return { fileName, items, skipped };
  }

  /* Temat i treść. W eksporcie Meta przy zwykłych postach długi tekst bywa w „Tytuł”, a „Opis” jest pusty.
     Gdy jest tylko jedno z pól, treść = ono, a temat = pierwsze zdanie (do 80 znaków). */
  function shortTitle(s) {
    const one = s.replace(/\s+/g, " ").trim();
    const m = /^(.{12,80}?[.!?…])(\s|$)/.exec(one);
    if (m) return m[1];
    return one.length <= 80 ? one : one.slice(0, 77).replace(/\s+\S*$/, "") + "…";
  }
  function topicAndText(it) {
    const t = it.titleRaw, d = it.descRaw;
    if (t && d) return { title: t, text: d };
    const body = t || d;
    if (!body) return { title: "Bez tytułu", text: "" };
    if (body.length <= 80 && !body.includes("\n")) return { title: body, text: d ? d : "" };
    return { title: shortTitle(body), text: body };
  }
  function formatOf(it) {
    if (/film|wideo|video/i.test(it.type)) return it.duration && it.duration <= 90 ? "Reels" : "Wideo";
    return "Post";
  }

  /* Łączy pozycje z kilku plików: ten sam identyfikator = jeden post (późniejszy plik nadpisuje wcześniejszy). */
  function merge(results) {
    const map = new Map(); let dup = 0;
    /* Wartości łączne rosną w czasie, więc z dwóch plików bierzemy wyniki z większą liczbą wyświetleń (nowszy eksport). */
    results.forEach((r) => r.items.forEach((it) => {
      const old = map.get(it.metaPostId);
      if (old) { dup++; const keep = old.metrics && (!it.metrics || (old.metrics.impressions || 0) > (it.metrics.impressions || 0)); if (keep) it = { ...it, metrics: old.metrics }; }
      map.set(it.metaPostId, it);
    }));
    return { items: [...map.values()].sort((a, b) => a.iso.localeCompare(b.iso)), duplicates: dup };
  }
  /* Dopasowanie nazwy strony z Meta do kanału aplikacji (platforma Facebook, nazwa zawiera nazwę strony). */
  function matchChannel(page, channels) {
    const p = norm(page).replace(/pl$/, ""); if (!p) return "";
    const hit = channels.find((c) => (c.platform === "facebook") && norm(c.name).includes(p));
    return hit ? hit.id : "";
  }
  return { parseCSV, convertTime, readMeta, merge, topicAndText, formatOf, matchChannel };
})();
