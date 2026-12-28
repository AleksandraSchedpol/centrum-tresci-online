/* Raport zadań (Moje zadania > Raport zadań), dwa widoki przełączane u góry:
   1. Dla zarządu: liczby, zadania w realizacji i wstrzymane, wykonane w okresie (CT.rules.boardReport), PDF i tekst do maila.
   2. Rozbicia i CSV: rozbicia zadań z listy wg typu, priorytetu, kierunku, marki, kanału i grupy.
   Tylko odczyt z CT.repo, nic nie jest zapisywane. Zadania z postów (wyliczane) nie wchodzą do raportu. Eksport CSV w układzie importu. */
(() => {
  const U = CT.ui; const C = CT.config; const D = CT.dates;
  const R = () => CT.repo; const RL = () => CT.rules; const esc = U.esc;
  const st = () => (U.state.rp = U.state.rp || { scope: "active", period: "month", from: "", to: "", view: "zarzad", i: null, a: "", b: "", f: "", focus: "" });
  const fd = CT.dates.fmtNear;
  const WAW = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" });
  const dayOf = (iso) => WAW.format(new Date(iso));
  /* Dzień ostatniego przejścia do „Wykonane” (z historii); brak zdarzenia (np. import) = "". */
  const doneAt = (t) => { const e = (t.history || []).filter((x) => x.type === "zmiana_statusu" && x.to === "wykonane").pop(); return e ? dayOf(e.at) : ""; };

  /* ---------- widok 1: dla zarządu ---------- */
  const STATE = { wstrzymane: "Wstrzymane", po_terminie: "Po terminie", w_kolejce: "W kolejce", przesuniete: "Przesunięte", bez_terminu: "Bez terminu", w_terminie: "W terminie" };
  const FK = [["taskBrand", "Marka"], ["partner", "Partner"], ["group", "Grupa"]];
  const days = (n) => `${n} ${U.plural(n, "dzień", "dni", "dni")}`; const times = (n) => (n > 1 ? `${n} razy` : "raz");
  const span = (a, b) => (a === b ? D.fmtFull(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${D.fmtFull(b)}` : `${a.slice(0, 4) === b.slice(0, 4) ? D.fmtDay(a) : D.fmtFull(a)} – ${D.fmtFull(b)}`);
  const shiftText = (x) => (!x ? "" : x.days === null ? "" : x.days > 0 ? `o ${days(x.days)}` : `o ${days(-x.days)} wcześniej`);
  const resultText = (x) => (x.diff === null ? "Bez terminu" : x.diff === 0 ? "W terminie" : x.diff < 0 ? `${days(-x.diff)} przed terminem` : `${days(x.diff)} po terminie`);
  const holdText = (t) => [t.holdAt ? `od ${fd(t.holdAt)}` : "", t.holdWhy].filter(Boolean).join(": ");
  function board() {
    const s = st(); const P = RL().repPeriods(); const own = !!(s.a && s.b); const i = Math.min(P.cur, s.i === null ? P.def : s.i); const [a, b] = own ? [s.a, s.b] : P.at(i);
    const cut = s.f.indexOf("|"); const f = s.f ? { k: s.f.slice(0, cut), v: s.f.slice(cut + 1) } : null;
    return { P, own, i, a, b, f, fName: f ? `${(FK.find((x) => x[0] === f.k) || [])[1]}: ${f.v}` : "", rep: RL().boardReport(a, b, f) };
  }
  /* Zespół: godziny z Team. Własne zadania tylko jako liczba, bez godzin. Team nie zapisuje marki, więc przy zawężeniu tabela znika. */
  const hrs = (n) => `${String(n).replace(".", ",")} h`; const workList = (p) => p.list.map((t) => `${t.title}${t.h ? ` (${hrs(t.h)})` : ""}`).join(", ");
  const who = (x) => (x.f ? null : { me: `${x.rep.n.active} ${U.plural(x.rep.n.active, "zadanie", "zadania", "zadań")} w realizacji`, name: R().userLabel("smm"), team: RL().teamWork(x.a, x.b).map((p) => ({ ...p, name: (R().get("team", p.id) || {}).name || "Osoba usunięta" })) });
  const NUM = [["done", "wykonane"], ["active", "w realizacji"], ["hold", "wstrzymane"], ["late", "po terminie"], ["moved", "z przesuniętym terminem"]];
  const boardSub = (x) => [span(x.a, x.b), `stan na ${D.fmtFull(D.today())}`, x.own ? "" : `następny raport ${fd(x.P.next)}`].filter(Boolean).join(", ");
  function boardView() {
    const x = board(); const s = st(); const { rep } = x; const all = R().myTasks((t) => !t.archived);
    const opts = FK.map(([k, l]) => { const v = [...new Set(all.map((t) => val(t, k)).concat(x.f && x.f.k === k ? x.f.v : "").filter(Boolean))].sort((p, q) => p.localeCompare(q, "pl")); return v.length ? `<optgroup label="${l}">${v.map((o) => `<option value="${esc(`${k}|${o}`)}" ${s.f === `${k}|${o}` ? "selected" : ""}>${esc(o)}</option>`).join("")}</optgroup>` : ""; }).join("");
    const inProgress = !x.own && x.i === x.P.cur;
    const bar = `<div class="rbbar"><div class="rbper" role="group" aria-label="Okres raportu">${x.own ? "" : `<button class="icon" data-act="rb-step" data-d="-1" ${x.i ? "" : "disabled"} aria-label="Poprzedni okres">‹</button>`}<b>${span(x.a, x.b)}</b>${x.own ? "" : `<button class="icon" data-act="rb-step" data-d="1" ${x.i < x.P.cur ? "" : "disabled"} aria-label="Następny okres">›</button>`}</div><button class="btn small ghost" data-act="rb-period">Zmień okres</button>${x.own ? `<button class="btn small ghost" data-act="rb-reset">Wróć do okresów co 2 tygodnie</button>` : ""}${inProgress ? `<small class="muted">Okres jeszcze trwa</small>` : ""}<label class="rbf">Marka, partner lub grupa <select data-act-change="rb-f"><option value="">Wszystkie</option>${opts}</select></label></div>`;
    const nums = `<dl class="rbn">${NUM.map(([k, l]) => `<div class="${rep.n[k] ? k : ""}"><dd>${rep.n[k]}</dd><dt>${l}</dt></div>`).join("")}</dl>`;
    const name = (t, sub) => `<button class="rbt" data-act="tk-open" data-id="${t.id}">${esc(t.title)}</button>${sub ? `<small>${sub}</small>` : ""}`;
    const row = (r) => { const t = r.t; const bar2 = r.p ? `<span class="rbp"><i style="width:${(r.p.done / r.p.total) * 100}%"></i></span>` : "";
      return `<tr><td class="nm">${name(t, r.subs.map((q) => `${esc(q.title)} ${q.done} z ${q.total}`).join(", "))}</td><td data-l="Kroki">${r.p ? `<b>${r.p.done} z ${r.p.total}</b>${bar2}` : ""}</td><td data-l="Termin zakończenia">${fd(t.due)}</td><td data-l="Nowy termin">${r.shift ? `<b>${fd(t.eta)}</b>` : ""}</td><td data-l="Przesunięcie">${r.shift ? `${[shiftText(r.shift) && `<b>${shiftText(r.shift)}</b>`, `<small>${times(r.shift.n)}</small>`].filter(Boolean).join(" ")}` : ""}</td><td data-l="Stan"><span class="rbs ${r.state}">${STATE[r.state]}</span>${r.state === "wstrzymane" && holdText(t) ? `<small>${esc(holdText(t))}</small>` : ""}</td></tr>`; };
    const work = rep.groups.length ? `<table class="rbtab"><thead><tr><th scope="col">Zadanie</th><th scope="col">Kroki</th><th scope="col">Termin zakończenia</th><th scope="col">Nowy termin</th><th scope="col">Przesunięcie</th><th scope="col">Stan</th></tr></thead>${rep.groups.map((g) => `<tbody><tr class="rbg"><th scope="rowgroup" colspan="6">${esc(g.name || "Bez grupy")}</th></tr>${g.rows.map(row).join("")}</tbody>`).join("")}</table>` : `<p class="muted">Brak zadań w realizacji, wstrzymanych i opóźnionych.</p>`;
    const done = rep.done.length ? `<table class="rbtab dn"><thead><tr><th scope="col">Zadanie</th><th scope="col">Termin</th><th scope="col">Zakończone</th><th scope="col">Wynik</th></tr></thead><tbody>${rep.done.map((d) => { const sh = RL().taskShift(d.t); return `<tr><td class="nm">${name(d.t, esc(d.t.group || ""))}</td><td data-l="Termin">${fd(d.due)}${sh && d.t.due ? `<small>pierwotnie ${fd(d.t.due)}</small>` : ""}</td><td data-l="Zakończone"><b>${fd(d.day)}</b></td><td data-l="Wynik">${resultText(d)}</td></tr>`; }).join("")}</tbody></table>` : `<p class="muted">W tym okresie nie zakończono żadnego zadania.</p>`;
    const W = who(x); const people = W ? `<section><h2>Kto nad czym pracuje</h2><table class="rbtab wh"><thead><tr><th scope="col">Osoba</th><th scope="col">Zadania</th><th scope="col">Godziny w okresie</th></tr></thead><tbody><tr><td class="nm"><b>${esc(W.name)}</b></td><td data-l="Zadania">${W.me}</td><td></td></tr>${W.team.map((p) => `<tr><td class="nm"><b>${esc(p.name)}</b></td><td data-l="Zadania">${esc(workList(p))}</td><td data-l="Godziny w okresie"><b>${hrs(p.spentH)}</b></td></tr>`).join("")}</tbody></table>${W.team.length ? "" : `<p class="muted small">W module Team nie ma pracy zapisanej w tym okresie.</p>`}</section>` : "";
    return U.head("Digital Marketing: stan zadań", `${boardSub(x)}${x.f ? `. ${esc(x.fName)}` : ""}`, `<button class="btn ghost" data-act="rb-copy">Kopiuj do maila</button><button class="btn primary" data-act="rb-print">Zapisz PDF</button>`)
      + `${bar}<div class="rb">${nums}<section><h2>W realizacji i wstrzymane</h2>${work}</section><section><h2>Wykonane</h2>${done}${rep.noDay ? `<p class="muted small noprint">${rep.noDay} ${U.plural(rep.noDay, "wykonane zadanie nie ma", "wykonane zadania nie mają", "wykonanych zadań nie ma")} zapisanej daty zakończenia (np. z importu), więc nie trafia do żadnego okresu. Tej informacji nie ma w PDF ani w tekście do maila.</p>` : ""}</section>${people}</div>`;
  }
  /* Ten sam raport jako zwykły tekst. */
  function boardText() {
    const x = board(); const { rep } = x; const W = who(x); const dot = (l) => l.filter(Boolean).join(". ") + ".";
    const line = ({ t, p, shift, state, subs }) => `- ${t.title}: ${dot([STATE[state] + (state === "wstrzymane" && holdText(t) ? ` ${holdText(t)}` : ""), p ? `kroki ${p.done} z ${p.total}${subs.length ? ` (${subs.map((q) => `${q.title} ${q.done} z ${q.total}`).join(", ")})` : ""}` : "", t.due ? `termin zakończenia ${fd(t.due)}` : "", shift ? `nowy termin ${fd(t.eta)}, przesunięty ${[shiftText(shift), times(shift.n)].filter(Boolean).join(", ")}` : ""])}`;
    return [`Digital Marketing: stan zadań`, `${span(x.a, x.b)}, stan na ${D.fmtFull(D.today())}`, ...(x.f ? [x.fName] : []), "", ...NUM.map(([k, l]) => `${l[0].toUpperCase()}${l.slice(1)}: ${rep.n[k]}`), "",
      "W REALIZACJI I WSTRZYMANE", ...(rep.groups.length ? rep.groups.flatMap((g) => ["", g.name || "Bez grupy", ...g.rows.map(line)]) : ["Brak zadań w realizacji, wstrzymanych i opóźnionych."]), "",
      "WYKONANE", ...(rep.done.length ? rep.done.map((d) => `- ${d.t.title}${d.t.group ? ` (${d.t.group})` : ""}: zakończone ${fd(d.day)}${d.diff === null ? "" : `, ${resultText(d).toLowerCase()}`}`) : ["W tym okresie nie zakończono żadnego zadania."]),
      ...(W ? ["", "KTO NAD CZYM PRACUJE", `- ${W.name}: ${W.me}`, ...W.team.map((p) => `- ${p.name}: ${workList(p)}. Razem ${hrs(p.spentH)}`)] : [])].join("\n");
  }
  U.boardText = boardText;
  CT.actions["rb-step"] = (el) => { const x = board(); st().i = Math.max(0, Math.min(x.P.cur, x.i + Number(el.dataset.d))); st().focus = `[data-act="rb-step"][data-d="${el.dataset.d}"]`; CT.render(); };
  CT.actions["rb-f"] = (el) => { st().f = el.value; st().focus = '[data-act-change="rb-f"]'; CT.render(); };
  CT.actions["rb-reset"] = () => { Object.assign(st(), { a: "", b: "", i: null, focus: '[data-act="rb-period"]' }); CT.render(); };
  CT.actions["rb-period"] = () => { const s = st(); const x = board();
    U.openForm({ title: "Zmień okres", intro: "Okres decyduje o tym, które zadania są w tabeli „Wykonane”. Reszta raportu pokazuje stan na dziś.", saveLabel: "Pokaż raport", values: { a: x.a, b: x.b, start: R().settings().reportFrom },
      fields: [{ k: "a", label: "Od", type: "date", req: true }, { k: "b", label: "Do", type: "date", req: true }, { k: "start", label: "Okresy co 2 tygodnie licz od", type: "date", req: true, wide: true }],
      onSave: (v) => { if (v.b < v.a) { U.toast("Data „Do” jest wcześniejsza niż „Od”."); return false; }
        const moved = v.start !== R().settings().reportFrom; if (v.a !== x.a || v.b !== x.b) Object.assign(s, { a: v.a, b: v.b }); else if (moved) Object.assign(s, { a: "", b: "", i: null });
        s.focus = '[data-act="rb-period"]'; if (moved) R().setSettings({ reportFrom: v.start }); else CT.render(); } }); };
  CT.actions["rb-copy"] = async () => {
    const txt = boardText(); let ok = true; try { await navigator.clipboard.writeText(txt); } catch (e) { ok = false; }
    U.dialog(`<h2>${ok ? "Raport skopiowany" : "Raport jako tekst"}</h2><p class="muted">${ok ? "Wklej go do wiadomości. Aplikacja niczego nie wysyła." : "Przeglądarka nie pozwoliła skopiować tekstu. Zaznacz go i skopiuj ręcznie."}</p><textarea class="copybox" rows="16" readonly aria-label="Raport jako tekst">${esc(txt)}</textarea><div class="dfoot"><span class="grow"></span><button class="btn primary" data-act="dlg-close">Zamknij</button></div>`, { wide: true });
  };
  /* Tytuł strony na czas druku jest podpowiadaną nazwą pliku PDF. */
  CT.actions["rb-print"] = () => { const x = board(); const was = document.title; document.title = `Raport Digital Marketing ${x.a} do ${x.b}${x.f ? ` ${x.f.v}` : ""}`; window.print(); document.title = was; };

  /* ---------- widok 2: rozbicia i CSV ---------- */
  function range() {
    const s = st(); const t = D.today();
    if (s.period === "week") { const a = D.weekStart(t); return [a, D.addDays(a, 6)]; }
    if (s.period === "d30") return [D.addDays(t, -29), t];
    if (s.period === "custom") return [s.from || "0000-01-01", s.to || "9999-12-31"];
    return [D.monthStart(t.slice(0, 7)), D.monthEnd(t.slice(0, 7))];
  }
  function inScope() {
    const s = st(); const [a, b] = range(); const live = R().myTasks((t) => !t.archived);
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
    const live = R().myTasks((t) => !t.archived);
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
      `<button class="btn ghost" data-act="rp-csv">Pobierz CSV</button><button class="btn ghost" data-act="rp-print">Drukuj / PDF</button><button class="btn ghost" disabled title="Planowane">Wysyłka e-mailem · Planowane</button>`)
      + bar + `<div class="rpkpi">${kpi(total, "zadań w raporcie")}${kpi(doneIn, "wykonanych w okresie")}${kpi(late, "po terminie", late ? "bad" : "")}${kpi(moved.length, "z przesuniętym terminem")}${kpi(moved.length ? (mv / moved.length).toFixed(1).replace(".", ",") : "0", "przesunięć na takie zadanie")}</div>`
      + (total ? `<div class="rpg">${DIMS.map(panel).join("")}</div>` : U.empty("Brak zadań w wybranym zakresie. Zmień zakres albo okres.", ""))
      + (s.scope === "done" && !doneIn ? `<p class="muted small">Daty ukończenia pochodzą z historii zadania. Zadania zaimportowane jako wykonane bez zdarzenia są widoczne tylko w zakresie „Wszystkie”.</p>` : "");
  }
  CT.views["zadania/raport"] = () => { const s = st(); const b = (k, l) => `<button class="chip${s.view === k ? " on" : ""}" data-act="rp-view" data-val="${k}" aria-pressed="${s.view === k}">${l}</button>`;
    return `<div class="tkfl rpsw" role="group" aria-label="Widok raportu">${b("zarzad", "Dla zarządu")}${b("rozbicia", "Rozbicia i CSV")}</div>${s.view === "rozbicia" ? view() : boardView()}`; };
  CT.afterRender["zadania/raport"] = () => { const s = st(); if (!s.focus) return; const e = document.querySelector(`#view ${s.focus}`); s.focus = ""; if (e) e.focus({ preventScroll: true }); };
  CT.actions["rp-view"] = (el) => { st().view = el.dataset.val; st().focus = `[data-act="rp-view"][data-val="${el.dataset.val}"]`; CT.render(); };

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
