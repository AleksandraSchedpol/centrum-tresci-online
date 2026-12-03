/* Widoki główne: Dashboard, Poranny briefing, Harmonogram, Podgląd feedu. */
(() => {
  const U = CT.ui, D = CT.dates, esc = U.esc;
  const R = () => CT.repo;
  const RL = () => CT.rules;

  /* ================= DASHBOARD ================= */
  /* Ekran startowy: jedno zdanie podsumowania, cztery liczby, krótka lista „do zrobienia teraz”, pasek tygodnia i najbliższe publikacje.
     Szczegóły (stare listy alertów, ostatnie zmiany) są niżej, w zwijanych sekcjach. */
  const TODO_PRIO = { late: 0, fixes: 1, ready: 2, approval: 3, issues: 4, task: 5, gap: 6 };
  const TODO_LABEL = { late: "Po terminie", fixes: "Poprawki", ready: "Do publikacji", approval: "Akceptacja", issues: "Uzupełnij", task: "Zadanie", gap: "Luka w rytmie" };
  const FEED_DOW = (d) => D.DOWS[(D.dow(d) + 6) % 7];
  /* Znaczniki gotowości posta: temat, treść, grafika. Stan liczy CT.rules.readiness (nic nie jest zapisywane). */
  const rdChips = (v) => { const r = RL().readiness(v); const k = (ok, l) => `<span class="rdk ${ok ? "ok" : "no"}">${ok ? "✓" : "○"} ${l}</span>`; return `<span class="rd">${k(true, "Temat")}${k(r.text, "Treść")}${k(r.gfx, "Grafika")}</span>`; };
  const daysLabel = (n) => (n === 0 ? "dziś" : n === 1 ? "jutro" : `za ${n} dni`);

  /* Lista rzeczy wymagających działania: jedna pozycja na wersję posta (najpilniejsza przyczyna), potem zadania i luki w rytmie. */
  function dashTodo(t, ws, we) {
    const role = R().role(); const items = [];
    const where = (v) => `${R().chName(v.channelId)}, ${D.fmtDay(v.date)}${v.time ? " " + v.time : ""}`;
    R().list("versions", (v) => RL().inFilter(v) && !RL().FINAL.includes(v.status)).forEach((v) => {
      const ds = RL().displayStatus(v); const done = ["zatwierdzony", "zaplanowany"].includes(v.status);
      let kind = null; let reason = "";
      if (v.date < t) { kind = "late"; reason = done ? `Opublikuj i potwierdź. ${where(v)}` : `Termin minął, status: ${RL().statusMeta(v.status).label}. ${where(v)}`; }
      else if (RL().approval() && v.status === "poprawki" && v.date <= we) { kind = "fixes"; reason = `Nanieś poprawki przełożonego. ${where(v)}`; }
      else if (done && v.date <= we) { kind = "ready"; reason = ds === "do_opublikowania" ? `Opublikuj i potwierdź. ${where(v)}` : `Gotowy do publikacji. ${where(v)}`; }
      else if (RL().approval() && v.status === "do_akceptacji") { kind = "approval"; reason = role === "przelozony" ? `Zatwierdź albo zgłoś poprawki. ${where(v)}` : `Czeka na akceptację. ${where(v)}`; }
      else if (v.date >= t && RL().issues(v).length && (v.date <= we || RL().readiness(v).level === "active")) {
        kind = "issues"; const miss = RL().issues(v).join(", "); reason = `${miss.charAt(0).toUpperCase()}${miss.slice(1)}. ${where(v)}, ${daysLabel(RL().readiness(v).days)}`;
      }
      if (kind) items.push({ kind, title: R().postTitle(v), reason, route: `post/${v.postId}?v=${v.id}`, date: v.date });
    });
    R().list("tasks", (k) => k.due && k.due <= t && !["zakonczone", "anulowane"].includes(k.status) && RL().brandMatch(k.brandId))
      .forEach((k) => items.push({ kind: "task", title: k.title, reason: `Termin ${D.fmtDay(k.due)}${k.due < t ? " (po terminie)" : ""}`, route: `workspace/zadania?task=${k.id}`, date: k.due }));
    /* Wydania newsletterów (tylko bez filtra kanału, tak jak wcześniej w alertach tygodnia). */
    if (!RL().channelFilter()) {
      R().list("newsletters", (n) => n.date && !["wyslany", "anulowany"].includes(n.status)).forEach((n) => {
        const l = R().get("nlLists", n.listId) || {}; const nm = `${l.short || l.name || "Newsletter"}: ${n.title}`; const route = `newsletter/plan?nl=${n.id}`;
        if (n.date < t) items.push({ kind: "late", label: "Newsletter", title: nm, reason: `Termin wysyłki minął (${D.fmtDay(n.date)}). Wyślij albo zmień datę`, route, date: n.date });
        else if (n.date <= we) {
          const ok = n.status === "gotowy";
          items.push({ kind: ok ? "ready" : "issues", label: "Newsletter", title: nm, reason: ok ? `Gotowy do wysyłki, ${D.fmtDay(n.date)}` : `Status: ${U.label(CT.config.nlStatuses, n.status)}, wysyłka ${D.fmtDay(n.date)}`, route, date: n.date });
        }
      });
    }
    const cf = RL().channelFilter(); let gaps = 0;
    R().list("channels", (c) => c.active !== false && (!cf || c.id === cf)).forEach((ch) => {
      const r = ch.rhythm || {};
      (r.feedDays || []).forEach((dw) => {
        const day = D.addDays(ws, (dw + 6) % 7); if (day < t || gaps >= 3) return;
        if (!R().list("versions", (v) => v.channelId === ch.id && v.date === day && v.status !== "anulowany" && RL().isFeed(v)).length) {
          gaps++; items.push({ kind: "gap", title: ch.name, reason: `Brak posta w ${D.DOW_ACC[dw]}, ${D.fmtDay(day)}`, route: "studio/harmonogram", date: day });
        }
      });
    });
    return items.sort((a, b) => TODO_PRIO[a.kind] - TODO_PRIO[b.kind] || (a.date || "").localeCompare(b.date || ""));
  }
  const todoRow = (it) => `<li><button class="todo todo-${it.kind}" data-route="${esc(it.route)}"><span class="todo-chip">${esc(it.label || TODO_LABEL[it.kind])}</span><span class="todo-t"><b>${esc(it.title)}</b><small>${esc(it.reason)}</small></span><span class="todo-go" aria-hidden="true">Otwórz →</span></button></li>`;

  CT.views["dashboard/start"] = () => {
    const t = D.today(); const ws = D.weekStart(t); const we = D.addDays(ws, 6);
    const cf = RL().channelFilter(); const role = R().role();
    const filterLabel = cf ? R().chName(cf) : "Wszystkie kanały";
    const inF = (v) => RL().inFilter(v);
    const live = R().list("versions", (v) => inF(v) && !RL().FINAL.includes(v.status));
    const todo = dashTodo(t, ws, we);

    /* Zdanie podsumowania liczone z danych. */
    const nLate = live.filter((v) => v.date < t).length;
    const nToday = live.filter((v) => v.date === t && ["zatwierdzony", "zaplanowany"].includes(v.status)).length;
    const nWait = live.filter((v) => v.status === "do_akceptacji").length;
    const nFix = live.filter((v) => v.status === "poprawki").length;
    const parts = [];
    if (nLate) parts.push(`${nLate} po terminie`);
    if (nToday) parts.push(`${nToday} do publikacji dziś`);
    if (nWait && RL().approval()) parts.push(role === "przelozony" ? `${nWait} czeka na Twoją decyzję` : `${nWait} do akceptacji`);
    if (nFix && RL().approval()) parts.push(`${nFix} do poprawy`);
    const summary = parts.length ? `Dziś: ${parts.join(", ")}.`
      : todo.length ? `Nic pilnego, ale na liście czeka jeszcze ${todo.length} ${U.plural(todo.length, "pozycja", "pozycje", "pozycji")}.` : "Wszystko na czas. Nic nie wymaga reakcji.";
    const hour = Number(D.nowTime().slice(0, 2)); const greet = hour >= 5 && hour < 18 ? "Dzień dobry" : "Dobry wieczór";
    const quick = [["post", "Dodaj post"], ["topic", "Temat"], ["video", "Wideo"], ["task", "Zadanie"], ["campaign", "Kampania"]]
      .map(([k, l], i) => `<button class="btn ${i ? "ghost small" : "primary"}" data-act="quick-${k}">${i ? "+ " : ""}${l}</button>`).join("");

    const top = todo.slice(0, 5); const more = todo.slice(5);
    const todoCard = `<section class="card"><div class="cardhead"><h2>Do zrobienia teraz <span class="cnt${todo.length ? " hot" : ""}">${todo.length}</span></h2></div>
      ${todo.length ? `<ul class="todolist">${top.map(todoRow).join("")}</ul>${more.length ? `<details class="todomore"><summary>Pokaż wszystkie (${todo.length})</summary><ul class="todolist">${more.map(todoRow).join("")}</ul></details>` : ""}`
        : `<p class="todoempty">Nic nie wymaga reakcji. Plan na ten tydzień jest pod kontrolą.</p>`}</section>`;

    /* Najlepszy post ostatnich 30 dni (z Analityki) i mix filarów. */
    const from30 = D.addDays(t, -29);
    const recs = R().list("versions", (v) => inF(v) && v.status === "opublikowany" && v.date >= from30 && v.date <= t)
      .map((v) => ({ v, r: R().list("analytics", (a) => a.versionId === v.id)[0] })).filter((x) => x.r && Number(x.r.reach) > 0).map((x) => ({ ...x, er: RL().engagement(x.r) })).sort((a, b) => b.er - a.er);
    const avgReach = recs.length ? recs.reduce((s, x) => s + Number(x.r.reach), 0) / recs.length : 0;
    const best = recs[0];
    const bestCard = CT.config.hideAnalytics ? "" : `<section class="card"><div class="cardhead"><h2>Najlepszy post (30 dni)</h2></div>${best ? (() => { const a = R().get("assets", (best.v.assetIds || [])[0]);
      return `<button class="bestpost" data-route="post/${best.v.postId}?v=${best.v.id}"><span class="bp-th">${a ? U.thumb(a) : esc((R().postTitle(best.v) || "?").charAt(0).toUpperCase())}</span><span class="bp-tx"><b>${esc(R().postTitle(best.v))}</b><small>${esc(R().chName(best.v.channelId))}, ${D.fmtDay(best.v.date)}</small><span class="bp-n"><i>${U.pct(best.er)}</i> zaangażowania, zasięg ${U.num(best.r.reach)}</span>${Number(best.r.reach) < avgReach * 0.5 ? `<small class="warntext">Mały zasięg: wynik może być przypadkowy.</small>` : ""}</span></button>
        <p class="small"><a href="#/performance/analityka">Zobacz Analitykę i objaśnienia →</a></p>`; })()
      : `<p class="muted small">Wpisz wyniki opublikowanych postów w Analityce, a tu pojawi się najlepszy z nich.</p><p class="small"><a href="#/performance/analityka">Przejdź do Analityki →</a></p>`}</section>`;
    const planned30 = R().list("versions", (v) => inF(v) && v.status !== "anulowany" && v.date >= from30 && v.date <= t);
    const mixCard = `<section class="card"><h2>Mix filarów (30 dni)</h2>${U.pillarMix ? U.pillarMix(planned30) : ""}</section>`;

    /* Pasek tygodnia: kto i kiedy publikuje, puste dni widoczne. */
    const chs = R().list("channels", (c) => c.active !== false && (!cf || c.id === cf));
    const days = Array.from({ length: 7 }, (_, i) => D.addDays(ws, i));
    const dayCell = (d) => {
      const vs = R().list("versions", (v) => inF(v) && v.date === d && v.status !== "anulowany").sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
      const gap = d >= t && chs.some((ch) => ((ch.rhythm || {}).feedDays || []).includes(D.dow(d)) && !vs.some((v) => v.channelId === ch.id && RL().isFeed(v)));
      const fill = vs.filter((v) => RL().readiness(v).gap).length;
      const mini = vs.slice(0, 3).map((v) => { const ch = R().get("channels", v.channelId) || {}; const a = R().get("assets", (v.assetIds || [])[0]);
        return `<span class="wkp" style="--c:${ch.color || "var(--wine)"}" title="${esc(R().postTitle(v))}: ${esc(R().chName(v.channelId))}, ${esc(RL().statusMeta(RL().displayStatus(v)).label)}"><span class="wkp-th">${a ? U.thumb(a) : esc((R().postTitle(v) || "?").charAt(0).toUpperCase())}</span>${U.dot(RL().displayStatus(v))}</span>`; }).join("");
      return `<button class="wkd${d === t ? " today" : ""}${d < t ? " past" : ""}${fill ? " fill" : ""}" data-act="dash-week" data-day="${d}" aria-label="${esc(FEED_DOW(d))} ${D.fmtDay(d)}: ${vs.length} ${U.plural(vs.length, "post", "posty", "postów")}${fill ? `, do uzupełnienia: ${fill}` : ""}"><span class="wkd-h"><small>${FEED_DOW(d)}</small><b>${Number(d.slice(8))}</b></span><span class="wkd-b">${mini}${vs.length > 3 ? `<span class="wkd-more">+${vs.length - 3}</span>` : ""}${!vs.length ? `<span class="wkd-empty">${gap ? "brak posta" : "–"}</span>` : ""}</span>${fill ? `<span class="gapnote">Do uzupełnienia: ${fill}</span>` : ""}${gap && vs.length ? `<span class="warnflag" title="Luka w rytmie kanału">!</span>` : ""}</button>`;
    };
    const weekCard = `<section class="card"><div class="cardhead"><h2>Ten tydzień</h2><span class="muted small">${D.fmtDay(ws)} – ${D.fmtFull(we)}. Kliknij dzień, żeby otworzyć Harmonogram.</span></div><div class="wkstrip">${days.map(dayCell).join("")}</div></section>`;

    /* Najbliższe publikacje: karty z miniaturą. */
    const next = live.filter((v) => v.date >= t && v.date <= D.addDays(t, 7)).sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || ""))).slice(0, 4);
    const nextCards = next.length ? `<div class="upcs">${next.map((v) => { const ch = R().get("channels", v.channelId) || {}; const a = R().get("assets", (v.assetIds || [])[0]); const ds = RL().displayStatus(v);
      return `<button class="upc${RL().readiness(v).gap ? " gap" : ""}" style="--c:${ch.color || "var(--wine)"}" data-route="post/${v.postId}?v=${v.id}"><span class="upc-th">${a ? U.thumb(a) : esc((R().postTitle(v) || "?").charAt(0).toUpperCase())}</span><span class="upc-d">${FEED_DOW(v.date)}, ${D.fmtDay(v.date)}${v.time ? " · " + esc(v.time) : ""}</span><b>${esc(R().postTitle(v))}</b><span class="upc-m">${U.mono(ch, "sm")}${U.badge(ds)}</span>${rdChips(v)}</button>`; }).join("")}</div>`
      : `<p class="muted small">Brak publikacji w najbliższych 7 dniach.</p>`;
    const nextCard = `<section class="card"><div class="cardhead"><h2>Najbliższe publikacje</h2><a class="small" href="#/studio/harmonogram">Cały Harmonogram →</a></div>${nextCards}</section>`;

    /* Czeka na realizację: temat jest w planie, brakuje treści lub grafiki. Podświetlenie rośnie, gdy termin wchodzi w okno przypomnień. */
    const awaiting = R().list("versions", (v) => inF(v) && RL().readiness(v).gap).sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
    const nHot = awaiting.filter((v) => RL().readiness(v).level === "active").length;
    const awaitRow = (v) => { const r = RL().readiness(v); const ch = R().get("channels", v.channelId) || {};
      return `<li><button class="await await-${r.level}" data-route="post/${v.postId}?v=${v.id}"><span class="await-d"><b>${Number(v.date.slice(8))}</b><small>${FEED_DOW(v.date)}</small></span><span class="await-t"><b>${esc(R().postTitle(v))}</b><small>${esc(ch.name || "")}, ${esc(daysLabel(r.days))}</small>${rdChips(v)}</span></button></li>`; };
    const awaitCard = `<section class="card awaitcard"><div class="cardhead"><h2>Czeka na realizację <span class="cnt${nHot ? " hot" : ""}">${awaiting.length}</span></h2></div>
      <p class="muted small">Temat jest w planie, ale brakuje treści lub grafiki. Od najbliższych terminów.</p>
      ${awaiting.length ? `<ul class="todolist">${awaiting.slice(0, 5).map(awaitRow).join("")}</ul>${awaiting.length > 5 ? `<details class="todomore"><summary>Pokaż wszystkie (${awaiting.length})</summary><ul class="todolist">${awaiting.slice(5).map(awaitRow).join("")}</ul></details>` : ""}`
        : `<p class="todoempty">Wszystkie zaplanowane posty mają treść i grafikę.</p>`}
      <p class="small muted awaitnote">Przypomnienie o uzupełnieniu: ${RL().remindDays()} dni przed publikacją. <a href="#/ustawienia/powiadomienia">Zmień w Ustawieniach</a></p></section>`;

    /* Od czego zacząć dzień: podpowiedzi planowania liczone z rytmu kanałów i okazji (maks. 3, brak = sekcja ukryta). */
    const sugg = RL().planSuggestions();
    const KIND = { urgent: "Pilne", week: "W tym tygodniu", event: "Okazja" };
    const startCard = sugg.length ? `<section class="card startcard"><div class="cardhead"><h2>Od czego zacząć dzień</h2><span class="muted small">Plan najpierw: treść i grafikę dołożysz później.</span></div>
      <div class="startlist">${sugg.map((s) => { const ch = R().get("channels", s.channelId) || {};
        return `<div class="startrow start-${s.level}"><span class="startk">${KIND[s.level]}</span><span class="startt"><b>${esc(s.title)}</b><small>${esc(s.sub)}</small></span><button class="btn ${s.level === "urgent" ? "primary" : "ghost"} small" data-act="plan-topics" data-ch="${esc(ch.id || "")}" data-stories="${s.stories ? 1 : 0}" data-date="${esc(s.date || "")}" title="Otwiera Harmonogram">Zaplanuj</button></div>`; }).join("")}</div></section>` : "";

    /* Szczegóły niżej, zwinięte. */
    const recent = R().list("versions", inF).flatMap((v) => (v.history || []).map((e) => ({ e, v }))).sort((a, b) => b.e.at.localeCompare(a.e.at)).slice(0, 8);
    const ym = t.slice(0, 7);
    const extras = `<details class="card dextra"><summary><h2>Ostatnie zmiany</h2></summary>${recent.length ? `<ul class="alist">${recent.map(({ e, v }) => `<li><button data-route="post/${v.postId}?v=${v.id}"><i class="dot task"></i><span><b>${esc(R().postTitle(v))}</b><small>${esc(e.desc)}, ${esc(e.user)}, ${D.fmtTs(e.at)}</small></span></button></li>`).join("")}</ul>` : `<p class="muted small">Brak zmian.</p>`}</details>
      <details class="card dextra"><summary><h2>Aktywność kanałów</h2></summary><p class="muted small">${D.monthLabel(ym)}</p>
        <table class="tbl compact"><thead><tr><th>Kanał</th><th>Plan</th><th>Opublikowane</th><th>Wymaga uwagi</th></tr></thead><tbody>
        ${chs.sort((a, b) => (a.order || 0) - (b.order || 0)).map((c) => { const vs = R().list("versions", (v) => v.channelId === c.id && v.date.startsWith(ym) && v.status !== "anulowany");
          return `<tr><td>${U.chTag(c)}</td><td>${vs.length}</td><td>${vs.filter((v) => v.status === "opublikowany").length}</td><td>${R().list("versions", (v) => v.channelId === c.id && RL().needsAttention(v)).length}</td></tr>`; }).join("")}
        </tbody></table></details>`;

    return `<section class="dash-hero">
        <h1 class="dash-title">${greet}</h1>
        <p class="dash-sum">${esc(summary)}</p>
        <p class="dash-meta">Tydzień ${D.fmtDay(ws)} – ${D.fmtFull(we)} <span class="sep"></span> Filtr: <b>${esc(filterLabel)}</b></p>
        <div class="quick">${quick}${R().settings().hideHowto ? `<button class="btn ghost small" data-act="howto-show">Jak to działa</button>` : ""}</div>
      </section>
      ${howto()}
      ${startCard}
      <div class="dash-mid">${dashTiles()}${workflowCard()}</div>
      <div class="dash2"><div>${todoCard}</div><div class="dash2-side">${mixCard}${bestCard}</div></div>
      ${weekCard}<div class="dash2"><div>${nextCard}</div><div class="dash2-side">${awaitCard}</div></div>${extras}`;
  };
  CT.actions["dash-week"] = (el) => { const s = U.state; s.calMode = "week"; s.calWeek = D.weekStart(el.dataset.day); s.calStatus = ""; CT.go("studio/harmonogram"); };

  /* Workflow: ile wersji kanałowych jest na którym etapie (wykres słupkowy). Liczone z danych, kliknięcie otwiera listę. */
  const WF = [
    ["dodania", "Do dodania", "sam temat: brak tekstu i grafiki", "var(--bad)"],
    ["uzupelnienia", "Do uzupełnienia", "jest część treści, brakuje tekstu, grafiki, filaru lub tytułu", "var(--warn)"],
    ["gotowe", "Gotowe do zaplanowania", "komplet, czeka na oznaczenie jako zaplanowane", "var(--ok)"],
    ["zaplanowane", "Zaplanowane", "czeka na publikację", "#2E7D74"],
    ["opublikowane", "Opublikowane w tym miesiącu", "potwierdzone publikacje", "var(--plum)"],
  ];
  function workflowCard() {
    const ym = D.today().slice(0, 7);
    const vs = R().list("versions", (v) => RL().inFilter(v));
    const n = {}; WF.forEach((w) => { n[w[0]] = 0; });
    let gapsInPlanned = 0;
    vs.forEach((v) => { const s = RL().stage(v); if (!s) return; if (s === "opublikowane" && !v.date.startsWith(ym)) return; n[s]++; if (s === "zaplanowane" && RL().todo(v).length) gapsInPlanned++; });
    const total = WF.reduce((a, w) => a + n[w[0]], 0); const max = Math.max(1, ...WF.map((w) => n[w[0]]));
    const work = n.dodania + n.uzupelnienia;
    const sum = !total ? "Brak wersji w obiegu." : work ? `${work} ${U.plural(work, "wersja wymaga", "wersje wymagają", "wersji wymaga")} pracy: ${n.dodania} do dodania, ${n.uzupelnienia} do uzupełnienia.` : "Wszystko w obiegu ma komplet treści.";
    return `<section class="card wfcard"><div class="cardhead"><h2>Workflow</h2><span class="muted small">Liczone w wersjach kanałowych, z filtrem kanału z panelu.</span></div>
      <p class="wfsum">${esc(sum)}</p>
      <div class="wfrows">${WF.map(([k, label, sub, color]) => `<button type="button" class="wfrow" data-act="dash-stage" data-stage="${k}" aria-label="${esc(label)}: ${n[k]}. Otwórz listę.">
        <span class="wfl"><b>${esc(label)}</b><small>${esc(k === "zaplanowane" && gapsInPlanned ? `${sub}, w tym z brakami: ${gapsInPlanned}` : sub)}</small></span>
        <span class="wfbar" aria-hidden="true"><i style="width:${Math.round((n[k] / max) * 100)}%;background:${color}${n[k] ? "" : ";display:none"}"></i></span><b class="wfn">${n[k]}</b></button>`).join("")}</div></section>`;
  }
  CT.actions["dash-stage"] = (el) => {
    const k = el.dataset.stage;
    if (k === "opublikowane") { CT.go("studio/archiwum"); return; }
    U.state.filters.posty = Object.assign({}, U.state.filters.posty, { stage: k }); CT.go("studio/posty");
  };

  function dashTiles() {
    const t = D.today(); const ws = D.weekStart(t); const we = D.addDays(ws, 6);
    const vs = R().list("versions", (v) => RL().inFilter(v) && v.status !== "anulowany");
    const late = vs.filter((v) => RL().isLate(v)).length;
    const ready = vs.filter((v) => ["zatwierdzony", "zaplanowany"].includes(v.status) && v.date >= t && v.date <= we).length;
    const wait = vs.filter((v) => v.status === "do_akceptacji").length;
    const gaps = vs.filter((v) => RL().readiness(v).gap).length;
    const pubIn = (a, b) => vs.filter((v) => v.status === "opublikowany" && v.date >= a && v.date <= b).length;
    const pw = pubIn(ws, we); const ppw = pubIn(D.addDays(ws, -7), D.addDays(ws, -1));
    return `<div class="ptiles dash">
      ${U.tile({ tone: "pink", key: "late", label: "Po terminie", value: late, sub: late ? "wymagają reakcji" : "wszystko na czas", chip: false })}
      ${U.tile({ tone: "sage", key: "ready", label: "Do publikacji", value: ready, sub: "w tym tygodniu", chip: false })}
      ${RL().approval() ? U.tile({ tone: "sand", key: "approvals", label: "Do akceptacji", value: wait, sub: R().role() === "przelozony" ? "czeka na Ciebie" : "u przełożonego", chip: false })
        : U.tile({ tone: "sand", key: "gaps", label: "Do uzupełnienia", value: gaps, sub: gaps ? "tematy bez treści lub grafiki" : "wszystko uzupełnione", chip: false })}
      ${U.tile({ tone: "lilac", key: "archive", label: "Opublikowane", value: pw, sub: U.delta(pw, ppw, "poprzedni tydzień"), chip: false })}
    </div>`;
  }

  CT.actions["quick-post"] = () => CT.go("post/new");
  CT.actions["quick-topic"] = () => CT.forms.topic();
  CT.actions["quick-video"] = () => CT.forms.video(null, "inhouse");
  CT.actions["quick-task"] = () => CT.forms.task();
  CT.actions["quick-campaign"] = () => CT.forms.campaign();

  /* ================= PORANNY BRIEFING ================= */
  function briefingData() {
    const t = D.today(); const t2 = D.addDays(t, 2);
    const vs = R().list("versions", (v) => RL().inFilter(v) && !RL().FINAL.includes(v.status));
    const line = (v) => `${R().postTitle(v)} (${R().chName(v.channelId)}, ${D.fmtDay(v.date)}${v.time ? " " + v.time : ""})`;
    return {
      today: vs.filter((v) => v.date === t),
      confirm: vs.filter((v) => ["do_opublikowania", "opozniony"].includes(RL().displayStatus(v))),
      late: vs.filter((v) => v.date < t),
      approvals: vs.filter((v) => v.status === "do_akceptacji"),
      fixes: vs.filter((v) => v.status === "poprawki"),
      tasks: R().list("tasks", (k) => k.due && k.due <= t && !["zakonczone", "anulowane"].includes(k.status)),
      next2: vs.filter((v) => v.date > t && v.date <= t2),
      line,
    };
  }
  const BRIEF_ALL = [["today", "Publikacje na dziś"], ["confirm", "Wymagają potwierdzenia publikacji"], ["late", "Opóźnione"], ["approvals", "Oczekują na akceptację"], ["fixes", "Poprawki do naniesienia"], ["tasks", "Zadania na dziś"], ["next2", "Publikacje na kolejne 2 dni"]];
  const briefSecs = () => BRIEF_ALL.filter(([k]) => RL().approval() || !["approvals", "fixes"].includes(k));
  CT.views["dashboard/briefing"] = () => {
    const B = briefingData(); const s = R().settings().briefing;
    const sec = ([k, label]) => {
      if (s.scope && s.scope[k] === false) return "";
      const items = B[k];
      const html = k === "tasks"
        ? U.listItems(items.map((x) => ({ status: null, title: x.title, sub: `Termin ${D.fmtDay(x.due)}`, route: `workspace/zadania?task=${x.id}` })), "Brak.")
        : U.listItems(items.map((v) => ({ status: RL().displayStatus(v), title: R().postTitle(v), sub: `${R().chName(v.channelId)}, ${D.fmtDay(v.date)}${v.time ? " " + v.time : ""}`, route: `post/${v.postId}?v=${v.id}` })), "Brak.");
      return `<section class="card"><h2>${esc(label)} <span class="cnt">${items.length}</span></h2>${html}</section>`;
    };
    return U.head("Poranny briefing", `${D.fmtFull(D.today())}. Podsumowanie dnia według ustawień briefingu.`, `<button class="btn" data-act="brief-copy">Kopiuj jako tekst</button>`)
      + `<div class="notice">Automatyczna wysyłka e-mail o ${esc(s.time || "8:15")} wymaga serwera i dostawcy poczty (Etap 3). Teraz briefing jest dostępny tutaj i można go skopiować.</div>`
      + `<div class="grid2">${briefSecs().map(sec).join("")}</div>`;
  };
  CT.actions["brief-copy"] = async () => {
    const B = briefingData();
    const txt = [`Poranny briefing: ${D.fmtFull(D.today())}`, ""].concat(briefSecs().flatMap(([k, label]) => {
      const items = B[k]; if (!items.length) return [];
      return [label + ":"].concat(items.map((x) => "- " + (k === "tasks" ? `${x.title} (termin ${D.fmtDay(x.due)})` : B.line(x))), [""]);
    })).join("\n");
    try { await navigator.clipboard.writeText(txt); U.toast("Skopiowano briefing."); } catch (e) { U.dialog(`<h2>Briefing</h2><textarea class="copybox" rows="16">${esc(txt)}</textarea>`); }
  };

  /* ================= HARMONOGRAM ================= */
  function vChip(v) {
    const p = R().get("posts", v.postId) || {}; const ch = R().get("channels", v.channelId) || {};
    const ds = RL().displayStatus(v); const w = RL().warnings(v);
    const a = R().get("assets", (v.assetIds || [])[0]);
    const locked = v.status === "opublikowany"; const rd = RL().readiness(v);
    return `<div class="vchip${ds === "anulowany" ? " cancelled" : ""}${rd.gap ? " gap-" + rd.level : ""}" role="button" tabindex="0" draggable="${!locked}" data-drag="version:${v.id}" data-route="post/${v.postId}?v=${v.id}" style="--c:${ch.color || "#7A2040"}" title="${esc(p.title)}">
      <span class="th">${a ? U.thumb(a) : esc((p.title || "?").charAt(0).toUpperCase())}</span>
      <span class="tx"><span class="t">${esc(p.title || "Bez tytułu")}</span>
      <span class="m">${U.dot(ds)}<span>${esc(ch.mono || "")} ${esc(U.platShort(ch))}</span>${v.time ? `<span>${esc(v.time)}</span>` : ""}<span>${esc(v.format)}</span>${w.length ? `<b class="warnflag" title="${esc(w.join(" "))}">!</b>` : ""}</span>${rd.gap ? `<span class="gapflag ${rd.level}" title="Brakuje: ${esc(rd.missing.join(" i "))}">${esc(rd.label)}</span>` : ""}</span>
    </div>`;
  }
  CT.ui.vChip = vChip;
  function calVersions() {
    const st = U.state;
    const ds = (v) => RL().displayStatus(v);
    const pass = (v) => !st.calStatus
      || (st.calStatus === "ready" ? ["zatwierdzony", "zaplanowany", "do_opublikowania"].includes(ds(v)) && v.date >= D.today()
      : st.calStatus === "late" ? RL().isLate(v) : ds(v) === st.calStatus);
    /* Anulowane zostają w historii i w danych. W kalendarzu są domyślnie ukryte, przełącznik pokazuje je przekreślone. */
    const showCancelled = st.calShowCancelled || st.calStatus === "anulowany";
    return R().list("versions", (v) => RL().inFilter(v) && pass(v) && (showCancelled || v.status !== "anulowany")
      && (!st.calBrand || (R().get("channels", v.channelId) || {}).brandId === st.calBrand));
  }
  /* Podsumowanie wybranego miesiąca: te same dane co kalendarz, bez osobnych liczników. */
  function monthSummary(ym) {
    const vs = R().list("versions", (v) => RL().inFilter(v) && v.status !== "anulowany" && v.date.startsWith(ym));
    const approved = vs.filter((v) => ["zatwierdzony", "zaplanowany", "opublikowany"].includes(v.status)).length;
    const review = vs.filter((v) => ["do_akceptacji", "poprawki"].includes(v.status)).length;
    const cell = (n, l) => `<div class="msum-c"><b>${n}</b><span>${esc(l)}</span></div>`;
    return `<section class="msum" aria-label="Podsumowanie miesiąca"><h2>${esc(D.monthLabel(ym))}</h2>
      <div class="msum-n">${cell(vs.length, U.plural(vs.length, "post w miesiącu", "posty w miesiącu", "postów w miesiącu"))}${cell(approved, RL().approval() ? "zatwierdzonych" : "zaplanowanych lub opublikowanych")}${RL().approval() ? cell(review, "do przeglądu") : ""}</div></section>`;
  }
  /* Karta „Jak to działa”: zwijana, stan zapamiętany w ustawieniach. */
  function howto() {
    if (R().settings().hideHowto) return "";
    const s = (n, t, d) => `<li><b>${n}</b><span><strong>${esc(t)}</strong>${esc(d)}</span></li>`;
    return `<section class="card howto"><div class="cardhead"><h2>Jak działa ta strona</h2><span class="howto-r"><span class="muted small">Wrócisz tu przyciskiem „Jak to działa”.</span><button class="btn small ghost" data-act="howto-hide">Ukryj</button></span></div>
      <ol>${s("1", "Planujesz. ", "Dodaj post albo przeciągnij temat z Banku tematów na dzień. Przeciągnięcie posta na inny dzień zmienia termin, a poprzednia i nowa data trafiają do historii.")}
      ${RL().approval() ? s("2", "Przełożony akceptuje. ", "Wysyłasz wersję do akceptacji, przełożony zatwierdza albo zgłasza poprawki. Zmiana treści zatwierdzonego posta cofa akceptację.") : s("2", "Uzupełniasz i planujesz. ", "Dodaj treść i grafikę, zaplanuj post w narzędziu platformy i oznacz go jako zaplanowany. Zmiana treści zaplanowanego posta cofa go do przygotowania.")}
      ${s("3", "Publikujesz i potwierdzasz. ", "Post publikujesz ręcznie w narzędziu platformy i klikasz OPUBLIKOWANO. Wersja trafia do Archiwum z datą potwierdzenia.")}</ol></section>`;
  }
  CT.actions["howto-hide"] = () => R().setSettings({ hideHowto: true });
  CT.actions["howto-show"] = () => R().setSettings({ hideHowto: false });
  CT.actions["cal-cancelled"] = (el) => { U.state.calShowCancelled = el.checked; CT.render(); };
  function topicsPanel() {
    const bf = RL().brandFilter();
    const ts = R().list("topics", (t) => (t.targets || ["social"]).includes("social") && t.status !== "wykorzystany" && (!bf || !t.brandId || t.brandId === bf))
      .sort((a, b) => ["wysoki", "sredni", "niski"].indexOf(a.priority) - ["wysoki", "sredni", "niski"].indexOf(b.priority));
    return `<aside class="card topics-panel"><h2>Bank tematów</h2><p class="muted small">Przeciągnij temat na dzień, żeby utworzyć post. Temat zostaje w banku z powiązaniem.</p>
      ${ts.length ? ts.map((t) => `<div class="topic" draggable="true" data-drag="topic:${t.id}" title="${esc(t.description || "")}"><span class="grip">⋮⋮</span><span><b>${esc(t.title)}</b><small>${esc(U.label(CT.config.topicStatuses, t.status))}${t.priority ? ", " + esc(U.label(CT.config.priorities, t.priority)) : ""}${(t.postIds || []).length ? `, postów: ${t.postIds.length}` : ""}</small></span></div>`).join("") : `<p class="muted small">Bank jest pusty.</p>`}
      <button class="btn ghost small" data-act="quick-topic">Dodaj temat</button></aside>`;
  }
  CT.views["studio/harmonogram"] = () => {
    const st = U.state; const t = D.today();
    if (!st.calMonth) st.calMonth = t.slice(0, 7);
    if (!st.calWeek) st.calWeek = D.weekStart(t);
    const vs = calVersions();
    const modeBtn = (m, l) => `<button class="seg${st.calMode === m ? " on" : ""}" data-act="cal-mode" data-mode="${m}">${l}</button>`;
    const period = st.calMode === "week" ? `${D.fmtDay(st.calWeek)} – ${D.fmtFull(D.addDays(st.calWeek, 6))}` : D.monthLabel(st.calMonth);
    const statusOpts = [["ready", "Gotowe do publikacji"], ["late", "Po terminie"]].concat(CT.config.statuses.filter((s) => RL().approval() || !["do_akceptacji", "poprawki", "zatwierdzony"].includes(s.id)).map((s) => [s.id, RL().statusMeta(s.id).label]));
    const pipe = st.calMode === "pipeline";
    const toolbar = `<div class="toolbar">
      <div class="segs">${modeBtn("month", "Miesiąc")}${modeBtn("week", "Tydzień")}${modeBtn("list", "Lista")}${modeBtn("pipeline", "Pipeline")}</div>
      ${pipe ? "" : `<div class="pager"><button class="icon" data-act="cal-prev" aria-label="Poprzedni okres">‹</button><b>${esc(period)}</b><button class="icon" data-act="cal-next" aria-label="Następny okres">›</button><button class="btn ghost small" data-act="cal-today">Dziś</button></div>`}
      <label class="fsel"><span>Status</span><select data-act-change="cal-status"><option value="">Wszystkie</option>${statusOpts.map(([v, l]) => `<option value="${v}" ${st.calStatus === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      ${RL().channelFilter() ? "" : `<label class="fsel"><span>Marka</span><select data-act-change="cal-brand"><option value="">Wszystkie</option>${U.opt.brands().map(([v, l]) => `<option value="${v}" ${st.calBrand === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`}
      ${pipe ? "" : `<label class="check togglecancel"><input type="checkbox" data-act-change="cal-cancelled" ${st.calShowCancelled || st.calStatus === "anulowany" ? "checked" : ""} ${st.calStatus === "anulowany" ? "disabled" : ""}> Pokaż anulowane</label>`}
    </div>`;
    let body;
    if (pipe) {
      body = pipelineHtml(vs);
    } else if (st.calMode === "list") {
      const anyMonth = ["ready", "late"].includes(st.calStatus);
      const rows = vs.filter((v) => anyMonth || v.date.startsWith(st.calMonth)).sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
      body = rows.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>Data</th><th>Godz.</th><th>Temat</th><th>Kanał</th><th>Format</th><th>Status</th><th>Uwagi</th></tr></thead><tbody>
        ${rows.map((v) => `<tr data-route="post/${v.postId}?v=${v.id}" class="click${v.status === "anulowany" ? " cancelled" : ""}${RL().readiness(v).gap ? " gaprow-" + RL().readiness(v).level : ""}"><td>${D.fmtDay(v.date)}</td><td>${esc(v.time || "")}</td><td><b>${esc(R().postTitle(v))}</b></td><td>${U.chTag(R().get("channels", v.channelId))}</td><td>${esc(v.format)}</td><td>${U.badge(RL().displayStatus(v))}</td><td class="small">${esc(RL().warnings(v).concat(RL().issues(v)).join(" "))}</td></tr>`).join("")}
        </tbody></table></div>` : U.empty("Brak postów w tym miesiącu.", `<button class="btn primary" data-act="quick-post">Dodaj post</button>`);
    } else {
      let start, end;
      if (st.calMode === "week") { start = st.calWeek; end = D.addDays(start, 6); }
      else { const ms = D.monthStart(st.calMonth); const me = D.monthEnd(st.calMonth); start = D.weekStart(ms); end = D.addDays(D.weekStart(me), 6); }
      const byDay = {};
      vs.forEach((v) => { (byDay[v.date] = byDay[v.date] || []).push(v); });
      const evs = {}; R().list("events").forEach((e) => { (evs[e.date] = evs[e.date] || []).push(e); });
      const nls = {}; if (!RL().channelFilter()) R().list("newsletters", (n) => n.date && n.status !== "anulowany").forEach((n) => { (nls[n.date] = nls[n.date] || []).push(n); });
      let cells = D.DOWS.map((d) => `<div class="dow">${d}</div>`).join("");
      for (let d = start; d <= end; d = D.addDays(d, 1)) {
        const dw = D.dow(d);
        const cls = ["day", dw === 0 || dw === 6 ? "wkend" : "", st.calMode === "month" && !d.startsWith(st.calMonth) ? "out" : "", d === t ? "today" : ""].join(" ");
        const items = (byDay[d] || []).sort((a, b) => (a.time || "99").localeCompare(b.time || "99")).map(vChip).join("");
        const ev = (evs[d] || []).map((e) => `<span class="evt" title="${esc(e.notes || "")}">${esc(e.title)}</span>`).join("")
          + (nls[d] || []).map((n) => { const l = R().get("nlLists", n.listId) || {}; return `<button class="nlchip" style="--c:${l.color || "#7A2040"}" data-act="nl-open" data-id="${n.id}" title="${esc(n.title)}">✉ ${esc(l.short || "NL")}: ${esc(n.title)}</button>`; }).join("");
        cells += `<div class="${cls}" data-drop="day:${d}"><div class="dtop"><span class="dnum">${Number(d.slice(8))}</span><button class="add" data-act="cal-add" data-date="${d}" aria-label="Dodaj post ${D.fmtDay(d)}">+</button></div>${ev}${items}</div>`;
      }
      body = `<div class="calwrap"><div class="cal ${st.calMode}">${cells}</div></div>
        <div class="legend">${["szkic", "w_przygotowaniu", ...(RL().approval() ? ["do_akceptacji", "poprawki", "zatwierdzony"] : []), "zaplanowany", "do_opublikowania", "opublikowany", "opozniony"].map((s) => `<span>${U.dot(s)}${esc(RL().statusMeta(s).label)}</span>`).join("")}<span><b class="warnflag">!</b>Niezgodne z rytmem kanału</span></div>`;
    }
    const helpBtn = R().settings().hideHowto ? `<button class="btn ghost" data-act="howto-show">Jak to działa</button>` : "";
    return U.head("Harmonogram", "Przeciągnij post na inny dzień, żeby zmienić termin. Każda zmiana trafia do historii z poprzednią i nową datą.", `${helpBtn}<button class="btn ghost" data-act="plan-topics">Zaplanuj tematy</button><button class="btn primary" data-act="quick-post">Dodaj post</button>`)
      + howto() + planTiles() + (pipe ? "" : monthSummary(st.calMode === "week" ? st.calWeek.slice(0, 7) : st.calMonth)) + toolbar + (pipe ? body : `<div class="cal-layout"><div>${body}</div>${topicsPanel()}</div>`);
  };

  /* Kafelki nad Harmonogramem: liczone z danych, klik ustawia widok i filtr. */
  function planTiles() {
    const st = U.state; const t = D.today(); const ws = D.weekStart(t); const we = D.addDays(ws, 6);
    const ym = t.slice(0, 7); const pym = D.addMonths(ym, -1);
    const vs = R().list("versions", (v) => RL().inFilter(v) && v.status !== "anulowany");
    const active = vs.filter((v) => v.status !== "opublikowany");
    const late = active.filter((v) => RL().isLate(v)).length;
    const inWeek = (v, a, b) => v.date >= a && v.date <= b;
    const week = vs.filter((v) => inWeek(v, ws, we)).length; const pweek = vs.filter((v) => inWeek(v, D.addDays(ws, -7), D.addDays(ws, -1))).length;
    const ready = active.filter((v) => ["zatwierdzony", "zaplanowany"].includes(v.status) && v.date >= t).length;
    const pub = vs.filter((v) => v.status === "opublikowany" && v.date.startsWith(ym)).length;
    const ppub = vs.filter((v) => v.status === "opublikowany" && v.date.startsWith(pym)).length;
    return `<div class="ptiles">
      ${U.tile({ tone: "pink", key: "pipeline", label: "W toku", value: active.length, sub: late ? `w tym po terminie: ${late}` : "wszystkie nieopublikowane", on: st.calMode === "pipeline" })}
      ${U.tile({ tone: "sage", key: "week", label: "W tym tygodniu", value: week, sub: U.delta(week, pweek, "poprzedni tydzień"), on: st.calMode === "week" && st.calWeek === ws && !st.calStatus })}
      ${U.tile({ tone: "sand", key: "ready", label: "Gotowe do publikacji", value: ready, sub: RL().approval() ? "zatwierdzone i zaplanowane" : "zaplanowane", on: st.calStatus === "ready" })}
      ${U.tile({ tone: "lilac", key: "published", label: "Opublikowane w miesiącu", value: pub, sub: U.delta(pub, ppub, "poprzedni miesiąc"), on: st.calStatus === "opublikowany" })}
    </div>`;
  }

  /* Pipeline: kolumny według zapisanego statusu. Przeciągnięcie wykonuje ten sam krok procesu co przycisk w karcie posta. */
  const STAGES_FULL = ["szkic", "w_przygotowaniu", "do_akceptacji", "poprawki", "zatwierdzony", "zaplanowany", "opublikowany"];
  /* Praca solo: bez kolumn akceptacji. Starsze posty w akceptacji lub zatwierdzone trafiają do najbliższej kolumny (przygotowanie / zaplanowany). */
  const STAGES_SOLO = { szkic: ["szkic"], w_przygotowaniu: ["w_przygotowaniu", "do_akceptacji", "poprawki"], zaplanowany: ["zatwierdzony", "zaplanowany"], opublikowany: ["opublikowany"] };
  const stageMap = () => (RL().approval() ? Object.fromEntries(STAGES_FULL.map((s) => [s, [s]])) : STAGES_SOLO);
  function pCard(v) {
    const ch = R().get("channels", v.channelId) || {}; const ds = RL().displayStatus(v);
    const a = R().get("assets", (v.assetIds || [])[0]); const late = RL().isLate(v);
    return `<div class="pcard" role="button" tabindex="0" draggable="${v.status !== "opublikowany"}" data-drag="version:${v.id}" data-route="post/${v.postId}?v=${v.id}" style="--c:${ch.color || "#7A2040"}">
      ${a ? `<span class="th">${U.thumb(a)}</span>` : ""}
      <span class="tx"><b>${esc(R().postTitle(v))}</b><small><i class="cd" style="background:${ch.color || "#7A2040"}"></i>${esc(ch.name || "")}</small>
      <small>${D.fmtDay(v.date)}${v.time ? " " + esc(v.time) : ""}, ${esc(v.format)}</small>
      ${ds !== v.status || late ? `<span class="pflag">${U.badge(late && ds === v.status ? "opozniony" : ds)}</span>` : ""}</span></div>`;
  }
  function pipelineHtml(vs) {
    const ym = U.state.calMonth;
    const list = vs.filter((v) => v.status !== "anulowany" && (v.status !== "opublikowany" || v.date.startsWith(ym)));
    const role = R().role();
    return `<p class="muted small">Przeciągnij kartę do kolejnej kolumny: wykona się ten sam krok co w karcie posta (${RL().approval() ? "wysłanie do akceptacji, zatwierdzenie, publikacja" : "oznaczenie jako zaplanowany, publikacja"}). ${!RL().approval() ? "" : role === "przelozony" ? "Jako Przełożony zatwierdzasz i zgłaszasz poprawki." : "Zatwierdzanie i poprawki wykonuje Przełożony."} Kolumna Opublikowany pokazuje bieżący miesiąc.</p>
      <div class="pipe">${Object.entries(stageMap()).map(([s, sts]) => { const items = list.filter((v) => sts.includes(v.status)).sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
        return `<section class="pcol" data-drop="stage:${s}"><h3>${U.dot(s)}${esc(RL().statusMeta(s).label)}<span class="cnt">${items.length}</span></h3>${items.map(pCard).join("") || `<p class="muted small pempty">Brak</p>`}</section>`; }).join("")}</div>`;
  }
  CT.dropHandlers = CT.dropHandlers || {};
  CT.dropHandlers.stage = (kind, id, stage) => {
    if (kind !== "version") return;
    const v = R().get("versions", id); if (!v || v.status === stage) return;
    const role = R().role(); const st = v.status; const no = (m) => U.toast(m);
    const working = ["szkic", "w_przygotowaniu", "poprawki"];
    if (!RL().approval()) {
      /* Praca solo: przygotowanie → zaplanowany → opublikowany, bez kroków akceptacji. */
      if (st === "opublikowany") return no("Opublikowany post zmienisz w karcie posta.");
      if (stage === "szkic" || stage === "w_przygotowaniu") { R().setStatus(id, stage, "Zmiana etapu pracy (pipeline)"); return; }
      if (stage === "zaplanowany") {
        if ((!v.text || !v.text.trim()) && !(v.assetIds || []).length) return no("Dodaj tekst lub materiał przed oznaczeniem jako zaplanowany.");
        R().schedule(id); return no("Oznaczono jako zaplanowany.");
      }
      if (stage === "opublikowany") return CT.actions["ver-publish"]({ dataset: { id } });
      return;
    }
    if (["szkic", "w_przygotowaniu", "do_akceptacji", "zaplanowany", "opublikowany"].includes(stage) && role !== "smm") return no("Ten krok wykonuje Social Media Manager. Przełącz rolę w panelu kanałów.");
    if (["poprawki", "zatwierdzony"].includes(stage) && role !== "przelozony") return no("Zatwierdza i zgłasza poprawki Przełożony. Przełącz rolę w panelu kanałów, żeby to przetestować.");
    if (stage === "szkic" || stage === "w_przygotowaniu") {
      if (!working.includes(st)) return no("Ten post jest już w akceptacji lub zatwierdzony. Zmień go w karcie posta: edycja treści cofnie akceptację.");
      R().setStatus(id, stage, "Zmiana etapu pracy (pipeline)"); return;
    }
    if (stage === "do_akceptacji") {
      if (!working.includes(st)) return no("Do akceptacji wysyłasz szkic, post w przygotowaniu albo po poprawkach.");
      if ((!v.text || !v.text.trim()) && !(v.assetIds || []).length) return no("Dodaj tekst lub materiał przed wysłaniem do akceptacji.");
      R().sendForApproval(id); return no("Wysłano do akceptacji.");
    }
    if (stage === "poprawki") { if (st !== "do_akceptacji") return no("Poprawki zgłasza się do posta w akceptacji."); return CT.actions["ver-changes"]({ dataset: { id } }); }
    if (stage === "zatwierdzony") { if (st !== "do_akceptacji") return no("Zatwierdzić można post wysłany do akceptacji."); R().approve(id); return no("Zatwierdzono."); }
    if (stage === "zaplanowany") { if (st !== "zatwierdzony") return no("Jako zaplanowany oznaczasz post zatwierdzony."); R().setStatus(id, "zaplanowany", "Oznaczono jako zaplanowany w narzędziu platformy"); return no("Oznaczono jako zaplanowany."); }
    if (stage === "opublikowany") return CT.actions["ver-publish"]({ dataset: { id } });
  };

  CT.actions["tile"] = (el) => {
    const s = U.state; const k = el.dataset.k; const t = D.today();
    if (k === "pipeline") { s.calMode = "pipeline"; s.calStatus = ""; }
    else if (k === "week") { s.calMode = "week"; s.calWeek = D.weekStart(t); s.calStatus = ""; }
    else if (k === "ready") { s.calMode = "list"; s.calStatus = "ready"; }
    else if (k === "published") { s.calMode = "list"; s.calMonth = t.slice(0, 7); s.calStatus = "opublikowany"; }
    else if (k === "late") { s.calMode = "list"; s.calStatus = "late"; }
    else if (k === "approvals") { CT.go("workspace/akceptacje"); return; }
    else if (k === "archive") { CT.go("studio/archiwum"); return; }
    CT.go("studio/harmonogram");
  };
  CT.actions["cal-mode"] = (el) => { U.state.calMode = el.dataset.mode; CT.render(); };
  CT.actions["cal-prev"] = () => { const s = U.state; if (s.calMode === "week") s.calWeek = D.addDays(s.calWeek, -7); else s.calMonth = D.addMonths(s.calMonth, -1); CT.render(); };
  CT.actions["cal-next"] = () => { const s = U.state; if (s.calMode === "week") s.calWeek = D.addDays(s.calWeek, 7); else s.calMonth = D.addMonths(s.calMonth, 1); CT.render(); };
  CT.actions["cal-today"] = () => { const s = U.state; s.calMonth = D.today().slice(0, 7); s.calWeek = D.weekStart(D.today()); CT.render(); };
  CT.actions["cal-status"] = (el) => { U.state.calStatus = el.value; CT.render(); };
  CT.actions["cal-brand"] = (el) => { U.state.calBrand = el.value; CT.render(); };
  CT.actions["cal-add"] = (el) => { U.state.newPostDate = el.dataset.date; CT.go("post/new"); };

  /* Upuszczenie na dzień: zmiana terminu posta albo utworzenie posta z tematu. */
  CT.dropHandlers = CT.dropHandlers || {};
  CT.dropHandlers.day = (kind, id, day) => {
    if (kind === "version") {
      const v = R().get("versions", id); if (!v || v.date === day) return;
      if (v.status === "opublikowany") { U.toast("Opublikowanego posta nie można przenieść."); return; }
      R().moveVersion(id, day);
      const w = RL().warnings(R().get("versions", id));
      U.toast(`Przeniesiono na ${D.fmtDay(day)}.${w.length ? " Uwaga: " + w[0] : ""}`);
    } else if (kind === "topic") {
      const tp = R().get("topics", id); if (!tp) return;
      const cf = RL().channelFilter();
      const active = R().list("channels", (c) => c.active !== false);
      const chId = cf || (tp.channelIds || []).find((x) => active.some((c) => c.id === x)) || (active[0] && active[0].id);
      if (!chId) { U.toast("Najpierw dodaj aktywny kanał w Ustawieniach."); return; }
      const ch = R().get("channels", chId);
      const { post } = R().createPost({ title: tp.title, brandId: tp.brandId || ch.brandId, pillarId: tp.pillarId, goal: tp.goal, concept: [tp.description, tp.hook].filter(Boolean).join("\n\nHook: "), topicId: tp.id }, [{ channelId: chId, date: day }]);
      U.toast(`Utworzono post „${post.title}” na ${D.fmtDay(day)} (${ch.name}).`);
    }
  };

  /* ================= PODGLĄD FEEDU ================= */
  CT.views["studio/feed"] = () => {
    const chs = R().list("channels", (c) => c.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
    const cf = RL().channelFilter();
    let chId = cf || U.state.feedChannel || (chs[0] && chs[0].id);
    const ch = R().get("channels", chId);
    if (!ch) return U.head("Podgląd feedu") + U.empty("Brak aktywnych kanałów.");
    const picker = cf ? "" : `<div class="segs wrap">${chs.map((c) => `<button class="seg${c.id === chId ? " on" : ""}" data-act="feed-ch" data-id="${c.id}">${esc(c.name)}</button>`).join("")}</div>`;
    const vs = R().list("versions", (v) => v.channelId === chId && v.status !== "anulowany");
    const published = vs.filter((v) => v.status === "opublikowany").sort((a, b) => ((b.publishedAt || b.date) + "").localeCompare((a.publishedAt || a.date) + ""));
    const byDateDesc = (a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || ""));
    const future = vs.filter((v) => v.status !== "opublikowany").sort((a, b) => (a.feedRank != null && b.feedRank != null ? a.feedRank - b.feedRank : byDateDesc(a, b)));
    let body;
    if (ch.platform === "instagram") {
      const dateOrder = future.slice().sort(byDateDesc).map((v) => v.id).join();
      const mismatch = future.length > 1 && dateOrder !== future.map((v) => v.id).join();
      const tile = (v, locked) => {
        const a = R().get("assets", (v.assetIds || [])[0]);
        return `<div class="gtile${locked ? " locked" : ""}" ${locked ? "" : `draggable="true" data-drag="feed:${v.id}" data-drop="feed:${v.id}"`} data-route="post/${v.postId}?v=${v.id}" title="${esc(R().postTitle(v))}">
          ${a ? U.thumb(a) : `<span class="gph">${esc(R().postTitle(v))}</span>`}
          <span class="gmeta">${U.dot(RL().displayStatus(v))}${D.fmtDay(v.date)}</span></div>`;
      };
      body = (mismatch ? `<div class="notice warn">Kolejność w siatce różni się od kolejności dat. Na Instagramie o kolejności decyduje data publikacji. <button class="btn small" data-act="feed-fix" data-id="${chId}">Dopasuj daty do kolejności</button></div>` : "")
        + `<p class="muted small">Przeciągnij przyszłe posty, żeby zmienić kolejność. Opublikowanych nie można przesuwać.</p>
        <div class="igwrap"><div class="ighead">${U.mono(ch, "lg")}<div><b>${esc(ch.name)}</b><small>${vs.length} postów w planie i archiwum</small></div></div>
        <div class="iggrid">${future.map((v) => tile(v, false)).join("")}${published.map((v) => tile(v, true)).join("")}</div>
        ${vs.length ? "" : U.empty("Brak postów na tym kanale.")}</div>`;
    } else {
      const items = future.concat(published).slice(0, 20);
      body = items.length ? `<div class="stream">${items.map((v) => `<div class="streamitem" data-route="post/${v.postId}?v=${v.id}"><div class="streammeta">${U.badge(RL().displayStatus(v))}<span class="muted small">${D.fmtDay(v.date)}${v.time ? " " + v.time : ""}</span></div>${U.preview(v, R().get("posts", v.postId), ch, "mobile")}</div>`).join("")}</div>`
        : U.empty("Brak postów na tym kanale.");
    }
    return U.head("Podgląd feedu", `Poglądowy układ profilu ${esc(ch.name)}. Wygląd w aplikacji platformy może się różnić.`) + picker + body;
  };
  CT.actions["feed-ch"] = (el) => { U.state.feedChannel = el.dataset.id; CT.render(); };
  CT.actions["feed-fix"] = (el) => {
    const vs = R().list("versions", (v) => v.channelId === el.dataset.id && !RL().FINAL.includes(v.status));
    const byDateDesc = (a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || ""));
    const order = vs.sort((a, b) => (a.feedRank != null && b.feedRank != null ? a.feedRank - b.feedRank : byDateDesc(a, b))).map((v) => v.id);
    U.confirm("Zmienić daty publikacji tak, żeby odpowiadały kolejności w siatce? Zmiany trafią do historii.", "Dopasuj daty", () => { R().applyFeedOrderToDates(order); U.toast("Daty dopasowane do kolejności w feedzie."); });
  };
  CT.dropHandlers.feed = (kind, id, targetId) => {
    if (kind !== "feed" || id === targetId) return;
    const src = R().get("versions", id); if (!src) return;
    const byDateDesc = (a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || ""));
    const ids = R().list("versions", (v) => v.channelId === src.channelId && !RL().FINAL.includes(v.status))
      .sort((a, b) => (a.feedRank != null && b.feedRank != null ? a.feedRank - b.feedRank : byDateDesc(a, b))).map((v) => v.id);
    const from = ids.indexOf(id); ids.splice(from, 1);
    const to = ids.indexOf(targetId); ids.splice(to, 0, id);
    R().setFeedOrder(ids, id);
  };
})();
