/* Raport zadań (Moje zadania > Raport zadań): rozbicia zadań z listy wg typu, priorytetu, kierunku, marki, kanału i grupy.
   Tylko odczyt z CT.repo, nic nie jest zapisywane. Zadania z postów (wyliczane) nie wchodzą do raportu. Eksport CSV w układzie importu. */
(() => {
  const U = CT.ui; const C = CT.config; const D = CT.dates;
  const R = () => CT.repo; const RL = () => CT.rules; const esc = U.esc;
  const st = () => (U.state.rp = U.state.rp || { scope: "active", period: "month", from: "", to: "" });
  const fd = (d) => (d ? `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(2, 4)}` : "");
  const WAW = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" });
  const dayOf = (iso) => WAW.format(new Date(iso));
  /* Dzień ostatniego przejścia do „Wykonane” (z historii); brak zdarzenia (np. import) = "". */
  const doneAt = (t) => { const e = (t.history || []).filter((x) => x.type === "zmiana_statusu" && x.to === "wykonane").pop(); return e ? dayOf(e.at) : ""; };

  function range() {
    const s = st(); const t = D.today();
    if (s.period === "week") { const a = D.weekStart(t); return [a, D.addDays(a, 6)]; }
    if (s.period === "d30") return [D.addDays(t, -29), t];
    if (s.period === "custom") return [s.from || "0000-01-01", s.to || "9999-12-31"];
    return [D.monthStart(t.slice(0, 7)), D.monthEnd(t.slice(0, 7))];
  }
  function inScope() {
    const s = st(); const [a, b] = range(); const live = R().list("tasks", (t) => !t.archived);
    if (s.scope === "active") return live.filter(RL().taskActive);
    if (s.scope === "done") return live.filter((t) => { const d = t.status === "wykonane" ? doneAt(t) : ""; return d && d >= a && d <= b; });
    return live;
  }
  const DIMS = [["type", "Typ zadania"], ["priority", "Priorytet realizacji"], ["direction", "Kierunek"], ["taskBrand", "Marka"], ["salesChannel", "Kanał"], ["group", "Grupa"]];
  const val = (t, k) => (t[k] || "").trim();
  function breakdown(list, k) {
    const m = new Map();
    list.forEach((t) => {
      const key = val(t, k); const e = m.get(key) || { key, n: 0, done: 0, total: 0 };
      e.n++; const p = RL().taskProgress(t); if (p) { e.done += p.done; e.total += p.total; } m.set(key, e);
    });
    const rows = [...m.values()];
    if (k === "priority") rows.sort((a, b) => { const o = (x) => (x.key ? C.taskPriorities.findIndex((p) => p[0] === x.key) : 99); return o(a) - o(b); });
    else rows.sort((a, b) => b.n - a.n || a.key.localeCompare(b.key, "pl"));
    return rows.sort((a, b) => (a.key === "") - (b.key === ""));
  }
  const label = (k, v) => (!v ? "Nie podano" : k === "priority" ? `${v} ${C.taskPriorityNames[v] || ""}`.trim() : v);

  function view() {
    const s = st(); const list = inScope(); const total = list.length; const today = D.today(); const [a, b] = range();
    const live = R().list("tasks", (t) => !t.archived);
    const doneIn = live.filter((t) => { const d = t.status === "wykonane" ? doneAt(t) : ""; return d && d >= a && d <= b; }).length;
    const late = list.filter((t) => RL().taskActive(t) && RL().taskDue(t) && RL().taskDue(t) < today).length;
    const moved = list.filter((t) => RL().taskMoves(t) > 0); const mv = moved.reduce((n, t) => n + RL().taskMoves(t), 0);
    const kpi = (n, l, c = "") => `<div class="rpk ${c}"><b>${n}</b><span>${l}</span></div>`;
    const seg = (key, v, l, cur) => `<button class="chip${cur === v ? " on" : ""}" data-act="rp-set" data-key="${key}" data-val="${v}">${l}</button>`;
    const bar = `<div class="tkfl"><span>Zakres:</span>${seg("scope", "active", "Aktywne teraz", s.scope)}${seg("scope", "done", "Wykonane w okresie", s.scope)}${seg("scope", "all", "Wszystkie", s.scope)}`
      + `<span class="tksp">Okres (dla „Wykonane”):</span>${seg("period", "week", "Ten tydzień", s.period)}${seg("period", "month", "Ten miesiąc", s.period)}${seg("period", "d30", "30 dni", s.period)}${seg("period", "custom", "Własny", s.period)}`
      + (s.period === "custom" ? `<label class="fsel"><span>Od</span><input type="date" value="${esc(s.from)}" data-act-change="rp-date" data-key="from"></label><label class="fsel"><span>Do</span><input type="date" value="${esc(s.to)}" data-act-change="rp-date" data-key="to"></label>` : "") + `</div>`;
    const panel = ([k, name]) => {
      const rows = breakdown(list, k); const max = Math.max(1, ...rows.map((r) => r.n));
      return `<section class="card rppnl"><h3>${esc(name)}</h3>${rows.length ? `<div class="rpt">${rows.map((r) => `<button class="rprow" data-act="rp-drill" data-key="${k}" data-val="${esc(r.key)}" title="Pokaż na liście zadań"><span class="rpl">${esc(label(k, r.key))}</span><span class="rpbar"><i style="width:${(r.n / max) * 100}%"></i></span><b>${r.n}</b><small>${total ? Math.round((r.n / total) * 100) : 0}%${r.total ? ` · ${r.done}/${r.total} kroków` : ""}</small></button>`).join("")}</div>` : `<p class="muted small">Brak zadań w tym zakresie.</p>`}</section>`;
    };
    const scopeName = s.scope === "active" ? "aktywne zadania (W realizacji i W kolejce)" : s.scope === "done" ? `zadania wykonane ${fd(a)} – ${fd(b)}` : "wszystkie zadania (bez archiwum)";
    return U.head("Raport zadań", `${D.fmtFull(today)} · ${esc(scopeName)}. Zadania z postów nie są tu liczone.`,
      `<button class="btn ghost" data-act="rp-csv">Pobierz CSV</button><button class="btn ghost" data-act="rp-print">Drukuj / PDF</button><button class="btn ghost" disabled title="Planowane: Etap 2/3">Wysyłka e-mailem · Planowane</button>`)
      + bar + `<div class="rpkpi">${kpi(total, "zadań w raporcie")}${kpi(doneIn, "wykonanych w okresie")}${kpi(late, "po terminie", late ? "bad" : "")}${kpi(moved.length, "z przesuniętym terminem")}${kpi(moved.length ? (mv / moved.length).toFixed(1).replace(".", ",") : "0", "przesunięć na takie zadanie")}</div>`
      + (total ? `<div class="rpg">${DIMS.map(panel).join("")}</div>` : U.empty("Brak zadań w wybranym zakresie. Zmień zakres albo okres.", ""))
      + (s.scope === "done" && !doneIn ? `<p class="muted small">Daty ukończenia pochodzą z historii zadania. Zadania zaimportowane jako wykonane bez zdarzenia są widoczne tylko w zakresie „Wszystkie”.</p>` : "");
  }
  CT.views["zadania/raport"] = view;

  CT.actions["rp-set"] = (el) => { st()[el.dataset.key] = el.dataset.val; CT.render(); };
  CT.actions["rp-date"] = (el) => { st()[el.dataset.key] = el.value; CT.render(); };
  CT.actions["rp-drill"] = (el) => {
    const k = el.dataset.key; const v = el.dataset.val; const f = (U.state.filters.moje = {});
    if (k === "priority") f.pr = v; else if (v) f.q = v;
    CT.go("zadania/lista");
  };
  CT.actions["rp-print"] = () => window.print();

  /* CSV w układzie importu (Nr, Nr nadrzędnego, Grupa, Nazwa zadania, Status, …); podzadania jako wiersze z numerem nadrzędnego. */
  CT.actions["rp-csv"] = () => {
    const list = inScope(); const stName = Object.fromEntries(C.taskStatuses);
    const head = ["Nr", "Nr nadrzędnego", "Grupa", "Nazwa zadania", "Status", "Priorytet realizacji", "Marka", "Kierunek", "Typ zadania", "Kanał", "Nieprzekładalne bez zgody", "Nazwa partnera", "Osoba zlecająca", "Strona internetowa", "Zaangażowanie dzienne godz", "Opis", "Wykonane", "Termin zakończenia", "Nowy termin zakończenia", "Data rozpoczęcia"];
    const rows = []; let n = 0;
    const addSubs = (subs, par) => (subs || []).forEach((x) => { const id = ++n; const row = new Array(head.length).fill(""); row[0] = id; row[1] = par; row[3] = x.title; row[16] = RL().subDone(x) ? "TAK" : ""; rows.push(row); addSubs(x.children, id); });
    list.forEach((t) => {
      const id = ++n;
      rows.push([id, "", t.group, t.title, stName[t.status] || t.status, t.priority, t.taskBrand, t.direction, t.type, t.salesChannel, t.hard ? "TAK" : "", t.partner, t.requester, t.www, t.effort, t.description, t.status === "wykonane" ? "TAK" : "", t.due, t.eta, t.start]);
      addSubs(t.subtasks, id);
    });
    const q = (v) => { v = v == null ? "" : String(v); return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    const csv = "﻿" + [head].concat(rows).map((r) => r.map(q).join(";")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `raport-zadan-${D.today()}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    U.toast(`Pobrano raport: ${list.length} zadań.`);
  };
})();
