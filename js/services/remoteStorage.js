/* Zdalne przechowywanie danych: Supabase (Etap 2, jedno konto).
   Włącza się tylko wtedy, gdy CT_BOOT.backend jest ustawione (plik js/env.local.js). Bez tego aplikacja działa lokalnie.
   Model: dane ładują się z bazy raz przy starcie do pamięci (odczyty w widokach zostają synchroniczne),
   a każdy zapis wysyła do bazy tylko zmienione rekordy (porównanie z ostatnim stanem znanym bazie).
   Schemat: docs/supabase/schema.sql. Tabela records(collection, id, data jsonb). Ustawienia i meta to kolekcja "_app". */
CT.remote = (() => {
  const cfg = () => (window.CT_BOOT || {}).backend || null;
  const enabled = () => { const c = cfg(); return !!(c && c.type === "supabase" && c.url && c.anonKey); };
  const APP = "_app";
  const PAGE = 1000;
  const CHUNK = 200;
  const VENDOR = "js/vendor/supabase.js";

  let client = null;
  let userEmail = "";
  let posMap = new Map();        /* "kolekcja/id" -> pos (kolejność wstawienia) */
  let nextPos = 1;
  let snapshot = new Map();      /* "kolekcja/id" -> JSON rekordu, który baza już ma albo dostała w kolejce */
  let upserts = new Map();       /* "kolekcja/id" -> {collection,id,data}, czeka na wysłanie */
  let deletes = new Map();       /* "kolekcja/id" -> {collection,id}, czeka na usunięcie */
  let flushing = false;
  let timer = null;
  let retryTimer = null;
  let status = "idle";           /* idle | saving | ok | error */
  let lastError = "";
  const subs = new Set();

  const key = (c, id) => `${c}/${id}`;
  const setStatus = (s, err) => { status = s; lastError = err || ""; subs.forEach((f) => { try { f(s, lastError); } catch (e) { console.error(e); } }); paintBadge(); };
  const pending = () => upserts.size + deletes.size;

  /* ---------- skrypt biblioteki i klient ---------- */
  function loadVendor() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = VENDOR; s.onload = () => resolve(); s.onerror = () => reject(new Error("Nie udało się wczytać biblioteki Supabase (js/vendor/supabase.js)."));
      document.head.appendChild(s);
    });
  }
  async function makeClient() {
    if (client) return client;
    await loadVendor();
    const c = cfg();
    client = window.supabase.createClient(c.url, c.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    return client;
  }
  /* Do testów: podmienia klienta atrapą. Nie używać w aplikacji. */
  const useClient = (c) => { client = c; };

  /* ---------- ekran logowania ---------- */
  function gate() { return document.getElementById("authgate"); }
  function showGate(msg) {
    return new Promise((resolve) => {
      let g = gate();
      if (!g) {
        g = document.createElement("div"); g.id = "authgate"; g.className = "authgate";
        g.innerHTML = `<form class="authbox card" id="authform" autocomplete="on">
          <h1>Centrum Digital Marketing</h1>
          <p class="muted small">Schedpol · planowanie i publikacja treści</p>
          <p>Zaloguj się, aby wejść do panelu.</p>
          <div class="field"><label for="auth-email">E-mail</label><input id="auth-email" type="email" autocomplete="username" required></div>
          <div class="field"><label for="auth-pass">Hasło</label><input id="auth-pass" type="password" autocomplete="current-password" required></div>
          <label class="authshow"><input type="checkbox" id="auth-show"> Pokaż hasło</label>
          <p class="autherr" id="auth-err" role="alert" hidden></p>
          <button class="btn primary" type="submit" id="auth-btn">Zaloguj się</button>
          <p class="muted small">Dostęp tylko dla osób z kontem. Nie ma rejestracji.<br>Nie pamiętasz hasła? Poproś administratora o jego zmianę.</p></form>`;
        document.body.appendChild(g);
      }
      const err = g.querySelector("#auth-err"); const btn = g.querySelector("#auth-btn");
      const say = (t) => { err.textContent = t || ""; err.hidden = !t; };
      say(msg);
      g.querySelector("#authform").onsubmit = async (e) => {
        e.preventDefault(); say(""); btn.disabled = true; btn.textContent = "Loguję…";
        let error = null;
        try { ({ error } = await client.auth.signInWithPassword({ email: g.querySelector("#auth-email").value.trim(), password: g.querySelector("#auth-pass").value })); }
        catch (ex) { error = { message: ex && ex.message ? ex.message : String(ex) }; }
        btn.disabled = false; btn.textContent = "Zaloguj się";
        if (error) {
          console.error("Logowanie do Supabase nie powiodło się", error); /* szczegóły techniczne tylko w konsoli (F12) */
          const offline = navigator.onLine === false || /fetch|network|failed to/i.test(error.message || "") && !error.status;
          say(offline ? "Brak połączenia z internetem. Spróbuj ponownie." : "Nie udało się zalogować. Sprawdź e-mail i hasło.");
          return;
        }
        g.remove(); resolve();
      };
      g.querySelector("#auth-show").onchange = (e) => { g.querySelector("#auth-pass").type = e.target.checked ? "text" : "password"; };
      setTimeout(() => { const i = g.querySelector("#auth-email"); if (i) i.focus(); }, 0);
    });
  }

  /* ---------- odczyt wszystkiego z bazy ---------- */
  async function fetchAll() {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from("records").select("collection,id,data,pos").order("pos").order("collection").order("id").range(from, from + PAGE - 1);
      if (error) throw new Error("Odczyt z Supabase nie powiódł się: " + error.message);
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    return rows;
  }
  function ingest(rows) {
    snapshot = new Map(); upserts = new Map(); deletes = new Map(); posMap = new Map(); nextPos = 1;
    rows.forEach((r) => {
      const k = key(r.collection, r.id);
      snapshot.set(k, JSON.stringify(r.data)); posMap.set(k, Number(r.pos) || 0);
      nextPos = Math.max(nextPos, (Number(r.pos) || 0) + 1);
    });
  }
  /* Bieżący stan znany bazie, w kolejności wstawienia. Null, gdy baza jest pusta. */
  function current() {
    const db = {};
    [...snapshot.entries()].sort((a, b) => (posMap.get(a[0]) || 0) - (posMap.get(b[0]) || 0)).forEach(([k, json]) => {
      const i = k.indexOf("/"); const c = k.slice(0, i); const id = k.slice(i + 1); const d = JSON.parse(json);
      if (c === APP) db[id] = d; else (db[c] = db[c] || []).push(d);
    });
    return snapshot.size ? db : null;
  }

  /* ---------- start: biblioteka, sesja, logowanie, dane ---------- */
  async function boot() {
    await makeClient();
    let { data } = await client.auth.getSession();
    if (!data || !data.session) { await showGate(); ({ data } = await client.auth.getSession()); }
    userEmail = (data && data.session && data.session.user && data.session.user.email) || "";
    userId = (data && data.session && data.session.user && data.session.user.id) || "";
    client.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") location.reload(); });
    ingest(await fetchAll());
    setStatus("ok");
  }

  /* ---------- zapis różnicowy ---------- */
  function* records(db) {
    for (const k of Object.keys(db)) {
      if (k === "meta" || k === "settings") { yield [APP, k, db[k]]; continue; }
      if (!Array.isArray(db[k])) continue;
      for (const o of db[k]) if (o && o.id) yield [k, o.id, o];
    }
  }
  function diff(db) {
    const seen = new Set();
    for (const [c, id, data] of records(db)) {
      const k = key(c, id); seen.add(k);
      const json = JSON.stringify(data);
      if (snapshot.get(k) === json) continue;
      snapshot.set(k, json); deletes.delete(k);
      if (!posMap.has(k)) posMap.set(k, nextPos++);
      upserts.set(k, { collection: c, id, data, pos: posMap.get(k) });
    }
    for (const k of [...snapshot.keys()]) {
      if (seen.has(k)) continue;
      snapshot.delete(k); posMap.delete(k);
      if (upserts.delete(k)) { /* nigdy nie dotarł do bazy: nie ma czego usuwać */ }
      const i = k.indexOf("/"); deletes.set(k, { collection: k.slice(0, i), id: k.slice(i + 1) });
    }
  }
  function save(db) {
    diff(db);
    if (pending()) { setStatus("saving"); schedule(300); }
    return true;
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(flush, ms); }

  async function flush() {
    if (flushing) return;
    flushing = true;
    try {
      while (pending()) {
        const ups = [...upserts.entries()].slice(0, CHUNK);
        if (ups.length) {
          const { error } = await client.from("records").upsert(ups.map(([, r]) => r), { onConflict: "collection,id" });
          if (error) throw new Error(error.message);
          /* usuwamy z kolejki tylko te wpisy, które w międzyczasie nie zostały zmienione ponownie */
          ups.forEach(([k, r]) => { if (upserts.get(k) === r) upserts.delete(k); });
          continue;
        }
        const byColl = new Map();
        [...deletes.values()].slice(0, CHUNK).forEach((d) => { (byColl.get(d.collection) || byColl.set(d.collection, []).get(d.collection)).push(d.id); });
        for (const [c, ids] of byColl) {
          const { error } = await client.from("records").delete().eq("collection", c).in("id", ids);
          if (error) throw new Error(error.message);
          ids.forEach((id) => deletes.delete(key(c, id)));
        }
      }
      setStatus("ok");
    } catch (e) {
      console.error("Zapis do Supabase nie powiódł się", e);
      setStatus("error", e.message);
      clearTimeout(retryTimer); retryTimer = setTimeout(() => { if (pending()) flush(); }, 15000);
    } finally {
      flushing = false;
      if (pending() && status !== "error") schedule(300);
    }
  }
  /* Natychmiastowa próba wysyłki (np. po powrocie internetu). Zwraca, gdy kolejka jest pusta albo wystąpił błąd. */
  const flushNow = () => { clearTimeout(timer); return flush(); };
  window.addEventListener("online", () => { if (enabled() && pending()) flushNow(); });

  async function signOut() {
    if (pending()) await flushNow();
    if (pending()) throw new Error("Nie wszystkie zmiany zostały zapisane. Spróbuj ponownie, gdy wróci połączenie.");
    await client.auth.signOut();
  }

  /* ---------- pliki w Supabase Storage (krok 2) ---------- */
  const BUCKET = "files";
  let userId = "";
  const sUrls = new Map();       /* klucz -> {url, exp} (adresy podpisane, ważne godzinę) */
  const path = (k) => `${userId}/${k}`;
  const remoteFiles = {
    available: () => Promise.resolve(true),
    async put(k, blob) {
      const { error } = await client.storage.from(BUCKET).upload(path(k), blob, { upsert: true, contentType: blob.type || "application/octet-stream" });
      if (error) throw new Error(error.message);
      sUrls.delete(k); return k;
    },
    async get(k) {
      const { data, error } = await client.storage.from(BUCKET).download(path(k));
      if (error) return null;
      return data;
    },
    async del(k) {
      sUrls.delete(k);
      const { error } = await client.storage.from(BUCKET).remove([path(k)]);
      if (error) throw new Error(error.message);
    },
    async url(k) {
      const c = sUrls.get(k); if (c && c.exp > Date.now()) return c.url;
      const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path(k), 3600);
      if (error || !data) return null;
      sUrls.set(k, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 }); return data.signedUrl;
    },
    async count() {
      const { data, error } = await client.storage.from(BUCKET).list(userId, { limit: 1000 });
      return error ? 0 : data.length;
    },
  };
  if (enabled()) { CT.filesLocal = CT.files; CT.files = remoteFiles; }

  /* ---------- jednorazowe przeniesienie danych i plików z tej przeglądarki ---------- */
  function localSummary() {
    try {
      const raw = localStorage.getItem(CT.config.storageKey); if (!raw) return null;
      const o = JSON.parse(raw); if (!o || !o.meta || !Array.isArray(o.posts)) return null;
      return { posts: o.posts.length, versions: (o.versions || []).length, assets: (o.assets || []).filter((a) => a.blobKey).length };
    } catch (e) { return null; }
  }
  /* Najpierw wysyła pliki do Storage, a dopiero gdy wszystkie przejdą, podmienia dane w Supabase kopią z tej przeglądarki. */
  async function migrateLocal(onProgress) {
    const raw = localStorage.getItem(CT.config.storageKey);
    if (!raw) throw new Error("W tej przeglądarce nie ma lokalnych danych aplikacji.");
    const obj = JSON.parse(raw);
    if (!obj || !obj.meta || !Array.isArray(obj.posts)) throw new Error("Lokalne dane mają nieznany format.");
    const assets = (obj.assets || []).filter((a) => a.blobKey);
    const rep = { assets: assets.length, uploaded: 0, missing: [], failed: [], imported: false };
    for (let i = 0; i < assets.length; i++) {
      const a = assets[i]; if (onProgress) onProgress(i + 1, assets.length, a.name);
      let blob = null; try { blob = await CT.filesLocal.get(a.blobKey); } catch (e) { blob = null; }
      if (!blob) { rep.missing.push(a.name); continue; }
      try { await remoteFiles.put(a.blobKey, blob); rep.uploaded++; } catch (e) { rep.failed.push(`${a.name}: ${e.message}`); }
    }
    if (rep.failed.length) return rep;
    CT.repo.importJSON(obj); rep.imported = true;
    return rep;
  }

  /* ---------- wskaźnik zapisu ---------- */
  function paintBadge() {
    if (!enabled()) return;
    let b = document.getElementById("syncbadge");
    if (!b) { b = document.createElement("div"); b.id = "syncbadge"; b.className = "syncbadge"; b.setAttribute("role", "status");
      const acct = document.querySelector("#topbar .acct"); /* w górnym pasku, przed menu konta; przy braku paska (np. ekran logowania) na dole */
      if (acct) acct.parentNode.insertBefore(b, acct); else document.body.appendChild(b); }
    const txt = status === "saving" ? "Zapisuję w Supabase…" : status === "error" ? `Błąd zapisu, ponawiam (${pending()}). ${lastError}` : "Zapisano w Supabase";
    b.textContent = txt; b.title = txt; b.className = `syncbadge ${status}`;
  }

  return { enabled, boot, current, save, localSummary, migrateLocal, flushNow, pending, onStatus: (f) => { subs.add(f); return () => subs.delete(f); },
    status: () => ({ status, lastError, pending: pending() }), email: () => userEmail, signOut, useClient };
})();
