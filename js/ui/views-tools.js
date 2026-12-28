/* Skróty i checklisty (skroty/lista), pasek rozpoczętej checklisty na Moim dniu (U.runStrip) i Ustawienia > Zakładki.
   Skrót (kolekcja shortcuts): kind "link" otwiera stronę w nowej karcie, kind "path" kopiuje ścieżkę, bo przeglądarka nie otworzy folderu z dysku.
   Checklista (kolekcja checklists): steps to szablon, run to rozpoczęte użycie { startedAt, done: [id kroków] } albo null. */
(() => {
  const U = CT.ui; const D = CT.dates; const R = () => CT.repo; const esc = U.esc;
  const svg = (p, cls = "") => `<svg${cls ? ` class="${cls}"` : ""} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = { link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.3 1.3"/><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.3-1.3"/>',
    path: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>', edit: '<path d="M5 19l1-4L16.5 4.5l3 3L9 18z"/><path d="M14.5 6.5l3 3"/>' };
  const steps = (n) => `${n} ${U.plural(n, "krok", "kroki", "kroków")}`;
  const host = (a) => { try { return new URL(a).hostname.replace(/^www\./, ""); } catch (e) { return a; } };

  /* ---------- skróty ---------- */
  const BASIC = [["Canva", "https://www.canva.com/", "Grafiki i szablony"], ["Meta Business Suite", "https://business.facebook.com/", "Planowanie postów, wyniki"], ["MailerLite", "https://dashboard.mailerlite.com/", "Wysyłka newslettera"], ["LinkedIn", "https://www.linkedin.com/", "Publikacja i statystyki"]];
  const FIELDS = [
    { k: "name", label: "Nazwa", req: true, ph: "np. Canva" },
    { k: "kind", label: "Rodzaj", type: "select", req: true, options: () => [["link", "Strona internetowa"], ["path", "Folder albo plik na dysku"]] },
    { k: "address", label: "Adres albo ścieżka", req: true, wide: true, ph: "https://…", hint: "Folderu z dysku przeglądarka nie otworzy, dlatego taki skrót kopiuje ścieżkę. Nie wpisuj tu haseł." },
    { k: "note", label: "Opis", wide: true, ph: "Do czego służy (opcjonalnie)" } ];
  const form = (s) => U.openForm({ title: s ? "Zmień skrót" : "Nowy skrót", fields: FIELDS, values: s || { kind: "link" },
    onSave: (v) => { const r = R().saveShortcut(s ? s.id : null, v); if (!r.ok) { U.toast(r.error); return false; } U.toast(s ? "Zapisano skrót." : "Dodano skrót."); },
    onDelete: s ? () => { R().deleteShortcut(s.id); U.toast("Usunięto skrót."); } : null });
  CT.actions["sc-new"] = () => form();
  CT.actions["sc-edit"] = (el) => form(R().get("shortcuts", el.dataset.id));
  CT.actions["sc-basic"] = () => { BASIC.forEach(([name, address, note]) => R().saveShortcut(null, { name, kind: "link", address, note })); U.toast("Dodano cztery skróty. Każdy możesz zmienić albo usunąć."); };
  CT.actions["sc-copy"] = async (el) => {
    const s = R().get("shortcuts", el.dataset.id); if (!s) return;
    try { await navigator.clipboard.writeText(s.address); U.toast("Skopiowano ścieżkę. Wklej ją w Eksploratorze plików."); }
    catch (e) { U.dialog(`<h2>${esc(s.name)}</h2><p>Skopiuj ścieżkę i wklej ją w Eksploratorze plików.</p><textarea class="copybox" rows="3" readonly>${esc(s.address)}</textarea>`); }
  };
  /* wejście do skrótu: strona otwiera się w nowej karcie, ścieżka się kopiuje */
  const goTo = (s, cls, inner, label = "") => (s.kind === "path" ? `<button class="${cls}" data-act="sc-copy" data-id="${s.id}"${label}>${inner}</button>` : `<a class="${cls}" href="${esc(s.address)}" target="_blank" rel="noopener noreferrer"${label}>${inner}</a>`);
  U.openShortcut = (s) => { if (s.kind === "path") CT.actions["sc-copy"]({ dataset: { id: s.id } }); else window.open(s.address, "_blank", "noopener,noreferrer"); };
  const tile = (s) => `<div class="psc">${goTo(s, "pmain", `<span class="pl">${svg(IC[s.kind] || IC.link)}</span><span class="pt"><b>${esc(s.name)}</b><small>${esc(s.note || (s.kind === "path" ? "Kopiuje ścieżkę" : host(s.address)))}</small></span>`)}<button class="icon pedit" data-act="sc-edit" data-id="${s.id}" aria-label="Zmień skrót: ${esc(s.name)}" title="Zmień skrót">${svg(IC.edit)}</button></div>`;

  /* ---------- checklisty ---------- */
  const EXAMPLES = [
    ["Newsletter BOK", ["Temat i produkty ustalone", "Teksty napisane", "Grafika przygotowana", "Linki sprawdzone", "Wiadomość testowa do siebie", "Plik przekazany do BOK", "Data wysyłki wpisana w Planie wysyłek"]],
    ["Raport miesięczny", ["Eksport CSV z Meta", "Wczytanie wyników w Ustawieniach", "Wyniki LinkedIn wpisane", "Trzy wnioski i jedna decyzja", "Raport wysłany"]],
    ["Kampania reklamowa", ["Cel i budżet potwierdzone", "Grupa odbiorców", "Grafiki w dwóch formatach", "Link z oznaczeniem kampanii", "Kampania włączona", "Kontrola po dwóch dniach"]],
    ["Nowy produkt w sklepie", ["Opisy i dane techniczne", "Zdjęcia produktu", "Post zapowiadający w Harmonogramie", "Wzmianka w newsletterze"]] ];
  const doneN = (l) => (l.run ? l.steps.filter((s) => l.run.done.includes(s.id)).length : 0);
  const day = (iso) => D.fmtNear(D.dayOf(iso));
  const lastTxt = (l) => (l.lastDoneAt ? `Ostatnio ${day(l.lastDoneAt)}` : "Jeszcze nieużywana");
  const sorted = () => R().list("checklists").sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
  const current = (all) => all.find((l) => l.id === U.state.clSel) || all.find((l) => l.run) || all[0];

  /* Edytor kroków: wiersze w oknie, wklejenie kilku linii tworzy kilka kroków. */
  function editor(l) {
    const scs = R().list("shortcuts");
    const rowHtml = (s) => `<li class="ckrow" data-sid="${esc(s.id || "")}"><input class="cks" value="${esc(s.title || "")}" placeholder="Treść kroku" aria-label="Treść kroku" maxlength="200">
      ${scs.length || s.shortcutId ? `<select class="cksc" aria-label="Skrót przy kroku"><option value="">Bez skrótu</option>${scs.map((x) => `<option value="${x.id}"${x.id === s.shortcutId ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` : ""}
      <span class="ckb"><button type="button" class="icon" data-ck="up" aria-label="Przenieś krok wyżej">↑</button><button type="button" class="icon" data-ck="down" aria-label="Przenieś krok niżej">↓</button><button type="button" class="icon" data-ck="del" aria-label="Usuń krok">×</button></span></li>`;
    U.dialog(`<form class="dform" novalidate><h2>${l ? "Zmień checklistę" : "Nowa checklista"}</h2>
      <div class="field wide"><label for="ckname">Nazwa</label><input id="ckname" value="${esc(l ? l.name : "")}" placeholder="np. Newsletter BOK" maxlength="120"></div>
      ${l ? "" : `<div class="ckex"><small>Wypełnij przykładem:</small>${EXAMPLES.map((e, i) => `<button type="button" class="btn small" data-ck="ex" data-i="${i}">${esc(e[0])}</button>`).join("")}</div>`}
      <h4 class="fsec">Kroki</h4><ol class="ckrows">${(l ? l.steps : [{}, {}, {}]).map(rowHtml).join("")}</ol><button type="button" class="btn small" data-ck="add">Dodaj krok</button>
      ${l && l.run ? `<p class="muted small">Ta checklista jest w toku. Odhaczone kroki zostaną odhaczone.</p>` : ""}
      <div class="dfoot">${l ? `<button type="button" class="btn ghost danger" data-ck="remove">Usuń</button>` : ""}<span class="grow"></span><button type="button" class="btn ghost" data-act="dlg-close">Anuluj</button><button type="submit" class="btn primary">Zapisz</button></div></form>`, { wide: true });
    const f = document.querySelector("#dlg form"); const ol = f.querySelector(".ckrows"); const nameEl = f.querySelector("#ckname");
    const add = (s = {}, after = null) => { const t = document.createElement("template"); t.innerHTML = rowHtml(s); const li = t.content.firstElementChild; if (after) after.after(li); else ol.append(li); return li; };
    f.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ck]"); if (!b) return; const li = b.closest("li"); const k = b.dataset.ck;
      if (k === "add") add().querySelector(".cks").focus();
      else if (k === "del") { const near = li.nextElementSibling || li.previousElementSibling; li.remove(); (near ? near.querySelector(".cks") : f.querySelector('[data-ck="add"]')).focus(); }
      else if (k === "up" && li.previousElementSibling) { li.previousElementSibling.before(li); b.focus(); }
      else if (k === "down" && li.nextElementSibling) { li.nextElementSibling.after(li); b.focus(); }
      else if (k === "ex") {
        if ([...ol.querySelectorAll(".cks")].some((i) => i.value.trim()) && !b.dataset.armed) { b.dataset.armed = "1"; U.toast("Przykład zastąpi wpisane kroki. Kliknij ponownie, aby potwierdzić."); return; }
        delete b.dataset.armed; const [n, st] = EXAMPLES[Number(b.dataset.i)]; nameEl.value = n; ol.innerHTML = ""; st.forEach((title) => add({ title }));
      } else if (k === "remove") {
        if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Kliknij ponownie, aby usunąć"; b.classList.add("armed"); return; }
        R().deleteChecklist(l.id); U.closeDialog(); U.toast("Usunięto checklistę.");
      }
    });
    f.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.classList.contains("cks")) { e.preventDefault(); add({}, e.target.closest("li")).querySelector(".cks").focus(); } });
    f.addEventListener("paste", (e) => {
      if (!e.target.classList.contains("cks")) return; const lines = e.clipboardData.getData("text").split(/\r?\n/).map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean); if (lines.length < 2) return;
      e.preventDefault(); let li = e.target.closest("li"); e.target.value = (e.target.value.trim() ? e.target.value.trim() + " " : "") + lines[0]; lines.slice(1).forEach((title) => { li = add({ title }, li); });
    });
    f.addEventListener("submit", (e) => {
      e.preventDefault(); const st = [...ol.children].map((li) => ({ id: li.dataset.sid, title: li.querySelector(".cks").value, shortcutId: (li.querySelector(".cksc") || {}).value || null }));
      const r = R().saveChecklist(l ? l.id : null, { name: nameEl.value, steps: st }); if (!r.ok) { U.toast(r.error); (nameEl.value.trim() ? ol.querySelector(".cks") || nameEl : nameEl).focus(); return; }
      U.state.clSel = r.item.id; U.closeDialog(); CT.render(); U.toast(l ? "Zapisano checklistę." : "Dodano checklistę.");
    });
  }
  CT.actions["cl-new"] = () => editor();
  CT.actions["cl-edit"] = (el) => editor(R().get("checklists", el.dataset.id));
  CT.actions["cl-pick"] = (el) => { U.state.clSel = el.dataset.id; CT.render(); const b = document.querySelector(`.pli[data-id="${el.dataset.id}"]`); if (b) b.focus(); };
  CT.actions["cl-open"] = (el) => { U.state.clSel = el.dataset.id; CT.go("skroty/lista"); };
  CT.actions["cl-start"] = (el) => { R().startChecklist(el.dataset.id); const b = document.querySelector(".pdet input"); if (b) b.focus(); };
  CT.actions["cl-step"] = (el) => { const id = el.dataset.id, sid = el.dataset.step; R().toggleStep(id, sid, el.checked); const b = document.querySelector(`.pdet input[data-step="${sid}"]`); if (b) b.focus(); };
  CT.actions["cl-finish"] = (el) => { const r = R().finishChecklist(el.dataset.id); U.toast(r.ok ? "Checklista zakończona. Następnym razem zaczniesz ją od nowa." : `Do odhaczenia: ${steps(r.left)}.`); };
  CT.actions["cl-drop"] = (el) => { const id = el.dataset.id; const run = R().dropChecklist(id); if (run) U.toast("Przerwano. Kroki zostają na następny raz.", { label: "Cofnij", fn: () => { if (!R().restoreRun(id, run)) U.toast("Checklista jest już rozpoczęta od nowa."); } }); };

  function detail(l, i) {
    const n = doneN(l);
    return `<section class="card pdet" style="order:${i * 2 + 1}" aria-label="${esc(l.name)}"><div class="cardhead"><h2>${esc(l.name)}</h2><button class="btn small" data-act="cl-edit" data-id="${l.id}">Zmień kroki</button></div>
      <ol>${l.steps.map((s, k) => { const on = !!l.run && l.run.done.includes(s.id); const sc = s.shortcutId ? R().get("shortcuts", s.shortcutId) : null;
        return `<li class="pst${on ? " done" : ""}">${l.run ? `<label><input type="checkbox" data-act-change="cl-step" data-id="${l.id}" data-step="${s.id}"${on ? " checked" : ""}><span>${esc(s.title)}</span></label>` : `<div class="pno"><i>${k + 1}</i><span>${esc(s.title)}</span></div>`}${sc ? goTo(sc, "btn small", sc.kind === "path" ? "Kopiuj ścieżkę" : `Otwórz<span class="pname"> ${esc(sc.name)}</span>`, ` title="${esc(sc.name)}" aria-label="${sc.kind === "path" ? "Kopiuj ścieżkę" : "Otwórz"}: ${esc(sc.name)}"`) : ""}</li>`; }).join("")}</ol>
      <div class="pfoot">${l.run ? `<span class="muted">${n} z ${l.steps.length} ${l.steps.length === 1 ? "kroku" : "kroków"}</span><button class="btn small" data-act="cl-drop" data-id="${l.id}">Przerwij</button><button class="btn small primary" data-act="cl-finish" data-id="${l.id}">Zakończ checklistę</button>`
        : `<span class="muted">${lastTxt(l)}</span><button class="btn small primary" data-act="cl-start" data-id="${l.id}">${l.lastDoneAt ? "Zacznij od nowa" : "Zacznij"}</button>`}</div></section>`;
  }
  CT.views["skroty/lista"] = () => {
    const scs = R().list("shortcuts").sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "")); const all = sorted(); const cur = current(all);
    return U.head("Skróty i checklisty", "Narzędzia, do których wychodzisz z aplikacji, i kroki prac, które się powtarzają.")
      + `<section class="psec"><div class="psech"><h2>Skróty</h2>${scs.length ? `<button class="btn small" data-act="sc-new">Dodaj skrót</button>` : ""}</div>
        ${scs.length ? `<div class="pgrid">${scs.map(tile).join("")}</div>` : U.empty("Nie masz jeszcze skrótów. Możesz zacząć od czterech podstawowych: Canva, Meta Business Suite, MailerLite i LinkedIn.", `<div class="btnrow"><button class="btn primary" data-act="sc-basic">Dodaj podstawowe</button><button class="btn" data-act="sc-new">Dodaj własny</button></div>`)}</section>
      <section class="psec"><div class="psech"><h2>Checklisty</h2>${all.length ? `<button class="btn small" data-act="cl-new">Dodaj checklistę</button>` : ""}</div>
        ${all.length ? `<div class="plists" style="grid-template-rows:repeat(${all.length},auto) 1fr">${all.map((l, i) => `<button class="pli${l === cur ? " on" : ""}" style="order:${i * 2}" data-act="cl-pick" data-id="${l.id}" aria-pressed="${l === cur}"><b>${esc(l.name)}</b><small>${l.run ? `W toku od ${day(l.run.startedAt)}, ${doneN(l)} z ${l.steps.length}` : lastTxt(l)}</small>${l.run ? `<span class="pbar"><i style="width:${Math.round(doneN(l) / l.steps.length * 100)}%"></i></span>` : ""}</button>`).join("")}${detail(cur, all.indexOf(cur))}</div>`
        : U.empty("Checklista to kroki pracy, która się powtarza, np. newsletter albo raport miesięczny. Za każdym razem odhaczasz je od nowa.", `<button class="btn primary" data-act="cl-new">Dodaj checklistę</button>`)}</section>`;
  };

  /* Mój dzień: rozpoczęte checklisty z następnym krokiem. Bez rozpoczętych nic się nie pokazuje. */
  U.runStrip = () => {
    const run = sorted().filter((l) => l.run); if (!run.length) return "";
    return `<section class="prun" aria-label="Checklisty w toku">${run.slice(0, 2).map((l) => { const nx = l.steps.find((s) => !l.run.done.includes(s.id));
      return `<div class="prr"><div><b>${esc(l.name)}: ${doneN(l)} z ${l.steps.length}</b><small>${nx ? `Następny krok: ${esc(nx.title)}` : "Wszystkie kroki zrobione, możesz zakończyć"}</small></div><button class="btn small" data-act="cl-open" data-id="${l.id}" aria-label="Otwórz checklistę: ${esc(l.name)}">${nx ? "Dokończ" : "Otwórz"}</button></div>`; }).join("")}
      ${run.length > 2 ? `<a class="prm" href="#/skroty/lista">Pozostałe w toku: ${run.length - 2}</a>` : ""}</section>`;
  };

  /* ---------- Ustawienia > Zakładki ---------- */
  CT.views["ustawienia/zakladki"] = () => {
    const shown = R().settings().shownTabs || [];
    return U.head("Zakładki", "Tu włączasz zakładki, których na co dzień nie widać. Zapisane w nich dane zostają także wtedy, gdy zakładka jest ukryta.")
      + `<section class="card">${CT.config.optionalTabs.map((x) => `<label class="mrow"><span><b>${esc(x.name)}</b><small>${esc(x.where)}. ${esc(x.hint)}</small></span><input type="checkbox" data-act-change="tab-toggle" data-r="${x.r}"${shown.includes(x.r) ? " checked" : ""}></label>`).join("")}</section>`;
  };
  CT.actions["tab-toggle"] = (el) => {
    const r = el.dataset.r; const on = el.checked; const cur = R().settings().shownTabs || [];
    R().setSettings({ shownTabs: on ? [...cur.filter((x) => x !== r), r] : cur.filter((x) => x !== r) });
    const b = document.querySelector(`[data-r="${r}"]`); if (b) b.focus(); U.toast(on ? "Zakładka jest w menu." : "Zakładka ukryta, dane zostają.");
  };
})();
