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

  function warnings(v) {
    const ch = R().get("channels", v.channelId);
    if (!ch || !v.date) return [];
    const r = ch.rhythm || {};
    const dw = D.dow(v.date);
    const w = [];
    if (r.noFeedWeekend && isFeed(v) && (dw === 0 || dw === 6)) w.push("W weekend na tym kanale publikujemy tylko stories.");
    else if (r.feedDays && r.feedDays.length && isFeed(v) && !r.feedDays.includes(dw)) w.push(`Dni postów na tym kanale: ${r.feedDays.map((x) => D.DOW_FULL[x]).join(", ")}.`);
    if (r.storiesDays && r.storiesDays.length && !isFeed(v) && !r.storiesDays.includes(dw)) w.push(`Dni stories na tym kanale: ${r.storiesDays.map((x) => D.DOW_FULL[x]).join(", ")}.`);
    if (r.storiesPerDay && !isFeed(v)) {
      const n = R().list("versions", (x) => x.channelId === v.channelId && x.date === v.date && !isFeed(x) && x.status !== "anulowany").length;
      if (n > r.storiesPerDay) w.push(`Więcej niż ${r.storiesPerDay} stories tego dnia.`);
    }
    return w;
  }
  /* Lista „Do uzupełnienia przed publikacją” (wersja + jej post). Nic nie jest zapisywane. Tytuł „Bez tytułu…” to wartość zastępcza z formularza Nowy post. */
  function todo(v) {
    if (FINAL.includes(v.status)) return [];
    const p = R().get("posts", v.postId) || {}; const out = [];
    if (!p.title || /^Bez tytułu/.test(p.title)) out.push("tytuł roboczy");
    if (!p.pillarId) out.push("filar treści");
    if (!v.text || !v.text.trim()) out.push("tekst");
    if (!v.assetIds || !v.assetIds.length) out.push("grafika");
    return out;
  }
  /* Etap workflow wersji (do kafelka Workflow i filtra „Etap” w Kartach postów): dodania (sam temat), uzupelnienia (jest część treści, są braki z todo()), gotowe (komplet, jeszcze niezaplanowane), zaplanowane, opublikowane. Anulowane: null. */
  function stage(v) {
    if (v.status === "anulowany") return null;
    if (v.status === "opublikowany") return "opublikowane";
    /* Etap wynika z kompletności treści, nie tylko ze statusu: wersja „zaplanowana” z samym tematem (data jest, tekstu i grafiki brak) to nadal „do dodania”. */
    const planned = ["zaplanowany", "zatwierdzony"].includes(v.status);
    if (!(v.text && v.text.trim()) && !(v.assetIds && v.assetIds.length)) return "dodania";
    if (todo(v).length) return "uzupelnienia";
    return planned ? "zaplanowane" : "gotowe";
  }
  function issues(v) {
    const out = [];
    if (!v.text || !v.text.trim()) out.push("brak tekstu");
    if (!v.assetIds || !v.assetIds.length) out.push("brak materiałów");
    return out;
  }

  /* Gotowość wersji: temat jest zawsze (tytuł posta), treść = niepusty tekst, grafika = co najmniej jeden materiał.
     level: "ready" (komplet), "soft" (czegoś brakuje, jest jeszcze czas), "active" (brakuje, a termin mieści się
     w oknie przypomnień z Ustawień), "none" (po terminie albo zamknięty, bez podświetlenia). Nic z tego nie jest zapisywane. */
  const remindDays = () => { const n = Number(R().settings().remindDays); return Number.isFinite(n) && n >= 1 ? Math.round(n) : 10; };
  const daysTo = (date) => Math.round((D.toUTC(date) - D.toUTC(D.today())) / 86400000);
  function readiness(v) {
    const text = !!(v.text && v.text.trim()); const gfx = !!(v.assetIds && v.assetIds.length);
    const missing = []; if (!text) missing.push("treści"); if (!gfx) missing.push("grafiki");
    const live = !FINAL.includes(v.status) && !!v.date && v.date >= D.today();
    const days = v.date ? daysTo(v.date) : null;
    const level = !missing.length ? "ready" : !live ? "none" : days <= remindDays() ? "active" : "soft";
    const label = !text && !gfx ? "Sam temat" : !text ? "Brak treści" : "Brak grafiki";
    return { text, gfx, missing, days, level, label, gap: level === "soft" || level === "active" };
  }

  function vItem(v, text) {
    const ch = R().get("channels", v.channelId);
    return { kind: "version", id: v.id, date: v.date, status: displayStatus(v), title: R().postTitle(v),
      sub: `${ch ? ch.name : ""}, ${D.fmtDay(v.date)}${v.time ? " " + v.time : ""}. ${text}`, route: `post/${v.postId}?v=${v.id}` };
  }
  /* Zadania: aktywne = nie w archiwum, W realizacji lub W kolejce (Pomysły i Wykonane nie alarmują).
     Bieżący termin to nowy termin zakończenia (eta), a gdy go brak, termin zakończenia (due). */
  const taskActive = (t) => !t.archived && ["w_realizacji", "w_kolejce"].includes(t.status);
  const taskOpen = (t) => !t.archived && t.status !== "wykonane";
  const taskDue = (t) => t.eta || t.due || "";
  /* Aktywne zadania z terminem nie późniejszym niż `until` (bez filtra marki; filtr marki stosuje wywołujący). */
  const tasksDueBy = (until) => R().myTasks((x) => taskActive(x) && taskDue(x) && taskDue(x) <= until);
  /* Podzadania: liście drzewa (zadanie bez dzieci liczy się jako jeden krok). */
  const subLeaves = (list) => (list || []).flatMap((s) => ((s.children || []).length ? subLeaves(s.children) : [s]));
  const subDone = (s) => ((s.children || []).length ? subLeaves(s.children).every((x) => x.done) : !!s.done);
  const taskProgress = (t) => { const l = subLeaves(t.subtasks); return l.length ? { done: l.filter((x) => x.done).length, total: l.length } : null; };
  /* Ile razy przesunięto termin (zdarzenia nowego terminu; stary wpis eta bez historii liczy się jako jedno). */
  const taskMoves = (t) => Math.max((t.history || []).filter((e) => e.type === "zmiana_nowego_terminu" && e.to).length, t.eta ? 1 : 0);
  const dayDiff = (a, b) => Math.round((new Date(a + "T12:00:00Z") - new Date(b + "T12:00:00Z")) / 864e5);
  /* Alerty zadania: s=2 pilne, s=1 uwaga. Dotyczą tylko zadań aktywnych. */
  function taskAlerts(t) {
    const out = []; if (!taskActive(t)) return out;
    const cur = taskDue(t); if (!cur) return out;
    const d = dayDiff(cur, D.today()); const hd = t.hard ? " (nieprzekładalne)" : "";
    if (d < 0) out.push({ s: 2, x: `${t.eta ? "Nowy termin minął " : "Termin minął "}${-d} dn. temu${hd}${t.eta ? "" : ", ustal nowy"}` });
    else if (d <= 7) out.push({ s: 1, x: `Termin za ${d} dn.${hd}` });
    return out;
  }
  /* Plan realizacji (planFrom/planTo) zadań i podzadań: co jest do pracy w danym tygodniu (a..b).
     Plan nie jest terminem zakończenia. Wykonane podzadania nie wchodzą do planu. */
  const planHit = (n, a, b) => !!n.planFrom && n.planFrom <= b && (n.planTo || n.planFrom) >= a;
  function planSubs(list, a, b) { const out = []; (list || []).forEach((s) => { if (!RL_subDone(s) && planHit(s, a, b)) out.push(s); out.push(...planSubs(s.children, a, b)); }); return out; }
  const RL_subDone = (s) => ((s.children || []).length ? subLeaves(s.children).every((x) => x.done) : !!s.done);
  const STATUS_ORD = { w_realizacji: 0, w_kolejce: 1, pomysly: 2 };
  /* Zadania z pracą zaplanowaną w tygodniu: [{ t, own, subs }], najpierw W realizacji, potem wg początku planu. */
  function weekWork(a) {
    const b = D.addDays(a, 6);
    return R().myTasks((t) => !t.archived && t.status !== "wykonane").map((t) => ({ t, own: planHit(t, a, b), subs: planSubs(t.subtasks, a, b) }))
      .filter((r) => r.own || r.subs.length)
      .sort((p, q) => STATUS_ORD[p.t.status] - STATUS_ORD[q.t.status] || (p.t.planFrom || "9").localeCompare(q.t.planFrom || "9"));
  }
  /* W realizacji, ale bez planu na tydzień (ani zadanie, ani żadne podzadanie). */
  const noPlanTasks = (a) => { const b = D.addDays(a, 6); return R().myTasks((t) => !t.archived && t.status === "w_realizacji" && !planHit(t, a, b) && !planSubs(t.subtasks, a, b).length); };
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
        subs.push({ id: `${v.id}:gfx`, title: `${ch}: grafika`, done: planned || !!(v.assetIds && v.assetIds.length) });
        subs.push({ id: `${v.id}:plan`, title: `${ch}: zaplanuj publikację`, done: planned });
      });
      const dates = open.map((v) => v.date).filter(Boolean).sort();
      const due = dates[0] || "";
      const started = open.some((v) => (v.text && v.text.trim()) || (v.assetIds && v.assetIds.length));
      const near = due && dayDiff(due, D.today()) <= remindDays();
      out.push({ id: "post:" + p.id, auto: true, postId: p.id, title: `Post: ${p.title || "Bez tytułu"}`, status: started || near ? "w_realizacji" : "w_kolejce",
        due, eta: "", archived: false, priority: "", group: "Social media", subtasks: subs, history: [], versionId: open[0].id });
    });
    return out.sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
  }
  /* Cotygodniowe potwierdzenie: W realizacji oraz W kolejce z terminem w ciągu 14 dni. Sprawdzone = potwierdzone od początku tego tygodnia. */
  const reviewable = () => R().myTasks((t) => !t.archived && (t.status === "w_realizacji" || (t.status === "w_kolejce" && taskDue(t) && dayDiff(taskDue(t), D.today()) <= 14)));
  const reviewed = (t) => !!t.weekConfirmedAt && t.weekConfirmedAt >= D.weekStart(D.today());
  /* Przypomnienie po otwarciu aplikacji: od wybranego dnia tygodnia (1 = poniedziałek) aż wszystko będzie sprawdzone. */
  function reviewReminder() {
    const items = reviewable(); const pend = items.filter((t) => !reviewed(t)).length; if (!pend) return null;
    const day = (D.dow(D.today()) + 6) % 7 + 1; const from = Number((R().settings() || {}).taskReviewDay) || 1;
    return day >= from ? { pending: pend, total: items.length } : null;
  }
  function tItem(t, text) {
    return { kind: "task", id: t.id, date: taskDue(t), status: null, title: t.title, sub: text, route: `zadania/lista?task=${t.id}` };
  }

  /* Alerty bieżącego tygodnia, liczone z rzeczywistych danych. */
  function weekAlerts() {
    const t = D.today(); const ws = D.weekStart(t); const we = D.addDays(ws, 6);
    const res = { late: [], ready: [], attention: [], gaps: [] };
    for (const v of R().list("versions", inFilter)) {
      if (FINAL.includes(v.status)) continue;
      const ds = displayStatus(v);
      if (v.date < t) {
        res.late.push(vItem(v, ds === "opozniony" ? "Termin minął, brak potwierdzenia publikacji" : `Termin minął, status: ${statusMeta(v.status).label}`));
        continue;
      }
      if (v.date > we) continue;
      if (["zatwierdzony", "zaplanowany"].includes(v.status)) {
        res.ready.push(vItem(v, ds === "do_opublikowania" ? "Opublikuj i potwierdź przyciskiem OPUBLIKOWANO" : "Gotowy do publikacji"));
      } else if (v.status === "do_akceptacji") res.attention.push(vItem(v, "Czeka na akceptację"));
      else if (v.status === "poprawki") res.attention.push(vItem(v, "Zgłoszone poprawki"));
      else res.attention.push(vItem(v, "Szkic do uzupełnienia"));
      const iss = issues(v);
      if (iss.length) res.late.push(vItem(v, `Publikacja w tym tygodniu: ${iss.join(", ")}`));
      const w = warnings(v);
      if (w.length) res.attention.push(vItem(v, w[0]));
    }
    for (const k of R().myTasks((x) => taskActive(x) && taskDue(x) && brandMatch(x.brandId))) {
      const due = taskDue(k);
      if (due < t) res.late.push(tItem(k, `Zadanie po terminie (${D.fmtDay(due)})`));
      else if (due <= we) res.attention.push(tItem(k, `Zadanie: termin ${D.fmtDay(due)}`));
    }
    if (!channelFilter()) {
      for (const n of R().list("newsletters", (x) => x.date && !["wyslany", "anulowany"].includes(x.status))) {
        const l = R().get("nlLists", n.listId);
        const it = { kind: "newsletter", id: n.id, date: n.date, status: null, title: `${l ? l.short || l.name : "Newsletter"}: ${n.title}`, route: `newsletter/plan?nl=${n.id}` };
        if (n.date < t) res.late.push({ ...it, sub: `Newsletter po terminie wysyłki (${D.fmtDay(n.date)})` });
        else if (n.date <= we) (n.status === "gotowy" ? res.ready : res.attention).push({ ...it, sub: `Newsletter, ${D.fmtDay(n.date)}. ${n.status === "gotowy" ? "Gotowy do wysyłki" : "Status: " + CT.ui.label(CT.config.nlStatuses, n.status)}` });
      }
    }
    res.gaps = rhythmGaps(ws);
    const byDate = (a, b) => (a.date || "").localeCompare(b.date || "");
    ["late", "ready", "attention"].forEach((k) => res[k].sort(byDate));
    return res;
  }
  function rhythmGaps(ws) {
    const t = D.today(); const we = D.addDays(ws, 6); const out = [];
    const cf = channelFilter();
    for (const ch of R().list("channels", (c) => c.active !== false && (!cf || c.id === cf))) {
      const r = ch.rhythm || {};
      const vs = R().list("versions", (v) => v.channelId === ch.id && v.status !== "anulowany" && v.date >= ws && v.date <= we);
      (r.feedDays || []).forEach((dw) => {
        const day = D.addDays(ws, (dw + 6) % 7);
        if (day < t) return;
        if (!vs.some((v) => v.date === day && isFeed(v))) out.push({ title: ch.name, sub: `Brak posta ${dw === 2 ? "we" : "w"} ${D.DOW_ACC[dw]}, ${D.fmtDay(day)}`, route: "studio/harmonogram", channelId: ch.id });
      });
      if (r.perWeek) {
        const n = vs.filter(isFeed).length;
        if (n < r.perWeek) out.push({ title: ch.name, sub: `Zaplanowano ${n} z ${r.perWeek} postów w tym tygodniu`, route: "studio/harmonogram", channelId: ch.id });
      }
    }
    return out;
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
      else ok = r.feedDays && r.feedDays.length ? r.feedDays.includes(dw) : !(r.noFeedWeekend && (dw === 0 || dw === 6));
      if (!ok) continue;
      if (vs.some((v) => v.date === day && (stories ? !isFeed(v) : isFeed(v)))) continue;
      out.push(day);
    }
    return out;
  }
  /* Podpowiedzi na Dashboard: kanały z rytmem, w których plan na najbliższe 7 dni jest niepełny, oraz okazje bez postów. */
  function planSuggestions() {
    const t = D.today(); const end = D.addDays(t, 6); const out = []; const cf = channelFilter();
    for (const ch of R().list("channels", (c) => c.active !== false && (!cf || c.id === cf)).sort((a, b) => (a.order || 0) - (b.order || 0))) {
      const r = ch.rhythm || {};
      const vs = R().list("versions", (v) => v.channelId === ch.id && v.status !== "anulowany" && v.date >= t && v.date <= end);
      const nFeed = vs.filter(isFeed).length;
      const want = (r.feedDays && r.feedDays.length) || r.perWeek || 0;
      if (want && nFeed < want && planDays(ch.id, false, 7).length) {
        out.push({ level: "urgent", channelId: ch.id, stories: false, title: `Zaplanuj harmonogram dla ${ch.name}`,
          sub: nFeed ? `W najbliższych 7 dniach zaplanowano ${nFeed} z ${want} postów.` : "W najbliższych 7 dniach nie ma żadnego posta." });
      } else if ((r.storiesDays || []).length && !vs.some((v) => !isFeed(v)) && planDays(ch.id, true, 7).length) {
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
    return out.slice(0, 3);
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

  const engagement = (r) => {
    if (!r || !r.reach) return null;
    const sum = ["reactions", "comments", "shares", "saves"].reduce((s, k) => s + (Number(r[k]) || 0), 0);
    return sum / r.reach;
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
      if (t.due && t.due < today) out.push({ t, kind: "termin", s: 2, x: `Termin minął ${dayDiff(today, t.due)} dn. temu` });
    });
    return out.sort((a, b) => b.s - a.s);
  }

  return { teamOpen, unassigned, planPerDay, dayLoad, overloadDays, spentH, blockedBy, timeEntryIssue, deptReport, personReport, teamAttention,
    FINAL, approval, statusMeta, displayStatus, isLate, isFeed, channelFilter, brandFilter, inFilter, brandMatch, taskActive, taskOpen, taskDue, tasksDueBy, subLeaves, subDone, taskProgress, taskMoves, taskAlerts, dayDiff, planHit, weekWork, noPlanTasks, weekDeadlines, postTasks, reviewable, reviewed, reviewReminder, warnings, issues, todo, stage, readiness, remindDays, planDays, planSuggestions,
    weekAlerts, rhythmGaps, needsAttention, fileChecks, engagement };
})();
