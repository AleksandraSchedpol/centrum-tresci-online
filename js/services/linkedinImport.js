/* Import wyników postów z eksportu LinkedIn (Statystyki strony > Treści > Eksportuj).
   Czyta oryginalny plik .xls (bez bibliotek: kontener CFB i zapis BIFF8) albo arkusz „Wszystkie publikacje” zapisany jako CSV
   (przecinek lub średnik, UTF-8 lub Windows-1250). LinkedIn nie podaje zasięgu pojedynczego posta, tylko wyświetlenia:
   pole reach zostaje puste (kolumna „Odbiorcy” to tekst „Wszyscy obserwujący”, nie liczba osób).
   Dokładny czas publikacji jest zapisany w identyfikatorze z linku (najstarsze bity to milisekundy UTC); kolumna daty służy do kontroli.
   Plik jest czytany w przeglądarce i nigdzie nie jest wysyłany. */
CT.linkedinImport = (() => {
  /* ---------- .xls: strumień „Workbook” z kontenera CFB ---------- */
  function workbookStream(buf) {
    const u8 = new Uint8Array(buf); const dv = new DataView(buf);
    const bad = () => new Error("Nie udało się odczytać pliku .xls. Pobierz go ponownie z LinkedIna albo zapisz arkusz jako CSV.");
    if (u8.length < 1536) throw bad();
    const size = 1 << dv.getUint16(0x1E, true); const per = size / 4; const at = (s) => (s + 1) * size;
    const END = 0xFFFFFFFA; /* wartości od FFFFFFFB w górę to znaczniki, nie sektory */
    const fatSecs = [];
    for (let i = 0; i < 109; i++) { const s = dv.getUint32(0x4C + i * 4, true); if (s < END) fatSecs.push(s); }
    for (let s = dv.getUint32(0x44, true), n = 0; s < END && n < 10000; n++) {
      for (let i = 0; i < per - 1; i++) { const x = dv.getUint32(at(s) + i * 4, true); if (x < END) fatSecs.push(x); }
      s = dv.getUint32(at(s) + (per - 1) * 4, true);
    }
    const next = (s) => { const f = fatSecs[Math.floor(s / per)]; return f == null ? 0xFFFFFFFE : dv.getUint32(at(f) + (s % per) * 4, true); };
    const read = (start, len) => {
      const out = []; const max = Math.ceil(u8.length / size);
      for (let s = start, n = 0; s < END && n <= max; s = next(s), n++) out.push(u8.subarray(at(s), at(s) + size));
      const all = new Uint8Array(out.reduce((a, x) => a + x.length, 0)); let o = 0; out.forEach((x) => { all.set(x, o); o += x.length; });
      return len == null ? all : all.subarray(0, len);
    };
    const dir = read(dv.getUint32(0x30, true)); const dd = new DataView(dir.buffer, dir.byteOffset, dir.length);
    for (let o = 0; o + 128 <= dir.length; o += 128) {
      const n = dd.getUint16(o + 64, true); let name = "";
      for (let i = 0; i < n - 2; i += 2) name += String.fromCharCode(dd.getUint16(o + i, true));
      if (/^(workbook|book)$/i.test(name)) { const len = dd.getUint32(o + 120, true); if (len < 4096) throw bad(); return read(dd.getUint32(o + 116, true), len); }
    }
    throw bad();
  }

  /* ---------- BIFF8: arkusze jako tablice wierszy ---------- */
  function readXls(buf) {
    const b = workbookStream(buf); const dv = new DataView(b.buffer, b.byteOffset, b.length);
    const recs = [];
    for (let o = 0; o + 4 <= b.length;) { const t = dv.getUint16(o, true); const len = dv.getUint16(o + 2, true); if (o + 4 + len > b.length) break; recs.push({ t, at: o, p: o + 4, len }); o += 4 + len; }
    const chars = (p, n, wide) => { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(wide ? dv.getUint16(p + i * 2, true) : b[p + i]); return s; };
    /* Wspólna tablica tekstów. Tekst może przechodzić do rekordu CONTINUE, który zaczyna się wtedy nowym bajtem kodowania. */
    const sst = []; const si = recs.findIndex((r) => r.t === 0xFC);
    if (si >= 0) {
      const segs = [recs[si]]; for (let i = si + 1; i < recs.length && recs[i].t === 0x3C; i++) segs.push(recs[i]);
      let k = 0; let p = segs[0].p + 8; const total = dv.getUint32(segs[0].p + 4, true); const end = () => segs[k].p + segs[k].len;
      const hop = () => { k++; if (k >= segs.length) throw new Error("Plik .xls jest niepełny."); p = segs[k].p; };
      const skip = (n) => { while (n > 0) { if (p >= end()) hop(); const x = Math.min(n, end() - p); p += x; n -= x; } };
      for (let i = 0; i < total; i++) {
        if (p >= end()) hop();
        let n = dv.getUint16(p, true); const fl = b[p + 2]; p += 3; let wide = fl & 1; let runs = 0; let ext = 0; let s = "";
        if (fl & 8) { runs = dv.getUint16(p, true); p += 2; } if (fl & 4) { ext = dv.getUint32(p, true); p += 4; }
        while (n > 0) {
          if (p >= end()) { hop(); wide = b[p] & 1; p++; }
          const x = Math.min(n, wide ? (end() - p) >> 1 : end() - p); if (x <= 0) throw new Error("Plik .xls jest niepełny.");
          s += chars(p, x, wide); p += wide ? x * 2 : x; n -= x;
        }
        skip(runs * 4 + ext); sst.push(s);
      }
    }
    const rk = (v) => { let x; if (v & 2) x = v >> 2; else { const t = new DataView(new ArrayBuffer(8)); t.setUint32(4, v & 0xFFFFFFFC, true); x = t.getFloat64(0, true); } return v & 1 ? x / 100 : x; };
    const byAt = new Map(recs.map((r, i) => [r.at, i]));
    return recs.filter((r) => r.t === 0x85).map((bs) => {
      const rows = []; const put = (r, c, v) => { (rows[r] = rows[r] || [])[c] = String(v); };
      for (let i = (byAt.get(dv.getUint32(bs.p, true)) ?? recs.length) + 1; i < recs.length && recs[i].t !== 0x0A; i++) {
        const { t, p, len } = recs[i]; if (![0xFD, 0x203, 0x27E, 0xBD, 0x204].includes(t)) continue;
        const r = dv.getUint16(p, true); const c = dv.getUint16(p + 2, true);
        if (t === 0xFD) put(r, c, sst[dv.getUint32(p + 6, true)] ?? "");
        else if (t === 0x203) put(r, c, dv.getFloat64(p + 6, true));
        else if (t === 0x27E) put(r, c, rk(dv.getInt32(p + 6, true)));
        else if (t === 0x204) put(r, c, chars(p + 9, dv.getUint16(p + 6, true), b[p + 8] & 1));
        else for (let j = 0; j < (len - 6) / 6; j++) put(r, c + j, rk(dv.getInt32(p + 4 + j * 6 + 2, true)));
      }
      return { name: chars(bs.p + 8, b[bs.p + 6], b[bs.p + 7] & 1), rows: Array.from(rows, (r) => Array.from(r || [], (x) => x ?? "")) };
    });
  }

  /* ---------- pozycje ---------- */
  const clean = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const toNum = (s) => { const t = String(s == null ? "" : s).replace(/[\s\u00A0]/g, "").replace(",", "."); return /^\d+(\.\d+)?$/.test(t) ? Math.round(Number(t)) : null; };
  const headRow = (rows, name) => rows.slice(0, 10).findIndex((r) => r.some((c) => clean(c) === name));
  /* Czas z identyfikatora LinkedIn: id >> 22 = milisekundy UTC. */
  function timeOf(id) {
    const ms = Number(BigInt(id) >> 22n); const d = new Date(ms);
    if (!(ms > Date.UTC(2010, 0, 1) && ms < Date.now() + 864e5)) return null;
    const o = {}; new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).forEach((p) => { o[p.type] = p.value; });
    return { iso: d.toISOString(), date: `${o.year}-${o.month}-${o.day}`, time: `${o.hour}:${o.minute}` };
  }
  const idOf = (url) => { const m = /(?:activity|share|ugcPost)[:-](\d{15,20})/i.exec(String(url || "")); return m ? m[1] : ""; };
  const formatOf = (s) => (/wideo|video|film/i.test(s) ? "Wideo" : /artyku|article/i.test(s) ? "Artykuł" : /dokument|document/i.test(s) ? "Dokument (PDF)" : "Post");

  function fromRows(rows) {
    const h = headRow(rows, "Link do publikacji"); if (h < 0) return null;
    const head = rows[h].map(clean); const ix = (n) => head.indexOf(n);
    /* „Wyświetlenia” występuje dwa razy: pierwsza kolumna to wyświetlenia posta, druga to odtworzenia wideo. indexOf bierze pierwszą. */
    const col = { title: ix("Tytuł publikacji"), link: ix("Link do publikacji"), kind: ix("Rodzaj publikacji"), date: ix("Data utworzenia"), impressions: ix("Wyświetlenia"), clicks: ix("Kliknięcia"), reactions: ix("Polecenia"), comments: ix("Komentarze"), shares: ix("Ponowne publikacje"), type: ix("Rodzaj treści") };
    const miss = [["title", "Tytuł publikacji"], ["impressions", "Wyświetlenia"], ["reactions", "Polecenia"]].filter(([k]) => col[k] < 0).map(([, n]) => n);
    if (miss.length) return { items: [], skipped: [], error: `Brakuje kolumn: ${miss.join(", ")}.` };
    const items = []; const skipped = [];
    rows.slice(h + 1).forEach((r, n) => {
      const g = (k) => (col[k] >= 0 && r[col[k]] != null ? String(r[col[k]]).trim() : ""); if (!r.some((c) => clean(c))) return;
      const row = h + n + 2; const id = idOf(g("link")); const t = id && timeOf(id);
      if (!t) { skipped.push({ row, why: "brak czytelnego linku do posta" }); return; }
      if (/sponsor/i.test(g("kind"))) { skipped.push({ row, why: "post sponsorowany" }); return; }
      items.push({ liPostId: id, link: g("link"), textRaw: g("title"), format: formatOf(g("type")), fileDate: g("date"), ...t,
        metrics: { impressions: toNum(g("impressions")), reactions: toNum(g("reactions")), comments: toNum(g("comments")), shares: toNum(g("shares")), clicks: toNum(g("clicks")) } });
    });
    return { items, skipped };
  }

  /* Zwraca { fileName, items, skipped, error, linkedin }. linkedin: czy plik w ogóle pochodzi z LinkedIna. */
  function read(buf, fileName) {
    const u = new Uint8Array(buf); const res = (o) => ({ fileName, items: [], skipped: [], linkedin: false, ...o });
    if (u[0] === 0x50 && u[1] === 0x4B) return res({ error: "To plik .xlsx. Wczytaj oryginalny plik .xls pobrany z LinkedIna albo zapisz arkusz „Wszystkie publikacje” jako CSV." });
    let sheets; let lossy = false; /* lossy: CSV w Windows-1250, w którym Excel zamienił emoji na „?” */
    if (u[0] === 0xD0 && u[1] === 0xCF) { try { sheets = readXls(buf); } catch (e) { return res({ error: e.message }); } }
    else { const t = CT.taskImport.decode(buf); lossy = t.enc !== "UTF-8"; sheets = [{ name: "", rows: CT.taskImport.parseCsv(t.text).rows }]; }
    for (const s of sheets) { const r = fromRows(s.rows); if (r) { r.items.forEach((it) => { it.lossy = lossy && it.textRaw.includes("?"); }); return res({ ...r, linkedin: true }); } }
    if (sheets.some((s) => headRow(s.rows, "Wyświetlenia (organiczne)") >= 0)) return res({ linkedin: true, daily: true, error: "To zestawienie dzienne całej strony, bez podziału na posty. Wczytaj plik z drugiego arkusza („Wszystkie publikacje”) albo od razu oryginalny plik .xls." });
    return res({ error: "To nie wygląda na eksport treści z LinkedIna (brak kolumny „Link do publikacji”)." });
  }

  /* Ten sam post z kilku plików: zostają wyniki z większą liczbą wyświetleń (nowszy eksport), a przy równych treść z emoji. */
  function merge(results) {
    const map = new Map();
    results.forEach((r) => r.items.forEach((it) => { const o = map.get(it.liPostId); const d = o ? (it.metrics.impressions || 0) - (o.metrics.impressions || 0) : 1; if (d > 0 || (d === 0 && o.lossy)) map.set(it.liPostId, it); }));
    return [...map.values()].sort((a, b) => a.iso.localeCompare(b.iso));
  }
  return { read, readXls, merge, idOf, timeOf };
})();
