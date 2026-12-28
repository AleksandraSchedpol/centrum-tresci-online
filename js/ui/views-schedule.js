/* Harmonogram (studio/harmonogram): Miesiąc i Tydzień; pod „Więcej”: Tydzień według kanałów, Lista i Pipeline.
   Kolor karty oznacza platformę. Jedna karta = jedna publikacja (wersja kanałowa albo newsletter), liczona jak w CT.rules.publications.
   Filtr kanału jest wspólny z lewym paskiem (U.state.channel); Newsletter nie jest kanałem, więc ma osobny stan U.state.calNl.
   Telefon (do 860 px) to ten sam HTML ułożony w CSS: Tydzień jako lista dni, Miesiąc jako siatka kwadracików z postami wybranego dnia (U.state.calDay).
   Kliknięcie karty otwiera podgląd nad kalendarzem. Zmiana daty tylko przez CT.repo.moveVersion (historia z obiema datami).
   Pipeline i jego zasady są w views-core.js (U.pipelineHtml, CT.dropHandlers.stage). */
(() => {
  const U = CT.ui; const D = CT.dates; const esc = U.esc; const R = () => CT.repo; const RL = () => CT.rules;
  const S = () => U.state;
  const chOf = (v) => R().get("channels", v.channelId) || {};
  const dowShort = (d) => D.DOWS[(D.dow(d) + 6) % 7];
  const locked = (v) => ["opublikowany"].includes(v.status);
  const phone = () => innerWidth <= 860;

  /* Miękkie łączniki w długich słowach: przeglądarki na Windows nie dzielą polskich wyrazów, a kolumna dnia jest wąska. */
  const SYL = /([aeiouyąęó])((?:cz|sz|rz|ch|dz|dź|dż|st|[bcćdfghjklłmnńprsśtwzźż])[aeiouyąęó])/gi;
  const soft = (s) => String(s || "").replace(/[a-ząćęłńóśźż]{9,}/gi, (w) => w.replace(SYL, (m, a, b, i) => (i < 2 || i + m.length > w.length - 1 ? m : `${a}\u00AD${b}`)));

  const periodLabel = (a, b) => { const [ma, mb] = [a.slice(0, 7), b.slice(0, 7)]; return ma === mb ? `${Number(a.slice(8))}–${D.fmtDay(b)}` : `${D.fmtDay(a)} – ${D.fmtDay(b)}`; };
  function stateLabel(v) {
    const s = RL().planState(v); const m = RL().readiness(v);
    if (s === "late") return "Po terminie";
    if (s === "miss") return m.text && m.gfx ? RL().statusMeta(v.status).label : `Brak ${[m.text ? "" : "opisu", m.gfx ? "" : "grafiki"].filter(Boolean).join(" i ")}`;
    if (s === "ok" && ["szkic", "w_przygotowaniu"].includes(v.status)) return "Do zaplanowania";
    return RL().statusMeta(RL().displayStatus(v)).label;
  }
  const nlLabel = (n) => ({ pub: "Wysłany", late: "Po terminie", ok: "Gotowy" }[RL().nlState(n)] || U.label(CT.config.nlStatuses, n.status === "pomysl" ? "w_przygotowaniu" : n.status));

  /* Kanał w skrócie. Gdy na platformie jest kilka profili, nazwa dostaje markę, a w Miesiącu mały znacznik (np. „360”). */
  const PF = (p) => (CT.config.platforms[p] || {}).label || "";
  const twins = (c) => R().list("channels", (x) => x.platform === c.platform).sort((a, b) => (a.order || 0) - (b.order || 0));
  const brandOf = (c) => (R().get("brands", c.brandId) || {}).name || c.name || "";
  const chShort = (c) => (twins(c).length > 1 ? `${brandOf(c)} ${c.platform === "facebook" ? "FB" : PF(c.platform)}` : PF(c.platform) || c.name);
  const chTag = (c) => { const l = twins(c); return l.length < 2 || l[0].id === c.id ? "" : (brandOf(c).match(/\d{2,}/) || [c.mono || ""])[0]; };

  /* ---------- dane ---------- */
  /* Jeden kształt dla posta i newslettera, z którego rysują się wszystkie karty. */
  function item(p) {
    if (p.kind === "newsletter") { const n = p.rec; const l = R().get("nlLists", n.listId) || {}; return { ...p, plat: "newsletter", chName: "Newsletter", brand: l.short || l.name || "", tag: "", title: n.title || "Bez tytułu", format: "Wydanie", label: nlLabel(n) }; }
    const v = p.rec; const c = chOf(v); return { ...p, plat: c.platform, chName: PF(c.platform) || c.name, chId: c.id, brand: brandOf(c), tag: chTag(c), title: R().postTitle(v), format: v.format, label: stateLabel(v), stories: !RL().isFeed(v) };
  }
  /* Publikacje w okresie po filtrach „Status”, „Marka” i „Pokaż anulowane”, jeszcze bez filtra kanału: z nich liczą się kanały nad kalendarzem. */
  function load(a, b, withNl = true) {
    const st = S(); const ds = (v) => RL().displayStatus(v); const off = st.calShowCancelled || st.calStatus === "anulowany";
    const vs = R().list("versions", (v) => !!R().get("channels", v.channelId) && v.date && v.date >= a && v.date <= b && (off || v.status !== "anulowany")
      && (!st.calBrand || chOf(v).brandId === st.calBrand)
      && (!st.calStatus || (st.calStatus === "ready" ? ["zatwierdzony", "zaplanowany", "do_opublikowania"].includes(ds(v)) && v.date >= D.today() : st.calStatus === "late" ? RL().isLate(v) : ds(v) === st.calStatus)));
    const ok = (n) => { const s = RL().nlState(n); return !st.calStatus || (st.calStatus === "ready" ? s === "ok" : st.calStatus === "late" ? s === "late" : st.calStatus === "opublikowany" ? s === "pub" : st.calStatus === "anulowany" && s === "off"); };
    const ns = !withNl || st.calBrand ? [] : R().list("newsletters", (n) => n.date && n.date >= a && n.date <= b && (off || n.status !== "anulowany") && ok(n));
    return [...vs.map((v) => ({ kind: "post", id: v.id, date: v.date, time: v.time || "", rec: v, state: RL().planState(v) })), ...ns.map((n) => ({ kind: "newsletter", id: n.id, date: n.date, time: "", rec: n, state: RL().nlState(n) }))]
      .sort((x, y) => (x.date + (x.time || "99")).localeCompare(y.date + (y.time || "99"))).map(item);
  }
  const picked = (l) => { const cf = RL().channelFilter(); return S().calNl ? l.filter((x) => x.kind === "newsletter") : cf ? l.filter((x) => x.chId === cf) : l; };

  /* ---------- nagłówek ---------- */
  const MORE = [["lanes", "Tydzień według kanałów", "Kanały"], ["list", "Lista"], ["pipeline", "Pipeline"]];
  const activeFilters = () => { const st = S(); return [st.calStatus, st.calBrand, st.calShowCancelled].filter(Boolean).length; };
  function header(title, all, shown) {
    const st = S(); const mode = st.calMode; const pipe = mode === "pipeline"; const cur = MORE.find((m) => m[0] === mode); const n = activeFilters();
    const seg = (k, l) => `<button class="seg${mode === k ? " on" : ""}" aria-pressed="${mode === k}" data-act="cal-mode" data-mode="${k}">${l}</button>`;
    const mi = (attrs, l, on) => `<button role="menuitem" ${attrs}${on ? ' aria-current="true"' : ""}>${l}</button>`;
    const isNow = ["week", "lanes"].includes(mode) ? st.calWeek === D.weekStart(D.today()) : st.calMonth === D.today().slice(0, 7);
    return `<div class="hsh"><h1>${title ? `<i>Harmonogram, </i><span>${esc(title)}</span>` : "Harmonogram"}</h1>
        ${pipe ? "" : `<span class="zwn${isNow ? " cur" : ""}"><button class="icon" data-act="cal-prev" aria-label="Poprzedni okres">‹</button><button class="zb q" data-act="cal-today">Dziś</button><button class="icon" data-act="cal-next" aria-label="Następny okres">›</button></span>`}
        <div class="hsact"><div class="segs hsseg" role="group" aria-label="Widok">${seg("month", "Miesiąc")}${seg("week", "Tydzień")}</div><button class="btn primary hsnew" data-act="quick-post">Dodaj post</button>
          <label class="hscs"><span>Kanał</span><select data-act-change="cal-chsel">${chipList(all).map((c) => `<option value="${c.id}"${c.on ? " selected" : ""}>${esc(c.label)} (${c.n})</option>`).join("")}</select></label>
          <div class="acct"><button class="btn ghost${cur ? " on" : ""}" data-act="menu-toggle" aria-haspopup="menu" aria-expanded="false">${cur ? `Więcej: ${esc(cur[2] || cur[1])}` : "Więcej"}${n ? ` (${n})` : ""}</button>
            <div class="acctmenu" role="menu" hidden>${MORE.map(([k, l]) => mi(`data-act="cal-mode" data-mode="${k}"`, l, mode === k)).join("")}<hr>${mi('data-act="cal-filters"', st.calFilters || n ? "Ukryj i wyczyść filtry" : "Filtry", false)}${mi('data-act="plan-topics"', "Zaplanuj tematy", false)}${mi('data-act="cal-help"', "Jak to działa", false)}</div></div></div></div>
      ${chips(all, shown)}${st.calFilters || n ? filters(pipe, n) : ""}`;
  }
  /* Filtr kanału: ten sam stan co „Kanały (filtr)” w lewym pasku. Liczby dotyczą widocznego okresu. */
  function chipList(all) {
    const st = S(); const cf = RL().channelFilter(); const nlMode = ["month", "week"].includes(st.calMode); const num = (f) => all.filter(f).length;
    const chs = R().list("channels").sort((a, b) => (a.order || 0) - (b.order || 0)).map((c) => ({ c, n: num((x) => x.chId === c.id) })).filter(({ c, n }) => c.active !== false || n || cf === c.id)
      .sort((a, b) => (a.c.active === false) - (b.c.active === false));
    return [{ id: "all", on: !cf && !st.calNl, sign: "", label: "Wszystko", n: all.length }, ...chs.map(({ c, n }) => ({ id: c.id, on: cf === c.id, sign: U.platBadge(c.platform), label: chShort(c), n })),
      ...(nlMode ? [{ id: "nl", on: !!st.calNl, sign: U.platBadge("newsletter"), label: "Newsletter", n: num((x) => x.kind === "newsletter") }] : [])];
  }
  function chips(all, shown) {
    const st = S(); const chip = (c) => `<button class="hsch${c.on ? " on" : ""}" aria-pressed="${c.on}" data-act="cal-ch" data-id="${c.id}">${c.sign}<span>${esc(c.label)}</span> <b>${c.n}</b></button>`;
    const todo = ["late", "miss"].map((k) => [k, shown.filter((x) => x.state === k).length]).filter(([k, n]) => n || st.calPick === k)
      .map(([k, n]) => `<button class="hsn ${k}" aria-pressed="${st.calPick === k}" data-act="cal-pickstate" data-k="${k}" title="Wyróżnij te posty">${n} ${k === "late" ? "po terminie" : "do uzupełnienia"}</button>`).join("");
    return `<div class="hsb"><div class="hschs" role="group" aria-label="Kanał">${chipList(all).map(chip).join("")}</div>
      ${todo ? `<div class="hsf" role="group" aria-label="Wymagają działania">${todo}</div>` : ""}</div>`;
  }
  function filters(pipe, active) {
    const st = S();
    const status = [["ready", "Gotowe do publikacji"], ["late", "Po terminie"]].concat(CT.config.statuses.filter((s) => RL().approval() || !["do_akceptacji", "poprawki", "zatwierdzony"].includes(s.id)).map((s) => [s.id, RL().statusMeta(s.id).label]));
    const sel = (act, label, cur, list) => `<label class="fsel"><span>${label}</span><select data-act-change="${act}"><option value="">Wszystkie</option>${list.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    return `<div class="toolbar hsfl">${sel("cal-status", "Status", st.calStatus, status)}${sel("cal-brand", "Marka", st.calBrand, U.opt.brands())}
      ${pipe ? "" : `<label class="check togglecancel"><input type="checkbox" data-act-change="cal-cancelled" ${st.calShowCancelled || st.calStatus === "anulowany" ? "checked" : ""} ${st.calStatus === "anulowany" ? "disabled" : ""}> Pokaż anulowane</label>`}
      ${active ? `<button class="btn ghost small" data-act="cal-clear">Wyczyść filtry</button>` : ""}</div>`;
  }
  /* Pusty okres: kalendarz zostaje, a nad nim jest krótka informacja i jeden krok. */
  const LOC = { facebook: "Facebooku", instagram: "Instagramie", linkedin: "LinkedInie" };
  function emptyBar(when) {
    const st = S(); const c = R().get("channels", RL().channelFilter());
    if (activeFilters()) return `<div class="notice hsempty"><span>Brak postów dla wybranych filtrów ${when}.</span><button class="btn small ghost" data-act="cal-clear">Wyczyść filtry</button></div>`;
    const what = st.calNl ? "Brak newsletterów" : c ? `Brak postów na ${twins(c).length > 1 ? chShort(c) : LOC[c.platform] || c.name}` : "Brak postów";
    return `<div class="notice hsempty"><span>${esc(what)} ${when}.</span>${st.calNl || c ? `<button class="btn small ghost" data-act="cal-ch" data-id="all">Pokaż wszystkie</button>` : `<button class="btn small primary" data-act="quick-post">Dodaj post</button>`}</div>`;
  }

  /* ---------- karty ---------- */
  const ICON = { pub: "ok", ok: "plan", miss: "warn", late: "warn", off: "" };
  const stIcon = (s) => (ICON[s] ? U.icon(ICON[s]) : "");
  const attrs = (x, cls) => { const st = S(); const drag = x.kind === "post" && !locked(x.rec);
    return `class="${cls} hsk s-${x.state}${st.calSel === x.id ? " sel" : ""}${st.calPick && st.calPick !== x.state ? " dim" : ""}" role="button" tabindex="0" ${drag ? `draggable="true" data-drag="version:${x.id}"` : ""} data-act="cal-sel" data-id="${x.id}" title="${esc(x.title)}"
      aria-label="${esc(`${x.title}, ${D.fmtDay(x.date)}${x.time ? " " + x.time : ""}, ${x.chName} ${x.brand}, ${x.format}, ${x.label}`)}"`; };
  const brandCls = (x) => (x.tag ? "bn alt" : "bn");
  const weekCard = (x) => `<div ${attrs(x, "hsc")}><span class="p pf-${esc(x.plat)}">${x.plat === "newsletter" ? U.icon("mail") : `<i>${U.platSign(x.plat)}</i>`}<span>${esc(x.chName)}</span></span>
      <span class="b"><span class="w"><span class="${brandCls(x)}">${esc(x.brand)}${x.kind === "post" && x.format !== "Post" ? `<i class="fmp">, ${esc(x.format)}</i>` : ""}</span><b>${esc(x.time)}</b></span><span class="t">${esc(soft(x.title))}</span><span class="fm">${esc(x.format)}</span></span><span class="hst">${stIcon(x.state)}${esc(x.label)}</span></div>`;
  const monthCard = (x) => `<div ${attrs(x, "hsq")}><span class="g">${U.platBadge(x.plat)}${x.tag ? `<small class="bn alt">${esc(x.tag)}</small>` : ""}${x.state === "ok" ? "" : stIcon(x.state)}</span><span class="t"><span>${esc(soft(x.title))}</span>${x.stories ? "<small>Stories</small>" : ""}</span></div>`;
  const eventsByDay = () => { const m = {}; R().list("events").forEach((e) => { (m[e.date] = m[e.date] || []).push(e); }); return (d) => { const l = m[d] || []; return l.length ? `<span class="hsev" title="${esc(l.map((e) => [e.title, e.notes].filter(Boolean).join(": ")).join("\n"))}">${esc(l.map((e) => e.title).join(", "))}</span>` : ""; }; };
  const addBtn = (d) => `<button class="hsadd" data-act="cal-add" data-date="${d}" aria-label="Dodaj post, ${D.fmtDay(d)}" title="Dodaj post">+</button>`;

  /* ---------- minimum w tygodniu ---------- */
  /* Kanały z ustawionym minimum, po filtrach „Kanał” i „Marka”. Liczą się wszystkie posty tygodnia, także z brakami i te schowane filtrem „Status”. */
  const mins = (ws) => (S().calNl ? [] : RL().weekMin(ws).filter((m) => !S().calBrand || m.channel.brandId === S().calBrand));
  function minRow(ws) {
    const l = mins(ws); if (!l.length) return ""; const warn = RL().minWarnWeek(ws);
    return `<div class="hsmin" role="group" aria-label="Minimum w tygodniu"><span>Minimum w tygodniu</span>${l.map((m) => `<span class="mn ${m.lack ? (warn ? "s-miss" : "s-pub") : "s-ok"}">${U.platBadge(m.channel.platform)}<span>${esc(chShort(m.channel))} <b>${m.have} z ${m.need}</b></span></span>`).join("")}</div>`;
  }
  const lackRow = (ws) => { const l = RL().minWarnWeek(ws) ? mins(ws).filter((m) => m.lack) : []; return l.length ? `<p class="hslack">W tym tygodniu brakuje: ${l.map((m) => `${esc(chShort(m.channel))} ${m.lack}`).join(", ")}</p>` : ""; };

  /* ---------- Tydzień ---------- */
  const longDay = (d, mark = true) => { const w = D.DOW_FULL[D.dow(d)]; return `${w.charAt(0).toUpperCase()}${w.slice(1)} ${D.fmtDay(d)}${mark && d === D.today() ? ", dziś" : ""}`; };
  function weekDays(l, ws) {
    const t = D.today(); const ev = eventsByDay(); let out = "";
    for (let i = 0; i < 7; i++) {
      const d = D.addDays(ws, i); const day = l.filter((x) => x.date === d);
      out += `<section class="hsd${d === t ? " now" : ""}${day.length ? "" : " free"}${d < t ? " past" : ""}" data-drop="day:${d}" aria-label="${D.DOW_FULL[D.dow(d)]}, ${D.fmtDay(d)}"><div class="hsdh"><h2><span class="ds">${dowShort(d)} <small>${Number(d.slice(8))}${d === t ? ", dziś" : ""}</small></span><span class="dl">${longDay(d)}</span></h2>${addBtn(d)}<b aria-label="Liczba publikacji: ${day.length}">${day.length}</b></div>${ev(d)}${day.map(weekCard).join("")}${day.length ? "" : `<p class="hsnone">Brak publikacji.</p>`}</section>`;
    }
    return `<div class="hsw">${out}</div>`;
  }

  /* ---------- Miesiąc ---------- */
  /* Telefon: cały dzień jest jednym przyciskiem z numerem i kwadracikami w kolorach platform. Trójkąt: coś wymaga działania. */
  function dayBtn(d, day, sel) {
    const todo = day.filter((x) => ["miss", "late"].includes(x.state)).length; const n = day.length;
    return `<button class="hsdt" data-act="cal-pickday" data-date="${d}" aria-pressed="${d === sel}" aria-label="${longDay(d)}: ${n} ${U.plural(n, "publikacja", "publikacje", "publikacji")}${todo ? `, wymaga działania: ${todo}` : ""}"><span class="n">${Number(d.slice(8))}${todo ? U.icon("warn") : ""}</span>
      <span class="sq">${day.slice(0, n > 4 ? 3 : 4).map((x) => `<i class="pf-${esc(x.plat)}${st0(x)}"></i>`).join("")}${n > 4 ? `<small>+${n - 3}</small>` : ""}</span></button>`;
  }
  const st0 = (x) => (S().calPick && S().calPick !== x.state ? " dim" : "");
  /* Dzień pokazany pod siatką: wybrany, a bez wyboru dziś albo pierwszy dzień z publikacją od dziś (w innym miesiącu pierwszy z publikacją). */
  function pickedDay(l, ym) {
    const st = S(); const t = D.today(); const a = D.weekStart(D.monthStart(ym)); const b = D.addDays(D.weekStart(D.monthEnd(ym)), 6);
    if (st.calDay && st.calDay >= a && st.calDay <= b) return st.calDay; if (t.startsWith(ym)) return t;
    return (l.find((x) => x.date.startsWith(ym)) || { date: D.monthStart(ym) }).date;
  }
  function dayList(l, d) {
    const day = l.filter((x) => x.date === d);
    return `<section class="hsday" id="cal-day" aria-label="Publikacje: ${longDay(d)}"><div class="hsdh"><h2>${longDay(d)}</h2>${addBtn(d)}</div>${eventsByDay()(d)}${day.map(weekCard).join("") || `<p class="hsnone">Brak publikacji tego dnia.</p>`}
      <button class="zb q" data-act="cal-day" data-date="${d}">Pokaż cały tydzień</button></section>`;
  }
  function monthGrid(l, ym) {
    const sel = pickedDay(l, ym);
    const t = D.today(); const ev = eventsByDay(); let out = D.DOWS.map((d) => `<div class="hsdw">${d}</div>`).join("");
    const end = D.addDays(D.weekStart(D.monthEnd(ym)), 6);
    for (let d = D.weekStart(D.monthStart(ym)); d <= end; d = D.addDays(d, 1)) {
      const day = l.filter((x) => x.date === d); const more = day.length - 3;
      if (D.weekStart(d) === d) out += lackRow(d);
      out += `<div class="hsm${d === t ? " now" : ""}${d.startsWith(ym) ? "" : " out"}${d === sel ? " pick" : ""}" data-drop="day:${d}">${dayBtn(d, day, sel)}<div class="hsmh"><button class="n" data-act="cal-day" data-date="${d}" aria-label="Pokaż tydzień z dniem ${D.fmtDay(d)}" title="Pokaż tydzień">${Number(d.slice(8))}</button>${d === t ? '<span class="hsev">dziś</span>' : ""}${ev(d)}${addBtn(d)}</div>
        ${day.slice(0, 3).map(monthCard).join("")}${more > 0 ? `<button class="hsmore" data-act="cal-day" data-date="${d}">Jeszcze ${more}</button>` : ""}</div>`;
    }
    return `<div class="hsg">${out}</div>${dayList(l, sel)}`;
  }
  /* Filary w miesiącu: tylko posty, newsletter nie ma filaru. */
  function mix(l) {
    const vs = l.filter((x) => x.kind === "post" && x.state !== "off"); if (!vs.length) return "";
    const n = {}; vs.forEach((x) => { const p = R().get("pillars", (R().get("posts", x.rec.postId) || {}).pillarId); const k = p ? p.id : ""; n[k] = (n[k] || 0) + 1; });
    const g = R().list("pillars").map((p) => ({ name: p.name, color: p.color || "var(--muted)", n: n[p.id] || 0 })); if (n[""]) g.push({ name: "Bez filaru", color: "var(--muted)", n: n[""] });
    return `<section class="card hsmix"><h2>O czym piszemy w tym miesiącu</h2><div class="bar" aria-hidden="true">${g.filter((x) => x.n).map((x) => `<i style="--c:${esc(x.color)};--n:${x.n}" title="${esc(x.name)}: ${x.n}"></i>`).join("")}</div>
      <div class="hslg">${g.map((x) => `<span style="--c:${esc(x.color)}">${esc(x.name)} <b>${x.n}</b></span>`).join("")}</div><p class="muted small">Liczba publikacji. Post na dwóch kanałach liczy się dwa razy.</p></section>`;
  }

  /* ---------- Tydzień według kanałów ---------- */
  function weekLanes(l, ws) {
    const t = D.today(); const st = S(); const cf = RL().channelFilter(); const ev = eventsByDay(); const days = Array.from({ length: 7 }, (_, i) => D.addDays(ws, i)); const we = days[6];
    const gaps = st.calPick || st.calStatus ? [] : RL().feedGaps(ws).filter((g) => !st.calBrand || g.channel.brandId === st.calBrand);
    /* Każda luka dostaje inny, jeszcze niewykorzystany temat pasujący do kanału. */
    const PRIO = ["wysoki", "sredni", "niski"]; const used = new Set();
    const pool = R().list("topics", (x) => (x.targets || ["social"]).includes("social") && !["wykorzystany", "odlozony"].includes(x.status) && !(x.postIds || []).length).sort((a, b) => PRIO.indexOf(a.priority) - PRIO.indexOf(b.priority));
    gaps.forEach((g) => { g.topic = pool.find((x) => !used.has(x.id) && (!(x.channelIds || []).length || x.channelIds.includes(g.channel.id)) && (!x.brandId || x.brandId === g.channel.brandId)); if (g.topic) used.add(g.topic.id); });
    const gapBox = (g) => `<div class="hsgap"><b>Brak posta</b><button class="zb q" data-act="cal-gap" ${g.topic ? `data-id="${g.topic.id}"` : ""} data-ch="${g.channel.id}" data-date="${g.day}">${g.topic ? `Wstaw: ${esc(soft(g.topic.title))}` : "Dodaj post"}</button></div>`;
    const chs = R().list("channels", (c) => (cf ? c.id === cf : l.some((x) => x.chId === c.id) || (c.active !== false && (!st.calBrand || c.brandId === st.calBrand)))).sort((a, b) => (a.order || 0) - (b.order || 0));
    const ex = days.map(ev);
    const row = (c) => { const goal = Number((c.rhythm || {}).perWeek) || RL().fixedDays(c).length;
      const n = R().list("versions", (v) => v.channelId === c.id && v.date >= ws && v.date <= we && v.status !== "anulowany" && RL().isFeed(v)).length;
      return `<div class="hsl"><div class="hslc">${U.platBadge(c.platform)}<span><b>${esc(c.name)}</b><small class="${goal && n < goal && RL().minWarnWeek(ws) ? "low" : ""}">${goal ? `${n} z ${goal}, minimum` : `${n} w tygodniu`}</small></span></div>${days.map((d) => `<div class="hslk" data-drop="lane:${d}|${c.id}">${l.filter((x) => x.chId === c.id && x.date === d)
        .map((x) => `<div ${attrs(x, "hsp")}><b>${esc(soft(x.title))}</b><span class="hst">${stIcon(x.state)}${esc(x.state === "ok" && x.time ? `${x.time} ${x.label}` : x.label)}</span></div>`).join("")}${gaps.filter((g) => g.day === d && g.channel.id === c.id).map(gapBox).join("")}</div>`).join("")}</div>`; };
    return `<div class="hsls" tabindex="0" role="region" aria-label="Tydzień według kanałów"><div class="hsl hd"><span></span>${days.map((d) => `<span class="${d === t ? "now" : ""}"><b>${Number(d.slice(8))}</b> ${dowShort(d).toLowerCase()}</span>`).join("")}</div>
      ${ex.some(Boolean) ? `<div class="hsl ex"><span class="muted small">Okazje</span>${ex.map((x) => `<span>${x}</span>`).join("")}</div>` : ""}${chs.map(row).join("") || `<p class="muted">Brak aktywnych kanałów.</p>`}</div>`;
  }

  /* ---------- podgląd ---------- */
  /* Panel nad kalendarzem, po prawej; dla kart z piątku, soboty i niedzieli po lewej, żeby ich nie zasłaniał. */
  function panel(l) {
    const x = l.find((i) => i.id === S().calSel); if (!x) return "";
    return `<aside class="hspv${(D.dow(x.date) + 6) % 7 >= 4 ? " left" : ""}" id="cal-pv" role="dialog" aria-label="Podgląd: ${esc(x.title)}" tabindex="-1"><div class="ph pf-${esc(x.plat)}">${x.plat === "newsletter" ? U.icon("mail") : `<i>${U.platSign(x.plat)}</i>`}<b>${esc(x.chName)}</b><button data-act="cal-close" aria-label="Zamknij podgląd">×</button></div><div class="pb">${x.kind === "newsletter" ? nlBody(x) : postBody(x)}</div></aside>`;
  }
  const top = (x, extra) => `<span class="${brandCls(x)}">${esc(x.brand)}</span><h2>${esc(x.title)}</h2><p class="m">${longDay(x.date, false)}${x.time ? `, ${esc(x.time)}` : ""}<br>${esc([x.format, extra].filter(Boolean).join(" · "))}</p><p class="hst s-${x.state}">${stIcon(x.state)}${esc(x.label)}</p>`;
  function nlBody(x) {
    const n = x.rec; const l = R().get("nlLists", n.listId) || {};
    return `${top(x, l.name)}<div class="btnrow"><button class="zb" data-act="nl-open" data-id="${n.id}">Otwórz wydanie</button></div>`;
  }
  function postBody(x) {
    const v = x.rec; const p = R().get("posts", v.postId) || {}; const pil = R().get("pillars", p.pillarId); const r = RL().readiness(v); const s = x.state; const a = R().get("assets", (v.assetIds || [])[0]);
    const smm = R().role() !== "przelozony"; const planned = ["zatwierdzony", "zaplanowany"].includes(v.status); const open = `post/${v.postId}?v=${v.id}`;
    const url = v.publishedUrl && /^https?:\/\//i.test(v.publishedUrl) ? v.publishedUrl : "";
    let main = "";
    if (s === "pub") main = url ? `<a class="zb" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Zobacz opublikowany post</a>` : "";
    else if (s === "off" || !smm) main = "";
    else if (planned && v.date <= D.today()) main = `<button class="zb" data-act="ver-publish" data-id="${v.id}">Potwierdź publikację</button>`;
    else if (!r.text) main = `<button class="zb" data-route="${open}">Uzupełnij opis</button>`;
    else if (!planned && r.gfx && !RL().approval()) main = `<button class="zb" data-act="ver-schedule" data-id="${v.id}">Oznacz jako zaplanowany</button>`;
    const gfx = ["pub", "off"].includes(s) ? "" : (v.assetIds || []).length ? `<p class="hsgfx">✓ Grafika jest w Bibliotece materiałów</p>` : U.gfxCheck(v.gfxReady, `data-act-change="cal-gfx" data-id="${v.id}" ${smm ? "" : "disabled"}`);
    return `${top(x, pil ? pil.name : "bez filaru")}${a ? `<span class="th">${U.thumb(a)}</span>` : ""}
      <p class="tx${r.text ? "" : " muted"}">${r.text ? U.nl2br(v.text.trim()) : "Opis jeszcze nie jest gotowy."}</p>${s === "pub" ? "" : RL().warnings(v).map((w) => `<p class="hswarn">${esc(w)}</p>`).join("")}${gfx}
      <div class="btnrow">${main}<button class="zb q" data-route="${open}">Otwórz kartę posta</button></div>`;
  }
  function closePanel(back) {
    const id = S().calSel; if (!id) return; S().calSel = ""; const box = document.getElementById("cal-pv"); if (box) box.remove();
    document.querySelectorAll(".hsk.sel").forEach((e) => e.classList.remove("sel"));
    if (back) keepFocus(`.hsk[data-id="${id}"]`);
  }

  CT.views["studio/harmonogram"] = () => {
    const st = S(); const t = D.today();
    if (!st.calMode) st.calMode = phone() ? "week" : "month";
    if (!st.calMonth) st.calMonth = t.slice(0, 7);
    if (!st.calWeek) st.calWeek = D.weekStart(t);
    const mode = st.calMode; if (!["month", "week"].includes(mode)) st.calNl = false;
    if (mode === "pipeline") { const all = load("0000-00-00", "9999-12-31", false).filter((x) => x.state !== "pub" || x.date.startsWith(st.calMonth)); const l = picked(all); return header("", all, l) + U.pipelineHtml(l.map((x) => x.rec)); }
    if (mode === "list") {
      const any = ["ready", "late"].includes(st.calStatus); const all = any ? load("0000-00-00", "9999-12-31", false) : load(D.monthStart(st.calMonth), D.monthEnd(st.calMonth), false);
      const base = picked(all); const rows = base.filter((x) => !st.calPick || x.state === st.calPick).map((x) => x.rec);
      const body = rows.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>Data</th><th>Godz.</th><th>Temat</th><th>Kanał</th><th>Format</th><th>Status</th><th>Uwagi</th></tr></thead><tbody>
        ${rows.map((v) => `<tr data-route="post/${v.postId}?v=${v.id}" class="click${v.status === "anulowany" ? " cancelled" : ""}${RL().readiness(v).gap ? " gaprow-" + RL().readiness(v).level : ""}"><td>${D.fmtDay(v.date)}</td><td>${esc(v.time || "")}</td><td><b>${esc(R().postTitle(v))}</b></td><td>${U.chTag(R().get("channels", v.channelId))}</td><td>${esc(v.format)}</td><td>${U.badge(RL().displayStatus(v))}</td><td class="small">${esc(RL().warnings(v).concat(RL().issues(v)).join(" "))}</td></tr>`).join("")}
        </tbody></table></div>` : U.empty(st.calPick || st.calStatus ? "Brak postów dla wybranego filtra." : "Brak postów w tym miesiącu.", `<button class="btn primary" data-act="quick-post">Dodaj post</button>`);
      return header(any ? "wszystkie terminy" : D.monthLabel(st.calMonth).toLowerCase(), all, base) + body;
    }
    if (mode === "month") {
      /* siatka pokazuje też dni sąsiednich miesięcy, ale liczby dotyczą tylko tego miesiąca */
      const ym = st.calMonth; const grid = load(D.weekStart(D.monthStart(ym)), D.addDays(D.weekStart(D.monthEnd(ym)), 6)); const mo = grid.filter((x) => x.date.startsWith(ym)); const l = picked(mo); const g = picked(grid);
      return header(D.monthLabel(ym).toLowerCase(), mo, l) + (l.length ? "" : emptyBar("w tym miesiącu")) + `<div class="hspvw">${panel(g)}</div>${monthGrid(g, ym)}${mix(l)}`;
    }
    const ws = st.calWeek; const we = D.addDays(ws, 6); const all = load(ws, we, mode === "week"); const l = picked(all);
    return header(periodLabel(ws, we), all, l) + (mode === "week" ? minRow(ws) : "") + (l.length || mode === "lanes" ? "" : emptyBar("w tym tygodniu")) + `<div class="hspvw">${panel(l)}</div>${mode === "lanes" ? weekLanes(l, ws) : weekDays(l, ws)}`;
  };

  /* ---------- akcje ---------- */
  const keepFocus = (sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.offsetParent !== null); if (e) e.focus({ preventScroll: true }); };
  const act = (name, fn, close = true) => { CT.actions[name] = (el, e) => { if (close) S().calSel = ""; fn(S(), el, e); CT.render(); }; };
  const isWeek = (m) => ["week", "lanes"].includes(m);
  /* Zmiana widoku zostawia ten sam okres: miesiąc trzyma się, dopóki tydzień do niego należy, i odwrotnie. */
  act("cal-mode", (s, el) => {
    const to = el.dataset.mode; const inMonth = (w) => w.slice(0, 7) === s.calMonth || D.addDays(w, 6).slice(0, 7) === s.calMonth;
    if (isWeek(to) && !isWeek(s.calMode) && !inMonth(s.calWeek)) s.calWeek = D.weekStart(D.today().startsWith(s.calMonth) ? D.today() : D.monthStart(s.calMonth));
    if (!isWeek(to) && isWeek(s.calMode) && !inMonth(s.calWeek)) s.calMonth = D.addDays(s.calWeek, 3).slice(0, 7);
    s.calMode = to;
  });
  /* Wybór dnia w Miesiącu na telefonie: posty pokazują się pod siatką. Lista nie może zostać pod dolnym paskiem. */
  CT.actions["cal-pickday"] = (el) => { const s = S(); const d = el.dataset.date; s.calSel = ""; s.calDay = d; CT.render(); keepFocus(`.hsdt[data-date="${d}"]`);
    const box = document.getElementById("cal-day"); if (box && box.getBoundingClientRect().top > innerHeight - 230) box.scrollIntoView({ block: "center" }); };
  CT.actions["cal-chsel"] = (el) => { const s = S(); const id = el.value; s.calSel = ""; s.calNl = id === "nl"; s.channel = id === "nl" ? "all" : id; CT.render(); keepFocus('[data-act-change="cal-chsel"]'); };
  act("cal-day", (s, el) => { s.calMode = "week"; s.calWeek = D.weekStart(el.dataset.date); });
  act("cal-prev", (s) => { s.calDay = ""; if (isWeek(s.calMode)) s.calWeek = D.addDays(s.calWeek, -7); else s.calMonth = D.addMonths(s.calMonth, -1); });
  act("cal-next", (s) => { s.calDay = ""; if (isWeek(s.calMode)) s.calWeek = D.addDays(s.calWeek, 7); else s.calMonth = D.addMonths(s.calMonth, 1); });
  act("cal-today", (s) => { s.calDay = ""; s.calMonth = D.today().slice(0, 7); s.calWeek = D.weekStart(D.today()); });
  act("cal-status", (s, el) => { s.calStatus = el.value; });
  act("cal-brand", (s, el) => { s.calBrand = el.value; });
  act("cal-cancelled", (s, el) => { s.calShowCancelled = el.checked; });
  const clear = (s) => { s.calStatus = ""; s.calBrand = ""; s.calShowCancelled = false; };
  act("cal-clear", clear);
  act("cal-filters", (s) => { if (s.calFilters || activeFilters()) { clear(s); s.calFilters = false; } else s.calFilters = true; });
  CT.actions["cal-ch"] = (el) => { const s = S(); const id = el.dataset.id; s.calSel = ""; s.calNl = id === "nl"; s.channel = id === "nl" ? "all" : id; CT.render(); keepFocus(`.hsch[data-id="${id}"]`); };
  CT.actions["cal-pickstate"] = (el) => { const s = S(); const k = el.dataset.k; s.calSel = ""; s.calPick = s.calPick === k ? "" : k; CT.render(); keepFocus(`[data-act="cal-pickstate"][data-k="${k}"]`); };
  CT.actions["cal-help"] = () => U.dialog(`<h2>Jak działa Harmonogram</h2><div class="howto plain">${U.howtoSteps()}</div><div class="dfoot"><span class="grow"></span><button class="btn primary" data-act="dlg-close">Zamknij</button></div>`, { wide: true });
  CT.actions["cal-add"] = (el) => { S().newPostDate = el.dataset.date; CT.go("post/new"); };
  /* Podgląd pojawia się bez przerysowania strony: nie gubi przewinięcia ani fokusu. */
  CT.actions["cal-sel"] = (el) => {
    const s = S(); const id = el.dataset.id; if (s.calSel === id) { closePanel(true); return; }
    const box = document.querySelector(".hspvw"); if (!box) return; closePanel(false);
    s.calSel = id; const nl = R().get("newsletters", id); const v = nl ? null : R().get("versions", id); if (!nl && !v) return;
    box.innerHTML = panel([item(nl ? { kind: "newsletter", id, date: nl.date, time: "", rec: nl, state: RL().nlState(nl) } : { kind: "post", id, date: v.date, time: v.time || "", rec: v, state: RL().planState(v) })]);
    el.classList.add("sel"); U.hydrate(box); box.firstElementChild.focus({ preventScroll: true });
  };
  CT.actions["cal-close"] = () => closePanel(true);
  CT.actions["cal-gfx"] = (el) => { S().calSel = el.dataset.id; R().setGfxReady(el.dataset.id, el.checked); keepFocus('[data-act-change="cal-gfx"]'); };
  /* Zamknięcie podglądu: Escape i kliknięcie poza panelem. Okna dialogowe i powiadomienia go nie zamykają. */
  document.addEventListener("click", (e) => { if (S().calSel && document.getElementById("cal-pv") && !e.target.closest("#cal-pv, .hsk, dialog, .toast")) closePanel(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S().calSel && document.getElementById("cal-pv") && !document.querySelector("dialog[open], .acctmenu:not([hidden])")) closePanel(true); });

  /* Luka w rytmie kanału: nowy post z tematu albo pusty formularz z kanałem i datą. */
  CT.actions["cal-gap"] = (el) => {
    const { id, ch: chId, date } = el.dataset; const tp = id && R().get("topics", id); const ch = R().get("channels", chId);
    if (!tp || !ch) { S().newPostPrefill = { channelIds: [chId] }; S().newPostDate = date; CT.go("post/new"); return; }
    const { post, versions: vs } = R().createPost({ title: tp.title, brandId: tp.brandId || ch.brandId, pillarId: tp.pillarId, goal: tp.goal, concept: [tp.description, tp.hook].filter(Boolean).join("\n\nHook: "), topicId: tp.id }, [{ channelId: chId, format: "Post", date }]);
    CT.render(); U.toast(`Utworzono post „${post.title}” na ${D.fmtDay(date)} (${ch.name}).`, { label: "Otwórz", fn: () => CT.go(`post/${post.id}?v=${vs[0].id}`) });
  };
  function moveTo(id, day, note = "") {
    const v = R().get("versions", id); if (!v) return;
    if (v.date === day) { if (note) U.toast("Przeciąganie zmienia datę. Kanał zmienisz w karcie posta."); return; }
    if (locked(v)) { U.toast("Opublikowanego posta nie można przenieść."); return; }
    const prev = v.date; S().calSel = ""; R().moveVersion(id, day);
    const w = RL().warnings(R().get("versions", id));
    U.toast(`Przeniesiono na ${D.fmtDay(day)}.${note}${w.length ? " Uwaga: " + w[0] : ""}`, { label: "Cofnij", fn: () => { const now = R().get("versions", id); if (now && now.date === day) R().moveVersion(id, prev); } });
  }
  CT.dropHandlers = CT.dropHandlers || {};
  CT.dropHandlers.day = (kind, id, day) => { if (kind === "version") moveTo(id, day); };
  CT.dropHandlers.lane = (kind, id, zone) => {
    const [day, chId] = zone.split("|"); const v = kind === "version" && R().get("versions", id);
    if (v) moveTo(id, day, v.channelId === chId ? "" : " Kanał zostaje bez zmian.");
  };
})();
