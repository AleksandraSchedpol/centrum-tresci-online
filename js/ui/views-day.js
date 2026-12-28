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

  /* ---------- grafika: łazienka, która zapełnia się wraz z postępem dnia (p od 0 do 1) ---------- */
  function scene(p, eve) {
    const g = eve ? ["#F3C6D0", "#8A2B4B", "#7FB0AB", "#E9A48E"] : ["#8A2B4B", "#EFA9B8", "#1F5F5C", "#C9D3A8"]; const lit = Math.round(p * 48);
    const metal = eve ? "#B9A2B5" : "#2B2A2E"; const frame = eve ? "#E8CBD6" : "#fff"; let tiles = "";
    for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) {
      const i = r * 8 + c; const x = 480 + c * 30; const y = 12 + r * 30;
      tiles += `<rect x="${x}" y="${y}" width="29" height="29" rx="2" fill="${eve ? "#5C3A5D" : "#FBECEC"}"/>`;
      if ((i * 17) % 48 >= lit) continue;
      const q = [`M${x + 29} ${y}A29 29 0 0 0 ${x} ${y + 29}H${x + 29}Z`, `M${x} ${y}A29 29 0 0 1 ${x + 29} ${y + 29}H${x}Z`, `M${x} ${y + 29}A29 29 0 0 0 ${x + 29} ${y}H${x}Z`, `M${x + 29} ${y + 29}A29 29 0 0 1 ${x} ${y}H${x + 29}Z`][(r * 2 + c) % 4];
      tiles += `<rect x="${x}" y="${y}" width="29" height="29" rx="2" fill="${g[(i * 3 + r) % 4]}"/><path d="${q}" fill="${g[(i * 3 + r + 1 + (c % 2)) % 4]}"/>`;
    }
    const leaf = (x, y, r, s) => `<ellipse cx="${x}" cy="${y}" rx="8" ry="25" transform="rotate(${r} ${x} ${y + 25})" fill="${s}"/>`;
    return `<svg viewBox="0 0 720 240" aria-hidden="true"><defs><linearGradient id="zsky" x1="0" y1="0" x2="0" y2="1">${eve ? '<stop offset="0" stop-color="#3C3270"/><stop offset=".6" stop-color="#C8688A"/><stop offset="1" stop-color="#F6B08E"/>' : '<stop offset="0" stop-color="#BFDDEA"/><stop offset="1" stop-color="#FBE9D6"/>'}</linearGradient><clipPath id="zwin"><path d="M20 140V72a50 50 0 0 1 100 0V140Z"/></clipPath></defs>
      <g class="far"><g clip-path="url(#zwin)"><rect x="20" y="20" width="100" height="120" fill="url(#zsky)"/><circle cx="${eve ? 92 : 86}" cy="${eve ? 52 : 66}" r="${eve ? 9 : 15}" fill="${eve ? "#FFF3DC" : "#F2B45C"}"/><ellipse cx="45" cy="142" rx="60" ry="34" fill="${eve ? "#5B3A6B" : "#8FB59A"}"/><ellipse cx="112" cy="146" rx="48" ry="28" fill="${eve ? "#3F2852" : "#5F917B"}"/></g>
      <path d="M20 140V72a50 50 0 0 1 100 0V140ZM70 22V140M20 88H120" fill="none" stroke="${frame}" stroke-width="5"/><rect x="12" y="138" width="116" height="7" rx="3" fill="${frame}"/></g>
      <g class="mid"><path d="M286 0V40" stroke="${eve ? "#B9A2B5" : "#3A1A32"}" stroke-width="2.5"/>${eve || p > 0 ? `<path opacity="${eve ? 0.34 : 0.5}" d="M262 64H310L360 192H212Z" fill="${eve ? "#FFD9A0" : "#FFF3D6"}"/>` : ""}<path d="M260 64a26 26 0 0 1 52 0Z" fill="${eve ? "#F6B9A4" : "#C9862B"}"/>
      <g transform="translate(158 192) scale(${(0.55 + 0.45 * p).toFixed(2)}) translate(-158 -192)">${leaf(158, 112, -34, "#4F7F5E")}${leaf(158, 106, -12, "#3C6B4E")}${leaf(158, 106, 12, "#5C9069")}${leaf(158, 112, 34, "#4F7F5E")}<path d="M158 170V130" stroke="#3C6B4E" stroke-width="3"/><path d="M140 158H176L171 192H145Z" fill="${eve ? "#E9A48E" : "#C96F4A"}"/></g>
      ${p >= 0.4 ? `<g fill="${eve ? "#F3DDE6" : "#fff"}"><circle cx="232" cy="120" r="12"/><circle cx="250" cy="113" r="16"/><circle cx="272" cy="117" r="13"/><circle cx="291" cy="111" r="17"/><circle cx="314" cy="118" r="12"/><circle cx="262" cy="92" r="4"/><circle cx="302" cy="84" r="5"/></g>` : ""}
      <path d="M196 128H380q-3 60-44 63H240q-41-3-44-63Z" fill="${eve ? "#E9D3DD" : "#FFFDFC"}"/><path d="M196 128H380l-1 11H197Z" fill="${eve ? "#D5B8C6" : "#EFDDDD"}"/><rect x="188" y="120" width="200" height="11" rx="5.5" fill="${eve ? "#F6E6ED" : "#fff"}"/><path d="M398 192V88q0-13-13-13t-13 13v8" fill="none" stroke="${metal}" stroke-width="5" stroke-linecap="round"/>
      </g><g class="ldr"><path d="M424 192L432 62M462 192L454 62M430 92H456M428 126H459M426 160H461" stroke="${eve ? "#C99A7C" : "#A9734B"}" stroke-width="4.5" stroke-linecap="round"/><rect x="431" y="90" width="25" height="46" rx="3" fill="${g[0]}"/><rect x="434" y="124" width="21" height="36" rx="3" fill="${eve ? "#7FB0AB" : "#F3C6D0"}"/></g>
      ${tiles}<rect x="630" y="102" width="59" height="29" rx="2" fill="${eve ? "#2F1B35" : "#5A2A3E"}"/><rect x="638" y="112" width="8" height="17" rx="2" fill="#F4E6C8"/><rect x="650" y="108" width="8" height="21" rx="2" fill="#7FB0AB"/><rect x="662" y="115" width="12" height="14" rx="2" fill="#EFA9B8"/>
      <path d="M596 12V34" stroke="${metal}" stroke-width="4"/><rect x="566" y="33" width="60" height="6" rx="3" fill="${metal}"/>${p >= 1 ? `<path d="M574 48V186M585 56V186M596 48V186M607 56V186M618 48V186" stroke="${eve ? "#CFE6F2" : "#5B9DB8"}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="9 11"/>` : ""}
      <path d="M484 12H556V196H484Z" fill="#fff" opacity=".2"/><path d="M484 8V196M556 8V196" stroke="${metal}" stroke-width="3.5"/><rect x="500" y="203" width="206" height="6" rx="3" fill="${metal}"/><path d="M506 206H700" stroke="#C6CDD0" stroke-width="1.5" stroke-dasharray="7 5"/></svg>`;
  }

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
    const dn = D.DOW_FULL[D.dow(t)]; const all = total > 0 && !left; const p = total ? done / total : 0;
    const second = all ? "na dziś wszystko" : evening && done ? "tyle dziś zrobione" : `oto ${dn.endsWith("a") ? "Twoja" : "Twój"} ${dn}`;
    const off = !!R().settings().sceneOff; const eve = evening || isDark();
    const sum = total ? `<b>${done} z ${total}</b> ${U.plural(total, "sprawy", "spraw", "spraw")} na dziś za Tobą${A.late.length ? `, <b class="late">${A.late.length} po terminie</b>` : ""}` : "Nic nie jest zaplanowane na dziś";
    return `<section class="zhero${eve ? " eve" : ""}${off ? " off" : ""}${second.length > 18 ? " wide" : ""}"><div class="tx"><h1>${evening ? "Dobry wieczór" : "Dzień dobry"}, <span>${second}</span></h1><p>${sum}<br>${D.fmtFull(t)}</p></div>${off ? "" : scene(p, eve)}<button class="zfold" data-act="day-scene" aria-pressed="${off}">${off ? "Pokaż grafikę" : "Zwiń"}</button></section>`;
  }
  CT.actions["day-scene"] = () => R().setSettings({ sceneOff: !R().settings().sceneOff });
  function tasksPanel(A, closed) {
    const cur = [...A.late, ...A.today].filter((x) => x.kind === "task"); const next = A.week.filter((x) => x.kind === "task");
    const rows = cur.map((x) => row(x, check(x.id, x.title, false), x.sub, "", x.date < D.today()));
    const show = cur.length ? [] : next.slice(0, 3).map((x) => row(x, check(x.id, x.title, false), `${D.fmtDay(x.date)} · ${x.sub}`));
    const dn = closed.tasks.map((k) => row({ kind: "task", id: k.id, title: k.title, done: true }, check(k.id, k.title, true), "Wykonane dziś"));
    return `<section class="zp t"><div class="zh"><h2>Moje zadania</h2><a href="#/zadania/lista">${cur.length ? `${cur.length} na dziś` : "Wszystkie"}</a></div>
      <div class="zin">${cur.length || (dn.length && !next.length) ? "" : none(next.length ? "Na dziś nic. Najbliższe:" : "Na dziś nic. Dzień pracy ustawisz na karcie zadania, w „Plan realizacji”.")}${rows.length + show.length + dn.length ? list("tasks", [...rows, ...show, ...dn], 6) : ""}</div>${capture()}</section>`;
  }
  function socialPanel(A, closed) {
    const t = D.today(); const all = [...A.late, ...A.today, ...A.week].filter((x) => x.kind !== "task"); const lead = all.find((x) => x.kind === "post" && x.date >= t) || all.find((x) => x.kind === "post");
    const when = (d) => (d === t ? "Dziś" : d === D.addDays(t, 1) ? "Jutro" : D.fmtDay(d)); const img = (x, cls) => { const v = x.kind === "post" ? R().get("versions", x.id) : null; return v ? pic((v.assetIds || [])[0], cls) : ""; };
    const lv = lead && R().get("versions", lead.id); const pubNow = lead && lead.ok && lead.date <= t && R().role() !== "przelozony";
    const big = lead ? `<article class="znx">${img(lead, "") || `<div class="znoimg">${lv && lv.gfxReady ? U.GFX_OUT : "Jeszcze bez grafiki"}</div>`}<div class="c"><span><b>${esc(lead.title)}</b><small${lead.date < t ? ' class="late"' : ""}>${when(lead.date)} · ${esc(lead.sub)}</small></span>${pubNow ? `<button class="zb" data-act="ver-publish" data-id="${lead.id}">Potwierdź publikację</button>` : `<button class="zb" data-route="${esc(lead.route)}">Otwórz post</button>`}</div></article>` : "";
    const rows = all.filter((x) => x !== lead).map((x) => row(x, `<span class="zim">${img(x, "") || (x.kind === "newsletter" ? "NL" : "")}</span>`, `${when(x.date)} · ${x.sub}`, "", x.date < t));
    const dn = [...closed.posts.map((v) => row({ route: `post/${v.postId}?v=${v.id}`, title: R().postTitle(v), done: true }, `<span class="zim">${pic((v.assetIds || [])[0], "")}</span>`, "Opublikowane dziś")), ...closed.newsletters.map((n) => row({ route: `newsletter/plan?nl=${n.id}`, title: n.title, done: true }, '<span class="zim">NL</span>', "Wysłane dziś"))];
    return `<section class="zp s"><div class="zh"><h2>Social media</h2><a href="#/studio/harmonogram">${all.length ? `${all.length} do ${D.fmtDay(D.addDays(t, 7))}` : "Harmonogram"}</a></div>${big}${rows.length + dn.length ? `<div class="zin">${list("social", [...rows, ...dn], lead ? 3 : 6)}</div>` : ""}${all.length + dn.length ? "" : `<div class="zin">${none("Brak publikacji w najbliższych 7 dniach.")}<button class="zb" data-act="quick-post">Dodaj post</button></div>`}</section>`;
  }
  function teamPanel(A) {
    const btn = (x) => (x.check ? `<button class="zb q" data-act="tm-status" data-id="${x.id}" data-val="wykonane" aria-label="Sprawdzone, oznacz jako wykonane: ${esc(x.title)}">Sprawdzone</button>` : `<button class="zb q" data-act="tm-edit" data-id="${x.id}" aria-label="${x.assign ? "Przydziel" : "Otwórz"}: ${esc(x.title)}">${x.assign ? "Przydziel" : "Otwórz"}</button>`);
    const rows = A.team.map((x) => row(x, "", [x.person, x.sub].filter(Boolean).join(" · "), btn(x), x.rank === 1));
    return `<section class="zp g"><div class="zh"><h2>Team</h2><a href="#/team/tablica">${A.team.length ? `${A.team.length} ${U.plural(A.team.length, "czeka", "czekają", "czeka")} na Ciebie` : "Tablica"}</a></div>
      ${A.load.length ? `<div class="zppl">${A.load.map((m) => `<div>${ring(m.name, m.h, m.cap)}<span><b>${esc(m.name)}</b><small class="${m.h > m.cap ? "late" : ""}">${h(m.h)} z ${h(m.cap)} h</small></span></div>`).join("")}</div>` : ""}
      <div class="zin">${rows.length ? list("team", rows, 4) : none(A.load.length ? "Nic nie czeka na Twoją decyzję." : "Dodaj osoby w zakładce Team, a zobaczysz tu ich obciążenie i sprawy do decyzji.")}</div></section>`;
  }
  const chip = (x, k) => `<button class="zit ${k}${x.done ? " done" : ""}" ${open({ ...x, kind: k === "g" ? "team" : "task" })} title="${esc(x.title)}">${x.assetId ? pic(x.assetId, "") : ""}<span>${esc(cutT(x.label || x.title, 44))}</span></button>`;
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
      <div class="z3">${tasksPanel(A, closed)}${socialPanel(A, closed)}${teamPanel(A)}</div>${U.reviewBanner()}${weekTiles()}${foot ? `<p class="zfoot">${foot}</p>` : ""}`;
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
