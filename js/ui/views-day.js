/* Mój dzień (dashboard/przeglad, ekran startowy) i góra Mapy tygodnia (U.weekMap, używana w dashboard/zadania).
   Dane tylko przez CT.rules (dayAgenda, closedIn, weekLanes, weekProgress), zapis przez CT.repo i U.setTaskStatus. */
(() => {
  const U = CT.ui; const D = CT.dates; const R = () => CT.repo; const RL = () => CT.rules; const esc = U.esc;
  const st = () => (U.state.day = U.state.day || { cap: "", week: 0, map: 0, more: {} });
  const h = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
  const cutT = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };
  const TICK = '<svg viewBox="0 0 16 16" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';

  /* ---------- wspólne elementy ---------- */
  const open = (x) => (x.route ? `data-route="${esc(x.route)}"` : `data-act="${x.kind === "team" ? "tm-edit" : "tk-open"}" data-id="${x.id}"`);
  const flags = (x) => `${x.priority === "A+" ? ' <i class="zflag" title="Priorytet A+: strategiczne">A+</i>' : ""}${x.hard ? ' <i class="zflag hard" title="Nieprzekładalne bez zgody">!</i>' : ""}`;
  /* odhaczone wraca do statusu sprzed „Wykonane” (z historii zadania) */
  const prevStatus = (id) => { const e = (R().get("tasks", id).history || []).filter((x) => x.type === "zmiana_statusu" && x.to === "wykonane").pop(); return (e && e.from) || "w_realizacji"; };
  const check = (id, title, done) => `<button class="zck" data-act="tk-status" data-id="${id}" data-val="${done ? prevStatus(id) : "wykonane"}" aria-pressed="${done}" aria-label="${done ? "Cofnij wykonanie" : "Oznacz jako wykonane"}: ${esc(title)}">${TICK}</button>`;
  const row = (x, lead, sub, tail = "", late = false) => `<li class="zr${x.done ? " done" : ""}">${lead}<button class="zm" ${open(x)}><b>${esc(x.title)}${flags(x)}</b><small${late ? ' class="late"' : ""}>${esc(sub)}</small></button>${tail}</li>`;
  const list = (key, rows, max) => { const ul = (l) => `<ul class="zl">${l.join("")}</ul>`;
    return ul(rows.slice(0, max)) + (rows.length > max ? `<details class="zmore" data-more="${key}"${st().more[key] ? " open" : ""}><summary>Pokaż pozostałe (${rows.length - max})</summary>${ul(rows.slice(max))}</details>` : ""); };
  const none = (t) => `<p class="zempty">${t}</p>`;
  const pic = (assetId, cls) => { const a = R().get("assets", assetId); return a && ["image", "video"].includes(a.type) ? U.thumb(a, cls) : ""; };
  /* Znaki platform przy publikacji. Ten sam post na kilku platformach to jeden wiersz z kilkoma znakami. Nazwy kanałów są w tekście obok. */
  const signs = (plats) => (plats || []).map(U.platBadge).join("");
  const mark = (plats, img = "") => `<span class="zim${img ? " has" : (plats || []).length > 1 ? " many" : ""}">${img}${signs(plats)}</span>`;
  const ini = (name) => name.split(/\s+/).map((w) => w.charAt(0)).join("").slice(0, 2).toUpperCase();
  const ring = (name, load, cap) => `<span class="zav${load > cap ? " over" : ""}" style="--p:${Math.min(100, Math.round((load / cap) * 100))}" aria-hidden="true"><i>${esc(ini(name))}</i></span>`;
  /* Szybki zapis. Treść zostaje w stanie widoku, żeby przerysowanie jej nie skasowało. Rodzaj wybiera użytkowniczka, nic nie jest sortowane samo. */
  const capture = () => `<div class="zcap"><label for="zcap">Co masz w głowie?</label><textarea id="zcap" rows="2" placeholder="Zadanie, pomysł na post, sprawa dla zespołu">${esc(st().cap)}</textarea><div role="group" aria-label="Zapisz jako"><small>Zapisz jako</small><button class="zb q" data-act="cap-save" data-kind="task">Zadanie</button><button class="zb q" data-act="cap-save" data-kind="topic">Temat posta</button><button class="zb q" data-act="cap-save" data-kind="team">Dla zespołu</button></div></div>`;
  document.addEventListener("input", (e) => { if (e.target.id === "zcap") st().cap = e.target.value; });
  CT.actions["cap-save"] = (el) => {
    const raw = st().cap.trim(); if (!raw) { U.toast("Najpierw wpisz treść."); const f = document.getElementById("zcap"); if (f) f.focus(); return; }
    const [first, ...rest] = raw.split("\n"); const title = first.trim(); const more = rest.join("\n").trim(); const kind = el.dataset.kind; st().cap = "";
    if (kind === "topic") {
      const cf = RL().channelFilter();
      const t = R().add("topics", { title, description: more, status: "nowy", priority: "sredni", targets: ["social"], brandId: RL().brandFilter() || "", channelIds: cf ? [cf] : [], nlListIds: [], postIds: [], nlIds: [] }, "tp");
      U.toast("Zapisano w Banku tematów.", { label: "Uzupełnij", fn: () => CT.forms.topic(R().get("topics", t.id)) }); return;
    }
    const team = kind === "team";
    const t = R().saveTask(null, team ? { team: true, title, effect: more, status: "w_kolejce" } : { title, description: more, status: "w_kolejce", owner: R().settings().role });
    U.toast(team ? "Zapisano w Team, do przydzielenia." : "Zapisano w Moich zadaniach.", { label: team ? "Przydziel" : "Uzupełnij", fn: () => CT.actions[team ? "tm-edit" : "tk-open"]({ dataset: { id: t.id } }) });
  };
  document.addEventListener("toggle", (e) => { const k = e.target.dataset && e.target.dataset.more; if (k) st().more[k] = e.target.open; }, true);
  const LEG = '<div class="zlg"><span class="t">Moje zadania</span><span class="s">Publikacje</span><span class="g">Team</span></div>';
  const nav = (key, off, label) => `<span class="zwn"><button class="icon" data-act="day-week" data-key="${key}" data-to="${off - 1}" aria-label="Poprzedni tydzień">‹</button>${off ? `<button class="zb q" data-act="day-week" data-key="${key}" data-to="0">Ten tydzień</button>` : ""}<button class="icon" data-act="day-week" data-key="${key}" data-to="${off + 1}" aria-label="Następny tydzień">›</button></span>`;
  CT.actions["day-week"] = (el) => { st()[el.dataset.key] = Number(el.dataset.to); CT.render(); };
  const range = (a) => { const b = D.addDays(a, 6); return a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${D.fmtDay(b)}` : `${D.fmtDay(a)} – ${D.fmtDay(b)}`; };

  /* ---------- Mój dzień ---------- */
  function hero(A, done) {
    const t = D.today(); const hour = Number(D.nowTime().slice(0, 2)); const evening = hour >= 18 || hour < 5; const left = A.late.length + A.today.length; const total = left + done;
    const dn = D.DOW_FULL[D.dow(t)]; const all = total > 0 && !left;
    const second = all ? "na dziś wszystko" : evening && done ? "tyle dziś zrobione" : `oto ${dn.endsWith("a") ? "Twoja" : "Twój"} ${dn}`;
    const off = !!R().settings().sceneOff; const eve = evening || isDark();
    const sum = total ? `${done} z ${total} ${U.plural(total, "sprawy", "spraw", "spraw")} za Tobą${A.late.length ? `, ${A.late.length} po terminie` : ""}` : "Na dziś nic nie zaplanowano";
    /* „Światło na ścianie”: grafika (img/baner-*.svg) jest tłem z CSS, klasa eve wybiera wersję ciemną (po 18 i w trybie ciemnym) */
    return `<section class="zhero${eve ? " eve" : ""}${off ? " off" : ""}"><div class="tx"><h1>${evening ? "Dobry wieczór" : "Dzień dobry"}, <span>${second}</span></h1><p>${sum}</p></div><div class="zhacts"><button class="zfold" data-act="day-plan">Kopiuj plan dnia</button><button class="zfold" data-act="day-scene" aria-pressed="${off}">${off ? "Pokaż grafikę" : "Zwiń"}</button></div></section>`;
  }
  /* Plan dnia jako tekst: te same dane co ekran (dayAgenda). Zakres z Ustawienia > Przypomnienia (settings.briefing.scope). */
  U.dayPlan = () => {
    const t = D.today(); const A = RL().dayAgenda(); const sc = R().settings().briefing.scope || {}; const pub = (x) => x.kind !== "task"; const t2 = D.addDays(t, 2);
    const line = (x, d) => `- ${d ? `${D.fmtDay(x.date)}: ` : ""}${x.title} (${[x.person, ...x.sub.split(" · ")].filter(Boolean).join(", ")})${(x.steps || []).filter((s) => !s.done).map((s) => `\n  - ${s.title}${s.late ? ` (zaległy od ${D.fmtNear(s.late)})` : ""}`).join("")}`;
    const secs = [["late", "Po terminie", A.late.map((x) => line(x))], ["today", "Publikacje na dziś", A.today.filter(pub).map((x) => line(x))], ["tasks", "Zadania na dziś", A.today.filter((x) => !pub(x)).map((x) => line(x))],
      ["team", "Zespół, czeka na mnie", A.team.map((x) => line(x))], ["next2", "Kolejne 2 dni", A.week.filter((x) => x.date <= t2).map((x) => line(x, true))]].filter(([k, , l]) => sc[k] !== false && l.length);
    return [`Plan dnia: ${D.DOW_FULL[D.dow(t)]}, ${D.fmtFull(t)}`, "", ...(secs.length ? secs.flatMap(([, n, l]) => [n + ":", ...l, ""]) : ["Na dziś nic nie zaplanowano."])].join("\n").trim();
  };
  CT.actions["day-plan"] = async () => {
    const txt = U.dayPlan(); let ok = true; try { await navigator.clipboard.writeText(txt); } catch (e) { ok = false; }
    U.dialog(`<h2>${ok ? "Plan dnia skopiowany" : "Plan dnia"}</h2><p class="muted">${ok ? "Możesz go wkleić do wiadomości albo notatek." : "Przeglądarka nie pozwoliła skopiować tekstu. Zaznacz go i skopiuj ręcznie."} Zakres ustawisz w Ustawienia > Przypomnienia.</p><textarea class="copybox" rows="14" readonly aria-label="Plan dnia">${esc(txt)}</textarea><div class="dfoot"><span class="grow"></span><button class="btn primary" data-act="dlg-close">Zamknij</button></div>`, { wide: true });
  };
  CT.actions["day-scene"] = () => R().setSettings({ sceneOff: !R().settings().sceneOff });
  /* kroki na dziś pod zadaniem, do odhaczenia bez wchodzenia w zadanie */
  const steps = (x) => ((x.steps || []).length ? `<li class="zst"><ul>${x.steps.map((s) => `<li class="${s.done ? "done" : ""}"><button class="zck" data-act="tk-step" data-id="${x.id}" data-sid="${s.id}" aria-pressed="${s.done}" aria-label="${s.done ? "Cofnij odhaczenie kroku" : "Oznacz krok jako zrobiony"}: ${esc(s.title)}">${TICK}</button><span>${esc(s.title)}${s.late ? `<small class="late">Zaległy od ${D.fmtNear(s.late)}</small>` : ""}</span></li>`).join("")}</ul></li>` : "");
  function tasksPanel(A, closed) {
    const cur = [...A.late, ...A.today].filter((x) => x.kind === "task"); const next = A.week.filter((x) => x.kind === "task");
    const rows = cur.map((x) => row(x, check(x.id, x.title, false), x.sub, "", x.date < D.today()) + steps(x));
    const show = cur.length ? [] : next.slice(0, 3).map((x) => row(x, check(x.id, x.title, false), `${D.fmtDay(x.date)} · ${x.sub}`));
    const dn = closed.tasks.map((k) => row({ kind: "task", id: k.id, title: k.title, done: true }, check(k.id, k.title, true), "Wykonane dziś"));
    return `<section class="zp t"><div class="zh"><h2>Moje zadania</h2><a href="#/zadania/lista">${cur.length ? `${cur.length} na dziś` : "Wszystkie"}</a></div>
      <div class="zin">${cur.length || (dn.length && !next.length) ? "" : none(next.length ? "Na dziś nic. Najbliższe:" : "Na dziś nic. Dzień wybierzesz przy kroku na liście zadań albo w „Plan realizacji” na karcie.")}${rows.length + show.length + dn.length ? list("tasks", [...rows, ...show, ...dn], 6) : ""}</div>${capture()}</section>`;
  }
  function socialPanel(A, closed) {
    const t = D.today(); const all = [...A.late, ...A.today, ...A.week].filter((x) => x.kind !== "task"); const lead = all.find((x) => x.kind === "post" && x.date >= t) || all.find((x) => x.kind === "post");
    const when = (d) => (d === t ? "Dziś" : d === D.addDays(t, 1) ? "Jutro" : D.fmtDay(d)); const img = (x, cls) => { const v = x.kind === "post" ? R().get("versions", x.id) : null; return v ? pic((v.assetIds || [])[0], cls) : ""; };
    const pubNow = lead && lead.ok && lead.date <= t && R().role() !== "przelozony";
    const big = lead ? `<article class="znx">${img(lead, "")}<div class="c">${mark(lead.plats)}<span><b>${esc(lead.title)}</b><small${lead.date < t ? ' class="late"' : ""}>${when(lead.date)} · ${esc(lead.sub)}</small></span>${pubNow ? `<button class="zb" data-act="ver-publish" data-id="${lead.id}">Potwierdź publikację</button>` : `<button class="zb" data-route="${esc(lead.route)}">Otwórz post</button>`}</div></article>` : "";
    const rows = all.filter((x) => x !== lead).map((x) => row(x, mark(x.plats, img(x, "")), `${when(x.date)} · ${x.sub}`, "", x.date < t));
    const dn = [...closed.posts.map((v) => row({ route: `post/${v.postId}?v=${v.id}`, title: R().postTitle(v), done: true }, mark([(R().get("channels", v.channelId) || {}).platform].filter(Boolean), pic((v.assetIds || [])[0], "")), "Opublikowane dziś")), ...closed.newsletters.map((n) => row({ route: `newsletter/plan?nl=${n.id}`, title: n.title, done: true }, mark(["newsletter"]), "Wysłane dziś"))];
    return `<section class="zp s"><div class="zh"><h2>Social media</h2><a href="#/studio/harmonogram">${all.length ? `${all.length} do ${D.fmtDay(D.addDays(t, 7))}` : "Harmonogram"}</a></div>${big}${rows.length + dn.length ? `<div class="zin">${list("social", [...rows, ...dn], lead ? 3 : 6)}</div>` : ""}${all.length + dn.length ? "" : `<div class="zin">${none("Brak publikacji w najbliższych 7 dniach.")}<button class="zb" data-act="quick-post">Dodaj post</button></div>`}</section>`;
  }
  function teamPanel(A) {
    const btn = (x) => (x.check ? `<button class="zb q" data-act="tm-status" data-id="${x.id}" data-val="wykonane" aria-label="Sprawdzone, oznacz jako wykonane: ${esc(x.title)}">Sprawdzone</button>` : `<button class="zb q" data-act="tm-edit" data-id="${x.id}" aria-label="${x.assign ? "Przydziel" : "Otwórz"}: ${esc(x.title)}">${x.assign ? "Przydziel" : "Otwórz"}</button>`);
    const rows = A.team.map((x) => row(x, "", [x.person, x.sub].filter(Boolean).join(" · "), btn(x), x.rank === 1));
    return `<section class="zp g"><div class="zh"><h2>Team</h2><a href="#/team/tablica">${A.team.length ? `${A.team.length} ${U.plural(A.team.length, "czeka", "czekają", "czeka")} na Ciebie` : "Tablica"}</a></div>
      ${A.load.length ? `<div class="zppl">${A.load.map((m) => `<div>${ring(m.name, m.h, m.cap)}<span><b>${esc(m.name)}</b><small class="${m.h > m.cap ? "late" : ""}">${h(m.h)} z ${h(m.cap)} h</small></span></div>`).join("")}</div>` : ""}
      <div class="zin">${rows.length ? list("team", rows, 4) : none(A.load.length ? "Nic nie czeka na Twoją decyzję." : "Dodaj osoby w zakładce Team, a zobaczysz tu ich obciążenie i sprawy do decyzji.")}</div></section>`;
  }
  const chip = (x, k) => `<button class="zit ${k}${x.done ? " done" : ""}" ${open({ ...x, kind: k === "g" ? "team" : "task" })} title="${esc([x.title, (x.where || []).join(", ")].filter(Boolean).join(" · "))}"${(x.where || []).length ? ` aria-label="${esc(`${x.label || x.title}, ${x.where.join(", ")}${x.done ? ", zamknięte" : ""}`)}"` : ""}>${(x.plats || []).length ? `<i class="zpfs">${signs(x.plats)}</i>` : ""}${x.assetId ? pic(x.assetId, "") : ""}<span>${esc(cutT(x.label || x.title, 44))}</span></button>`;
  function weekTiles() {
    const t = D.today(); const a = D.addDays(D.weekStart(t), 7 * st().week); const L = RL().weekLanes(a); const on = (l, d) => l.filter((x) => x.from <= d && x.to >= d);
    const day = (i) => { const d = D.addDays(a, i); const items = [...on(L.posts, d).map((x) => chip({ ...x, label: `${x.time ? x.time + " " : ""}${x.title}` }, "s")), ...on(L.mine, d).map((x) => chip({ ...x, label: `${x.due === d ? "Termin: " : ""}${x.title}` }, "t")), ...L.people.flatMap((m) => on(m.bars, d).map((x) => chip({ ...x, label: `${m.name}: ${x.title}` }, "g")))];
      return `<div class="zdy${d === t ? " now" : ""}${items.length ? "" : " off"}"><h3>${esc(cap(D.DOW_FULL[D.dow(d)]))}<small>${d === t ? "dziś" : Number(d.slice(8))}</small></h3>${items.slice(0, 4).join("")}${items.length > 4 ? `<a class="zplus" href="#/dashboard/zadania">+ ${items.length - 4} ${U.plural(items.length - 4, "sprawa", "sprawy", "spraw")}</a>` : ""}</div>`; };
    return `<section class="zweek"><div class="zh"><h2>Tydzień ${range(a)}</h2>${LEG}${nav("week", st().week)}</div><div class="zwk">${[0, 1, 2, 3, 4, 5, 6].map(day).join("")}</div></section>`;
  }
  CT.views["dashboard/przeglad"] = () => {
    const t = D.today(); const A = RL().dayAgenda(); const closed = RL().closedIn(t, t); const cf = RL().channelFilter(); const gaps = RL().rhythmGaps(D.weekStart(t)).length;
    const foot = [A.noPlan ? `<a href="#/dashboard/zadania">Zadania w realizacji bez planu i terminu: ${A.noPlan}</a>` : "", gaps ? `<a href="#/dashboard/start">Kanały poniżej minimum w tym tygodniu: ${gaps}</a>` : ""].filter(Boolean).join("");
    return `${hero(A, closed.n)}
      ${cf ? `<div class="notice zflt"><span>Posty tylko z kanału <b>${esc(R().chName(cf))}</b>. Zadania i zespół widzisz w całości.</span><button class="btn small ghost" data-act="set-channel" data-id="all">Pokaż wszystkie kanały</button></div>` : ""}
      <div class="z3">${tasksPanel(A, closed)}${socialPanel(A, closed)}${teamPanel(A)}</div>${U.runStrip()}${U.reviewBanner()}${weekTiles()}${foot ? `<p class="zfoot">${foot}</p>` : ""}`;
  };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (/^#\/dashboard\/przeglad/.test(location.hash)) CT.render(); });

  /* ---------- Mapa tygodnia ---------- */
  /* na wąskim ekranie mapa przewija się do dzisiejszego dnia */
  U.weekMapToday = () => { const s = document.querySelector(".zscroll"); const n = s && s.querySelector(".hd .now"); if (n && s.scrollWidth > s.clientWidth) s.scrollLeft = n.offsetLeft - s.querySelector(".who").offsetWidth - s.offsetLeft - 8; };
  U.weekMapStart = () => D.addDays(D.weekStart(D.today()), 7 * st().map);
  U.weekMap = () => {
    const t = D.today(); const a = U.weekMapStart(); const L = RL().weekLanes(a); const W = RL().weekProgress(a); const A = RL().dayAgenda(); const top = RL().weekTasks(a).slice(0, 3); const cur = st().map === 0;
    const c = 2 * Math.PI * 38; const p = W.total ? W.done / W.total : 0; const col = (d) => RL().dayDiff(d, a) + 2;
    const today = (n) => (t >= a && t <= D.addDays(a, 6) ? `<span class="tdy" style="grid-column:${col(t)};grid-row:1/span ${n}"></span>` : "");
    /* układanie pasków w rzędach: pasek trafia do pierwszego rzędu, w którym się mieści */
    const pack = (bars) => { const ends = []; const out = bars.slice().sort((x, y) => x.from.localeCompare(y.from) || y.to.localeCompare(x.to)).map((x) => { let r = ends.findIndex((e) => e < x.from); if (r < 0) r = ends.length; ends[r] = x.to; return { ...x, r: r + 1 }; }); return { out, n: Math.max(1, ends.length) }; };
    const bar = (x, k) => { const miss = x.miss && x.miss.length ? x.miss.join(", ") : ""; const txt = k === "s" ? `${x.time ? x.time + " " : ""}${x.title}` : x.title;
      const tip = [x.title, (x.where || []).join(", "), x.time, miss, x.due ? `termin ${D.fmtDay(x.due)}` : "", x.done ? "zamknięte" : ""].filter(Boolean).join(" · ");
      return `<button class="zit ${k}${x.done ? " done" : ""}${x.late || (miss && x.from < t) ? " late" : ""}" style="grid-column:${col(x.from)}/${col(x.to) + 1};grid-row:${x.r}" ${open({ ...x, kind: k === "g" ? "team" : "task" })} title="${esc(tip)}" aria-label="${esc(tip)}">${x.platform ? U.platBadge(x.platform) : ""}${x.assetId ? pic(x.assetId, "") : ""}<span>${esc(cutT(txt, x.from === x.to ? 38 : 90))}${x.due ? ` <em>termin${x.from === x.to ? "" : " " + Number(x.due.slice(8))}</em>` : ""}${miss ? ` <em>${esc(miss)}</em>` : ""}</span></button>`; };
    const lane = (icon, name, sub, late, bars, k, hours, cap) => { const { out, n } = pack(bars); const hr = hours && hours.some((x) => x > 0) ? hours.map((x, i) => (x > 0 ? `<span class="zhr${x > cap ? " late" : ""}" style="grid-column:${i + 2};grid-row:${n + 1}">${h(x)} h</span>` : "")).join("") : ""; const rows = n + (hr ? 1 : 0);
      return `<div class="zln">${today(rows)}<span class="who" style="grid-row:1/span ${rows}">${icon}<span>${esc(name)}<small class="${late ? "late" : ""}">${esc(sub)}</small></span></span>${out.map((x) => bar(x, k)).join("")}${hr}</div>`; };
    const ico = (k, d) => `<span class="zic ${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg></span>`;
    const nPub = L.pubs.length; const noMat = L.pubs.filter((x) => x.miss.length).length; const lateN = L.mine.filter((x) => x.late).length;
    const free = cur ? A.load.filter((m) => m.h < m.cap).sort((x, y) => (y.cap - y.h) - (x.cap - x.h))[0] : null;
    return `<header class="zt"><div><h1>Mapa tygodnia, <span>${range(a)}</span></h1><p>Ty, publikacje i zespół na jednej osi</p></div>${nav("map", st().map)}</header>
      <div class="ztop"><section class="zdk"><h2>${cur ? "Ten tydzień" : "Wybrany tydzień"}</h2><div class="rg"><svg viewBox="0 0 92 92" aria-hidden="true"><circle cx="46" cy="46" r="38" fill="none" stroke="#5D3552" stroke-width="9"/>${p ? `<circle cx="46" cy="46" r="38" fill="none" stroke="#F3C6D0" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 46 46)"/>` : ""}</svg><span><b>${W.done} z ${W.total}</b><small>Twoich spraw zamkniętych</small></span></div><dl><div><dt>Po terminie</dt><dd>${W.late}</dd></div><div><dt>Do publikacji</dt><dd>${W.posts}</dd></div><div><dt>Team czeka</dt><dd>${A.team.length}</dd></div></dl></section>
        <section class="zsd"><div class="zh"><h2>Trzy najważniejsze</h2></div>${top.length ? `<ul class="zl">${top.map((k) => { const d = RL().taskActive(k) ? RL().taskDue(k) : ""; return row({ kind: "task", id: k.id, title: k.title, priority: k.priority, hard: k.hard }, check(k.id, k.title, false), d ? `Termin ${RL().relDay(d)}` : "Zaplanowana praca, bez terminu", "", !!d && d < t); }).join("")}</ul>` : none("Brak zadań z planem lub terminem w tym tygodniu.")}</section>
        <section class="card zcapc">${capture()}</section></div>
      <section class="card zmap"><div class="zh"><h2>Plan tygodnia</h2>${LEG}</div><div class="zscroll" tabindex="0" role="region" aria-label="Mapa tygodnia, przewijana w poziomie"><div class="zln hd"><span></span>${[0, 1, 2, 3, 4, 5, 6].map((i) => { const d = D.addDays(a, i); return `<span class="${d === t ? "now" : ""}"><b>${Number(d.slice(8))}</b>${D.DOWS[i].toLowerCase()}</span>`; }).join("")}</div>
        ${lane(ico("t", "M5 5h14v14H5zM8.5 12.3l2.4 2.4 4.8-5"), "Moje zadania", lateN ? `${lateN} po terminie` : L.mine.length ? "praca i terminy" : "nic w planie", lateN, L.mine, "t")}
        ${lane(ico("s", "M4 6h16v12H4zM4 15l4.5-4 4 3.5 2.5-2 5 4M15.5 9.8h.1"), "Publikacje", nPub ? `${nPub} w tygodniu${noMat ? `, ${noMat} do uzupełnienia` : ""}` : "nic w planie", noMat, L.pubs, "s")}
        ${L.people.map((m) => { const sum = m.hours.reduce((x, y) => x + y, 0); const over = m.hours.some((x) => x > m.cap); return lane(ring(m.name, sum, m.cap * 5), m.name, sum ? `${h(sum)} z ${h(m.cap * 5)} h` : "bez planu", over, m.bars, "g", m.hours, m.cap); }).join("")}</div>
        ${L.queue.length ? `<div class="zq"><h3>Do przydzielenia (${L.queue.length})${free ? ` <small>Najwięcej miejsca dziś: ${esc(free.name)}, ${h(free.cap - free.h)} h</small>` : ""}</h3><ul class="zl">${L.queue.map((k) => row({ kind: "team", id: k.id, title: k.title }, "", k.due ? `Termin ${RL().relDay(k.due)}` : "Bez terminu", `<button class="zb q" data-act="tm-edit" data-id="${k.id}" aria-label="Przydziel: ${esc(k.title)}">Przydziel</button>`, !!k.due && k.due < t)).join("")}</ul></div>` : ""}</section>`;
  };
})();
