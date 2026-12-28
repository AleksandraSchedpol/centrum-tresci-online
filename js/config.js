/* Centrum treści social media – konfiguracja aplikacji.
   Tu żyją stałe słowniki i struktura nawigacji. Dane (marki, kanały, posty…) są w repozytorium,
   nie w tym pliku. */
window.CT = window.CT || {};

CT.config = {
  /* routerMode "hash" = adresy #/modul/zakladka (wersja lokalna); "memory" = nawigacja w pamięci (podgląd online). */
  routerMode: (window.CT_BOOT || {}).routerMode || "hash",
  preview: !!(window.CT_BOOT || {}).preview,
  storageKey: (window.CT_BOOT || {}).storageKey || "ctsm.db.v1",
  /* Wersja publiczna (demo) ukrywa Analitykę i Raporty oraz kartę „Najlepszy post”. Lokalnie flaga jest wyłączona. */
  hideAnalytics: !!(window.CT_BOOT || {}).hideAnalytics,
  schemaVersion: 1,
  timeZone: "Europe/Warsaw",

  /* Struktura zakładek: grupa (górny pasek) → zakładki (drugi pasek). */
  nav: [
    { id: "dashboard", label: "Dziś", tabs: [["przeglad", "Mój dzień"], ["zadania", "Mapa tygodnia"], ["start", "Przegląd social media"]] },
    { id: "zadania", label: "Moje zadania", tabs: [["lista", "Lista zadań"], ["raport", "Raport zadań"]] },
    { id: "team", label: "Team", tabs: [["tablica", "Tablica tygodnia"], ["rozliczenie", "Rozliczenie działów"], ["osoby", "Osoby"]] },
    { id: "studio", label: "Content Studio", tabs: [
      ["harmonogram", "Harmonogram"], ["posty", "Karty postów"], ["feed", "Podgląd feedu"],
      ["biblioteka", "Biblioteka materiałów"], ["tematy", "Bank tematów"], ["archiwum", "Archiwum"],
      ["akceptacje", "Akceptacje"], ["komentarze", "Komentarze"] ] },
    { id: "wideo", label: "Wideo", tabs: [["produkcja", "Produkcja wideo"]] },
    { id: "newsletter", label: "Newslettery", tabs: [
      ["plan", "Plan wysyłek"], ["tematy", "Bank tematów"], ["grafiki", "Grafiki"], ["statystyki", "Statystyki"], ["listy", "Listy"] ] },
    { id: "brand", label: "Marka", tabs: [
      ["marki", "Księga marek"], ["filary", "Filary komunikacji"], ["formaty", "Biblioteka formatów"],
      ["szablony", "Szablony grafik"], ["okazje", "Kalendarz okazji"], ["konkurencja", "Konkurencja"] ] },
    { id: "skroty", label: "Skróty i checklisty", tabs: [["lista", "Skróty i checklisty"]] },
    { id: "performance", label: "Analityka", tabs: [
      ["analityka", "Przegląd"], ["raporty", "Raporty"], ["reklamy", "Reklamy i kampanie"], ["budzety", "Budżety"] ] },
    { id: "ai", label: "Asystent AI", tabs: [["asystent", "Asystent treści"]] },
    { id: "ustawienia", label: "Ustawienia", tabs: [
      ["marki", "Marki"], ["kanaly", "Kanały i rytm"], ["uzytkownicy", "Użytkownicy i role"],
      ["statusy", "Statusy"], ["powiadomienia", "Przypomnienia"], ["zakladki", "Zakładki"], ["historia", "Historia działań"], ["dane", "Dane i kopia"] ] },
    { id: "konto", label: "Powiadomienia", tabs: [["powiadomienia", "Powiadomienia"]] }, /* bez pozycji w pasku: wejście przez dzwonek i menu konta */
  ],
  /* Zakładki domyślnie ukryte. Włącza się je w Ustawienia > Zakładki (settings.shownTabs). Otwarte z adresu albo z wyszukiwarki działają zawsze. */
  optionalTabs: [
    { r: "studio/feed", name: "Podgląd feedu", where: "Content Studio", hint: "Układ postów jak na profilu." },
    { r: "studio/komentarze", name: "Komentarze", where: "Content Studio", hint: "Wątki ze wszystkich postów. Bez tej zakładki komentarze są na karcie posta." },
    { r: "brand/konkurencja", name: "Konkurencja", where: "Marka", hint: "Notatki o profilach konkurencji." },
    { r: "performance/budzety", name: "Budżety", where: "Analityka", hint: "Budżety i wydatki kampanii." },
    { r: "ai/asystent", name: "Asystent AI", where: "Pasek boczny", hint: "Moduł planowany, nie łączy się jeszcze z żadnym AI." },
  ],
  /* Zakładki przydatne tylko przy włączonej akceptacji przełożonego. */
  approvalTabs: ["studio/akceptacje", "studio/komentarze"],
  /* Stare adresy (zakładki w przeglądarce, linki) prowadzą w nowe miejsca. */
  redirects: { "studio/wideo": "wideo/produkcja", "dashboard/briefing": "dashboard/przeglad", "workspace": "skroty/lista", "workspace/akceptacje": "studio/akceptacje", "workspace/komentarze": "studio/komentarze", "workspace/historia": "ustawienia/historia", "workspace/powiadomienia": "konto/powiadomienia", "ai": "ai/asystent" },

  platforms: {
    facebook: { label: "Facebook", short: "f" },
    instagram: { label: "Instagram", short: "ig" },
    linkedin: { label: "LinkedIn", short: "in" },
    email: { label: "E-mail", short: "@" },
  },
  nlStatuses: [["pomysl", "Pomysł"], ["w_przygotowaniu", "W przygotowaniu"], ["gotowy", "Gotowy do wysyłki"], ["wyslany", "Wysłany"], ["anulowany", "Anulowany"]],
  nlStatusColors: { pomysl: "#B7A6AF", w_przygotowaniu: "#8C7A99", gotowy: "#4C8B5E", wyslany: "#3B1531", anulowany: "#8E8E8E" },
  topicTargets: [["social", "Social media"], ["newsletter", "Newsletter"]],

  /* Statusy wersji kanałowej. stored = zapisywany w danych, derived = wyliczany z daty
     (Do opublikowania, Opóźniony), żeby status nie rozjeżdżał się po zmianie terminu. */
  statuses: [
    { id: "szkic", label: "Szkic", color: "#B7A6AF", stored: true },
    { id: "w_przygotowaniu", label: "W przygotowaniu", color: "#8C7A99", stored: true },
    { id: "do_akceptacji", label: "Do akceptacji", color: "#C4861C", stored: true },
    { id: "poprawki", label: "Poprawki", color: "#C23B4B", stored: true },
    { id: "zatwierdzony", label: "Zatwierdzony", color: "#4C8B5E", stored: true },
    { id: "zaplanowany", label: "Zaplanowany", color: "#7A3B69", stored: true, hint: "Zaplanowany w Meta Business Suite lub na LinkedIn" },
    { id: "do_opublikowania", label: "Do opublikowania", color: "#D29A2E", derived: true },
    { id: "opublikowany", label: "Opublikowany", color: "#3B1531", stored: true },
    { id: "opozniony", label: "Opóźniony", color: "#9E2430", derived: true },
    { id: "anulowany", label: "Anulowany", color: "#8E8E8E", stored: true },
  ],

  postFormats: ["Post", "Karuzela", "Reels", "Stories", "Wideo", "Artykuł", "Dokument (PDF)"],
  /* Formularz „Nowy post”: formaty dostępne w danej platformie i limity znaków tekstu posta (wartości orientacyjne, sprawdź w platformie). */
  formatsByPlatform: { facebook: ["Post", "Karuzela", "Reels", "Stories"], instagram: ["Post", "Karuzela", "Reels", "Stories"], linkedin: ["Post", "Karuzela", "Wideo", "Artykuł", "Dokument (PDF)"] },
  charLimits: { facebook: 63206, instagram: 2200, linkedin: 3000 },
  ratios: ["9:16", "4:5", "1:1", "16:9", "1.91:1"],
  topicStatuses: [["nowy", "Nowy"], ["w_planie", "W planie"], ["wykorzystany", "Wykorzystany"], ["odlozony", "Odłożony"]],
  /* Minimum postów w tygodniu na start (po id kanału). Wpisywane raz i tylko w puste pola; potem zmienia się je w Ustawienia › Kanały i rytm.
     weeklyMinWeeks: tyle kolejnych tygodni po bieżącym objętych ostrzeżeniem o brakach. */
  weeklyMinDefaults: { ch_sp_fb: 2, ch_l360_fb: 2, ch_sp_ig: 2, ch_sp_li: 1 },
  weeklyMinWeeks: 2,
  /* Tyle dni od użycia tematu na tym samym kanale aplikacja ostrzega przed powtórką (nie blokuje). */
  topicRepeatDays: 30,
  priorities: [["wysoki", "Wysoki"], ["sredni", "Średni"], ["niski", "Niski"]],
  /* Zadania (model v2): statusy zapisywane; „Anulowane” to archiwum (pole archived), nie status. */
  taskStatuses: [["w_realizacji", "W realizacji"], ["w_kolejce", "W kolejce"], ["pomysly", "Pomysły"], ["wstrzymane", "Wstrzymane"], ["wykonane", "Wykonane"]],
  /* Szablony kroków: wartości startowe (kopia w settings.stepTemplates, zmieniane w aplikacji). group = grupa zadań, przy której szablon się podpowiada.
     kind "list": stała lista kroków. kind "items": krok „prefix + produkt” dla każdego wpisanego produktu, a na końcu kroki z lines. */
  stepTemplateDefaults: [
    { id: "tpl_empco", name: "EmpCo dla marketu", group: "EmpCo", kind: "items", prefix: "Przygotowanie aktualizacji karty produktu:", lines: ["Sprawdzenie zmian na stronie marketu"] },
    { id: "tpl_www", name: "Zmiana na stronie www", group: "Strony www i SEO", kind: "list", prefix: "", lines: ["Przygotować treść", "Zebrać zdjęcia i pliki", "Wprowadzić na schedpol.pl", "Wprowadzić na schedline.pl", "Sprawdzić na telefonie"] },
  ],
  taskPriorities: [["A+", "A+"], ["B", "B"], ["C", "C"], ["D", "D"]],
  /* Mapowanie starych wartości (migracja zadań v2). */
  taskLegacyStatus: { do_zrobienia: "w_kolejce", w_trakcie: "w_realizacji", oczekuje: "w_kolejce", zakonczone: "wykonane", anulowane: "w_kolejce" },
  taskLegacyPriority: { wysoki: "B", sredni: "C", niski: "D" },
  /* Listy zadań (grupy, marki zadań, kierunki, typy): domyślne wartości, rozszerzane przy imporcie i w Ustawieniach. */
  taskListDefaults: {
    groups: ["Marketplace PL", "Marketplace export", "Markety DIY", "EmpCo", "Social media", "Newslettery", "Łazienka360", "Strony www i SEO", "PIM i dane produktowe"],
    brands: ["Schedpol", "Schedline", "Firma Schedpol", "Inne / OEM", "Kompielka", "Aedler", "DIY / SIEĆ", "Łazienka360", "ONNINEN"],
    directions: ["E-commerce", "POLSKA – Handel", "CENTRALE–KAM"],
    types: ["Materiały ecommerce", "Social Media", "Newslettery", "www / SEO", "Marketplace", "PIM / dane"],
    channels: ["Allegro", "Marketplace (inne)", "Facebook", "Instagram", "LinkedIn", "Newsletter", "Strona www", "Markety DIY", "Inne"],
  },
  taskPriorityNames: { "A+": "strategiczne", B: "2–5 dni", C: "2–4 tyg.", D: "rozwojowy" },
  /* Team (zadania zespołu: te same rekordy w `tasks`, z polem team: true). Statusy: te same klucze co zadania własne
     plus „Do sprawdzenia” (tylko w Team). „W kolejce” w Team nazywa się „Do zrobienia”. Działy do rozliczenia: jeden na zadanie. */
  teamStatuses: [["w_kolejce", "Do zrobienia"], ["w_realizacji", "W realizacji"], ["do_sprawdzenia", "Do sprawdzenia"], ["wykonane", "Wykonane"]],
  teamDepts: [["digital", "Digital"], ["ecommerce", "E-commerce"]],
  teamCapH: 8,
  defaultVideoStatuses: ["Pomysł", "Do przygotowania", "Scenariusz", "Do nagrania", "W produkcji", "Do montażu", "Do akceptacji", "Poprawki", "Gotowe", "Wykorzystane"],
  videoTools: ["Kling", "Runway", "HeyGen", "Sora", "Inne"],
  campaignStatuses: [["plan", "Planowana"], ["akceptacja", "Do akceptacji"], ["aktywna", "Aktywna"], ["wstrzymana", "Wstrzymana"], ["zakonczona", "Zakończona"]],
  campaignPlatforms: [["meta", "Meta (Facebook + Instagram)"], ["facebook", "Facebook"], ["instagram", "Instagram"], ["linkedin", "LinkedIn"]],
  assetSources: [["in-house", "In-house"], ["AI", "AI"], ["inne", "Inne"]],
  commentTargets: [["tresc", "Treść"], ["grafika", "Grafika"], ["wideo", "Wideo"], ["inne", "Inne"]],
  eventTypes: [["swieto", "Święto"], ["dzien", "Dzień tematyczny"], ["branza", "Wydarzenie branżowe"], ["firma", "Termin firmowy"], ["okazja", "Okazja marketingowa"]],
  formatKinds: [["organiczny", "Organiczny"], ["reklamowy", "Reklamowy"], ["newsletter", "Newsletter"]],
  gfxStatuses: [["gotowy", "Gotowy"], ["w_opracowaniu", "W opracowaniu"], ["pomysl", "Pomysł"]],
  gfxStatusColors: { gotowy: "#4C8B5E", w_opracowaniu: "#C4861C", pomysl: "#8A6FB0" },
  gfxFormats: [["1:1", "1:1 (kwadrat)"], ["4:5", "4:5 (pion)"], ["9:16", "9:16 (stories, Reels)"], ["1.91:1", "1.91:1 (poziom)"], ["16:9", "16:9 (wideo)"], ["A4", "A4 (PDF)"]],
  gfxTools: [["canva", "Canva"], ["affinity", "Affinity"], ["inne", "Inne"]],
  orientations: [["pionowa", "Pionowa"], ["pozioma", "Pozioma"], ["kwadrat", "Kwadrat"]],
  roles: { smm: "Social Media Manager", przelozony: "Przełożony" },

  /* Pola, których zmiana w zatwierdzonej wersji unieważnia akceptację. Termin publikacji tu nie należy. */
  contentKeys: ["text", "cta", "hashtags", "link", "format", "assetIds"],
  bigFileBytes: 50 * 1024 * 1024,
};

if (CT.config.hideAnalytics) CT.config.nav.forEach((g) => { if (g.id === "performance") g.tabs = g.tabs.filter((t) => !["analityka", "raporty"].includes(t[0])); });
