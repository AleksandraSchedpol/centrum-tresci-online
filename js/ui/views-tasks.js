/* Moje zadania: lista zadań, karta zadania (edycja na szkicu, zapis po potwierdzeniu) i nowe zadanie.
   Wszystko przez CT.repo (saveTask, archiveTask, setSteps, addSteps, saveStepTemplate) i CT.rules (taskAlerts, taskProgress). */
(() => {
  const U = CT.ui; const C = CT.config; const D = CT.dates;
  const R = () => CT.repo; const RL = () => CT.rules; const esc = U.esc;
  const V = "moje";
  const st = () => (U.state.tk = U.state.tk || { fcol: {}, sub: {}, fil: false, open: {}, add: {}, day: "", focus: "", card: null, draft: null, snap: "", moveOpen: false, closing: false, edit: false, sEdit: false, ask: 0, tplName: null });
  const SCOL = { w_realizacji: "#1F5F5C", w_kolejce: "#B8832F", pomysly: "#7A6A9A", wstrzymane: "#5B6B8C", wykonane: "#4C8B5E", archiwum: "#8A949A" };
  const fd = CT.dates.fmtNear;
  const lists = () => R().settings().taskLists || {};
  const strOpts = (arr, cur, blank) => (blank ? `<option value="">${esc(blank)}</option>` : "")
    + (cur && !(arr || []).includes(cur) ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : "")
    + (arr || []).map((v) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(v)}</option>`).join("");
  const pairOpts = (pairs, cur, blank) => (blank ? `<option value="">${esc(blank)}</option>` : "")
    + pairs.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur ?? "") ? "selected" : ""}>${esc(l)}</option>`).join("");
  const prioLabel = (p) => `${p} ${C.taskPriorityNames[p] || ""}`.trim();
  const clone = (o) => JSON.parse(JSON.stringify(o));
  /* „Wstrzymane” ma własny przycisk, więc nie stoi w rzędzie statusów ani w formularzu nowego zadania. */
  const ROW_ST = C.taskStatuses.filter(([k]) => k !== "wstrzymane");
  const holdBtn = (t, attrs) => (t.status === "wstrzymane" ? `<button class="btn small" data-act="${attrs[1]}" data-id="${t.id}">Wznów zadanie</button>` : RL().taskActive(t) ? `<button class="btn small ghost" data-act="${attrs[0]}" data-id="${t.id}">Wstrzymaj zadanie</button>` : "");
  const stepsN = (n) => `${n} ${U.plural(n, "krok", "kroki", "kroków")}`;

  /* ---------- lista ---------- */
  function dateBlock(t) {
    const today = D.today(); const due = t.due, eta = t.eta;
    const rel = (d) => RL().relDay(d);
    const cls = (d) => { const n = RL().dayDiff(d, today); return n < 0 ? "over" : n <= 7 ? "soon" : ""; };
    const active = RL().taskActive(t);
    const c1 = due ? `<div class="tkd"><small>Termin zakończenia</small><b>${fd(due)}</b><em class="${(eta && eta !== due) || !active ? "" : cls(due)}">${eta && eta !== due ? "pierwotny" : t.status === "wykonane" ? "" : rel(due)}</em></div>`
      : `<div class="tkd"><small>Termin zakończenia</small><b class="no">Bez terminu</b></div>`;
    const sh = RL().taskShift(t);
    const c2 = sh ? `<div class="tkd"><small>Nowy termin zakończenia</small><b>${fd(eta)}</b><em class="${active ? cls(eta) : ""}">${t.status === "wykonane" ? "" : rel(eta) + (sh.days === null ? "" : ", ")}${sh.days === null ? "" : `przesunięty o ${Math.abs(sh.days)} ${U.plural(Math.abs(sh.days), "dzień", "dni", "dni")}${sh.days < 0 ? " wcześniej" : ""}`}${sh.n > 1 ? `, przesunięte ${sh.n} razy` : ""}</em></div>` : "";
    return `<div class="tkds">${c1}${c2}</div>`;
  }
  /* ---------- dzień kroku ----------
     st().day = "miejsce:idKroku" otwartego wyboru (miejsce: list albo plan), puste = zamknięty. Zapis od razu, z „Cofnij”. */
  const dowOf = (d) => D.DOWS[(D.dow(d) + 6) % 7]; const dayNo = (d) => `${dowOf(d)} ${Number(d.slice(8))}`;
  const dayName = (d) => { const t = D.today(); return d === t ? "Dziś" : d >= D.weekStart(t) && d <= D.addDays(D.weekStart(t), 6) ? dayNo(d) : fd(d); };
  const dayText = (s) => { const late = RL().stepLate(s); return !s.planFrom ? "" : late ? `Zaległy od ${fd(late)}` : s.planTo && s.planTo !== s.planFrom ? `${dayName(s.planFrom)} – ${dayName(s.planTo)}` : dayName(s.planFrom); };
  function dayBtn(t, s, at) {
    const x = dayText(s); const on = st().day === `${at}:${s.id}`;
    return `<button class="btn small ghost tkdb${RL().stepLate(s) ? " late" : x ? " set" : ""}" data-act="tk-day" data-at="${at}" data-id="${t.id}" data-sid="${s.id}" aria-expanded="${on}" aria-label="${x ? `Zmień dzień kroku, teraz ${esc(x)}` : "Zaplanuj krok"}: ${esc(s.title)}">${at === "plan" ? "Zmień dzień" : x || "Zaplanuj"}</button>`;
  }
  function dayPick(t, s, at) {
    if (st().day !== `${at}:${s.id}`) return "";
    const t0 = D.today(); const fri = D.addDays(D.weekStart(t0), 4); const mon = D.addDays(D.weekStart(t0), 7); const days = [t0]; for (let d = D.addDays(t0, 1); d <= fri; d = D.addDays(d, 1)) days.push(d);
    const one = !s.planTo || s.planTo === s.planFrom; const b = (d, l) => `<button class="btn small ${one && s.planFrom === d ? "primary" : "ghost"}" data-act="tk-day-set" data-at="${at}" data-id="${t.id}" data-sid="${s.id}" data-d="${d}" aria-pressed="${one && s.planFrom === d}">${l}</button>`;
    return `<div class="tkday" role="group" aria-label="Dzień kroku: ${esc(s.title)}">${days.map((d) => b(d, d === t0 ? "Dziś" : dayNo(d))).join("")}${b(mon, `Następny tydzień, ${dayNo(mon).toLowerCase()}`)}<label>Inna data <input type="date" min="${t0}" value="${one && s.planFrom >= t0 ? s.planFrom : ""}" data-act-change="tk-day-set" data-at="${at}" data-id="${t.id}" data-sid="${s.id}"></label>${s.planFrom ? b("", "Bez dnia") : ""}</div>`;
  }
  const stepOf = (el) => { const t = R().get("tasks", el.dataset.id); return { t, s: t && findIn(t.subtasks || [], el.dataset.sid) }; };
  const dayFocus = (k) => { const [at, sid] = k.split(":"); st().focus = `[data-act="tk-day"][data-at="${at}"][data-sid="${sid}"]`; };
  CT.actions["tk-day"] = (el) => { const s = st(); const k = `${el.dataset.at}:${el.dataset.sid}`; if (el.dataset.at === "card") { s.day = s.day === k ? "" : k; if (s.day) cardFocus(".tkday button"); else renderCard(); return; } if (s.day === k) { s.day = ""; dayFocus(k); } else { s.day = k; s.focus = ".tkday button"; } CT.render(); };
  CT.actions["tk-day-set"] = (el) => {
    const card = el.dataset.at === "card"; const { t, s } = card ? { t: 1, s: findIn(st().draft.subtasks || [], el.dataset.sid) } : stepOf(el); if (!s) return; const d = el.dataset.d ?? el.value; if (d === undefined || (el.dataset.d === undefined && (!d || d < D.today()))) return; /* data wpisywana z klawiatury bywa chwilowo niepełna */
    if (card) { s.planFrom = s.planTo = d; st().day = ""; cardFocus(`[data-act="tk-day"][data-sid="${s.id}"]`); return; } /* na karcie zapis razem z resztą zmian */
    const old = { planFrom: s.planFrom || "", planTo: s.planTo || "" }; const q = st(); if (q.day) dayFocus(q.day); q.day = ""; const ids = [t.id, s.id];
    R().updateSubtask(t.id, s.id, { planFrom: d, planTo: d });
    U.toast(d ? `Krok zaplanowany: ${d === D.today() ? "dziś" : `${dowOf(d).toLowerCase()} ${fd(d)}`}.` : "Krok jest bez dnia.", { label: "Cofnij", fn: () => { R().updateSubtask(...ids, old); U.toast("Przywrócono poprzedni dzień."); } });
  };
  document.addEventListener("keydown", (e) => { const s = st(); if (e.key !== "Escape" || !s.day || !e.target.closest || !e.target.closest(".tkday, .tkdb")) return; dayFocus(s.day); s.day = ""; CT.render(); });
  function subRows(t, list, lvl) {
    const plan = !t.auto && RL().taskOpen(t);
    /* „Dodaj kroki” przy podzadaniach (pierwszy poziom), gdy zadanie ma podzadania z krokami. W prostej liście kroków byłby to szum. */
    const canAdd = plan && !t.archived && !lvl && list.some((s) => (s.children || []).length);
    return list.map((s) => {
      const done = RL().subDone(s); const kids = (s.children || []).length > 0; const p = kids ? RL().taskProgress({ subtasks: s.children }) : null; const day = plan && !kids && !done;
      const adding = canAdd && st().add[s.id]; const addBtn = canAdd && !done && !adding ? `<button class="btn small ghost" data-act="tk-add" data-id="${t.id}" data-sid="${s.id}" aria-label="Dodaj kroki: ${esc(s.title)}">Dodaj kroki</button><button class="btn small ghost" data-act="tk-split" data-id="${t.id}" data-sid="${s.id}" aria-label="Wydziel jako zadanie: ${esc(s.title)}">Wydziel jako zadanie</button>` : "";
      const panel = adding ? addPanel(t, s) : "";
      if (kids) { /* podzadanie z krokami: nagłówek z licznikiem, bez pola do odhaczenia; zrobione jest zwinięte */
        const show = st().sub[s.id] ?? !done;
        return `<div class="tkshl"><button class="tksh${done ? " done" : ""}" data-act="tk-kids" data-sid="${s.id}" data-val="${show ? "" : 1}" aria-expanded="${show}"><i class="ar" aria-hidden="true">${show ? "▼" : "▶"}</i><span>${esc(s.title)}</span><small>${p.done} z ${p.total}</small></button>${addBtn}</div>${show ? `<div class="tkkids">${subRows(t, s.children, lvl + 1)}</div>` : ""}${panel}`;
      }
      return `<div class="tksub${done ? " done" : ""}"><input type="checkbox" ${done ? "checked" : ""} ${t.auto ? "disabled" : `data-act-change="tk-sub" data-at="list" data-id="${t.id}" data-sid="${s.id}"`} aria-label="${esc(s.title)}"><span>${esc(s.title)}</span>${addBtn}${day ? dayBtn(t, s, "list") : ""}</div>${day ? dayPick(t, s, "list") : ""}${panel}`;
    }).join("");
  }
  /* Kroki na ten tydzień: od poniedziałku do piątku, weekend tylko wtedy, gdy ma kroki. Filtry listy go nie dotyczą. */
  function weekPlan() {
    const t0 = D.today(); const a = D.weekStart(t0); const all = RL().weekSteps(a);
    if (!R().myTasks(RL().taskOpen).some((t) => (t.subtasks || []).length)) return "";
    const ev = {}; R().list("events", (e) => e.type === "swieto").forEach((e) => { ev[e.date] = e.title; });
    const item = (x) => { const t = R().get("tasks", x.taskId); const s = findIn(t.subtasks, x.id);
      return `<li class="tkws${x.done ? " done" : ""}"><input type="checkbox" id="ws-${x.id}" ${x.done ? "checked" : ""} data-act-change="tk-sub" data-at="plan" data-id="${x.taskId}" data-sid="${x.id}"><div><label for="ws-${x.id}">${esc(x.title)}</label><button class="tkwt" data-act="tk-open" data-id="${x.taskId}" aria-label="Otwórz zadanie: ${esc(x.task)}">${esc(x.task)}${x.up ? ` › ${esc(x.up)}` : ""}</button>${x.late ? `<small class="late">Zaległy od ${fd(x.late)}</small>` : ""}${x.done ? "" : dayBtn(t, s, "plan") + dayPick(t, s, "plan")}</div></li>`; };
    const cols = [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = D.addDays(a, i); const l = all.filter((x) => x.day === d); if (i > 4 && !l.length) return "";
      return `<section class="tkwd${d === t0 ? " now" : d < t0 ? " past" : ""}"><h3>${dayNo(d)}${d === t0 ? " <small>dziś</small>" : ""}${ev[d] ? ` <small>${esc(ev[d])}</small>` : ""}</h3>${l.length ? `<ul>${l.map(item).join("")}</ul>` : ""}</section>`; }).join("");
    return `<section class="tkwk"><h2>Kroki na ten tydzień</h2>${all.length ? `<div class="tkwg">${cols}</div>` : `<p class="muted">Żaden krok nie ma dnia w tym tygodniu. Dzień wybierasz przyciskiem „Zaplanuj” przy kroku.</p>`}</section>`;
  }
  function row(t, by) {
    const p = RL().taskProgress(t); const open = st().open[t.id]; const quick = !t.auto && !t.archived; /* zadania z postów mają status wyliczany, więc bez przycisków */
    const f = (l, v) => (v ? `<span class="tkf"><small>${l}</small>${esc(v)}</span>` : "");
    const sub = by === "grupa" ? `<span class="tkst" style="--c:${SCOL[t.archived ? "archiwum" : t.status]}"><i></i>${t.archived ? "Archiwum" : t.status === "wstrzymane" ? esc(U.holdText(t)) : esc(U.label(C.taskStatuses, t.status))}</span>` : t.group ? `<span>${esc(t.group)}</span>` : "";
    const facts = `${t.priority ? f("Priorytet", prioLabel(t.priority)) : ""}${f("Marka", t.taskBrand)}${f("Partner", t.partner)}${f("Kierunek", t.direction)}${f("Typ", t.type)}${f("Kanał", t.salesChannel)}`;
    const side = !quick ? "" : `${by === "grupa" && !t.group ? `<button class="btn small ghost" data-act="tk-group" data-id="${t.id}" aria-label="Przypisz grupę: ${esc(t.title)}">Przypisz grupę</button>` : ""}${RL().taskActive(t) && !RL().taskDue(t) ? `<button class="btn small ghost" data-act="tk-due" data-id="${t.id}" aria-label="Ustal datę: ${esc(t.title)}">Ustal datę</button>` : ""}${t.status !== "wykonane" ? `<button class="btn small ghost tkdone" data-act="tk-status" data-id="${t.id}" data-val="wykonane" aria-label="Oznacz jako wykonane: ${esc(t.title)}">Wykonane</button>` : ""}`;
    return `<div class="tk${open ? " open" : ""}"><div class="tkline"><div class="tkm" data-act="tk-toggle" data-id="${t.id}" role="button" tabindex="0" aria-expanded="${!!open}"><i class="ar" aria-hidden="true">${open ? "▼" : "▶"}</i>
      <b class="tkpb p${(t.priority || "x").replace("+", "p")}"${t.priority ? ` title="Priorytet ${esc(prioLabel(t.priority))}"` : ""}>${esc(t.priority || "")}</b>
      <div class="tkmain"><div class="tkt">${esc(t.title)}</div>${sub || t.hard || t.status === "wstrzymane" ? `<div class="tkmeta">${sub}${t.hard ? `<span class="tkhard" title="Termin nie może zostać przesunięty bez zgody zlecającego"><b>!</b>Nieprzekładalne bez zgody</span>` : ""}${t.status === "wstrzymane" && by !== "grupa" ? `<span class="tkholdt">${esc(U.holdText(t))}</span>` : ""}</div>` : ""}</div>
      <div class="tkpg">${p ? `<span>${p.done} z ${p.total}</span><i><b style="width:${(p.done / p.total) * 100}%"></b></i>` : ""}</div>
      ${dateBlock(t)}</div><div class="tkside">${side}</div></div>
      ${open ? `<div class="tksd">${facts ? `<div class="tkmeta">${facts}</div>` : ""}${quick ? `<div class="tkstbar"><div class="tkstg" role="group" aria-label="Status zadania">${ROW_ST.map(([k, l]) => `<button class="stb${t.status === k ? " on" : ""}" style="--c:${SCOL[k]}" data-act="tk-status" data-id="${t.id}" data-val="${k}" aria-pressed="${t.status === k}"><i></i>${l}</button>`).join("")}</div><span class="grow"></span>${holdBtn(t, ["tk-hold", "tk-resume"])}</div>` : ""}${subRows(t, t.subtasks || [], 0)}${p && p.done === p.total && quick && t.status !== "wykonane" ? `<p class="tkall">Wszystkie kroki zrobione. Możesz zamknąć zadanie.</p>` : ""}${quick && st().add[t.id] ? addPanel(t) : ""}<div class="tkacts">${quick && t.status !== "wykonane" && !st().add[t.id] ? `<button class="btn small" data-act="tk-add" data-id="${t.id}">Dodaj kroki</button>` : ""}<button class="btn small ghost" data-act="tk-open" data-id="${t.id}">${t.auto ? "Otwórz post" : "Otwórz kartę zadania"}</button></div></div>` : ""}</div>`;
  }

  /* ---------- „Dodaj kroki” i szablony ----------
     Treść pola trzyma st().add[idZadania] = { text, tpl }. tpl = id szablonu „krok dla każdego produktu”, puste = zwykłe kroki. */
  const tpls = () => R().settings().stepTemplates || [];
  const toLines = (s) => String(s || "").split("\n").map((x) => x.replace(/^\s*[-–•*]\s+/, "").trim()).filter(Boolean);
  const stepsFrom = (a) => { const l = toLines(a.text); const tp = a.tpl && tpls().find((x) => x.id === a.tpl); return tp ? (l.length ? l.map((x) => `${tp.prefix} ${x}`).concat(tp.lines) : []) : l; };
  const preview = (a) => { if (!a.tpl) return ""; const l = stepsFrom(a); return l.length ? `<p class="small">Powstanie ${stepsN(l.length)}:</p><ol>${l.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : `<p class="muted small">Po wpisaniu produktów zobaczysz tu gotowe kroki.</p>`; };
  /* Pole „Dodaj kroki” całego zadania albo podzadania (sub). Klucz w st().add: id podzadania lub zadania. */
  const addKey = (el) => el.dataset.sid || el.dataset.id; const onCard = (el) => el.dataset.sid === "card"; /* na karcie klucz to „card”, a kroki trafiają do szkicu */
  const useTpl = (a, tp) => { if (!tp) a.tpl = ""; else if (tp.kind === "items") a.tpl = tp.id; else a.text = toLines(a.text).concat(tp.lines).join("\n"); };
  function addPanel(t, sub, card) {
    const k = card ? "card" : sub ? sub.id : t.id; const at = `data-id="${t.id}"${card || sub ? ` data-sid="${k}"` : ""}`; const a = st().add[k]; const tp = a.tpl && tpls().find((x) => x.id === a.tpl); const same = (x) => !!t.group && x.group.toLowerCase() === t.group.toLowerCase();
    const hit = tpls().filter(same); const rest = tpls().filter((x) => !same(x));
    return `<div class="tkaddp"><label for="tka-${k}">${sub ? `${esc(sub.title)}. ` : ""}${tp ? `${esc(tp.name)}: wpisz produkty, każdy w nowej linii` : "Wpisz kroki, każdy w nowej linii"}</label>
      <textarea id="tka-${k}" rows="4" data-tkadd="${k}" placeholder="${tp ? "np. brodzik Velto" : ""}">${esc(a.text)}</textarea><div class="tkpv" id="tkpv-${k}" aria-live="polite">${preview(a)}</div>
      <div class="tkq"><button class="btn small primary" data-act="tk-add-save" ${at}>Dodaj kroki</button>${tp ? `<button class="btn small ghost" data-act="tk-add-tpl" ${at} data-tpl="">Wróć do zwykłych kroków</button>`
        : hit.map((x) => `<button class="btn small" data-act="tk-add-tpl" ${at} data-tpl="${x.id}">Szablon: ${esc(x.name)}</button>`).join("") + (rest.length ? `<select class="tktpl" data-act-change="tk-add-tpl" ${at} aria-label="Wybierz szablon"><option value="">${hit.length ? "Inny szablon" : "Wybierz szablon"}</option>${rest.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select>` : "")}
        <button class="btn small ghost" data-act="tk-add-x" ${at}>Anuluj</button>${card ? "" : `<span class="grow"></span><button class="btn small ghost" data-act="tk-tpls">Zmień szablony</button>`}</div></div>`;
  }
  const addFocus = (el) => `[data-act="tk-add"][data-id="${el.dataset.id}"]${el.dataset.sid ? `[data-sid="${el.dataset.sid}"]` : ":not([data-sid])"}`;
  const focusAdd = (id) => { st().focus = `#tka-${id}`; };
  CT.actions["tk-add"] = (el) => { const id = addKey(el); st().add[id] = { text: "", tpl: "" }; focusAdd(id); CT.render(); };
  CT.actions["tk-add-x"] = (el) => { if (onCard(el)) { delete st().add.card; cardFocus('[data-act="tkd-tpl"]'); return; } delete st().add[addKey(el)]; st().focus = addFocus(el); CT.render(); };
  /* Lista stała trafia do pola, więc można ją poprawić przed dodaniem. Szablon według produktów zmienia pole na listę produktów. */
  CT.actions["tk-add-tpl"] = (el) => {
    const id = addKey(el); const a = st().add[id]; const tp = tpls().find((x) => x.id === (el.dataset.tpl ?? el.value)); if (!a) return;
    useTpl(a, tp); if (onCard(el)) { cardFocus("#tka-card"); return; }
    focusAdd(id); CT.render();
  };
  CT.actions["tk-add-save"] = (el) => {
    const s = st(); const id = addKey(el); const { id: tid, sid } = el.dataset; const a = s.add[id]; if (!a) return; const l = stepsFrom(a);
    if (!l.length) { U.toast(a.tpl ? "Wpisz co najmniej jeden produkt." : "Wpisz co najmniej jeden krok."); const f = document.getElementById(`tka-${id}`); if (f) f.focus(); return; }
    if (onCard(el)) { delete s.add.card; s.draft.subtasks = (s.draft.subtasks || []).concat(l.map((title) => ({ id: newId(), title, done: false, doneAt: "", planFrom: "", planTo: "", children: [] }))); cardFocus('[data-act="tkd-tpl"]'); return; }
    s.focus = addFocus(el); delete s.add[id]; if (sid) s.sub[sid] = true;
    let ids; try { ids = R().addSteps(tid, l, sid); } catch (e) { s.add[id] = a; CT.render(); throw e; }
    U.toast(`Dodano ${stepsN(ids.length)}.`, { label: "Cofnij", fn: () => { R().removeSubtask(tid, ids); U.toast("Usunięto dodane kroki."); } });
  };
  document.addEventListener("input", (e) => { const id = e.target.dataset && e.target.dataset.tkadd; const a = id && st().add[id]; if (!a) return; a.text = e.target.value; const v = document.getElementById(`tkpv-${id}`); if (v) v.innerHTML = preview(a); });
  CT.actions["tk-tpls"] = () => U.dialog(`<h2>Szablony kroków</h2><p class="muted">Zmiana szablonu nie zmienia zadań, w których już go użyto.</p>${tpls().map((x) => `<div class="tktp"><div><b>${esc(x.name)}</b><small>${x.kind === "items" ? `${esc(x.prefix)} (każdy produkt)${x.lines.length ? "; " : ""}` : ""}${x.lines.map(esc).join("; ")}</small></div><button class="btn small ghost" data-act="tk-tpl-edit" data-id="${x.id}" aria-label="Zmień szablon: ${esc(x.name)}">Zmień</button>${C.stepTemplateDefaults.some((q) => q.id === x.id) ? "" : `<button class="btn small ghost danger" data-act="tk-tpl-del" data-id="${x.id}" aria-label="Usuń szablon: ${esc(x.name)}">Usuń</button>`}</div>`).join("")}`);
  CT.actions["tk-tpl-del"] = (el) => { const x = R().removeStepTemplate(el.dataset.id); if (!x) return; U.closeDialog(); U.toast(`Usunięto szablon „${x.item.name}”.`, { label: "Cofnij", fn: () => { const b = R().addStepTemplate(x.item, x.at); U.toast(b.ok ? "Przywrócono szablon." : b.error); } }); };
  CT.actions["tk-tpl-edit"] = (el) => {
    const x = tpls().find((q) => q.id === el.dataset.id); if (!x) return; const old = clone(x); const items = x.kind === "items";
    U.openForm({ title: "Zmień szablon", values: { name: x.name, prefix: x.prefix, lines: x.lines.join("\n") }, saveLabel: "Zapisz szablon",
      fields: [{ k: "name", label: "Nazwa szablonu", req: true, wide: true }].concat(items ? [{ k: "prefix", label: "Krok dla każdego produktu (nazwa produktu dopisze się na końcu)", req: true, wide: true }] : [])
        .concat([{ k: "lines", label: items ? "Kroki na końcu, każdy w nowej linii (opcjonalnie)" : "Kroki, każdy w nowej linii", type: "textarea", rows: 6, wide: true, req: !items }]),
      onSave: (v) => { const r = R().saveStepTemplate(x.id, { ...v, lines: toLines(v.lines) }); if (!r.ok) { U.toast(r.error); return false; } U.toast("Zapisano szablon.", { label: "Cofnij", fn: () => { R().saveStepTemplate(old.id, old); U.toast("Przywrócono poprzednią treść szablonu."); } }); } });
  };

  /* ---------- widok listy ----------
     settings.taskView pamięta widok i sekcje. Na start rozwinięte jest „W realizacji” (wg statusu) i wszystkie grupy (wg grup).
     Gdy działa filtr albo wyszukiwanie, widać tylko sekcje z wynikami, rozwinięte; zwinięcie jest wtedy tymczasowe (st().fcol). */
  const tv = () => ({ by: "status", col: {}, ...(R().settings().taskView || {}) });
  const isCol = (key) => tv().col[key] ?? !(key === "w_realizacji" || key.startsWith("g:"));
  const setView = (v) => { const cur = tv(); R().setSettings({ taskView: { ...cur, ...v, col: { ...cur.col, ...(v.col || {}) } } }); };
  const dueIn = (t) => { const d = RL().taskDue(t); return d ? RL().dayDiff(d, D.today()) : null; };
  const QUICK = [["late", "Po terminie", (t) => RL().taskActive(t) && dueIn(t) !== null && dueIn(t) < 0], ["soon", "Termin do 7 dni", (t) => RL().taskActive(t) && dueIn(t) !== null && dueIn(t) >= 0 && dueIn(t) <= 7], ["none", "Bez terminu", (t) => RL().taskActive(t) && dueIn(t) === null]];
  const filtering = () => ["q", "pr", "alert", "due"].some((k) => U.filterVal(V, k));
  CT.views["zadania/lista"] = (r) => {
    const f = (k) => U.filterVal(V, k); const s = st();
    const open = r.q.get("task");
    if (open && R().get("tasks", open) && !U.state.taskOpened) { U.state.taskOpened = open; setTimeout(() => openCard(open), 0); }
    const by = tv().by; const prio = f("pr"); const alertOnly = f("alert") === "1"; const showArch = f("arch") === "1";
    const all = R().myTasks();
    const match = (t) => (!prio || t.priority === prio) && (!alertOnly || RL().taskAlerts(t).some((a) => a.s === 2))
      && U.match(f("q"), t.title, t.description, t.group, t.taskBrand, t.partner, t.type, t.direction, t.salesChannel);
    const base = all.filter((t) => !t.archived && match(t)); const quickF = QUICK.find(([k]) => k === f("due")); const live = quickF ? base.filter(quickF[2]) : base; const filt = filtering();
    const byDue = (a, b) => (RL().taskDue(a) || "9").localeCompare(RL().taskDue(b) || "9");
    let secs;
    if (by === "grupa") {
      const names = (lists().groups || []).slice(); all.forEach((t) => { if (t.group && !names.includes(t.group)) names.push(t.group); });
      secs = names.concat([""]).map((g) => ({ key: "g:" + g, name: g || "Bez grupy", c: "#4A1E3F",
        it: live.filter((t) => (t.group || "") === g).sort((a, b) => QUICK[0][2](b) - QUICK[0][2](a) || C.taskStatuses.findIndex((x) => x[0] === a.status) - C.taskStatuses.findIndex((x) => x[0] === b.status) || byDue(a, b)) })).filter((x) => x.it.length);
    } else {
      secs = C.taskStatuses.map(([k, l]) => ({ key: k, name: l, c: SCOL[k], it: live.filter((t) => t.status === k).sort(byDue) })).filter((x) => x.it.length || (!filt && x.key !== "wstrzymane"));
    }
    if (showArch && !quickF) secs.push({ key: "archiwum", name: "Archiwum", c: SCOL.archiwum, it: all.filter((t) => t.archived && match(t)).sort(byDue) });
    const showPosts = f("pst") !== "0"; let postHidden = 0;
    if (showPosts && !quickF) {
      const lim = D.addDays(D.today(), 14); const mine = RL().postTasks().filter(match);
      const vis = s.pAll ? mine : mine.filter((t) => !t.due || t.due <= lim); postHidden = mine.length - vis.length;
      if (vis.length || postHidden) secs.push({ key: "posty", name: "Z postów (automatyczne)", c: "#3C9AA0", it: vis });
    }
    const seg = (k, l) => `<button class="seg${by === k ? " on" : ""}" aria-pressed="${by === k}" data-act="tk-filter" data-key="by" data-val="${k}">${l}</button>`;
    const chip = (key, val, l, on, cls = "") => `<button class="chip${cls}${on ? " on" : ""}" aria-pressed="${!!on}" data-act="tk-filter" data-key="${key}" data-val="${val}">${l}</button>`;
    const nOpen = base.filter((t) => t.status !== "wykonane").length; const nFil = (prio ? 1 : 0) + (alertOnly ? 1 : 0) + (showArch ? 1 : 0) + (showPosts ? 0 : 1); const filOpen = s.fil || !!(prio || alertOnly);
    const filters = `<div class="tkfl tkq1">${chip("due", "", `Wszystkie ${nOpen}`, !quickF)}${QUICK.map(([k, l, fn]) => { const n = base.filter(fn).length; return n || f("due") === k ? chip("due", f("due") === k ? "" : k, `${l} ${n}`, f("due") === k) : ""; }).join("")}${U.filterSearch(V, "Szukaj zadań…")}<button class="btn ghost" data-act="tk-fil" aria-expanded="${filOpen}">Filtry${nFil ? ` (${nFil})` : ""}</button></div>`
      + (filOpen ? `<div class="tkfl tkq2"><span>Priorytet:</span>${C.taskPriorities.map(([p]) => chip("pr", prio === p ? "" : p, p, prio === p)).join("")}${chip("alert", alertOnly ? "" : "1", "Tylko pilne", alertOnly, " red")}<span class="tksp">Pokaż też:</span>${chip("arch", showArch ? "" : "1", "Archiwum", showArch)}${chip("pst", showPosts ? "0" : "", "Z postów", showPosts)}${nFil ? `<button class="btn small ghost" data-act="tk-fclear">Wyczyść filtry</button>` : ""}</div>` : "");
    const band = (x) => {
      const col = filt ? !!s.fcol[x.key] : isCol(x.key); const late = by === "grupa" ? x.it.filter(QUICK[0][2]).length : 0; const tot = x.it.reduce((a, t) => { const p = RL().taskProgress(t); return [a[0] + (p ? p.done : 0), a[1] + (p ? p.total : 0)]; }, [0, 0]);
      const gr = by === "grupa" && !filt && x.key.length > 2 ? groupOf(x.name) : null;
      const menu = gr && (gr.on.length || gr.held.length) ? `<div class="acct"><button class="btn small ghost" data-act="menu-toggle" aria-haspopup="menu" aria-expanded="false" aria-label="Więcej: ${esc(x.name)}">⋯</button><div class="acctmenu" role="menu" hidden>${gr.on.length ? `<button role="menuitem" data-act="tk-ghold" data-g="${esc(x.name)}" data-val="1">Wstrzymaj zadania grupy (${gr.on.length})</button>` : ""}${gr.held.length ? `<button role="menuitem" data-act="tk-ghold" data-g="${esc(x.name)}" data-val="">Wznów zadania grupy (${gr.held.length})</button>` : ""}</div></div>` : "";
      return `<div class="tkband" style="--c:${x.c}"><div class="tkbhw"><button class="tkbh" data-act="tk-col" data-key="${esc(x.key)}" aria-expanded="${!col}"><span class="ar">${col ? "▶" : "▼"}</span><h2>${esc(x.name)}</h2><span class="cnt">${x.it.length}</span>${late ? `<span class="tklate">${late} po terminie</span>` : ""}${tot[1] ? `<span class="tkmeter"><i style="width:${(tot[0] / tot[1]) * 100}%"></i></span><small>${tot[0]} z ${tot[1]} kroków</small>` : ""}</button>${menu}</div>${col ? "" : x.it.map((t) => row(t, by)).join("") || `<p class="muted small tkempty">Brak zadań w tej sekcji.</p>`}${x.key === "posty" && !col ? `<p class="muted small tkempty">Wyliczane z postów, nie są zapisywane. Kroki odhaczają się same po uzupełnieniu posta. ${postHidden ? `<button class="btn small ghost" data-act="tk-pall">Pokaż jeszcze ${postHidden} z dalszym terminem</button>` : s.pAll ? `<button class="btn small ghost" data-act="tk-pall">Tylko do 14 dni</button>` : ""}</p>` : ""}</div>`;
    };
    const rv = RL().reviewReminder(); const steps = live.filter((t) => t.status !== "wykonane").reduce((a, t) => { const p = RL().taskProgress(t); return p ? [a[0] + p.done, a[1] + p.total] : a; }, [0, 0]);
    const importBtn = `<button class="btn ghost" data-act="tk-import">Importuj z CSV</button>`;
    return U.head("Moje zadania", steps[1] && !filt ? `${steps[0]} z ${steps[1]} kroków zrobionych w otwartych zadaniach` : "", `<div class="segs" role="group" aria-label="Widok listy">${seg("status", "Wg statusu")}${seg("grupa", "Wg grup")}</div>${rv ? `<button class="btn ghost" data-act="go" data-route="dashboard/zadania?rv=1" title="Dla każdego zadania: realizuję, przesuwam termin albo wstrzymuję">Przegląd tygodnia: ${rv.pending}</button>` : ""}<div class="tknew"><button class="btn primary" data-act="tk-new">Nowe zadanie</button><div class="acct"><button class="btn primary" data-act="menu-toggle" aria-haspopup="menu" aria-expanded="false" aria-label="Więcej: import z CSV i szablony kroków">▾</button><div class="acctmenu" role="menu" hidden><button role="menuitem" data-act="tk-import">Importuj z CSV</button><button role="menuitem" data-act="tk-tpls">Szablony kroków</button></div></div></div>`)
      + (all.length ? filters + (secs.map(band).join("") || `<p class="muted tkempty">Żadne zadanie nie pasuje do filtrów.</p>`) + weekPlan() : U.empty("Brak zadań. Dodaj pierwsze albo zaimportuj listę z pliku CSV.", `${importBtn} <button class="btn primary" data-act="tk-new">Nowe zadanie</button>`));
  };
  /* Po zapisie widok rysuje się od nowa, więc fokus wraca tam, gdzie był (klawiatura, kolejne odhaczenia). */
  CT.afterRender["zadania/lista"] = () => { const s = st(); if (!s.focus) return; const e = document.querySelector(`#view ${s.focus}`); s.focus = ""; if (e) { e.focus({ preventScroll: true }); if (e.tagName === "TEXTAREA") e.setSelectionRange(e.value.length, e.value.length); } };
  CT.actions["tk-toggle"] = (el) => { const s = st(); s.open[el.dataset.id] = !s.open[el.dataset.id]; s.focus = `.tkm[data-id="${el.dataset.id}"]`; CT.render(); };
  CT.actions["tk-status"] = (el) => U.setTaskStatus(el.dataset.id, el.dataset.val);
  /* „Wydziel jako zadanie”: tylko na kliknięcie, nic nie wydziela się samo. */
  CT.actions["tk-split"] = (el) => {
    const { id, sid } = el.dataset; const t = R().get("tasks", id); const s = t && findIn(t.subtasks || [], sid); if (!s) return; const n = (s.children || []).length ? RL().subLeaves([s]).length : 0;
    U.openForm({ title: "Wydziel jako zadanie", intro: `${n ? `Nowe zadanie zabierze ${stepsN(n)}` : "Powstanie nowe zadanie"}${t.group ? ` i zostanie w grupie ${esc(t.group)}` : ""}. W zadaniu „${esc(t.title)}” tego podzadania już nie będzie.`, saveLabel: "Wydziel zadanie", values: { title: s.title, taskBrand: t.taskBrand },
      fields: [{ k: "title", label: "Nazwa zadania", req: true, wide: true }, { k: "due", label: "Termin zakończenia", type: "date" }, { k: "taskBrand", label: "Marka", type: "select", options: opts([...new Set([...(lists().brands || []), t.taskBrand].filter(Boolean))]) }],
      onSave: (v) => {
        U.closeDialog(); /* najpierw zamknięcie: przy otwartym oknie lista nie przyjmie fokusu */
        const q = st(); const r = R().splitSub(id, sid, v); if (!r) { U.toast("Nie udało się wydzielić. Odśwież listę i spróbuj ponownie."); return; } const mark = R().get("tasks", r.id).updatedAt;
        q.open[r.id] = true; q.focus = `.tkm[data-id="${r.id}"]`; CT.render();
        U.toast(`Wydzielono zadanie „${v.title}”.`, { label: "Cofnij", fn: () => { const c = R().get("tasks", r.id); if (!c || c.updatedAt !== mark) { U.toast("Nowe zadanie zmieniono w międzyczasie, więc zostaje osobno."); return; } st().focus = `.tkm[data-id="${id}"]`; U.toast(R().undoSplit(r) ? "Podzadanie wróciło na swoje miejsce." : "Nie udało się cofnąć."); } });
      } });
  };
  /* Wstrzymanie i wznowienie wielu zadań grupy naraz. Po wznowieniu każde wraca do statusu sprzed wstrzymania (z historii). */
  const holdFrom = (t) => { const e = (t.history || []).slice().reverse().find((x) => x.type === "zmiana_statusu" && x.to === "wstrzymane"); return e && ["w_realizacji", "w_kolejce"].includes(e.from) ? e.from : "w_realizacji"; };
  const groupOf = (g) => ({ on: R().myTasks((t) => t.group === g && RL().taskActive(t)), held: R().myTasks((t) => t.group === g && !t.archived && t.status === "wstrzymane") });
  CT.actions["tk-ghold"] = (el) => {
    const g = el.dataset.g; const hold = el.dataset.val === "1"; const l = groupOf(g)[hold ? "on" : "held"]; if (!l.length) return; const N = (n) => `${n} ${U.plural(n, "zadanie", "zadania", "zadań")}`;
    U.openForm({ title: `${hold ? "Wstrzymaj" : "Wznów"} zadania grupy ${g}`, saveLabel: hold ? "Wstrzymaj zaznaczone" : "Wznów zaznaczone", values: { ids: l.map((t) => t.id) },
      intro: hold ? "Terminy i liczniki przesunięć zostają. Do wznowienia zadania nie będą po terminie ani w planie." : "Każde zadanie wróci do statusu sprzed wstrzymania. Minione terminy znów będą po terminie.",
      fields: [{ k: "ids", label: "Zadania", type: "multi", options: l.map((t) => [t.id, hold ? `${t.title} (${U.label(C.taskStatuses, t.status)})` : `${t.title} (${U.holdText(t).replace("Wstrzymane ", "")}, wróci do: ${U.label(C.taskStatuses, holdFrom(t))})`]) }].concat(hold ? [{ k: "why", label: "Powód albo osoba, na którą czekasz (opcjonalnie)", wide: true, ph: "np. nazwa firmy, decyzja klienta" }] : []),
      onSave: (v) => {
        if (!v.ids.length) { U.toast("Zaznacz co najmniej jedno zadanie."); return false; }
        U.closeDialog(); st().focus = `[data-act="tk-col"][data-key="g:${CSS.escape(g)}"]`;
        const was = v.ids.map((id) => { const t = R().get("tasks", id); const b = { status: t.status, holdAt: t.holdAt || "", holdWhy: t.holdWhy || "" }; R().saveTask(id, hold ? { status: "wstrzymane", holdAt: D.today(), holdWhy: v.why } : { status: holdFrom(t) }); return { id, b, mark: R().get("tasks", id).updatedAt }; });
        U.toast(`${hold ? "Wstrzymano" : "Wznowiono"} ${N(was.length)}.`, { label: "Cofnij", fn: () => { const ok = was.filter((x) => { const t = R().get("tasks", x.id); return t && t.updatedAt === x.mark; }); ok.forEach((x) => R().saveTask(x.id, x.b)); U.toast(ok.length === was.length ? `Cofnięto: ${N(ok.length)}.` : `Cofnięto ${N(ok.length)}. Pozostałe zmieniono w międzyczasie.`); } });
      } });
  };
  CT.actions["tk-kids"] = (el) => { const s = st(); s.sub[el.dataset.sid] = !!el.dataset.val; s.focus = `[data-act="tk-kids"][data-sid="${el.dataset.sid}"]`; CT.render(); };
  CT.actions["tk-col"] = (el) => { const s = st(); const k = el.dataset.key; s.focus = `[data-act="tk-col"][data-key="${CSS.escape(k)}"]`; if (filtering()) { s.fcol[k] = !s.fcol[k]; CT.render(); } else setView({ col: { [k]: !isCol(k) } }); };
  CT.actions["tk-filter"] = (el) => { const s = st(); const { key, val } = el.dataset; s.fcol = {}; s.focus = `[data-act="tk-filter"][data-key="${key}"]${key === "by" ? `[data-val="${val}"]` : ".on"}`;
    if (key === "by") { if (val !== tv().by) setView({ by: val }); return; } if (["pr", "alert"].includes(key)) s.fil = true; U.state.filters[V] = { ...(U.state.filters[V] || {}), [key]: val }; if (key === "arch" && val) { setView({ col: { archiwum: false } }); return; } CT.render(); };
  CT.actions["tk-fil"] = () => { const s = st(); const f = U.state.filters[V] || {}; const open = s.fil || !!(f.pr || f.alert); s.fil = !open; if (open) U.state.filters[V] = { ...f, pr: "", alert: "" }; s.focus = '[data-act="tk-fil"]'; CT.render(); };
  CT.actions["tk-fclear"] = () => { const s = st(); U.state.filters[V] = { ...(U.state.filters[V] || {}), pr: "", alert: "", arch: "", pst: "" }; s.fcol = {}; s.focus = '[data-act="tk-fil"]'; CT.render(); };
  CT.actions["tk-due"] = (el) => { const id = el.dataset.id; const t = R().get("tasks", id); if (!t) return;
    U.openForm({ title: "Ustal datę", intro: esc(t.title), fields: [{ k: "due", label: "Termin zakończenia", type: "date", req: true, wide: true }], onSave: (v) => { R().saveTask(id, { due: v.due }); U.toast(`Termin zakończenia: ${fd(v.due)}.`, { label: "Cofnij", fn: () => { R().saveTask(id, { due: "" }); U.toast("Zadanie jest znów bez terminu."); } }); } }); };
  CT.actions["tk-group"] = (el) => { const id = el.dataset.id; const t = R().get("tasks", id); if (!t) return;
    U.openForm({ title: "Przypisz grupę", intro: esc(t.title), fields: [{ k: "group", label: "Grupa", type: "select", options: opts(lists().groups), req: true, wide: true }], values: { group: (lists().groups || [])[0] }, onSave: (v) => { R().saveTask(id, { group: v.group }); U.toast(`Grupa: ${v.group}.`, { label: "Cofnij", fn: () => { R().saveTask(id, { group: "" }); U.toast("Zadanie jest znów bez grupy."); } }); } }); };
  /* Odhaczenie zapisuje się od razu, z „Cofnij”. Podzadanie z krokami odhacza wszystkie swoje kroki. */
  function markStep(id, sid, v) {
    const t = R().get("tasks", id); const sub = t && findIn(t.subtasks || [], sid); if (!sub) return;
    const marks = {}; RL().subLeaves([sub]).forEach((l) => { marks[l.id] = { done: v }; }); const prev = R().setSteps(id, marks);
    U.toast(`${v ? "Zrobione" : "Znów do zrobienia"}: „${sub.title.length > 60 ? sub.title.slice(0, 59) + "…" : sub.title}”.`, { label: "Cofnij", fn: () => { R().setSteps(id, prev); U.toast("Cofnięto."); } });
  }
  CT.actions["tk-sub"] = (el) => { const { id, sid, at } = el.dataset; st().focus = `[data-act-change="tk-sub"][data-at="${at}"][data-sid="${sid}"]`; markStep(id, sid, el.checked); };
  CT.actions["tk-step"] = (el) => markStep(el.dataset.id, el.dataset.sid, el.getAttribute("aria-pressed") !== "true"); /* Mój dzień */
  document.addEventListener("keydown", (e) => { const m = e.target.closest && e.target.closest(".tkm[data-act]"); if (m && e.target === m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); CT.actions["tk-toggle"](m); } });

  /* ---------- karta zadania ---------- */
  const dirty = () => { const s = st(); return !!s.draft && JSON.stringify(s.draft) !== s.snap; };
  const resetCard = (s) => { s.edit = s.sEdit = false; s.ask = 0; s.tplName = null; delete s.add.card; if (s.day.startsWith("card:")) s.day = ""; };
  function openCard(id) {
    const t = R().get("tasks", id); if (!t) return;
    const s = st(); s.card = id; s.draft = clone(t); s.snap = JSON.stringify(s.draft); s.moveOpen = false; s.closing = false; resetCard(s);
    const d = U.dialog(`<div id="tkc"></div>`, { wide: true });
    d.classList.add("tkw");
    const x = d.querySelector(".dlg-x"); if (x) x.dataset.act = "tk-close";
    d.oncancel = (e) => { if (dirty()) { e.preventDefault(); st().closing = true; renderCard(); } };
    d.onclose = () => { if (d.open) return; d.classList.remove("tkw"); d.oncancel = null; const q = st(); q.card = null; q.draft = null; }; /* „close” przychodzi z opóźnieniem: nie może wyczyścić karty otwartej zaraz po zamknięciu poprzedniej */
    renderCard();
  }
  CT.actions["tk-open"] = (el) => { const id = el.dataset.id; if (id.startsWith("post:")) { const t = RL().postTasks().find((x) => x.id === id); if (t) CT.go(`post/${t.postId}?v=${t.versionId}`); return; } openCard(id); };
  CT.actions["tk-pall"] = () => { const s = st(); s.pAll = !s.pAll; CT.render(); };
  CT.actions["tk-close"] = () => { if (dirty()) { st().closing = true; renderCard(); } else U.closeDialog(); };
  CT.actions["tk-close-force"] = () => U.closeDialog();
  CT.actions["tk-back"] = () => { st().closing = false; renderCard(); };
  CT.actions["tk-discard"] = () => { const s = st(); const t = R().get("tasks", s.card); if (!t) return; s.draft = clone(t); s.snap = JSON.stringify(s.draft); s.moveOpen = false; s.closing = false; resetCard(s); renderCard(); };

  const findIn = (a, id) => { for (const x of a) { if (x.id === id) return x; const r = findIn(x.children || [], id); if (r) return r; } return null; };
  CT.actions["tkd-set"] = (el) => {
    const s = st(); const k = el.dataset.k; let v = el.type === "checkbox" ? el.checked : el.value;
    if (k === "effort") v = v === "" ? null : Number(v); if (k === "title") v = v.replace(/\s+/g, " ");
    s.draft[k] = v;
    if (el.dataset.re) renderCard(); else updBar();
  };
  /* Odhaczenie na szkicu ma od razu datę, więc widać je w dzienniku. Ponowne odhaczenie przywraca zapisaną datę. */
  const markLeaf = (l, v) => { const t = R().get("tasks", st().card); const o = t && findIn(t.subtasks || [], l.id); if (!!l.done === v) return; l.done = v; l.doneAt = !v ? "" : o && o.done ? o.doneAt || "" : D.nowISO(); };
  const markAll = (d) => RL().subLeaves(d.subtasks).forEach((l) => markLeaf(l, true));
  CT.actions["tkd-status"] = (el) => { const s = st(); const v = el.dataset.val; const p = RL().taskProgress(s.draft); s.ask = v === "wykonane" && s.draft.status !== v && p ? p.total - p.done : 0; if (s.ask) { cardFocus('[data-act="tkd-done"]'); return; } s.draft.status = v; renderCard(); };
  CT.actions["tkd-hold"] = () => { const s = st(); const t = R().get("tasks", s.card); const was = t && t.status === "wstrzymane"; Object.assign(s.draft, { status: "wstrzymane", holdAt: was ? t.holdAt : D.today(), holdWhy: was ? t.holdWhy : "" }); s.moveOpen = false; cardFocus("#tkc-why"); };
  CT.actions["tkd-resume"] = () => { st().draft.status = "w_realizacji"; cardFocus('[data-act="tk-save"]'); };
  CT.actions["tkd-sub"] = (el) => {
    const sub = findIn(st().draft.subtasks, el.dataset.sid); if (!sub) return;
    RL().subLeaves([sub]).forEach((l) => markLeaf(l, el.checked)); renderCard();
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
  const newId = () => "st_new" + Math.random().toString(36).slice(2, 9);
  CT.actions["tkd-sub-add"] = () => {
    const i = document.getElementById("tkc-sub"); const v = i && i.value.trim(); if (!v) return;
    st().draft.subtasks.push({ id: newId(), title: v, done: false, planFrom: "", planTo: "", children: [] }); cardFocus("#tkc-sub");
  };
  CT.actions["tkd-plan"] = (el) => {
    const s = st(); const d = s.draft;
    if (el.dataset.w === "clear") { d.planFrom = d.planTo = ""; }
    else if (el.dataset.w === "wk") { const ws = D.addDays(D.weekStart(D.today()), 7 * Number(el.dataset.off)); d.planFrom = ws; d.planTo = D.addDays(ws, 4); }
    else { const old = d[el.dataset.w]; d[el.dataset.w] = el.value; if (d.planFrom && d.planTo && d.planTo < d.planFrom) { d[el.dataset.w] = old; U.toast("Koniec planu nie może być przed początkiem."); } }
    renderCard();
  };
  CT.actions["tkd-move"] = (el) => { const s = st(); s.moveOpen = !!el.dataset.val; cardFocus(s.moveOpen ? "#tkf-eta" : '.tkr [data-act="tkd-move"]'); };
  function updBar() { const b = document.getElementById("tkc-bar"); if (b) b.classList.toggle("show", dirty()); }

  CT.actions["tk-save"] = () => {
    const s = st(); const d = s.draft; const t = R().get("tasks", s.card); if (!d || !t) return;
    if (!String(d.title || "").trim()) { U.toast("Podaj nazwę zadania."); return; }
    if (d.eta && d.eta !== (t.eta || "") && d.eta <= D.today()) { U.toast("Nowy termin zakończenia musi być w przyszłości."); return; }
    const closed = d.status === "wykonane" && t.status !== "wykonane" ? { status: t.status, holdAt: t.holdAt || "", holdWhy: t.holdWhy || "", subtasks: clone(t.subtasks || []) } : null;
    R().saveTask(t.id, { ...d, title: d.title.trim() }, { why: d._why, ok: d._ok, note: d._note });
    ["group", "taskBrand", "direction", "type", "salesChannel"].forEach((k) => { const l = { group: "groups", taskBrand: "brands", direction: "directions", type: "types", salesChannel: "channels" }[k]; if (d[k]) R().ensureTaskListValue(l, d[k]); });
    if (closed) { U.closeDialog(); U.undoTask(t.id, closed, `Zamknięto zadanie „${d.title.trim()}”.`); return; } /* karta się zamyka, status i kroki można cofnąć */
    const fresh = R().get("tasks", t.id); s.draft = clone(fresh); s.snap = JSON.stringify(s.draft); s.moveOpen = false; s.closing = false; resetCard(s);
    U.toast("Zapisano zmiany w zadaniu."); renderCard();
  };
  CT.actions["tk-archive"] = () => { const s = st(); const t = R().get("tasks", s.card); if (!t) return; R().archiveTask(t.id, !t.archived); U.toast(t.archived ? "Zadanie wróciło z archiwum." : "Zadanie przeniesiono do archiwum."); U.closeDialog(); };
  CT.actions["tk-delete"] = () => {
    const t = R().get("tasks", st().card); if (!t) return; const id = t.id;
    U.confirm(`Usunąć zadanie „${t.title}” na stałe? Zamiast tego możesz przenieść je do archiwum.`, "Usuń na stałe", () => { R().remove("tasks", id); U.toast("Usunięto zadanie."); }, true);
  };

  /* Zrobione kroki w dzienniku są wyliczane z dat kroków (doneAt), po jednym wpisie na dzień. Cofnięcie odhaczenia usuwa je z dziennika, historia zostaje nietknięta. */
  const doneLog = (t) => { const m = {}; RL().subLeaves(t.subtasks).filter((s) => s.done && s.doneAt).sort((a, b) => a.doneAt.localeCompare(b.doneAt)).forEach((s) => { const d = D.dayOf(s.doneAt); (m[d] = m[d] || { type: "kroki", l: [] }).l.push(s.title); m[d].at = s.doneAt; }); return Object.values(m).map((e) => ({ ...e, desc: `${e.l.length > 1 ? "Zrobione kroki" : "Krok zrobiony"}: ${e.l.join("; ")}` })); };
  const LOGK = { kroki: ["Kroki", "#D6EBD0"], zmiana_terminu: ["Termin", "#FBE9C6"], zmiana_nowego_terminu: ["Termin", "#FBE9C6"], zmiana_statusu: ["Status", "#EBD5F3"], wpis_reczny: ["Wpis", "#CDE7E0"], utworzenie: ["Start", "#DCE7FA"], archiwizacja: ["Archiwum", "#E2E6E8"], przywrocenie: ["Archiwum", "#E2E6E8"], wydzielenie: ["Kroki", "#D6EBD0"] };
  function logHtml(t) {
    const l = (t.history || []).filter((e) => LOGK[e.type]).reverse().concat(doneLog(t)).sort((a, b) => (b.at || "").localeCompare(a.at || ""));
    if (!l.length) return `<p class="muted small">Brak wpisów. W historii zapisują się: przesunięcia terminu, zmiany statusu, zrobione kroki i Twoje wpisy.</p>`;
    return `<div class="tklog">${l.map((e) => { const k = LOGK[e.type]; const isTerm = e.type.startsWith("zmiana_") && e.type !== "zmiana_statusu";
      const body = isTerm ? `<b>${fd(e.from) || "brak"} → ${fd(e.to) || "brak"}</b>${e.type === "zmiana_terminu" ? " (termin zakończenia)" : ""}${e.why ? `<br>Powód: ${esc(e.why)}` : ""}${e.ok ? `<br>Zgoda: ${esc(e.ok)}` : ""}` : esc(e.desc);
      return `<div class="tkle"><span class="d">${e.at ? fd(D.dayOf(e.at)) : ""}</span><span class="pill" style="background:${k[1]}">${k[0]}</span><div>${body}</div></div>`; }).join("")}</div>`;
  }
  /* Kroki na karcie. Na co dzień: odhaczenie i dzień. „Edytuj kroki” (st().sEdit): nazwa, plan od–do i usuwanie. */
  function cardSteps(x, list, lvl) {
    const edit = st().sEdit; const plan = RL().taskOpen(x);
    return list.map((s) => {
      const done = RL().subDone(s); const kids = s.children || []; const p = kids.length ? RL().taskProgress({ subtasks: kids }) : null; const at = `data-sid="${s.id}"`;
      if (edit) return `<div class="cked1${lvl ? " lv2" : ""}"><input type="text" value="${esc(s.title)}" data-act-change="tkd-sub-title" ${at} aria-label="Nazwa kroku">
          <span class="tkpl"><input type="date" value="${s.planFrom || ""}" data-act-change="tkd-sub-plan" ${at} data-w="planFrom" aria-label="Plan od: ${esc(s.title)}"><i>–</i><input type="date" value="${s.planTo || ""}" min="${s.planFrom || ""}" data-act-change="tkd-sub-plan" ${at} data-w="planTo" aria-label="Plan do: ${esc(s.title)}"></span>
          <button class="btn small ghost" data-act="tkd-sub-del" ${at} aria-label="Usuń: ${esc(s.title)}${p ? " razem z krokami" : ""}">Usuń</button></div>${cardSteps(x, kids, lvl + 1)}`;
      if (p) {
        const show = st().sub[s.id] ?? !done;
        return `<div class="tkshl"><button class="tksh${done ? " done" : ""}" data-act="tkd-kids" ${at} data-val="${show ? "" : 1}" aria-expanded="${show}"><i class="ar" aria-hidden="true">${show ? "▼" : "▶"}</i><span>${esc(s.title)}</span><small>${p.done} z ${p.total}</small></button></div>${show ? `<div class="tkkids">${cardSteps(x, kids, lvl + 1)}</div>` : ""}`;
      }
      return `<div class="tksub${done ? " done" : ""}"><input type="checkbox" ${done ? "checked" : ""} data-act-change="tkd-sub" ${at} aria-label="${esc(s.title)}"><span>${esc(s.title)}</span>${done ? (s.doneAt ? `<small class="ckdn">${fd(D.dayOf(s.doneAt))}</small>` : "") : plan ? dayBtn(x, s, "card") : ""}</div>${plan && !done ? dayPick(x, s, "card") : ""}`;
    }).join("");
  }
  /* Kroki do szablonu: najniższy poziom, bez powtórzeń. */
  const stepTitles = (x) => [...new Set(RL().subLeaves(x.subtasks).map((l) => l.title.trim()).filter(Boolean))];
  function renderCard() {
    const s = st(); const box = document.getElementById("tkc"); const t = R().get("tasks", s.card);
    if (!box || !t || !s.draft) return;
    const x = s.draft; const keep = (box.closest(".dlg-in") || box).scrollTop; const today = D.today();
    /* Karta rysuje się od nowa po każdej zmianie, więc fokus wraca na ten sam element. */
    const ae = document.activeElement; const ds = (ae && box.contains(ae) && ae.dataset) || null;
    const back = !ds ? "" : ae.id ? `#${CSS.escape(ae.id)}` : Object.entries({ act: "act", actChange: "act-change", k: "k", sid: "sid", w: "w", val: "val", at: "at", off: "off" }).filter(([k]) => k in ds && !(ds.act === "tkd-kids" && k === "val")).map(([k, a]) => `[data-${a}="${CSS.escape(ds[k])}"]`).join("");
    const p = RL().taskProgress(x); const pc = p ? Math.round((p.done / p.total) * 100) : 0;
    const set = (k, extra = "") => `data-act-change="tkd-set" data-k="${k}" ${extra}`;
    const fld = (l, k, h, wide) => `<div class="tkfr${wide ? " wide" : ""}"><label for="tkf-${k}">${l}</label>${h.replace(/^<(\w+)/, `<$1 id="tkf-${k}"`)}</div>`;
    const selS = (k, l, arr) => fld(l, k, `<select ${set(k, k === "group" ? 'data-re="1"' : "")}>${strOpts(arr, x[k], "–")}</select>`);
    const moved = x.eta && x.eta !== (t.eta || ""); const open = x.status !== "wykonane"; const due = RL().taskDue(x);
    const late = RL().taskActive(x) && due && due < today; const planned = (x.planTo || x.planFrom) === today && x.planFrom;
    const dv = moved ? { ...x, history: (x.history || []).concat({ type: "zmiana_nowego_terminu", to: x.eta }) } : x;
    const meta = [x.group || "Bez grupy", x.taskBrand && `marka ${x.taskBrand}`, x.partner && `partner ${x.partner}`, x.direction, x.type, x.salesChannel, x.requester && `zleca ${x.requester}`, x.effort && `${String(x.effort).replace(".", ",")} h dziennie`].filter(Boolean).map((v) => `<span>${esc(v)}</span>`).join("");
    const post = x.postId && U.opt.posts().find(([v]) => v === x.postId); const names = stepTitles(x);
    const bar = `data-act="tk-save"`;
    box.innerHTML = `<div class="ckh"><b class="tkpb p${(x.priority || "x").replace("+", "p")}"${x.priority ? ` title="Priorytet ${esc(prioLabel(x.priority))}"` : ""}>${esc(x.priority || "")}</b>
        <div class="ckn"><textarea class="tkti" rows="1" ${set("title")} aria-label="Nazwa zadania" onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur()}">${esc(x.title)}</textarea>
          <div class="tkmeta">${meta}${post ? `<span>post ${esc(post[1])}</span>` : ""}${/^https?:\/\//i.test(x.www || "") ? `<a href="${esc(x.www)}" target="_blank" rel="noopener">strona www</a>` : ""}${x.hard ? `<span class="tkhard"><b>!</b>Nieprzekładalne bez zgody</span>` : ""}${t.archived ? `<span class="tkpill">W archiwum</span>` : ""}</div></div>
        <button class="btn ghost" data-act="tkd-edit" aria-expanded="${!!s.edit}">${s.edit ? "Zwiń dane" : "Edytuj dane"}</button></div>
      ${late ? `<div class="cklate"><b>Termin ${RL().relDay(due)}.</b> <span>${planned ? "Zadanie jest w planie na dziś." : "Co robimy?"}</span><span class="grow"></span>${planned ? "" : `<button class="btn small" data-act="tkd-today" title="Wpisze dzisiejszy dzień w Planie realizacji. Termin się nie zmieni.">Kończę dziś</button>`}<button class="btn small ghost" data-act="tkd-move" data-val="1">Nowy termin</button><button class="btn small ghost" data-act="tkd-hold" data-w="late">Wstrzymaj</button></div>` : ""}
      <div class="tkstbar"><div class="tkstg" role="group" aria-label="Status zadania">${ROW_ST.map(([k, l]) => `<button class="stb${x.status === k ? " on" : ""}" style="--c:${SCOL[k]}" data-act="tkd-status" data-val="${k}" aria-pressed="${x.status === k}"><i></i>${l}</button>`).join("")}</div>${x.status === "wstrzymane" ? `<span class="tkholdt">${esc(U.holdText(x))}</span>` : ""}</div>
      ${s.ask ? `<div class="ckask" role="alert"><b>${s.ask} ${U.plural(s.ask, "niezrobiony krok", "niezrobione kroki", "niezrobionych kroków")}.</b> <span>Status „Wykonane” oznaczy je jako zrobione.</span><span class="grow"></span><button class="btn small primary" data-act="tkd-done">Oznacz jako wykonane</button><button class="btn small ghost" data-act="tkd-done-x">Anuluj</button></div>` : ""}
      ${s.edit ? `<section class="tkcs cked"><h4>Dane zadania</h4><div class="ckf">${fld("Opis zadania", "description", `<textarea rows="4" ${set("description")} placeholder="Na czym polega zadanie? Cel, zakres, linki, ustalenia…">${esc(x.description)}</textarea>`, true)}
          ${fld("Priorytet realizacji", "priority", `<select ${set("priority", 'data-re="1"')}>${pairOpts(C.taskPriorities.map(([q]) => [q, prioLabel(q)]), x.priority, "–")}</select>`)}${selS("group", "Grupa", lists().groups)}${selS("taskBrand", "Marka", lists().brands)}${selS("direction", "Kierunek", lists().directions)}${selS("type", "Typ zadania", lists().types)}${selS("salesChannel", "Kanał", lists().channels)}
          ${fld("Nazwa partnera", "partner", `<input ${set("partner")} value="${esc(x.partner)}">`)}${fld("Osoba zlecająca", "requester", `<input ${set("requester")} value="${esc(x.requester)}">`)}${fld("Strona internetowa", "www", `<input type="url" placeholder="https://" ${set("www")} value="${esc(x.www)}">`)}
          ${fld("Zaangażowanie dzienne", "effort", `<input type="number" min="0" step="0.5" placeholder="godz./dzień" ${set("effort")} value="${x.effort ?? ""}">`)}${fld("Powiązany post", "postId", `<select ${set("postId")}>${pairOpts(U.opt.posts(), x.postId, "Brak")}</select>`)}${fld("Kampania", "campaignId", `<select ${set("campaignId")}>${pairOpts(U.opt.campaigns(), x.campaignId, "Brak")}</select>`)}${fld("Kanał social media", "channelId", `<select ${set("channelId")}>${pairOpts(U.opt.channels(), x.channelId, "Brak")}</select>`)}</div>
          <label class="tkchk"><input type="checkbox" ${set("hard", 'data-re="1"')} ${x.hard ? "checked" : ""}><span>Nieprzekładalne bez zgody</span></label></section>` : ""}
      <div class="tkgrid"><div class="tkl">
        ${!s.edit && String(x.description || "").trim() ? `<section class="tkcs"><h4>Opis</h4><p class="ckdesc">${esc(x.description.trim())}</p></section>` : ""}
        <section class="tkcs"><div class="cksh"><h4>Kroki</h4>${p ? `<small>${p.done} z ${p.total} ${U.plural(p.done, "zrobiony", "zrobione", "zrobionych")}</small>` : ""}<span class="grow"></span>${p ? `<button class="btn small ghost" data-act="tkd-sedit" aria-pressed="${!!s.sEdit}">${s.sEdit ? "Gotowe" : "Edytuj kroki"}</button>` : ""}</div>${p ? `<div class="tkbar"><i style="width:${pc}%"></i></div>` : ""}${cardSteps(x, x.subtasks || [], 0)}
          ${p && p.done === p.total && open ? `<p class="tkall">Wszystkie kroki zrobione. Możesz zamknąć zadanie.</p>` : ""}
          <div class="tkadd"><input id="tkc-sub" placeholder="Dodaj krok i naciśnij Enter" aria-label="Nowy krok" onkeydown="if(event.key==='Enter'){event.preventDefault();CT.actions['tkd-sub-add']()}"><button class="btn small ghost" data-act="tkd-sub-add">Dodaj</button></div>
          ${s.add.card ? addPanel(x, null, true) : ""}${s.tplName !== null ? `<div class="tkaddp"><label for="tkc-tpl">Nazwa szablonu</label><input id="tkc-tpl" value="${esc(s.tplName)}" maxlength="80" onkeydown="if(event.key==='Enter'){event.preventDefault();CT.actions['tkd-tpl-save']()}"><p class="small">${stepsN(names.length)}: ${esc(names.join("; "))}</p>${x.group ? `<p class="muted small">Szablon będzie się podpowiadał przy grupie ${esc(x.group)}.</p>` : ""}<div class="tkq"><button class="btn small primary" data-act="tkd-tpl-save">Zapisz szablon</button><button class="btn small ghost" data-act="tkd-tpl-x">Anuluj</button></div></div>` : ""}
          ${s.add.card || s.tplName !== null ? "" : `<div class="tkq"><button class="btn small ghost" data-act="tkd-tpl">Dodaj z szablonu</button>${p ? `<button class="btn small ghost" data-act="tkd-tpl-as">Zapisz jako szablon</button>` : ""}</div>`}</section>
        <section class="tkcs"><h4>Dziennik</h4><div class="tkfr"><label for="tkf-note">Nowy wpis (zapisze się razem ze zmianami na karcie)</label><textarea id="tkf-note" rows="2" ${set("_note")} placeholder="Co zrobione, na co czekasz, co blokuje…">${esc(x._note || "")}</textarea></div>${logHtml({ ...t, subtasks: x.subtasks })}</section>
      </div><div class="tkr">
        <section class="tkcs"><h4>Terminy</h4>${dateBlock(dv)}${moved ? `<p class="muted small">Nowy termin zapisze się razem ze zmianami na karcie.</p>` : ""}
          ${!x.due ? `<div class="tkfr"><label for="tkf-due">Ustal datę</label><input id="tkf-due" type="date" ${set("due", 'data-re="1"')} value=""></div>` : ""}
          ${open && due && !s.moveOpen ? `<button class="btn ghost small" data-act="tkd-move" data-val="1">Nowy termin</button>` : ""}
          ${s.moveOpen && open ? `<div class="tkmv"><label for="tkf-eta">Nowy termin zakończenia</label><input id="tkf-eta" type="date" ${set("eta", 'data-re="1"')} value="${x.eta && x.eta > today ? x.eta : ""}" min="${D.addDays(today, 1)}"><label for="tkf-why">Powód</label><input id="tkf-why" ${set("_why")} value="${esc(x._why || "")}" placeholder="np. czekam na grafiki, inny priorytet"><label for="tkf-ok">Zgoda na przesunięcie (opcjonalnie)</label><input id="tkf-ok" ${set("_ok")} value="${esc(x._ok || "")}" placeholder="kto i kiedy się zgodził">${x.hard ? `<p class="muted small">To zadanie jest nieprzekładalne bez zgody. Wpis zgody jest opcjonalny, ale zostawia ślad.</p>` : ""}<div><button class="btn small ghost" data-act="tkd-move" data-val="">Zwiń</button></div></div>` : ""}</section>
        <section class="tkcs"><h4>Plan realizacji</h4><p class="muted small">Kiedy planujesz nad tym pracować. To nie jest termin zakończenia i nie trafia do historii.</p>
          <div class="ck2"><div class="tkfr"><label for="tkf-pf">Od</label><input id="tkf-pf" type="date" data-act-change="tkd-plan" data-w="planFrom" value="${x.planFrom || ""}"></div><div class="tkfr"><label for="tkf-pt">Do</label><input id="tkf-pt" type="date" data-act-change="tkd-plan" data-w="planTo" min="${x.planFrom || ""}" value="${x.planTo || ""}"></div></div>
          <div class="tkq"><button class="btn small ghost" data-act="tkd-plan" data-w="wk" data-off="0">Ten tydzień</button><button class="btn small ghost" data-act="tkd-plan" data-w="wk" data-off="1">Przyszły tydzień</button><button class="btn small ghost" data-act="tkd-plan" data-w="clear">Wyczyść</button></div></section>
        ${x.status === "wstrzymane" ? `<section class="tkcs"><h4>Wstrzymanie</h4><p class="small"><b>Wstrzymane${x.holdAt ? ` od ${fd(x.holdAt)}` : ""}</b></p><div class="tkfr"><label for="tkc-why">Powód albo osoba, na którą czekasz (opcjonalnie)</label><input id="tkc-why" value="${esc(x.holdWhy || "")}" ${set("holdWhy")} placeholder="np. nazwa firmy, decyzja klienta"></div>${holdBtn(x, ["tkd-hold", "tkd-resume"])}</section>`
          : RL().taskActive(x) ? `<section class="tkcs"><h4>Wstrzymanie</h4><p class="muted small">Wstrzymane zadanie zachowuje terminy, ale nie jest po terminie i nie wchodzi do planu.</p>${holdBtn(x, ["tkd-hold", "tkd-resume"])}</section>` : ""}
        <div class="tkq"><button class="btn small ghost" data-act="tk-archive">${t.archived ? "Przywróć z archiwum" : "Przenieś do archiwum"}</button><button class="btn small ghost danger" data-act="tk-delete">Usuń</button></div>
      </div></div>
      <div class="tkbarf${dirty() || s.closing ? " show" : ""}" id="tkc-bar">${s.closing ? `<span>Masz niezapisane zmiany. Zamknąć kartę bez zapisu?</span><span class="grow"></span><button class="btn ghost small" data-act="tk-back">Wróć do edycji</button><button class="btn ghost small danger" data-act="tk-close-force">Zamknij bez zapisu</button><button class="btn small primary" ${bar}>Zapisz zmiany</button>`
        : `<span>Niezapisane zmiany na karcie</span><span class="grow"></span><button class="btn ghost small" data-act="tk-discard">Odrzuć</button><button class="btn small primary" ${bar}>Zapisz zmiany</button>`}</div>`;
    (box.closest(".dlg-in") || box).scrollTop = keep;
    if (back) { const e = box.querySelector(back); if (e) e.focus({ preventScroll: true }); }
  }
  const cardFocus = (sel) => { renderCard(); const e = document.querySelector(`#tkc ${sel}`); if (e) e.focus(); };
  CT.actions["tkd-edit"] = () => { const s = st(); s.edit = !s.edit; cardFocus(s.edit ? "#tkf-description" : '[data-act="tkd-edit"]'); };
  CT.actions["tkd-sedit"] = () => { const s = st(); s.sEdit = !s.sEdit; s.day = ""; cardFocus('[data-act="tkd-sedit"]'); };
  CT.actions["tkd-kids"] = (el) => { st().sub[el.dataset.sid] = !!el.dataset.val; renderCard(); };
  CT.actions["tkd-sub-title"] = (el) => { const sub = findIn(st().draft.subtasks, el.dataset.sid); if (!sub) return; const v = el.value.replace(/\s+/g, " ").trim(); if (!v) { U.toast("Nazwa kroku nie może być pusta. Żeby go usunąć, kliknij „Usuń”."); el.value = sub.title; return; } sub.title = v; updBar(); };
  /* „Kończę dziś”: dzisiejszy dzień w Planie realizacji. Termin zostaje, więc raport dalej pokazuje opóźnienie. */
  CT.actions["tkd-today"] = () => { const d = st().draft; const t0 = D.today(); if (!d.planFrom || d.planFrom > t0) d.planFrom = t0; d.planTo = t0; cardFocus('[data-act="tk-save"]'); };
  CT.actions["tkd-done"] = () => { const s = st(); s.ask = 0; s.draft.status = "wykonane"; markAll(s.draft); cardFocus('[data-act="tk-save"]'); };
  CT.actions["tkd-done-x"] = () => { st().ask = 0; cardFocus('[data-act="tkd-status"][data-val="wykonane"]'); };
  /* Szablony na karcie: „Dodaj z szablonu” dopisuje kroki do szkicu, „Zapisz jako szablon” zapisuje szablon od razu (to ustawienie, nie część zadania). */
  CT.actions["tkd-tpl"] = () => { const s = st(); const hit = tpls().filter((x) => !!s.draft.group && x.group.toLowerCase() === s.draft.group.toLowerCase()); s.add.card = { text: "", tpl: "" }; if (hit.length === 1) useTpl(s.add.card, hit[0]); cardFocus("#tka-card"); };
  CT.actions["tkd-tpl-as"] = () => { const s = st(); s.tplName = s.draft.title; cardFocus("#tkc-tpl"); const i = document.getElementById("tkc-tpl"); if (i) i.select(); };
  CT.actions["tkd-tpl-x"] = () => { st().tplName = null; cardFocus('[data-act="tkd-tpl-as"]'); };
  CT.actions["tkd-tpl-save"] = () => {
    const s = st(); const i = document.getElementById("tkc-tpl"); s.tplName = i ? i.value : s.tplName;
    const r = R().addStepTemplate({ name: s.tplName, group: s.draft.group, lines: stepTitles(s.draft) }); if (!r.ok) { U.toast(r.error); if (i) i.focus(); return; }
    s.tplName = null; U.toast(`Zapisano szablon „${r.item.name}”. Zmienisz go pod „Nowe zadanie”, w „Szablony kroków”.`); cardFocus('[data-act="tkd-tpl-as"]');
  };

  /* ---------- nowe zadanie ---------- */
  const opts = (arr) => (arr || []).map((v) => [v, v]);
  function openNew(preset = {}) {
    const L = lists();
    const fields = [
      { k: "title", label: "Nazwa zadania", req: true, wide: true },
      { k: "status", label: "Status", type: "select", options: ROW_ST, req: true, more: true },
      { k: "group", label: "Grupa", type: "select", options: opts(L.groups) },
      { k: "due", label: "Termin zakończenia", type: "date" },
      { k: "priority", label: "Priorytet realizacji", type: "select", options: C.taskPriorities.map(([p]) => [p, prioLabel(p)]), more: true },
      { k: "taskBrand", label: "Marka", type: "select", options: opts(L.brands), more: true },
      { k: "direction", label: "Kierunek", type: "select", options: opts(L.directions), more: true },
      { k: "type", label: "Typ zadania", type: "select", options: opts(L.types), more: true },
      { k: "salesChannel", label: "Kanał", type: "select", options: opts(L.channels), more: true },
      { k: "hard", label: "Nieprzekładalne bez zgody", type: "checkbox", more: true },
      { k: "description", label: "Opis (opcjonalnie)", type: "textarea", wide: true, rows: 2, more: true },
      { k: "subs", label: "Podzadania (opcjonalnie, jedno w linii)", type: "textarea", wide: true, rows: 3, ph: "Pierwszy krok\nDrugi krok", more: true },
    ];
    U.openForm({ title: "Nowe zadanie", fields, saveLabel: "Utwórz zadanie", values: { status: "w_kolejce", owner: R().role(), ...preset },
      onSave: (vals) => {
        const subs = String(vals.subs || "").split("\n").map((x) => x.trim()).filter(Boolean).map((title) => ({ title, done: false, children: [] }));
        const { subs: _s, ...rest } = vals;
        const t = R().saveTask(null, { ...rest, owner: R().role(), priority: rest.priority || "C", subtasks: subs });
        ["group", "taskBrand", "direction", "type", "salesChannel"].forEach((k) => { const l = { group: "groups", taskBrand: "brands", direction: "directions", type: "types", salesChannel: "channels" }[k]; if (rest[k]) R().ensureTaskListValue(l, rest[k]); });
        const sec = tv().by === "grupa" ? `g:${t.group || ""}` : t.status; if (isCol(sec)) setView({ col: { [sec]: false } }); /* nowe zadanie ma być widać na liście */
        U.toast(`Utworzono zadanie w sekcji ${U.label(C.taskStatuses, t.status)}.`, { label: "Otwórz kartę", fn: () => { CT.go("zadania/lista"); openCard(t.id); } });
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
