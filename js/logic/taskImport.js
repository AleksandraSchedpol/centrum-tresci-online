/* Import zadań z pliku CSV (arkusz „Zadania” z szablonu wsadu, zapisany jako CSV).
   Czysta logika bez dostępu do danych: parse(text) zwraca zadania gotowe do zapisu, listę błędów i ostrzeżeń.
   Zapis robi CT.repo.applyTaskImport. */
CT.taskImport = (() => {
  const C = () => CT.config;
  const MAX_ROWS = 3000;

  /* Dekodowanie bajtów pliku: UTF-8, a gdy się nie uda, Windows-1250 (starszy Excel). */
  function decode(buf) {
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(buf), enc: "UTF-8" }; }
    catch (e) { return { text: new TextDecoder("windows-1250").decode(buf), enc: "Windows-1250" }; }
  }

  /* Parser CSV (cudzysłowy, znaki nowej linii w polach, separator wykrywany z nagłówka). */
  function parseCsv(text) {
    text = text.replace(/^﻿/, "");
    const first = text.split(/\r?\n/, 1)[0] || "";
    const count = (ch) => first.split(ch).length - 1;
    const delim = [[";", count(";")], ["\t", count("\t")], [",", count(",")]].sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; rows.push(row); row = []; }
      else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return { rows, delim };
  }

  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/[^a-z0-9+]+/g, " ").trim();
  const HEADERS = {
    nr: ["nr"], par: ["nr nadrzednego", "nadrzedny"], group: ["grupa"], title: ["nazwa zadania", "nazwa", "zadanie"],
    status: ["status"], priority: ["priorytet realizacji", "priorytet"], taskBrand: ["marka"], direction: ["kierunek"],
    type: ["typ zadania", "typ"], salesChannel: ["kanal"], hard: ["nieprzekladalne bez zgody", "nieprzekladalne"],
    partner: ["nazwa partnera", "partner"], requester: ["osoba zlecajaca", "zlecajacy"], www: ["strona internetowa", "www"],
    effort: ["zaangazowanie dzienne godz", "zaangazowanie dzienne"], description: ["opis"], done: ["wykonane"],
    due: ["termin zakonczenia", "termin"], eta: ["nowy termin zakonczenia"], start: ["data rozpoczecia", "rozpoczecie", "start"],
  };
  const YES = ["tak", "t", "1", "x", "yes", "true", "prawda"];
  const isYes = (v) => YES.includes(String(v || "").trim().toLowerCase());

  function date(v) {
    v = String(v || "").trim(); if (!v) return { ok: true, v: "" };
    let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) { const n = v.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/); if (n) m = [0, n[3].length === 2 ? "20" + n[3] : n[3], n[2], n[1]]; }
    if (!m) return { ok: false };
    const iso = `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
    const d = new Date(iso + "T12:00:00Z");
    return isNaN(d) || d.toISOString().slice(0, 10) !== iso ? { ok: false } : { ok: true, v: iso };
  }

  /* Zwraca { tasks, errors, warnings, newValues, rowCount, enc } — tasks: zadania główne z drzewem podzadań. */
  function parse(buf) {
    const { text, enc } = typeof buf === "string" ? { text: buf, enc: "tekst" } : decode(buf);
    const { rows } = parseCsv(text);
    const out = { tasks: [], errors: [], warnings: [], newValues: {}, rowCount: 0, enc };
    if (!rows.length) { out.errors.push("Plik jest pusty."); return out; }
    const head = rows[0].map(norm); const col = {};
    Object.entries(HEADERS).forEach(([k, names]) => { const i = head.findIndex((h) => names.includes(h)); if (i >= 0) col[k] = i; });
    if (col.title == null) { out.errors.push("Nie znaleziono kolumny „Nazwa zadania”. Zapisz jako CSV arkusz „Zadania” z szablonu, z nagłówkami w pierwszym wierszu."); return out; }
    if (rows.length - 1 > MAX_ROWS) { out.errors.push(`Za dużo wierszy (${rows.length - 1}). Limit: ${MAX_ROWS}.`); return out; }
    const L = CT.repo.settings().taskLists || {};
    const val = (r, k) => (col[k] == null ? "" : String(r[col[k]] ?? "").trim());
    /* Dopasowanie do istniejącej listy bez względu na wielkość liter; nowe wartości są zgłaszane. */
    const pick = (listName, v, where) => {
      if (!v) return "";
      const arr = L[listName] || []; const f = arr.find((x) => x.toLowerCase() === v.toLowerCase()); if (f) return f;
      const nv = (out.newValues[listName] = out.newValues[listName] || []); if (!nv.some((x) => x.toLowerCase() === v.toLowerCase())) nv.push(v);
      return v;
    };
    const items = []; const byNr = new Map();
    for (let i = 1; i < rows.length; i++) {
      /* Szablon ma wstępnie ponumerowane puste wiersze: wiersz bez żadnej treści poza numerem jest ignorowany. */
      const r = rows[i]; if (r.every((c, j) => j === col.nr || String(c).trim() === "")) continue;
      const line = i + 1; const title = val(r, "title"); out.rowCount++;
      if (!title) { out.errors.push(`Wiersz ${line}: brak nazwy zadania, wiersz pominięty.`); continue; }
      const nr = val(r, "nr"); if (nr && byNr.has(nr)) { out.errors.push(`Wiersz ${line}: numer „${nr}” już występuje, wiersz pominięty.`); continue; }
      const it = { line, nr, par: val(r, "par"), title, children: [], raw: r };
      items.push(it); if (nr) byNr.set(nr, it);
    }
    /* Budowa drzewa. */
    const roots = [];
    items.forEach((it) => {
      if (!it.par) { roots.push(it); return; }
      const p = byNr.get(it.par);
      if (!p) { out.errors.push(`Wiersz ${it.line}: nadrzędny nr „${it.par}” nie istnieje, „${it.title}” pominięte.`); it.drop = true; return; }
      if (p === it) { out.errors.push(`Wiersz ${it.line}: wiersz wskazuje sam siebie jako nadrzędny.`); it.drop = true; return; }
      p.children.push(it);
    });
    /* Cykle: korzenie nie osiągają wszystkich elementów, jeśli są cykle. */
    const seen = new Set(); const walk = (n) => { seen.add(n); n.children.forEach((c) => { if (!seen.has(c)) walk(c); }); }; roots.forEach(walk);
    items.forEach((it) => { if (!it.drop && !seen.has(it)) { out.errors.push(`Wiersz ${it.line}: „${it.title}” nie zaimportowano (zapętlone numery nadrzędne albo błąd w wierszu nadrzędnym).`); } });
    const stMap = {}; C().taskStatuses.forEach(([k, l]) => { stMap[norm(l)] = k; stMap[norm(k)] = k; });
    const prMap = {}; C().taskPriorities.forEach(([k]) => { prMap[norm(k)] = k; });
    prMap.a = "A+";
    const sub = (n) => ({ title: n.title, done: isYes(val(n.raw, "done")), planFrom: "", planTo: "", children: n.children.filter((c) => seen.has(c)).map(sub) });
    const dateVal = (r, k, line) => { const d = date(val(r, k)); if (!d.ok) { out.warnings.push(`Wiersz ${line}: nieprawidłowa data „${val(r, k)}” w kolumnie „${k}”, pole pominięte.`); return ""; } return d.v; };
    roots.forEach((n) => {
      const r = n.raw; const line = n.line;
      let status = "w_kolejce"; const sv = val(r, "status");
      if (sv) { status = stMap[norm(sv)] || ""; if (!status) { out.warnings.push(`Wiersz ${line}: nieznany status „${sv}”, ustawiono W kolejce.`); status = "w_kolejce"; } }
      let priority = ""; const pv = val(r, "priority");
      if (pv) { priority = prMap[norm(pv)] || ""; if (!priority) out.warnings.push(`Wiersz ${line}: nieznany priorytet „${pv}”, pole puste.`); }
      let effort = null; const ev = val(r, "effort").replace(",", ".");
      if (ev) { effort = Number(ev); if (isNaN(effort) || effort < 0) { out.warnings.push(`Wiersz ${line}: zaangażowanie „${ev}” nie jest liczbą, pole pominięte.`); effort = null; } }
      const t = {
        line, title: n.title, status, priority, description: val(r, "description"),
        group: pick("groups", val(r, "group")), taskBrand: pick("brands", val(r, "taskBrand")), direction: pick("directions", val(r, "direction")),
        type: pick("types", val(r, "type")), salesChannel: pick("channels", val(r, "salesChannel")),
        hard: isYes(val(r, "hard")), partner: val(r, "partner"), requester: val(r, "requester"), www: val(r, "www"), effort,
        due: dateVal(r, "due", line), eta: dateVal(r, "eta", line), start: dateVal(r, "start", line),
        subtasks: n.children.filter((c) => seen.has(c)).map(sub),
      };
      if (t.eta && t.due && t.eta < t.due) out.warnings.push(`Wiersz ${line}: nowy termin jest wcześniejszy niż termin zakończenia.`);
      if (t.status === "wykonane") (function mark(a) { a.forEach((s) => { s.done = true; mark(s.children); }); })(t.subtasks);
      if (!t.group) out.warnings.push(`Wiersz ${line}: zadanie „${t.title}” bez grupy.`);
      out.tasks.push(t);
    });
    return out;
  }

  return { parse, parseCsv, decode };
})();
