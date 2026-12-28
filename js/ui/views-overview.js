/* Dziś: Mapa tygodnia (mapa z views-day.js, szczegóły planu, podsumowanie, cotygodniowe potwierdzenie). Mój dzień jest w views-day.js.
   Przegląd social media (dashboard/start) zostaje bez zmian. Tylko odczyt danych przez CT.rules; zapis przez CT.repo (saveTask, confirmTaskWeek). */
(() => {
  const U = CT.ui; const C = CT.config; const D = CT.dates;
  const R = () => CT.repo; const RL = () => CT.rules; const esc = U.esc;
  const ov = () => (U.state.ov = U.state.ov || { rvMove: {}, okOpen: false });
  const SCOL = { w_realizacji: "#1F5F5C", w_kolejce: "#B8832F", pomysly: "#7A6A9A", wstrzymane: "#5B6B8C", wykonane: "#4C8B5E" };
  const PCOL = { "A+": "#4A1E3F", B: "#2B63B8", C: "#3C9AA0", D: "#9AA9AE" };
  const sLabel = (s) => U.label(C.taskStatuses, s);
  const fd = CT.dates.fmtNear;
  const sd = (d) => `${d.slice(8)}.${d.slice(5, 7)}`;
  const DOW = (d) => D.DOWS[(D.dow(d) + 6) % 7];
  const dl = (d) => `${DOW(d)} ${sd(d)}`;
  const stc = (s) => `<span class="tkst" style="--c:${SCOL[s]}"><i></i>${esc(sLabel(s))}</span>`;
  const rel = (d) => RL().relDay(d);

  /* ---------- przypomnienie o przeglądzie (po otwarciu aplikacji, nie w tle) ---------- */
  U.reviewBanner = () => {
    const r = RL().reviewReminder(); if (!r) return "";
    return `<div class="notice ovrem"><span><b>Przegląd tygodnia:</b> do sprawdzenia ${r.pending} z ${r.total} ${U.plural(r.total, "zadania", "zadań", "zadań")}. Dla każdego: realizuję, przesuwam termin albo wstrzymuję.</span><button class="btn small primary" data-act="go" data-route="dashboard/zadania?rv=1">Przejdź do przeglądu</button></div>`;
  };

  /* ---------- plan tygodnia ---------- */
  const strip = (n, a) => `<span class="ovdy">${[0, 1, 2, 3, 4, 5, 6].map((j) => { const d = D.addDays(a, j); const e = n.planTo || n.planFrom; return `<i class="${d >= n.planFrom && d <= e ? "on" : ""}">${["P", "W", "Ś", "C", "P", "S", "N"][j]}</i>`; }).join("")}</span>`;
  const rng = (n) => { const e = n.planTo || n.planFrom; const t = D.today(); return (n.planFrom === e ? dl(n.planFrom) : `${dl(n.planFrom)} – ${dl(e)}`) + (t >= n.planFrom && t <= e ? " · dziś w planie" : ""); };
  function workCards(a, limit) {
    let rs = RL().weekWork(a); const rest = limit ? Math.max(0, rs.length - limit) : 0; if (limit) rs = rs.slice(0, limit);
    if (!rs.length) return `<p class="muted small">Nic nie zaplanowano do pracy w tym tygodniu. Daty planu ustawiasz na karcie zadania i przy podzadaniach.</p>`;
    return `<div class="ovwg">${rs.map(({ t, own, subs }) => { const cur = RL().taskDue(t); const nodes = [...(own ? [t] : []), ...subs];
      return `<div class="ovwc" style="--c:${SCOL[t.status]}"><div class="ovwt"><b data-act="tk-open" data-id="${t.id}" role="button" tabindex="0">${esc(t.title)}</b>${stc(t.status)}${t.group ? `<small>${esc(t.group)}</small>` : ""}</div>
        ${nodes.map((k) => `<div class="ovwr"><span class="lb">Praca nad</span><b>${k === t ? (subs.length ? "całe zadanie" : esc(t.title)) : esc(k.title)}</b><span class="wd">${rng(k)}</span>${strip(k, a)}</div>`).join("")}
        <div class="ovdl">Termin zakończenia całego zadania: ${cur ? `<b>${fd(cur)}</b> (${rel(cur)})${t.eta ? " · przesunięty" : ""}` : "<b>brak</b>"}</div></div>`; }).join("")}</div>${rest ? `<p class="muted small">+ ${rest} kolejnych zadań w zakładce Mapa tygodnia</p>` : ""}`;
  }
  function deadlinesBlock(a) {
    const l = RL().weekDeadlines(a);
    return `<h4 class="ovh2">Terminy zakończenia w tym tygodniu <small>do kiedy zadanie ma być oddane</small></h4><div class="ovpg">${l.length ? l.map((t) => `<div class="ovp dlx" data-act="tk-open" data-id="${t.id}" role="button" tabindex="0"><span class="dd">${dl(RL().taskDue(t))}</span><div><b>${esc(t.title)}</b><small>${t.hard ? "nieprzekładalne bez zgody" : esc(sLabel(t.status))}</small></div></div>`).join("") : `<p class="muted small">Brak.</p>`}</div>`;
  }
  /* ---------- Mapa tygodnia: szczegóły i podsumowanie ---------- */
  function planWeekBlock(a, full) { return `${workCards(a, 0)}${deadlinesBlock(a)}`; }
  function review() {
    const items = RL().reviewable(); const done = items.filter(RL().reviewed); const pend = items.filter((x) => !RL().reviewed(x));
    const a = D.weekStart(D.today()); const b = D.addDays(a, 6); const pc = items.length ? Math.round((done.length / items.length) * 100) : 0;
    const card = (x, ok) => { const p = RL().taskProgress(x); const al = RL().taskAlerts(x).sort((m, n) => n.s - m.s); const mv = ov().rvMove[x.id]; const hold = x.status === "wstrzymane";
      return `<div class="ovrc${ok ? " ok" : ""}" style="--pc:${PCOL[x.priority] || "#C9D4D8"}"><div class="ovrh"><div><b data-act="tk-open" data-id="${x.id}" role="button" tabindex="0">${esc(x.title)}</b>${x.group ? `<small>${esc(x.group)}</small>` : ""}${stc(x.status)}${x.hard ? `<span class="tkhard"><b>!</b>Nieprzekładalne</span>` : ""}</div>${ok ? `<span class="ovok">✓ sprawdzone</span>` : ""}</div>
        <div class="ovrm">${RL().taskDue(x) ? `<span><small>Termin</small><b>${fd(x.due)}</b>${x.eta ? ` → <b>${fd(x.eta)}</b>` : ""} <em>${rel(RL().taskDue(x))}</em></span>` : `<span class="muted">bez terminu</span>`}<span>${p ? `<span class="tkbar inl"><i style="width:${(p.done / p.total) * 100}%"></i></span><small>${p.done} z ${p.total} kroków</small>` : ""}</span>${x.weekConfirmedAt ? `<small>Ostatni przegląd: ${fd(x.weekConfirmedAt)}</small>` : ""}</div>
        ${al.length ? `<div class="tkal">${al.map((y) => `<span class="al s${y.s}">${y.s === 2 ? "⚠" : "●"} ${esc(y.x)}</span>`).join("")}</div>` : ""}
        ${hold ? `<p class="tkholdt">${esc(U.holdText(x))}</p>` : ""}
        ${ok ? "" : hold ? `<div class="ovq">Czy to zadanie dalej czeka?</div><div class="ovra"><button class="btn small primary" data-act="rv-ok" data-id="${x.id}">Tak, dalej wstrzymane</button><button class="btn small ghost" data-act="rv-resume" data-id="${x.id}">Wznów zadanie</button><button class="btn small ghost" data-act="tk-open" data-id="${x.id}">Otwórz kartę</button></div>` : `<div class="ovq">Czy w tym tygodniu to zadanie będzie realizowane?</div><div class="ovra"><button class="btn small primary" data-act="rv-ok" data-id="${x.id}">✓ Tak, realizuję</button><button class="btn small ghost" data-act="rv-movef" data-id="${x.id}">⇄ Przesuwam termin</button><button class="btn small ghost" data-act="rv-hold" data-id="${x.id}">⏸ Wstrzymaj zadanie</button><button class="btn small ghost" data-act="tk-open" data-id="${x.id}">Otwórz kartę</button></div>
        ${mv ? `<div class="tkmv"><label>Nowy termin zakończenia</label><input type="date" id="rvd-${x.id}" min="${D.addDays(D.today(), 1)}"><label>Powód</label><input id="rvw-${x.id}" placeholder="np. czekam na grafiki, inny priorytet"><label>Zgoda na przesunięcie <i>(opcjonalnie)</i></label><input id="rvo-${x.id}" placeholder="kto i kiedy się zgodził"><button class="btn small primary" data-act="rv-move" data-id="${x.id}">Zapisz i potwierdź</button></div>` : ""}`}</div>`; };
    return `<h2 class="sh" id="przeglad-tygodnia">Cotygodniowe potwierdzenie zadań</h2>
      <div class="ovrhd"><div class="tkring${items.length ? "" : " none"}" style="--p:${pc}"><b>${done.length}/${items.length}</b></div><div><h3>Tydzień ${fd(a)} – ${fd(b)}</h3><p class="muted small">${pend.length ? `Do sprawdzenia: ${pend.length}` : items.length ? "Przegląd zakończony ✓ Kolejny od poniedziałku." : "Brak zadań do przeglądu."}</p></div>
        <span class="grow"></span><label class="fsel"><span>Pytaj od</span><select data-act-change="rv-day">${[[1, "poniedziałku"], [2, "wtorku"], [3, "środy"], [4, "czwartku"], [5, "piątku"]].map(([v, l]) => `<option value="${v}" ${Number(R().settings().taskReviewDay) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div class="notice">Aplikacja przypomina po otwarciu, od wybranego dnia, aż wszystkie zadania zostaną sprawdzone. To nie jest powiadomienie w tle. Przypomnienie e-mailem jest planowane.</div>
      ${pend.length ? `<div class="ovrg">${pend.map((x) => card(x, false)).join("")}</div>` : items.length ? `<div class="ovdone">Wszystkie zadania sprawdzone. Dobra robota.</div>` : ""}
      ${done.length ? `<button class="tkbh ovokh" data-act="ov-ok-toggle" style="--c:#4C8B5E"><span class="ar">${ov().okOpen ? "▼" : "▶"}</span><h2>Sprawdzone w tym tygodniu</h2><span class="cnt">${done.length}</span></button>${ov().okOpen ? `<div class="ovrg">${done.map((x) => card(x, true)).join("")}</div>` : ""}` : ""}`;
  }
  CT.views["dashboard/zadania"] = () => {
    const t = D.today(); const a = U.weekMapStart();
    const all = R().myTasks((x) => !x.archived); const N = all.length || 1; const act = all.filter(RL().taskActive);
    const cnt = (k) => all.filter((x) => x.status === k).length;
    const bar = (l, n, color) => `<div class="ovbr"><span>${esc(l)}</span><div class="ovmt"><i style="width:${(n / N) * 100}%;background:${color}"></i></div><b>${n}</b></div>`;
    const kStatus = ["w_realizacji", "w_kolejce", "pomysly", "wstrzymane"].filter((k) => k !== "wstrzymane" || cnt(k)).map((k) => `<div class="ovkp" style="--c:${SCOL[k]}"><small>${sLabel(k)}</small><b>${cnt(k)}</b><div class="ovmt"><i style="width:${(cnt(k) / N) * 100}%;background:${SCOL[k]}"></i></div></div>`).join("");
    const hard = act.filter((x) => x.hard).length; const moved = all.filter((x) => RL().taskMoves(x) > 0).sort((p, q) => RL().taskMoves(q) - RL().taskMoves(p));
    const prio = [...C.taskPriorities.map(([p]) => p), ""].map((p) => bar(p ? `${p} ${C.taskPriorityNames[p]}` : "bez priorytetu", all.filter((x) => (x.priority || "") === p).length, PCOL[p] || "#9AA9AE")).join("");
    const cur = (x) => RL().taskDue(x); const dd = (x) => RL().dayDiff(cur(x), t);
    const buckets = [["Po terminie", (x) => dd(x) < 0], ["Do 7 dni", (x) => dd(x) >= 0 && dd(x) <= 7], ["8–30 dni", (x) => dd(x) > 7 && dd(x) <= 30], ["Powyżej 30 dni", (x) => dd(x) > 30]]
      .map(([l, f]) => bar(l, act.filter((x) => cur(x) && f(x)).length, l === "Po terminie" ? "#C23B4B" : "#1F5F5C")).join("") + bar("Bez terminu", act.filter((x) => !cur(x)).length, "#9AA9AE");
    const names = (R().settings().taskLists.groups || []).slice(); all.forEach((x) => { if (x.group && !names.includes(x.group)) names.push(x.group); });
    const grp = names.concat([""]).map((g) => { const xs = all.filter((x) => (x.group || "") === g); if (!xs.length) return ""; const leaves = xs.flatMap((x) => RL().subLeaves(x.subtasks)); const d = leaves.filter((l) => l.done).length; const al = xs.filter((x) => RL().taskAlerts(x).some((y) => y.s === 2)).length;
      return `<tr><td>${esc(g || "Bez grupy")}</td><td>${xs.length}</td><td>${leaves.length ? `<div class="ovmt"><i style="width:${(d / leaves.length) * 100}%"></i></div><small>${d} z ${leaves.length} kroków</small>` : ""}</td><td>${al ? `<span class="al s2">⚠ ${al}</span>` : "–"}</td></tr>`; }).join("");
    const no = RL().noPlanTasks(a);
    return `${U.weekMap()}${U.reviewBanner()}
      <details class="card ovpnl zdet" data-more="plan"${U.state.day && U.state.day.more.plan ? " open" : ""}><summary>Szczegóły planu i terminy zadań <small>${fd(a)} – ${fd(D.addDays(a, 6))}</small></summary><h4 class="ovh2">Pracuję nad <small>zaplanowana praca, to nie są terminy oddania</small></h4>${planWeekBlock(a)}
        ${no.length ? `<div class="ovnop"><b>W realizacji, ale bez planu na ten tydzień (${no.length}):</b> ${no.map((x) => `<button class="chip" data-act="tk-open" data-id="${x.id}">${esc(x.title)}</button>`).join("")}</div>` : ""}</details>
      <h2 class="sh">Podsumowanie zadań</h2>
      <div class="ovkpis">${kStatus}<div class="ovkp"><small>Nieprzekładalne bez zgody</small><b>${hard}</b><em>aktywnych zadań z flagą „!”</em></div><div class="ovkp ${moved.length ? "warn" : ""}"><small>Z przesuniętym terminem</small><b>${moved.length}</b><em>z ${all.filter((x) => x.due).length} z terminem</em></div></div>
      <div class="ovthree"><section class="card"><h3>Priorytet realizacji</h3>${prio}</section><section class="card"><h3>Bieżący termin zakończenia</h3>${buckets}</section>
        <section class="card"><h3>Najczęściej przesuwane</h3>${moved.slice(0, 5).map((x) => `<div class="ovp" data-act="tk-open" data-id="${x.id}" role="button" tabindex="0"><span class="dd">${RL().taskMoves(x)}×</span><div><b>${esc(x.title)}</b><small>${x.due ? `${fd(x.due)} → ${x.eta ? `${fd(x.eta)} (+${RL().dayDiff(x.eta, x.due)} dn.)` : "bez zmiany"}` : "bez terminu pierwotnego"}</small></div></div>`).join("") || `<p class="muted small">Brak przesunięć.</p>`}</section></div>
      <section class="card ovpnl"><h3>Grupy zadań</h3>${grp ? `<div class="ovscroll"><table class="tbl compact"><thead><tr><th>Grupa</th><th>Zadań</th><th>Postęp podzadań</th><th>Alerty</th></tr></thead><tbody>${grp}</tbody></table></div>` : `<p class="muted small">Brak zadań.</p>`}</section>
      ${review()}`;
  };
  CT.afterRender["dashboard/zadania"] = (r) => { U.weekMapToday(); if (r.q.get("rv")) { const e = document.getElementById("przeglad-tygodnia"); if (e && !U.state.ovScrolled) { U.state.ovScrolled = true; e.scrollIntoView(); } } else U.state.ovScrolled = false; };

  /* ---------- akcje przeglądu ---------- */
  CT.actions["rv-ok"] = (el) => { R().confirmTaskWeek(el.dataset.id); };
  CT.actions["rv-hold"] = (el) => { const id = el.dataset.id; U.holdTask(id, () => R().confirmTaskWeek(id)); };
  CT.actions["rv-resume"] = (el) => { const id = el.dataset.id; R().confirmTaskWeek(id); U.setTaskStatus(id, "w_realizacji"); };
  CT.actions["rv-movef"] = (el) => { const m = ov().rvMove; m[el.dataset.id] = !m[el.dataset.id]; CT.render(); };
  CT.actions["rv-move"] = (el) => {
    const id = el.dataset.id; const v = (p) => (document.getElementById(`${p}-${id}`) || {}).value || "";
    const eta = v("rvd"); if (!eta) { U.toast("Podaj nowy termin zakończenia."); return; }
    if (eta <= D.today()) { U.toast("Nowy termin zakończenia musi być w przyszłości."); return; }
    R().saveTask(id, { eta }, { why: v("rvw").trim(), ok: v("rvo").trim() }); R().confirmTaskWeek(id); ov().rvMove[id] = false; U.toast("Termin przesunięty i zadanie potwierdzone.");
  };
  CT.actions["rv-day"] = (el) => { R().setSettings({ taskReviewDay: Number(el.value) }); };
  CT.actions["ov-ok-toggle"] = () => { ov().okOpen = !ov().okOpen; CT.render(); };
  document.addEventListener("keydown", (e) => { const m = e.target.closest && e.target.closest('[role="button"][data-act]'); if (m && !m.matches('.tkm') && e.target === m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); const fn = CT.actions[m.dataset.act]; if (fn) fn(m, e); } });
})();
