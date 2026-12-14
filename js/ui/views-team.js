/* Team (Etap H2): tablica tygodnia zadań zespołu, kolejka „Do przydzielenia”, karta „Przypisz zadanie”, wpisy czasu, osoby.
   Zadania zespołu to rekordy `tasks` z team: true. Wszystko przez CT.repo i CT.rules (teamTasks, saveTask, addTimeEntry, overloadDays…). */
(() => {
  const U = CT.ui; const C = CT.config; const D = CT.dates;
  const R = () => CT.repo; const RL = () => CT.rules; const esc = U.esc;
  const st = () => (U.state.tm = U.state.tm || { week: "", fp: "", fd: "", fday: "", open: {}, card: null, draft: null });
  const DAYL = ["pn", "wt", "śr", "cz", "pt"];
  const DCOL = { digital: "#5E2A51", ecommerce: "#9A5516", "": "#8A949A" };
  const STCOL = { w_kolejce: "#8A949A", w_realizacji: "#1F5F5C", do_sprawdzenia: "#2B63B8", wykonane: "#4C8B5E" };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const nf = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
  const wk = () => { const s = st(); if (!s.week) s.week = D.weekStart(D.today()); return s.week; };
  const weekDays = () => [0, 1, 2, 3, 4].map((i) => D.addDays(wk(), i));
  const members = (all) => R().list("team", (m) => all || m.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
  const deptName = (k) => { const d = C.teamDepts.find((x) => x[0] === k); return d ? d[1] : ""; };
  const stName = (k) => { const x = C.teamStatuses.find((p) => p[0] === k); return x ? x[1] : k; };
  const pname = (id) => R().memberName(id) || "?";
  const dayLabel = (d) => { const i = (D.dow(d) + 6) % 7; return `${i < 5 ? DAYL[i] : i === 5 ? "sb" : "nd"} ${D.fmtDay(d)}`; };
  const planText = (t) => (t.estH ? `${nf(t.estH)} h` : "bez godzin") + ((t.planDays || []).length ? ` · ${t.planDays.map(dayLabel).join(", ")}` : " · bez dni");
  const lists = () => R().settings().taskLists || {};

  /* ---------- widok: tablica tygodnia ---------- */
  function visible(t, s) {
    const days = weekDays(); const pd = t.planDays || [];
    if (s.fday) return pd.includes(s.fday);
    return pd.length ? pd.some((d) => d >= days[0] && d <= D.addDays(days[0], 6)) : t.status !== "wykonane";
  }
  function row(t) {
    const s = st(); const open = s.open[t.id]; const spent = RL().spentH(t); const bl = RL().blockedBy(t);
    const al = RL().teamAttention().filter((x) => x.t.id === t.id && x.kind !== "przydziel");
    const p = RL().taskProgress(t); const people = [t.assigneeId, ...(t.withIds || [])];
    const pill = (txt, col) => `<span class="tmpill" style="--c:${col}">${esc(txt)}</span>`;
    const head = `<div class="tmm" data-act="tm-toggle" data-id="${t.id}" role="button" tabindex="0" aria-expanded="${!!open}">
      <div class="tmmain"><div class="tkt">${esc(t.title)}${t.group ? `<span class="tkg">${esc(t.group)}</span>` : ""}</div>
        <div class="tkmeta">${t.dept ? pill(deptName(t.dept), DCOL[t.dept]) : pill("Dział do ustalenia", DCOL[""])}${pill(stName(t.status), STCOL[t.status])}
          <span class="tkf"><small>Plan</small>${esc(t.assigneeId ? planText(t) : "czeka na przydział")}</span>
          ${t.assigneeId ? `<span class="tkf"><small>Czas</small>${nf(spent)}${t.estH ? " / " + nf(t.estH) : ""} h</span>` : ""}
          ${t.assigneeId && t.status !== "wykonane" ? (t.handedAt ? `<span class="tkf"><small>Przekazano</small>${esc(D.fmtDay(t.handedAt))}</span>` : pill("nieprzekazane", "#8A949A")) : ""}
          ${(t.withIds || []).length ? `<span class="tkf"><small>Razem z</small>${esc(t.withIds.map(pname).join(", "))}</span>` : ""}
          ${p ? `<span class="tkpill">${p.done}/${p.total}</span>` : ""}</div>
        ${al.length || bl ? `<div class="tkal">${al.map((a) => `<span class="al s${a.s}">${a.s === 2 ? "⚠" : "●"} ${esc(a.x)}</span>`).join("")}</div>` : ""}</div>
      <div class="tkds">${t.due ? `<div class="tkd"><small>Termin</small><b>${esc(D.fmtDay(t.due))}</b></div>` : `<div class="tkd"><small>Termin</small><b class="no">bez terminu</b></div>`}</div></div>`;
    if (!open) return `<div class="tk tmrow" style="--pc:${DCOL[t.dept]}">${head}</div>`;
    const entries = (t.timeEntries || []).slice().sort((a, b) => b.date.localeCompare(a.date));
    const who = people.filter(Boolean);
    const canTime = !!t.assigneeId && !!t.dept;
    return `<div class="tk tmrow" style="--pc:${DCOL[t.dept]}">${head}<div class="tksd tmd">
      ${t.effect ? `<p class="tmeff"><b>Efekt:</b> ${esc(t.effect)}</p>` : ""}
      <div class="tkstbar">${C.teamStatuses.map(([k, l]) => `<button class="stb${t.status === k ? " on" : ""}" style="--c:${STCOL[k]}" data-act="tm-status" data-id="${t.id}" data-val="${k}"><i></i>${l}</button>`).join("")}</div>
      ${(t.subtasks || []).length ? (t.subtasks || []).map((x) => `<div class="tksub${RL().subDone(x) ? " done" : ""}"><input type="checkbox" ${RL().subDone(x) ? "checked" : ""} data-act-change="tm-sub" data-id="${t.id}" data-sid="${x.id}" aria-label="${esc(x.title)}"><span>${esc(x.title)}</span></div>`).join("") : `<p class="muted small">Brak podzadań.</p>`}
      <div class="tkadd"><input id="tm-sub-${t.id}" placeholder="Nowe podzadanie…" onkeydown="if(event.key==='Enter'){event.preventDefault();CT.actions['tm-sub-add']({dataset:{id:'${t.id}'}})}"><button class="btn small ghost" data-act="tm-sub-add" data-id="${t.id}">Dodaj</button></div>
      <h4 class="tmh">Wpisy czasu</h4>
      ${entries.length ? `<div class="tmte">${entries.map((e) => `<div><span>${esc(dayLabel(e.date))}</span><b>${esc(pname(e.personId))}</b><span>${nf(e.hours)} h</span><em>${esc(e.note || "")}</em><button class="tkx" data-act="tm-time-del" data-id="${t.id}" data-eid="${e.id}" title="Usuń wpis" aria-label="Usuń wpis czasu">×</button></div>`).join("")}</div>` : `<p class="muted small">Brak wpisów czasu.</p>`}
      ${canTime ? `<div class="tmtf"><select id="tm-tp-${t.id}">${who.map((id) => `<option value="${id}">${esc(pname(id))}</option>`).join("")}</select><input type="date" id="tm-td-${t.id}" value="${D.today()}"><input id="tm-th-${t.id}" inputmode="decimal" placeholder="godz." size="4"><input id="tm-tn-${t.id}" placeholder="notatka (opcjonalnie)"><button class="btn small primary" data-act="tm-time-add" data-id="${t.id}">Dodaj wpis</button></div>`
        : `<p class="muted small">${t.assigneeId ? "Ustaw dział zadania, żeby wpisywać czas." : "Najpierw przypisz osobę do zadania."}</p>`}
      <div class="tkacts"><button class="btn small ghost" data-act="tm-edit" data-id="${t.id}">${t.assigneeId ? "Edytuj zadanie" : "Przydziel zadanie"}</button><button class="btn small ghost" data-act="tm-archive" data-id="${t.id}">Przenieś do archiwum</button><button class="btn small ghost danger" data-act="tm-delete" data-id="${t.id}">Usuń</button></div></div></div>`;
  }
  function personSection(m, tasks, days) {
    const cap = m.capH || C.teamCapH;
    const bars = days.map((d) => { const h = RL().dayLoad(m.id, d); const over = h > cap + 1e-9;
      return `<div class="tmday${over ? " over" : ""}" title="${esc(dayLabel(d))}: ${nf(h)} h z ${nf(cap)} h"><b>${DAYL[days.indexOf(d)]}</b><span class="tmbar"><i style="height:${Math.min(100, (h / cap) * 100)}%"></i></span><small>${nf(h)}</small></div>`; }).join("");
    const open = tasks.filter((t) => t.status !== "wykonane").length;
    return `<section class="tkband"><div class="tkbh" style="--c:#1F5F5C"><h2>${esc(m.name)}</h2><small>${esc(m.role || "")} ${open ? `· ${open} w toku` : ""}</small><button class="btn small ghost" data-act="tm-xlsx" data-person="${m.id}" title="Lista zadań tygodnia w Excelu do wysłania osobie">Pobierz listę (Excel)</button><div class="tmload" aria-label="Obciążenie dni (limit ${nf(cap)} h)">${bars}</div></div>
      ${tasks.length ? tasks.map(row).join("") : `<p class="muted small tkempty">Brak zadań w tym widoku.</p>`}</section>`;
  }
  function board() {
    const s = st(); const days = weekDays(); const ms = members();
    const all = R().teamTasks((t) => !t.archived);
    const queue = all.filter((t) => !t.assigneeId && t.status !== "wykonane");
    const att = RL().teamAttention();
    const seg = (key, v, l, cur, extra = "") => `<button class="chip${cur === v ? " on" : ""} ${extra}" data-act="tm-filter" data-key="${key}" data-val="${v}">${esc(l)}</button>`;
    const kpi = (n, l, c = "") => `<div class="rpk ${c}"><b>${n}</b><span>${l}</span></div>`;
    const bar = `<div class="tkfl"><span>Osoba:</span>${seg("fp", "", "Wszyscy", s.fp)}${ms.map((m) => seg("fp", m.id, m.name, s.fp)).join("")}${seg("fp", "none", `Do przydzielenia (${queue.length})`, s.fp)}
      <span class="tksp">Dział:</span>${seg("fd", "", "Wszystkie", s.fd)}${C.teamDepts.map(([k, l]) => seg("fd", k, l, s.fd)).join("")}
      <span class="tksp">Dzień:</span>${seg("fday", "", "Cały tydzień", s.fday)}${days.map((d, i) => seg("fday", d, DAYL[i], s.fday)).join("")}</div>`;
    let body = "";
    if (s.fp === "" || s.fp === "none") body += `<section class="tkband"><div class="tkbh" style="--c:#8A949A"><h2>Do przydzielenia</h2><small>czeka na osobę, dział i termin</small></div>${queue.length ? queue.map(row).join("") : `<p class="muted small tkempty">Pusto. Zadania, o których wiesz, że trzeba je zrobić, ale nie wiesz kto i kiedy, dodaj jako „Do przydzielenia”.</p>`}</section>`;
    if (s.fp !== "none") ms.filter((m) => !s.fp || m.id === s.fp).forEach((m) => {
      const list = all.filter((t) => t.assigneeId === m.id && visible(t, s) && (!s.fd || t.dept === s.fd));
      body += personSection(m, list, days);
    });
    const unplanned = all.filter((t) => t.assigneeId && t.status !== "wykonane" && !(t.planDays || []).length).length;
    const a2 = att.filter((x) => x.kind === "limit" || x.kind === "termin").length;
    return U.head("Team", `Tydzień ${esc(D.fmtDay(days[0]))} – ${esc(D.fmtDay(D.addDays(days[0], 6)))} ${days[0].slice(0, 4)}. Zadania zespołu są osobno od Twoich „Moje zadania”.`,
      `<button class="btn ghost" data-act="tm-xlsx" data-person="all" title="Jeden plik, osobny arkusz dla każdej osoby">Listy zespołu (Excel)</button><button class="btn ghost" data-act="tm-week" data-off="-7">‹ Poprzedni tydzień</button><button class="btn ghost" data-act="tm-week" data-off="0">Ten tydzień</button><button class="btn ghost" data-act="tm-week" data-off="7">Następny ›</button><button class="btn primary" data-act="tm-new">+ Nowe zadanie dla zespołu</button>`)
      + `<div class="rpkpi">${kpi(queue.length, "do przydzielenia", queue.length ? "warn" : "")}${kpi(all.filter((t) => t.assigneeId && t.status === "w_realizacji").length, "w realizacji")}${kpi(all.filter((t) => t.status === "do_sprawdzenia").length, "do sprawdzenia")}${kpi(unplanned, "przydzielone bez dni")}${kpi(a2, "limit lub termin", a2 ? "bad" : "")}</div>`
      + (ms.length ? bar + body : U.empty("Najpierw dodaj osoby zespołu (np. Nikodem, Alicja). Potem przydzielisz im zadania.", `<button class="btn primary" data-act="go" data-route="team/osoby">Dodaj osoby</button>`));
  }
  CT.views["team/tablica"] = board;

  CT.actions["tm-toggle"] = (el) => { const s = st(); s.open[el.dataset.id] = !s.open[el.dataset.id]; CT.render(); };
  CT.actions["tm-filter"] = (el) => { st()[el.dataset.key] = el.dataset.val; CT.render(); };
  CT.actions["tm-week"] = (el) => { const s = st(); const off = Number(el.dataset.off); s.week = off ? D.addDays(wk(), off) : D.weekStart(D.today()); s.fday = ""; CT.render(); };
  CT.actions["tm-status"] = (el) => { R().saveTask(el.dataset.id, { status: el.dataset.val }); };
  CT.actions["tm-sub"] = (el) => {
    const t = R().get("tasks", el.dataset.id); if (!t) return;
    const sub = (t.subtasks || []).find((x) => x.id === el.dataset.sid); if (sub) R().updateSubtask(t.id, sub.id, { done: el.checked });
  };
  CT.actions["tm-sub-add"] = (el) => { const i = document.getElementById(`tm-sub-${el.dataset.id}`); const v = i && i.value.trim(); if (!v) return; R().addSubtask(el.dataset.id, "", v); };
  CT.actions["tm-archive"] = (el) => { R().archiveTask(el.dataset.id, true); U.toast("Zadanie przeniesiono do archiwum."); };
  CT.actions["tm-time-add"] = (el) => {
    const id = el.dataset.id; const t = R().get("tasks", id); if (!t) return; const g = (p) => document.getElementById(`tm-${p}-${id}`);
    const e = { personId: g("tp").value, date: g("td").value, hours: g("th").value, note: g("tn").value };
    const issue = RL().timeEntryIssue(t, e); if (issue) { U.toast(issue); return; }
    R().addTimeEntry(id, e); U.toast("Dodano wpis czasu.");
  };
  CT.actions["tm-time-del"] = (el) => { R().removeTimeEntry(el.dataset.id, el.dataset.eid); U.toast("Usunięto wpis czasu."); };
  document.addEventListener("keydown", (e) => { const m = e.target.closest && e.target.closest(".tmm[data-act]"); if (m && e.target === m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); CT.actions["tm-toggle"](m); } });

  /* ---------- eksport listy zadań do Excela (do wysłania pracownikowi) ---------- */
  const plain = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  /* Zadania osoby na wybrany tydzień tablicy: z dniami w tym tygodniu albo bez dni, bez wykonanych. */
  function listFor(m) {
    const a = weekDays()[0]; const b = D.addDays(a, 6);
    return R().teamTasks((t) => !t.archived && t.assigneeId === m.id && t.status !== "wykonane" && ((t.planDays || []).length ? t.planDays.some((d) => d >= a && d <= b) : true))
      .sort((x, y) => ((x.planDays || [])[0] || "9").localeCompare(((y.planDays || [])[0] || "9")) || x.title.localeCompare(y.title, "pl"));
  }
  function sheetFor(m, tasks) {
    const X = CT.xlsx.S; const a = weekDays()[0]; const b = D.addDays(a, 6);
    const rows = [[{ v: `Lista zadań: ${m.name}`, s: X.title }], [{ v: `Tydzień ${D.fmtDay(a)} – ${D.fmtDay(b)} ${b.slice(0, 4)}. Przekazano ${D.fmtFull(D.today())}. Uzupełnij żółte pola: Wykonane, Godziny faktyczne, Uwagi.`, s: X.note }],
      ["Lp", "Zadanie / podzadanie", "Efekt (po czym poznasz, że zrobione)", "Dni pracy", "Plan (h)", "Termin", "Wykonane", "Godziny faktyczne", "Uwagi"].map((v) => ({ v, s: X.head }))];
    const inp = (v = "") => ({ v, s: X.input });
    if (!tasks.length) rows.push([{ v: "", s: X.sub }, { v: "Brak zadań na ten tydzień.", s: X.sub }]);
    tasks.forEach((t, i) => {
      rows.push([{ v: i + 1, s: X.task }, { v: t.title, s: X.task }, { v: t.effect || "", s: X.task }, { v: (t.planDays || []).length ? t.planDays.map(dayLabel).join(", ") : "bez dni", s: X.task },
        { v: t.estH || "", s: X.task }, { v: t.due ? D.fmtFull(t.due) : "", s: X.task }, inp(), inp(), inp()]);
      (t.subtasks || []).forEach((sb) => rows.push([{ v: "", s: X.sub }, { v: "   • " + sb.title, s: X.sub }, { v: "", s: X.sub }, { v: "", s: X.sub }, { v: "", s: X.sub }, { v: "", s: X.sub }, inp(RL().subDone(sb) ? "TAK" : ""), inp(), inp()]));
    });
    return { name: m.name, rows, cols: [5, 46, 38, 24, 9, 14, 14, 12, 36], freezeRow: 3, landscape: true, validations: [{ sqref: `G4:G${Math.max(4, rows.length)}`, list: ["TAK", "CZĘŚCIOWO", "NIE"] }] };
  }
  CT.actions["tm-xlsx"] = (el) => {
    const who = el.dataset.person; const ms = who === "all" ? members() : members().filter((m) => m.id === who);
    const pack = ms.map((m) => ({ m, tasks: listFor(m) })).filter((p) => p.tasks.length || who !== "all");
    if (!pack.length || !pack.some((p) => p.tasks.length)) { U.toast("Brak zadań do przekazania na ten tydzień."); return; }
    const blob = CT.xlsx.build(pack.map((p) => sheetFor(p.m, p.tasks)));
    const a = weekDays()[0]; const name = `lista-zadan-${who === "all" ? "zespol" : plain(ms[0].name)}-${a}.xlsx`;
    CT.xlsx.save(blob, name);
    const ids = pack.flatMap((p) => p.tasks.map((t) => t.id)); R().markHandedOver(ids, `lista z ${D.fmtDay(D.today())}`);
    U.toast(`Pobrano ${name}: ${ids.length} ${ids.length === 1 ? "zadanie" : "zadań"}. Oznaczono jako przekazane.`);
  };

  /* ---------- karta „Przypisz zadanie” ---------- */
  function openCard(id, preset) {
    const t = id ? R().get("tasks", id) : null; if (id && !t) return;
    const s = st(); s.card = id || "new";
    s.draft = t ? clone(t) : Object.assign(CT.mockData.taskCreate({ team: true, status: "w_kolejce" }), preset || {});
    const d = U.dialog(`<div id="tmc"></div>`, { wide: true }); d.classList.add("tkw");
    d.addEventListener("close", () => { d.classList.remove("tkw"); const q = st(); q.card = null; q.draft = null; }, { once: true });
    renderCard();
  }
  const perDay = (x) => (x.estH > 0 && (x.planDays || []).length ? Number(x.estH) / x.planDays.length : 0);
  function renderCard() {
    const s = st(); const box = document.getElementById("tmc"); if (!box || !s.draft) return;
    const x = s.draft; const isNew = s.card === "new"; const ms = members(); const keep = (box.closest(".dlg-in") || box).scrollTop;
    const set = (k, extra = "") => `data-act-change="tm-set" data-k="${k}" ${extra}`;
    const fld = (l, h) => `<div class="tkfr"><label>${l}</label>${h}</div>`;
    const btn = (act, attrs, on, txt) => `<button type="button" class="chip${on ? " on" : ""}" data-act="${act}" ${attrs}>${esc(txt)}</button>`;
    const cap = (x.assigneeId && (R().get("team", x.assigneeId) || {}).capH) || C.teamCapH;
    const days = (x.planDays || []).slice().sort();
    const rows = days.map((d) => { const base = x.assigneeId ? RL().dayLoad(x.assigneeId, d, isNew ? "" : x.id) : 0; const add = perDay(x); const tot = base + add; const over = tot > cap + 1e-9;
      return `<div class="tmlr${over ? " over" : ""}"><span>${esc(dayLabel(d))}</span><span class="tmbarh"><i class="b" style="width:${Math.min(100, (base / cap) * 100)}%"></i><i class="a" style="width:${Math.min(100 - Math.min(100, (base / cap) * 100), (add / cap) * 100)}%"></i></span><b>${nf(tot)} / ${nf(cap)} h</b></div>`; }).join("");
    const overs = days.filter((d) => (x.assigneeId ? RL().dayLoad(x.assigneeId, d, isNew ? "" : x.id) : 0) + perDay(x) > cap + 1e-9);
    const dep = R().teamTasks((k) => !k.archived && k.id !== x.id && k.status !== "wykonane").map((k) => [k.id, k.title]);
    const wd = weekDays();
    box.innerHTML = `<div class="tkh"><small>${isNew ? "Nowe zadanie zespołu" : "Zadanie zespołu"}</small><input class="tkti" value="${esc(x.title)}" ${set("title")} placeholder="Nazwa zadania" aria-label="Nazwa zadania"></div>
      <p class="muted small">Zadanie, które trzeba zrobić, ale nie wiesz jeszcze kto i kiedy, zapisz jako „Do przydzielenia”. Osobę, dział, dni i godziny ustawisz później.</p>
      <div class="tkstbar">${C.teamStatuses.map(([k, l]) => `<button type="button" class="stb${x.status === k ? " on" : ""}" style="--c:${STCOL[k]}" data-act="tm-d-status" data-val="${k}"><i></i>${l}</button>`).join("")}</div>
      <div class="tkgrid"><div class="tkl">
        <section class="tkcs"><h4>Co ma być efektem</h4><textarea rows="3" ${set("effect")} placeholder="Kryterium ukończenia: po czym poznasz, że zadanie jest zrobione">${esc(x.effect || "")}</textarea></section>
        <section class="tkcs"><h4>Odpowiedzialny</h4><div class="tkq">${ms.map((m) => btn("tm-d-owner", `data-val="${m.id}"`, x.assigneeId === m.id, m.name)).join("")}${btn("tm-d-owner", 'data-val=""', !x.assigneeId, "Do przydzielenia")}</div>
          ${x.assigneeId && ms.length > 1 ? `<div class="tkfr"><label>Razem z (pomoc drugiej osoby; jej czas wpiszesz jako jej wpis)</label><div class="tkq">${ms.filter((m) => m.id !== x.assigneeId).map((m) => btn("tm-d-with", `data-val="${m.id}"`, (x.withIds || []).includes(m.id), m.name)).join("")}</div></div>` : ""}
          ${fld("Dział do rozliczenia" + (x.assigneeId ? " (wymagany)" : " (wymagany po przypisaniu osoby)"), `<div class="tkq">${C.teamDepts.map(([k, l]) => btn("tm-d-dept", `data-val="${k}"`, x.dept === k, l)).join("")}${btn("tm-d-dept", 'data-val=""', !x.dept, "Do ustalenia")}</div>`)}</section>
        <section class="tkcs"><h4>Kiedy i ile</h4>
          <div class="tkfr"><label>Dni pracy (ten widok: tydzień ${esc(D.fmtDay(wd[0]))})</label><div class="tkq">${wd.map((d, i) => btn("tm-d-day", `data-val="${d}"`, days.includes(d), DAYL[i])).join("")}</div></div>
          <div class="tkfr"><label>Inny dzień</label><input type="date" ${set("_addDay", 'data-re="1"')} value=""></div>
          ${days.length ? `<p class="muted small">Wybrane: ${days.map((d) => `<button type="button" class="tkpill" data-act="tm-d-day" data-val="${d}" title="Usuń dzień">${esc(dayLabel(d))} ×</button>`).join(" ")}</p>` : ""}
          ${fld("Plan godzin (rozłożony równo na dni pracy)", `<input type="number" min="0" step="0.5" ${set("estH", 'data-re="1"')} value="${x.estH ?? ""}" placeholder="np. 6">`)}
          ${fld("Termin zakończenia (opcjonalnie)", `<input type="date" ${set("due")} value="${esc(x.due || "")}">`)}</section>
        <section class="tkcs"><h4>Opis</h4><textarea rows="3" ${set("description")} placeholder="Szczegóły, linki, ustalenia (opcjonalnie)">${esc(x.description || "")}</textarea></section>
        <section class="tkcs"><h4>Podzadania</h4>${(x.subtasks || []).length ? (x.subtasks || []).map((sb) => `<div class="tksub${sb.done ? " done" : ""}"><input type="checkbox" ${sb.done ? "checked" : ""} data-act-change="tm-d-sub-done" data-sid="${sb.id}" aria-label="Wykonane"><input class="tmsubti" value="${esc(sb.title)}" data-act-change="tm-d-sub-title" data-sid="${sb.id}" aria-label="Nazwa podzadania"><button type="button" class="tkx" data-act="tm-d-sub-del" data-sid="${sb.id}" title="Usuń podzadanie" aria-label="Usuń podzadanie">×</button></div>`).join("") : `<p class="muted small">Brak podzadań.</p>`}
          <div class="tkadd"><input id="tmc-sub" placeholder="Nowe podzadanie…" onkeydown="if(event.key==='Enter'){event.preventDefault();CT.actions['tm-d-sub-add']()}"><button type="button" class="btn small ghost" data-act="tm-d-sub-add">Dodaj</button></div></section>
      </div><div class="tkr">
        <section class="tkcs"><h4>${x.assigneeId ? "Obciążenie: " + esc(pname(x.assigneeId)) : "Zadanie trafi do kolejki"}</h4>
          ${x.assigneeId ? (rows ? `<p class="muted small">Limit ${nf(cap)} h dziennie. Szare to zadania już zaplanowane, zielone to to zadanie.</p>${rows}<p class="tmsum${overs.length ? " bad" : ""}">${overs.length ? `Przekroczony limit w: ${overs.map(dayLabel).join(", ")}. Możesz zapisać, ale tablica pokaże ostrzeżenie.` : "Mieści się w limicie godzin."}</p>` : `<p class="muted small">Wybierz dni pracy i plan godzin, żeby zobaczyć obciążenie.</p>`)
            : `<p class="muted small">Zadanie pojawi się na tablicy w sekcji „Do przydzielenia”, bez osoby i terminu. Przydzielisz je później z karty zadania.</p>`}</section>
        <section class="tkcs"><h4>Pola</h4>${fld("Grupa", `<select ${set("group")}><option value="">–</option>${(lists().groups || []).map((v) => `<option ${v === x.group ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`)}
          ${fld("Zależy od zadania", `<select ${set("dependsOn")}><option value="">Brak</option>${dep.map(([v, l]) => `<option value="${v}" ${v === x.dependsOn ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`)}</section>
      </div></div>
      <p class="tmerr" id="tmc-err" role="alert"></p>
      <div class="tkbarf show">${isNew ? "" : `<button class="btn ghost small danger" data-act="tm-delete" data-id="${esc(s.card)}">Usuń zadanie</button>`}<span class="grow"></span><button class="btn ghost small" data-act="dlg-close">Anuluj</button><button class="btn small primary" data-act="tm-save">${isNew ? "Utwórz zadanie" : "Zapisz zmiany"}</button></div>`;
    (box.closest(".dlg-in") || box).scrollTop = keep;
  }
  CT.actions["tm-new"] = () => openCard(null);
  CT.actions["tm-edit"] = (el) => openCard(el.dataset.id);
  CT.actions["tm-set"] = (el) => {
    const s = st(); if (!s.draft) return; const k = el.dataset.k;
    if (k === "_addDay") { if (el.value && !s.draft.planDays.includes(el.value)) s.draft.planDays.push(el.value); }
    else s.draft[k] = k === "estH" ? (el.value === "" ? null : Number(el.value)) : el.value;
    if (el.dataset.re) renderCard();
  };
  CT.actions["tm-d-owner"] = (el) => { const d = st().draft; d.assigneeId = el.dataset.val; d.withIds = (d.withIds || []).filter((i) => i !== d.assigneeId); renderCard(); };
  CT.actions["tm-d-with"] = (el) => { const d = st().draft; const v = el.dataset.val; d.withIds = (d.withIds || []).includes(v) ? d.withIds.filter((i) => i !== v) : [...(d.withIds || []), v]; renderCard(); };
  CT.actions["tm-d-dept"] = (el) => { st().draft.dept = el.dataset.val; renderCard(); };
  CT.actions["tm-d-day"] = (el) => { const d = st().draft; const v = el.dataset.val; d.planDays = d.planDays.includes(v) ? d.planDays.filter((i) => i !== v) : [...d.planDays, v]; renderCard(); };
  CT.actions["tm-d-status"] = (el) => { st().draft.status = el.dataset.val; renderCard(); };
  const dsub = (sid) => (st().draft.subtasks || []).find((x) => x.id === sid);
  CT.actions["tm-d-sub-done"] = (el) => { const sb = dsub(el.dataset.sid); if (sb) { sb.done = el.checked; renderCard(); } };
  CT.actions["tm-d-sub-title"] = (el) => { const sb = dsub(el.dataset.sid); if (sb) sb.title = el.value; };
  CT.actions["tm-d-sub-del"] = (el) => { const d = st().draft; d.subtasks = d.subtasks.filter((x) => x.id !== el.dataset.sid); renderCard(); };
  CT.actions["tm-d-sub-add"] = () => {
    const i = document.getElementById("tmc-sub"); const v = i && i.value.trim(); if (!v) return;
    st().draft.subtasks.push({ id: "st_new" + Math.random().toString(36).slice(2, 9), title: v, done: false, planFrom: "", planTo: "", children: [] });
    renderCard(); const n = document.getElementById("tmc-sub"); if (n) n.focus();
  };
  /* Usunięcie nie zmienia rozliczenia: zadanie zostaje w danych jako usunięte, razem z wpisami czasu. */
  CT.actions["tm-delete"] = (el) => {
    const t = R().get("tasks", el.dataset.id); if (!t) return; const id = t.id; const h = RL().spentH(t);
    U.confirm(`Usunąć zadanie „${t.title}”? Zniknie z tablicy i wyszukiwarki. Wpisane godziny${h ? ` (${nf(h)} h)` : ""} zostają w rozliczeniu działów, raport się nie zmieni.`, "Usuń zadanie", () => { R().deleteTeamTask(id); U.toast("Usunięto zadanie. Rozliczenie bez zmian."); }, true);
  };
  CT.actions["tm-save"] = () => {
    const s = st(); const x = s.draft; if (!x) return; const err = (m) => { const e = document.getElementById("tmc-err"); if (e) e.textContent = m; U.toast(m); };
    if (!String(x.title || "").trim()) return err("Podaj nazwę zadania.");
    if (x.assigneeId && !x.dept) return err("Wybierz dział do rozliczenia (Digital albo E-commerce) albo ustaw „Do przydzielenia”.");
    const vals = { title: x.title.trim(), effect: x.effect || "", assigneeId: x.assigneeId || "", withIds: x.assigneeId ? x.withIds : [], dept: x.dept || "", planDays: x.planDays, estH: x.estH, due: x.due || "", group: x.group || "", dependsOn: x.dependsOn || "", team: true, status: x.status, description: x.description || "", subtasks: x.subtasks || [] };
    if (s.card === "new") {
      vals.owner = R().role();
      R().saveTask(null, vals); U.toast(vals.assigneeId ? `Zadanie zapisane dla: ${pname(vals.assigneeId)}.` : "Zadanie zapisane na liście „Do przydzielenia”.");
    } else { R().saveTask(s.card, vals); U.toast("Zapisano zmiany w zadaniu."); }
    U.closeDialog();
  };

  /* ---------- widok: rozliczenie działów ---------- */
  const rs = () => (U.state.tmr = U.state.tmr || { period: "month", from: "", to: "" });
  function range() {
    const s = rs(); const t = D.today();
    if (s.period === "week") { const a = D.weekStart(t); return [a, D.addDays(a, 6)]; }
    if (s.period === "d30") return [D.addDays(t, -29), t];
    if (s.period === "custom") return [s.from || "0000-01-01", s.to || "9999-12-31"];
    return [D.monthStart(t.slice(0, 7)), D.monthEnd(t.slice(0, 7))];
  }
  const pct = (n, tot) => (tot ? Math.round((n / tot) * 100) + "%" : "–");
  CT.views["team/rozliczenie"] = () => {
    const s = rs(); const [a, b] = range(); const rep = RL().deptReport(a, b); const people = RL().personReport(a, b);
    const depts = Object.values(rep.rows); const totS = depts.reduce((n, d) => n + d.spentH, 0); const totT = depts.reduce((n, d) => n + d.tasks, 0);
    const seg = (v, l) => `<button class="chip${s.period === v ? " on" : ""}" data-act="tmr-set" data-key="period" data-val="${v}">${l}</button>`;
    const bar = `<div class="tkfl"><span>Okres:</span>${seg("week", "Ten tydzień")}${seg("month", "Ten miesiąc")}${seg("d30", "30 dni")}${seg("custom", "Własny")}`
      + (s.period === "custom" ? `<label class="fsel"><span>Od</span><input type="date" value="${esc(s.from)}" data-act-change="tmr-date" data-key="from"></label><label class="fsel"><span>Do</span><input type="date" value="${esc(s.to)}" data-act-change="tmr-date" data-key="to"></label>` : "") + `</div>`;
    const deptRows = depts.map((d) => `<tr><td><span class="tmpill" style="--c:${DCOL[d.key]}">${esc(d.label)}</span></td><td>${d.tasks}</td><td>${d.done}</td><td>${nf(d.plannedH)} h</td><td><b>${nf(d.spentH)} h</b></td><td>${pct(d.spentH, totS)}</td><td>${Object.entries(d.byPerson).map(([id, h]) => `${esc(pname(id))} ${nf(h)} h`).join(", ") || "–"}</td></tr>`).join("");
    const pRows = people.sort((x, y) => y.spentH - x.spentH).map((p) => `<tr><td><b>${esc(pname(p.id))}</b></td><td>${p.tasks}</td><td>${p.done}</td><td>${nf(p.plannedH)} h</td><td><b>${nf(p.spentH)} h</b></td><td>${C.teamDepts.map(([k, l]) => `${esc(l)} ${nf(p.byDept[k] || 0)} h`).join(" · ")}${p.byDept[""] ? ` · bez działu ${nf(p.byDept[""])} h` : ""}</td></tr>`).join("");
    const noted = [rep.queue ? `${rep.queue} ${rep.queue === 1 ? "zadanie czeka" : "zadań czeka"} w „Do przydzielenia” i nie jest liczone do żadnego działu.` : "", rep.noDept ? `${rep.noDept} przydzielonych zadań nie ma działu, więc nie jest liczonych (ustaw dział na karcie zadania).` : ""].filter(Boolean);
    return U.head("Rozliczenie działów", `${esc(D.fmtDay(a))} – ${esc(D.fmtDay(b))}. Zadania liczą się działowi zadania; godziny to wpisy czasu (data wpisu), plan to godziny rozłożone na dni pracy w okresie.`,
      `<button class="btn ghost" data-act="tmr-csv">Pobierz CSV</button><button class="btn ghost" data-act="tmr-print">Drukuj / PDF</button>`) + bar
      + `<div class="rpkpi"><div class="rpk"><b>${totT}</b><span>zadań w okresie</span></div><div class="rpk"><b>${nf(totS)} h</b><span>wpisanego czasu</span></div>${depts.map((d) => `<div class="rpk"><b>${pct(d.spentH, totS)}</b><span>czasu: ${esc(d.label)}</span></div>`).join("")}</div>`
      + `<section class="card tmtab"><h3>Działy</h3><div class="tmscroll"><table class="t"><thead><tr><th>Dział</th><th>Zadania</th><th>Wykonane</th><th>Plan</th><th>Czas</th><th>Udział</th><th>Kto pracował</th></tr></thead><tbody>${deptRows}</tbody></table></div>${noted.map((n) => `<p class="muted small">${esc(n)}</p>`).join("")}</section>`
      + `<section class="card tmtab"><h3>Osoby</h3>${pRows ? `<div class="tmscroll"><table class="t"><thead><tr><th>Osoba</th><th>Zadania (odpowiedzialny)</th><th>Wykonane</th><th>Plan</th><th>Czas</th><th>Czas wg działów</th></tr></thead><tbody>${pRows}</tbody></table></div>` : `<p class="muted small">Brak danych w tym okresie.</p>`}</section>`;
  };
  CT.actions["tmr-set"] = (el) => { rs()[el.dataset.key] = el.dataset.val; CT.render(); };
  CT.actions["tmr-date"] = (el) => { rs()[el.dataset.key] = el.value; CT.render(); };
  CT.actions["tmr-print"] = () => window.print();
  /* CSV: jeden wiersz na wpis czasu (dział z zadania) oraz wiersz na zadanie zaplanowane w okresie bez wpisów; separator „;”, UTF-8 z BOM. */
  CT.actions["tmr-csv"] = () => {
    const [a, b] = range(); const inR = (d) => d >= a && d <= b; const rows = [];
    R().teamAll((t) => t.assigneeId).forEach((t) => {
      const es = (t.timeEntries || []).filter((e) => inR(e.date));
      es.forEach((e) => rows.push([t.title, deptName(t.dept), stName(t.status), pname(t.assigneeId), pname(e.personId), e.date, e.hours, "czas", e.note || ""]));
      if (!es.length && (t.planDays || []).some(inR)) rows.push([t.title, deptName(t.dept), stName(t.status), pname(t.assigneeId), "", "", "", "plan", `${nf(t.estH || 0)} h, ${t.planDays.filter(inR).map(dayLabel).join(", ")}`]);
    });
    const head = ["Zadanie", "Dział", "Status", "Odpowiedzialny", "Osoba wpisu", "Data", "Godziny", "Rodzaj", "Notatka"];
    const q = (v) => { v = v == null ? "" : String(v); return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    const csv = "﻿" + [head].concat(rows).map((r) => r.map(q).join(";")).join("\r\n");
    const el = document.createElement("a"); el.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    el.download = `team-rozliczenie-${a}_${b}.csv`; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 2000);
    U.toast(`Pobrano rozliczenie: ${rows.length} wierszy.`);
  };

  /* ---------- widok: osoby ---------- */
  CT.views["team/osoby"] = () => {
    const ms = members(true);
    const cards = ms.map((m) => {
      const mine = R().teamTasks((t) => !t.archived && t.assigneeId === m.id && t.status !== "wykonane").length;
      return `<div class="card tmperson${m.active === false ? " off" : ""}"><div><b>${esc(m.name)}</b>${m.active === false ? ` <span class="tkpill">nieaktywna</span>` : ""}<br><small class="muted">${esc(m.role || "bez roli")} · limit ${nf(m.capH)} h/dzień · ${mine} zadań w toku</small></div><button class="btn small ghost" data-act="tm-person" data-id="${m.id}">Edytuj</button></div>`; }).join("");
    return U.head("Osoby w zespole", "Osoby nie mają kont w aplikacji: zadania i wpisy czasu wpisujesz za nie Ty. Osoby nie są usuwane (zadania i czas na nie wskazują), nieaktywna znika z list wyboru.", `<button class="btn primary" data-act="tm-person">+ Dodaj osobę</button>`)
      + (ms.length ? `<div class="tmpeople">${cards}</div>` : U.empty("Brak osób. Dodaj pierwszą, np. Nikodem lub Alicja.", ""));
  };
  CT.actions["tm-person"] = (el) => {
    const m = el && el.dataset && el.dataset.id ? R().get("team", el.dataset.id) : null;
    U.openForm({ title: m ? "Edytuj osobę" : "Nowa osoba", saveLabel: m ? "Zapisz" : "Dodaj osobę",
      fields: [{ k: "name", label: "Imię", req: true, max: 60 }, { k: "role", label: "Rola (opcjonalnie)", ph: "np. Digital / E-commerce", max: 80 }, { k: "capH", label: "Limit godzin dziennie", type: "number", step: "0.5", min: 1 }, { k: "active", label: "Aktywna (widoczna na tablicy i w listach wyboru)", type: "checkbox" }],
      values: m ? { name: m.name, role: m.role, capH: m.capH, active: m.active !== false } : { capH: C.teamCapH, active: true },
      onSave: (v) => { if (!R().saveMember(m ? m.id : null, v)) return false; U.toast(m ? "Zapisano osobę." : "Dodano osobę."); } });
  };
})();
