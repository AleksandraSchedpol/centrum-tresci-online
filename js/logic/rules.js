/* Logika biznesowa w jednym miejscu: statusy (także wyliczane), filtry, alerty, rytm, kontrola plików. */
CT.rules = (() => {
  const D = CT.dates;
  const R = () => CT.repo;
  const FINAL = ["opublikowany", "anulowany"];

  function statusMeta(id) {
    const base = CT.config.statuses.find((s) => s.id === id) || { id, label: id, color: "#999999" };
    const o = (R().settings().statusOverrides || {})[id] || {};
    return { ...base, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v)) };
  }
  /* Status widoczny w interfejsie. Do opublikowania i Opóźniony wynikają z terminu, nie są zapisywane. */
  function displayStatus(v) {
    if (FINAL.includes(v.status)) return v.status;
    if (["zatwierdzony", "zaplanowany"].includes(v.status)) {
      const t = D.today();
      if (v.date < t) return "opozniony";
      if (v.date === t && (!v.time || v.time <= D.nowTime())) return "do_opublikowania";
    }
    return v.status;
  }
  const isLate = (v) => !FINAL.includes(v.status) && !!v.date && v.date < D.today();
  const isFeed = (v) => v.format !== "Stories";

  /* Filtr globalny z panelu kanałów. */
  const channelFilter = () => (CT.ui.state.channel && CT.ui.state.channel !== "all" ? CT.ui.state.channel : null);
  const brandFilter = () => { const c = R().get("channels", channelFilter()); return c ? c.brandId : null; };
  function inFilter(v) {
    const cf = channelFilter();
    if (cf) return v.channelId === cf;
    const ch = R().get("channels", v.channelId);
    return !!ch && ch.active !== false;
  }
  const brandMatch = (brandId) => { const b = brandFilter(); return !b || !brandId || brandId === b; };

  /* Stałe dni postów działają tylko po włączeniu w ustawieniach kanału (feedDaysOn). Bez nich liczy się minimum w tygodniu (perWeek). */
  const fixedDays = (ch) => { const r = (ch && ch.rhythm) || {}; return r.feedDaysOn ? r.feedDays || [] : []; };
  function warnings(v) {
    const ch = R().get("channels", v.channelId);
    if (!ch || !v.date) return [];
    const r = ch.rhythm || {};
    const dw = D.dow(v.date);
    const w = [];
    if (r.noFeedWeekend && isFeed(v) && (dw === 0 || dw === 6)) w.push("W weekend na tym kanale publikujemy tylko stories.");
    else if (fixedDays(ch).length && isFeed(v) && !fixedDays(ch).includes(dw)) w.push(`Dni postów na tym kanale: ${fixedDays(ch).map((x) => D.DOW_FULL[x]).join(", ")}.`);
    if (r.storiesDays && r.storiesDays.length && !isFeed(v) && !r.storiesDays.includes(dw)) w.push(`Dni stories na tym kanale: ${r.storiesDays.map((x) => D.DOW_FULL[x]).join(", ")}.`);
    if (r.storiesPerDay && !isFeed(v)) {
      const n = R().list("versions", (x) => x.channelId === v.channelId && x.date === v.date && !isFeed(x) && x.status !== "anulowany").length;
      if (n > r.storiesPerDay) w.push(`Więcej niż ${r.storiesPerDay} stories tego dnia.`);
    }
    return w;
  }
  /* Lista „Do uzupełnienia przed publikacją” (wersja + jej post). Nic nie jest zapisywane. Tytuł „Bez tytułu…” to wartość zastępcza z formularza Nowy post. */
  /* Grafika jest, gdy wersja ma plik z Biblioteki albo odhaczone „Grafika gotowa” (plik zostaje poza aplikacją). */
  const hasGfx = (v) => !!(v.assetIds && v.assetIds.length) || !!v.gfxReady;
  function todo(v) {
    if (FINAL.includes(v.status)) return [];
    const p = R().get("posts", v.postId) || {}; const out = [];
    if (!p.title || /^Bez tytułu/.test(p.title)) out.push("tytuł roboczy");
    if (!p.pillarId) out.push("filar treści");
    if (!v.text || !v.text.trim()) out.push("tekst");
    if (!hasGfx(v)) out.push("grafika");
    return out;
  }
  /* Etap workflow wersji (do kafelka Workflow i filtra „Etap” w Kartach postów): dodania (sam temat), uzupelnienia (jest część treści, są braki z todo()), gotowe (komplet, jeszcze niezaplanowane), zaplanowane, opublikowane. Anulowane: null. */
  function stage(v) {
    if (v.status === "anulowany") return null;
    if (v.status === "opublikowany") return "opublikowane";
    /* Etap wynika z kompletności treści, nie tylko ze statusu: wersja „zaplanowana” z samym tematem (data jest, tekstu i grafiki brak) to nadal „do dodania”. */
    const planned = ["zaplanowany", "zatwierdzony"].includes(v.status);
    if (!(v.text && v.text.trim()) && !hasGfx(v)) return "dodania";
    if (todo(v).length) return "uzupelnienia";
    return planned ? "zaplanowane" : "gotowe";
  }
  function issues(v) {
    const out = [];
    if (!v.text || !v.text.trim()) out.push("brak tekstu");
    if (!hasGfx(v)) out.push("brak grafiki");
    return out;
  }

  /* Stan posta w Harmonogramie: off (anulowany), pub (opublikowany), late (po terminie), miss (brak opisu lub grafiki albo zgłoszone poprawki), ok (komplet). */
  function planState(v) {
    if (v.status === "anulowany") return "off";
    if (v.status === "opublikowany") return "pub";
    if (isLate(v)) return "late";
    return issues(v).length || v.status === "poprawki" ? "miss" : "ok";
  }

  /* Stan wydania newslettera na tej samej skali co planState. */
  function nlState(n) {
    if (n.status === "anulowany") return "off";
    if (n.status === "wyslany") return "pub";
    if (n.date && n.date < D.today()) return "late";
    return n.status === "gotowy" ? "ok" : "miss";
  }
  /* Publikacje od dnia a do dnia b: jedno liczenie dla Harmonogramu i Mapy tygodnia. Jedna wersja kanałowa = jedna publikacja,
     newsletter też jest publikacją (nie należy do żadnego kanału, więc filtr kanału go ukrywa). Bez anulowanych.
     Kanał wyłączony („do decyzji”) liczy się, gdy ma posty. */
  function publications(a, b) {
    const cf = channelFilter(); const hit = (d) => !!d && d >= a && d <= b;
    const vs = R().list("versions", (v) => (cf ? v.channelId === cf : !!R().get("channels", v.channelId)) && v.status !== "anulowany" && hit(v.date));
    const ns = cf ? [] : R().list("newsletters", (n) => n.status !== "anulowany" && hit(n.date));
    return [...vs.map((v) => ({ kind: "post", id: v.id, date: v.date, time: v.time || "", rec: v, state: planState(v) })), ...ns.map((n) => ({ kind: "newsletter", id: n.id, date: n.date, time: "", rec: n, state: nlState(n) }))]
      .sort((x, y) => (x.date + (x.time || "99")).localeCompare(y.date + (y.time || "99")));
  }

  /* Bank tematów: gdzie i kiedy temat był użyty. Nic nie jest zapisywane, wszystko wynika z postów i newsletterów powiązanych przez topicId,
     więc zmiana terminu albo anulowanie od razu poprawia datę. state: used (opublikowany), plan (przed nami), late (termin minął, niepotwierdzony).
     Data użycia: planowana, a gdy post wyszedł wcześniej, rzeczywista. Zwraca Map: topicId → użycia od najnowszego. */
  function topicIndex() {
    const m = new Map(); const t = D.today(); const add = (id, u) => { if (!m.has(id)) m.set(id, []); m.get(id).push(u); };
    const real = (d, at) => { const x = at ? D.dayOf(at) : ""; return x && (!d || x < d) ? x : d; };
    const st = (done, d) => (done ? "used" : d < t ? "late" : "plan");
    const posts = new Map(R().list("posts", (p) => !!p.topicId).map((p) => [p.id, p]));
    R().list("versions", (v) => posts.has(v.postId) && v.status !== "anulowany" && !!(v.date || (v.status === "opublikowany" && v.publishedAt))).forEach((v) => { const pub = v.status === "opublikowany";
      add(posts.get(v.postId).topicId, { kind: "post", id: v.id, postId: v.postId, channelId: v.channelId, date: pub ? real(v.date, v.publishedAt) : v.date, state: st(pub, v.date), route: `post/${v.postId}?v=${v.id}`, title: posts.get(v.postId).title }); });
    R().list("newsletters", (n) => !!n.topicId && n.status !== "anulowany" && !!n.date).forEach((n) => { const s = n.status === "wyslany";
      add(n.topicId, { kind: "newsletter", id: n.id, channelId: "", date: s ? real(n.date, n.sentAt) : n.date, state: st(s, n.date), route: `newsletter/plan?nl=${n.id}`, title: n.title }); });
    m.forEach((l) => l.sort((a, b) => b.date.localeCompare(a.date))); return m;
  }
  const topicUses = (id) => (id && topicIndex().get(id)) || [];
  /* Status tematu do pokazania: po publikacji „W planie” zmienia się w „Wykorzystany”, chyba że kolejne użycie jest w planie. Wyliczane, nie zapisywane,
     więc temat zostaje na listach wyboru i można go użyć ponownie. */
  const topicStatus = (t, uses = topicUses(t.id)) => (t.status === "w_planie" && uses.length && uses.every((u) => u.state === "used") ? "wykorzystany" : t.status);
  const daysApart = (a, b) => Math.round((D.toUTC(a) - D.toUTC(b)) / 86400000);
  /* Posty i newslettery z tematem, które powstają, ale nie mają jeszcze terminu (więc nie ma ich w topicIndex). Zwraca Map: topicId → lista. */
  function topicDrafts() {
    const m = new Map(); const add = (id, x) => { if (!m.has(id)) m.set(id, []); m.get(id).push(x); };
    const posts = new Map(R().list("posts", (p) => !!p.topicId).map((p) => [p.id, p])); const seen = new Set(); const item = (p, ch, q = "") => ({ kind: "post", postId: p.id, channelId: ch, route: `post/${p.id}${q}`, title: p.title });
    R().list("versions", (v) => posts.has(v.postId)).forEach((v) => { seen.add(v.postId); const p = posts.get(v.postId); if (!v.date && !["anulowany", "opublikowany"].includes(v.status)) add(p.topicId, item(p, v.channelId, `?v=${v.id}`)); });
    posts.forEach((p) => { if (!seen.has(p.id)) add(p.topicId, item(p, "")); });
    R().list("newsletters", (n) => !!n.topicId && !n.date && !["anulowany", "wyslany"].includes(n.status)).forEach((n) => add(n.topicId, { kind: "newsletter", channelId: "", route: `newsletter/plan?nl=${n.id}`, title: n.title }));
    return m;
  }
  /* Grupa tematu w Banku: off (odłożony albo ręcznie „Wykorzystany”), plan (ma post przed sobą lub w przygotowaniu),
     fresh (użyty w ostatnich topicRepeatDays dniach), free (do wzięcia). Z kanałem liczą się tylko użycia na nim. */
  function topicGroup(t, uses, drafts = [], channelId = "") {
    if (t.status === "odlozony" || t.status === "wykorzystany") return "off";
    const on = (x) => !channelId || x.channelId === channelId; const l = uses.filter(on);
    if (l.some((u) => u.state === "plan") || drafts.some(on)) return "plan";
    const last = l.find((u) => u.state !== "plan"); return last && daysApart(D.today(), last.date) <= CT.config.topicRepeatDays ? "fresh" : "free";
  }
  /* Najbliższe użycie tematu na jednym z kanałów w odstępie krótszym niż topicRepeatDays od daty (w obie strony). skipPost: post, którego dotyczy pytanie. */
  function topicRepeat(uses, channelIds, date, skipPost = "") {
    return uses.filter((u) => u.kind === "post" && u.postId !== skipPost && channelIds.includes(u.channelId) && Math.abs(daysApart(date, u.date)) <= CT.config.topicRepeatDays)
      .sort((a, b) => Math.abs(daysApart(date, a.date)) - Math.abs(daysApart(date, b.date)))[0] || null;
  }

  /* Gotowość wersji: temat jest zawsze (tytuł posta), treść = niepusty tekst, grafika = hasGfx().
     level: "ready" (komplet), "soft" (czegoś brakuje, jest jeszcze czas), "active" (brakuje, a termin mieści się
     w oknie przypomnień z Ustawień), "none" (po terminie albo zamknięty, bez podświetlenia). Nic z tego nie jest zapisywane. */
  const remindDays = () => { const n = Number(R().settings().remindDays); return Number.isFinite(n) && n >= 1 ? Math.round(n) : 10; };
  const daysTo = (date) => Math.round((D.toUTC(date) - D.toUTC(D.today())) / 86400000);
  function readiness(v) {
    const text = !!(v.text && v.text.trim()); const gfx = hasGfx(v);
    const missing = []; if (!text) missing.push("treści"); if (!gfx) missing.push("grafiki");
    const live = !FINAL.includes(v.status) && !!v.date && v.date >= D.today();
    const days = v.date ? daysTo(v.date) : null;
    const level = !missing.length ? "ready" : !live ? "none" : days <= remindDays() ? "active" : "soft";
    const label = !text && !gfx ? "Sam temat" : !text ? "Brak treści" : "Brak grafiki";
    return { text, gfx, missing, days, level, label, gap: level === "soft" || level === "active" };
  }

  /* Zadania: aktywne = nie w archiwum, W realizacji lub W kolejce (Pomysły i Wykonane nie alarmują).
     Bieżący termin to nowy termin zakończenia (eta), a gdy go brak, termin zakończenia (due). */
  const taskActive = (t) => !t.archived && ["w_realizacji", "w_kolejce"].includes(t.status);
  /* Otwarte do pracy: bez wykonanych i wstrzymanych (wstrzymane nie wchodzą do planu tygodnia, Mojego dnia ani do zaległych). */
  const taskOpen = (t) => !t.archived && !["wykonane", "wstrzymane"].includes(t.status);
  const taskDue = (t) => t.eta || t.due || "";
  /* Aktywne zadania z terminem nie późniejszym niż `until` (bez filtra marki; filtr marki stosuje wywołujący). */
  const tasksDueBy = (until) => R().myTasks((x) => taskActive(x) && taskDue(x) && taskDue(x) <= until);
  /* Podzadania: liście drzewa (zadanie bez dzieci liczy się jako jeden krok). */
  const subLeaves = (list) => (list || []).flatMap((s) => ((s.children || []).length ? subLeaves(s.children) : [s]));
  const subDone = (s) => ((s.children || []).length ? subLeaves(s.children).every((x) => x.done) : !!s.done);
  const taskProgress = (t) => { const l = subLeaves(t.subtasks); return l.length ? { done: l.filter((x) => x.done).length, total: l.length } : null; };
  /* Ile razy przesunięto termin (zdarzenia nowego terminu; stary wpis eta bez historii liczy się jako jedno). */
  const taskMoves = (t) => Math.max((t.history || []).filter((e) => e.type === "zmiana_nowego_terminu" && e.to).length, t.eta ? 1 : 0);
  /* Względny opis dnia, jeden dla całej aplikacji: „minął wczoraj”, „dziś”, „jutro”, „za 4 dni”. */
  const relDay = (d) => { const n = dayDiff(d, D.today()); return n < -1 ? `minął ${-n} dni temu` : n === -1 ? "minął wczoraj" : n === 0 ? "dziś" : n === 1 ? "jutro" : `za ${n} dni`; };
  const dayDiff = (a, b) => Math.round((new Date(a + "T12:00:00Z") - new Date(b + "T12:00:00Z")) / 864e5);
  /* Alerty zadania: s=2 pilne, s=1 uwaga. Dotyczą tylko zadań aktywnych. */
  function taskAlerts(t) {
    const out = []; if (!taskActive(t)) return out;
    const cur = taskDue(t); if (!cur) return out;
    const d = dayDiff(cur, D.today()); const hd = t.hard ? " (nieprzekładalne)" : "";
    if (d < 0) out.push({ s: 2, x: `${t.eta ? "Nowy termin" : "Termin"} ${relDay(cur)}${hd}${t.eta ? "" : ", ustal nowy"}` });
    else if (d <= 7) out.push({ s: 1, x: `Termin ${relDay(cur)}${hd}` });
    return out;
  }
  /* Plan realizacji (planFrom/planTo) zadań i podzadań: co jest do pracy w danym tygodniu (a..b).
     Plan nie jest terminem zakończenia. Wykonane podzadania nie wchodzą do planu. */
  const planHit = (n, a, b) => !!n.planFrom && n.planFrom <= b && (n.planTo || n.planFrom) >= a;
  function planSubs(list, a, b) { const out = []; (list || []).forEach((s) => { if (!RL_subDone(s) && planHit(s, a, b)) out.push(s); out.push(...planSubs(s.children, a, b)); }); return out; }
  const RL_subDone = (s) => ((s.children || []).length ? subLeaves(s.children).every((x) => x.done) : !!s.done);
  /* Kroki na dni. Krok to najniższy poziom podzadań, jego dzień to planFrom (z karty może mieć też koniec, planTo).
     Niezrobiony krok z minionym dniem jest pokazywany dziś. To tylko wyliczenie: zapisana data się nie zmienia, nic nie trafia do historii.
     Zrobiony krok zostaje w dniu, w którym go zrobiono. */
  const stepDay = (s) => { const t = D.today(); return !s.planFrom ? "" : s.done ? (s.doneAt ? D.dayOf(s.doneAt) : s.planFrom) : s.planFrom > t ? s.planFrom : t; };
  const stepLate = (s) => (!s.done && s.planFrom && (s.planTo || s.planFrom) < D.today() ? s.planFrom : "");
  const stepsOn = (t, a, b) => { const out = []; const walk = (l, up) => (l || []).forEach((s) => { if ((s.children || []).length) { walk(s.children, s.title); return; } const day = stepDay(s); if (day && day >= a && day <= b) out.push({ taskId: t.id, task: t.title, up, id: s.id, title: s.title, done: !!s.done, day, late: stepLate(s) }); }); walk(t.subtasks, ""); return out; };
  /* Kroki otwartych zadań w tygodniu (poniedziałek a), każdy raz. W dniu: zaległe, do zrobienia, zrobione. */
  const weekSteps = (a) => { const PR = { "A+": 0, B: 1, C: 2, D: 3 }; const b = D.addDays(a, 6);
    return R().myTasks(taskOpen).flatMap((t) => stepsOn(t, a, b).map((s) => ({ ...s, pr: PR[t.priority] ?? 2 }))).sort((x, y) => x.day.localeCompare(y.day) || x.done - y.done || (y.late ? 1 : 0) - (x.late ? 1 : 0) || x.late.localeCompare(y.late) || x.pr - y.pr); };
  const stepsToday = (t) => stepsOn(t, D.today(), D.today()).filter((s) => !s.done);
  const STATUS_ORD = { w_realizacji: 0, w_kolejce: 1, pomysly: 2 };
  /* Zadania z pracą zaplanowaną w tygodniu: [{ t, own, subs }], najpierw W realizacji, potem wg początku planu. */
  function weekWork(a) {
    const b = D.addDays(a, 6);
    return R().myTasks(taskOpen).map((t) => ({ t, own: planHit(t, a, b), subs: planSubs(t.subtasks, a, b) }))
      .filter((r) => r.own || r.subs.length)
      .sort((p, q) => STATUS_ORD[p.t.status] - STATUS_ORD[q.t.status] || (p.t.planFrom || "9").localeCompare(q.t.planFrom || "9"));
  }
  /* W realizacji, ale bez planu na tydzień (ani zadanie, ani żadne podzadanie). */
  const noPlanTasks = (a) => { const b = D.addDays(a, 6); return R().myTasks((t) => !t.archived && t.status === "w_realizacji" && !planHit(t, a, b) && !planSubs(t.subtasks, a, b).length && !(D.today() >= a && D.today() <= b && stepsToday(t).length)); };
  /* Terminy zakończenia (bieżące) przypadające w tygodniu, zadania aktywne. */
  const weekDeadlines = (a) => { const b = D.addDays(a, 6); return R().myTasks((t) => taskActive(t) && taskDue(t) >= a && taskDue(t) <= b).sort((x, y) => taskDue(x).localeCompare(taskDue(y))); };
  /* Zadania z postów (Etap F): WYLICZANE, nigdzie nie zapisywane. Jedno zadanie na post. Otwarte, dopóki któraś niezanulowana
     wersja nie jest zaplanowana ani opublikowana. Kroki: tytuł i filar (raz na post), tekst, grafika i zaplanowanie (na wersję).
     Zwracany obiekt ma kształt zadania, więc taskAlerts/taskProgress działają bez zmian. Opcjonalny filtr kanału z panelu. */
  function postTasks() {
    const out = [];
    R().list("posts").forEach((p) => {
      const vs = R().list("versions", (v) => v.postId === p.id && v.status !== "anulowany" && inFilter(v));
      if (!vs.length) return;
      const open = vs.filter((v) => !["zaplanowane", "opublikowane"].includes(stage(v)));
      if (!open.length) return;
      const subs = [];
      if (!p.title || /^Bez tytułu/.test(p.title)) subs.push({ id: `${p.id}:title`, title: "Nadaj tytuł roboczy", done: false });
      if (!p.pillarId) subs.push({ id: `${p.id}:pillar`, title: "Wybierz filar treści", done: false });
      vs.forEach((v) => {
        const ch = R().chName(v.channelId); const fin = FINAL.includes(v.status); const planned = fin || ["zaplanowane"].includes(stage(v));
        subs.push({ id: `${v.id}:text`, title: `${ch}: tekst`, done: planned || !!(v.text && v.text.trim()) });
        subs.push({ id: `${v.id}:gfx`, title: `${ch}: grafika`, done: planned || hasGfx(v) });
        subs.push({ id: `${v.id}:plan`, title: `${ch}: zaplanuj publikację`, done: planned });
      });
      const dates = open.map((v) => v.date).filter(Boolean).sort();
      const due = dates[0] || "";
      const started = open.some((v) => (v.text && v.text.trim()) || hasGfx(v));
      const near = due && dayDiff(due, D.today()) <= remindDays();
      out.push({ id: "post:" + p.id, auto: true, postId: p.id, title: `Post: ${p.title || "Bez tytułu"}`, status: started || near ? "w_realizacji" : "w_kolejce",
        due, eta: "", archived: false, priority: "", group: "Social media", subtasks: subs, history: [], versionId: open[0].id });
    });
    return out.sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
  }
  /* Cotygodniowe potwierdzenie: W realizacji, Wstrzymane oraz W kolejce z terminem w ciągu 14 dni. Sprawdzone = potwierdzone od początku tego tygodnia. */
  const reviewable = () => R().myTasks((t) => !t.archived && (["w_realizacji", "wstrzymane"].includes(t.status) || (t.status === "w_kolejce" && taskDue(t) && dayDiff(taskDue(t), D.today()) <= 14)));
  const reviewed = (t) => !!t.weekConfirmedAt && t.weekConfirmedAt >= D.weekStart(D.today());
  /* Przypomnienie po otwarciu aplikacji: od wybranego dnia tygodnia (1 = poniedziałek) aż wszystko będzie sprawdzone. */
  function reviewReminder() {
    const items = reviewable(); const pend = items.filter((t) => !reviewed(t)).length; if (!pend) return null;
    const day = (D.dow(D.today()) + 6) % 7 + 1; const from = Number((R().settings() || {}).taskReviewDay) || 1;
    return day >= from ? { pending: pend, total: items.length } : null;
  }
  /* --- Mój dzień i Mapa tygodnia: wszystko wyliczane z istniejących danych, nic nie jest zapisywane --- */
  const taskDoneDay = (t) => { if (t.status !== "wykonane") return ""; const e = (t.history || []).filter((x) => x.type === "zmiana_statusu" && x.to === "wykonane").pop(); return e ? D.dayOf(e.at) : ""; };
  /* Zamknięte od dnia a do dnia b: własne zadania, opublikowane posty (jeden post liczy się raz) i wysłane newslettery. */
  function closedIn(a, b) {
    const hit = (d) => !!d && d >= a && d <= b; const posts = new Map();
    const vs = R().list("versions", (v) => inFilter(v) && v.status === "opublikowany" && hit(D.dayOf(v.publishedAt))); vs.forEach((v) => { if (!posts.has(v.postId)) posts.set(v.postId, v); });
    const tasks = R().myTasks((t) => hit(taskDoneDay(t))); const newsletters = R().list("newsletters", (n) => n.status === "wyslany" && hit(D.dayOf(n.sentAt)));
    return { tasks, posts: [...posts.values()], versions: vs.length, newsletters, n: tasks.length + posts.size + newsletters.length };
  }
  /* ---------- Raport dla zarządu ----------
     Okresy co 14 dni od settings.reportFrom. cur = okres, w którym jest dziś; def = ostatni zakończony (przed końcem pierwszego: pierwszy). */
  const REP_DAYS = 14;
  function repPeriods() {
    const s0 = R().settings().reportFrom || D.weekStart(D.today()); const cur = Math.max(0, Math.floor(dayDiff(D.today(), s0) / REP_DAYS));
    return { cur, def: Math.max(0, cur - 1), next: D.addDays(s0, REP_DAYS * (cur + 1)), at: (i) => [D.addDays(s0, REP_DAYS * i), D.addDays(s0, REP_DAYS * (i + 1) - 1)] };
  }
  /* Przesunięcie: tylko gdy nowy termin różni się od pierwotnego. days = null, gdy nie było pierwotnego. */
  const taskShift = (t) => (t.eta && t.eta !== t.due ? { days: t.due ? dayDiff(t.eta, t.due) : null, n: taskMoves(t) } : null);
  const repState = (t) => { const d = taskDue(t); return t.status === "wstrzymane" ? "wstrzymane" : d && d < D.today() ? "po_terminie" : t.status === "w_kolejce" ? "w_kolejce" : taskShift(t) ? "przesuniete" : !d ? "bez_terminu" : "w_terminie"; };
  /* Stan na dziś, a zakres a..b decyduje tylko o zadaniach wykonanych. W kolejce wchodzą, gdy są po terminie albo przesunięte.
     f = { k: pole zadania, v: wartość } zawęża liczby i tabele. Wykonane obejmują też zadania przeniesione później do archiwum. */
  function boardReport(a, b, f) {
    const hit = (t) => !f || (t[f.k] || "").trim() === f.v; const mine = R().myTasks(hit);
    const rows = mine.filter((t) => !t.archived && (["w_realizacji", "wstrzymane"].includes(t.status) || (t.status === "w_kolejce" && (taskShift(t) || (taskDue(t) && taskDue(t) < D.today())))))
      .map((t) => ({ t, state: repState(t), due: taskDue(t), shift: taskShift(t), p: taskProgress(t), subs: (t.subtasks || []).filter((s) => (s.children || []).length).map((s) => ({ title: s.title, ...taskProgress({ subtasks: s.children }) })) }));
    const w = (x) => (x.state === "po_terminie" ? 0 : x.state === "wstrzymane" ? 2 : 1);
    rows.sort((x, y) => w(x) - w(y) || (x.due || "9").localeCompare(y.due || "9") || x.t.title.localeCompare(y.t.title, "pl"));
    const names = ((R().settings().taskLists || {}).groups || []).slice(); rows.forEach((x) => { if (x.t.group && !names.includes(x.t.group)) names.push(x.t.group); });
    const groups = names.concat([""]).map((g) => ({ name: g, rows: rows.filter((x) => (x.t.group || "") === g) })).filter((g) => g.rows.length);
    const done = mine.map((t) => ({ t, day: taskDoneDay(t), due: taskDue(t) })).filter((x) => x.day && x.day >= a && x.day <= b).map((x) => ({ ...x, diff: x.due ? dayDiff(x.day, x.due) : null })).sort((x, y) => x.day.localeCompare(y.day) || x.t.title.localeCompare(y.t.title, "pl"));
    const n = (fn) => rows.filter(fn).length;
    return { groups, done, noDay: mine.filter((t) => !t.archived && t.status === "wykonane" && !taskDoneDay(t)).length,
      n: { done: done.length, active: n((x) => x.t.status === "w_realizacji"), hold: n((x) => x.state === "wstrzymane"), late: n((x) => x.state === "po_terminie"), moved: n((x) => !!x.shift) } };
  }
  /* Własne otwarte zadania tygodnia: plan pracy albo termin w tygodniu; w bieżącym tygodniu także zaległe. */
  function weekTasks(a) {
    const b = D.addDays(a, 6); const t = D.today(); const cur = t >= a && t <= b; const PR = { "A+": 0, B: 1, C: 2, D: 3 }; const pr = (x) => (x.priority in PR ? PR[x.priority] : 2);
    const due = (k) => (taskActive(k) ? taskDue(k) : "");
    return R().myTasks(taskOpen).filter((k) => planHit(k, a, b) || planSubs(k.subtasks, a, b).length || (cur && stepsToday(k).length) || (due(k) && due(k) <= b && (due(k) >= a || cur)))
      .sort((x, y) => (due(y) && due(y) < t ? 1 : 0) - (due(x) && due(x) < t ? 1 : 0) || (y.hard ? 1 : 0) - (x.hard ? 1 : 0) || pr(x) - pr(y) || (due(x) || "9").localeCompare(due(y) || "9"));
  }
  /* Paski tygodnia (poniedziałek a): { mine, posts, pubs, people, queue }. Pasek: from, to (przycięte do tygodnia), due = termin zakończenia.
     posts = jeden wiersz na post (Mój dzień), pubs = jedna publikacja na kanał (Mapa tygodnia, liczona jak w Harmonogramie). */
  function weekLanes(a) {
    const b = D.addDays(a, 6); const t = D.today(); const cut = (f, e) => ({ from: f < a ? a : f, to: e > b ? b : e });
    const mine = [];
    for (const k of R().myTasks(taskOpen)) {
      const bars = [...(planHit(k, a, b) ? [k] : []), ...planSubs(k.subtasks, a, b)].map((n) => ({ id: k.id, title: n === k ? k.title : `${n.title} (${k.title})`, ...cut(n.planFrom, n.planTo || n.planFrom) }));
      const due = taskActive(k) ? taskDue(k) : "";
      if (due && due >= a && due <= b) { const on = bars.find((x) => x.from <= due && x.to >= due); if (on) on.due = due; else bars.push({ id: k.id, title: k.title, from: due, to: due, due }); }
      bars.forEach((x) => { x.late = !!due && due < t; }); mine.push(...bars);
    }
    const posts = new Map();
    R().list("versions", (v) => inFilter(v) && v.status !== "anulowany" && v.date >= a && v.date <= b).forEach((v) => {
      const key = `${v.postId}|${v.date}`; const done = v.status === "opublikowany"; const p = posts.get(key);
      const miss = done ? [] : issues(v); const ch = R().get("channels", v.channelId); const plat = ch ? ch.platform : "";
      if (p) { p.where.push(R().chName(v.channelId)); if (plat && !p.plats.includes(plat)) p.plats.push(plat); p.done = p.done && done; miss.forEach((m) => { if (!p.miss.includes(m)) p.miss.push(m); }); if (!p.assetId) p.assetId = (v.assetIds || [])[0]; return; }
      posts.set(key, { id: v.id, route: `post/${v.postId}?v=${v.id}`, title: R().postTitle(v), from: v.date, to: v.date, time: v.time || "", assetId: (v.assetIds || [])[0], where: [R().chName(v.channelId)], plats: plat ? [plat] : [], done, miss });
    });
    const news = R().list("newsletters", (n) => n.date && n.date >= a && n.date <= b && n.status !== "anulowany").map((n) => ({ id: n.id, route: `newsletter/plan?nl=${n.id}`, title: `Newsletter: ${n.title}`, from: n.date, to: n.date, time: "", where: [], plats: ["newsletter"], done: n.status === "wyslany", miss: [], nl: true }));
    const pubs = publications(a, b).map((p) => { const v = p.rec; const nl = p.kind === "newsletter"; const ch = nl ? null : R().get("channels", v.channelId);
      return { id: p.id, route: nl ? `newsletter/plan?nl=${p.id}` : `post/${v.postId}?v=${p.id}`, title: nl ? v.title : R().postTitle(v), from: p.date, to: p.date, time: p.time, assetId: nl ? "" : (v.assetIds || [])[0],
        where: [nl ? "Newsletter" : ch.name], platform: nl ? "newsletter" : ch.platform, done: p.state === "pub", miss: p.state === "pub" ? [] : nl ? (v.status === "gotowy" ? [] : ["w przygotowaniu"]) : issues(v), nl }; });
    const people = R().list("team", (m) => m.active !== false).sort((x, y) => (x.order || 0) - (y.order || 0)).map((m) => {
      const bars = [];
      R().teamTasks((k) => teamOpen(k) && k.assigneeId === m.id).forEach((k) => {
        const ds = [...new Set(k.planDays || [])].filter((d) => d >= a && d <= b).sort(); let run = null;
        ds.forEach((d) => { if (run && D.addDays(run.to, 1) === d) run.to = d; else { run = { id: k.id, title: k.title, from: d, to: d }; bars.push(run); } });
        if (k.due && k.due >= a && k.due <= b) { const on = bars.find((x) => x.id === k.id && x.from <= k.due && x.to >= k.due); if (on) on.due = k.due; else bars.push({ id: k.id, title: k.title, from: k.due, to: k.due, due: k.due }); }
        bars.forEach((x) => { if (x.id === k.id) x.late = !!k.due && k.due < t; });
      });
      return { id: m.id, name: m.name, cap: capOf(m.id), bars, hours: [0, 1, 2, 3, 4, 5, 6].map((i) => dayLoad(m.id, D.addDays(a, i))) };
    });
    return { mine, pubs, posts: [...posts.values(), ...news].sort((x, y) => x.from.localeCompare(y.from) || x.time.localeCompare(y.time)), people, queue: R().teamTasks((k) => teamOpen(k) && unassigned(k)) };
  }
  /* Postęp tygodnia: zamknięte i otwarte sprawy własne (zadania, publikacje). Zespół ma osobne rozliczenie.
     posts = publikacje tego tygodnia, które jeszcze nie wyszły. Zaległe z wcześniejszych tygodni wchodzą do total i late. */
  function weekProgress(a) {
    const b = D.addDays(a, 6); const t = D.today(); const cur = t >= a && t <= b;
    const open = publications(cur ? "0000-00-00" : a, b).filter((p) => p.state !== "pub"); const tasks = weekTasks(a);
    const c = closedIn(a, b); const done = c.tasks.length + c.versions + c.newsletters.length;
    return { done, total: done + tasks.length + open.length, posts: open.filter((p) => p.date >= a).length,
      late: tasks.filter((k) => taskActive(k) && taskDue(k) && taskDue(k) < t).length + open.filter((p) => p.state === "late").length };
  }
  /* Ekran „Mój dzień”: jedna lista spraw z zadań, postów, newsletterów i Team. Tylko odczyt, nic nie jest zapisywane.
     late = termin minął; today = termin dziś albo praca zaplanowana na dziś; team = to, co czeka na decyzję użytkowniczki;
     week = kolejne 7 dni. Jedna sprawa = jeden wiersz: wersje tego samego posta z tym samym dniem i powodem są łączone.
     Filtr kanału z panelu dotyczy wyłącznie postów, żeby nie ukrywał zadań. */
  function dayAgenda() {
    const t = D.today(); const end = D.addDays(t, 7);
    const res = { late: [], today: [], team: [], week: [], noPlan: 0, load: [] };
    const put = (it) => { if (it.date <= end) (it.date < t ? res.late : it.date === t ? res.today : res.week).push(it); };

    const posts = new Map();
    for (const v of R().list("versions", (x) => inFilter(x) && !FINAL.includes(x.status) && x.date && x.date <= end)) {
      const miss = issues(v); const done = ["zatwierdzony", "zaplanowany"].includes(v.status);
      const need = miss.length ? `${v.date < t ? "Nieopublikowany, " : "Do uzupełnienia: "}${miss.join(", ")}`
        : done ? (v.date <= t ? "Opublikuj i potwierdź" : "Gotowy do publikacji")
        : approval() && v.status === "do_akceptacji" ? "Czeka na akceptację" : approval() && v.status === "poprawki" ? "Nanieś poprawki" : "Dokończ i zaplanuj publikację";
      const key = `${v.postId}|${v.date}|${need}`; const ch = R().get("channels", v.channelId);
      if (!posts.has(key)) posts.set(key, { kind: "post", id: v.id, date: v.date, title: R().postTitle(v), need, ok: done && !miss.length, where: [], plats: [], route: `post/${v.postId}?v=${v.id}` });
      const it = posts.get(key); it.where.push(`${ch ? ch.name : ""}${v.time ? " " + v.time : ""}`); if (ch && !it.plats.includes(ch.platform)) it.plats.push(ch.platform);
    }
    posts.forEach((it) => put({ ...it, sub: `${it.need} · ${it.where.join(", ")}` }));

    for (const n of R().list("newsletters", (x) => x.date && x.date <= end && !["wyslany", "anulowany"].includes(x.status))) {
      const l = R().get("nlLists", n.listId); const ok = n.status === "gotowy";
      put({ kind: "newsletter", id: n.id, date: n.date, ok, plats: ["newsletter"], title: `${l ? l.short || l.name : "Newsletter"}: ${n.title}`, sub: ok ? "Gotowy do wysyłki" : `Do przygotowania, status: ${CT.ui.label(CT.config.nlStatuses, n.status)}`, route: `newsletter/plan?nl=${n.id}` });
    }

    for (const k of R().myTasks(taskOpen)) {
      const due = taskActive(k) ? taskDue(k) : ""; const p = taskProgress(k);
      const it = { kind: "task", id: k.id, title: k.title, priority: k.priority, hard: !!k.hard };
      const tail = [k.group, p ? `${p.done} z ${p.total} kroków` : ""].filter(Boolean);
      const say = (x) => [x, ...tail].filter(Boolean).join(" · ");
      /* kroki na dziś (także zaległe) idą osobno, do odhaczenia; w opisie zostają podzadania z krokami, które mają własny plan */
      const left = stepsToday(k); if (left.length) it.steps = [...left, ...stepsOn(k, t, t).filter((s) => s.done)];
      const subsNow = planSubs(k.subtasks, t, t).filter((s) => (s.children || []).length); const now = planHit(k, t, t) || subsNow.length > 0 || left.length > 0;
      const plan = now ? `W planie na dziś${subsNow.length ? `: ${subsNow.map((s) => s.title).join(", ")}` : ""}` : "";
      if (due && due <= t) { put({ ...it, date: due, sub: say(due < t ? `Termin ${relDay(due)}` : "Termin zakończenia dziś") }); continue; }
      if (now) { put({ ...it, date: t, sub: say(plan + (due ? `, termin ${relDay(due)}` : "")) }); continue; }
      const next = [k, ...planSubs(k.subtasks, D.addDays(t, 1), end)].filter((n) => planHit(n, D.addDays(t, 1), end)).map((n) => n.planFrom).sort()[0];
      if (next && (!due || next < due)) put({ ...it, date: next, sub: say(`Zaplanowana praca${due ? `, termin ${relDay(due)}` : ""}`) });
      else if (due) put({ ...it, date: due, sub: say("Termin zakończenia") });
      else if (k.status === "w_realizacji") res.noPlan++;
    }

    for (const k of R().teamTasks(teamOpen)) {
      const it = { kind: "team", id: k.id, title: k.title, date: k.due || "", person: R().memberName(k.assigneeId) || "" };
      const over = unassigned(k) ? [] : overloadDays(k).filter((d) => d.day >= t);
      const why = [];
      if (k.status === "do_sprawdzenia") why.push("Do sprawdzenia");
      if (unassigned(k)) why.push("Do przydzielenia");
      if (k.due && k.due < t) why.push(`Termin ${relDay(k.due)}`);
      if (over.length) why.push(`Przekroczony limit: ${over.map((d) => `${D.fmtDay(d.day)} ${d.load} h z ${d.cap} h`).join(", ")}`);
      if (!unassigned(k) && !k.dept) why.push("Brak działu do rozliczenia");
      if (!why.length) continue;
      res.team.push({ ...it, sub: why.join(" · "), check: k.status === "do_sprawdzenia", assign: unassigned(k), rank: k.status === "do_sprawdzenia" ? 0 : (k.due && k.due < t) || over.length ? 1 : unassigned(k) ? 2 : 3 });
    }
    res.load = R().list("team", (m) => m.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0)).map((m) => ({ id: m.id, name: m.name, h: dayLoad(m.id, t), cap: m.capH || CT.config.teamCapH }));

    const PR = { "A+": 0, B: 1, C: 2, D: 3 }; const pr = (x) => (x.priority in PR ? PR[x.priority] : 2);
    ["late", "today", "week"].forEach((k) => res[k].sort((a, b) => a.date.localeCompare(b.date) || pr(a) - pr(b)));
    res.team.sort((a, b) => a.rank - b.rank || (a.date || "9").localeCompare(b.date || "9"));
    return res;
  }
  /* Minimum postów w tygodniu ws dla aktywnych kanałów (z filtrem kanału): [{ channel, have, need, lack }]. Post z brakami się liczy;
     stories, newslettery i anulowane nie. */
  function weekMin(ws) {
    const cf = channelFilter(); const we = D.addDays(ws, 6);
    return R().list("channels", (c) => c.active !== false && (!cf || c.id === cf) && Number((c.rhythm || {}).perWeek) > 0).sort((a, b) => (a.order || 0) - (b.order || 0)).map((channel) => {
      const need = Number(channel.rhythm.perWeek); const have = R().list("versions", (v) => v.channelId === channel.id && v.date >= ws && v.date <= we && v.status !== "anulowany" && isFeed(v)).length;
      return { channel, have, need, lack: Math.max(0, need - have) };
    });
  }
  /* O brakach przypominamy w bieżącym i dwóch kolejnych tygodniach. Przeszłych nie wypominamy. */
  const minWarnWeek = (ws) => { const a = D.weekStart(D.today()); return ws >= a && ws <= D.addDays(a, 7 * CT.config.weeklyMinWeeks); };

  /* Stałe dni postów (gdy są włączone), w których od dziś do końca tygodnia nic nie zaplanowano: [{ channel, day }].
     Kanał, który ma już tyle postów, ile zakłada rytm na tydzień, nie zgłasza luki (posty mogą wypaść w inne dni). */
  function feedGaps(ws) {
    const t = D.today(); const cf = channelFilter(); const out = [];
    for (const ch of R().list("channels", (c) => c.active !== false && (!cf || c.id === cf)).sort((a, b) => (a.order || 0) - (b.order || 0))) {
      const r = ch.rhythm || {}; const vs = R().list("versions", (v) => v.channelId === ch.id && v.date >= ws && v.date <= D.addDays(ws, 6) && v.status !== "anulowany" && isFeed(v));
      if (r.perWeek && vs.length >= r.perWeek) continue;
      fixedDays(ch).forEach((dw) => { const day = D.addDays(ws, (dw + 6) % 7); if (day >= t && !vs.some((v) => v.date === day)) out.push({ channel: ch, day }); });
    }
    return out;
  }
  /* Braki w planie tygodnia, po jednej pozycji: brak w stałym dniu, a w kanałach bez stałych dni brak do minimum. */
  function rhythmGaps(ws) {
    const days = feedGaps(ws).map((g) => { const dw = D.dow(g.day); return { title: g.channel.name, sub: `Brak posta ${dw === 2 ? "we" : "w"} ${D.DOW_ACC[dw]}, ${D.fmtDay(g.day)}`, route: "studio/harmonogram", channelId: g.channel.id, date: g.day }; });
    return days.concat(weekMin(ws).filter((m) => m.lack && !days.some((x) => x.channelId === m.channel.id))
      .map((m) => ({ title: m.channel.name, sub: `W tym tygodniu ${m.have} z ${m.need} ${m.need === 1 ? "posta" : "postów"} (minimum)`, route: "studio/harmonogram", channelId: m.channel.id, date: D.addDays(ws, 6) })));
  }
  /* Dni, na które warto zaplanować temat: zgodne z rytmem kanału, w oknie od dziś na `span` dni, bez dni już zajętych.
     Stories liczą się osobno od postów w feedzie. Nic nie jest zapisywane. */
  function planDays(channelId, stories, span = 14) {
    const ch = R().get("channels", channelId); if (!ch) return [];
    const r = ch.rhythm || {}; const t = D.today(); const out = [];
    const vs = R().list("versions", (v) => v.channelId === channelId && v.status !== "anulowany" && v.date >= t && v.date <= D.addDays(t, span - 1));
    for (let i = 0; i < span; i++) {
      const day = D.addDays(t, i); const dw = D.dow(day);
      let ok;
      if (stories) ok = (r.storiesDays || []).includes(dw);
      else ok = fixedDays(ch).length ? fixedDays(ch).includes(dw) : !(r.noFeedWeekend && (dw === 0 || dw === 6));
      if (!ok) continue;
      if (vs.some((v) => v.date === day && (stories ? !isFeed(v) : isFeed(v)))) continue;
      out.push(day);
    }
    return out;
  }
  /* Podpowiadane dni w formularzu posta. Posty bez stałych dni: tylko wolne dni w tygodniach, w których brakuje do minimum. */
  const byMin = (ch, stories) => !stories && !fixedDays(ch).length && Number(((ch || {}).rhythm || {}).perWeek) > 0;
  function slotDays(channelId, stories) {
    const ch = R().get("channels", channelId); const days = planDays(channelId, stories); if (!byMin(ch, stories)) return days;
    const lack = {}; const short = (ws) => { if (!(ws in lack)) { const n = R().list("versions", (v) => v.channelId === channelId && v.date >= ws && v.date <= D.addDays(ws, 6) && v.status !== "anulowany" && isFeed(v)).length; lack[ws] = n < Number(ch.rhythm.perWeek); } return lack[ws]; };
    return days.filter((d) => short(D.weekStart(d)));
  }
  const hasRhythm = (ch) => { const r = (ch && ch.rhythm) || {}; return !!(Number(r.perWeek) > 0 || fixedDays(ch).length || r.noFeedWeekend || (r.storiesDays && r.storiesDays.length)); };
  /* Podpowiedzi na Dashboard: kanały poniżej minimum w tym albo następnym tygodniu, brak stories oraz okazje bez postów. */
  function planSuggestions() {
    const t = D.today(); const end = D.addDays(t, 6); const out = []; const cf = channelFilter();
    for (const ch of R().list("channels", (c) => c.active !== false && (!cf || c.id === cf)).sort((a, b) => (a.order || 0) - (b.order || 0))) {
      const r = ch.rhythm || {};
      const vs = R().list("versions", (v) => v.channelId === ch.id && v.status !== "anulowany" && v.date >= t && v.date <= end);
      const ws = D.weekStart(t); const free = planDays(ch.id, false); const inWeek = (a) => free.some((d) => d >= a && d <= D.addDays(a, 6));
      const min = (a) => weekMin(a).find((m) => m.channel.id === ch.id && m.lack && inWeek(a)); const now = min(ws); const next = now ? null : min(D.addDays(ws, 7));
      if (now || next) {
        const m = now || next; out.push({ level: now ? "urgent" : "next", channelId: ch.id, stories: false, title: `Zaplanuj posty dla ${ch.name}`,
          sub: `${now ? "W tym tygodniu" : "W następnym tygodniu"} ${m.have} z ${m.need} ${m.need === 1 ? "posta" : "postów"} (minimum).` });
      }
      if (!now && (r.storiesDays || []).length && !vs.some((v) => !isFeed(v)) && planDays(ch.id, true, 7).length) {
        out.push({ level: "week", channelId: ch.id, stories: true, title: `Zaplanuj stories dla ${ch.name}`, sub: "W najbliższych 7 dniach nie ma żadnych stories." });
      }
    }
    const first = R().list("channels", (c) => c.active !== false && (!cf || c.id === cf)).sort((a, b) => (a.order || 0) - (b.order || 0))[0];
    if (first) {
      for (const e of R().list("events", (x) => x.date && x.date >= t && x.date <= D.addDays(t, 14)).sort((a, b) => a.date.localeCompare(b.date))) {
        const near = R().list("versions", (v) => v.status !== "anulowany" && v.date && Math.abs(D.toUTC(v.date) - D.toUTC(e.date)) <= 2 * 86400000).length;
        if (!near) out.push({ level: "event", channelId: first.id, stories: false, date: e.date, title: `Okazja: ${e.title}`, sub: `${D.fmtDay(e.date)}. Nie ma jeszcze żadnego posta w pobliżu tej daty.` });
      }
    }
    const RANK = { urgent: 0, week: 1, event: 2, next: 3 };
    return out.sort((a, b) => RANK[a.level] - RANK[b.level]).slice(0, 3);
  }
  function needsAttention(v) {
    if (FINAL.includes(v.status)) return false;
    if (isLate(v) || v.status === "poprawki" || displayStatus(v) === "do_opublikowania") return true;
    return R().role() === "przelozony" && v.status === "do_akceptacji";
  }

  /* Kontrola pliku względem formatu kanału (Biblioteka formatów). */
  function fileChecks(asset, v) {
    const out = [];
    if (!asset) return out;
    const ch = R().get("channels", v.channelId);
    if (asset.size > CT.config.bigFileBytes) out.push("Plik jest bardzo duży: platforma może go odrzucić lub mocno skompresować.");
    if (asset.type === "pdf" && v.format !== "Dokument (PDF)") out.push("PDF pasuje tylko do formatu Dokument (PDF).");
    if (!asset.width || !asset.height || !ch) return out;
    const ratio = asset.width / asset.height;
    const fmts = R().list("formats", (f) => f.platform === ch.platform && f.kind === "organiczny" && String(f.type || "").toLowerCase().includes(String(v.format || "").toLowerCase()) && f.width && f.height);
    if (fmts.length && !fmts.some((f) => Math.abs(ratio - f.width / f.height) < 0.02)) {
      out.push(`Proporcje ${asset.width}×${asset.height} nie odpowiadają formatom ${fmts.map((f) => f.ratio).join(", ")}: materiał może zostać przycięty.`);
    }
    if (["Reels", "Stories"].includes(v.format) && ratio >= 1) out.push("Reels i Stories wymagają materiału pionowego.");
    if (asset.type === "image" && Math.min(asset.width, asset.height) < 600) out.push("Niska rozdzielczość: grafika może wyglądać nieostro.");
    return out;
  }

  /* Podstawa ER: zasięg, a gdy platforma go nie podaje (LinkedIn), wyświetlenia. byViews mówi, z czego liczono. */
  const erBase = (r) => { const reach = Number(r && r.reach) || 0; const imp = Number(r && r.impressions) || 0; return reach > 0 ? { n: reach, byViews: false } : imp > 0 ? { n: imp, byViews: true } : null; };
  const engagement = (r) => {
    const b = erBase(r); if (!b) return null;
    const sum = ["reactions", "comments", "shares", "saves"].reduce((s, k) => s + (Number(r[k]) || 0), 0);
    return sum / b.n;
  };

  const approval = () => !!R().settings().approvalEnabled;
  /* --- Team (zadania zespołu: tasks z team: true) --- */
  const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const teamOpen = (t) => !!t.team && !t.archived && t.status !== "wykonane";
  const unassigned = (t) => !t.assigneeId;
  const round2 = (n) => Math.round(n * 100) / 100;
  /* Godziny planu na jeden dzień pracy: plan godzin rozłożony równo na dni pracy. */
  const planPerDay = (t) => (t.estH > 0 && (t.planDays || []).length ? t.estH / t.planDays.length : 0);
  /* Obciążenie osoby w dniu: suma planów otwartych zadań, za które odpowiada (pomoc drugiej osoby to jej wpis czasu, nie plan). */
  const dayLoad = (personId, day, exceptId) => round2(R().teamTasks((t) => teamOpen(t) && t.assigneeId === personId && t.id !== exceptId && (t.planDays || []).includes(day))
    .reduce((s, t) => s + planPerDay(t), 0));
  const capOf = (personId) => { const m = R().get("team", personId); return m && m.capH > 0 ? m.capH : CT.config.teamCapH; };
  /* Dni, w których zadanie (z jego planem) przekracza limit godzin osoby: [{ day, load, cap }]. */
  function overloadDays(t) {
    if (!t.assigneeId) return [];
    const cap = capOf(t.assigneeId);
    return (t.planDays || []).map((day) => ({ day, load: round2(dayLoad(t.assigneeId, day, t.id) + planPerDay(t)), cap })).filter((x) => x.load > x.cap + 1e-9);
  }
  const spentH = (t) => round2((t.timeEntries || []).reduce((s, e) => s + (Number(e.hours) || 0), 0));
  /* Czy zadanie czeka na inne (zależność od niezakończonego zadania). */
  const blockedBy = (t) => { const d = t.dependsOn ? R().get("tasks", t.dependsOn) : null; return d && d.status !== "wykonane" && !d.archived && !d.deleted ? d : null; };
  /* Walidacja wpisu czasu: zwraca komunikat błędu albo "". Czas liczy się działowi zadania, więc zadanie musi mieć osobę i dział. */
  function timeEntryIssue(t, e) {
    if (!t || !t.team) return "To nie jest zadanie zespołu.";
    if (!t.assigneeId) return "Najpierw przypisz osobę do zadania.";
    if (!t.dept) return "Ustaw dział zadania (Digital albo E-commerce), żeby czas został rozliczony.";
    if (!e || ![t.assigneeId, ...(t.withIds || [])].includes(e.personId)) return "Czas może wpisać odpowiedzialny albo osoba pracująca razem z nim.";
    const h = Number(String(e.hours == null ? "" : e.hours).replace(",", "."));
    if (!(h > 0) || h > 24) return "Godziny muszą być liczbą większą od 0 i nie większą niż 24.";
    if (e.date && !isDay(e.date)) return "Niepoprawna data wpisu czasu.";
    return "";
  }
  /* Rozliczenie działów w zakresie dat (włącznie): liczba zadań (zaplanowanych na dni zakresu lub z wpisem czasu) i godziny z wpisów czasu.
     Zadania „Do przydzielenia” i bez działu są policzone osobno (nie wpadają do żadnego działu). */
  function deptReport(from, to) {
    const inR = (d) => d >= from && d <= to;
    const rows = Object.fromEntries(CT.config.teamDepts.map(([k, l]) => [k, { key: k, label: l, tasks: 0, done: 0, plannedH: 0, spentH: 0, byPerson: {} }]));
    const res = { rows, noDept: 0, queue: 0 };
    R().teamAll().forEach((t) => {
      const mine = (t.planDays || []).some(inR) || (t.timeEntries || []).some((e) => inR(e.date));
      if (!t.assigneeId) { if (t.status !== "wykonane" && !t.archived && !t.deleted) res.queue++; return; }
      if (!mine) return;
      const r = rows[t.dept]; if (!r) { res.noDept++; return; }
      r.tasks++; if (t.status === "wykonane") r.done++;
      r.plannedH = round2(r.plannedH + (t.planDays || []).filter(inR).length * planPerDay(t));
      (t.timeEntries || []).filter((e) => inR(e.date)).forEach((e) => { r.spentH = round2(r.spentH + e.hours); r.byPerson[e.personId] = round2((r.byPerson[e.personId] || 0) + e.hours); });
    });
    return res;
  }
  /* Rozliczenie osób w zakresie dat: dla każdej osoby (także nieaktywnej, jeśli ma dane) godziny z wpisów czasu per dział, plan godzin
     i liczba zadań, za które odpowiada. Wpis czasu liczy się osobie, która go wpisała, a działowi zadania. */
  function personReport(from, to) {
    const inR = (d) => d >= from && d <= to; const rows = {};
    const row = (id) => (rows[id] = rows[id] || { id, tasks: 0, done: 0, plannedH: 0, spentH: 0, byDept: {} });
    R().teamAll().forEach((t) => {
      const days = (t.planDays || []).filter(inR); const es = (t.timeEntries || []).filter((e) => inR(e.date));
      if (t.assigneeId && (days.length || es.length)) {
        const r = row(t.assigneeId); r.tasks++; if (t.status === "wykonane") r.done++; r.plannedH = round2(r.plannedH + days.length * planPerDay(t));
      }
      es.forEach((e) => { const r = row(e.personId); r.spentH = round2(r.spentH + e.hours); const k = t.dept || ""; r.byDept[k] = round2((r.byDept[k] || 0) + e.hours); });
    });
    return Object.values(rows);
  }
  /* „Kto nad czym pracuje” (raport dla zarządu): godziny i liczby z personReport, czyli te same co w Rozliczeniu, plus nazwy zadań z godzinami osoby. */
  function teamWork(from, to) {
    const inR = (d) => d >= from && d <= to;
    return personReport(from, to).map((p) => ({ ...p, list: R().teamAll((t) => (t.assigneeId === p.id && ((t.planDays || []).some(inR) || (t.timeEntries || []).some((e) => inR(e.date)))) || (t.timeEntries || []).some((e) => e.personId === p.id && inR(e.date)))
      .map((t) => ({ title: t.title, h: round2((t.timeEntries || []).filter((e) => e.personId === p.id && inR(e.date)).reduce((n, e) => n + (Number(e.hours) || 0), 0)) })).sort((x, y) => y.h - x.h || x.title.localeCompare(y.title, "pl")) })).sort((x, y) => y.spentH - x.spentH);
  }
  /* Co wymaga uwagi w Team: do przydzielenia, przekroczony limit godzin, zadanie czeka na inne, termin minął, brak działu. */
  function teamAttention() {
    const out = []; const today = D.today();
    R().teamTasks(teamOpen).forEach((t) => {
      if (unassigned(t)) out.push({ t, kind: "przydziel", s: 1, x: "Do przydzielenia: wskaż osobę, dział i dni" });
      else {
        if (!t.dept) out.push({ t, kind: "dzial", s: 1, x: "Brak działu do rozliczenia" });
        const o = overloadDays(t); if (o.length) out.push({ t, kind: "limit", s: 2, x: `Przekroczony limit godzin: ${o.map((d) => `${D.fmtDay(d.day)} ${d.load} h z ${d.cap} h`).join(", ")}` });
      }
      const b = blockedBy(t); if (b) out.push({ t, kind: "zaleznosc", s: 1, x: `Czeka na zadanie: ${b.title}` });
      if (t.due && t.due < today) out.push({ t, kind: "termin", s: 2, x: `Termin ${relDay(t.due)}` });
    });
    return out.sort((a, b) => b.s - a.s);
  }

  return { teamOpen, unassigned, planPerDay, dayLoad, overloadDays, spentH, blockedBy, timeEntryIssue, deptReport, personReport, teamWork, teamAttention,
    FINAL, approval, statusMeta, displayStatus, isLate, isFeed, channelFilter, brandFilter, inFilter, brandMatch, taskActive, taskOpen, taskDue, tasksDueBy, subLeaves, subDone, taskProgress, taskMoves, taskAlerts, dayDiff, relDay, planHit, stepDay, stepLate, stepsOn, stepsToday, weekSteps, weekWork, noPlanTasks, weekDeadlines, postTasks, reviewable, reviewed, reviewReminder, warnings, issues, todo, stage, readiness, remindDays, planDays, planSuggestions,
    topicIndex, topicUses, topicStatus, topicDrafts, topicGroup, topicRepeat, dayAgenda, closedIn, repPeriods, taskShift, repState, boardReport, weekTasks, weekLanes, weekProgress, rhythmGaps, feedGaps, fixedDays, weekMin, minWarnWeek, byMin, slotDays, hasRhythm, hasGfx, planState, nlState, publications, needsAttention, fileChecks, erBase, engagement };
})();
