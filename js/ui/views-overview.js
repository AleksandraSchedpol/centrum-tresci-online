/* Dziś: Na dziś (jeden ekran startowy: CT.rules.dayAgenda), Przegląd zadań (plan tygodnia, podsumowanie, cotygodniowe potwierdzenie).
   Przegląd social media (dashboard/start) zostaje bez zmian. Tylko odczyt danych przez CT.rules; zapis przez CT.repo (saveTask, confirmTaskWeek). */
(() => {
  const U = CT.ui; const C = CT.config; const D = CT.dates;
  const R = () => CT.repo; const RL = () => CT.rules; const esc = U.esc;
  const ov = () => (U.state.ov = U.state.ov || { rvMove: {}, nextOpen: false, okOpen: false });
  const SCOL = { w_realizacji: "#1F5F5C", w_kolejce: "#B8832F", pomysly: "#7A6A9A", wykonane: "#4C8B5E" };
  const PCOL = { "A+": "#4A1E3F", B: "#2B63B8", C: "#3C9AA0", D: "#9AA9AE" };
  const sLabel = (s) => U.label(C.taskStatuses, s);
  const fd = (d) => (d ? `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(2, 4)}` : "");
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
        <div class="ovdl">Termin zakończenia całego zadania: ${cur ? `<b>${fd(cur)}</b> (${rel(cur)})${t.eta ? " · przesunięty" : ""}` : "<b>brak</b>"}</div></div>`; }).join("")}</div>${rest ? `<p class="muted small">+ ${rest} kolejnych zadań w zakładce Przegląd zadań</p>` : ""}`;
  }
  function deadlinesBlock(a) {
    const l = RL().weekDeadlines(a);
    return `<h4 class="ovh2">Terminy zakończenia w tym tygodniu <small>do kiedy zadanie ma być oddane</small></h4><div class="ovpg">${l.length ? l.map((t) => `<div class="ovp dlx" data-act="tk-open" data-id="${t.id}" role="button" tabindex="0"><span class="dd">${dl(RL().taskDue(t))}</span><div><b>${esc(t.title)}</b><small>${t.hard ? "nieprzekładalne bez zgody" : esc(sLabel(t.status))}</small></div></div>`).join("") : `<p class="muted small">Brak.</p>`}</div>`;
  }
  /* ---------- Na dziś: jeden ekran startowy ---------- */
  const DG_KIND = { task: "Zadanie", post: "Post", newsletter: "Newsletter" };
  const dgOpen = (x) => (x.route ? `data-route="${esc(x.route)}"` : `data-act="${x.kind === "team" ? "tm-edit" : "tk-open"}" data-id="${x.id}"`);
  function dgRow(x, when) {
    const btn = x.kind === "task" ? `<button class="btn small ghost" data-act="tk-status" data-id="${x.id}" data-val="wykonane" aria-label="Oznacz jako wykonane: ${esc(x.title)}">✓ Wykonane</button>`
      : x.check ? `<button class="btn small ghost" data-act="tm-status" data-id="${x.id}" data-val="wykonane" aria-label="Sprawdzone, oznacz jako wykonane: ${esc(x.title)}">✓ Sprawdzone</button>`
      : x.assign ? `<button class="btn small ghost" data-act="tm-edit" data-id="${x.id}" aria-label="Przydziel: ${esc(x.title)}">Przydziel</button>` : "";
    const tag = x.kind === "team" ? x.person || "Zespół" : DG_KIND[x.kind];
    return `<li class="dgr dg-${x.kind}"><button class="dgm" ${dgOpen(x)}><span class="dgk">${esc(tag)}</span><span class="dgt"><b>${esc(x.title)}${x.priority === "A+" ? ` <i class="dgp" title="Priorytet A+: strategiczne">A+</i>` : ""}${x.hard ? ` <i class="dgp hard" title="Nieprzekładalne bez zgody">!</i>` : ""}</b><small>${esc([when ? when(x) : "", x.sub].filter(Boolean).join(" · "))}</small></span></button>${btn}</li>`;
  }
  const dgList = (l, max, when) => { const li = (a) => `<ul class="dgl">${a.map((x) => dgRow(x, when)).join("")}</ul>`;
    return li(l.slice(0, max)) + (l.length > max ? `<details class="todomore" data-dg="more"${ov().dgMore ? " open" : ""}><summary>Pokaż pozostałe (${l.length - max})</summary>${li(l.slice(max))}</details>` : ""); };
  CT.views["dashboard/przeglad"] = () => {
    const t = D.today(); const A = RL().dayAgenda(); const cf = RL().channelFilter();
    const hour = Number(D.nowTime().slice(0, 2)); const greet = hour >= 5 && hour < 18 ? "Dzień dobry" : "Dobry wieczór";
    const teamOn = A.load.length > 0 || A.team.length > 0;
    const jump = (id, n, l, cls = "") => `<button class="dgj ${n ? cls : "zero"}" data-act="dg-jump" data-to="${id}"><b>${n}</b> ${l}</button>`;
    const sec = (id, title, n, body, note = "") => `<section class="card dgs" id="dg-${id}"><div class="cardhead"><h2>${title} <span class="cnt${id === "late" && n ? " hot" : ""}">${n}</span></h2>${note}</div>${body}</section>`;
    const empty = (x) => `<p class="todoempty">${x}</p>`;
    /* kolejne 7 dni w podziale na dni */
    const days = [...new Set(A.week.map((x) => x.date))];
    const week = days.map((d) => `<h3 class="dgd">${d === D.addDays(t, 1) ? "Jutro, " : ""}${esc(D.DOW_FULL[D.dow(d)])} ${esc(D.fmtDay(d))}</h3>${dgList(A.week.filter((x) => x.date === d), 99)}`).join("");
    const gaps = RL().rhythmGaps(D.weekStart(t)).length;
    const foot = [A.noPlan ? `<a href="#/dashboard/zadania">Zadania w realizacji bez planu i terminu: ${A.noPlan}</a>` : "", gaps ? `<a href="#/dashboard/start">Luki w rytmie kanałów w tym tygodniu: ${gaps}</a>` : ""].filter(Boolean).join("");
    const h = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
    const load = A.load.length ? `<p class="dgload"><span>Plan na dziś:</span>${A.load.map((m) => `<span class="${m.h > m.cap ? "over" : ""}"><b>${esc(m.name)}</b> ${h(m.h)} z ${h(m.cap)} h</span>`).join("")}</p>` : "";
    return `<section class="dash-hero dghero"><div><p class="dash-meta">${esc(D.DOW_FULL[D.dow(t)])}, ${D.fmtFull(t)}</p><h1 class="dash-title">${greet}</h1></div>
        <div class="dgjs" role="group" aria-label="Podsumowanie dnia">${A.late.length ? jump("late", A.late.length, "po terminie", "bad") : ""}${jump("today", A.today.length, "na dziś")}${teamOn ? jump("team", A.team.length, "zespół") : ""}${jump("week", A.week.length, "kolejne 7 dni")}</div></section>
      ${cf ? `<div class="notice dgf"><span>Posty tylko z kanału <b>${esc(R().chName(cf))}</b>. Zadania i zespół widzisz w całości.</span><button class="btn small ghost" data-act="set-channel" data-id="all">Pokaż wszystkie kanały</button></div>` : ""}
      <div class="dgg${teamOn ? "" : " one"}"><div class="dgc">
        ${A.late.length ? sec("late", "Po terminie", A.late.length, dgList(A.late, 6, (x) => (x.kind === "task" ? "" : D.fmtDay(x.date)))) : ""}
        ${sec("today", "Na dziś", A.today.length, A.today.length ? dgList(A.today, 99) : empty(A.late.length ? "Na dziś nic nowego. Zacznij od spraw po terminie." : "Nic nie jest zaplanowane na dziś. Pracę na konkretny dzień ustawisz na karcie zadania, w „Plan realizacji”."))}
        <div class="dgw">${U.reviewBanner()}${sec("week", "Kolejne 7 dni", A.week.length, week || empty("Brak terminów i publikacji w najbliższych 7 dniach."))}${foot ? `<p class="dgfoot">${foot}</p>` : ""}</div></div>
        ${teamOn ? sec("team", "Zespół", A.team.length, load + (A.team.length ? dgList(A.team, 6) : empty("Nic nie czeka na Twoją decyzję.")), `<a class="small" href="#/team/tablica">Tablica tygodnia →</a>`) : ""}
      </div>`;
  };
  CT.actions["dg-jump"] = (el) => { const s = document.getElementById("dg-" + el.dataset.to); if (s) s.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  /* rozwinięcie listy przetrwa przerysowanie po odhaczeniu zadania */
  document.addEventListener("toggle", (e) => { if (e.target.dataset && e.target.dataset.dg === "more") ov().dgMore = e.target.open; }, true);
  /* ---------- Przegląd zadań ---------- */
  function planWeekBlock(a, full) { return `${workCards(a, 0)}${deadlinesBlock(a)}`; }
  function review() {
    const items = RL().reviewable(); const done = items.filter(RL().reviewed); const pend = items.filter((x) => !RL().reviewed(x));
    const a = D.weekStart(D.today()); const b = D.addDays(a, 6); const pc = items.length ? Math.round((done.length / items.length) * 100) : 0;
    const card = (x, ok) => { const p = RL().taskProgress(x); const al = RL().taskAlerts(x).sort((m, n) => n.s - m.s); const mv = ov().rvMove[x.id]; const last = (x.history || []).slice(-1)[0];
      return `<div class="ovrc${ok ? " ok" : ""}" style="--pc:${PCOL[x.priority] || "#C9D4D8"}"><div class="ovrh"><div><b data-act="tk-open" data-id="${x.id}" role="button" tabindex="0">${esc(x.title)}</b>${x.group ? `<small>${esc(x.group)}</small>` : ""}${stc(x.status)}${x.hard ? `<span class="tkhard"><b>!</b>Nieprzekładalne</span>` : ""}</div>${ok ? `<span class="ovok">✓ sprawdzone</span>` : ""}</div>
        <div class="ovrm">${RL().taskDue(x) ? `<span><small>Termin</small><b>${fd(x.due)}</b>${x.eta ? ` → <b>${fd(x.eta)}</b>` : ""} <em>${rel(RL().taskDue(x))}</em></span>` : `<span class="muted">bez terminu</span>`}<span>${p ? `<span class="tkbar inl"><i style="width:${(p.done / p.total) * 100}%"></i></span><small>${p.done} z ${p.total} kroków</small>` : `<small>bez podzadań</small>`}</span>${x.weekConfirmedAt ? `<small>Ostatni przegląd: ${fd(x.weekConfirmedAt)}</small>` : ""}</div>
        ${al.length ? `<div class="tkal">${al.map((y) => `<span class="al s${y.s}">${y.s === 2 ? "⚠" : "●"} ${esc(y.x)}</span>`).join("")}</div>` : ""}
        ${ok ? "" : `<div class="ovq">Czy w tym tygodniu to zadanie będzie realizowane?</div><div class="ovra"><button class="btn small primary" data-act="rv-ok" data-id="${x.id}">✓ Tak, realizuję</button><button class="btn small ghost" data-act="rv-movef" data-id="${x.id}">⇄ Przesuwam termin</button>${x.status === "w_realizacji" ? `<button class="btn small ghost" data-act="rv-hold" data-id="${x.id}">⏸ Wstrzymaj (do kolejki)</button>` : ""}<button class="btn small ghost" data-act="tk-open" data-id="${x.id}">Otwórz kartę</button></div>
        ${mv ? `<div class="tkmv"><label>Nowy termin zakończenia</label><input type="date" id="rvd-${x.id}" min="${D.addDays(D.today(), 1)}"><label>Powód</label><input id="rvw-${x.id}" placeholder="np. czekam na grafiki, inny priorytet"><label>Zgoda na przesunięcie <i>(opcjonalnie)</i></label><input id="rvo-${x.id}" placeholder="kto i kiedy się zgodził"><button class="btn small primary" data-act="rv-move" data-id="${x.id}">Zapisz i potwierdź</button></div>` : ""}`}</div>`; };
    return `<h2 class="sh" id="przeglad-tygodnia">Cotygodniowe potwierdzenie zadań</h2>
      <div class="ovrhd"><div class="tkring${items.length ? "" : " none"}" style="--p:${pc}"><b>${done.length}/${items.length}</b></div><div><h3>Tydzień ${fd(a)} – ${fd(b)}</h3><p class="muted small">${pend.length ? `Do sprawdzenia: ${pend.length}` : items.length ? "Przegląd zakończony ✓ Kolejny od poniedziałku." : "Brak zadań do przeglądu."}</p></div>
        <span class="grow"></span><label class="fsel"><span>Pytaj od</span><select data-act-change="rv-day">${[[1, "poniedziałku"], [2, "wtorku"], [3, "środy"], [4, "czwartku"], [5, "piątku"]].map(([v, l]) => `<option value="${v}" ${Number(R().settings().taskReviewDay) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div class="notice">Aplikacja przypomina po otwarciu, od wybranego dnia, aż wszystkie zadania zostaną sprawdzone. To nie jest powiadomienie w tle. Przypomnienie e-mailem to osobny, planowany krok (Etap 2/3).</div>
      ${pend.length ? `<div class="ovrg">${pend.map((x) => card(x, false)).join("")}</div>` : items.length ? `<div class="ovdone">Wszystkie zadania sprawdzone. Dobra robota.</div>` : ""}
      ${done.length ? `<button class="tkbh ovokh" data-act="ov-ok-toggle" style="--c:#4C8B5E"><span class="ar">${ov().okOpen ? "▼" : "▶"}</span><h2>Sprawdzone w tym tygodniu</h2><span class="cnt">${done.length}</span></button>${ov().okOpen ? `<div class="ovrg">${done.map((x) => card(x, true)).join("")}</div>` : ""}` : ""}`;
  }
  CT.views["dashboard/zadania"] = () => {
    const t = D.today(); const a = D.weekStart(t); const nx = D.addDays(a, 7);
    const all = R().myTasks((x) => !x.archived); const N = all.length || 1; const act = all.filter(RL().taskActive);
    const cnt = (k) => all.filter((x) => x.status === k).length;
    const bar = (l, n, color) => `<div class="ovbr"><span>${esc(l)}</span><div class="ovmt"><i style="width:${(n / N) * 100}%;background:${color}"></i></div><b>${n}</b></div>`;
    const kStatus = ["w_realizacji", "w_kolejce", "pomysly"].map((k) => `<div class="ovkp" style="--c:${SCOL[k]}"><small>${sLabel(k)}</small><b>${cnt(k)}</b><div class="ovmt"><i style="width:${(cnt(k) / N) * 100}%;background:${SCOL[k]}"></i></div></div>`).join("");
    const hard = act.filter((x) => x.hard).length; const moved = all.filter((x) => RL().taskMoves(x) > 0).sort((p, q) => RL().taskMoves(q) - RL().taskMoves(p));
    const prio = [...C.taskPriorities.map(([p]) => p), ""].map((p) => bar(p ? `${p} ${C.taskPriorityNames[p]}` : "bez priorytetu", all.filter((x) => (x.priority || "") === p).length, PCOL[p] || "#9AA9AE")).join("");
    const cur = (x) => RL().taskDue(x); const dd = (x) => RL().dayDiff(cur(x), t);
    const buckets = [["Po terminie", (x) => dd(x) < 0], ["Do 7 dni", (x) => dd(x) >= 0 && dd(x) <= 7], ["8–30 dni", (x) => dd(x) > 7 && dd(x) <= 30], ["Powyżej 30 dni", (x) => dd(x) > 30]]
      .map(([l, f]) => bar(l, act.filter((x) => cur(x) && f(x)).length, l === "Po terminie" ? "#C23B4B" : "#1F5F5C")).join("") + bar("Bez terminu", act.filter((x) => !cur(x)).length, "#9AA9AE");
    const names = (R().settings().taskLists.groups || []).slice(); all.forEach((x) => { if (x.group && !names.includes(x.group)) names.push(x.group); });
    const grp = names.concat([""]).map((g) => { const xs = all.filter((x) => (x.group || "") === g); if (!xs.length) return ""; const leaves = xs.flatMap((x) => RL().subLeaves(x.subtasks)); const d = leaves.filter((l) => l.done).length; const al = xs.filter((x) => RL().taskAlerts(x).some((y) => y.s === 2)).length;
      return `<tr><td>${esc(g || "Bez grupy")}</td><td>${xs.length}</td><td>${leaves.length ? `<div class="ovmt"><i style="width:${(d / leaves.length) * 100}%"></i></div><small>${d} z ${leaves.length} kroków</small>` : "<small>bez podzadań</small>"}</td><td>${al ? `<span class="al s2">⚠ ${al}</span>` : "–"}</td></tr>`; }).join("");
    const no = RL().noPlanTasks(a);
    return `<p class="muted">${D.fmtFull(t)} · tydzień ${fd(a)} – ${fd(D.addDays(a, 6))}</p>${U.reviewBanner()}
      <section class="card ovpnl"><h2>Do realizacji w tym tygodniu <small>${fd(a)} – ${fd(D.addDays(a, 6))}</small></h2><h4 class="ovh2">Pracuję nad <small>zaplanowana praca, to nie są terminy oddania</small></h4>${planWeekBlock(a)}
        ${no.length ? `<div class="ovnop"><b>W realizacji, ale bez planu na ten tydzień (${no.length}):</b> ${no.map((x) => `<button class="chip" data-act="tk-open" data-id="${x.id}">${esc(x.title)}</button>`).join("")}</div>` : ""}</section>
      <button class="tkbh ovokh" data-act="ov-next-toggle"><span class="ar">${ov().nextOpen ? "▼" : "▶"}</span><h2>Przyszły tydzień</h2><small>${fd(nx)} – ${fd(D.addDays(nx, 6))}</small></button>${ov().nextOpen ? `<section class="card ovpnl"><h4 class="ovh2">Pracuję nad</h4>${planWeekBlock(nx)}</section>` : ""}
      <div class="ovkpis">${kStatus}<div class="ovkp"><small>Nieprzekładalne bez zgody</small><b>${hard}</b><em>aktywnych zadań z flagą „!”</em></div><div class="ovkp ${moved.length ? "warn" : ""}"><small>Z przesuniętym terminem</small><b>${moved.length}</b><em>z ${all.filter((x) => x.due).length} z terminem</em></div></div>
      <div class="ovthree"><section class="card"><h3>Priorytet realizacji</h3>${prio}</section><section class="card"><h3>Bieżący termin zakończenia</h3>${buckets}</section>
        <section class="card"><h3>Najczęściej przesuwane</h3>${moved.slice(0, 5).map((x) => `<div class="ovp" data-act="tk-open" data-id="${x.id}" role="button" tabindex="0"><span class="dd">${RL().taskMoves(x)}×</span><div><b>${esc(x.title)}</b><small>${x.due ? `${fd(x.due)} → ${x.eta ? `${fd(x.eta)} (+${RL().dayDiff(x.eta, x.due)} dn.)` : "bez zmiany"}` : "bez terminu pierwotnego"}</small></div></div>`).join("") || `<p class="muted small">Brak przesunięć.</p>`}</section></div>
      <section class="card ovpnl"><h3>Grupy zadań</h3>${grp ? `<div class="ovscroll"><table class="tbl compact"><thead><tr><th>Grupa</th><th>Zadań</th><th>Postęp podzadań</th><th>Alerty</th></tr></thead><tbody>${grp}</tbody></table></div>` : `<p class="muted small">Brak zadań.</p>`}</section>
      ${review()}`;
  };
  CT.afterRender["dashboard/zadania"] = (r) => { if (r.q.get("rv")) { const e = document.getElementById("przeglad-tygodnia"); if (e && !U.state.ovScrolled) { U.state.ovScrolled = true; e.scrollIntoView(); } } else U.state.ovScrolled = false; };

  /* ---------- akcje przeglądu ---------- */
  CT.actions["rv-ok"] = (el) => { R().confirmTaskWeek(el.dataset.id); };
  CT.actions["rv-hold"] = (el) => { R().saveTask(el.dataset.id, { status: "w_kolejce" }, { note: "Wstrzymane w przeglądzie tygodnia: z „W realizacji” do kolejki." }); R().confirmTaskWeek(el.dataset.id); U.toast("Zadanie przeniesiono do kolejki."); };
  CT.actions["rv-movef"] = (el) => { const m = ov().rvMove; m[el.dataset.id] = !m[el.dataset.id]; CT.render(); };
  CT.actions["rv-move"] = (el) => {
    const id = el.dataset.id; const v = (p) => (document.getElementById(`${p}-${id}`) || {}).value || "";
    const eta = v("rvd"); if (!eta) { U.toast("Podaj nowy termin zakończenia."); return; }
    if (eta <= D.today()) { U.toast("Nowy termin zakończenia musi być w przyszłości."); return; }
    R().saveTask(id, { eta }, { why: v("rvw").trim(), ok: v("rvo").trim() }); R().confirmTaskWeek(id); ov().rvMove[id] = false; U.toast("Termin przesunięty i zadanie potwierdzone.");
  };
  CT.actions["rv-day"] = (el) => { R().setSettings({ taskReviewDay: Number(el.value) }); };
  CT.actions["ov-ok-toggle"] = () => { ov().okOpen = !ov().okOpen; CT.render(); };
  CT.actions["ov-next-toggle"] = () => { ov().nextOpen = !ov().nextOpen; CT.render(); };
  document.addEventListener("keydown", (e) => { const m = e.target.closest && e.target.closest('[role="button"][data-act]'); if (m && !m.matches('.tkm') && e.target === m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); const fn = CT.actions[m.dataset.act]; if (fn) fn(m, e); } });
})();
