/* Repozytorium danych: jedyne miejsce, które czyta i zapisuje dane.
   Widoki wywołują wyłącznie funkcje z CT.repo; nie dotykają localStorage bezpośrednio.
   Relacje przez stabilne identyfikatory: Post 1–n PostVersion (wersje kanałowe), PostVersion n–n Asset,
   PostVersion 1–n Comment, Topic n–n Post, Campaign n–n Post. */
CT.repo = (() => {
  const D = CT.dates;
  const COLLS = ["brands", "channels", "pillars", "topics", "posts", "versions", "comments", "assets", "videos",
    "tasks", "campaigns", "formats", "events", "competitors", "analytics", "notifications", "newsletters", "nlLists", "gfxTemplates", "team", "shortcuts", "checklists"];
  let db = null;
  const subs = new Set();
  const loadHooks = new Set();
  /* Karta jest nieaktualna, gdy dane zmieniła inna karta tej przeglądarki. Do odświeżenia zapis jest wstrzymany,
     żeby nie nadpisać cudzych zmian. Dane przeładowuje dopiero użytkownik (przycisk „Odśwież”). */
  let stale = false;
  const staleSubs = new Set();

  const uid = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  function init() {
    db = CT.storage.load();
    if (!db || !db.meta) { db = CT.mockData.create(); save(); }
    migrate();
    loadHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  }
  /* Ponowne wczytanie danych zapisanych przez inną kartę (na życzenie użytkownika). */
  function reload() {
    const fresh = CT.storage.load();
    if (fresh && fresh.meta) { db = fresh; migrate(); }
    stale = false;
    loadHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
    staleSubs.forEach((f) => { try { f(false); } catch (e) { console.error(e); } });
  }
  const onLoad = (f) => { loadHooks.add(f); return () => loadHooks.delete(f); };
  const onStale = (f) => { staleSubs.add(f); return () => staleSubs.delete(f); };
  function markStale() {
    if (stale) return;
    stale = true;
    staleSubs.forEach((f) => { try { f(true); } catch (e) { console.error(e); } });
  }
  const isStale = () => { if (!stale && CT.storage.changedElsewhere()) markStale(); return stale; };
  /* Błąd zgłaszany przy próbie zapisu w nieaktualnej karcie. Powłoka aplikacji pokazuje komunikat. */
  function StaleError() { const e = new Error("Dane zmieniono w innej karcie. Kliknij „Odśwież”, żeby zapisać kolejne zmiany."); e.name = "StaleError"; e.stale = true; return e; }
  function assertFresh() { if (isStale()) throw StaleError(); }
  function migrate() {
    COLLS.forEach((c) => { if (!Array.isArray(db[c])) db[c] = []; });
    const def = CT.mockData.defaultSettings();
    db.settings = Object.assign(def, db.settings || {});
    db.settings.briefing = Object.assign(def.briefing, db.settings.briefing || {});
    if (!db.meta.nlSeeded) {
      const seed = CT.mockData.newsletterSeed();
      if (!db.nlLists.length) db.nlLists.push(...seed.lists);
      seed.topics.forEach((x) => { if (!db.topics.some((t) => t.id === x.id)) db.topics.push(x); });
      seed.formats.forEach((x) => { if (!db.formats.some((f) => f.id === x.id)) db.formats.push(x); });
      db.meta.nlSeeded = true;
    }
    /* Tematy do kręcenia In-House: jednorazowo, bez duplikatów (po id). */
    if (!db.meta.inhouseSeeded && CT.inhouseSeed) {
      const seed = CT.inhouseSeed((db.settings.videoStatuses || [])[0]);
      seed.topics.forEach((x) => { if (!db.topics.some((t) => t.id === x.id)) db.topics.push(x); });
      seed.videos.forEach((x) => { if (!db.videos.some((v) => v.id === x.id)) db.videos.push(x); });
      db.meta.inhouseSeeded = true;
    }
    if (!db.meta.topicsSeeded && CT.topicSeed) {
      CT.topicSeed().forEach((x) => { if (!db.topics.some((t) => t.id === x.id)) db.topics.push(x); });
      db.meta.topicsSeeded = true;
    }
    /* Minimum postów w tygodniu: jednorazowo, tylko puste pola. Zapisane dni postów (feedDays) zostają w danych, działają dopiero po włączeniu feedDaysOn. */
    if (!db.meta.weeklyMinSeeded) {
      db.channels.forEach((c) => { const n = CT.config.weeklyMinDefaults[c.id]; if (!c.rhythm) c.rhythm = {}; if (n && (c.rhythm.perWeek == null || c.rhythm.perWeek === "")) c.rhythm.perWeek = n; });
      db.meta.weeklyMinSeeded = true;
    }
    /* Listy zadań: uzupełnij brakujące klucze. */
    db.settings.taskLists = Object.assign(JSON.parse(JSON.stringify(CT.config.taskListDefaults)), db.settings.taskLists || {});
    /* Zadania v2: jednorazowo (flaga meta.tasksV2), dawne wartości zostają w polu legacy. Powtórka niczego nie zmienia. */
    if (!db.meta.tasksV2) {
      const C = CT.config;
      db.tasks = db.tasks.map((k) => {
        const base = CT.mockData.taskCreate({});
        const t = Object.assign(base, k);
        const oldStatus = k.status, oldPrio = k.priority;
        t.legacy = { status: oldStatus ?? null, priority: oldPrio ?? null };
        t.status = C.taskLegacyStatus[oldStatus] || (C.taskStatuses.some((s) => s[0] === oldStatus) ? oldStatus : "w_kolejce");
        t.priority = C.taskLegacyPriority[oldPrio] || (C.taskPriorities.some((p) => p[0] === oldPrio) ? oldPrio : "C");
        if (oldStatus === "anulowane") t.archived = true;
        if (!Array.isArray(t.history)) t.history = [];
        if (oldStatus === "oczekuje") pushHist(t, ev("zmiana_statusu", "Dawny status: Oczekuje (teraz W kolejce)", "oczekuje", "w_kolejce"));
        if (!Array.isArray(t.subtasks)) t.subtasks = [];
        return t;
      });
      db.meta.tasksV2 = true;
    } else {
      /* Zadania zapisane wcześniej w modelu v2: uzupełnij pola dodane później. */
      const base = CT.mockData.taskCreate({});
      db.tasks.forEach((t) => { Object.keys(base).forEach((k) => { if (!(k in t)) t[k] = base[k]; }); });
    }
    /* Listy zadań: jednorazowo dołącz wartości domyślne (grupy, marki zadań, kierunki, typy, kanały). */
    if (!db.meta.taskListsV2) {
      const tl = db.settings.taskLists; const def = CT.config.taskListDefaults;
      Object.keys(def).forEach((l) => { tl[l] = tl[l] || []; def[l].forEach((v) => { if (!tl[l].some((x) => x.toLowerCase() === v.toLowerCase())) tl[l].push(v); }); });
      db.meta.taskListsV2 = true;
    }
    /* Kolory filarów czytelne na kartach Harmonogramu: jednorazowo i tylko tam, gdzie został kolor domyślny. */
    if (!db.meta.pillarColorsV2) {
      const old = { pl_1: "#7A2040", pl_2: "#A8466E", pl_3: "#2E7D74", pl_4: "#36506E", pl_5: "#C4861C" };
      db.pillars.forEach((p) => { if (old[p.id] && String(p.color || "").toUpperCase() === old[p.id]) p.color = CT.mockData.pillarColors[p.id]; });
      db.meta.pillarColorsV2 = true;
    }
    db.meta.schemaVersion = CT.config.schemaVersion;
  }
  function save() { db.meta.updatedAt = D.nowISO(); return CT.storage.save(db); }
  function commit() {
    if (save() === "conflict") {
      /* Inna karta zapisała dane w międzyczasie: cofamy niezapisaną zmianę w pamięci i wstrzymujemy zapis. */
      const known = CT.storage.lastKnown(); if (known && known.meta) { db = known; migrate(); }
      markStale();
      subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
      throw StaleError();
    }
    subs.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  }
  const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

  /* --- operacje ogólne --- */
  const list = (c, pred) => { const a = db[c] || []; return pred ? a.filter(pred) : a.slice(); };
  const get = (c, id) => (id ? (db[c] || []).find((x) => x.id === id) || null : null);
  function add(c, obj, prefix) {
    const o = { id: uid(prefix || c.slice(0, 3)), createdAt: D.nowISO(), updatedAt: D.nowISO(), ...obj };
    db[c].push(o); commit(); return o;
  }
  function update(c, id, patch) {
    const o = get(c, id); if (!o) return null;
    Object.assign(o, patch, { updatedAt: D.nowISO() }); commit(); return o;
  }
  function remove(c, id) { db[c] = db[c].filter((x) => x.id !== id); commit(); }

  const settings = () => db.settings;
  function setSettings(patch) { Object.assign(db.settings, patch); commit(); }
  /* Akceptacja przez przełożonego jest domyślnie wyłączona (praca solo): rola zawsze SMM, dopóki Ustawienia tego nie zmienią. */
  const approvalOn = () => !!db.settings.approvalEnabled;
  const role = () => (approvalOn() ? db.settings.role : "smm");
  const userLabel = (r) => { const rr = r || role(); return (db.settings.users && db.settings.users[rr]) || CT.config.roles[rr] || rr; };

  /* --- pomocnicze --- */
  const chName = (id) => { const c = get("channels", id); return c ? c.name : "nieznany kanał"; };
  const postTitle = (v) => { const p = get("posts", v.postId); return p ? p.title : "Bez tytułu"; };
  const snap = (v) => JSON.stringify(CT.config.contentKeys.map((k) => (k === "assetIds" ? (v.assetIds || []) : (v[k] ?? ""))));
  function ev(type, desc, from, to) {
    return { id: uid("ev"), type, at: D.nowISO(), user: userLabel(), role: role(), desc, from: from ?? null, to: to ?? null };
  }
  const pushHist = (o, e) => { (o.history = o.history || []).push(e); };
  function notify(forRole, text, route, type) {
    db.notifications.push({ id: uid("nt"), forRole, type: type || "info", text, route: route || "", at: D.nowISO(), read: false });
  }
  const vRoute = (v) => `post/${v.postId}?v=${v.id}`;

  /* --- posty i wersje kanałowe --- */
  function newVersion(post, x) {
    const ch = get("channels", x.channelId);
    const v = {
      id: uid("ver"), postId: post.id, channelId: x.channelId, format: x.format || "Post", templateId: x.templateId || "",
      date: x.date || D.today(), time: x.time ?? ((ch && ch.rhythm && ch.rhythm.preferredTime) || ""),
      status: "szkic", text: x.text || "", cta: x.cta || "", hashtags: x.hashtags || "", link: x.link || "",
      internalNotes: x.internalNotes || "", assetIds: x.assetIds ? x.assetIds.slice() : [], gfxReady: !!x.gfxReady,
      approval: null, publishedAt: null, publishedUrl: "", feedRank: null, metaPostId: x.metaPostId || "", liPostId: "", history: [],
      createdAt: D.nowISO(), updatedAt: D.nowISO(),
    };
    pushHist(v, ev("utworzenie_wersji", `Utworzono wersję: ${ch ? ch.name : x.channelId}`));
    db.versions.push(v);
    return v;
  }
  function linkTopic(post, topicId) {
    const t = get("topics", topicId); if (!t) return;
    t.postIds = Array.from(new Set([...(t.postIds || []), post.id]));
    if (t.status === "nowy" || t.status === "odlozony") t.status = "w_planie";
    t.updatedAt = D.nowISO();
  }
  /* Temat social o takim samym tytule (bez względu na wielkość liter i spacje). Tematy tylko newsletterowe mają osobną listę. */
  const normTitle = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
  const topicByTitle = (title) => { const k = normTitle(title); return k ? db.topics.find((t) => (t.targets && t.targets.length ? t.targets : ["social"]).includes("social") && normTitle(t.title) === k) || null : null; };
  /* base.saveTopic: temat posta spoza Banku trafia do Banku; gdy taki tytuł już tam jest, post łączy się z nim. */
  function createPost(base, vlist) {
    let topicAdded = false; let topicId = base.topicId || "";
    if (!topicId && base.saveTopic && normTitle(base.title)) {
      let t = topicByTitle(base.title);
      if (!t) {
        t = { id: uid("tp"), createdAt: D.nowISO(), updatedAt: D.nowISO(), title: base.title.trim(), description: base.concept || "", hook: "", goal: base.goal || "", pillarId: base.pillarId || "", brandId: base.brandId || "",
          channelIds: [], targets: ["social"], nlListIds: [], priority: "sredni", status: "nowy", notes: "", assetIds: [], postIds: [], nlIds: [] };
        db.topics.push(t); topicAdded = true;
      }
      topicId = t.id;
    }
    const post = {
      id: uid("post"), createdAt: D.nowISO(), updatedAt: D.nowISO(),
      title: base.title, brandId: base.brandId || "", pillarId: base.pillarId || "", goal: base.goal || "",
      concept: base.concept || "", notes: base.notes || "", topicId, campaignId: base.campaignId || "", history: [],
    };
    pushHist(post, ev("utworzenie_posta", `Utworzono post „${post.title}”`));
    db.posts.push(post);
    const versions = vlist.map((x) => newVersion(post, x));
    if (post.topicId) linkTopic(post, post.topicId);
    const camp = post.campaignId && get("campaigns", post.campaignId);
    if (camp) camp.postIds = Array.from(new Set([...(camp.postIds || []), post.id]));
    commit();
    return { post, versions, topicAdded };
  }
  function savePost(pid, vals) {
    const p = get("posts", pid); if (!p) return null;
    const prevTopic = p.topicId;
    Object.assign(p, vals, { updatedAt: D.nowISO() });
    pushHist(p, ev("edycja_posta", "Edycja danych posta"));
    if (p.topicId !== prevTopic) {
      const old = get("topics", prevTopic); if (old && old.postIds) { old.postIds = old.postIds.filter((id) => id !== pid); old.updatedAt = D.nowISO(); }
      if (p.topicId) linkTopic(p, p.topicId);
    }
    commit(); return p;
  }
  function deletePost(pid) {
    const vids = db.versions.filter((v) => v.postId === pid).map((v) => v.id);
    db.versions = db.versions.filter((v) => v.postId !== pid);
    db.comments = db.comments.filter((c) => !vids.includes(c.versionId));
    db.analytics = db.analytics.filter((a) => !vids.includes(a.versionId));
    db.topics.forEach((t) => { if (t.postIds) t.postIds = t.postIds.filter((id) => id !== pid); });
    db.campaigns.forEach((c) => { if (c.postIds) c.postIds = c.postIds.filter((id) => id !== pid); });
    db.posts = db.posts.filter((p) => p.id !== pid);
    commit();
  }
  function addVersion(postId, x) { const p = get("posts", postId); const v = newVersion(p, x); commit(); return v; }
  function duplicateVersion(vid, channelId) {
    const s = get("versions", vid); const p = get("posts", s.postId);
    const v = newVersion(p, { channelId, format: s.format, date: s.date, time: s.time, text: s.text, cta: s.cta,
      hashtags: s.hashtags, link: s.link, internalNotes: s.internalNotes, assetIds: s.assetIds, gfxReady: s.gfxReady });
    pushHist(v, ev("duplikacja", `Skopiowano treść z wersji: ${chName(s.channelId)}`));
    commit(); return v;
  }
  function deleteVersion(vid) {
    db.versions = db.versions.filter((v) => v.id !== vid);
    db.comments = db.comments.filter((c) => c.versionId !== vid);
    db.analytics = db.analytics.filter((a) => a.versionId !== vid);
    commit();
  }
  /* Zmiana terminu (drag & drop w harmonogramie): zapisuje poprzednią i nową datę w historii. */
  function moveVersion(vid, date, time) {
    const v = get("versions", vid); if (!v) return;
    if (date && v.date !== date) { pushHist(v, ev("zmiana_daty", "Zmiana daty publikacji", v.date, date)); v.date = date; }
    if (time !== undefined && time !== v.time) { pushHist(v, ev("zmiana_godziny", "Zmiana godziny publikacji", v.time, time)); v.time = time; }
    v.updatedAt = D.nowISO(); commit();
  }
  /* Zapis wersji z formularza. Istotna zmiana treści zatwierdzonej wersji unieważnia akceptację. */
  function saveVersion(vid, vals) {
    const v = get("versions", vid); if (!v) return { ok: false };
    const before = JSON.parse(JSON.stringify(v));
    if (vals.date !== undefined && vals.date !== v.date) pushHist(v, ev("zmiana_daty", "Zmiana daty publikacji", v.date, vals.date));
    if (vals.time !== undefined && vals.time !== v.time) pushHist(v, ev("zmiana_godziny", "Zmiana godziny publikacji", v.time, vals.time));
    if (vals.channelId && vals.channelId !== v.channelId) pushHist(v, ev("zmiana_kanalu", "Zmiana kanału", chName(v.channelId), chName(vals.channelId)));
    Object.assign(v, vals);
    const textChanged = ["text", "cta", "hashtags", "link", "format"].some((k) => (before[k] || "") !== (v[k] || ""));
    const assetsChanged = JSON.stringify(before.assetIds || []) !== JSON.stringify(v.assetIds || []);
    if (textChanged) pushHist(v, ev("edycja_tresci", "Edycja treści"));
    if (assetsChanged) pushHist(v, ev("zmiana_materialow", "Zmiana materiałów"));
    let invalidated = false;
    /* Kanał porównujemy osobno: akceptacje sprzed zapisywania channelId (brak pola) pozostają ważne. */
    const contentChanged = !!v.approval && v.approval.snapshot !== snap(v);
    const channelChanged = !!v.approval && !!v.approval.channelId && v.approval.channelId !== v.channelId;
    if (["zatwierdzony", "zaplanowany"].includes(v.status) && v.approval && (contentChanged || channelChanged)) {
      const prev = v.status;
      const solo = !approvalOn(); const back = solo ? "w_przygotowaniu" : "do_akceptacji";
      v.status = back; v.approval = null; invalidated = true;
      const why = contentChanged && channelChanged ? "Zmiana treści i kanału zatwierdzonej wersji" : channelChanged ? "Zmiana kanału zatwierdzonej wersji" : "Istotna zmiana zatwierdzonej treści";
      pushHist(v, ev("uniewaznienie_akceptacji", solo ? `${why.replace("zatwierdzonej", "zaplanowanej").replace("zatwierdzonej", "zaplanowanej")}: wersja wróciła do przygotowania (zaktualizuj ją w narzędziu platformy)` : `${why}: akceptacja unieważniona`, prev, back));
      if (!solo) notify("przelozony", `Zmieniono zatwierdzony post „${postTitle(v)}” (${chName(v.channelId)}). Wymaga ponownej akceptacji.`, vRoute(v), "akceptacja");
    }
    v.updatedAt = D.nowISO(); commit();
    return { ok: true, invalidated };
  }
  /* Szablon grafiki przypisany do wersji. Nie należy do contentKeys, więc nie unieważnia akceptacji; nie zmienia updatedAt, żeby nie wywoływać konfliktu szkiców w otwartej karcie. */
  function setTemplate(vid, templateId) {
    const v = get("versions", vid); if (!v) return;
    const t = get("gfxTemplates", templateId);
    if (!t && templateId) return;
    if ((v.templateId || "") === (templateId || "")) return;
    pushHist(v, ev("szablon_grafiki", t ? `Przypisano szablon grafiki: ${t.name}` : "Odpięto szablon grafiki", v.templateId || null, templateId || null));
    v.templateId = templateId || ""; commit();
  }
  /* „Grafika gotowa” bez wgrywania pliku (plik jest poza aplikacją). Tak jak szablon: nie unieważnia akceptacji i nie zmienia updatedAt. */
  function setGfxReady(vid, on) {
    const v = get("versions", vid); if (!v || !!v.gfxReady === !!on) return;
    pushHist(v, ev("grafika_gotowa", on ? "Odhaczono: grafika gotowa (plik poza aplikacją)" : "Cofnięto odhaczenie: grafika gotowa"));
    v.gfxReady = !!on; commit();
  }
  function deleteTemplate(id) {
    db.gfxTemplates = db.gfxTemplates.filter((x) => x.id !== id);
    db.versions.forEach((v) => { if (v.templateId === id) v.templateId = ""; });
    commit();
  }
  function setStatus(vid, status, desc, type) {
    const v = get("versions", vid); if (!v) return;
    const prev = v.status; v.status = status;
    pushHist(v, ev(type || "zmiana_statusu", desc || "Zmiana statusu", prev, status));
    v.updatedAt = D.nowISO(); commit();
  }
  function sendForApproval(vid) {
    const v = get("versions", vid); const prev = v.status;
    v.status = "do_akceptacji"; v.approval = null;
    pushHist(v, ev("wyslano_do_akceptacji", "Wysłano do akceptacji", prev, "do_akceptacji"));
    notify("przelozony", `Nowy post do akceptacji: „${postTitle(v)}” (${chName(v.channelId)}, ${D.fmtDay(v.date)}).`, vRoute(v), "akceptacja");
    v.updatedAt = D.nowISO(); commit();
  }
  function approve(vid) {
    const v = get("versions", vid); const prev = v.status;
    v.status = "zatwierdzony"; v.approval = { at: D.nowISO(), by: userLabel(), snapshot: snap(v), channelId: v.channelId };
    pushHist(v, ev("zatwierdzono", "Zatwierdzono", prev, "zatwierdzony"));
    notify("smm", `Zatwierdzono: „${postTitle(v)}” (${chName(v.channelId)}).`, vRoute(v), "akceptacja");
    v.updatedAt = D.nowISO(); commit();
  }
  /* Praca solo: oznaczenie jako zaplanowany bez akceptacji przełożonego. Zapisuje własne „zatwierdzenie”, żeby późniejsza zmiana treści cofnęła wersję do przygotowania. */
  function schedule(vid) {
    const v = get("versions", vid); if (!v) return; const prev = v.status;
    v.status = "zaplanowany"; v.approval = { at: D.nowISO(), by: userLabel(), snapshot: snap(v), channelId: v.channelId };
    pushHist(v, ev("zmiana_statusu", "Oznaczono jako zaplanowany w narzędziu platformy", prev, "zaplanowany"));
    v.updatedAt = D.nowISO(); commit();
  }
  function requestChanges(vid, note) {
    const v = get("versions", vid); const prev = v.status;
    v.status = "poprawki"; v.approval = null;
    pushHist(v, ev("poprawki", "Zgłoszono poprawki", prev, "poprawki"));
    db.comments.push({ id: uid("cm"), versionId: vid, parentId: null, target: "inne", author: userLabel(), role: role(), text: note, at: D.nowISO(), resolved: false, resolvedAt: null });
    notify("smm", `Poprawki do „${postTitle(v)}” (${chName(v.channelId)}): ${note}`, vRoute(v), "poprawki");
    v.updatedAt = D.nowISO(); commit();
  }
  function markPublished(vid, url) {
    const v = get("versions", vid); const prev = v.status;
    v.status = "opublikowany"; v.publishedAt = D.nowISO();
    pushHist(v, ev("opublikowano", `Potwierdzono publikację. Termin planowany: ${D.fmtDay(v.date)}${v.time ? " " + v.time : ""}`, prev, "opublikowany"));
    if (url) { v.publishedUrl = url; pushHist(v, ev("link_publikacji", "Dodano link do publikacji", null, url)); }
    v.updatedAt = D.nowISO(); commit();
  }
  function setPublishedUrl(vid, url) {
    const v = get("versions", vid); const prev = v.publishedUrl || null;
    v.publishedUrl = url; pushHist(v, ev("link_publikacji", "Zmieniono link do publikacji", prev, url));
    v.updatedAt = D.nowISO(); commit();
  }
  /* Kolejność przyszłych postów w podglądzie Instagrama (przechowywana niezależnie od daty). */
  function setFeedOrder(ids, movedId) {
    ids.forEach((id, i) => { const v = get("versions", id); if (v) v.feedRank = i + 1; });
    const m = get("versions", movedId); if (m) pushHist(m, ev("zmiana_kolejnosci_feedu", "Zmiana kolejności w podglądzie feedu"));
    commit();
  }
  /* Opcjonalnie: dopasowanie dat do kolejności w siatce (Instagram układa posty według daty publikacji). */
  function applyFeedOrderToDates(ids) {
    const vs = ids.map((id) => get("versions", id)).filter(Boolean);
    const slots = vs.map((v) => ({ date: v.date, time: v.time || "" })).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    vs.forEach((v, i) => {
      const s = slots[i];
      if (v.date !== s.date) pushHist(v, ev("zmiana_daty", "Dopasowanie daty do kolejności w feedzie", v.date, s.date));
      v.date = s.date; v.time = s.time; v.feedRank = null; v.updatedAt = D.nowISO();
    });
    commit();
  }

  /* --- newslettery --- */
  function linkTopicNl(o) {
    const t = get("topics", o.topicId); if (!t) return;
    t.nlIds = Array.from(new Set([...(t.nlIds || []), o.id]));
    if (t.status === "nowy" || t.status === "odlozony") t.status = "w_planie";
    t.updatedAt = D.nowISO();
  }
  function saveNewsletter(id, vals) {
    const now = D.nowISO();
    if (!id) {
      const o = { id: uid("nl"), createdAt: now, updatedAt: now, status: "pomysl", assetIds: [], postIds: [], history: [], stats: {}, sentAt: null, ...vals };
      pushHist(o, ev("utworzenie_newslettera", `Utworzono wydanie „${o.title}”`));
      if (o.status === "wyslany") o.sentAt = now;
      db.newsletters.push(o); if (o.topicId) linkTopicNl(o); commit(); return o;
    }
    const o = get("newsletters", id); if (!o) return null;
    if (vals.date !== undefined && vals.date !== o.date) pushHist(o, ev("zmiana_daty", "Zmiana daty wysyłki", o.date || null, vals.date || null));
    if (vals.status && vals.status !== o.status) {
      pushHist(o, ev("zmiana_statusu_nl", "Zmiana statusu", o.status, vals.status));
      if (vals.status === "wyslany" && !o.sentAt) o.sentAt = now;
    }
    if (vals.assetIds && JSON.stringify(vals.assetIds) !== JSON.stringify(o.assetIds || [])) pushHist(o, ev("zmiana_materialow", "Zmiana grafik"));
    Object.assign(o, vals, { updatedAt: now });
    if (o.topicId) linkTopicNl(o);
    commit(); return o;
  }
  function deleteNewsletter(id) {
    db.newsletters = db.newsletters.filter((x) => x.id !== id);
    db.topics.forEach((t) => { if (t.nlIds) t.nlIds = t.nlIds.filter((x) => x !== id); });
    commit();
  }

  /* --- komentarze --- */
  function addComment(vid, { text, target, parentId }) {
    const v = get("versions", vid); if (!v) return;
    const c = { id: uid("cm"), versionId: vid, parentId: parentId || null, target: target || "tresc", author: userLabel(), role: role(), text, at: D.nowISO(), resolved: false, resolvedAt: null };
    db.comments.push(c);
    pushHist(v, ev("komentarz", parentId ? "Odpowiedź na komentarz" : "Dodano komentarz"));
    notify(role() === "smm" ? "przelozony" : "smm", `Nowy komentarz do „${postTitle(v)}” (${chName(v.channelId)}): ${text}`, vRoute(v), "komentarz");
    commit(); return c;
  }
  function resolveComment(cid, resolved) {
    const c = get("comments", cid); if (!c) return;
    c.resolved = resolved; c.resolvedAt = resolved ? D.nowISO() : null;
    const v = get("versions", c.versionId);
    if (v) pushHist(v, ev(resolved ? "komentarz_rozwiazany" : "komentarz_otwarty", resolved ? "Oznaczono komentarz jako rozwiązany" : "Ponownie otwarto komentarz"));
    commit();
  }

  /* --- import postów z eksportu Meta (już opublikowane; bez wyników) ---
     Każda pozycja: { metaPostId, channelId, title, text, link, format, date, time, iso }. Ten sam metaPostId nie powstaje drugi raz. */
  function importMeta(items) {
    const have = new Set(db.versions.map((v) => v.metaPostId).filter(Boolean));
    let added = 0; let existing = 0; let noChannel = 0;
    items.forEach((it) => {
      if (have.has(it.metaPostId)) { existing++; return; }
      const ch = get("channels", it.channelId); if (!ch) { noChannel++; return; }
      const post = {
        id: uid("post"), createdAt: D.nowISO(), updatedAt: D.nowISO(), title: it.title, brandId: ch.brandId || "", pillarId: "", goal: "",
        concept: "", notes: "Zaimportowano z eksportu Meta Business Suite (temat, treść, data, godzina, kanał).", topicId: "", campaignId: "", history: [],
      };
      pushHist(post, ev("import_meta", `Zaimportowano post „${post.title}” z Meta Business Suite`));
      db.posts.push(post);
      const v = newVersion(post, { channelId: it.channelId, format: it.format, date: it.date, time: it.time, text: it.text });
      Object.assign(v, { status: "opublikowany", publishedAt: it.iso, publishedUrl: it.link || "", metaPostId: it.metaPostId });
      pushHist(v, ev("import_meta", "Zaimportowano z Meta Business Suite jako opublikowany", null, it.metaPostId));
      have.add(it.metaPostId); added++;
    });
    if (added) commit();
    return { added, existing, noChannel };
  }

  /* Wyniki z eksportu Meta (wartości łączne od publikacji) do istniejącej analityki. Dopasowanie po metaPostId wersji.
     Nadpisuje tylko pola, które Meta podała (zapisania i puste pola zostają). Wynik z wcześniejszego importu Meta to nie „ręczny”,
     więc licznik overwritten dotyczy tylko wartości wpisanych ręcznie. Jedna zmiana = jeden zapis. */
  const META_SRC = "Eksport Meta Business Suite (CSV)";
  function importMetaResults(items) {
    let saved = 0; let noPost = 0; let overwritten = 0;
    items.forEach((it) => {
      const v = db.versions.find((x) => x.metaPostId === it.metaPostId);
      if (!v || !it.metrics) { noPost++; return; }
      const vals = {}; Object.entries(it.metrics).forEach(([k, n]) => { if (n != null) vals[k] = n; });
      if (!Object.keys(vals).length) return;
      let rec = db.analytics.find((a) => a.versionId === v.id);
      if (rec && rec.source !== META_SRC && Object.keys(vals).some((k) => rec[k] != null && rec[k] !== vals[k])) overwritten++;
      const extra = { channelId: v.channelId, period: (v.date || "").slice(0, 7), source: META_SRC };
      if (rec) Object.assign(rec, vals, extra, { updatedAt: D.nowISO() });
      else { rec = { id: uid("an"), versionId: v.id, ...vals, ...extra, createdAt: D.nowISO(), updatedAt: D.nowISO() }; db.analytics.push(rec); }
      pushHist(v, ev("import_wynikow", "Zaimportowano wyniki z Meta Business Suite (wartości łączne)", null, it.metaPostId));
      saved++;
    });
    if (saved) commit();
    return { saved, noPost, overwritten };
  }

  /* Posty i wyniki z eksportu LinkedIn. Pozycja: { liPostId, link, iso, date, time, title, text, format, metrics, versionId }.
     Kolejność dopasowania: wersja z tym samym liPostId, potem wersja wskazana w podglądzie (versionId), inaczej nowy opublikowany post.
     Połączenie nie zmienia tematu, treści ani planowanej daty; wersja bez potwierdzenia publikacji dostaje status „opublikowany”.
     Zasięgu LinkedIn nie podaje, więc go nie ruszamy. Wszystko w jednym zapisie. */
  const LI_SRC = "Eksport LinkedIn";
  function importLinkedIn(items, channelId) {
    const sum = { added: 0, linked: 0, saved: 0, overwritten: 0 }; const ch = get("channels", channelId); if (!ch) return sum;
    items.forEach((it) => {
      let v = db.versions.find((x) => x.liPostId === it.liPostId);
      if (!v && it.versionId) {
        v = get("versions", it.versionId); if (!v || v.liPostId || v.channelId !== channelId) return;
        v.liPostId = it.liPostId; sum.linked++;
        pushHist(v, ev("import_linkedin", "Połączono z postem z eksportu LinkedIn", null, it.link));
        if (!v.publishedUrl) v.publishedUrl = it.link;
        if (v.status !== "opublikowany") { const prev = v.status; v.status = "opublikowany"; v.publishedAt = it.iso; pushHist(v, ev("opublikowano", "Publikacja potwierdzona eksportem LinkedIn", prev, "opublikowany")); }
        v.updatedAt = D.nowISO();
      }
      if (!v) {
        const post = { id: uid("post"), createdAt: D.nowISO(), updatedAt: D.nowISO(), title: it.title, brandId: ch.brandId || "", pillarId: "", goal: "", concept: "", notes: "Zaimportowano z eksportu LinkedIn (temat, treść, data, godzina).", topicId: "", campaignId: "", history: [] };
        pushHist(post, ev("import_linkedin", `Zaimportowano post „${post.title}” z LinkedIn`)); db.posts.push(post);
        v = newVersion(post, { channelId, format: it.format, date: it.date, time: it.time, text: it.text });
        Object.assign(v, { status: "opublikowany", publishedAt: it.iso, publishedUrl: it.link, liPostId: it.liPostId });
        pushHist(v, ev("import_linkedin", "Zaimportowano z LinkedIn jako opublikowany", null, it.link)); sum.added++;
      }
      const vals = {}; Object.entries(it.metrics).forEach(([k, n]) => { if (n != null) vals[k] = n; }); if (!Object.keys(vals).length) return;
      let rec = db.analytics.find((a) => a.versionId === v.id);
      if (rec && rec.source !== LI_SRC && Object.keys(vals).some((k) => rec[k] != null && rec[k] !== vals[k])) sum.overwritten++;
      const extra = { channelId: v.channelId, period: (v.date || "").slice(0, 7), source: LI_SRC, updatedAt: D.nowISO() };
      if (rec) Object.assign(rec, vals, extra); else db.analytics.push({ id: uid("an"), versionId: v.id, ...vals, ...extra, createdAt: D.nowISO() });
      pushHist(v, ev("import_linkedin", "Zaimportowano wyniki z LinkedIn (wartości łączne)")); sum.saved++;
    });
    if (sum.added || sum.linked || sum.saved) commit();
    return sum;
  }

  /* --- materiały --- */
  function addAsset(meta) { return add("assets", meta, "as"); }
  function assetUsage(aid) { return db.versions.filter((v) => (v.assetIds || []).includes(aid)); }
  async function deleteAsset(aid) {
    const a = get("assets", aid); if (!a) return;
    db.versions.forEach((v) => {
      if ((v.assetIds || []).includes(aid)) { v.assetIds = v.assetIds.filter((x) => x !== aid); pushHist(v, ev("zmiana_materialow", `Usunięto materiał z biblioteki: ${a.name}`)); }
    });
    db.videos.forEach((x) => { if (x.assetIds) x.assetIds = x.assetIds.filter((i) => i !== aid); });
    db.newsletters.forEach((x) => { if (x.assetIds) x.assetIds = x.assetIds.filter((i) => i !== aid); });
    db.campaigns.forEach((x) => { if (x.assetIds) x.assetIds = x.assetIds.filter((i) => i !== aid); });
    db.assets = db.assets.filter((x) => x.id !== aid);
    commit();
    try { if (a.blobKey) await CT.files.del(a.blobKey); } catch (e) { console.warn(e); }
  }

  /* --- analityka --- */
  function upsertAnalytics(match, values) {
    let rec = db.analytics.find((a) => Object.keys(match).every((k) => a[k] === match[k]));
    if (rec) Object.assign(rec, values, { updatedAt: D.nowISO() });
    else { rec = { id: uid("an"), ...match, ...values, createdAt: D.nowISO(), updatedAt: D.nowISO() }; db.analytics.push(rec); }
    commit(); return rec;
  }

  /* --- powiadomienia --- */
  function markRead(id) { const n = get("notifications", id); if (n) { n.read = true; commit(); } }
  function markAllRead(r) { db.notifications.forEach((n) => { if (n.forRole === r) n.read = true; }); commit(); }

  /* --- dane: kopia, import, czyszczenie --- */
  const exportJSON = () => JSON.stringify(db, null, 2);
  function importJSON(obj) {
    if (!obj || !obj.meta || !Array.isArray(obj.posts) || !Array.isArray(obj.versions)) throw new Error("To nie jest kopia Centrum Digital Marketing.");
    db = obj; migrate();
    /* Nowy komplet danych: szkice porównujemy z nim jak po wczytaniu (konflikty przed zapisem). */
    loadHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
    commit();
  }
  function clearDemo() {
    const demoPosts = db.posts.filter((p) => p.demo).map((p) => p.id);
    const demoVers = db.versions.filter((v) => v.demo || demoPosts.includes(v.postId)).map((v) => v.id);
    db.posts = db.posts.filter((p) => !p.demo);
    db.versions = db.versions.filter((v) => !demoVers.includes(v.id));
    db.comments = db.comments.filter((c) => !demoVers.includes(c.versionId));
    db.analytics = db.analytics.filter((a) => !demoVers.includes(a.versionId));
    ["topics", "tasks", "videos", "campaigns", "competitors", "gfxTemplates"].forEach((c) => { db[c] = db[c].filter((x) => !x.demo); });
    db.notifications = [];
    commit();
  }
  /* --- skróty i checklisty --- */
  const oneLine = (s) => String(s || "").trim().replace(/\s+/g, " ");
  function saveShortcut(id, v) {
    const kind = v.kind === "path" ? "path" : "link"; const name = oneLine(v.name); let address = String(v.address || "").trim();
    if (!name) return { ok: false, error: "Podaj nazwę skrótu." };
    if (!address) return { ok: false, error: kind === "path" ? "Podaj ścieżkę." : "Podaj adres strony." };
    if (kind === "link") {
      /* tylko http i https: adres trafia do linku, więc nic innego nie przepuszczamy */
      if (/^([a-z]:\\|\\\\|file:)/i.test(address)) return { ok: false, error: "To wygląda na folder z dysku. Wybierz rodzaj „Folder albo plik na dysku”." };
      if (!/^[a-z][a-z0-9+.-]*:/i.test(address)) address = "https://" + address;
      let u = null; try { u = new URL(address); } catch (e) { u = null; }
      if (!u || !["http:", "https:"].includes(u.protocol) || !u.hostname.includes(".") || u.username || u.password) return { ok: false, error: "To nie jest poprawny adres strony. Przykład: https://www.canva.com" };
      address = u.href;
    }
    const o = { name, kind, address, note: oneLine(v.note) };
    return { ok: true, item: id ? update("shortcuts", id, o) : add("shortcuts", o, "sc") };
  }
  function deleteShortcut(id) {
    db.shortcuts = db.shortcuts.filter((s) => s.id !== id);
    db.checklists.forEach((l) => { if (l.steps.some((s) => s.shortcutId === id)) { l.steps.forEach((s) => { if (s.shortcutId === id) s.shortcutId = null; }); l.updatedAt = D.nowISO(); } });
    commit();
  }
  function saveChecklist(id, v) {
    const cur = id ? get("checklists", id) : null; const name = oneLine(v.name);
    const steps = (v.steps || []).map((s) => ({ id: s.id || uid("st"), title: oneLine(s.title), shortcutId: s.shortcutId && get("shortcuts", s.shortcutId) ? s.shortcutId : null })).filter((s) => s.title);
    if (!name) return { ok: false, error: "Podaj nazwę checklisty." };
    if (!steps.length) return { ok: false, error: "Dodaj co najmniej jeden krok." };
    if (!cur) return { ok: true, item: add("checklists", { name, steps, run: null, lastDoneAt: null }, "cl") };
    const run = cur.run ? { ...cur.run, done: cur.run.done.filter((x) => steps.some((s) => s.id === x)) } : null;
    return { ok: true, item: update("checklists", id, { name, steps, run }) };
  }
  function deleteChecklist(id) { remove("checklists", id); }
  function startChecklist(id) { const l = get("checklists", id); return l && !l.run ? update("checklists", id, { run: { startedAt: D.nowISO(), done: [] } }) : l; }
  function toggleStep(id, stepId, on) {
    const l = get("checklists", id); if (!l || !l.run || !l.steps.some((s) => s.id === stepId)) return null;
    const done = l.run.done.filter((x) => x !== stepId); if (on) done.push(stepId);
    return update("checklists", id, { run: { ...l.run, done } });
  }
  function finishChecklist(id) {
    const l = get("checklists", id); if (!l || !l.run) return { ok: false, left: 0 };
    const left = l.steps.filter((s) => !l.run.done.includes(s.id)).length; if (left) return { ok: false, left };
    update("checklists", id, { run: null, lastDoneAt: D.nowISO() }); return { ok: true, left: 0 };
  }
  function dropChecklist(id) { const l = get("checklists", id); if (!l || !l.run) return null; const run = l.run; update("checklists", id, { run: null }); return run; }
  function restoreRun(id, run) { const l = get("checklists", id); if (!l || l.run) return null; return update("checklists", id, { run: { ...run, done: run.done.filter((x) => l.steps.some((s) => s.id === x)) } }); }

  /* --- zadania (model v2) --- */
  const TASK_FIELDS = ["title", "description", "status", "priority", "owner", "brandId", "channelId", "postId", "campaignId", "assetId",
    "group", "taskBrand", "direction", "type", "salesChannel", "start", "hard", "partner", "requester", "www", "effort", "due", "eta", "planFrom", "planTo", "holdAt", "holdWhy",
    "team", "assigneeId", "withIds", "dept", "planDays", "estH", "effect", "dependsOn"];
  const statusLabel = (s) => { const x = CT.config.taskStatuses.concat(CT.config.teamStatuses).find((p) => p[0] === s); return x ? x[1] : s; };
  /* Zadania własne (Moje zadania) i zadania zespołu (Team) to jedna kolekcja `tasks`, rozdzielana polem team.
     Widoki Moje zadania, Przeglądy i Raport czytają myTasks, Team czyta teamTasks. */
  const myTasks = (pred) => list("tasks", (t) => !t.team && (!pred || pred(t)));
  /* teamTasks pomija usunięte; teamAll zwraca też usunięte i zarchiwizowane (rozliczenie liczy ich godziny). */
  const teamTasks = (pred) => list("tasks", (t) => !!t.team && !t.deleted && (!pred || pred(t)));
  const teamAll = (pred) => list("tasks", (t) => !!t.team && (!pred || pred(t)));
  const memberName = (id) => { const m = get("team", id); return m ? m.name : ""; };
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  /* Porządkuje pola Team: dni pracy bez duplikatów i po kolei, „razem z” bez odpowiedzialnego, godziny dodatnie, dział ze słownika. */
  function cleanTeamFields(f, cur) {
    if ("planDays" in f) f.planDays = [...new Set((Array.isArray(f.planDays) ? f.planDays : []).filter(isDate))].sort();
    if ("estH" in f) { const n = Number(String(f.estH == null ? "" : f.estH).replace(",", ".")); f.estH = n > 0 && n <= 1000 ? Math.round(n * 100) / 100 : null; }
    if ("dept" in f && !CT.config.teamDepts.some((d) => d[0] === f.dept)) f.dept = "";
    if ("assigneeId" in f && f.assigneeId && !get("team", f.assigneeId)) f.assigneeId = "";
    if ("withIds" in f || "assigneeId" in f) {
      const asg = "assigneeId" in f ? f.assigneeId : (cur ? cur.assigneeId : "");
      const w = "withIds" in f ? f.withIds : (cur ? cur.withIds : []);
      f.withIds = [...new Set((Array.isArray(w) ? w : []).filter((id) => id && id !== asg && get("team", id)))];
    }
    if ("dependsOn" in f && (f.dependsOn === (cur && cur.id) || !get("tasks", f.dependsOn))) f.dependsOn = "";
    if ("team" in f) f.team = !!f.team;
    return f;
  }
  /* Zapis zadania: zmiana terminu (due/eta) i netto zmiana statusu trafiają do historii (tylko dopisywanie).
     Plan realizacji (planFrom/planTo) nie trafia do historii. */
  const cleanSubs = (arr) => (Array.isArray(arr) ? arr : []).filter((s) => s && String(s.title || "").trim()).map((s) => ({
    id: s.id || uid("st"), title: String(s.title).trim(), done: !!s.done, doneAt: s.doneAt || "", planFrom: s.planFrom || "", planTo: s.planTo || "", children: cleanSubs(s.children) }));
  /* Data zrobienia kroku (doneAt, tylko najniższy poziom). Kroki zrobione przed jej wprowadzeniem zostają bez daty. */
  const leaves = (arr) => (arr || []).flatMap((s) => ((s.children || []).length ? leaves(s.children) : [s]));
  function stampSubs(arr, before) {
    const was = new Set(leaves(before).filter((s) => s.done).map((s) => s.id));
    leaves(arr).forEach((s) => { s.doneAt = !s.done ? "" : s.doneAt || (was.has(s.id) ? "" : D.nowISO()); });
    return arr;
  }
  /* meta: { why, ok } – powód i zgoda przy zmianie nowego terminu; { note } – wpis ręczny do historii. */
  function saveTask(id, vals, meta = {}) {
    const cur = id ? get("tasks", id) : null;
    const fields = {}; TASK_FIELDS.forEach((k) => { if (k in vals) fields[k] = vals[k]; });
    if ("subtasks" in vals) fields.subtasks = stampSubs(cleanSubs(vals.subtasks), cur ? cur.subtasks : []);
    if ("holdWhy" in fields) fields.holdWhy = oneLine(fields.holdWhy);
    cleanTeamFields(fields, cur);
    if (cur) {
      const prev = { status: cur.status, holdWhy: cur.holdWhy || "", due: cur.due || "", eta: cur.eta || "", assigneeId: cur.assigneeId || "", dept: cur.dept || "", planDays: (cur.planDays || []).join(","), estH: cur.estH };
      Object.assign(cur, fields, { updatedAt: D.nowISO() });
      /* Wstrzymane: data i powód żyją tylko razem ze statusem. Po wznowieniu zostają w historii. */
      const held = cur.status === "wstrzymane"; if (!held) cur.holdAt = cur.holdWhy = ""; else if (!cur.holdAt) cur.holdAt = D.today();
      /* Team: osoba, dział, dni pracy i plan godzin trafiają do historii (tylko dopisywanie), bo od nich zależy rozliczenie. */
      if (cur.team) {
        const deptLabel = (k) => (CT.config.teamDepts.find((d) => d[0] === k) || [0, "bez działu"])[1];
        if (("assigneeId" in fields) && prev.assigneeId !== (cur.assigneeId || "")) pushHist(cur, ev("zmiana_osoby", `Osoba: ${memberName(prev.assigneeId) || "Do przydzielenia"} → ${memberName(cur.assigneeId) || "Do przydzielenia"}`, prev.assigneeId, cur.assigneeId || ""));
        if (("dept" in fields) && prev.dept !== (cur.dept || "")) pushHist(cur, ev("zmiana_dzialu", `Dział: ${deptLabel(prev.dept)} → ${deptLabel(cur.dept)}`, prev.dept, cur.dept || ""));
        if (("planDays" in fields) && prev.planDays !== (cur.planDays || []).join(",")) pushHist(cur, ev("zmiana_dni_pracy", "Dni pracy", prev.planDays, (cur.planDays || []).join(",")));
        if (("estH" in fields) && prev.estH !== cur.estH) pushHist(cur, ev("zmiana_planu_godzin", "Plan godzin", prev.estH, cur.estH));
      }
      if (fields.status && prev.status !== cur.status) pushHist(cur, ev("zmiana_statusu", `Status: ${statusLabel(prev.status)} → ${statusLabel(cur.status)}${held && cur.holdWhy ? `: ${cur.holdWhy}` : ""}`, prev.status, cur.status));
      else if (held && prev.holdWhy !== cur.holdWhy) pushHist(cur, ev("wpis_reczny", cur.holdWhy ? `Wstrzymane: ${cur.holdWhy}` : "Usunięto powód wstrzymania"));
      if (("due" in fields) && prev.due !== (cur.due || "")) pushHist(cur, ev("zmiana_terminu", "Termin zakończenia", prev.due, cur.due || ""));
      if (("eta" in fields) && prev.eta !== (cur.eta || "")) pushHist(cur, { ...ev("zmiana_nowego_terminu", "Nowy termin zakończenia", prev.eta, cur.eta || ""), why: meta.why || "", ok: meta.ok || "" });
      if (meta.note && String(meta.note).trim()) pushHist(cur, ev("wpis_reczny", String(meta.note).trim()));
      commit(); return cur;
    }
    const t = CT.mockData.taskCreate({ id: uid("tk"), start: D.today(), ...fields });
    if (t.status === "wstrzymane" && !t.holdAt) t.holdAt = D.today();
    pushHist(t, ev("utworzenie", t.team ? "Utworzono zadanie zespołu" : "Utworzono zadanie"));
    db.tasks.push(t); commit(); return t;
  }
  /* Team: wpis czasu (osoba, dzień, godziny). Tylko dla zadania zespołu z przypisaną osobą. Dział do rozliczenia bierzemy z zadania,
     więc zadanie bez działu nie przyjmie wpisu. Pierwszy wpis przy zadaniu „Do zrobienia” przenosi je do „W realizacji”. */
  function addTimeEntry(taskId, e) {
    const t = get("tasks", taskId); if (!t || !t.team) return null;
    const issue = CT.rules && CT.rules.timeEntryIssue ? CT.rules.timeEntryIssue(t, e) : "";
    if (issue) return null;
    const hours = Math.round(Number(String(e.hours).replace(",", ".")) * 100) / 100;
    const entry = { id: uid("te"), personId: e.personId, date: isDate(e.date) ? e.date : D.today(), hours, note: String(e.note || "").trim(), at: D.nowISO() };
    (t.timeEntries = t.timeEntries || []).push(entry);
    pushHist(t, ev("wpis_czasu", `Wpis czasu: ${memberName(entry.personId)}, ${hours} h, ${entry.date}${entry.note ? " (" + entry.note + ")" : ""}`, null, hours));
    if (t.status === "w_kolejce") { t.status = "w_realizacji"; pushHist(t, ev("zmiana_statusu", `Status: ${statusLabel("w_kolejce")} → ${statusLabel("w_realizacji")}`, "w_kolejce", "w_realizacji")); }
    t.updatedAt = D.nowISO(); commit(); return entry;
  }
  function removeTimeEntry(taskId, entryId) {
    const t = get("tasks", taskId); const en = t && (t.timeEntries || []).find((x) => x.id === entryId); if (!en) return null;
    t.timeEntries = t.timeEntries.filter((x) => x.id !== entryId);
    pushHist(t, ev("usuniecie_wpisu_czasu", `Usunięto wpis czasu: ${memberName(en.personId) || "?"}, ${en.hours} h, ${en.date}`, en.hours, null));
    t.updatedAt = D.nowISO(); commit(); return en;
  }
  /* Team: zapis przekazania listy pracownikowi (dzień + wpis w historii). Dotyczy zadań, które trafiły do wyeksportowanej listy. */
  function markHandedOver(ids, label) {
    let n = 0;
    (ids || []).forEach((id) => { const t = get("tasks", id); if (!t || !t.team || t.deleted) return;
      t.handedAt = D.today(); t.updatedAt = D.nowISO(); pushHist(t, ev("przekazanie", `Przekazano na liście dla: ${memberName(t.assigneeId) || "?"}${label ? " (" + label + ")" : ""}`)); n++; });
    if (n) commit(); return n;
  }
  /* Team: usunięcie zadania. Rekord zostaje (deleted: true) z historią i wpisami czasu, żeby Rozliczenie się nie zmieniło.
     Znika z tablicy, wyszukiwarki, limitów i zależności. */
  function deleteTeamTask(id) {
    const t = get("tasks", id); if (!t || !t.team || t.deleted) return null;
    t.deleted = true; t.updatedAt = D.nowISO();
    pushHist(t, ev("usuniecie", "Usunięto zadanie (godziny zostają w rozliczeniu)"));
    commit(); return t;
  }
  /* Team: osoby. Bez usuwania (zadania i wpisy czasu wskazują na id): nieaktywna osoba znika z list wyboru. */
  function saveMember(id, vals) {
    const name = String((vals && vals.name) || "").trim(); const cur = id ? get("team", id) : null;
    if (!name && !cur) return null;
    const f = {};
    if (name) f.name = name;
    if ("role" in vals) f.role = String(vals.role || "").trim();
    if ("active" in vals) f.active = !!vals.active;
    if ("capH" in vals) { const n = Number(String(vals.capH).replace(",", ".")); f.capH = n > 0 && n <= 24 ? n : CT.config.teamCapH; }
    if ("order" in vals) f.order = Number(vals.order) || 0;
    if (cur) { Object.assign(cur, f, { updatedAt: D.nowISO() }); commit(); return cur; }
    const m = CT.mockData.memberCreate({ id: uid("tm"), order: db.team.length + 1, ...f });
    db.team.push(m); commit(); return m;
  }
  function findSub(list, sid) {
    for (const s of list) { if (s.id === sid) return s; const r = findSub(s.children || [], sid); if (r) return r; }
    return null;
  }
  function addSubtask(taskId, parentSubId, title) {
    const t = get("tasks", taskId); if (!t || !String(title || "").trim()) return null;
    const s = { id: uid("st"), title: String(title).trim(), done: false, planFrom: "", planTo: "", children: [] };
    const parent = parentSubId ? findSub(t.subtasks, parentSubId) : null;
    (parent ? parent.children : t.subtasks).push(s);
    t.updatedAt = D.nowISO(); commit(); return s;
  }
  function updateSubtask(taskId, subId, patch) {
    const t = get("tasks", taskId); const s = t && findSub(t.subtasks, subId); if (!s) return null;
    ["title", "done", "planFrom", "planTo"].forEach((k) => { if (k in patch) s[k] = patch[k]; });
    if ("done" in patch) s.doneAt = patch.done ? s.doneAt || D.nowISO() : "";
    t.updatedAt = D.nowISO(); commit(); return s;
  }
  /* Odhaczanie kroków: marks = { idKroku: { done, doneAt? } }. Zwraca poprzedni stan tych kroków w tym samym kształcie, do „Cofnij”. */
  function setSteps(taskId, marks) {
    const t = get("tasks", taskId); if (!t) return null; const prev = {};
    leaves(t.subtasks).forEach((s) => { const m = marks[s.id]; if (!m) return; prev[s.id] = { done: !!s.done, doneAt: s.doneAt || "" };
      s.doneAt = !m.done ? "" : "doneAt" in m ? m.doneAt : s.done ? s.doneAt || "" : D.nowISO(); s.done = !!m.done; });
    t.updatedAt = D.nowISO(); commit(); return prev;
  }
  /* Dopisuje kroki na końcu zadania albo podzadania (parentId). Istniejących nigdy nie zmienia. Zwraca id dodanych. */
  function addSteps(taskId, titles, parentId) {
    const t = get("tasks", taskId); const add = cleanSubs((titles || []).map((x) => ({ title: oneLine(x) }))); const par = t && parentId ? findSub(t.subtasks || [], parentId) : null; if (!t || !add.length || (parentId && !par)) return [];
    if (par) par.children = (par.children || []).concat(add); else t.subtasks = (t.subtasks || []).concat(add); t.updatedAt = D.nowISO(); commit(); return add.map((s) => s.id);
  }
  /* Szablon kroków zmienia się tylko w ustawieniach. Zadania, w których go użyto, zostają bez zmian. */
  function saveStepTemplate(id, v) {
    const cur = (db.settings.stepTemplates || []).find((x) => x.id === id); if (!cur) return { ok: false, error: "Nie ma takiego szablonu." };
    const o = { name: oneLine(v.name), prefix: cur.kind === "items" ? oneLine(v.prefix) : "", lines: (v.lines || []).map(oneLine).filter(Boolean) };
    if (!o.name) return { ok: false, error: "Podaj nazwę szablonu." };
    if (cur.kind === "items" ? !o.prefix : !o.lines.length) return { ok: false, error: cur.kind === "items" ? "Podaj treść kroku dla produktu." : "Wpisz co najmniej jeden krok." };
    Object.assign(cur, o); commit(); return { ok: true, item: cur };
  }
  function addStepTemplate(v, at) {
    const l = (db.settings.stepTemplates = db.settings.stepTemplates || []);
    const o = { id: v.id || uid("tpl"), name: oneLine(v.name), group: oneLine(v.group), kind: v.kind === "items" ? "items" : "list", prefix: oneLine(v.prefix), lines: (v.lines || []).map(oneLine).filter(Boolean) };
    if (!o.name) return { ok: false, error: "Podaj nazwę szablonu." }; if (!o.lines.length) return { ok: false, error: "Szablon musi mieć co najmniej jeden krok." };
    if (l.some((x) => x.id === o.id || x.name.toLowerCase() === o.name.toLowerCase())) return { ok: false, error: "Szablon o tej nazwie już jest. Podaj inną." };
    l.splice(at ?? l.length, 0, o); commit(); return { ok: true, item: o };
  }
  /* Usuwa tylko własne szablony. Dwa startowe zostają, można je zmieniać. Zadania się nie zmieniają. */
  function removeStepTemplate(id) {
    const l = db.settings.stepTemplates || []; const i = l.findIndex((x) => x.id === id); if (i < 0 || CT.config.stepTemplateDefaults.some((x) => x.id === id)) return null;
    const [item] = l.splice(i, 1); commit(); return { item, at: i };
  }
  /* „Wydziel jako zadanie”: podzadanie z pierwszego poziomu zostaje osobnym zadaniem w tej samej grupie i zabiera swoje kroki (z datami i id).
     vals: title, due, taskBrand. Oba zadania dostają wpis w historii. Wynik jest potrzebny do undoSplit. */
  function splitSub(taskId, subId, vals) {
    const t = get("tasks", taskId); const at = t && !t.team ? (t.subtasks || []).findIndex((x) => x.id === subId) : -1; const title = oneLine(vals.title); if (at < 0 || !title) return null;
    const sub = t.subtasks[at]; const same = {}; ["status", "priority", "owner", "group", "direction", "type", "salesChannel", "partner", "requester"].forEach((k) => { same[k] = t[k]; });
    const n = CT.mockData.taskCreate({ ...same, id: uid("tk"), start: D.today(), title, due: vals.due || "", taskBrand: vals.taskBrand || "", planFrom: sub.planFrom || "", planTo: sub.planTo || "", subtasks: cleanSubs(sub.children) });
    pushHist(n, ev("utworzenie", `Wydzielono z zadania „${t.title}”`)); pushHist(t, ev("wydzielenie", `Wydzielono jako osobne zadanie: „${title}”`));
    t.subtasks = t.subtasks.filter((x) => x.id !== subId); t.updatedAt = D.nowISO(); db.tasks.push(n); commit(); return { id: n.id, taskId, sub, at };
  }
  function undoSplit(s) {
    const t = get("tasks", s.taskId); if (!t || !get("tasks", s.id)) return false;
    db.tasks = db.tasks.filter((x) => x.id !== s.id); t.subtasks = t.subtasks.slice(); t.subtasks.splice(Math.min(s.at, t.subtasks.length), 0, s.sub);
    pushHist(t, ev("wydzielenie", `Cofnięto wydzielenie: „${s.sub.title}”`)); t.updatedAt = D.nowISO(); commit(); return true;
  }
  function removeSubtask(taskId, subId) {
    const t = get("tasks", taskId); if (!t) return; const ids = [].concat(subId);
    const strip = (a) => a.filter((s) => !ids.includes(s.id)).map((s) => ({ ...s, children: strip(s.children || []) }));
    t.subtasks = strip(t.subtasks); t.updatedAt = D.nowISO(); commit();
  }
  function setTaskPlan(taskId, planFrom, planTo) {
    const t = get("tasks", taskId); if (!t) return null;
    t.planFrom = planFrom || ""; t.planTo = planTo || ""; t.updatedAt = D.nowISO(); commit(); return t;
  }
  function confirmTaskWeek(taskId) {
    const t = get("tasks", taskId); if (!t) return null;
    t.weekConfirmedAt = D.today(); t.updatedAt = D.nowISO(); commit(); return t;
  }
  function archiveTask(taskId, flag) {
    const t = get("tasks", taskId); if (!t) return null;
    t.archived = flag !== false; t.updatedAt = D.nowISO();
    pushHist(t, ev(t.archived ? "archiwizacja" : "przywrocenie", t.archived ? "Przeniesiono do archiwum" : "Przywrócono z archiwum"));
    commit(); return t;
  }
  function addTaskNote(taskId, text) {
    const t = get("tasks", taskId); if (!t || !String(text || "").trim()) return null;
    pushHist(t, ev("wpis_reczny", String(text).trim())); t.updatedAt = D.nowISO(); commit(); return t;
  }
  /* Dopisuje wartość do listy zadań (grupy, marki zadań, kierunki, typy), jeśli jej jeszcze nie ma. */
  function ensureTaskListValue(list, value) {
    const v = String(value || "").trim(); if (!v) return;
    const tl = db.settings.taskLists; tl[list] = tl[list] || [];
    if (!tl[list].some((x) => x.toLowerCase() === v.toLowerCase())) { tl[list].push(v); commit(); }
  }
  /* Import zadań z CSV (js/logic/taskImport.js). mode: "skip" pomija zadania o tej samej nazwie,
     "merge" uzupełnia istniejące: tylko puste pola i brakujące podzadania, odhacza (nigdy nie cofa). Jedna zmiana danych. */
  function applyTaskImport(specs, mode) {
    const sum = { created: 0, updated: 0, skipped: 0, subAdded: 0, subDone: 0 };
    const key = (s) => String(s).trim().toLowerCase();
    const fresh = (arr) => arr.map((s) => ({ id: uid("st"), title: s.title, done: !!s.done, planFrom: "", planTo: "", children: fresh(s.children || []) }));
    const mergeSubs = (cur, inc) => {
      inc.forEach((s) => {
        const f = cur.find((x) => key(x.title) === key(s.title));
        if (!f) { cur.push(...fresh([s])); sum.subAdded++; return; }
        if (s.done && !(f.children || []).length && !f.done) { f.done = true; sum.subDone++; }
        mergeSubs(f.children = f.children || [], s.children || []);
      });
    };
    const tl = db.settings.taskLists;
    const addList = (l, v) => { if (!v) return; tl[l] = tl[l] || []; if (!tl[l].some((x) => x.toLowerCase() === v.toLowerCase())) tl[l].push(v); };
    specs.forEach((sp) => {
      const cur = db.tasks.find((t) => !t.archived && !t.team && key(t.title) === key(sp.title));
      [["groups", sp.group], ["brands", sp.taskBrand], ["directions", sp.direction], ["types", sp.type], ["channels", sp.salesChannel]].forEach(([l, v]) => addList(l, v));
      if (cur) {
        if (mode !== "merge") { sum.skipped++; return; }
        const snapBefore = JSON.stringify([cur.description, cur.group, cur.taskBrand, cur.direction, cur.type, cur.salesChannel, cur.partner, cur.requester, cur.www, cur.start, cur.due, cur.eta, cur.priority, cur.effort, cur.hard, cur.subtasks]);
        ["description", "group", "taskBrand", "direction", "type", "salesChannel", "partner", "requester", "www", "start", "due", "eta", "priority"].forEach((k) => { if (!cur[k] && sp[k]) cur[k] = sp[k]; });
        if (cur.effort == null && sp.effort != null) cur.effort = sp.effort;
        if (!cur.hard && sp.hard) cur.hard = true;
        mergeSubs(cur.subtasks = cur.subtasks || [], sp.subtasks);
        const snapAfter = JSON.stringify([cur.description, cur.group, cur.taskBrand, cur.direction, cur.type, cur.salesChannel, cur.partner, cur.requester, cur.www, cur.start, cur.due, cur.eta, cur.priority, cur.effort, cur.hard, cur.subtasks]);
        if (snapAfter !== snapBefore) { cur.updatedAt = D.nowISO(); sum.updated++; } else sum.skipped++;
        return;
      }
      const t = CT.mockData.taskCreate({ id: uid("tk"), start: D.today(), owner: role(), ...sp, subtasks: fresh(sp.subtasks), holdAt: sp.status === "wstrzymane" ? D.today() : "" });
      delete t.line; pushHist(t, ev("utworzenie", "Zaimportowano z pliku CSV")); db.tasks.push(t); sum.created++;
    });
    if (sum.created || sum.updated) commit();
    return sum;
  }
  function resetAll() { db = CT.mockData.create(); migrate(); loadHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); commit(); }

  /* Każda operacja zapisu najpierw sprawdza, czy karta jest aktualna. Odczyty działają zawsze. */
  const writers = { add, update, remove, setSettings, createPost, savePost, deletePost, addVersion, duplicateVersion, deleteVersion,
    moveVersion, saveVersion, setStatus, sendForApproval, approve, requestChanges, markPublished, setPublishedUrl, setFeedOrder,
    applyFeedOrderToDates, schedule, setTemplate, setGfxReady, deleteTemplate, saveNewsletter, deleteNewsletter, addComment, resolveComment, addAsset, deleteAsset, upsertAnalytics,
    markRead, markAllRead, importJSON, importMeta, importMetaResults, importLinkedIn, clearDemo, resetAll,
    saveTask, setSteps, addSteps, saveStepTemplate, addStepTemplate, removeStepTemplate, splitSub, undoSplit, addSubtask, updateSubtask, removeSubtask, setTaskPlan, confirmTaskWeek, archiveTask, addTaskNote, ensureTaskListValue, applyTaskImport,
    addTimeEntry, removeTimeEntry, saveMember, deleteTeamTask, markHandedOver,
    saveShortcut, deleteShortcut, saveChecklist, deleteChecklist, startChecklist, toggleStep, finishChecklist, dropChecklist, restoreRun };
  const guarded = {};
  Object.entries(writers).forEach(([k, fn]) => { guarded[k] = (...a) => { assertFresh(); return fn(...a); }; });

  return {
    init, reload, subscribe, onLoad, onStale, isStale, markStale, list, get, myTasks, teamTasks, teamAll, memberName, settings, role, userLabel, chName, postTitle, topicByTitle, assetUsage, exportJSON,
    ...guarded,
  };
})();
