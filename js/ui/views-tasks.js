/* Moje zadania: lista zadań, karta zadania (edycja na szkicu, zapis po potwierdzeniu) i nowe zadanie.
   Wszystko przez CT.repo (saveTask, archiveTask, updateSubtask) i CT.rules (taskAlerts, taskProgress). */
(() => {
  const U = CT.ui; const C = CT.config; const D = CT.dates;
  const R = () => CT.repo; const RL = () => CT.rules; const esc = U.esc;
  const V = "moje";
  const st = () => (U.state.tk = U.state.tk || { col: { wykonane: true, archiwum: true }, open: {}, card: null, draft: null, snap: "", moveOpen: false, closing: false });
  const PCOL = { "A+": "#4A1E3F", B: "#2B63B8", C: "#3C9AA0", D: "#9AA9AE" };
  const SCOL = { w_realizacji: "#1F5F5C", w_kolejce: "#B8832F", pomysly: "#7A6A9A", wykonane: "#4C8B5E", archiwum: "#8A949A" };
  const fd = (d) => (d ? `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(2, 4)}` : "");
  const lists = () => R().settings().taskLists || {};
  const strOpts = (arr, cur, blank) => (blank ? `<option value="">${esc(blank)}</option>` : "")
    + (cur && !(arr || []).includes(cur) ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : "")
    + (arr || []).map((v) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join("");
  const pairOpts = (pairs, cur, blank) => (blank ? `<option value="">${esc(blank)}</option>` : "")
    + pairs.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur ?? "") ? "selected" : ""}>${esc(l)}</option>`).join("");
  const prioLabel = (p) => `${p} ${C.taskPriorityNames[p] || ""}`.trim();
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- lista ---------- */
  function dateBlock(t) {
    const today = D.today(); const due = t.due, eta = t.eta;
    const rel = (d) => RL().relDay(d);
    const cls = (d) => { const n = RL().dayDiff(d, today); return n < 0 ? "over" : n <= 7 ? "soon" : ""; };
    const active = RL().taskActive(t);
    const c1 = due ? `<div class="tkd"><small>Termin zakończenia</small><b>${fd(due)}</b><em class="${eta || !active ? "" : cls(due)}">${eta ? "pierwotny" : rel(due)}</em></div>`
      : `<div class="tkd"><small>Termin zakończenia</small><b class="no">brak</b></div>`;
    const mv = RL().taskMoves(t);
    const c2 = eta ? `<div class="tkd"><small>Nowy termin zakończenia</small><b>${fd(eta)}</b><em class="${active ? cls(eta) : ""}">${rel(eta)}${due ? ` · przesunięty ${mv > 1 ? mv + "×" : "o " + RL().dayDiff(eta, due) + " dn."}` : ""}</em></div>` : "";
    return `<div class="tkds">${c1}${c2}</div>`;
  }
  /* Odhaczenia na liście trafiają do szkicu st().lp[idZadania] (kopia drzewa podzadań); zapis dopiero po „Zapisz”. */
  const lpView = (t) => { const l = st().lp; return l && l[t.id] ? Object.assign({}, t, { subtasks: l[t.id] }) : t; };
  function lpBar() {
    const n = Object.keys(st().lp || {}).length; if (!n) return "";
    return `<div class="lpbar" role="status"><span>● Niezapisane zmiany w ${n} ${n === 1 ? "zadaniu" : "zadaniach"} (odhaczone podzadania)</span><span class="sp"></span><button class="btn small ghost" data-act="tk-lp-discard">Odrzuć</button><button class="btn small primary" data-act="tk-lp-save">Zapisz</button></div>`;
  }
  function subRows(t, list, lvl) {
    return list.map((s) => {
      const done = RL().subDone(s); const p = (s.children || []).length ? RL().taskProgress({ subtasks: s.children }) : null;
      return `<div class="tksub${done ? " done" : ""}${lvl ? " lv2" : ""}"><input type="checkbox" ${done ? "checked" : ""} ${t.auto ? "disabled" : `data-act-change="tk-sub" data-id="${t.id}" data-sid="${s.id}"`} aria-label="${esc(s.title)}"><span>${esc(s.title)}</span>${p ? `<span class="tkpill">${p.done}/${p.total}</span>` : ""}</div>${subRows(t, s.children || [], lvl + 1)}`;
    }).join("");
  }
  function row(t0, by) {
    const t = lpView(t0);
    const p = RL().taskProgress(t); const al = RL().taskAlerts(t).sort((a, b) => b.s - a.s);
    const open = st().open[t.id];
    const f = (l, v) => (v ? `<span class="tkf"><small>${l}</small>${esc(v)}</span>` : "");
    const pct = p ? Math.round((p.done / p.total) * 100) : 0;
    const quick = !t.auto && !t.archived; /* zadania z postów mają status wyliczany, więc bez przycisków */
    return `<div class="tk" style="--pc:${PCOL[t.priority] || "#C9D4D8"}"><div class="tkline"><div class="tkm" data-act="tk-toggle" data-id="${t.id}" role="button" tabindex="0" aria-expanded="${!!open}">
      <div class="tkring${p ? "" : " none"}" style="--p:${pct}"><b>${p ? `${p.done}/${p.total}` : ""}</b></div>
      <div class="tkmain"><div class="tkt">${esc(t.title)}${t.group ? `<span class="tkg">${esc(t.group)}</span>` : ""}${by === "grupa" ? `<span class="tkst" style="--c:${SCOL[t.archived ? "archiwum" : t.status]}"><i></i>${t.archived ? "Archiwum" : esc(U.label(C.taskStatuses, t.status))}</span>` : ""}</div>
        <div class="tkmeta">${t.priority ? `<span class="tkpr"><b style="background:${PCOL[t.priority]}">${esc(t.priority)}</b>${esc(C.taskPriorityNames[t.priority] || "")}</span>` : ""}${f("Marka", t.taskBrand)}${f("Kierunek", t.direction)}${f("Typ", t.type)}${f("Kanał", t.salesChannel)}${t.hard ? `<span class="tkhard" title="Termin nie może zostać przesunięty bez zgody zlecającego"><b>!</b>Nieprzekładalne bez zgody</span>` : ""}</div>
        ${al.length ? `<div class="tkal">${al.map((a) => `<span class="al s${a.s}">${a.s === 2 ? "⚠" : "●"} ${esc(a.x)}</span>`).join("")}</div>` : ""}</div>
      ${dateBlock(t)}</div>${quick && t.status !== "wykonane" ? `<button class="btn small ghost tkdone" data-act="tk-status" data-id="${t.id}" data-val="wykonane" aria-label="Oznacz jako wykonane: ${esc(t.title)}">✓ Wykonane</button>` : ""}</div>
      ${open ? `<div class="tksd">${quick ? `<div class="tkstbar" role="group" aria-label="Status zadania">${C.taskStatuses.map(([k, l]) => `<button class="stb${t.status === k ? " on" : ""}" style="--c:${SCOL[k]}" data-act="tk-status" data-id="${t.id}" data-val="${k}" aria-pressed="${t.status === k}"><i></i>${l}</button>`).join("")}</div>` : ""}${(t.subtasks || []).length ? subRows(t, t.subtasks, 0) : `<p class="muted small">Brak podzadań.</p>`}<div class="tkacts"><button class="btn small ghost" data-act="tk-open" data-id="${t.id}">${t.auto ? "Otwórz post" : "Otwórz kartę zadania"}</button></div></div>` : ""}</div>`;
  }
  function focusStrip(all) {
    const items = all.filter((t) => t.status === "w_realizacji" && !t.archived && (t.hard || RL().taskAlerts(t).length))
      .sort((a, b) => Math.max(0, ...RL().taskAlerts(b).map((x) => x.s)) - Math.max(0, ...RL().taskAlerts(a).map((x) => x.s))).slice(0, 3);
    if (!items.length) return "";
    return `<div class="tknow">${items.map((t) => { const a = RL().taskAlerts(t).sort((x, y) => y.s - x.s); const p = RL().taskProgress(t);
      return `<button class="tkn" data-act="tk-open" data-id="${t.id}"><strong>${esc(t.title)}</strong><small>${esc(t.group || "")}${p ? ` · ${p.done}/${p.total} kroków` : ""}</small>${a[0] ? `<span class="al s${a[0].s}">${esc(a[0].x)}</span>` : ""}</button>`; }).join("")}</div>`;
  }
  CT.views["zadania/lista"] = (r) => {
    const f = (k) => U.filterVal(V, k); const s = st();
    const open = r.q.get("task");
    if (open && R().get("tasks", open) && !U.state.taskOpened) { U.state.taskOpened = open; setTimeout(() => openCard(open), 0); }
    const by = f("by") || "status"; const prio = f("pr"); const alertOnly = f("alert") === "1"; const showArch = f("arch") === "1";
    const all = R().myTasks();
    const match = (t) => (!prio || t.priority === prio) && (!alertOnly || RL().taskAlerts(t).some((a) => a.s === 2))
      && U.match(f("q"), t.title, t.description, t.group, t.taskBrand, t.partner, t.type, t.direction, t.salesChannel);
    const live = all.filter((t) => !t.archived && match(t));
    const byDue = (a, b) => (RL().taskDue(a) || "9").localeCompare(RL().taskDue(b) || "9");
    let secs;
    if (by === "grupa") {
      const names = (lists().groups || []).slice(); all.forEach((t) => { if (t.group && !names.includes(t.group)) names.push(t.group); });
      secs = names.concat([""]).map((g) => ({ key: "g:" + g, name: g || "Bez grupy", c: "#4A1E3F",
        it: live.filter((t) => (t.group || "") === g).sort((a, b) => C.taskStatuses.findIndex((x) => x[0] === a.status) - C.taskStatuses.findIndex((x) => x[0] === b.status) || byDue(a, b)) })).filter((x) => x.it.length);
    } else {
      secs = C.taskStatuses.map(([k, l]) => ({ key: k, name: l, c: SCOL[k], it: live.filter((t) => t.status === k).sort(byDue) }));
    }
    if (showArch) secs.push({ key: "archiwum", name: "Archiwum", c: SCOL.archiwum, it: all.filter((t) => t.archived && match(t)).sort(byDue) });
    const showPosts = f("pst") !== "0"; let postHidden = 0;
    if (showPosts) {
      const lim = D.addDays(D.today(), 14); const mine = RL().postTasks().filter(match);
      const vis = s.pAll ? mine : mine.filter((t) => !t.due || t.due <= lim); postHidden = mine.length - vis.length;
      if (vis.length || postHidden) secs.push({ key: "posty", name: "Z postów (automatyczne)", c: "#3C9AA0", it: vis });
    }
    const seg = (k, l, cur) => `<button class="chip${cur === k ? " on" : ""}" data-act="tk-filter" data-key="by" data-val="${k}">${l}</button>`;
    const filters = `<div class="tkfl"><span>Pokaż:</span>${seg("status", "wg statusu", by)}${seg("grupa", "wg grup", by)}<span class="tksp">Priorytet:</span>`
      + C.taskPriorities.map(([p]) => `<button class="chip${prio === p ? " on" : ""}" data-act="tk-filter" data-key="pr" data-val="${prio === p ? "" : p}">${p}</button>`).join("")
      + `<button class="chip red${alertOnly ? " on" : ""}" data-act="tk-filter" data-key="alert" data-val="${alertOnly ? "" : "1"}">⚠ tylko pilne</button>`
      + `<button class="chip${showArch ? " on" : ""}" data-act="tk-filter" data-key="arch" data-val="${showArch ? "" : "1"}">Archiwum</button><button class="chip${showPosts ? " on" : ""}" data-act="tk-filter" data-key="pst" data-val="${showPosts ? "0" : ""}">Z postów</button>${U.filterSearch(V, "Szukaj zadań…")}</div>`;
    const band = (x) => {
      const col = s.col[x.key]; const tot = x.it.reduce((a, t) => { const p = RL().taskProgress(t); return [a[0] + (p ? p.done : 0), a[1] + (p ? p.total : 0)]; }, [0, 0]);
      return `<div class="tkband" style="--c:${x.c}"><button class="tkbh" data-act="tk-col" data-key="${esc(x.key)}" aria-expanded="${!col}"><span class="ar">${col ? "▶" : "▼"}</span><h2>${esc(x.name)}</h2><span class="cnt">${x.it.length}</span>${tot[1] ? `<span class="tkmeter"><i style="width:${(tot[0] / tot[1]) * 100}%"></i></span><small>${tot[0]} z ${tot[1]} kroków</small>` : ""}</button>${col ? "" : x.it.map((t) => row(t, by)).join("") || `<p class="muted small tkempty">Brak zadań dla wybranych filtrów.</p>`}${x.key === "posty" && !col ? `<p class="muted small tkempty">Wyliczane z postów, nie są zapisywane. Kroki odhaczają się same po uzupełnieniu posta. ${postHidden ? `<button class="btn small ghost" data-act="tk-pall">Pokaż jeszcze ${postHidden} z dalszym terminem</button>` : s.pAll ? `<button class="btn small ghost" data-act="tk-pall">Tylko do 14 dni</button>` : ""}</p>` : ""}</div>`;
    };
    return U.head("Moje zadania", `${D.fmtFull(D.today())} · praca własna. Puste pola są ukryte; na dole zadania wyliczane z postów (tylko do odczytu).`, `<button class="btn ghost" data-act="tk-import">Importuj z CSV</button><button class="btn primary" data-act="tk-new">+ Nowe zadanie</button>`)
      + (U.reviewBanner ? U.reviewBanner() : "") + (all.length ? focusStrip(all) + filters + secs.map(band).join("") : U.empty("Brak zadań. Dodaj pierwsze albo zaimportuj listę z pliku CSV.", `<button class="btn ghost" data-act="tk-import">Importuj z CSV</button> <button class="btn primary" data-act="tk-new">+ Nowe zadanie</button>`)) + lpBar();
  };
  CT.actions["tk-toggle"] = (el) => { const s = st(); s.open[el.dataset.id] = !s.open[el.dataset.id]; CT.render(); };
  CT.actions["tk-status"] = (el) => {
    const s = st(); const id = el.dataset.id;
    /* „Wykonane” odhacza wszystkie podzadania, więc niezapisane odhaczenia z listy przestają być potrzebne; „Cofnij” je przywraca. */
    const lp = el.dataset.val === "wykonane" && s.lp && s.lp[id];
    U.setTaskStatus(id, el.dataset.val, lp ? () => { s.lp = s.lp || {}; s.lp[id] = lp; CT.render(); } : null);
    if (lp) { delete s.lp[id]; CT.render(); }
  };
  CT.actions["tk-col"] = (el) => { const s = st(); s.col[el.dataset.key] = !s.col[el.dataset.key]; CT.render(); };
  CT.actions["tk-filter"] = (el) => { U.state.filters[V] = U.state.filters[V] || {}; U.state.filters[V][el.dataset.key] = el.dataset.val; CT.render(); };
  CT.actions["tk-sub"] = (el) => {
    const t = R().get("tasks", el.dataset.id); if (!t) return;
    const s = st(); s.lp = s.lp || {};
    const copy = s.lp[t.id] || clone(t.subtasks || []);
    const find = (a, id) => { for (const x of a) { if (x.id === id) return x; const r = find(x.children || [], id); if (r) return r; } return null; };
    const sub = find(copy, el.dataset.sid); if (!sub) return;
    const v = el.checked; (sub.children || []).length ? RL().subLeaves(sub.children).forEach((l) => { l.done = v; }) : (sub.done = v);
    if (JSON.stringify(copy) === JSON.stringify(t.subtasks || [])) delete s.lp[t.id]; else s.lp[t.id] = copy;
    CT.render();
  };
  CT.actions["tk-lp-save"] = () => {
    const s = st(); const ids = Object.keys(s.lp || {}); let n = 0;
    ids.forEach((id) => { if (R().get("tasks", id)) { R().saveTask(id, { subtasks: s.lp[id] }); n++; } });
    s.lp = {}; CT.render(); U.toast(`Zapisano zmiany w ${n} ${n === 1 ? "zadaniu" : "zadaniach"}.`);
  };
  CT.actions["tk-lp-discard"] = () => { st().lp = {}; CT.render(); };
  document.addEventListener("keydown", (e) => { const m = e.target.closest && e.target.closest(".tkm[data-act]"); if (m && e.target === m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); CT.actions["tk-toggle"](m); } });

  /* ---------- karta zadania ---------- */
  const dirty = () => { const s = st(); return !!s.draft && JSON.stringify(s.draft) !== s.snap; };
  function openCard(id) {
    const t = R().get("tasks", id); if (!t) return;
    const s = st(); s.card = id; s.draft = clone(t); s.snap = JSON.stringify(s.draft); s.moveOpen = false; s.closing = false;
    if (s.lp && s.lp[id]) { s.draft.subtasks = clone(s.lp[id]); delete s.lp[id]; } /* odhaczenia z listy przechodzą do szkicu karty */
    const d = U.dialog(`<div id="tkc"></div>`, { wide: true });
    d.classList.add("tkw");
    const x = d.querySelector(".dlg-x"); if (x) x.dataset.act = "tk-close";
    d.oncancel = (e) => { if (dirty()) { e.preventDefault(); st().closing = true; renderCard(); } };
    d.addEventListener("close", () => { d.classList.remove("tkw"); d.oncancel = null; const q = st(); q.card = null; q.draft = null; }, { once: true });
    renderCard();
  }
  CT.actions["tk-open"] = (el) => { const id = el.dataset.id; if (id.startsWith("post:")) { const t = RL().postTasks().find((x) => x.id === id); if (t) CT.go(`post/${t.postId}?v=${t.versionId}`); return; } openCard(id); };
  CT.actions["tk-pall"] = () => { const s = st(); s.pAll = !s.pAll; CT.render(); };
  CT.actions["tk-close"] = () => { if (dirty()) { st().closing = true; renderCard(); } else U.closeDialog(); };
  CT.actions["tk-close-force"] = () => U.closeDialog();
  CT.actions["tk-back"] = () => { st().closing = false; renderCard(); };
  CT.actions["tk-discard"] = () => { const s = st(); const t = R().get("tasks", s.card); if (!t) return; s.draft = clone(t); s.snap = JSON.stringify(s.draft); s.moveOpen = false; s.closing = false; renderCard(); };

  const findIn = (a, id) => { for (const x of a) { if (x.id === id) return x; const r = findIn(x.children || [], id); if (r) return r; } return null; };
  CT.actions["tkd-set"] = (el) => {
    const s = st(); const k = el.dataset.k; let v = el.type === "checkbox" ? el.checked : el.value;
    if (k === "effort") v = v === "" ? null : Number(v);
    s.draft[k] = v;
    if (k === "status" && v === "wykonane") RL().subLeaves(s.draft.subtasks).forEach((l) => { l.done = true; });
    if (el.dataset.re) renderCard(); else updBar();
  };
  CT.actions["tkd-status"] = (el) => { const s = st(); s.draft.status = el.dataset.val; if (el.dataset.val === "wykonane") RL().subLeaves(s.draft.subtasks).forEach((l) => { l.done = true; }); renderCard(); };
  CT.actions["tkd-sub"] = (el) => {
    const sub = findIn(st().draft.subtasks, el.dataset.sid); if (!sub) return;
    const v = el.checked; (sub.children || []).length ? RL().subLeaves(sub.children).forEach((l) => { l.done = v; }) : (sub.done = v); renderCard();
  };
  CT.actions["tkd-sub-plan"] = (el) => {
    const sub = findIn(st().draft.subtasks, el.dataset.sid); if (!sub) return;
    const old = sub[el.dataset.w]; sub[el.dataset.w] = el.value;
    if (sub.planFrom && sub.planTo && sub.planTo < sub.planFrom) { sub[el.dataset.w] = old; U.toast("Koniec planu nie może być przed początkiem."); }
    renderCard();
  };
  CT.actions["tkd-sub-del"] = (el) => {
    const strip = (a) => a.filter((x) => x.id !== el.dataset.sid).map((x) => ({ ...x, children: strip(x.children || []) }));
    st().draft.subtasks = strip(st().draft.subtasks); renderCard();
  };
  CT.actions["tkd-sub-add"] = () => {
    const i = document.getElementById("tkc-sub"); const v = i && i.value.trim(); if (!v) return;
    st().draft.subtasks.push({ id: "st_new" + Math.random().toString(36).slice(2, 9), title: v, done: false, planFrom: "", planTo: "", children: [] }); renderCard();
    const n = document.getElementById("tkc-sub"); if (n) n.focus();
  };
  CT.actions["tkd-plan"] = (el) => {
    const s = st(); const d = s.draft;
    if (el.dataset.w === "clear") { d.planFrom = d.planTo = ""; }
    else if (el.dataset.w === "wk") { const ws = D.addDays(D.weekStart(D.today()), 7 * Number(el.dataset.off)); d.planFrom = ws; d.planTo = D.addDays(ws, 4); }
    else { const old = d[el.dataset.w]; d[el.dataset.w] = el.value; if (d.planFrom && d.planTo && d.planTo < d.planFrom) { d[el.dataset.w] = old; U.toast("Koniec planu nie może być przed początkiem."); } }
    renderCard();
  };
  CT.actions["tkd-move"] = () => { const s = st(); s.moveOpen = !s.moveOpen; renderCard(); };
  function updBar() { const b = document.getElementById("tkc-bar"); if (b) b.classList.toggle("show", dirty()); }

  CT.actions["tk-save"] = () => {
    const s = st(); const d = s.draft; const t = R().get("tasks", s.card); if (!d || !t) return;
    if (!String(d.title || "").trim()) { U.toast("Podaj nazwę zadania."); return; }
    if (d.eta && d.eta !== (t.eta || "") && d.eta <= D.today()) { U.toast("Nowy termin zakończenia musi być w przyszłości."); return; }
    R().saveTask(t.id, { ...d, title: d.title.trim() }, { why: d._why, ok: d._ok, note: d._note });
    ["group", "taskBrand", "direction", "type", "salesChannel"].forEach((k) => { const l = { group: "groups", taskBrand: "brands", direction: "directions", type: "types", salesChannel: "channels" }[k]; if (d[k]) R().ensureTaskListValue(l, d[k]); });
    const fresh = R().get("tasks", t.id); s.draft = clone(fresh); s.snap = JSON.stringify(s.draft); s.moveOpen = false; s.closing = false;
    U.toast("Zapisano zmiany w zadaniu."); renderCard();
  };
  CT.actions["tk-archive"] = () => { const s = st(); const t = R().get("tasks", s.card); if (!t) return; R().archiveTask(t.id, !t.archived); U.toast(t.archived ? "Zadanie wróciło z archiwum." : "Zadanie przeniesiono do archiwum."); U.closeDialog(); };
  CT.actions["tk-delete"] = () => {
    const t = R().get("tasks", st().card); if (!t) return; const id = t.id;
    U.confirm(`Usunąć zadanie „${t.title}” na stałe? Zamiast tego możesz przenieść je do archiwum.`, "Usuń na stałe", () => { R().remove("tasks", id); U.toast("Usunięto zadanie."); }, true);
  };

  const LOGK = { zmiana_terminu: ["Termin", "#FBE9C6"], zmiana_nowego_terminu: ["Termin", "#FBE9C6"], zmiana_statusu: ["Status", "#EBD5F3"], wpis_reczny: ["Wpis", "#CDE7E0"], utworzenie: ["Start", "#DCE7FA"], archiwizacja: ["Archiwum", "#E2E6E8"], przywrocenie: ["Archiwum", "#E2E6E8"] };
  function logHtml(t) {
    const l = (t.history || []).filter((e) => LOGK[e.type]).slice().reverse();
    if (!l.length) return `<p class="muted small">Brak wpisów. W historii zapisują się: przesunięcia terminu, zmiany statusu i Twoje wpisy.</p>`;
    return `<div class="tklog">${l.map((e) => { const k = LOGK[e.type]; const isTerm = e.type.startsWith("zmiana_") && e.type !== "zmiana_statusu";
      const body = isTerm ? `<b>${fd(e.from) || "brak"} → ${fd(e.to) || "brak"}</b>${e.type === "zmiana_terminu" ? " (termin zakończenia)" : ""}${e.why ? `<br>Powód: ${esc(e.why)}` : ""}${e.ok ? `<br>Zgoda: ${esc(e.ok)}` : ""}` : esc(e.desc);
      return `<div class="tkle"><span class="d">${fd((e.at || "").slice(0, 10))}</span><span class="pill" style="background:${k[1]}">${k[0]}</span><div>${body}</div></div>`; }).join("")}</div>`;
  }
  function subTree(list, lvl) {
    return list.map((s) => {
      const done = RL().subDone(s); const p = (s.children || []).length ? RL().taskProgress({ subtasks: s.children }) : null;
      return `<div class="tksub${done ? " done" : ""}${lvl ? " lv2" : ""}"><input type="checkbox" ${done ? "checked" : ""} data-act-change="tkd-sub" data-sid="${s.id}" aria-label="${esc(s.title)}"><span class="kn">${esc(s.title)}</span>${p ? `<span class="tkpill">${p.done}/${p.total}</span>` : ""}
        <span class="tkpl" title="Planowana realizacja: od – do"><input type="date" value="${s.planFrom || ""}" data-act-change="tkd-sub-plan" data-sid="${s.id}" data-w="planFrom" aria-label="Plan od"><i>–</i><input type="date" value="${s.planTo || ""}" min="${s.planFrom || ""}" data-act-change="tkd-sub-plan" data-sid="${s.id}" data-w="planTo" aria-label="Plan do"></span>
        <button class="tkx" data-act="tkd-sub-del" data-sid="${s.id}" title="Usuń podzadanie" aria-label="Usuń podzadanie">×</button></div>${subTree(s.children || [], lvl + 1)}`;
    }).join("");
  }
  function renderCard() {
    const s = st(); const box = document.getElementById("tkc"); const t = R().get("tasks", s.card);
    if (!box || !t || !s.draft) return;
    const x = s.draft; const keep = (box.closest(".dlg-in") || box).scrollTop;
    const p = RL().taskProgress(x); const pc = p ? Math.round((p.done / p.total) * 100) : 0;
    const al = RL().taskAlerts(x).sort((a, b) => b.s - a.s);
    const set = (k, extra = "") => `data-act-change="tkd-set" data-k="${k}" ${extra}`;
    const fld = (l, h) => `<div class="tkfr"><label>${l}</label>${h}</div>`;
    const selS = (k, arr, cur) => fld(({ taskBrand: "Marka", direction: "Kierunek", type: "Typ zadania", salesChannel: "Kanał", group: "Grupa" })[k], `<select ${set(k, k === "group" ? 'data-re="1"' : "")}>${strOpts(arr, cur, "–")}</select>`);
    const moved = x.eta && x.eta !== (t.eta || "");
    const mv = RL().taskMoves(t) + (moved ? 1 : 0);
    const open = x.status !== "wykonane";
    box.innerHTML = `<div class="tkh"><small>${esc(x.group || "Bez grupy")} · zadanie</small><input class="tkti" value="${esc(x.title)}" ${set("title")} aria-label="Nazwa zadania"></div>
      <div class="tkstbar">${C.taskStatuses.map(([k, l]) => `<button class="stb${x.status === k ? " on" : ""}" style="--c:${SCOL[k]}" data-act="tkd-status" data-val="${k}"><i></i>${l}</button>`).join("")}${t.archived ? `<span class="tkpill">W archiwum</span>` : ""}${x.hard ? `<span class="tkhard"><b>!</b>Nieprzekładalne bez zgody</span>` : ""}</div>
      ${al.length ? `<div class="tkal">${al.map((a) => `<span class="al s${a.s}">${a.s === 2 ? "⚠" : "●"} ${esc(a.x)}</span>`).join("")}</div>` : ""}
      <div class="tkgrid"><div class="tkl">
        <section class="tkcs"><h4>Opis zadania</h4><textarea rows="5" ${set("description")} placeholder="Na czym polega zadanie? Cel, zakres, linki, ustalenia…">${esc(x.description)}</textarea></section>
        <section class="tkcs"><h4>Podzadania ${p ? `<small>${p.done} z ${p.total} · ${pc}%</small>` : ""}</h4>${p ? `<div class="tkbar"><i style="width:${pc}%"></i></div>` : ""}${(x.subtasks || []).length ? subTree(x.subtasks, 0) : `<p class="muted small">Brak podzadań.</p>`}
          <div class="tkadd"><input id="tkc-sub" placeholder="Nowe podzadanie…" onkeydown="if(event.key==='Enter'){event.preventDefault();CT.actions['tkd-sub-add']()}"><button class="btn small ghost" data-act="tkd-sub-add">Dodaj</button></div></section>
        <section class="tkcs"><h4>Dziennik postępów</h4><div class="tkfr col"><label>Nowy wpis <i>(zapisze się razem ze zmianami na karcie)</i></label><textarea rows="2" ${set("_note")} placeholder="Co zrobione, na co czekasz, co blokuje…">${esc(x._note || "")}</textarea></div>${logHtml(t)}</section>
      </div><div class="tkr">
        <section class="tkcs"><h4>Terminy</h4><div class="tkds big"><div class="tkd"><small>Termin zakończenia</small><b>${fd(x.due) || "brak"}</b></div>${x.eta ? `<div class="tkd"><small>Nowy termin zakończenia</small><b>${fd(x.eta)}</b><em>przesunięty ${mv > 1 ? mv + "×" : "o " + RL().dayDiff(x.eta, x.due || x.eta) + " dn."}${moved ? " · niezapisany" : ""}</em></div>` : ""}</div>
          ${!x.due ? `<div class="tkfr"><label>Termin zakończenia</label><input type="date" ${set("due", 'data-re="1"')} value=""></div>` : ""}
          ${open ? `<button class="btn ghost small wide" data-act="tkd-move">⇄ Przesuń termin</button>` : ""}
          ${s.moveOpen && open ? `<div class="tkmv"><label>Nowy termin zakończenia</label><input type="date" ${set("eta", 'data-re="1"')} value="${x.eta && x.eta > D.today() ? x.eta : ""}" min="${D.addDays(D.today(), 1)}"><label>Powód</label><input ${set("_why")} value="${esc(x._why || "")}" placeholder="np. czekam na grafiki, inny priorytet"><label>Zgoda na przesunięcie <i>(opcjonalnie)</i></label><input ${set("_ok")} value="${esc(x._ok || "")}" placeholder="kto i kiedy się zgodził">${x.hard ? `<p class="muted small">To zadanie jest nieprzekładalne bez zgody. Wpis zgody jest opcjonalny, ale zostawia ślad.</p>` : ""}<p class="muted small">Nowy termin zapisze się po kliknięciu „Zapisz zmiany”.</p></div>` : ""}</section>
        <section class="tkcs"><h4>Plan realizacji</h4><p class="muted small">Kiedy planujesz nad tym pracować. To nie jest termin zakończenia i nie trafia do historii.</p>
          <div class="tkfr"><label>Od</label><input type="date" data-act-change="tkd-plan" data-w="planFrom" value="${x.planFrom || ""}"></div><div class="tkfr"><label>Do</label><input type="date" data-act-change="tkd-plan" data-w="planTo" min="${x.planFrom || ""}" value="${x.planTo || ""}"></div>
          <div class="tkq"><button class="btn small ghost" data-act="tkd-plan" data-w="wk" data-off="0">Ten tydzień</button><button class="btn small ghost" data-act="tkd-plan" data-w="wk" data-off="1">Przyszły tydzień</button><button class="btn small ghost" data-act="tkd-plan" data-w="clear">Wyczyść</button></div></section>
        <section class="tkcs"><h4>Pola</h4>${fld("Priorytet realizacji", `<select ${set("priority")}>${pairOpts(C.taskPriorities.map(([p]) => [p, prioLabel(p)]), x.priority, "–")}</select>`)}
          ${selS("taskBrand", lists().brands, x.taskBrand)}${selS("direction", lists().directions, x.direction)}${selS("type", lists().types, x.type)}${selS("salesChannel", lists().channels, x.salesChannel)}${selS("group", lists().groups, x.group)}
          ${fld("Nazwa partnera", `<input ${set("partner")} value="${esc(x.partner)}">`)}${fld("Osoba zlecająca", `<input ${set("requester")} value="${esc(x.requester)}">`)}${fld("Strona internetowa", `<input type="url" placeholder="https://" ${set("www")} value="${esc(x.www)}">`)}
          ${fld("Zaangażowanie dzienne", `<input type="number" min="0" step="0.5" placeholder="godz./dzień" ${set("effort")} value="${x.effort ?? ""}">`)}
          <label class="tkchk"><input type="checkbox" ${set("hard", 'data-re="1"')} ${x.hard ? "checked" : ""}><span>Nieprzekładalne bez zgody</span></label></section>
        <section class="tkcs"><h4>Powiązania</h4>${fld("Post", `<select ${set("postId")}>${pairOpts(U.opt.posts(), x.postId, "Brak")}</select>`)}${fld("Kampania", `<select ${set("campaignId")}>${pairOpts(U.opt.campaigns(), x.campaignId, "Brak")}</select>`)}${fld("Kanał social media", `<select ${set("channelId")}>${pairOpts(U.opt.channels(), x.channelId, "Brak")}</select>`)}</section>
        <section class="tkcs"><div class="tkq"><button class="btn small ghost" data-act="tk-archive">${t.archived ? "Przywróć z archiwum" : "Przenieś do archiwum"}</button><button class="btn small ghost danger" data-act="tk-delete">Usuń</button></div></section>
      </div></div>
      <div class="tkbarf${dirty() || s.closing ? " show" : ""}" id="tkc-bar">${s.closing ? `<span>Masz niezapisane zmiany. Zamknąć kartę bez zapisu?</span><span class="grow"></span><button class="btn ghost small" data-act="tk-back">Wróć do edycji</button><button class="btn ghost small danger" data-act="tk-close-force">Zamknij bez zapisu</button><button class="btn small primary" data-act="tk-save">Zapisz zmiany</button>`
        : `<span>● Niezapisane zmiany na karcie</span><span class="grow"></span><button class="btn ghost small" data-act="tk-discard">Odrzuć</button><button class="btn small primary" data-act="tk-save">Zapisz zmiany</button>`}</div>`;
    (box.closest(".dlg-in") || box).scrollTop = keep;
  }

  /* ---------- nowe zadanie ---------- */
  const opts = (arr) => (arr || []).map((v) => [v, v]);
  function openNew(preset = {}) {
    const L = lists();
    const fields = [
      { k: "title", label: "Nazwa zadania", req: true, wide: true },
      { k: "status", label: "Status", type: "select", options: C.taskStatuses, req: true },
      { k: "group", label: "Grupa", type: "select", options: opts(L.groups) },
      { k: "priority", label: "Priorytet realizacji", type: "select", options: C.taskPriorities.map(([p]) => [p, prioLabel(p)]) },
      { k: "taskBrand", label: "Marka", type: "select", options: opts(L.brands) },
      { k: "direction", label: "Kierunek", type: "select", options: opts(L.directions) },
      { k: "type", label: "Typ zadania", type: "select", options: opts(L.types) },
      { k: "salesChannel", label: "Kanał", type: "select", options: opts(L.channels) },
      { k: "due", label: "Termin zakończenia", type: "date" },
      { k: "hard", label: "Nieprzekładalne bez zgody", type: "checkbox" },
      { k: "description", label: "Opis (opcjonalnie)", type: "textarea", wide: true, rows: 2 },
      { k: "subs", label: "Podzadania (opcjonalnie, jedno w linii)", type: "textarea", wide: true, rows: 3, ph: "Pierwszy krok\nDrugi krok" },
    ];
    U.openForm({ title: "Nowe zadanie", fields, saveLabel: "Utwórz zadanie", values: { status: "w_kolejce", owner: R().role(), ...preset },
      onSave: (vals) => {
        const subs = String(vals.subs || "").split("\n").map((x) => x.trim()).filter(Boolean).map((title) => ({ title, done: false, children: [] }));
        const { subs: _s, ...rest } = vals;
        const t = R().saveTask(null, { ...rest, owner: R().role(), priority: rest.priority || "C", subtasks: subs });
        ["group", "taskBrand", "direction", "type", "salesChannel"].forEach((k) => { const l = { group: "groups", taskBrand: "brands", direction: "directions", type: "types", salesChannel: "channels" }[k]; if (rest[k]) R().ensureTaskListValue(l, rest[k]); });
        U.toast("Utworzono zadanie.");
        setTimeout(() => { CT.go("zadania/lista"); openCard(t.id); }, 0);
      } });
  }
  CT.actions["tk-new"] = () => openNew();
  /* Zgodność: skróty „+ Zadanie”, wyszukiwarka globalna. */
  CT.forms.task = (k, preset) => { if (k && k.id) { CT.go("zadania/lista"); openCard(k.id); } else openNew(preset || {}); };

  /* ---------- import z CSV ---------- */
  let imp = null;
  const countSubs = (a) => a.reduce((n, s) => n + 1 + countSubs(s.children || []), 0);
  const listHtml = (title, arr, cls) => (arr.length ? `<details class="tkimp ${cls}" ${arr.length <= 5 ? "open" : ""}><summary>${esc(title)} (${arr.length})</summary><ul>${arr.slice(0, 40).map((x) => `<li>${esc(x)}</li>`).join("")}${arr.length > 40 ? `<li>… i ${arr.length - 40} kolejnych</li>` : ""}</ul></details>` : "");
  function importStep1() {
    imp = null;
    U.dialog(`<div id="tkimp"><h2>Importuj zadania z CSV</h2>
      <p class="muted">W Excelu zapisz arkusz „Zadania” z szablonu jako <b>CSV UTF-8</b> (Plik › Zapisz jako). Pierwszy wiersz to nagłówki. Przed zapisem zobaczysz raport, nic nie zmieni się bez Twojego kliknięcia „Importuj”.</p>
      <div class="field"><label for="tkimp-file">Plik CSV</label><input type="file" id="tkimp-file" accept=".csv,.txt,text/csv" data-act-change="tk-imp-file"></div>
      <div id="tkimp-rep"></div></div>`);
  }
  CT.actions["tk-import"] = () => importStep1();
  CT.actions["tk-imp-file"] = async (el) => {
    const f = el.files && el.files[0]; const rep = document.getElementById("tkimp-rep"); if (!f || !rep) return;
    if (f.size > 5 * 1024 * 1024) { rep.innerHTML = `<div class="notice warn">Plik jest za duży (${Math.round(f.size / 1024)} kB). Limit: 5 MB.</div>`; return; }
    const res = CT.taskImport.parse(await f.arrayBuffer()); imp = res;
    const subs = res.tasks.reduce((n, t) => n + countSubs(t.subtasks), 0);
    const exist = res.tasks.filter((t) => R().myTasks((x) => !x.archived && x.title.trim().toLowerCase() === t.title.trim().toLowerCase()).length).length;
    const nv = Object.entries(res.newValues).flatMap(([l, a]) => a.map((v) => `${({ groups: "Grupa", brands: "Marka", directions: "Kierunek", types: "Typ", channels: "Kanał" })[l]}: ${v}`));
    const canGo = res.tasks.length > 0;
    rep.innerHTML = `<div class="tkimpsum"><div><b>${res.tasks.length}</b><small>zadań głównych</small></div><div><b>${subs}</b><small>podzadań</small></div><div><b>${res.tasks.length - exist}</b><small>nowych</small></div><div><b>${exist}</b><small>już istnieje (ta sama nazwa)</small></div></div>
      <p class="muted small">Plik odczytany jako ${esc(res.enc)}, ${res.rowCount} wierszy z danymi.</p>
      ${listHtml("Błędy: te wiersze zostaną pominięte", res.errors, "err")}${listHtml("Ostrzeżenia", res.warnings, "warn")}${listHtml("Nowe wartości na listach wyboru", nv, "")}
      ${exist ? `<fieldset class="tkmode"><legend>Zadania, które już są w aplikacji</legend><label><input type="radio" name="tkimode" value="skip" checked> Pomiń (nic nie zmieniaj)</label><label><input type="radio" name="tkimode" value="merge"> Uzupełnij: tylko puste pola i brakujące podzadania, odhacz wykonane (niczego nie nadpisuję i nie cofam)</label></fieldset>` : ""}
      <div class="dfoot"><span class="grow"></span><button class="btn ghost" data-act="dlg-close">Anuluj</button><button class="btn primary" data-act="tk-imp-go" ${canGo ? "" : "disabled"}>Importuj</button></div>`;
  };
  CT.actions["tk-imp-go"] = () => {
    if (!imp || !imp.tasks.length) return;
    const m = document.querySelector('input[name="tkimode"]:checked'); const sum = R().applyTaskImport(imp.tasks, m ? m.value : "skip"); imp = null;
    U.closeDialog();
    U.toast(`Import: nowych ${sum.created}, uzupełnionych ${sum.updated}, pominiętych ${sum.skipped}${sum.subAdded ? `, dodanych podzadań ${sum.subAdded}` : ""}.`);
  };
  CT.tasks = { openCard, openNew };
})();
