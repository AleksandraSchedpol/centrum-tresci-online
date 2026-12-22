/* Harmonogram (studio/harmonogram): Miesiąc, Tydzień (układ Dni albo Kanały), Lista i Pipeline.
   Kolor karty to filar treści albo kanał (settings.calColor), układ tygodnia: settings.calLayout.
   Kliknięcie karty pokazuje podgląd obok kalendarza. Zmiana daty tylko przez CT.repo.moveVersion (historia z obiema datami).
   Pipeline i jego zasady są w views-core.js (U.pipelineHtml, CT.dropHandlers.stage). */
(() => {
  const U = CT.ui; const D = CT.dates; const esc = U.esc; const R = () => CT.repo; const RL = () => CT.rules;
  const S = () => U.state;
  const byKanal = () => R().settings().calColor === "kanal";
  const lanes = () => R().settings().calLayout === "kanaly";
  const chOf = (v) => R().get("channels", v.channelId) || {};
  const pilOf = (v) => R().get("pillars", (R().get("posts", v.postId) || {}).pillarId);
  const colorOf = (v) => { const x = byKanal() ? chOf(v) : pilOf(v) || {}; return esc(x.color || "var(--muted)"); };
  const byTime = (a, b) => (a.date + (a.time || "99")).localeCompare(b.date + (b.time || "99"));
  const dowShort = (d) => D.DOWS[(D.dow(d) + 6) % 7].toLowerCase();
  const locked = (v) => ["opublikowany"].includes(v.status);

  /* Miękkie łączniki w długich słowach: przeglądarki na Windows nie dzielą polskich wyrazów, a kolumna dnia jest wąska. */
  const SYL = /([aeiouyąęó])((?:cz|sz|rz|ch|dz|dź|dż|st|[bcćdfghjklłmnńprsśtwzźż])[aeiouyąęó])/gi;
  const soft = (s) => String(s || "").replace(/[a-ząćęłńóśźż]{11,}/gi, (w) => w.replace(SYL, (m, a, b, i) => (i < 2 || i + m.length > w.length - 1 ? m : `${a}\u00AD${b}`)));

  const periodLabel = (a, b) => { const [ma, mb] = [a.slice(0, 7), b.slice(0, 7)]; return ma === mb ? `${Number(a.slice(8))}–${D.fmtDay(b)}` : `${D.fmtDay(a)} – ${D.fmtDay(b)}`; };
  function stateLabel(v) {
    const s = RL().planState(v); const m = RL().readiness(v);
    if (s === "late") return "Po terminie";
    if (s === "miss") return m.text && m.gfx ? RL().statusMeta(v.status).label : `Brak ${[m.text ? "" : "opisu", m.gfx ? "" : "grafiki"].filter(Boolean).join(" i ")}`;
    if (s === "ok" && ["szkic", "w_przygotowaniu"].includes(v.status)) return "Do zaplanowania";
    return RL().statusMeta(RL().displayStatus(v)).label;
  }

  /* Wersje po filtrach (kanał z paska bocznego, status, marka, anulowane). Anulowane zostają w historii, domyślnie są ukryte. */
  function versions() {
    const st = S(); const ds = (v) => RL().displayStatus(v);
    const pass = (v) => !st.calStatus
      || (st.calStatus === "ready" ? ["zatwierdzony", "zaplanowany", "do_opublikowania"].includes(ds(v)) && v.date >= D.today()
      : st.calStatus === "late" ? RL().isLate(v) : ds(v) === st.calStatus);
    const off = st.calShowCancelled || st.calStatus === "anulowany";
    return R().list("versions", (v) => RL().inFilter(v) && pass(v) && (off || v.status !== "anulowany") && (!st.calBrand || chOf(v).brandId === st.calBrand)).sort(byTime);
  }

  /* ---------- nagłówek ---------- */
  const COUNTS = [["late", "po terminie", "po terminie", "po terminie"], ["miss", "do uzupełnienia", "do uzupełnienia", "do uzupełnienia"], ["ok", "gotowy", "gotowe", "gotowych"], ["pub", "opublikowany", "opublikowane", "opublikowanych"]];
  const seg = (on, act, data, label) => `<button class="seg${on ? " on" : ""}" aria-pressed="${on}" data-act="${act}" ${data}>${label}</button>`;
  function header(title, shown) {
    const st = S(); const pipe = st.calMode === "pipeline"; const m = (k, l) => seg(st.calMode === k, "cal-mode", `data-mode="${k}"`, l);
    const n = {}; (shown || []).forEach((v) => { const k = RL().planState(v); n[k] = (n[k] || 0) + 1; });
    const counts = pipe ? "" : `<div class="hsf" role="group" aria-label="Pokaż posty">${COUNTS.filter(([k]) => k !== "late" || n.late || st.calPick === "late")
      .map(([k, a, b, c]) => `<button class="hsn ${k}" aria-pressed="${st.calPick === k}" data-act="cal-pickstate" data-k="${k}"><b>${n[k] || 0}</b> ${U.plural(n[k] || 0, a, b, c)}</button>`).join("")}</div>`;
    const active = [st.calStatus, !RL().channelFilter() && st.calBrand, st.calShowCancelled].filter(Boolean).length;
    const opts = `<div class="hsr">${st.calMode === "week" ? `<div class="segs" role="group" aria-label="Układ tygodnia">${seg(!lanes(), "cal-layout", `data-v="dni"`, "Dni")}${seg(lanes(), "cal-layout", `data-v="kanaly"`, "Kanały")}</div>` : ""}
      ${["week", "month"].includes(st.calMode) ? `<div class="segs" role="group" aria-label="Kolor kart"><span class="hslb">Kolor</span>${seg(!byKanal(), "cal-color", `data-v="filar"`, "Filar")}${seg(byKanal(), "cal-color", `data-v="kanal"`, "Kanał")}</div>` : ""}</div>`;
    return `<div class="hsh"><h1>Harmonogram${title ? `, <span>${esc(title)}</span>` : ""}</h1>
        ${pipe ? "" : `<span class="zwn"><button class="icon" data-act="cal-prev" aria-label="Poprzedni okres">‹</button><button class="zb q" data-act="cal-today">Dziś</button><button class="icon" data-act="cal-next" aria-label="Następny okres">›</button></span>`}
        <div class="vactions"><button class="btn ghost" data-act="cal-filters" aria-expanded="${!!st.calFilters}">Filtry${active ? ` (${active})` : ""}</button><button class="btn ghost" data-act="plan-topics">Zaplanuj tematy</button><button class="btn primary" data-act="quick-post">Dodaj post</button></div></div>
      <div class="hsb"><div class="segs">${m("month", "Miesiąc")}${m("week", "Tydzień")}${m("list", "Lista")}${m("pipeline", "Pipeline")}</div>${counts}${opts}</div>${st.calFilters ? filters(pipe, active) : ""}`;
  }
  function filters(pipe, active) {
    const st = S();
    const status = [["ready", "Gotowe do publikacji"], ["late", "Po terminie"]].concat(CT.config.statuses.filter((s) => RL().approval() || !["do_akceptacji", "poprawki", "zatwierdzony"].includes(s.id)).map((s) => [s.id, RL().statusMeta(s.id).label]));
    const sel = (act, label, cur, list) => `<label class="fsel"><span>${label}</span><select data-act-change="${act}"><option value="">Wszystkie</option>${list.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    return `<div class="toolbar hsfl">${sel("cal-status", "Status", st.calStatus, status)}${RL().channelFilter() ? "" : sel("cal-brand", "Marka", st.calBrand, U.opt.brands())}
      ${pipe ? "" : `<label class="check togglecancel"><input type="checkbox" data-act-change="cal-cancelled" ${st.calShowCancelled || st.calStatus === "anulowany" ? "checked" : ""} ${st.calStatus === "anulowany" ? "disabled" : ""}> Pokaż anulowane</label>`}
      ${active ? `<button class="btn ghost small" data-act="cal-clear">Wyczyść filtry</button>` : ""}<button class="btn ghost small" data-act="cal-help">Jak to działa</button></div>`;
  }
  /* Legenda kolorów i liczby: te same grupy, które widać na kartach. */
  function groups(vs) {
    const all = byKanal() ? R().list("channels").sort((a, b) => (a.order || 0) - (b.order || 0)) : R().list("pillars");
    const key = (v) => (byKanal() ? v.channelId : (pilOf(v) || {}).id || "");
    const n = {}; vs.forEach((v) => { const k = key(v); n[k] = (n[k] || 0) + 1; });
    const rows = all.filter((x) => n[x.id] || (byKanal() ? x.active !== false && !RL().channelFilter() : true)).map((x) => ({ name: x.name, color: x.color || "var(--muted)", n: n[x.id] || 0 }));
    if (n[""]) rows.push({ name: "Bez filaru", color: "var(--muted)", n: n[""] });
    return rows;
  }
  const legend = (vs) => `<div class="hslg">${groups(vs).map((g) => `<span style="--c:${esc(g.color)}">${esc(g.name)}</span>`).join("")}</div>`;

  /* ---------- karty ---------- */
  const attrs = (v, cls) => { const st = S(); const s = RL().planState(v); const p = R().postTitle(v); const w = RL().warnings(v);
    return `class="${cls} hsk s-${s}${st.calSel === v.id ? " sel" : ""}${st.calPick && st.calPick !== s ? " dim" : ""}" role="button" tabindex="0" draggable="${!locked(v)}" data-drag="version:${v.id}" data-act="cal-sel" data-id="${v.id}" style="--c:${colorOf(v)}"
      title="${esc([p].concat(w).join(". "))}" aria-label="${esc(`${p}, ${D.fmtDay(v.date)}${v.time ? " " + v.time : ""}, ${R().chName(v.channelId)}, ${stateLabel(v)}`)}"`; };
  const warn = (v) => (RL().warnings(v).length ? `<b class="warnflag" aria-hidden="true">!</b>` : "");
  const card = (v) => `<div ${attrs(v, "hsc")}><span class="w">${U.mono(chOf(v), "sm")}<b>${esc(v.time || "bez godziny")}</b>${warn(v)}<span class="fm">${esc(v.format)}</span></span><span class="t">${esc(soft(R().postTitle(v)))}</span><span class="hst">${esc(stateLabel(v))}</span></div>`;
  function dayExtras() {
    const evs = {}; R().list("events").forEach((e) => { (evs[e.date] = evs[e.date] || []).push(e); });
    const nls = {}; if (!RL().channelFilter()) R().list("newsletters", (n) => n.date && n.status !== "anulowany").forEach((n) => { (nls[n.date] = nls[n.date] || []).push(n); });
    return (d) => (evs[d] || []).map((e) => `<span class="evt" title="${esc([e.title, e.notes].filter(Boolean).join(": "))}">${esc(e.title)}</span>`).join("")
      + (nls[d] || []).map((n) => { const l = R().get("nlLists", n.listId) || {}; return `<button class="nlchip" style="--c:${esc(l.color || "var(--mauve)")}" data-act="nl-open" data-id="${n.id}" title="${esc(n.title)}">✉ ${esc(l.short || "NL")}: ${esc(n.title)}</button>`; }).join("");
  }
  const addBtn = (d) => `<button class="hsadd" data-act="cal-add" data-date="${d}" aria-label="Dodaj post, ${D.fmtDay(d)}">+</button>`;

  /* ---------- luki w rytmie ---------- */
  const PRIO = ["wysoki", "sredni", "niski"];
  const topics = (brand) => R().list("topics", (t) => (t.targets || ["social"]).includes("social") && t.status !== "wykorzystany" && (!brand || !t.brandId || t.brandId === brand))
    .sort((a, b) => PRIO.indexOf(a.priority) - PRIO.indexOf(b.priority));
  /* Każda luka dostaje inny, jeszcze niewykorzystany temat pasujący do kanału. */
  function weekGaps(ws) {
    const st = S(); if (st.calPick || st.calStatus) return [];
    const used = new Set(); const pool = topics("").filter((t) => t.status !== "odlozony" && !(t.postIds || []).length);
    return RL().feedGaps(ws).filter((g) => !st.calBrand || g.channel.brandId === st.calBrand).map((g) => {
      const tp = pool.find((t) => !used.has(t.id) && (!(t.channelIds || []).length || t.channelIds.includes(g.channel.id)) && (!t.brandId || t.brandId === g.channel.brandId));
      if (tp) used.add(tp.id); return { ...g, topic: tp };
    });
  }
  const gapBtn = (g) => (g.topic ? `<button class="zb q" data-act="cal-gap" data-id="${g.topic.id}" data-ch="${g.channel.id}" data-date="${g.day}">Wstaw: ${esc(soft(g.topic.title))}</button>` : `<button class="zb q" data-act="cal-gap" data-ch="${g.channel.id}" data-date="${g.day}">Dodaj post</button>`);
  const gapBox = (g) => `<div class="hsgap"><b>Brak posta: ${esc(g.channel.name)}</b>${gapBtn(g)}</div>`;

  /* ---------- Tydzień: Dni ---------- */
  function weekDays(vs, ws) {
    const t = D.today(); const extra = dayExtras(); const gaps = weekGaps(ws); let out = "";
    for (let i = 0; i < 7; i++) {
      const d = D.addDays(ws, i); const list = vs.filter((v) => v.date === d); const g = gaps.filter((x) => x.day === d); const ex = extra(d);
      out += `<section class="hsd${d === t ? " now" : ""}${list.length || g.length || ex ? "" : " free"}" data-drop="day:${d}" aria-label="${D.DOW_FULL[D.dow(d)]}, ${D.fmtDay(d)}"><div class="hsdh"><h2>${Number(d.slice(8))} <small>${dowShort(d)}${d === t ? ", dziś" : ""}</small></h2>${addBtn(d)}</div>${ex}${list.map(card).join("")}${g.map(gapBox).join("")}</section>`;
    }
    return `<div class="hsw">${out}</div>`;
  }
  /* ---------- Tydzień: Kanały ---------- */
  function weekLanes(vs, ws) {
    const t = D.today(); const st = S(); const cf = RL().channelFilter(); const extra = dayExtras(); const gaps = weekGaps(ws); const days = Array.from({ length: 7 }, (_, i) => D.addDays(ws, i)); const we = days[6];
    const wk = vs.filter((v) => v.date >= ws && v.date <= we);
    const chs = R().list("channels", (c) => (cf ? c.id === cf : wk.some((v) => v.channelId === c.id) || (c.active !== false && (!st.calBrand || c.brandId === st.calBrand)))).sort((a, b) => (a.order || 0) - (b.order || 0));
    const ex = days.map(extra);
    const row = (c) => { const r = c.rhythm || {}; const goal = r.perWeek || (r.feedDays || []).length;
      const n = R().list("versions", (v) => v.channelId === c.id && v.date >= ws && v.date <= we && v.status !== "anulowany" && RL().isFeed(v)).length;
      return `<div class="hsl"><div class="hslc">${U.mono(c)}<span><b>${esc(c.name)}</b><small class="${goal && n < goal && we >= t ? "low" : ""}">${goal ? `${n} z ${goal} w rytmie` : `${n} w tygodniu`}</small></span></div>${days.map((d) => `<div class="hslk" data-drop="lane:${d}|${c.id}">${wk.filter((v) => v.channelId === c.id && v.date === d)
        .map((v) => `<div ${attrs(v, "hsp")}><b>${esc(soft(R().postTitle(v)))}</b><span class="hst">${esc(RL().planState(v) === "ok" && v.time ? `${v.time} ${stateLabel(v)}` : stateLabel(v))}</span></div>`).join("")}${gaps.filter((g) => g.day === d && g.channel.id === c.id).map((g) => `<div class="hsgap"><b>Brak posta</b>${gapBtn(g)}</div>`).join("")}</div>`).join("")}</div>`; };
    return `<div class="hsls" tabindex="0" role="region" aria-label="Tydzień według kanałów"><div class="hsl hd"><span></span>${days.map((d) => `<span class="${d === t ? "now" : ""}"><b>${Number(d.slice(8))}</b> ${dowShort(d)}</span>`).join("")}</div>
      ${ex.some(Boolean) ? `<div class="hsl ex"><span class="muted small">Okazje i newslettery</span>${ex.map((x) => `<span>${x}</span>`).join("")}</div>` : ""}${chs.map(row).join("") || `<p class="muted">Brak aktywnych kanałów.</p>`}</div>`;
  }

  /* ---------- Miesiąc ---------- */
  function monthGrid(vs, ym) {
    const t = D.today(); const extra = dayExtras(); let out = D.DOWS.map((d) => `<div class="hsdw">${d.toLowerCase()}</div>`).join("");
    const end = D.addDays(D.weekStart(D.monthEnd(ym)), 6);
    for (let d = D.weekStart(D.monthStart(ym)); d <= end; d = D.addDays(d, 1)) {
      const list = vs.filter((v) => v.date === d); const show = list.length > 3 ? list.slice(0, 2) : list; const one = list.length === 1;
      out += `<div class="hsm${d === t ? " now" : ""}${d.startsWith(ym) ? "" : " out"}${list.length ? "" : " free"}${one ? " one" : ""}" data-drop="day:${d}"><div class="hsmh"><span class="n">${Number(d.slice(8))}</span>${addBtn(d)}</div>${extra(d)}
        ${show.map((v) => `<div ${attrs(v, "hsq")}><i class="x"></i><span class="t">${esc(soft(R().postTitle(v)))}</span>${one ? `<span class="f">${U.mono(chOf(v), "sm")}<b>${esc(v.time || "")}</b>${warn(v)}</span>` : ""}</div>`).join("")}
        ${list.length > show.length ? `<button class="hsmore" data-act="cal-more" data-date="${d}">i jeszcze ${list.length - show.length}</button>` : ""}</div>`;
    }
    return `<div class="hsg">${out}</div><div class="hsdots"><span class="s-miss">Do uzupełnienia</span><span class="s-ok">Gotowy</span><span class="s-pub">Opublikowany</span><span class="s-late">Po terminie</span></div>`;
  }
  function mix(vs) {
    const g = groups(vs); if (!vs.length) return "";
    return `<section class="card hsmix"><h2>${byKanal() ? "Gdzie publikujemy" : "O czym piszemy"} w tym miesiącu</h2><div class="bar" aria-hidden="true">${g.filter((x) => x.n).map((x) => `<i style="--c:${esc(x.color)};--n:${x.n}" title="${esc(x.name)}: ${x.n}"></i>`).join("")}</div>
      <div class="hslg">${g.map((x) => `<span style="--c:${esc(x.color)}">${esc(x.name)} <b>${x.n}</b></span>`).join("")}</div><p class="muted small">Liczba publikacji. Post na dwóch kanałach liczy się dwa razy.</p></section>`;
  }

  /* ---------- podgląd i Bank tematów ---------- */
  function preview(v) {
    if (!v) return `<h2>Brak postów w tym okresie</h2><p class="muted">Dodaj post albo przeciągnij temat z banku na wybrany dzień.</p><div class="btnrow"><button class="zb" data-act="quick-post">Dodaj post</button></div>`;
    const p = R().get("posts", v.postId) || {}; const pil = pilOf(v); const ch = chOf(v); const r = RL().readiness(v); const s = RL().planState(v); const a = R().get("assets", (v.assetIds || [])[0]);
    const smm = R().role() !== "przelozony"; const planned = ["zatwierdzony", "zaplanowany"].includes(v.status); const open = `post/${v.postId}?v=${v.id}`;
    const url = v.publishedUrl && /^https?:\/\//i.test(v.publishedUrl) ? v.publishedUrl : "";
    let main = "";
    if (s === "pub") main = url ? `<a class="zb" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Zobacz opublikowany post</a>` : "";
    else if (s === "off" || !smm) main = "";
    else if (planned && v.date <= D.today()) main = `<button class="zb" data-act="ver-publish" data-id="${v.id}">Potwierdź publikację</button>`;
    else if (!r.text) main = `<button class="zb" data-route="${open}">Uzupełnij opis</button>`;
    else if (!planned && r.gfx && !RL().approval()) main = `<button class="zb" data-act="ver-schedule" data-id="${v.id}">Oznacz jako zaplanowany</button>`;
    const gfx = ["pub", "off"].includes(s) ? "" : (v.assetIds || []).length ? `<p class="hsgfx">✓ Grafika jest w Bibliotece materiałów</p>` : U.gfxCheck(v.gfxReady, `data-act-change="cal-gfx" data-id="${v.id}" ${smm ? "" : "disabled"}`);
    return `<div class="hstl" style="--c:${colorOf(v)}">${a ? `<span class="th">${U.thumb(a)}</span>` : ""}<b>${esc(pil ? pil.name : "Bez filaru")}</b><span>${esc(v.format)}</span></div>
      <div class="hspb"><h2>${esc(p.title || "Bez tytułu")}</h2><div class="m"><span class="ch">${U.mono(ch, "sm")}<span>${esc(ch.name || "")}, ${dowShort(v.date)} ${D.fmtDay(v.date)}${v.time ? `, ${esc(v.time)}` : ""}</span></span><span class="hst s-${s}">${esc(stateLabel(v))}</span></div>
      <p class="tx${r.text ? "" : " muted"}">${r.text ? U.nl2br(v.text.trim()) : "Opis jeszcze nie jest gotowy."}</p>${RL().warnings(v).map((w) => `<p class="hswarn">${esc(w)}</p>`).join("")}${gfx}
      <div class="btnrow">${main}<button class="zb q" data-route="${open}">Otwórz kartę posta</button></div></div>`;
  }
  function bank() {
    const ts = topics(RL().brandFilter());
    return `<aside class="card hsbank"><div class="cardhead"><h2>Bank tematów</h2><button class="btn ghost small" data-act="quick-topic">Dodaj temat</button></div><p class="muted small">Przeciągnij temat na dzień, a powstanie post. Temat zostaje w banku.</p>
      <div class="hsbl" tabindex="0" role="region" aria-label="Lista tematów">${ts.length ? ts.map((t) => `<div class="hstp" draggable="true" data-drag="topic:${t.id}" title="${esc(t.description || "")}"><span><b>${esc(t.title)}</b>${(t.postIds || []).length ? `<small>w planie, postów: ${t.postIds.length}</small>` : t.priority === "wysoki" ? `<small>wysoki priorytet</small>` : ""}</span></div>`).join("") : `<p class="muted small">Bank jest pusty.</p>`}</div></aside>`;
  }
  /* Wybrany post: kliknięty, a gdy go nie ma w okresie, najbliższy nieopublikowany od dziś. */
  function pickSel(list) {
    const st = S(); const cur = list.find((v) => v.id === st.calSel); if (cur) return cur;
    const t = D.today(); const v = list.find((x) => x.date >= t && !["pub", "off"].includes(RL().planState(x))) || list.find((x) => RL().planState(x) === "late") || list[list.length - 1] || null;
    st.calSel = v ? v.id : ""; return v;
  }

  CT.views["studio/harmonogram"] = () => {
    const st = S(); const t = D.today();
    if (!st.calMonth) st.calMonth = t.slice(0, 7);
    if (!st.calWeek) st.calWeek = D.weekStart(t);
    const all = versions();
    if (st.calMode === "pipeline") return header("pipeline") + U.pipelineHtml(all);
    if (st.calMode === "list") {
      const any = ["ready", "late"].includes(st.calStatus); const base = all.filter((v) => any || v.date.startsWith(st.calMonth)); const rows = base.filter((v) => !st.calPick || RL().planState(v) === st.calPick);
      const body = rows.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>Data</th><th>Godz.</th><th>Temat</th><th>Kanał</th><th>Format</th><th>Status</th><th>Uwagi</th></tr></thead><tbody>
        ${rows.map((v) => `<tr data-route="post/${v.postId}?v=${v.id}" class="click${v.status === "anulowany" ? " cancelled" : ""}${RL().readiness(v).gap ? " gaprow-" + RL().readiness(v).level : ""}"><td>${D.fmtDay(v.date)}</td><td>${esc(v.time || "")}</td><td><b>${esc(R().postTitle(v))}</b></td><td>${U.chTag(R().get("channels", v.channelId))}</td><td>${esc(v.format)}</td><td>${U.badge(RL().displayStatus(v))}</td><td class="small">${esc(RL().warnings(v).concat(RL().issues(v)).join(" "))}</td></tr>`).join("")}
        </tbody></table></div>` : U.empty(st.calPick || st.calStatus ? "Brak postów dla wybranego filtra." : "Brak postów w tym miesiącu.", `<button class="btn primary" data-act="quick-post">Dodaj post</button>`);
      return header(any ? "wszystkie terminy" : D.monthLabel(st.calMonth).toLowerCase(), base) + body;
    }
    if (st.calMode === "week") {
      const ws = st.calWeek; const we = D.addDays(ws, 6); const wk = all.filter((v) => v.date >= ws && v.date <= we); const sel = pickSel(wk);
      return header(periodLabel(ws, we), wk) + legend(wk) + (lanes() ? weekLanes(wk, ws) : weekDays(wk, ws)) + `<div class="hs2"><section class="card hspv" id="cal-pv" aria-live="polite">${preview(sel)}</section>${bank()}</div>`;
    }
    const mo = all.filter((v) => v.date.startsWith(st.calMonth)); const sel = pickSel(mo);
    return header(D.monthLabel(st.calMonth).toLowerCase(), mo) + `<div class="hsml"><div>${monthGrid(all, st.calMonth)}${mix(mo.filter((v) => v.status !== "anulowany"))}</div><div class="hsside"><section class="card hspv col" id="cal-pv" aria-live="polite">${preview(sel)}</section>${bank()}</div></div>`;
  };

  /* ---------- akcje ---------- */
  const act = (name, fn) => { CT.actions[name] = (el, e) => { fn(S(), el, e); CT.render(); }; };
  const keepFocus = (sel) => { const e = document.querySelector(sel); if (e) e.focus({ preventScroll: true }); };
  act("cal-mode", (s, el) => { s.calMode = el.dataset.mode; });
  act("cal-prev", (s) => { if (s.calMode === "week") s.calWeek = D.addDays(s.calWeek, -7); else s.calMonth = D.addMonths(s.calMonth, -1); });
  act("cal-next", (s) => { if (s.calMode === "week") s.calWeek = D.addDays(s.calWeek, 7); else s.calMonth = D.addMonths(s.calMonth, 1); });
  act("cal-today", (s) => { s.calMonth = D.today().slice(0, 7); s.calWeek = D.weekStart(D.today()); s.calSel = ""; });
  act("cal-status", (s, el) => { s.calStatus = el.value; });
  act("cal-brand", (s, el) => { s.calBrand = el.value; });
  act("cal-cancelled", (s, el) => { s.calShowCancelled = el.checked; });
  act("cal-clear", (s) => { s.calStatus = ""; s.calBrand = ""; s.calShowCancelled = false; });
  act("cal-filters", (s) => { s.calFilters = !s.calFilters; });
  act("cal-more", (s, el) => { s.calMode = "week"; s.calWeek = D.weekStart(el.dataset.date); });
  CT.actions["cal-pickstate"] = (el) => { const s = S(); const k = el.dataset.k; s.calPick = s.calPick === k ? "" : k; CT.render(); keepFocus(`[data-act="cal-pickstate"][data-k="${k}"]`); };
  CT.actions["cal-layout"] = (el) => R().setSettings({ calLayout: el.dataset.v });
  CT.actions["cal-color"] = (el) => R().setSettings({ calColor: el.dataset.v });
  CT.actions["cal-help"] = () => U.dialog(`<h2>Jak działa Harmonogram</h2><div class="howto plain">${U.howtoSteps()}</div><div class="dfoot"><span class="grow"></span><button class="btn primary" data-act="dlg-close">Zamknij</button></div>`, { wide: true });
  CT.actions["cal-add"] = (el) => { S().newPostDate = el.dataset.date; CT.go("post/new"); };
  /* Wybór posta podmienia tylko podgląd, bez przerysowania strony: nie gubi przewinięcia ani fokusu. */
  CT.actions["cal-sel"] = (el) => {
    const s = S(); const v = R().get("versions", el.dataset.id); const box = document.getElementById("cal-pv"); if (!v || !box) return;
    s.calSel = v.id; document.querySelectorAll(".hsk.sel").forEach((x) => x.classList.remove("sel")); el.classList.add("sel");
    box.innerHTML = preview(v); U.hydrate(box);
    const r = box.getBoundingClientRect(); const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (r.top > innerHeight - 160 || r.top < 0) box.scrollIntoView({ block: innerWidth <= 860 ? "start" : "nearest", behavior: calm ? "auto" : "smooth" });
  };
  CT.actions["cal-gfx"] = (el) => { S().calSel = el.dataset.id; R().setGfxReady(el.dataset.id, el.checked); keepFocus('[data-act-change="cal-gfx"]'); };

  /* Nowy post z tematu na wybrany dzień i kanał. */
  function placeTopic(id, day, chId) {
    const tp = R().get("topics", id); const ch = R().get("channels", chId); if (!tp || !ch) return;
    const { post, versions: vs } = R().createPost({ title: tp.title, brandId: tp.brandId || ch.brandId, pillarId: tp.pillarId, goal: tp.goal, concept: [tp.description, tp.hook].filter(Boolean).join("\n\nHook: "), topicId: tp.id }, [{ channelId: chId, format: "Post", date: day }]);
    S().calSel = vs[0].id; CT.render();
    U.toast(`Utworzono post „${post.title}” na ${D.fmtDay(day)} (${ch.name}).`, { label: "Otwórz", fn: () => CT.go(`post/${post.id}?v=${vs[0].id}`) });
  }
  CT.actions["cal-gap"] = (el) => {
    const { id, ch, date } = el.dataset;
    if (id) { placeTopic(id, date, ch); return; }
    S().newPostPrefill = { channelIds: [ch] }; S().newPostDate = date; CT.go("post/new");
  };
  function moveTo(id, day, note = "") {
    const v = R().get("versions", id); if (!v) return;
    if (v.date === day) { if (note) U.toast("Przeciąganie zmienia datę. Kanał zmienisz w karcie posta."); return; }
    if (locked(v)) { U.toast("Opublikowanego posta nie można przenieść."); return; }
    const prev = v.date; S().calSel = id; R().moveVersion(id, day);
    const w = RL().warnings(R().get("versions", id));
    U.toast(`Przeniesiono na ${D.fmtDay(day)}.${note}${w.length ? " Uwaga: " + w[0] : ""}`, { label: "Cofnij", fn: () => { const now = R().get("versions", id); if (now && now.date === day) R().moveVersion(id, prev); } });
  }
  CT.dropHandlers = CT.dropHandlers || {};
  CT.dropHandlers.day = (kind, id, day) => {
    if (kind === "version") { moveTo(id, day); return; }
    if (kind !== "topic") return;
    const tp = R().get("topics", id); if (!tp) return;
    const on = R().list("channels", (c) => c.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
    const chId = RL().channelFilter() || (tp.channelIds || []).find((x) => on.some((c) => c.id === x)) || (on[0] && on[0].id);
    if (!chId) { U.toast("Najpierw dodaj aktywny kanał w Ustawieniach."); return; }
    placeTopic(id, day, chId);
  };
  CT.dropHandlers.lane = (kind, id, zone) => {
    const [day, chId] = zone.split("|");
    if (kind === "topic") { placeTopic(id, day, chId); return; }
    const v = kind === "version" && R().get("versions", id); if (v) moveTo(id, day, v.channelId === chId ? "" : " Kanał zostaje bez zmian.");
  };
})();
