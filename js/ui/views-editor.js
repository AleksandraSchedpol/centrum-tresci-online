/* Karta posta: pełnoekranowy widok roboczy. Lewa kolumna: edycja posta i wersji kanałowych.
   Prawa kolumna: podgląd na żywo (sticky).
   Niezapisane zmiany są szkicami w CT.drafts (sessionStorage), osobno dla posta, każdej wersji i komentarza:
   przetrwają przerysowanie widoku, przejście do innej zakładki i odświeżenie strony. Szkic pamięta updatedAt
   rekordu, od którego powstał. Jeśli rekord zmieniono gdzie indziej (inna karta), szkic dostaje flagę konfliktu
   i nic nie zapisujemy, dopóki użytkownik nie wybierze: zachować szkic czy go odrzucić. */
(() => {
  const U = CT.ui, D = CT.dates, esc = U.esc;
  const R = () => CT.repo;
  const RL = () => CT.rules;
  const DR = CT.drafts;

  /* ---------- szkice ---------- */
  const vKey = (v) => `post/${v.postId}/v/${v.id}`;
  const pKey = (pid) => `post/${pid}/post`;
  const cKey = (v) => `post/${v.postId}/c/${v.id}`;
  const NEW_KEY = "post/new";
  const differs = (vals, rec) => Object.keys(vals).some((k) => JSON.stringify(vals[k] ?? "") !== JSON.stringify(rec[k] ?? ""));
  const FIELD_LABELS = { channelId: "Kanał", date: "Data", time: "Godzina", format: "Format", text: "Tekst", cta: "CTA", hashtags: "Hashtagi", link: "Link",
    internalNotes: "Uwagi wewnętrzne", assetIds: "Materiały", title: "Temat posta", brandId: "Marka", pillarId: "Filar", goal: "Cel", concept: "Opis koncepcji",
    topicId: "Temat z banku", campaignId: "Kampania", notes: "Uwagi" };
  const diffLabels = (vals, rec) => Object.keys(vals).filter((k) => JSON.stringify(vals[k] ?? "") !== JSON.stringify(rec[k] ?? "")).map((k) => FIELD_LABELS[k] || k);

  /* Zapis szkicu rekordu (wersji albo posta). Bazą jest updatedAt z chwili powstania szkicu. */
  function putDraft(key, rec, vals) {
    const old = DR.get(key);
    if (!differs(vals, rec)) { DR.del(key); return; }
    DR.set(key, { vals, base: old ? old.base : rec.updatedAt, conflict: old ? !!old.conflict : false, at: D.nowISO() });
  }
  const vDraft = (v) => DR.get(vKey(v));
  const pDraft = (pid) => DR.get(pKey(pid));
  const putVDraft = (v, vals) => putDraft(vKey(v), v, vals);
  const cDraft = (v) => DR.get(cKey(v)) || { text: "", target: "tresc", replyTo: null, replyText: "" };
  function putCDraft(v, patch) {
    const d = { ...cDraft(v), ...patch };
    if (!d.text && !d.replyTo && !d.replyText) DR.del(cKey(v)); else DR.set(cKey(v), d);
  }
  /* Przegląd szkiców po wczytaniu danych (start aplikacji, „Odśwież”): wykrycie zmian zrobionych gdzie indziej. */
  function reviewDrafts(markConflicts) {
    let orphans = 0;
    DR.keys("post/").forEach((k) => {
      const [, pid, kind, vid] = k.split("/");
      if (pid === "new") return;
      const d = DR.get(k); if (!d) return;
      const rec = kind === "post" ? R().get("posts", pid) : R().get("versions", vid);
      if (kind === "c") { if (!rec) DR.del(k); return; }
      if (!rec) { orphans++; DR.del(k); return; }
      if (!differs(d.vals, rec)) { DR.del(k); return; }
      if (d.base !== rec.updatedAt) {
        if (markConflicts) d.conflict = true; else if (!d.conflict) d.base = rec.updatedAt;
        DR.set(k, d);
      }
    });
    return orphans;
  }
  R().onLoad(() => { const n = reviewDrafts(true); if (n) setTimeout(() => U.toast(`Usunięto ${n} ${U.plural(n, "szkic", "szkice", "szkiców")}: post lub wersja zostały usunięte w innej karcie.`), 0); });
  /* Zmiany zapisane w tej karcie przesuwają bazę szkiców bez konfliktu (np. zmiana statusu przy otwartym szkicu). */
  R().subscribe(() => reviewDrafts(false));

  const draftLive = (k) => { const d = DR.get(k); if (!d) return false; return k.includes("/c/") ? !!(d.text || d.replyText) : true; };
  U.hasUnsavedDrafts = () => DR.keys("post/").some(draftLive);
  U.onLeavePost = (pid) => {
    const live = DR.keys(`post/${pid}/`).filter(draftLive).length + (pid === "new" && draftLive(NEW_KEY) ? 1 : 0);
    if (!live) return;
    const p = R().get("posts", pid);
    U.toast(pid === "new" ? "Niezapisany nowy post został zachowany jako szkic. Wróci po ponownym otwarciu formularza."
      : `Niezapisane zmiany w „${p ? p.title : "poście"}” zostały zachowane jako szkic. Wrócą po otwarciu posta.`);
  };

  const POST_FIELDS = [
    { k: "title", label: "Temat posta", req: true, wide: true, max: 160 },
    { k: "brandId", label: "Marka", type: "select", options: () => U.opt.brands(), req: true },
    { k: "pillarId", label: "Filar treści", type: "select", options: () => U.opt.pillars() },
    { k: "goal", label: "Cel publikacji", wide: true },
    { k: "concept", label: "Opis koncepcji", type: "textarea", wide: true },
    { k: "topicId", label: "Temat z banku", type: "select", options: () => U.opt.topics() },
    { k: "campaignId", label: "Kampania", type: "select", options: () => U.opt.campaigns() },
    { k: "notes", label: "Uwagi wewnętrzne (post)", type: "textarea", wide: true, rows: 2 },
  ];

  /* ---------- nowy post ---------- */
  /* Jeden długi formularz: 6 sekcji i podgląd na żywo. Cały stan to jeden obiekt (NP), zapisywany jako szkic w CT.drafts (NEW_KEY).
     Pola tekstowe zapisują szkic przy pisaniu bez przerysowania widoku (odświeżają tylko licznik, podgląd i listę gotowości).
     Wybory (kanał, format, filar, kampania) przerysowują widok. Wersje kanałowe powstają dopiero po „Zapisz szkic” albo „Zaplanuj”. */
  let NP = null;
  const npDefaults = () => ({ title: "", brandId: "", pillarId: "", goal: "", topicId: "", concept: "", occasion: "", channelIds: [], active: "", byCh: {},
    assetIds: [], gfxReady: false, date: D.today(), time: "", ads: false, campaignId: "", saveTopic: null /* null = domyślnie: tak, oprócz samych stories */ });
  const npSaveTopic = () => (NP.saveTopic === null || NP.saveTopic === undefined ? !NP.channelIds.length || NP.channelIds.some((id) => (NP.byCh[id] || {}).format !== "Stories") : NP.saveTopic);
  /* Temat, z którym połączy się post: wybrany z listy albo znaleziony w Banku po tytule. */
  const npTopic = () => (NP.topicId ? R().get("topics", NP.topicId) : npSaveTopic() ? R().topicByTitle(NP.title) : null);
  function npUseHtml() {
    const t = npTopic(); const uses = t ? RL().topicUses(t.id) : [];
    const same = t && !NP.topicId ? `<p class="muted small">Temat „${esc(t.title)}” jest już w Banku. Post połączy się z nim, bez duplikatu.</p>` : "";
    return `${same}${uses.length ? `<div class="tpprev"><b>Ten temat już był</b>${U.useList(uses)}</div>${U.repeatWarn(RL().topicRepeat(uses, NP.channelIds, NP.date || D.today()))}` : ""}`;
  }
  const npChannels = () => R().list("channels", (c) => c.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
  const npFormats = (ch) => (CT.config.formatsByPlatform || {})[ch && ch.platform] || CT.config.postFormats;
  const npLimit = (ch) => (CT.config.charLimits || {})[ch && ch.platform] || 0;
  function npLoad() {
    /* Nowe wejście (z tematu, z dnia w kalendarzu) zastępuje stary szkic nowego posta. */
    const fresh = !!(U.state.newPostPrefill || U.state.newPostDate);
    if (fresh) DR.del(NEW_KEY);
    const nd = DR.get(NEW_KEY); const pre = U.state.newPostPrefill;
    const s = npDefaults();
    if (nd && nd.s) Object.assign(s, nd.s);
    else if (nd && nd.vals) { /* szkic w starym formacie (przed przebudową formularza) */
      const v = nd.vals; Object.assign(s, { title: v.title || "", brandId: v.brandId || "", pillarId: v.pillarId || "", goal: v.goal || "", topicId: v.topicId || "",
        concept: v.concept || "", channelIds: (nd.channelIds || []).slice(), date: nd.date || s.date, time: nd.time || "", campaignId: v.campaignId || "", ads: !!v.campaignId });
      (nd.channelIds || []).forEach((id) => { s.byCh[id] = { format: nd.format || "Post" }; });
    } else {
      if (pre) Object.assign(s, { title: pre.title || "", brandId: pre.brandId || "", pillarId: pre.pillarId || "", goal: pre.goal || "", topicId: pre.topicId || "",
        concept: pre.concept || "", channelIds: (pre.channelIds || []).slice() });
      const cf = RL().channelFilter(); if (!s.channelIds.length && cf) s.channelIds = [cf];
      if (U.state.newPostDate) s.date = U.state.newPostDate;
    }
    const ok = new Set(npChannels().map((c) => c.id));
    s.channelIds = s.channelIds.filter((id) => ok.has(id));
    s.channelIds.forEach((id) => { const ch = R().get("channels", id); const b = s.byCh[id] = Object.assign({ format: "Post", text: "", hashtags: "", link: "" }, s.byCh[id]);
      if (!npFormats(ch).includes(b.format)) b.format = "Post"; });
    if (!s.channelIds.includes(s.active)) s.active = s.channelIds[0] || "";
    NP = s;
    if (fresh) { npSave(); U.state.newPostPrefill = null; U.state.newPostDate = null; }
    return nd;
  }
  const npSave = () => DR.set(NEW_KEY, { s: NP, at: D.nowISO() });
  const npRerender = () => { npSave(); const y = window.scrollY; CT.render(); window.scrollTo(0, y); };
  const npPill = (label, on, act, id, extra = "") => `<button type="button" class="pill${on ? " on" : ""}" aria-pressed="${on}" data-act="${act}" data-id="${esc(id)}" ${extra}>${label}</button>`;
  function npVersion() {
    const ch = R().get("channels", NP.active); const b = NP.byCh[NP.active] || {};
    return { ch, v: { format: b.format || "Post", text: b.text || "", hashtags: b.hashtags || "", link: b.link || "", assetIds: NP.assetIds, gfxReady: NP.gfxReady, date: NP.date, time: NP.time } };
  }
  /* Lista gotowości: kind = wymagane / zalecane / opcjonalne / do zaplanowania. mark: ok, no, pend. */
  function npChecks() {
    const hasContent = (id) => { const b = NP.byCh[id] || {}; return !!(b.text && b.text.trim()) || NP.assetIds.length > 0 || NP.gfxReady; };
    const all = NP.channelIds.length > 0 && NP.channelIds.every(hasContent);
    const L = (text, kind, st) => ({ text, kind, st });
    return [L("Tytuł roboczy", "przed publikacją", NP.title.trim() ? "ok" : "no"), L("Filar treści", "przed publikacją", NP.pillarId ? "ok" : "no"),
      L("Co najmniej jeden kanał", "wymagane", NP.channelIds.length ? "ok" : "no"), L("Tekst lub grafika w każdej wersji kanałowej", "przed publikacją", all ? "ok" : "no"),
      L("Grafika", "zalecane", NP.assetIds.length || NP.gfxReady ? "ok" : "pend"), L("Termin publikacji", "do zaplanowania", NP.date ? "ok" : "pend"),
      L("Kampania ADS", "opcjonalne", NP.ads && NP.campaignId ? "ok" : "pend")];
  }
  const npChecksHtml = () => `<ul class="npchecks">${npChecks().map((k) => `<li><span class="npmark ${k.st}">${k.st === "ok" ? "✓" : k.st === "no" ? "!" : "–"}</span><span class="grow">${esc(k.text)}</span><small class="muted">${esc(k.kind)}</small></li>`).join("")}</ul>`;
  function npPreviewHtml() {
    const { ch, v } = npVersion();
    if (!ch) return `<p class="muted small">Zaznacz kanał, a pojawi się tu podgląd wersji.</p>`;
    return U.preview({ ...v, hashtags: v.hashtags }, { title: NP.title }, ch);
  }
  function npLive() {
    const pv = document.getElementById("np-pv"); if (pv) { pv.innerHTML = npPreviewHtml(); U.hydrate(pv); }
    const ck = document.getElementById("np-checks"); if (ck) ck.innerHTML = npChecksHtml();
    const us = document.getElementById("np-use"); if (us) us.innerHTML = npUseHtml();
    const cnt = document.getElementById("np-count"); const { ch, v } = npVersion();
    if (cnt) { const lim = npLimit(ch); const n = v.text.length; cnt.textContent = lim ? `${n.toLocaleString("pl-PL")} / ${lim.toLocaleString("pl-PL")}` : String(n); cnt.classList.toggle("over", !!lim && n > lim); }
  }
  const NP_FMT_HINT = { "Post": "Jedna grafika, najczęściej w proporcji 4:5 lub 1:1.", "Karuzela": "Kilka slajdów w jednym poście, proporcja 1:1.", "Reels": "Pionowe wideo 9:16.",
    "Stories": "Pionowa grafika lub wideo 9:16, znika po 24 godzinach.", "Wideo": "Wideo w poście.", "Artykuł": "Link do artykułu z krótkim wstępem.", "Dokument (PDF)": "Dokument PDF przeglądany w poście." };
  function viewNew() {
    const nd = npLoad();
    const chs = npChannels(); const pillars = R().list("pillars");
    const goals = ["Zasięg", "Zapisy", "Ruch na stronie", "Wizerunek"];
    const topics = R().list("topics", (t) => t.id === NP.topicId || (t.status !== "wykorzystany" && (!t.targets || !t.targets.length || t.targets.includes("social"))));
    const reuse = !!NP.topicId && RL().topicUses(NP.topicId).length > 0;
    const camps = R().list("campaigns");
    const { ch: ach } = npVersion(); const b = NP.byCh[NP.active] || {};
    const sec = (n, title, right, body) => `<section class="card npsec"><div class="nph"><span class="npnum">${n}</span><h2>${esc(title)}</h2>${right ? `<small class="muted npr">${right}</small>` : ""}</div>${body}</section>`;
    const lab = (id, text, kind) => `<label for="${id}">${esc(text)} <span class="${kind === "wymagane" ? "npreq" : "npopt"}">${kind}</span></label>`;
    const assets = NP.assetIds.map((id) => R().get("assets", id)).filter(Boolean);
    const lim = npLimit(ach); const n = (b.text || "").length;
    /* wolne miejsca w rytmie aktywnego kanału */
    const hasRhythm = RL().hasRhythm(ach);
    const slots = ach && hasRhythm ? RL().slotDays(ach.id, b.format === "Stories").slice(0, 3) : [];
    const byMin = RL().byMin(ach, b.format === "Stories");
    const gapBox = ach && hasRhythm && (slots.length || !byMin) ? `<div class="npgap"><span><b>${byMin ? "Do minimum brakuje postów. Wolne dni:" : `Wolne miejsca w rytmie ${esc(ach.name)}:`}</b> ${slots.length ? slots.map((d) => `${D.DOW_FULL[D.dow(d)]} ${esc(D.fmtDay(d))}`).join(", ") : "w najbliższych 14 dniach nie ma wolnych dni zgodnych z rytmem."}</span>
      ${slots.map((d) => `<button type="button" class="btn small" data-act="np-slot" data-date="${d}">Wybierz ${esc(D.DOW_FULL[D.dow(d)])} ${esc(D.fmtDay(d))}</button>`).join("")}</div>` : "";
    const at = nd && nd.at ? new Date(nd.at).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Warsaw" }) : "";
    const s1 = sec(1, "Pomysł", "", `<div class="field"><label for="np-title">Roboczy tytuł <span class="npreq">przed publikacją</span></label><input id="np-title" type="text" maxlength="160" value="${esc(NP.title)}"></div>
      <div class="nptwo"><div><p class="nplbl">Filar treści <span class="npreq">przed publikacją</span></p><div class="nppills">${pillars.length ? pillars.map((p) => npPill(esc(p.name), NP.pillarId === p.id, "np-pillar", p.id)).join("") : `<small class="muted">Brak filarów. Dodaj je w module Marka.</small>`}</div></div>
      <div><p class="nplbl">Cel posta <span class="npopt">opcjonalne</span></p><div class="nppills">${goals.map((g) => npPill(esc(g), NP.goal === g, "np-goal", g)).join("")}</div></div></div>
      <div class="nptwo"><div class="field"><label for="np-topic">Temat z banku tematów <span class="npopt">opcjonalne</span></label><select id="np-topic"><option value="">Bez tematu z banku</option>${U.topicOptions(topics, NP.topicId)}</select>
        ${NP.topicId ? "" : `<label class="check tpsave"><input type="checkbox" data-act-change="np-savetopic" ${npSaveTopic() ? "checked" : ""}> <span>Zapisz temat w Banku<small>Wróci na innym kanale albo w innym ujęciu. Zapisze się pod tytułem posta.</small></span></label>`}</div>
      <div class="field"><label for="np-occ">Okazja lub kampania <span class="npopt">opcjonalne</span></label><input id="np-occ" type="text" placeholder="Np. Mikołajki, 6 grudnia" value="${esc(NP.occasion)}"></div></div>
      <div id="np-use" aria-live="polite">${npUseHtml()}</div>
      <div class="field"><label for="np-concept">${reuse ? "Co tym razem inaczej?" : "Opis koncepcji"} <span class="npopt">opcjonalne</span></label><textarea id="np-concept" rows="2" ${reuse ? 'placeholder="Np. inny produkt, inne ujęcie, inna grupa odbiorców"' : ""}>${esc(NP.concept)}</textarea></div>`);
    const s2 = sec(2, "Kanały", `<span class="npreq">wymagany co najmniej jeden</span>`, `<div class="nppills">${chs.map((c) => `<button type="button" class="pill big${NP.channelIds.includes(c.id) ? " on" : ""}" aria-pressed="${NP.channelIds.includes(c.id)}" data-act="np-chan" data-id="${esc(c.id)}">${U.mono(c)}${esc(c.name)}</button>`).join("")}</div>
      <p class="muted small">Dla każdego zaznaczonego kanału powstanie osobna wersja. Wszystkie należą do jednego posta, więc archiwum i harmonogram widzą je razem.</p>`);
    const s3 = sec(3, "Treść", "", !ach ? `<p class="muted">Zaznacz kanał w sekcji 2, a tu pojawi się treść jego wersji.</p>` : `<div class="nppills" role="tablist" aria-label="Wersje kanałowe">${NP.channelIds.map((id) => { const c = R().get("channels", id); return `<button type="button" role="tab" class="pill${id === NP.active ? " on" : ""}" aria-selected="${id === NP.active}" data-act="np-tab" data-id="${esc(id)}">${esc(c.name)}</button>`; }).join("")}</div>
      <div><p class="nplbl">Format publikacji w tym kanale <span class="npopt">domyślnie Post</span></p><div class="nppills">${npFormats(ach).map((f) => npPill(esc(f), b.format === f, "np-fmt", f)).join("")}</div><p class="muted small npmt">${esc(NP_FMT_HINT[b.format] || "")}</p></div>
      <div class="field"><label class="nplabrow" for="np-text">Tekst posta <span class="npopt">do zaplanowania potrzebny tekst lub grafika</span><span class="npcount grow-l${lim && n > lim ? " over" : ""}" id="np-count">${lim ? `${n.toLocaleString("pl-PL")} / ${lim.toLocaleString("pl-PL")}` : n}</span></label><textarea id="np-text" rows="8">${esc(b.text || "")}</textarea></div>
      ${NP.channelIds.length > 1 ? `<div class="btnrow"><button type="button" class="btn small" data-act="np-copy">Skopiuj tekst z drugiego kanału</button></div>` : ""}
      <div class="nptwo"><div class="field"><label for="np-tags">Hasztagi <span class="npopt">opcjonalne</span></label><input id="np-tags" type="text" value="${esc(b.hashtags || "")}"></div>
      <div class="field"><label for="np-link">Link w poście <span class="npopt">opcjonalne</span></label><input id="np-link" type="url" placeholder="https://" value="${esc(b.link || "")}"></div></div>`);
    const s4 = sec(4, "Grafiki i pliki", "", `<div class="npdrop" id="np-drop">${assets.length ? assets.map((a) => `<div class="npasset"><span class="npth">${U.thumb(a)}</span><span class="grow"><b>${esc(a.name)}</b><small class="muted">${esc([a.ratio, a.orientation].filter(Boolean).join(", "))}</small></span><button type="button" class="btn small ghost" data-act="np-unlink" data-id="${a.id}">Usuń z posta</button></div>`).join("") : `<p class="muted">Przeciągnij tu plik albo użyj przycisków poniżej. Pliki trafiają też do Biblioteki materiałów.</p>`}</div>
      <div class="btnrow"><label class="btn small primary">Wgraj z dysku<input type="file" multiple hidden accept="image/*,video/*,application/pdf" data-act-change="np-upload"></label><button type="button" class="btn small" data-act="np-pick">Wybierz z biblioteki</button></div>
      ${assets.length ? "" : U.gfxCheck(NP.gfxReady, `data-act-change="np-gfx"`)}
      <p class="muted small">Te same pliki trafią do wszystkich wersji kanałowych. Zmianę dla jednej wersji zrobisz później w karcie posta.</p>`);
    const s5 = sec(5, "Termin", "", `<div class="nptwo"><div class="field"><label for="np-date">Data publikacji <span class="npopt">domyślnie dziś</span></label><input id="np-date" type="date" value="${esc(NP.date)}"></div>
      <div class="field"><label for="np-time">Godzina <span class="npopt">opcjonalne, domyślnie z rytmu kanału</span></label><input id="np-time" type="time" value="${esc(NP.time)}"></div></div>${gapBox}`);
    const s6 = sec(6, "Kampania ADS", `<span class="npopt">opcjonalne</span>`, `<div><button type="button" class="pill big${NP.ads ? " on" : ""}" aria-pressed="${NP.ads}" data-act="np-ads">Ten post będzie promowany</button></div>
      ${NP.ads ? `<div><p class="nplbl">Powiąż z kampanią</p><div class="nppills">${camps.length ? camps.map((c) => npPill(esc(c.name), NP.campaignId === c.id, "np-camp", c.id)).join("") : `<small class="muted">Brak kampanii. Dodaj ją w module Analityka.</small>`}</div></div>` : ""}
      <p class="muted small">To powiązanie służy porządkowi w planie i raportom. Aplikacja nie łączy się z Meta Ads i niczego w niej nie uruchamia.</p>`);
    return `<div class="npback"><a href="#/studio/harmonogram">← Wróć do Content Studio</a><span class="grow"></span><small class="muted">${at ? `Szkic zapisany automatycznie, ${esc(at)}` : "Jeszcze niezapisany"}</small><span class="chip-szkic">Szkic</span></div>
      ${U.head("Nowy post", "Jedna koncepcja, osobna wersja na każdy kanał. Do zapisu wystarczy kanał. Resztę uzupełnisz później: braki zostaną na liście „Do uzupełnienia przed publikacją”.")}
      <div class="npgrid"><div class="npcol" id="newpost">${s1}${s2}${s3}${s4}${s5}${s6}</div>
        <aside class="npside" aria-label="Podgląd"><section class="card"><div class="cardhead"><h2>Podgląd na żywo</h2><small class="muted">${ach ? esc(ach.name) : ""}</small></div><div id="np-pv">${npPreviewHtml()}</div></section>
        <section class="card"><div class="cardhead"><h2>Gotowość do publikacji</h2></div><div id="np-checks">${npChecksHtml()}</div><p class="muted small npnote">Braki nie blokują zapisu. Trafią na listę „Do uzupełnienia przed publikacją” w karcie posta.</p></section></aside></div>
      <div class="npbar"><button type="button" class="btn danger ghost" data-act="np-discard">Odrzuć szkic</button><span class="grow"></span><button type="button" class="btn" data-act="np-save">Zapisz szkic</button>${RL().approval() ? "" : `<button type="button" class="btn primary" data-act="np-plan">Zaplanuj</button>`}</div>`;
  }
  CT.actions["np-discard"] = () => U.confirm("Odrzucić ten szkic nowego posta? Wpisane dane przepadną.", "Odrzuć szkic", () => { DR.del(NEW_KEY); U.state.newPostPrefill = null; U.state.newPostDate = null; NP = null; CT.render(); window.scrollTo(0, 0); }, true);
  CT.actions["np-pillar"] = (el) => { NP.pillarId = NP.pillarId === el.dataset.id ? "" : el.dataset.id; npRerender(); };
  CT.actions["np-goal"] = (el) => { NP.goal = NP.goal === el.dataset.id ? "" : el.dataset.id; npRerender(); };
  CT.actions["np-chan"] = (el) => {
    const id = el.dataset.id; const on = NP.channelIds.includes(id);
    NP.channelIds = on ? NP.channelIds.filter((x) => x !== id) : NP.channelIds.concat(id);
    if (!on) NP.active = id;
    npRerender();
  };
  CT.actions["np-tab"] = (el) => { NP.active = el.dataset.id; npRerender(); };
  CT.actions["np-fmt"] = (el) => { NP.byCh[NP.active].format = el.dataset.id; npRerender(); };
  CT.actions["np-copy"] = () => {
    const other = NP.channelIds.find((id) => id !== NP.active && (NP.byCh[id].text || "").trim());
    if (!other) { U.toast("W drugim kanale nie ma jeszcze tekstu do skopiowania."); return; }
    const b = NP.byCh[NP.active];
    const doCopy = () => { b.text = NP.byCh[other].text; if (!b.hashtags) b.hashtags = NP.byCh[other].hashtags || ""; U.toast("Skopiowano tekst z kanału: " + U.nameOf("channels", other) + "."); npRerender(); };
    if ((b.text || "").trim()) U.confirm("Zastąpić tekst tej wersji tekstem z drugiego kanału?", "Zastąp tekst", doCopy); else doCopy();
  };
  CT.actions["np-slot"] = (el) => { NP.date = el.dataset.date; npRerender(); };
  CT.actions["np-ads"] = () => { NP.ads = !NP.ads; if (!NP.ads) NP.campaignId = ""; npRerender(); };
  CT.actions["np-camp"] = (el) => { NP.campaignId = NP.campaignId === el.dataset.id ? "" : el.dataset.id; npRerender(); };
  CT.actions["np-unlink"] = (el) => { NP.assetIds = NP.assetIds.filter((x) => x !== el.dataset.id); npRerender(); };
  const refocus = (act) => { const c = document.querySelector(`[data-act-change="${act}"]`); if (c) c.focus({ preventScroll: true }); };
  CT.actions["np-savetopic"] = (el) => { NP.saveTopic = el.checked; npRerender(); refocus("np-savetopic"); };
  CT.actions["np-gfx"] = (el) => { NP.gfxReady = el.checked; npRerender(); refocus("np-gfx"); };
  CT.actions["np-pick"] = () => {
    const all = R().list("assets").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    U.dialog(`<h2>Wybierz z biblioteki</h2>${all.length ? `<div class="pickgrid">${all.map((a) => `<label class="pick"><input type="checkbox" value="${a.id}" ${NP.assetIds.includes(a.id) ? "checked" : ""}><span class="pickth">${U.thumb(a)}</span><small>${esc(a.name)}</small></label>`).join("")}</div>` : U.empty("Biblioteka jest pusta. Wgraj plik przyciskiem „Wgraj z dysku”.")}
      <div class="dfoot"><span class="grow"></span><button class="btn ghost" data-act="dlg-close">Anuluj</button><button class="btn primary" data-act="np-pick-ok">Zapisz wybór</button></div>`, { wide: true });
  };
  CT.actions["np-pick-ok"] = () => { NP.assetIds = [...document.querySelectorAll("#dlg .pick input:checked")].map((i) => i.value); U.closeDialog(); npRerender(); };
  async function npUpload(files) {
    const ch = R().get("channels", NP.active);
    const created = await U.uploadFiles(files, { brandId: ch ? ch.brandId : "", channelId: NP.active });
    if (created.length) { NP.assetIds = NP.assetIds.concat(created.map((a) => a.id)); npRerender(); }
  }
  CT.actions["np-upload"] = (el) => npUpload(el.files);
  /* Zapis nie wymaga kompletu: blokują tylko brak kanału i błędny link. Braki trafiają do listy „Do uzupełnienia przed publikacją”
     (RL().todo). „Zaplanuj” z brakami pyta o potwierdzenie. Brak tytułu zastępuje „Bez tytułu, {data}”, brak daty: dzisiejsza. */
  function npMissing() {
    const m = [];
    if (!NP.title.trim()) m.push("tytuł roboczy");
    if (!NP.pillarId) m.push("filar treści");
    NP.channelIds.forEach((id) => { const b = NP.byCh[id]; if (!(b.text || "").trim()) m.push(`tekst (${U.nameOf("channels", id)})`); });
    if (!NP.assetIds.length && !NP.gfxReady) m.push("grafika");
    return m;
  }
  function npCreate(plan, confirmed) {
    const bad = [];
    if (!NP.channelIds.length) bad.push("zaznacz co najmniej jeden kanał");
    NP.channelIds.forEach((id) => { const b = NP.byCh[id]; if ((b.link || "").trim() && !/^https?:\/\//i.test(b.link.trim())) bad.push(`popraw link (http lub https) w wersji: ${U.nameOf("channels", id)}`); });
    if (bad.length) { U.toast("Nie można zapisać: " + bad.join("; ") + "."); return; }
    if (R().isStale()) { U.toast("Dane zmieniono w innej karcie. Kliknij „Odśwież”, a potem zapisz ponownie."); return; }
    const miss = npMissing();
    if (plan && miss.length && !confirmed) {
      U.confirm(`Brakuje: ${miss.join(", ")}. Oznaczyć jako zaplanowany mimo to? Braki zostaną na liście „Do uzupełnienia przed publikacją”.`, "Zaplanuj mimo braków", () => npCreate(true, true));
      return;
    }
    const date = NP.date || D.today();
    const first = R().get("channels", NP.channelIds[0]);
    const base = { title: NP.title.trim() || `Bez tytułu, ${D.fmtDay(date)}`, brandId: NP.brandId || (first && first.brandId) || "", pillarId: NP.pillarId, goal: NP.goal, concept: NP.concept.trim(), topicId: NP.topicId, saveTopic: !!NP.title.trim() && npSaveTopic(),
      campaignId: NP.ads ? NP.campaignId : "", notes: NP.occasion.trim() ? `Okazja lub kampania: ${NP.occasion.trim()}` : "" };
    const vlist = NP.channelIds.map((channelId) => { const b = NP.byCh[channelId];
      return { channelId, format: b.format, text: b.text || "", hashtags: (b.hashtags || "").trim(), link: (b.link || "").trim(), assetIds: NP.assetIds, gfxReady: NP.gfxReady, date, time: NP.time || undefined }; });
    const { post, versions, topicAdded } = R().createPost(base, vlist);
    const bank = topicAdded ? " Temat zapisany w Banku." : post.topicId && !base.topicId ? " Połączono z tematem z Banku." : "";
    if (plan) versions.forEach((v) => R().schedule(v.id));
    DR.del(NEW_KEY); U.state.newPostPrefill = null; U.state.newPostDate = null; NP = null;
    const tail = miss.length ? ` Do uzupełnienia: ${miss.join(", ")}.` : "";
    U.toast((plan ? `Utworzono post i oznaczono jako zaplanowany: ${versions.length} ${U.plural(versions.length, "wersja", "wersje", "wersji")}.` : "Zapisano szkic posta.") + bank + tail);
    CT.go(`post/${post.id}?v=${versions[0].id}`);
  }
  CT.actions["np-save"] = () => npCreate(false);
  CT.actions["np-plan"] = () => npCreate(true);
  CT.afterRender["post-new"] = () => {
    const root = document.getElementById("newpost"); if (!root) return;
    const bind = (id, fn) => { const el = document.getElementById(id); if (!el) return; el.addEventListener("input", () => { fn(el.value); npSave(); npLive(); }); };
    bind("np-title", (v) => { NP.title = v; }); bind("np-occ", (v) => { NP.occasion = v; }); bind("np-concept", (v) => { NP.concept = v; });
    bind("np-text", (v) => { NP.byCh[NP.active].text = v; }); bind("np-tags", (v) => { NP.byCh[NP.active].hashtags = v; }); bind("np-link", (v) => { NP.byCh[NP.active].link = v; });
    bind("np-date", (v) => { NP.date = v; }); bind("np-time", (v) => { NP.time = v; });
    const topic = document.getElementById("np-topic");
    if (topic) topic.addEventListener("change", () => {
      NP.topicId = topic.value; const t = R().get("topics", NP.topicId);
      if (t) { if (!NP.title.trim()) NP.title = t.title; if (!NP.pillarId && t.pillarId) NP.pillarId = t.pillarId; if (!NP.goal && t.goal && ["Zasięg", "Zapisy", "Ruch na stronie", "Wizerunek"].includes(t.goal)) NP.goal = t.goal;
        if (!NP.concept.trim() && !RL().topicUses(t.id).length) NP.concept = [t.description, t.hook ? "Hook: " + t.hook : ""].filter(Boolean).join("\n\n"); }
      npRerender();
    });
    const drop = document.getElementById("np-drop");
    if (drop) {
      drop.addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); drop.classList.add("over"); } });
      drop.addEventListener("dragleave", () => drop.classList.remove("over"));
      drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer && e.dataTransfer.files.length) npUpload(e.dataTransfer.files); });
    }
  };

  /* Karta posta: gdzie jeszcze był ten temat. Ostrzeżenie tylko dla wersji, które dopiero wyjdą. */
  function topicNote(p, topicId, vs) {
    const uses = RL().topicUses(topicId).filter((u) => u.postId !== p.id); if (!uses.length) return "";
    const rep = vs.filter((v) => !RL().FINAL.includes(v.status) && v.date).map((v) => RL().topicRepeat(uses, [v.channelId], v.date, p.id)).find(Boolean);
    return `<div class="tpprev"><b>Ten temat w innych postach</b>${U.useList(uses)}</div>${U.repeatWarn(rep)}`;
  }

  /* ---------- edycja posta ---------- */
  const VFIELDS = ["channelId", "date", "time", "format", "text", "cta", "hashtags", "link", "internalNotes"];
  /* Przełożony (widok tylko do odczytu) zawsze widzi zapisaną wersję, nie szkic SMM. */
  const ro = () => R().role() === "przelozony";
  function current(v) {
    const d = ro() ? null : vDraft(v);
    return d ? { ...v, ...d.vals } : v;
  }
  function readVersionForm(v) {
    const g = (id) => { const el = document.getElementById(id); return el ? el.value : undefined; };
    const vals = {};
    VFIELDS.forEach((k) => { const x = g("v-" + k); if (x !== undefined) vals[k] = k === "text" ? x : x.trim(); });
    const d = vDraft(v);
    vals.assetIds = d && d.vals.assetIds ? d.vals.assetIds.slice() : (v.assetIds || []).slice();
    return vals;
  }
  function isDirty(v) { const d = vDraft(v); return !!d && differs(d.vals, v); }
  const inConflict = (v) => { const d = vDraft(v); return !!d && !!d.conflict; };
  const CONFLICT_MSG = "Najpierw rozstrzygnij szkic: zachowaj go albo odrzuć (komunikat w karcie wersji).";
  const HIST_LABELS = { utworzenie_posta: "Utworzenie posta", import_meta: "Import z Meta", import_wynikow: "Import wyników z Meta", import_linkedin: "Import z LinkedIn", utworzenie_wersji: "Utworzenie wersji", edycja_posta: "Edycja posta", edycja_tresci: "Edycja treści",
    zmiana_materialow: "Zmiana materiałów", szablon_grafiki: "Szablon grafiki", grafika_gotowa: "Grafika gotowa", zmiana_daty: "Zmiana daty", zmiana_godziny: "Zmiana godziny", zmiana_kanalu: "Zmiana kanału",
    wyslano_do_akceptacji: "Wysłano do akceptacji", zatwierdzono: "Zatwierdzono", poprawki: "Zgłoszono poprawki", komentarz: "Komentarz",
    komentarz_rozwiazany: "Komentarz rozwiązany", komentarz_otwarty: "Komentarz otwarty ponownie", zmiana_statusu: "Zmiana statusu",
    opublikowano: "Potwierdzenie publikacji", link_publikacji: "Link do publikacji", anulowano: "Anulowanie", uniewaznienie_akceptacji: "Unieważnienie akceptacji",
    duplikacja: "Duplikacja wersji", zmiana_kolejnosci_feedu: "Kolejność w feedzie" };
  CT.ui.HIST_LABELS = HIST_LABELS;
  const fmtVal = (type, x) => {
    if (x == null || x === "") return "brak";
    if (type === "zmiana_daty") return D.fmtFull(x);
    if (/status|akcept|opublik|poprawki|zatwierdz|anul|uniewazn/.test(type)) { const m = CT.config.statuses.find((s) => s.id === x); return m ? RL().statusMeta(x).label : x; }
    return x;
  };
  CT.ui.fmtHistVal = fmtVal;

  function processBlock(v, cur) {
    const role = R().role(); const st = v.status; const ds = RL().displayStatus(v);
    const b = (act, label, cls = "") => `<button type="button" class="btn ${cls}" data-act="${act}" data-id="${v.id}">${label}</button>`;
    let acts = "";
    if (role === "przelozony") {
      acts = st === "do_akceptacji" ? b("ver-approve", "Zatwierdź", "ok") + b("ver-changes", "Zgłoś poprawki", "danger")
        : `<p class="muted small">Przyciski akceptacji pojawią się, gdy wersja zostanie wysłana do akceptacji. Możesz dodać komentarz poniżej.</p>`;
    } else {
      if (RL().approval()) { if (["szkic", "w_przygotowaniu", "poprawki"].includes(st)) acts += b("ver-send", "Wyślij do akceptacji", "primary"); }
      else if (["szkic", "w_przygotowaniu", "poprawki", "do_akceptacji", "zatwierdzony"].includes(st)) acts += b("ver-schedule", "Oznacz jako zaplanowany", "primary");
      if (st === "zatwierdzony" && RL().approval()) acts += b("ver-scheduled", "Oznacz jako zaplanowany");
      if (!RL().FINAL.includes(st)) acts += b("ver-publish", "OPUBLIKOWANO", "publish");
      if (st === "opublikowany") acts += b("ver-link", v.publishedUrl ? "Zmień link do publikacji" : "Dodaj link do publikacji");
      if (st === "anulowany") acts += b("ver-restore", "Przywróć jako szkic", "ghost");
      else if (st !== "opublikowany") acts += b("ver-cancel", "Anuluj publikację", "ghost");
    }
    const appr = v.approval ? `<p class="small">${RL().approval() ? "Zatwierdzono" : "Oznaczono jako zaplanowany"}: ${esc(v.approval.by)}, ${D.fmtTs(v.approval.at)}</p>` : "";
    const pub = v.publishedAt ? `<p class="small">Opublikowano (potwierdzenie): ${D.fmtTs(v.publishedAt)}. Termin planowany: ${D.fmtFull(v.date)}${v.time ? " " + esc(v.time) : ""}.${v.publishedUrl ? ` <a href="${esc(v.publishedUrl)}" target="_blank" rel="noopener">Otwórz post</a>` : ""}</p>` : "";
    const statusSel = role === "smm" && ["szkic", "w_przygotowaniu"].includes(st)
      ? `<label class="fsel"><span>Etap pracy</span><select data-act-change="ver-stage" data-id="${v.id}"><option value="szkic" ${st === "szkic" ? "selected" : ""}>Szkic</option><option value="w_przygotowaniu" ${st === "w_przygotowaniu" ? "selected" : ""}>W przygotowaniu</option></select></label>` : "";
    return `<section class="card"><h2>${RL().approval() ? "Akceptacja i publikacja" : "Status i publikacja"}</h2>
      <div class="procrow">${U.badge(ds)}${ds !== st ? `<span class="muted small">(zapisany status: ${esc(RL().statusMeta(st).label)})</span>` : ""}${statusSel}</div>
      ${st === "zaplanowany" ? `<p class="muted small">${esc(RL().statusMeta("zaplanowany").hint || "")}</p>` : ""}
      ${appr}${pub}<div class="btnrow">${acts}</div></section>`;
  }

  function commentsBlock(v) {
    const cd = cDraft(v);
    const cms = R().list("comments", (c) => c.versionId === v.id).sort((a, b) => a.at.localeCompare(b.at));
    const roots = cms.filter((c) => !c.parentId);
    const one = (c, reply) => `<div class="cmt${c.resolved ? " resolved" : ""}${reply ? " reply" : ""}">
        <div class="cmthead"><b>${esc(c.author)}</b><span class="muted small">${D.fmtTs(c.at)}</span>${reply ? "" : `<span class="tag">${esc(U.label(CT.config.commentTargets, c.target))}</span>`}${c.resolved ? `<span class="tag ok">Rozwiązany</span>` : ""}</div>
        <p>${U.nl2br(c.text)}</p>
        ${reply ? "" : `<div class="cmtacts"><button type="button" class="linkbtn" data-act="cm-reply" data-id="${c.id}">Odpowiedz</button><button type="button" class="linkbtn" data-act="cm-resolve" data-id="${c.id}" data-val="${c.resolved ? "0" : "1"}">${c.resolved ? "Otwórz ponownie" : "Oznacz jako rozwiązany"}</button></div>`}
        ${!reply && cd.replyTo === c.id ? `<div class="replyform"><textarea id="reply-text" rows="2" placeholder="Twoja odpowiedź">${esc(cd.replyText || "")}</textarea><button type="button" class="btn small primary" data-act="cm-reply-send" data-id="${c.id}" data-v="${v.id}">Wyślij odpowiedź</button></div>` : ""}
      </div>${cms.filter((r) => r.parentId === c.id).map((r) => one(r, true)).join("")}`;
    const open = roots.filter((c) => !c.resolved).length;
    return `<section class="card"><h2>Komentarze <span class="cnt">${open}</span></h2>
      ${roots.length ? roots.map((c) => one(c, false)).join("") : `<p class="muted small">Brak komentarzy do tej wersji.</p>`}
      <div class="cmtnew"><select id="cm-target" aria-label="Czego dotyczy komentarz">${CT.config.commentTargets.map(([k, l]) => `<option value="${k}" ${cd.target === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <textarea id="cm-text" rows="2" placeholder="Dodaj komentarz do tej wersji">${esc(cd.text || "")}</textarea>
        <button type="button" class="btn small" data-act="cm-add" data-id="${v.id}">Dodaj komentarz</button></div></section>`;
  }

  function historyBlock(v, p) {
    const evs = (v.history || []).map((e) => ({ ...e, scope: "wersja" })).concat((p.history || []).map((e) => ({ ...e, scope: "post" })))
      .sort((a, b) => b.at.localeCompare(a.at));    return `<section class="card"><h2>Historia</h2>${evs.length ? `<ul class="hist">${evs.map((e) => `<li><b>${esc(HIST_LABELS[e.type] || e.type)}</b> <span class="muted small">${esc(e.user)}, ${D.fmtTs(e.at)}${e.scope === "post" ? ", post" : ""}</span>
      <div class="small">${esc(e.desc || "")}${e.from != null || e.to != null ? `: ${esc(fmtVal(e.type, e.from))} → ${esc(fmtVal(e.type, e.to))}` : ""}</div></li>`).join("")}</ul>` : `<p class="muted small">Brak zdarzeń.</p>`}</section>`;
  }

  /* Komunikat szkicu: zwykły (zapisz albo odrzuć) albo konflikt (rekord zmieniono gdzie indziej, wymagany wybór). */
  function draftNotice(d, rec, keepAct, dropAct, id, what) {
    if (!d) return "";
    if (d.conflict) {
      const diff = diffLabels(d.vals, rec);
      return `<div class="notice warn" role="alert"><b>${what === "Post" ? "Post został zmieniony" : "Ta wersja została zmieniona"} od czasu, gdy zacząłeś szkic</b> (np. w innej karcie przeglądarki). Formularz pokazuje Twój szkic${diff.length ? `; różni się od aktualnej wersji w polach: ${esc(diff.join(", "))}` : ""}. Dopóki nie wybierzesz, nic nie zostanie zapisane.
        <div class="btnrow"><button type="button" class="btn small primary" data-act="${keepAct}" data-id="${id}">Zachowaj mój szkic</button><button type="button" class="btn small ghost" data-act="${dropAct}" data-id="${id}">Odrzuć szkic i pokaż aktualną wersję</button></div></div>`;
    }
    return `<div class="notice warn"><b>Niezapisane zmiany: zapisz albo odrzuć.</b>${d.at ? ` <span class="small">Szkic z ${esc(D.fmtTs(d.at))}.</span>` : ""}</div>`;
  }

  /* Karta posta w tym samym układzie co „Nowy post”: numerowane sekcje po lewej (1 Pomysł, 2 Kanały i wersje, 3 Treść, 4 Grafiki, 5 Termin,
     6 Kampania ADS, potem Status i publikacja, Komentarze, Historia), po prawej podgląd i „Gotowość do publikacji” z przebiegiem workflow.
     Mechanika szkiców bez zmian: pola wersji mają id v-* i data-live (szkic wersji), pola posta data-k wewnątrz #postform (szkic posta).
     Pigułki filaru, celu, kampanii i formatu zapisują wartość do ukrytego pola i przerysowują widok. */
  const ED_FLOW = [["szkic", "Szkic"], ["w_przygotowaniu", "W przygotowaniu"], ["zaplanowany", "Zaplanowany"], ["opublikowany", "Opublikowany"]];
  const ED_IDX = { szkic: 0, w_przygotowaniu: 1, do_akceptacji: 1, poprawki: 1, zatwierdzony: 2, zaplanowany: 2, opublikowany: 3 };
  const ED_GOALS = ["Zasięg", "Zapisy", "Ruch na stronie", "Wizerunek"];
  const checksListHtml = (list) => `<ul class="npchecks">${list.map((k) => `<li><span class="npmark ${k.st}">${k.st === "ok" ? "✓" : k.st === "no" ? "!" : "–"}</span><span class="grow">${esc(k.text)}</span><small class="muted">${esc(k.kind)}</small></li>`).join("")}</ul>`;
  function edChecks(pv, cur) {
    const L = (text, kind, st) => ({ text, kind, st });
    return [L("Tytuł roboczy", "przed publikacją", pv.title && !/^Bez tytułu/.test(pv.title) ? "ok" : "no"), L("Filar treści", "przed publikacją", pv.pillarId ? "ok" : "no"),
      L("Tekst posta", "przed publikacją", (cur.text || "").trim() ? "ok" : "no"), L("Grafika", "zalecane", RL().hasGfx(cur) ? "ok" : "pend"),
      L("Termin publikacji", "do zaplanowania", cur.date ? "ok" : "pend"), L("Kampania ADS", "opcjonalne", pv.campaignId ? "ok" : "pend")];
  }
  function edChecksHtml(pv, cur, v) {
    const idx = ED_IDX[v.status];
    const flow = idx == null ? `<p class="muted small">Wersja anulowana.</p>` : `<ol class="edflow" aria-label="Przebieg workflow">${ED_FLOW.map(([k, l], i) => `<li class="${i < idx ? "done" : i === idx ? "now" : ""}"><i>${i < idx ? "✓" : i + 1}</i><span>${esc(l)}</span></li>`).join("")}</ol>`;
    const list = edChecks(pv, cur);
    const todo = list.filter((k) => k.st !== "ok" && ["przed publikacją", "zalecane"].includes(k.kind)).map((k) => k.text);
    return `${flow}${checksListHtml(list)}${v.status === "opublikowany" ? "" : todo.length ? `<div class="todonote"><b>Do uzupełnienia przed publikacją:</b> ${todo.map((x) => `<span class="todochip">${esc(x)}</span>`).join("")}</div>` : `<p class="muted small npnote">Komplet: można planować i publikować.</p>`}`;
  }
  const edPostVals = (p) => { const d = ro() ? null : pDraft(p.id); return d ? { ...p, ...d.vals } : p; };
  function edState() {
    const lab = document.getElementById("ed-state"); if (!lab) return;
    const pf = document.getElementById("postform"); const vf = document.getElementById("verform");
    const p = pf && R().get("posts", pf.dataset.pid); const v = vf && R().get("versions", vf.dataset.vid);
    const pd = p && !ro() ? pDraft(p.id) : null;
    lab.textContent = (v && isDirty(v)) || (pd && differs(pd.vals, p)) ? "Niezapisane zmiany" : "Zapisane";
  }
  function edLive() {
    const pf = document.getElementById("postform"); const vf = document.getElementById("verform"); if (!pf || !vf) return;
    const v = R().get("versions", vf.dataset.vid); const p = R().get("posts", pf.dataset.pid); if (!v || !p) return;
    const cur = current(v); const pv = edPostVals(p); const ch = R().get("channels", cur.channelId);
    const ck = document.getElementById("ed-checks"); if (ck) ck.innerHTML = edChecksHtml(pv, cur, v);
    const cnt = document.getElementById("ed-count"); if (cnt) { const lim = npLimit(ch); const n = (cur.text || "").length; cnt.textContent = lim ? `${n.toLocaleString("pl-PL")} / ${lim.toLocaleString("pl-PL")}` : String(n); cnt.classList.toggle("over", !!lim && n > lim); }
    const pvEl = document.getElementById("livepv"); if (pvEl) { pvEl.innerHTML = U.preview(cur, pv, ch, U.state.device); U.hydrate(pvEl); }
  }

  function viewEdit(r) {
    const p = R().get("posts", r.parts[1]);
    if (!p) return U.head("Nie znaleziono posta") + U.empty("Ten post nie istnieje albo został usunięty.", `<a class="btn" href="#/studio/posty">Karty postów</a>`);
    const vs = R().list("versions", (v) => v.postId === p.id).sort((a, b) => ((R().get("channels", a.channelId) || {}).order || 0) - ((R().get("channels", b.channelId) || {}).order || 0));
    let vid = r.q.get("v"); if (!vs.some((v) => v.id === vid)) vid = vs[0] && vs[0].id;
    const v = vs.find((x) => x.id === vid);
    const role = R().role(); const ro = role === "przelozony"; const dis = ro ? "disabled" : "";
    const pd = ro ? null : pDraft(p.id);
    const pDirty = !!pd && differs(pd.vals, p);
    const pv = pDirty ? { ...p, ...pd.vals } : p;
    const tabs = vs.map((x) => { const ch = R().get("channels", x.channelId); return `<a class="vtab${x.id === vid ? " on" : ""}" href="#/post/${p.id}?v=${x.id}">${U.mono(ch, "sm")}<span>${esc(ch ? ch.name : "Kanał")}</span>${U.dot(RL().displayStatus(x))}${!ro && x.id !== vid && isDirty(x) ? `<span class="tag" title="Niezapisane zmiany w tej wersji">szkic</span>` : ""}</a>`; }).join("");
    const sec = (n, title, right, body) => `<section class="card npsec"><div class="nph"><span class="npnum">${n}</span><h2>${esc(title)}</h2>${right ? `<span class="npr btnrow">${right}</span>` : ""}</div>${body}</section>`;
    const pillBtn = (act, k, val, label, on) => `<button type="button" class="pill${on ? " on" : ""}" aria-pressed="${on}" data-act="${act}" data-fk="${k}" data-val="${esc(val)}" ${dis}>${esc(label)}</button>`;
    const pillars = R().list("pillars"); const goals = !pv.goal || ED_GOALS.includes(pv.goal) ? ED_GOALS : ED_GOALS.concat(pv.goal);
    const camps = R().list("campaigns"); const adsOpen = !!pv.campaignId || U.state.edAds === p.id;
    const topics = R().list("topics", (t) => t.id === pv.topicId || (t.status !== "wykorzystany" && (!t.targets || !t.targets.length || t.targets.includes("social"))));
    const brandSel = `<div class="field"><label for="pf-brand">Marka <span class="npreq">wymagane</span></label><select id="pf-brand" data-k="brandId" ${dis}>${U.opt.brands().map(([id, n]) => `<option value="${esc(id)}" ${id === pv.brandId ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>`;
    const s1 = sec(1, "Pomysł", ro ? "" : `<button type="button" class="btn ghost small danger" data-act="post-del" data-id="${p.id}">Usuń post</button>`, `${pDirty ? draftNotice(pd, p, "post-draft-keep", "post-draft-drop", p.id, "Post") : ""}
      <form id="postform" data-pid="${p.id}" class="npform">
        <div class="field"><label for="pf-title">Roboczy tytuł <span class="npreq">przed publikacją</span></label><input id="pf-title" data-k="title" type="text" maxlength="160" value="${esc(pv.title)}" ${dis}></div>
        <div class="nptwo"><div><p class="nplbl">Filar treści <span class="npreq">przed publikacją</span></p><div class="nppills">${pillars.map((x) => pillBtn("post-set", "pillarId", x.id, x.name, pv.pillarId === x.id)).join("") || `<small class="muted">Brak filarów.</small>`}</div></div>
        <div><p class="nplbl">Cel posta <span class="npopt">opcjonalne</span></p><div class="nppills">${goals.map((g) => pillBtn("post-set", "goal", g, g, pv.goal === g)).join("")}</div></div></div>
        <input type="hidden" data-k="pillarId" value="${esc(pv.pillarId || "")}"><input type="hidden" data-k="goal" value="${esc(pv.goal || "")}"><input type="hidden" data-k="campaignId" value="${esc(pv.campaignId || "")}">
        <div class="nptwo">${brandSel}<div class="field"><label for="pf-topic">Temat z banku tematów <span class="npopt">opcjonalne</span></label><select id="pf-topic" data-k="topicId" ${dis}><option value="">Bez tematu z banku</option>${U.topicOptions(topics, pv.topicId, p.id)}</select></div></div>
        ${topicNote(p, pv.topicId, vs)}
        <div class="field"><label for="pf-concept">Opis koncepcji <span class="npopt">opcjonalne</span></label><textarea id="pf-concept" data-k="concept" rows="3" ${dis}>${esc(pv.concept || "")}</textarea></div>
        <div class="field"><label for="pf-notes">Uwagi wewnętrzne (post) <span class="npopt">opcjonalne</span></label><textarea id="pf-notes" data-k="notes" rows="2" ${dis}>${esc(pv.notes || "")}</textarea></div>
        ${ro ? "" : `<div class="btnrow">${pDirty && !pd.conflict ? `<button type="button" class="btn ghost small" data-act="post-draft-drop" data-id="${p.id}">Odrzuć zmiany posta</button>` : ""}<button class="btn small" type="submit">Zapisz post</button></div>`}
      </form>`);
    const s2 = sec(2, "Kanały i wersje", ro ? "" : `<button type="button" class="btn small" data-act="ver-add" data-id="${p.id}">Dodaj wersję</button>`,
      `<div class="vtabs">${tabs || `<p class="muted small">Brak wersji. Dodaj pierwszą.</p>`}</div><p class="muted small">Każdy kanał ma własną wersję: osobny tekst, format, termin i status. Wszystkie należą do tego posta.</p>`);
    let verSecs = ""; let right = "";
    if (v) {
      const cur = current(v); const ch = R().get("channels", cur.channelId);
      const dirty = !ro && isDirty(v);
      const assets = (cur.assetIds || []).map((id) => R().get("assets", id)).filter(Boolean);
      const warn = RL().warnings(cur).concat(RL().issues(cur).map((x) => "Uwaga: " + x));
      const fmts = npFormats(ch).includes(cur.format) ? npFormats(ch) : npFormats(ch).concat(cur.format);
      const lim = npLimit(ch); const n = (cur.text || "").length;
      const slots = ch && RL().hasRhythm(ch) && !ro ? RL().slotDays(ch.id, cur.format === "Stories").slice(0, 3) : [];
      const gapBox = slots.length ? `<div class="npgap"><span><b>${RL().byMin(ch, cur.format === "Stories") ? "Do minimum brakuje postów. Wolne dni:" : `Wolne miejsca w rytmie ${esc(ch.name)}:`}</b> ${slots.map((d) => `${D.DOW_FULL[D.dow(d)]} ${esc(D.fmtDay(d))}`).join(", ")}</span>${slots.map((d) => `<button type="button" class="btn small" data-act="ver-slot" data-id="${v.id}" data-date="${d}">Wybierz ${esc(D.DOW_FULL[D.dow(d)])} ${esc(D.fmtDay(d))}</button>`).join("")}</div>` : "";
      const tpl = R().get("gfxTemplates", v.templateId);
      const s3 = sec(3, `Treść: ${ch ? ch.name : ""}`, ro ? "" : `<button type="button" class="btn ghost small" data-act="ver-dup" data-id="${v.id}">Duplikuj wersję</button><button type="button" class="btn ghost small danger" data-act="ver-del" data-id="${v.id}">Usuń wersję</button>`,
        `${dirty ? draftNotice(vDraft(v), v, "ver-draft-keep", "ver-discard", v.id, "Wersja") : ""}
        ${warn.length ? `<div class="notice">${warn.map(esc).join("<br>")}</div>` : ""}
        <div class="field"><label for="v-channelId">Kanał wersji</label><select id="v-channelId" data-live ${dis}>${U.opt.channels().map(([id, nm]) => `<option value="${id}" ${id === cur.channelId ? "selected" : ""}>${esc(nm)}</option>`).join("")}</select></div>
        <div><p class="nplbl">Format publikacji w tym kanale</p><div class="nppills">${fmts.map((f) => pillBtn("ver-fmt", "format", f, f, cur.format === f).replace('data-fk="format"', `data-id="${v.id}"`)).join("")}</div><input type="hidden" id="v-format" data-live value="${esc(cur.format)}"><p class="muted small npmt">${esc(NP_FMT_HINT[cur.format] || "")}</p></div>
        <div class="field"><label class="nplabrow" for="v-text">Tekst posta <span class="npopt">do zaplanowania potrzebny tekst lub grafika</span><span class="npcount${lim && n > lim ? " over" : ""}" id="ed-count">${lim ? `${n.toLocaleString("pl-PL")} / ${lim.toLocaleString("pl-PL")}` : n}</span></label><textarea id="v-text" rows="8" data-live ${dis}>${esc(cur.text)}</textarea></div>
        <div class="field"><label for="v-cta">CTA <span class="npopt">opcjonalne</span></label><input id="v-cta" value="${esc(cur.cta)}" data-live ${dis}></div>
        <div class="nptwo"><div class="field"><label for="v-hashtags">Hasztagi <span class="npopt">opcjonalne</span></label><input id="v-hashtags" value="${esc(cur.hashtags)}" data-live ${dis}></div>
        <div class="field"><label for="v-link">Link w poście <span class="npopt">opcjonalne</span></label><input id="v-link" type="url" value="${esc(cur.link)}" placeholder="https://" data-live ${dis}></div></div>
        <div class="field"><label for="v-internalNotes">Uwagi wewnętrzne (wersja) <span class="npopt">opcjonalne</span></label><textarea id="v-internalNotes" rows="2" data-live ${dis}>${esc(cur.internalNotes)}</textarea></div>`);
      const s4 = sec(4, "Grafiki i pliki", "", `${tpl ? `<p class="gfxnote">Szablon grafiki: <b>${esc(tpl.name)}</b> (${esc(tpl.format)}) · <a href="#/brand/szablony">Bank szablonów</a>${tpl.link && /^https?:\/\//i.test(tpl.link) ? ` · <a href="${esc(tpl.link)}" target="_blank" rel="noopener noreferrer">Otwórz plik</a>` : ""}</p>` : ""}
        <div class="npdrop" id="ed-drop">${assets.length ? assets.map((a) => { const fc = RL().fileChecks(a, cur);
          return `<div class="npasset"><span class="npth">${U.thumb(a)}</span><span class="grow"><b>${esc(a.name)}</b><small class="muted">${esc([a.type, a.width ? `${a.width}×${a.height}` : "", a.ratio].filter(Boolean).join(", "))}</small>${fc.map((x) => `<small class="warntext">${esc(x)}</small>`).join("")}</span>${ro ? "" : `<button type="button" class="btn small ghost" data-act="ver-unlink" data-id="${a.id}">Usuń z wersji</button>`}</div>`; }).join("") : `<p class="muted">Brak materiałów w tej wersji. Przeciągnij tu plik albo użyj przycisków poniżej.</p>`}</div>
        ${ro ? "" : `<div class="btnrow"><label class="btn small primary">Wgraj z dysku<input type="file" multiple hidden accept="image/*,video/*,application/pdf" data-act-change="ver-upload" data-id="${v.id}"></label><button type="button" class="btn small" data-act="ver-pick" data-id="${v.id}">Wybierz z biblioteki</button></div>`}
        ${assets.length ? "" : U.gfxCheck(v.gfxReady, `data-act-change="ver-gfx" data-id="${v.id}" ${dis}`)}`);
      const s5 = sec(5, "Termin", "", `<div class="nptwo"><div class="field"><label for="v-date">Data publikacji <span class="npreq">wymagane</span></label><input id="v-date" type="date" value="${esc(cur.date)}" data-live ${dis}></div>
        <div class="field"><label for="v-time">Godzina <span class="npopt">opcjonalne</span></label><input id="v-time" type="time" value="${esc(cur.time || "")}" data-live ${dis}></div></div>${gapBox}`);
      verSecs = `<div id="verform" class="npcol" data-vid="${v.id}">${s3}${s4}${s5}</div>`;
      const dev = U.state.device;
      right = `<section class="card pvpanel"><div class="pvbar"><h2>Podgląd na żywo</h2><span class="muted small">${esc(ch ? CT.config.platforms[ch.platform].label : "")}</span><span class="grow"></span>
        <div class="segs"><button class="seg${dev === "mobile" ? " on" : ""}" data-act="pv-dev" data-dev="mobile">Telefon</button><button class="seg${dev === "desktop" ? " on" : ""}" data-act="pv-dev" data-dev="desktop">Komputer</button></div></div>
        <div id="livepv">${U.preview(cur, pv, ch, dev)}</div><p class="muted small">Podgląd poglądowy. Wygląd w aplikacji platformy może się różnić.</p></section>
        <section class="card"><div class="cardhead"><h2>Gotowość do publikacji</h2></div><div id="ed-checks">${edChecksHtml(pv, cur, v)}</div></section>`;
    } else {
      right = `<section class="card">${U.empty("Dodaj wersję kanałową, żeby zobaczyć podgląd i gotowość.")}</section>`;
    }
    const s6 = sec(6, "Kampania ADS", `<span class="npopt">opcjonalne</span>`, `<div><button type="button" class="pill big${adsOpen ? " on" : ""}" aria-pressed="${adsOpen}" data-act="post-ads" ${dis}>Ten post będzie promowany</button></div>
      ${adsOpen ? `<div><p class="nplbl">Powiąż z kampanią</p><div class="nppills">${camps.length ? camps.map((c) => pillBtn("post-set", "campaignId", c.id, c.name, pv.campaignId === c.id)).join("") : `<small class="muted">Brak kampanii. Dodaj ją w module Analityka.</small>`}</div></div>` : ""}
      <p class="muted small">To powiązanie służy porządkowi w planie i raportom. Aplikacja nie łączy się z Meta Ads i niczego w niej nie uruchamia. Zapis razem z postem (sekcja 1).</p>`);
    const bar = v && !ro ? `<div class="npbar">${isDirty(v) ? `<button type="button" class="btn ghost danger" data-act="ver-discard" data-id="${v.id}">Odrzuć zmiany wersji</button>` : ""}<span class="grow"></span><span class="muted small" id="ed-state">${isDirty(v) || pDirty ? "Niezapisane zmiany" : "Zapisane"}</span><button type="button" class="btn primary" data-act="card-save">Zapisz zmiany</button></div>` : "";
    const sub = [U.nameOf("brands", pv.brandId), pv.pillarId ? U.nameOf("pillars", pv.pillarId) : ""].filter(Boolean).join(", ");
    return `<div class="npback"><a href="#/studio/posty">← Karty postów</a><span class="grow"></span>${v ? U.badge(RL().displayStatus(v)) : ""}</div>
      ${U.head(p.title, `${esc(sub)}${sub ? ". " : ""}${vs.length} ${U.plural(vs.length, "wersja kanałowa", "wersje kanałowe", "wersji kanałowych")}.`)}
      <div class="npgrid"><div class="npcol">${s1}${s2}${verSecs}${s6}${v ? processBlock(v, current(v)) + commentsBlock(v) + historyBlock(v, p) : ""}</div><aside class="npside" aria-label="Podgląd i gotowość">${right}</aside></div>${bar}`;
  }

  CT.views["post"] = (r) => (r.parts[1] === "new" ? viewNew() : viewEdit(r));

  CT.afterRender["post-edit"] = (r) => {
    const pid = r.parts[1];
    const pf = document.getElementById("postform");
    if (pf) {
      pf.addEventListener("submit", (e) => {
        e.preventDefault();
        const d = pDraft(pid); if (d && d.conflict) { U.toast(CONFLICT_MSG); return; }
        const vals = U.readFields(pf, POST_FIELDS);
        if (!vals.title || !vals.brandId) { U.toast("Uzupełnij temat i markę."); return; }
        R().savePost(pid, vals); DR.del(pKey(pid)); U.toast("Zapisano post.");
      });
      /* Każda zmiana pól posta trafia do szkicu: przerysowanie widoku jej nie skasuje. */
      const keepPost = () => { const p = R().get("posts", pid); if (p && !ro()) putDraft(pKey(pid), p, U.readFields(pf, POST_FIELDS)); };
      pf.addEventListener("input", () => { keepPost(); edLive(); edState(); });
      pf.addEventListener("change", () => { keepPost(); edLive(); edState(); });
    }
    const vf = document.getElementById("verform"); if (!vf) return;
    const vid = vf.dataset.vid;
    vf.addEventListener("input", (e) => {
      if (!e.target.hasAttribute("data-live")) return;
      const v = R().get("versions", vid); if (!v) return;
      putVDraft(v, readVersionForm(v));
      edLive();
      edState();
    });
    vf.addEventListener("change", (e) => { if (e.target.hasAttribute("data-live") && e.target.tagName === "SELECT") CT.render(); });
    const drop = document.getElementById("ed-drop");
    if (drop && !ro()) {
      drop.addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); drop.classList.add("over"); } });
      drop.addEventListener("dragleave", () => drop.classList.remove("over"));
      drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer && e.dataTransfer.files.length) CT.actions["ver-upload"]({ files: e.dataTransfer.files, dataset: { id: vid } }); });
    }
    /* Wpisywany komentarz i odpowiedź też są szkicem. */
    const v0 = R().get("versions", vid);
    const cmText = document.getElementById("cm-text"); const cmTarget = document.getElementById("cm-target");
    if (v0 && cmText) cmText.addEventListener("input", () => putCDraft(v0, { text: cmText.value }));
    if (v0 && cmTarget) cmTarget.addEventListener("change", () => putCDraft(v0, { target: cmTarget.value }));
    const rp = document.getElementById("reply-text");
    if (v0 && rp) rp.addEventListener("input", () => putCDraft(v0, { replyText: rp.value }));
  };

  /* ---------- akcje ---------- */
  const curVid = () => { const f = document.getElementById("verform"); return f ? f.dataset.vid : null; };
  const vOf = (el) => R().get("versions", el.dataset.id);
  /* Odświeża szkic wartościami z formularza (jeśli formularz tej wersji jest na ekranie). */
  const syncDraft = (v) => { if (v && curVid() === v.id && !ro()) putVDraft(v, readVersionForm(v)); };
  const invalidMsg = () => (RL().approval() ? "akceptacja została unieważniona, wersja wróciła do akceptacji." : "wersja wróciła do przygotowania. Zaktualizuj ją w narzędziu platformy i oznacz jako zaplanowaną ponownie.");
  function saveIfDirty(v) {
    if (inConflict(v)) { U.toast(CONFLICT_MSG); return false; }
    if (!isDirty(v)) return true;
    const vals = vDraft(v).vals;
    if (!vals.date) { U.toast("Wybierz datę publikacji."); return false; }
    const res = R().saveVersion(v.id, vals); DR.del(vKey(v));
    if (res.invalidated) U.toast(`Zmieniono zatwierdzoną wersję: ${invalidMsg()}`);
    return true;
  }
  CT.actions["ver-save"] = (el) => {
    const v = vOf(el); if (!v) return;
    syncDraft(v);
    if (inConflict(v)) { U.toast(CONFLICT_MSG); return; }
    if (!isDirty(v)) { U.toast("Brak zmian do zapisania."); return; }
    const vals = vDraft(v).vals;
    if (!vals.date) { U.toast("Wybierz datę publikacji."); return; }
    const res = R().saveVersion(v.id, vals); DR.del(vKey(v));
    U.toast(res.invalidated ? `Zapisano. Zmieniono zatwierdzoną wersję: ${invalidMsg()}` : "Zapisano wersję.");
  };
  /* Pigułki w karcie: wartość trafia do ukrytego pola posta (szkic posta) i widok się przerysowuje. */
  CT.actions["post-set"] = (el) => {
    const pf = document.getElementById("postform"); if (!pf || ro()) return;
    const inp = pf.querySelector(`input[data-k="${el.dataset.fk}"]`); if (!inp) return;
    inp.value = inp.value === el.dataset.val ? "" : el.dataset.val;
    const p = R().get("posts", pf.dataset.pid); if (p) putDraft(pKey(p.id), p, U.readFields(pf, POST_FIELDS));
    CT.render();
  };
  CT.actions["post-ads"] = () => {
    const pf = document.getElementById("postform"); if (!pf || ro()) return;
    const inp = pf.querySelector('[data-k="campaignId"]'); const pid = pf.dataset.pid;
    if (inp && inp.value) { inp.value = ""; U.state.edAds = null; const p = R().get("posts", pid); if (p) putDraft(pKey(pid), p, U.readFields(pf, POST_FIELDS)); }
    else U.state.edAds = U.state.edAds === pid ? null : pid;
    CT.render();
  };
  CT.actions["ver-fmt"] = (el) => {
    const v = vOf(el); if (!v || ro()) return;
    const hid = document.getElementById("v-format"); if (hid) hid.value = el.dataset.val;
    putVDraft(v, readVersionForm(v)); CT.render();
  };
  CT.actions["ver-slot"] = (el) => {
    const v = vOf(el); if (!v || ro()) return;
    const d = document.getElementById("v-date"); if (d) d.value = el.dataset.date;
    putVDraft(v, readVersionForm(v)); CT.render();
  };
  /* „Zapisz zmiany” na dole karty: zapisuje szkic posta (jeśli jest) i szkic wersji. */
  CT.actions["card-save"] = () => {
    const pf = document.getElementById("postform"); const vf = document.getElementById("verform"); let saved = 0;
    if (pf) {
      const pid = pf.dataset.pid; const p = R().get("posts", pid); const d = pDraft(pid);
      if (d && d.conflict) { U.toast(CONFLICT_MSG); return; }
      if (p && d && differs(d.vals, p)) {
        if (!d.vals.title || !d.vals.brandId) { U.toast("Uzupełnij temat i markę."); return; }
        R().savePost(pid, d.vals); DR.del(pKey(pid)); saved++;
      }
    }
    if (vf) {
      const v = R().get("versions", vf.dataset.vid);
      if (v) { syncDraft(v); if (inConflict(v)) { U.toast(CONFLICT_MSG); return; }
        if (isDirty(v)) { const vals = vDraft(v).vals; if (!vals.date) { U.toast("Wybierz datę publikacji."); return; }
          const res = R().saveVersion(v.id, vals); DR.del(vKey(v)); saved++; if (res.invalidated) { U.toast(`Zapisano. Zmieniono zatwierdzoną wersję: ${invalidMsg()}`); return; } } }
    }
    U.toast(saved ? "Zapisano zmiany." : "Brak zmian do zapisania.");
    if (!saved) edState();
  };
  CT.actions["ver-discard"] = (el) => { const v = vOf(el); if (v) DR.del(vKey(v)); CT.render(); };
  CT.actions["ver-draft-keep"] = (el) => {
    const v = vOf(el); const d = v && vDraft(v); if (!d) return;
    DR.set(vKey(v), { ...d, conflict: false, base: v.updatedAt });
    U.toast("Zachowano szkic. Zapisanie go zastąpi aktualną wersję."); CT.render();
  };
  CT.actions["post-draft-keep"] = (el) => {
    const p = R().get("posts", el.dataset.id); const d = p && pDraft(p.id); if (!d) return;
    DR.set(pKey(p.id), { ...d, conflict: false, base: p.updatedAt });
    U.toast("Zachowano szkic. Zapisanie go zastąpi aktualne dane posta."); CT.render();
  };
  CT.actions["post-draft-drop"] = (el) => { DR.del(pKey(el.dataset.id)); CT.render(); };
  CT.actions["ver-stage"] = (el) => { const v = vOf(el); syncDraft(v); if (v && saveIfDirty(v)) R().setStatus(v.id, el.value, "Zmiana etapu pracy"); else CT.render(); };
  CT.actions["ver-send"] = (el) => {
    const v = vOf(el); if (!v) return;
    syncDraft(v);
    if (!saveIfDirty(v)) return;
    const fresh = R().get("versions", v.id);
    if ((!fresh.text || !fresh.text.trim()) && !RL().hasGfx(fresh)) { U.toast("Dodaj tekst lub grafikę przed wysłaniem do akceptacji."); return; }
    R().sendForApproval(v.id); U.toast("Wysłano do akceptacji.");
  };
  CT.actions["ver-approve"] = (el) => { R().approve(el.dataset.id); U.toast("Zatwierdzono."); };
  CT.actions["ver-changes"] = (el) => {
    U.openForm({ title: "Zgłoś poprawki", saveLabel: "Odeślij z uwagami", fields: [{ k: "note", label: "Co trzeba poprawić?", type: "textarea", req: true, wide: true, rows: 4 }],
      onSave: (vals) => { R().requestChanges(el.dataset.id, vals.note); U.toast("Odesłano z uwagami."); } });
  };
  CT.actions["ver-schedule"] = (el) => {
    const v = vOf(el); if (!v) return;
    syncDraft(v);
    if (!saveIfDirty(v)) return;
    const fresh = R().get("versions", v.id);
    if ((!fresh.text || !fresh.text.trim()) && !RL().hasGfx(fresh)) { U.toast("Dodaj tekst lub grafikę przed oznaczeniem jako zaplanowany."); return; }
    R().schedule(v.id); U.toast("Oznaczono jako zaplanowany.");
  };
  CT.actions["ver-scheduled"] = (el) => { syncDraft(vOf(el)); R().setStatus(el.dataset.id, "zaplanowany", "Oznaczono jako zaplanowany w narzędziu platformy"); U.toast("Oznaczono jako zaplanowany."); };
  /* „Grafika gotowa” zapisuje się od razu (jak szablon), szkic treści zostaje nietknięty. */
  CT.actions["ver-gfx"] = (el) => { const v = vOf(el); if (!v) return; syncDraft(v); R().setGfxReady(v.id, el.checked); refocus("ver-gfx"); };
  CT.actions["ver-publish"] = (el) => {
    const v = vOf(el); if (!v) return;
    syncDraft(v);
    if (isDirty(v)) { U.toast("Najpierw zapisz albo odrzuć zmiany w wersji."); return; }
    const open = () => U.openForm({ title: "Potwierdź publikację", saveLabel: "OPUBLIKOWANO", intro: `Kanał: ${esc(R().chName(v.channelId))}. Zapiszemy rzeczywisty czas potwierdzenia. Termin planowany pozostanie bez zmian.`,
      fields: [{ k: "url", label: "Link do opublikowanego posta (opcjonalnie)", type: "url", wide: true }],
      onSave: (vals) => { R().markPublished(v.id, vals.url); U.toast("Oznaczono jako opublikowany. Wersja trafiła do archiwum."); } });
    if (!["zatwierdzony", "zaplanowany"].includes(v.status)) U.confirm("Ta wersja nie jest zatwierdzona. Czy na pewno oznaczyć ją jako opublikowaną?", "Tak, przejdź dalej", open);
    else open();
  };
  CT.actions["ver-link"] = (el) => {
    const v = vOf(el);
    U.openForm({ title: "Link do publikacji", fields: [{ k: "url", label: "Adres posta", type: "url", req: true, wide: true }], values: { url: v.publishedUrl },
      onSave: (vals) => { R().setPublishedUrl(v.id, vals.url); U.toast("Zapisano link."); } });
  };
  CT.actions["ver-cancel"] = (el) => { syncDraft(vOf(el)); U.confirm("Anulować publikację tej wersji?", "Anuluj publikację", () => { R().setStatus(el.dataset.id, "anulowany", "Anulowano publikację", "anulowano"); U.toast("Anulowano."); }, true); };
  CT.actions["ver-restore"] = (el) => { R().setStatus(el.dataset.id, "szkic", "Przywrócono jako szkic"); };
  CT.actions["ver-add"] = (el) => {
    syncDraft(R().get("versions", curVid()));
    const used = R().list("versions", (v) => v.postId === el.dataset.id).map((v) => v.channelId);
    const opts = U.opt.channels(true).filter(([id]) => !used.includes(id));
    if (!opts.length) { U.toast("Post ma już wersje dla wszystkich aktywnych kanałów."); return; }
    U.openForm({ title: "Dodaj wersję kanałową", saveLabel: "Dodaj wersję", fields: [
      { k: "channelId", label: "Kanał", type: "select", options: opts, req: true }, { k: "date", label: "Data publikacji", type: "date", req: true },
      { k: "time", label: "Godzina", type: "time" }, { k: "format", label: "Format", type: "select", options: CT.config.postFormats.map((f) => [f, f]), req: true }],
      values: { date: D.today(), format: "Post" },
      onSave: (vals) => { const v = R().addVersion(el.dataset.id, { ...vals, time: vals.time || undefined }); CT.go(`post/${el.dataset.id}?v=${v.id}`); } });
  };
  CT.actions["ver-dup"] = (el) => {
    const v = vOf(el); syncDraft(v);
    U.openForm({ title: "Duplikuj wersję", intro: "Nowa wersja dostanie kopię zapisanej treści i materiałów. Niezapisane zmiany zostają w szkicu tej wersji. Dalsze zmiany w jednej wersji nie zmienią drugiej.", saveLabel: "Duplikuj",
      fields: [{ k: "channelId", label: "Kanał nowej wersji", type: "select", options: U.opt.channels(true), req: true }],
      onSave: (vals) => { const nv = R().duplicateVersion(v.id, vals.channelId); CT.go(`post/${v.postId}?v=${nv.id}`); } });
  };
  CT.actions["ver-del"] = (el) => { const v = vOf(el); U.confirm("Usunąć tę wersję kanałową razem z komentarzami? Post i inne wersje zostaną.", "Usuń wersję", () => { R().deleteVersion(v.id); DR.del(vKey(v)); DR.del(cKey(v)); CT.go(`post/${v.postId}`); }, true); };
  CT.actions["post-del"] = (el) => U.confirm("Usunąć cały post ze wszystkimi wersjami i komentarzami?", "Usuń post", () => { R().deletePost(el.dataset.id); DR.clear(`post/${el.dataset.id}/`); CT.go("studio/posty"); U.toast("Usunięto post."); }, true);
  CT.actions["ver-unlink"] = (el) => {
    const v = R().get("versions", curVid()); if (!v) return;
    const vals = readVersionForm(v); vals.assetIds = vals.assetIds.filter((x) => x !== el.dataset.id);
    putVDraft(v, vals); CT.render();
  };
  CT.actions["ver-pick"] = (el) => {
    const v = vOf(el); syncDraft(v); const vals = readVersionForm(v);
    const all = R().list("assets").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    U.dialog(`<h2>Dodaj z biblioteki</h2>${all.length ? `<div class="pickgrid">${all.map((a) => `<label class="pick"><input type="checkbox" value="${a.id}" ${vals.assetIds.includes(a.id) ? "checked" : ""}><span class="pickth">${U.thumb(a)}</span><small>${esc(a.name)}</small></label>`).join("")}</div>` : U.empty("Biblioteka jest pusta. Wgraj plik w wersji albo w Bibliotece materiałów.")}
      <div class="dfoot"><span class="grow"></span><button class="btn ghost" data-act="dlg-close">Anuluj</button><button class="btn primary" data-act="pick-ok" data-id="${v.id}">Dodaj zaznaczone</button></div>`, { wide: true });
  };
  CT.actions["pick-ok"] = (el) => {
    const v = vOf(el); const vals = readVersionForm(v);
    const ids = [...document.querySelectorAll("#dlg .pick input:checked")].map((i) => i.value);
    vals.assetIds = Array.from(new Set(vals.assetIds.filter((x) => ids.includes(x)).concat(ids)));
    putVDraft(v, vals); U.closeDialog(); CT.render();
  };
  CT.actions["ver-upload"] = async (el) => {
    const v = vOf(el); syncDraft(v); const vals = readVersionForm(v); const ch = R().get("channels", vals.channelId);
    const created = await U.uploadFiles(el.files, { brandId: ch ? ch.brandId : "", channelId: vals.channelId });
    const fresh = R().get("versions", v.id); if (!fresh) return;
    const now = readVersionForm(fresh); now.assetIds = now.assetIds.concat(created.map((a) => a.id));
    putVDraft(fresh, now); CT.render();
  };
  CT.actions["pv-dev"] = (el) => { U.state.device = el.dataset.dev; syncDraft(R().get("versions", curVid())); CT.render(); };
  CT.actions["cm-add"] = (el) => {
    const t = document.getElementById("cm-text").value.trim(); if (!t) { U.toast("Wpisz treść komentarza."); return; }
    const v = vOf(el); syncDraft(v);
    R().addComment(el.dataset.id, { text: t, target: document.getElementById("cm-target").value });
    putCDraft(v, { text: "", target: "tresc" });
    CT.render();
  };
  CT.actions["cm-reply"] = (el) => {
    const v = R().get("versions", curVid()); if (!v) return;
    syncDraft(v);
    const cd = cDraft(v);
    putCDraft(v, cd.replyTo === el.dataset.id ? { replyTo: null, replyText: "" } : { replyTo: el.dataset.id, replyText: cd.replyTo === el.dataset.id ? cd.replyText : "" });
    CT.render();
  };
  CT.actions["cm-reply-send"] = (el) => {
    const t = (document.getElementById("reply-text") || {}).value; if (!t || !t.trim()) { U.toast("Wpisz odpowiedź."); return; }
    const v = R().get("versions", el.dataset.v); syncDraft(v);
    R().addComment(el.dataset.v, { text: t.trim(), parentId: el.dataset.id });
    if (v) putCDraft(v, { replyTo: null, replyText: "" });
    CT.render();
  };
  CT.actions["cm-resolve"] = (el) => { syncDraft(R().get("versions", curVid())); R().resolveComment(el.dataset.id, el.dataset.val === "1"); };
})();
