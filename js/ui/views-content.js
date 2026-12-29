/* Content Studio: Bank tematów, Karty postów, Archiwum, Biblioteka materiałów, Wideo Content.
   Formularze współdzielone z Dashboardem są w CT.forms. */
(() => {
  const U = CT.ui, D = CT.dates, esc = U.esc, C = CT.config;
  const R = () => CT.repo;
  const RL = () => CT.rules;
  CT.forms = {};

  /* ================= BANK TEMATÓW ================= */
  const TOPIC_FIELDS = [
    { k: "title", label: "Tytuł", req: true, wide: true },
    { k: "description", label: "Opis", type: "textarea", wide: true },
    { k: "hook", label: "Pomysł / hook", wide: true },
    { k: "goal", label: "Cel komunikacyjny" },
    { k: "pillarId", label: "Filar treści", type: "select", options: () => U.opt.pillars() },
    { k: "brandId", label: "Marka", type: "select", options: () => U.opt.brands() },
    { k: "priority", label: "Priorytet", type: "select", options: C.priorities },
    { k: "status", label: "Status", type: "select", options: C.topicStatuses, req: true, hint: "Po publikacji temat sam pokazuje się jako „Wykorzystany”. Ręcznie wybierz ten status, gdy chcesz go ukryć na listach wyboru." },
    { k: "targets", label: "Przeznaczenie", type: "multi", options: C.topicTargets },
    { k: "channelIds", label: "Docelowe kanały social media", type: "multi", options: () => U.opt.channels() },
    { k: "nlListIds", label: "Listy newsletterowe", type: "multi", options: () => R().list("nlLists").map((l) => [l.id, l.name]) },
    { k: "assetIds", label: "Powiązane materiały", type: "multi", options: () => U.opt.assets() },
    { k: "notes", label: "Uwagi", type: "textarea", wide: true, rows: 2 },
  ];
  CT.forms.topic = (t, preset = {}) => U.openForm({
    title: t ? "Edytuj temat" : "Nowy temat", fields: TOPIC_FIELDS,
    values: t || { status: "nowy", priority: "sredni", targets: ["social"], brandId: RL().brandFilter() || "", channelIds: RL().channelFilter() ? [RL().channelFilter()] : [], nlListIds: [], ...preset },
    onSave: (vals) => { if (!vals.targets.length) vals.targets = ["social"]; if (t) R().update("topics", t.id, vals); else R().add("topics", { ...vals, postIds: [], nlIds: [] }, "tp"); U.toast("Zapisano temat."); },
    onDelete: t ? () => R().remove("topics", t.id) : null,
  });
  /* Plan tematów: kilka postów naraz, same tematy (bez treści i grafiki). Uzupełnienie przypominają podświetlenia i kafel „Czeka na realizację”. */
  CT.forms.planTopics = (preset = {}) => {
    const channels = R().list("channels", (c) => c.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
    if (!channels.length) { U.toast("Najpierw dodaj aktywny kanał w Ustawieniach."); return; }
    const cf = RL().channelFilter();
    const chId = (preset.channelId && channels.some((c) => c.id === preset.channelId) ? preset.channelId : cf && channels.some((c) => c.id === cf) ? cf : channels[0].id);
    const feedFormats = C.postFormats.filter((f) => f !== "Stories");
    const topics = R().list("topics", (t) => (t.targets || ["social"]).includes("social") && t.status !== "wykorzystany");
    const ix = RL().topicIndex(); let saveTouched = false;
    const opts = (arr, sel) => arr.map(([v, l]) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(l)}</option>`).join("");
    const dowShort = (d) => D.DOW_FULL[D.dow(d)];
    U.dialog(`<form class="dform ptform" novalidate>
      <h2>Zaplanuj tematy</h2>
      <p class="muted">Wpisz same tematy: treść i grafikę dodasz później. Aplikacja przypomni o uzupełnieniu, gdy termin się zbliży (Ustawienia › Przypomnienia).</p>
      <div class="fgrid"><div class="field"><label>Kanał</label><select data-pt="channel">${opts(channels.map((c) => [c.id, c.name]), chId)}</select></div>
        <div class="field"><label>Format</label><select data-pt="format">${opts([...feedFormats, "Stories"].map((f) => [f, f]), preset.stories ? "Stories" : "Post")}</select></div></div>
      <datalist id="pt-topics">${topics.map((t) => { const s = U.useShort(ix.get(t.id) || []); return `<option value="${esc(t.title)}"${s ? ` label="${esc(`${t.title} (${s})`)}"` : ""}></option>`; }).join("")}</datalist>
      <div class="pt-rows" data-pt="rows"></div>
      <label class="check tpsave"><input type="checkbox" data-pt="save"${preset.stories ? "" : " checked"}> <span>Zapisz nowe tematy w Banku<small>Tematy, których jeszcze tam nie ma, wrócą na innym kanale albo w innym ujęciu.</small></span></label>
      <div class="dfoot"><span class="muted small" data-pt="count"></span><span class="grow"></span><button type="button" class="btn ghost" data-act="dlg-close">Anuluj</button><button type="submit" class="btn primary">Dodaj do harmonogramu</button></div>
    </form>`, { wide: true });
    const form = document.querySelector("#dlg form.ptform");
    const q = (k) => form.querySelector(`[data-pt="${k}"]`);
    const draw = () => {
      const ch = R().get("channels", q("channel").value); const stories = q("format").value === "Stories";
      const days = preset.date ? [preset.date] : RL().planDays(ch.id, stories);
      const time = (ch.rhythm || {}).preferredTime || "";
      q("rows").innerHTML = days.length ? days.map((d) => `<div class="pt-row"><label class="pt-chk"><input type="checkbox" data-pt="chk"${stories && d <= D.addDays(D.today(), 6) ? " checked" : ""}><b>${esc(dowShort(d))}, ${esc(D.fmtDay(d))}</b></label>
          <input type="text" data-pt="topic" list="pt-topics" placeholder="${stories ? "Temat (opcjonalnie)" : "Temat posta"}" aria-label="Temat na ${esc(D.fmtDay(d))}" maxlength="140">
          <input type="time" data-pt="time" value="${esc(time)}" aria-label="Godzina"><input type="hidden" data-pt="day" value="${d}"><div class="pt-note" data-pt="note" aria-live="polite"></div></div>`).join("")
        : `<p class="muted">Na najbliższe 14 dni nie ma wolnych dni zgodnych z rytmem tego kanału. Zmień kanał albo format, albo dodaj post z poziomu kalendarza.</p>`;
      count();
    };
    const count = () => { const n = form.querySelectorAll('[data-pt="chk"]:checked').length; q("count").textContent = n ? `Wybrano: ${n}` : "Zaznacz dni albo wpisz temat"; };
    /* powtórka tematu na tym samym kanale: krótkie ostrzeżenie pod wierszem */
    const note = (row) => { const t = R().topicByTitle(row.querySelector('[data-pt="topic"]').value); const u = t && RL().topicRepeat(ix.get(t.id) || [], [q("channel").value], row.querySelector('[data-pt="day"]').value); const html = U.repeatWarn(u); const box = row.querySelector('[data-pt="note"]'); if (box.innerHTML !== html) box.innerHTML = html; };
    form.addEventListener("change", (e) => {
      if (e.target.matches('[data-pt="save"]')) { saveTouched = true; return; }
      if (e.target.matches('[data-pt="format"]') && !saveTouched) q("save").checked = e.target.value !== "Stories";
      if (e.target.matches('[data-pt="channel"],[data-pt="format"]')) draw(); else count();
    });
    form.addEventListener("input", (e) => { if (e.target.matches('[data-pt="topic"]')) { note(e.target.closest(".pt-row")); const c = e.target.closest(".pt-row").querySelector('[data-pt="chk"]'); if (e.target.value.trim() && !c.checked) c.checked = true; else if (!e.target.value.trim() && q("format").value !== "Stories") c.checked = false; count(); } });
    draw();
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const ch = R().get("channels", q("channel").value); const format = q("format").value; const stories = format === "Stories";
      const rows = Array.from(form.querySelectorAll(".pt-row")).filter((r) => r.querySelector('[data-pt="chk"]').checked).map((r) => ({ day: r.querySelector('[data-pt="day"]').value, topic: r.querySelector('[data-pt="topic"]').value.trim(), time: r.querySelector('[data-pt="time"]').value, el: r }));
      if (!rows.length) { U.toast("Zaznacz co najmniej jeden dzień."); return; }
      const bad = rows.find((r) => !stories && !r.topic);
      if (bad) { U.toast(`Wpisz temat na ${D.fmtDay(bad.day)} albo odznacz ten dzień.`); bad.el.querySelector('[data-pt="topic"]').focus(); return; }
      const save = q("save").checked; let added = 0;
      try {
        rows.forEach((r) => {
          const tp = topics.find((t) => t.title.toLowerCase() === r.topic.toLowerCase());
          const title = r.topic || `Stories, ${D.fmtDay(r.day)}`;
          const made = R().createPost({ title, saveTopic: save && !!r.topic, brandId: (tp && tp.brandId) || ch.brandId, pillarId: tp ? tp.pillarId : "", goal: tp ? tp.goal || "" : "",
            concept: tp ? [tp.description, tp.hook].filter(Boolean).join("\n\nHook: ") : "", topicId: tp ? tp.id : "" }, [{ channelId: ch.id, format, date: r.day, time: r.time || undefined }]);
          if (made.topicAdded) added += 1;
        });
      } catch (err) { if (err && err.stale) { U.toast(err.message); return; } throw err; }
      const first = rows.map((r) => r.day).sort()[0];
      U.closeDialog();
      const s = U.state; s.channel = ch.id; s.calNl = false; s.calMode = "week"; s.calWeek = D.weekStart(first); s.calStatus = "";
      U.toast(`Dodano ${rows.length} ${U.plural(rows.length, "temat", "tematy", "tematów")} do harmonogramu (${ch.name}). ${added ? `Nowe w Banku: ${added}.` : ""}`);
      CT.go("studio/harmonogram");
    });
  };
  CT.actions["plan-topics"] = (el) => CT.forms.planTopics({ channelId: el.dataset.ch || "", stories: el.dataset.stories === "1", date: el.dataset.date || "" });
  /* Kolejność pytań jak przy planowaniu: najpierw kanał (ten sam filtr co w lewym pasku), potem grupa tematu.
     Grupę liczy CT.rules.topicGroup() z posta i newslettera, nic nie jest zapisywane. */
  const TB = "tematy";
  const TB_TABS = [["free", "Do wzięcia"], ["plan", "W planie"], ["fresh", "Niedawno użyte"], ["off", "Odłożone"], ["all", "Wszystkie"]];
  const TB_SORT = [["new", "Ostatnio dodane"], ["old", "Najdawniej używane"], ["recent", "Ostatnio używane"], ["az", "Alfabetycznie"]];
  const tb = () => (U.state.tb = U.state.tb || { open: "", all: {}, more: false, focus: "" });
  const tbExtra = () => ["brand", "priority", "status", "sort"].filter((k) => U.filterVal(TB, k)).length;
  CT.views["studio/tematy"] = () => {
    const f = (k) => U.filterVal(TB, k); const s = tb(); const cf = RL().channelFilter(); const bf = RL().brandFilter(); const days = C.topicRepeatDays;
    const tab = f("tab") || "free"; const ix = RL().topicIndex(); const dr = RL().topicDrafts();
    const uses = (t) => ix.get(t.id) || []; const drafts = (t) => dr.get(t.id) || [];
    /* Bez kanału liczy się użycie gdziekolwiek, po wybraniu kanału tylko użycie na nim. */
    const here = (t) => (cf ? uses(t).filter((u) => u.channelId === cf) : uses(t));
    const last = (t) => (here(t).find((u) => u.state !== "plan") || {}).date || ""; const next = (t) => here(t).filter((u) => u.state === "plan").map((u) => u.date).sort()[0] || "9999";
    const chs = R().list("channels", (c) => c.active !== false || c.id === cf).sort((a, b) => (a.order || 0) - (b.order || 0)); const chName = cf ? R().chName(cf) : "";

    const list = R().list("topics", (t) => (t.targets || ["social"]).includes("social") && (!bf || !t.brandId || t.brandId === bf) && (bf || !f("brand") || t.brandId === f("brand")) && (!f("status") || RL().topicStatus(t, uses(t)) === f("status"))
      && (!f("priority") || t.priority === f("priority")) && (!f("pillar") || t.pillarId === f("pillar")) && U.match(f("q"), t.title, t.description, t.hook, t.notes));
    const grp = new Map(list.map((t) => [t.id, RL().topicGroup(t, uses(t), drafts(t), cf || "")])); const inTab = (k) => (k === "all" ? list.slice() : list.filter((t) => grp.get(t.id) === k));

    /* --- kolejność --- */
    const PR = C.priorities.map(([k]) => k); const pr = (t) => { const i = PR.indexOf(t.priority); return i < 0 ? PR.length : i; }; const target = (t) => (cf && (t.channelIds || []).includes(cf) ? 0 : 1);
    const any = (t) => (here(t)[0] || {}).date || ""; const byNew = (a, b) => b.createdAt.localeCompare(a.createdAt); const az = (a, b) => a.title.localeCompare(b.title, "pl");
    const picked = { new: byNew, az, old: (a, b) => any(a).localeCompare(any(b)) || byNew(a, b), recent: (a, b) => any(b).localeCompare(any(a)) || byNew(a, b) }[f("sort")];

    /* --- wiersz --- */
    const useTag = (u) => { const ch = R().get("channels", u.channelId); return `<span class="${u.state}" title="${esc(U.useWhere(u))}">${U.platBadge(u.kind === "newsletter" ? "newsletter" : ch ? ch.platform : "")}<i class="tb-vh">${esc(U.useWhere(u))}: </i>${u.state === "plan" ? "w planie " : ""}${esc(D.fmtNear(u.date))}${u.state === "late" ? ", niepotwierdzony" : ""}</span>`; };
    const useCell = (t) => { const l = uses(t); const d = drafts(t).length; return l.slice(0, 3).map(useTag).join("") + (l.length > 3 ? `<span>i ${l.length - 3} wcześniej</span>` : "") + (d ? "<span class=\"plan\">w przygotowaniu, bez terminu</span>" : "") || "<span>jeszcze nie był użyty</span>"; };
    /* Post z samymi anulowanymi wersjami nie jest użyciem, ale powiązanie zostaje widoczne. */
    const idle = (t) => (t.postIds || []).filter((id) => { const p = R().get("posts", id); return p && p.topicId === t.id && !uses(t).some((u) => u.postId === id) && !drafts(t).some((x) => x.postId === id); });
    const detail = (t) => {
      const info = [["Opis", t.description], ["Pomysł / hook", t.hook], ["Cel", t.goal], ["Uwagi", t.notes], ["Przeznaczony na", (t.channelIds || []).map((id) => R().chName(id)).filter(Boolean).join(", ")]].filter((x) => x[1]);
      const where = [...uses(t).map((u) => `<li class="${u.state}"><a href="#/${esc(u.route)}" title="${esc(u.title)}">${esc(U.useWhere(u))}</a> <small>${esc(U.useWhen(u))}</small></li>`), ...drafts(t).map((x) => `<li><a href="#/${esc(x.route)}" title="${esc(x.title)}">${esc(x.kind === "newsletter" ? "Newsletter" : R().chName(x.channelId) || "Post bez kanału")}</a> <small>w przygotowaniu, bez terminu</small></li>`), ...idle(t).map((id) => `<li><a href="#/post/${id}">${esc(U.nameOf("posts", id, "title"))}</a> <small>anulowany</small></li>`)];
      const free = chs.filter((c) => (!t.brandId || c.brandId === t.brandId) && !uses(t).some((u) => u.channelId === c.id) && !drafts(t).some((x) => x.channelId === c.id));
      return `<div class="tb-det" id="tb-${t.id}"><div>${info.map(([k, v]) => `<h3>${k}</h3><p>${esc(v)}</p>`).join("") || `<p class="muted">Ten temat nie ma jeszcze opisu.</p>`}</div>
        <div>${where.length ? `<h3>Gdzie i kiedy</h3><ul>${where.join("")}</ul>` : ""}${free.length ? `<h3>${uses(t).length ? "Tu jeszcze nie był, utwórz post na" : "Utwórz post na"}</h3><div class="tb-new">${free.map((c) => `<button class="btn small" data-act="topic-post" data-id="${t.id}" data-ch="${c.id}">${U.platBadge(c.platform)}${esc(c.name)}</button>`).join("")}</div>` : ""}</div>
        <div class="tb-acts"><button class="btn small" data-act="topic-edit" data-id="${t.id}">Edytuj temat</button>${grp.get(t.id) === "off" ? "" : `<button class="btn small" data-act="tb-off" data-id="${t.id}">Odłóż na później</button>`}</div></div>`; };
    const row = (t) => { const on = s.open === t.id; const p = R().get("pillars", t.pillarId); const off = grp.get(t.id) === "off";
      const meta = [t.priority === "wysoki" ? "<em>Wysoki priorytet</em>" : "", esc(p ? p.name : "Bez filaru"), bf ? "" : esc(U.nameOf("brands", t.brandId)), tab === "all" || off || f("status") ? esc(U.label(C.topicStatuses, RL().topicStatus(t, uses(t)))) : ""].filter(Boolean).join(" · ");
      return `<li class="tb-r${on ? " on" : ""}" data-topic="${t.id}"><div class="tb-l"><button class="tb-t" data-act="tb-open" data-id="${t.id}" aria-expanded="${on}"${on ? ` aria-controls="tb-${t.id}"` : ""}${p && p.color ? ` style="--c:${esc(p.color)}"` : ""}><i></i><span><b>${esc(t.title)}</b><small>${meta}</small></span></button><div class="tb-u">${useCell(t)}</div>${off ? `<button class="btn small" data-act="tb-back" data-id="${t.id}">Przywróć</button>` : `<button class="btn small" data-act="topic-post" data-id="${t.id}" data-ch="${cf || ""}">${uses(t).length ? "Użyj ponownie" : "Utwórz post"}</button>`}</div>${on ? detail(t) : ""}</li>`; };
    const group = (key, title, note, l, max) => { if (!l.length) return ""; const full = s.all[key] || l.length <= max + 2;
      return `<section class="tb-g" data-tbg="${key}"><header><h2>${title} <span class="cnt">${l.length}</span></h2>${note ? `<small>${esc(note)}</small>` : ""}</header><ul>${(full ? l : l.slice(0, max)).map(row).join("")}</ul>${full ? "" : `<button class="btn small" data-act="tb-all" data-key="${key}" data-max="${max}">Pokaż pozostałe (${l.length - max})</button>`}</section>`; };

    /* --- treść zakładki --- */
    const L = inTab(tab); const flt = !!(f("q") || f("pillar") || tbExtra()); let body;
    if (!L.length) body = flt && list.length ? `<div class="emptybox"><p>Pasujące tematy są w innej zakładce.</p><button class="btn" data-act="tb-tab" data-key="all">Pokaż wszystkie pasujące (${list.length})</button></div>`
      : flt ? U.empty("Brak tematów dla tych filtrów.", `<button class="btn" data-act="tb-clear">Wyczyść filtry</button>`)
        : U.empty({ free: "Nie ma teraz tematów do wzięcia. Dodaj nowy albo sprawdź odłożone.", plan: "Żaden temat nie jest teraz w planie.", fresh: `Żaden temat nie był użyty w ostatnich ${days} dniach.`, off: "Nie ma odłożonych tematów.", all: "Bank jest jeszcze pusty." }[tab], tab === "free" || tab === "all" ? `<button class="btn primary" data-act="quick-topic">Dodaj temat</button>` : "");
    else if (tab === "free") body = group("old", "Dawno nie było", `${cf ? `Ostatnio na kanale ${chName}` : "Ostatnie użycie"} ponad ${days} dni temu${picked ? "" : ", najdawniejsze na górze"}`, L.filter(last).sort(picked || ((a, b) => last(a).localeCompare(last(b)))), 6)
      + group("never", cf ? "Jeszcze nie na tym kanale" : "Jeszcze nieużywane", picked ? "" : cf ? "Najpierw przeznaczone na ten kanał, potem według priorytetu" : "Wysoki priorytet na górze", L.filter((t) => !last(t)).sort(picked || ((a, b) => target(a) - target(b) || pr(a) - pr(b) || byNew(a, b))), 8);
    else if (tab === "plan") body = group("plan", "W planie", picked ? "" : "Od najbliższej publikacji, na końcu posty bez terminu", L.sort(picked || ((a, b) => next(a).localeCompare(next(b)))), 20);
    else if (tab === "fresh") body = group("fresh", "Niedawno użyte", `W ostatnich ${days} dniach. Przy ponownym użyciu na tym samym kanale zobaczysz ostrzeżenie`, L.sort(picked || ((a, b) => last(b).localeCompare(last(a)))), 20);
    else if (tab === "off") body = group("off", "Odłożone", "Nie ma ich w propozycjach, w każdej chwili możesz je przywrócić", L.sort(picked || az), 20);
    else body = group("all", "Wszystkie tematy", "", L.sort(picked || az), 15);

    const pill = (act, key, on, html) => `<button class="pill${on ? " on" : ""}" data-act="${act}" data-key="${key}" aria-pressed="${on}">${html}</button>`; const ex = tbExtra();
    return U.head("Bank tematów", "Wybierz kanał, a zobaczysz, co możesz na nim teraz opublikować.", `<button class="btn" data-act="plan-topics" data-ch="${cf || ""}">Zaplanuj kilka naraz</button><button class="btn primary" data-act="quick-topic">Dodaj temat</button>`)
      + `<div class="tb-q" role="group" aria-label="Kanał">${pill("tb-chan", "all", !cf, "Dowolny kanał")}${chs.map((c) => pill("tb-chan", c.id, cf === c.id, U.platBadge(c.platform) + esc(c.name))).join("")}</div>
      <div class="tb-f${s.more ? " more" : ""}">${U.filterSearch(TB, "Słowo z tematu lub opisu")}${U.filterSelect(TB, "pillar", "Filar", U.opt.pillars())}<button class="btn" data-act="tb-more" aria-expanded="${s.more}">${s.more ? "Mniej filtrów" : "Więcej filtrów"}${ex ? ` (${ex})` : ""}</button></div>
      ${s.more ? `<div class="tb-m">${bf ? "" : U.filterSelect(TB, "brand", "Marka", U.opt.brands())}${U.filterSelect(TB, "priority", "Priorytet", C.priorities)}${U.filterSelect(TB, "status", "Status", C.topicStatuses)}${U.filterSelect(TB, "sort", "Kolejność", TB_SORT, "Podpowiadana")}${flt ? `<button class="btn" data-act="tb-clear">Wyczyść filtry</button>` : ""}</div>` : ""}
      <div class="tb-q" role="group" aria-label="Pokaż">${TB_TABS.map(([k, l]) => pill("tb-tab", k, tab === k, `${l} <i>${inTab(k).length}</i>`)).join("")}</div>${body}`;
  };
  /* Po przerysowaniu: fokus zostaje na klikniętym elemencie, a wybrana pigułka jest widoczna w przewijanym rzędzie (telefon). */
  CT.afterRender["studio/tematy"] = () => {
    document.querySelectorAll("#view .tb-q").forEach((q) => { const p = q.querySelector(".on"); if (p && q.scrollWidth > q.clientWidth) q.scrollLeft = p.offsetLeft - q.offsetLeft - 40; });
    const s = tb(); if (!s.focus) return; const e = document.querySelector(s.focus); s.focus = ""; if (e) e.focus({ preventScroll: true });
  };
  const tbSet = (vals, focus) => { U.state.filters[TB] = Object.assign({}, U.state.filters[TB], vals); tb().focus = focus; CT.render(); };
  CT.actions["tb-tab"] = (el) => { tb().open = ""; tbSet({ tab: el.dataset.key }, `[data-act="tb-tab"][data-key="${el.dataset.key}"]`); };
  CT.actions["tb-chan"] = (el) => { const s = tb(); s.open = ""; s.all = {}; s.focus = `[data-act="tb-chan"][data-key="${el.dataset.key}"]`; U.state.channel = el.dataset.key; U.state.calNl = false; CT.render(); };
  CT.actions["tb-open"] = (el) => { const s = tb(); const id = el.dataset.id; s.open = s.open === id ? "" : id; s.focus = `[data-act="tb-open"][data-id="${id}"]`; CT.render(); };
  CT.actions["tb-all"] = (el) => { const s = tb(); const k = el.dataset.key; s.all[k] = true; s.focus = `[data-tbg="${k}"] .tb-r:nth-child(${Number(el.dataset.max) + 1}) .tb-t`; CT.render(); };
  CT.actions["tb-more"] = () => { const s = tb(); s.more = !s.more; s.focus = `[data-act="tb-more"]`; CT.render(); };
  CT.actions["tb-clear"] = () => tbSet({ q: "", pillar: "", brand: "", priority: "", status: "", sort: "" }, `[data-filter="tematy.q"]`);
  CT.actions["tb-off"] = (el) => { const id = el.dataset.id; const was = R().get("topics", id).status; tb().open = ""; R().update("topics", id, { status: "odlozony" });
    U.toast("Temat odłożony. Znajdziesz go w zakładce „Odłożone”.", { label: "Cofnij", fn: () => { if (R().get("topics", id)) R().update("topics", id, { status: was }); } }); };
  /* Przywrócony temat z powiązanym postem wraca jako „W planie”, resztę (np. „Wykorzystany”) wylicza topicStatus(). */
  CT.actions["tb-back"] = (el) => { const id = el.dataset.id; const linked = RL().topicUses(id).length || RL().topicDrafts().has(id); tb().open = ""; R().update("topics", id, { status: linked ? "w_planie" : "nowy" }); U.toast("Temat wrócił do Banku."); };
  CT.actions["topic-edit"] = (el) => CT.forms.topic(R().get("topics", el.dataset.id));
  CT.actions["topic-post"] = (el, e) => {
    e.stopPropagation();
    const t = R().get("topics", el.dataset.id);
    /* Ponowne użycie: bez starego opisu i bez kanałów, na których temat już był. Wybrany kanał (data-ch) ma pierwszeństwo. */
    const uses = RL().topicUses(t.id); const been = new Set(uses.map((u) => u.channelId));
    U.state.newPostPrefill = { title: t.title, brandId: t.brandId, pillarId: t.pillarId, goal: t.goal, concept: uses.length ? "" : [t.description, t.hook ? "Hook: " + t.hook : ""].filter(Boolean).join("\n\n"), topicId: t.id, channelIds: el.dataset.ch ? [el.dataset.ch] : (t.channelIds || []).filter((id) => !been.has(id)) };
    CT.go("post/new");
  };

  /* ================= KARTY POSTÓW ================= */
  CT.views["studio/posty"] = () => {
    const V = "posty"; const f = (k) => U.filterVal(V, k);
    const cf = RL().channelFilter(); const bf = RL().brandFilter();
    const posts = R().list("posts", (p) => (!bf || p.brandId === bf) && (!f("brand") || p.brandId === f("brand")) && (!f("pillar") || p.pillarId === f("pillar")) && U.match(f("q"), p.title, p.concept, p.goal))
      .map((p) => ({ p, vs: R().list("versions", (v) => v.postId === p.id && (!cf || v.channelId === cf)) }))
      .filter((x) => (!cf || x.vs.length) && (!f("status") || x.vs.some((v) => RL().displayStatus(v) === f("status"))) && (!f("stage") || x.vs.some((v) => RL().stage(v) === f("stage"))))
      .sort((a, b) => (b.p.updatedAt || "").localeCompare(a.p.updatedAt || ""));
    return U.head("Karty postów", "Wszystkie posty z ich wersjami kanałowymi. Kliknij wersję, żeby otworzyć kartę posta.", `<button class="btn primary" data-act="quick-post">Dodaj post</button>`)
      + `<div class="filters">${U.filterSearch(V)}${bf ? "" : U.filterSelect(V, "brand", "Marka", U.opt.brands())}${U.filterSelect(V, "pillar", "Filar", U.opt.pillars())}${U.filterSelect(V, "stage", "Etap", [["dodania", "Do dodania"], ["uzupelnienia", "Do uzupełnienia"], ["gotowe", "Gotowe do zaplanowania"], ["zaplanowane", "Zaplanowane"], ["opublikowane", "Opublikowane"]])}${U.filterSelect(V, "status", "Status wersji", C.statuses.filter((s) => RL().approval() || !["do_akceptacji", "poprawki", "zatwierdzony"].includes(s.id)).map((s) => [s.id, RL().statusMeta(s.id).label]))}</div>`
      + (posts.length ? `<div class="postcards">${posts.map(({ p, vs }) => `<article class="card postcard">
          <div class="cardhead"><a class="ptitle" href="#/post/${p.id}">${esc(p.title)}</a><span class="muted small">${esc(U.nameOf("brands", p.brandId))}${p.pillarId ? ", " + esc(U.nameOf("pillars", p.pillarId)) : ""}</span></div>
          ${p.goal ? `<p class="small">${esc(p.goal)}</p>` : ""}
          <div class="vrow">${vs.map((v) => `<a class="vpill" href="#/post/${p.id}?v=${v.id}">${U.mono(R().get("channels", v.channelId), "sm")}<span>${D.fmtDay(v.date)}${v.time ? " " + esc(v.time) : ""}</span>${U.badge(RL().displayStatus(v))}${(() => { const t = RL().todo(v); return t.length ? `<span class="todotag" title="Do uzupełnienia przed publikacją: ${esc(t.join(", "))}">Do uzupełnienia: ${t.length}</span>` : ""; })()}</a>`).join("") || `<span class="muted small">Brak wersji</span>`}</div>
        </article>`).join("")}</div>` : U.empty("Brak postów spełniających filtry.", `<button class="btn primary" data-act="quick-post">Dodaj post</button>`));
  };

  /* ================= ARCHIWUM ================= */
  CT.views["studio/archiwum"] = () => {
    const V = "archiwum"; const f = (k) => U.filterVal(V, k);
    const rows = R().list("versions", (v) => v.status === "opublikowany" && RL().inFilter(v)).map((v) => ({ v, p: R().get("posts", v.postId) || {} }))
      .filter(({ v, p }) => (!f("brand") || p.brandId === f("brand")) && (!f("pillar") || p.pillarId === f("pillar")) && (!f("from") || v.date >= f("from")) && (!f("to") || v.date <= f("to")) && U.match(f("q"), p.title, v.text, v.hashtags))
      .sort((a, b) => (b.v.publishedAt || "").localeCompare(a.v.publishedAt || ""));
    const an = (v) => R().list("analytics", (a) => a.versionId === v.id)[0];
    return U.head("Archiwum", "Potwierdzone publikacje. Archiwum korzysta z tych samych danych co karta posta: nie ma osobnej kopii.")
      + `<div class="filters">${U.filterSearch(V)}${RL().brandFilter() ? "" : U.filterSelect(V, "brand", "Marka", U.opt.brands())}${U.filterSelect(V, "pillar", "Filar", U.opt.pillars())}
        <label class="fsel"><span>Od</span><input type="date" data-filter="${V}.from" value="${esc(f("from"))}"></label><label class="fsel"><span>Do</span><input type="date" data-filter="${V}.to" value="${esc(f("to"))}"></label></div>`
      + (rows.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th></th><th>Temat</th><th>Kanał</th><th>Filar</th><th>Planowano</th><th>Potwierdzono</th><th>Wyniki</th><th>Link</th></tr></thead><tbody>
        ${rows.map(({ v, p }) => { const a = R().get("assets", (v.assetIds || [])[0]); const rec = an(v); const er = RL().engagement(rec);
          return `<tr class="click" data-route="post/${v.postId}?v=${v.id}"><td class="thcell">${a ? U.thumb(a) : ""}</td><td><b>${esc(p.title)}</b><br><small class="muted">${esc((v.text || "").slice(0, 90))}</small></td>
            <td>${U.chTag(R().get("channels", v.channelId))}</td><td>${esc(U.nameOf("pillars", p.pillarId))}</td><td>${D.fmtFull(v.date)}${v.time ? " " + esc(v.time) : ""}</td><td>${D.fmtTs(v.publishedAt)}</td>
            <td class="small">${rec ? `${rec.reach || !rec.impressions ? `Zasięg ${U.num(rec.reach)}` : `Wyświetlenia ${U.num(rec.impressions)}`}${er != null ? `, ER ${U.pct(er)}` : ""}` : `<span class="muted">brak danych</span>`}</td>
            <td>${v.publishedUrl ? `<a href="${esc(v.publishedUrl)}" target="_blank" rel="noopener" data-stop>Otwórz</a>` : "<span class='muted'>brak</span>"}</td></tr>`; }).join("")}
      </tbody></table></div>` : U.empty("Archiwum jest puste. Posty trafiają tu po kliknięciu OPUBLIKOWANO w karcie posta."));
  };

  /* ================= BIBLIOTEKA MATERIAŁÓW ================= */
  const ASSET_FIELDS = [
    { k: "name", label: "Nazwa", req: true, wide: true },
    { k: "brandId", label: "Marka", type: "select", options: () => U.opt.brands() },
    { k: "channelId", label: "Kanał", type: "select", options: () => U.opt.channels() },
    { k: "source", label: "Źródło", type: "select", options: C.assetSources, req: true },
    { k: "license", label: "Licencja i prawa użycia", ph: "np. Artlist, wygenerowane w Kling, zdjęcie własne" },
    { k: "description", label: "Opis", type: "textarea", wide: true, rows: 2 },
    { k: "tags", label: "Tagi", type: "tags", wide: true },
  ];
  CT.views["studio/biblioteka"] = () => {
    const V = "biblioteka"; const f = (k) => U.filterVal(V, k);
    const bf = RL().brandFilter();
    const items = R().list("assets", (a) => (!bf || !a.brandId || a.brandId === bf) && (!f("type") || a.type === f("type")) && (!f("brand") || a.brandId === f("brand")) && (!f("source") || a.source === f("source"))
      && U.match(f("q"), a.name, a.description, (a.tags || []).join(" "), a.license)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return U.head("Biblioteka materiałów", `Grafiki, zdjęcia, wideo i PDF używane w publikacjach. ${CT.remote && CT.remote.enabled() ? "Pliki są zapisane na Twoim koncie" : "Pliki są w pamięci tej przeglądarki"}, a kopia danych ich nie zawiera.`,
        `<label class="btn primary">Dodaj pliki<input type="file" multiple hidden accept="image/*,video/*,application/pdf" data-act-change="lib-upload"></label>`)
      + `<div class="filters">${U.filterSearch(V, "Nazwa, tag, opis…")}${U.filterSelect(V, "type", "Typ", [["image", "Grafika"], ["video", "Wideo"], ["pdf", "PDF"], ["inny", "Inne"]])}${bf ? "" : U.filterSelect(V, "brand", "Marka", U.opt.brands())}${U.filterSelect(V, "source", "Źródło", C.assetSources)}</div>`
      + (items.length ? `<div class="libgrid">${items.map((a) => { const used = R().assetUsage(a.id).length;
          return `<button class="libitem" data-act="asset-open" data-id="${a.id}"><span class="libth">${U.thumb(a)}</span><b>${esc(a.name)}</b>
            <small>${a.width ? `${a.width}×${a.height}, ` : ""}${esc(U.label(C.assetSources, a.source))}${used ? `, użyto: ${used}` : ""}</small></button>`; }).join("")}</div>`
        : U.empty("Biblioteka jest pusta.", `<label class="btn primary">Dodaj pliki<input type="file" multiple hidden accept="image/*,video/*,application/pdf" data-act-change="lib-upload"></label>`));
  };
  CT.actions["lib-upload"] = async (el) => { const cf = RL().channelFilter(); await U.uploadFiles(el.files, { brandId: RL().brandFilter() || "", channelId: cf || "" }); };
  CT.actions["asset-open"] = (el) => {
    const a = R().get("assets", el.dataset.id); if (!a) return;
    const used = R().assetUsage(a.id);
    U.openForm({ title: "Materiał", fields: ASSET_FIELDS, values: a,
      intro: `<span class="assetprev">${U.thumb(a)}</span>${esc(a.type)}${a.width ? `, ${a.width}×${a.height}${a.ratio ? ` (${esc(a.ratio)}, ${esc(a.orientation || "")})` : ""}` : ""}, ${(a.size / 1024 / 1024).toFixed(2)} MB${a.duration ? `, ${a.duration} s` : ""}. Dodano ${D.fmtTs(a.createdAt)}.`,
      extraHtml: `<h4 class="fsec">Gdzie użyto</h4>${used.length ? `<ul class="plain">${used.map((v) => `<li><a href="#/post/${v.postId}?v=${v.id}">${esc(R().postTitle(v))}</a>, ${esc(R().chName(v.channelId))}, ${D.fmtDay(v.date)}</li>`).join("")}</ul>` : `<p class="muted small">Materiał nie jest jeszcze użyty w żadnej wersji.</p>`}`,
      onSave: (vals) => { R().update("assets", a.id, vals); U.toast("Zapisano materiał."); },
      onDelete: () => { R().deleteAsset(a.id); U.toast(used.length ? `Usunięto materiał i odłączono go od ${used.length} wersji.` : "Usunięto materiał."); },
    });
  };

  /* ================= WIDEO CONTENT ================= */
  const VIDEO_COMMON_TOP = [
    { k: "title", label: "Tytuł pomysłu", req: true, wide: true },
    { k: "hook", label: "Hook", wide: true },
  ];
  const VIDEO_COMMON_BOTTOM = [
    { k: "brandId", label: "Marka", type: "select", options: () => U.opt.brands() },
    { k: "status", label: "Status", type: "select", options: () => U.opt.videoStatuses(), req: true },
    { k: "format", label: "Format", type: "select", options: C.postFormats.map((f) => [f, f]) },
    { k: "ratio", label: "Proporcje", type: "select", options: C.ratios.map((r) => [r, r]) },
    { k: "owner", label: "Odpowiedzialny", type: "select", options: () => U.opt.roles() },
    { k: "due", label: "Termin", type: "date" },
    { k: "channelIds", label: "Kanały", type: "multi", options: () => U.opt.channels() },
    { k: "assetIds", label: "Pliki (z biblioteki)", type: "multi", options: () => U.opt.assets() },
    { k: "postId", label: "Powiązany post", type: "select", options: () => U.opt.posts() },
    { k: "notes", label: "Uwagi", type: "textarea", wide: true, rows: 2 },
  ];
  const VIDEO_FIELDS = {
    inhouse: VIDEO_COMMON_TOP.concat([
      { k: "description", label: "Opis", type: "textarea", wide: true, rows: 2 }, { k: "goal", label: "Cel" },
      { k: "location", label: "Lokalizacja" }, { k: "people", label: "Osoby" }, { k: "props", label: "Rekwizyty" },
      { k: "shots", label: "Lista ujęć", type: "textarea", wide: true, rows: 3 }, { k: "script", label: "Scenariusz", type: "textarea", wide: true, rows: 4 },
    ], VIDEO_COMMON_BOTTOM),
    ai: VIDEO_COMMON_TOP.concat([
      { k: "tool", label: "Narzędzie", type: "select", options: C.videoTools.map((t) => [t, t]) },
      { k: "script", label: "Scenariusz", type: "textarea", wide: true, rows: 3 }, { k: "prompt", label: "Prompt", type: "textarea", wide: true, rows: 4 },
      { k: "refs", label: "Materiały referencyjne i pliki wejściowe", type: "textarea", wide: true, rows: 2 }, { k: "result", label: "Wynik (opis lub link)", wide: true },
    ], VIDEO_COMMON_BOTTOM),
  };
  CT.forms.video = (x, track) => {
    const tr = x ? x.track : track || "inhouse";
    U.openForm({ title: x ? `Edytuj: ${tr === "ai" ? "AI Video" : "In-house"}` : `Nowy pomysł wideo: ${tr === "ai" ? "AI Video" : "In-house"}`, fields: VIDEO_FIELDS[tr],
      values: x || { status: (R().settings().videoStatuses || [])[0], brandId: RL().brandFilter() || "", ratio: "9:16", format: "Reels", owner: "smm" },
      onSave: (vals) => { if (x) R().update("videos", x.id, vals); else R().add("videos", { ...vals, track: tr }, "vd"); U.toast("Zapisano."); },
      onDelete: x ? () => R().remove("videos", x.id) : null });
  };
  CT.views["wideo/produkcja"] = () => {
    const tr = U.state.videoTrack; const bf = RL().brandFilter();
    const statuses = R().settings().videoStatuses || C.defaultVideoStatuses;
    const col = (track, title) => {
      const items = R().list("videos", (x) => x.track === track && (!bf || !x.brandId || x.brandId === bf)).sort((a, b) => statuses.indexOf(a.status) - statuses.indexOf(b.status) || (a.due || "9").localeCompare(b.due || "9"));
      return `<section class="vcol"><div class="cardhead"><h2>${title} <span class="cnt">${items.length}</span></h2><button class="btn small" data-act="video-new" data-track="${track}">Dodaj</button></div>
        ${items.length ? items.map((x) => `<article class="card vcard">
          <div class="cardhead"><button class="linkbtn strong" data-act="video-edit" data-id="${x.id}">${esc(x.title)}</button><span class="tag">${esc(x.status)}</span></div>
          ${x.hook ? `<p class="small">${esc(x.hook)}</p>` : ""}
          <p class="muted small">${[track === "ai" && x.tool ? x.tool : "", x.format, x.ratio, x.due ? "termin " + D.fmtDay(x.due) : "", x.owner ? R().userLabel(x.owner) : ""].filter(Boolean).map(esc).join(", ")}</p>
          ${x.postId && R().get("posts", x.postId) ? `<p class="small">Post: <a href="#/post/${x.postId}">${esc(U.nameOf("posts", x.postId, "title"))}</a></p>` : ""}
          <div class="btnrow">
            <label class="fsel inline"><span>Status</span><select data-act-change="video-status" data-id="${x.id}">${statuses.map((s) => `<option ${s === x.status ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
            <button class="btn small ghost" data-act="video-real" data-id="${x.id}">Przenieś do realizacji</button>
            <button class="btn small ghost" data-act="video-post" data-id="${x.id}">${x.postId ? "Zmień post" : "Podepnij do posta"}</button>
            <button class="btn small ghost" data-act="video-cal" data-id="${x.id}">Dodaj do harmonogramu</button>
            <label class="btn small ghost">Zapisz gotowy materiał<input type="file" hidden accept="video/*,image/*" data-act-change="video-file" data-id="${x.id}"></label>
          </div></article>`).join("") : `<p class="muted small">Brak pomysłów.</p>`}</section>`;
    };
    const seg = (m, l) => `<button class="seg${tr === m ? " on" : ""}" data-act="video-track" data-mode="${m}">${l}</button>`;
    return U.head("Wideo", "Dwa tory produkcji: nagrania własne i wideo generowane przez AI. Nazwy narzędzi AI służą organizacji pracy: aplikacja nie łączy się z ich API.")
      + `<div class="toolbar"><div class="segs">${seg("both", "Oba tory")}${seg("inhouse", "In-house")}${seg("ai", "AI Video")}</div></div>`
      + `<div class="vcols ${tr}">${tr !== "ai" ? col("inhouse", "In-house") : ""}${tr !== "inhouse" ? col("ai", "AI Video") : ""}</div>`;
  };
  CT.actions["video-track"] = (el) => { U.state.videoTrack = el.dataset.mode; CT.render(); };
  CT.actions["video-new"] = (el) => CT.forms.video(null, el.dataset.track);
  CT.actions["video-edit"] = (el) => CT.forms.video(R().get("videos", el.dataset.id));
  CT.actions["video-status"] = (el) => R().update("videos", el.dataset.id, { status: el.value });
  CT.actions["video-real"] = (el) => { const st = R().settings().videoStatuses || []; const target = st.includes("W produkcji") ? "W produkcji" : st[Math.min(4, st.length - 1)]; R().update("videos", el.dataset.id, { status: target }); U.toast(`Status: ${target}.`); };
  CT.actions["video-post"] = (el) => {
    const x = R().get("videos", el.dataset.id);
    U.openForm({ title: "Podepnij do posta", fields: [{ k: "postId", label: "Post", type: "select", options: () => U.opt.posts(), req: true }, { k: "attach", label: "Dołącz pliki tego wideo do wszystkich wersji posta", type: "checkbox" }], values: { ...x, attach: false },
      onSave: (vals) => {
        R().update("videos", x.id, { postId: vals.postId });
        const vs = R().list("versions", (v) => v.postId === vals.postId);
        if (vals.attach && (x.assetIds || []).length && vs.length) vs.forEach((v) => R().saveVersion(v.id, { assetIds: Array.from(new Set((v.assetIds || []).concat(x.assetIds))) }));
        U.toast("Podpięto do posta.");
      } });
  };
  CT.actions["video-cal"] = (el) => {
    const x = R().get("videos", el.dataset.id);
    U.openForm({ title: "Dodaj do harmonogramu", intro: "Utworzymy post z tym wideo i wersjami na wybrane kanały.", saveLabel: "Utwórz post",
      fields: [{ k: "channelIds", label: "Kanały", type: "multi", options: () => U.opt.channels(true) }, { k: "date", label: "Data publikacji", type: "date", req: true }, { k: "time", label: "Godzina", type: "time" }],
      values: { channelIds: (x.channelIds || []).filter((id) => (R().get("channels", id) || {}).active !== false), date: x.due || D.today() },
      onSave: (vals) => {
        if (!vals.channelIds.length) { U.toast("Zaznacz co najmniej jeden kanał."); return false; }
        const brandId = x.brandId || (R().get("channels", vals.channelIds[0]) || {}).brandId || "";
        const { post, versions } = R().createPost({ title: x.title, brandId, goal: x.goal || "", concept: [x.hook, x.script].filter(Boolean).join("\n\n") },
          vals.channelIds.map((channelId) => ({ channelId, date: vals.date, time: vals.time || undefined, format: x.format || "Reels", assetIds: x.assetIds || [] })));
        R().update("videos", x.id, { postId: post.id });
        CT.go(`post/${post.id}?v=${versions[0].id}`);
      } });
  };
  CT.actions["video-file"] = async (el) => {
    const x = R().get("videos", el.dataset.id);
    const created = await U.uploadFiles(el.files, { brandId: x.brandId || "", source: x.track === "ai" ? "AI" : "in-house" });
    if (created.length) R().update("videos", x.id, { assetIds: (x.assetIds || []).concat(created.map((a) => a.id)) });
  };

})();
