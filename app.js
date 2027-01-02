/* The frame: the project picker, the tabs, what the browser keeps, and the pieces every tab shares (side panel, Undo, questions
   that need an answer). The tabs themselves are in the tabs-*.js files. No name of a person, company or project is written here:
   every such word on screen comes from the data file. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, S = window.BudgetStore, D = window.BudgetSide, U = window.BudgetUI, X = window.BudgetCharts, T = window.BudgetTabs || {};
  var SITE = window.BUDGET_SITE || {}, NAME = SITE.app_name || "Budget";
  var STORE_KEY = (SITE.storage_prefix || "budget-app") + "-store";
  var OLD_STORE = SITE.legacy_prefix ? SITE.legacy_prefix + "-store" : "";
  /* tests, flipped marks and locks, and the undo history, each under a key of its own that an earlier version's page never reads */
  var SIDE_KEY = (SITE.storage_prefix || "budget-app") + "-side", STEPS_KEY = (SITE.storage_prefix || "budget-app") + "-steps", NOTES_KEY = (SITE.storage_prefix || "budget-app") + "-assumptions";
  var app = document.getElementById("app"), startup = document.getElementById("startup");
  var el = U.el;
  var index = null, loadProject = null, DATA = null, tabs = [], store = S.empty(), side = D.empty(), steps = D.emptyHistory(), storeNote = "", saveProblem = "", loading = "", loadSeq = 0;
  var state = freshState();

  function freshState() { return { tab: "", drill: null, under: [], howQuery: "", undo: null, ask: null, said: "", open: {}, sort: {}, what: {}, deal: {}, typed: {}, raw: {}, bad: {}, view: "plan", naming: null, noteDraft: "" }; }
  function fail(why, help) { return window.BudgetFail(why, help); }

  // ---------------------------------------------------------------- what the browser keeps
  /** The store as it is in the browser right now. The draft before 1.0.0 kept notes under another name: they are read from
   *  there until this version first saves, and are left where they are. */
  function readStorage() {
    var text = null;
    try {
      text = window.localStorage.getItem(STORE_KEY);
      if (text === null && OLD_STORE) text = window.localStorage.getItem(OLD_STORE);
    } catch (e) { storeNote = "This browser is blocking saved data, so notes, a typed price and saved options last for this visit only."; return S.empty(); }
    var r = S.read(text);
    if (r.unreadable) {
      /* one set aside earlier is never written over: a second one that differs goes beside it under the next free name */
      try {
        for (var n = 1; ; n++) {
          var aside = STORE_KEY + "-unreadable" + (n > 1 ? "-" + n : ""), had = window.localStorage.getItem(aside);
          if (had === null || had === text) { window.localStorage.setItem(aside, text); break; }
        }
        storeNote = r.note;
      }
      catch (e) { storeNote = "What this browser had saved for the app could not be read, and could not be set aside either. It is still there untouched until something new is saved."; }
    }
    return r.store;
  }
  /** Change what is kept. The change is made to what is in the browser now, not to what this window last read, so a save in
   *  another window is never dropped. fn gets the store and returns the changed store, or nothing to change nothing. */
  function mutate(fn) {
    var next = fn(saveProblem ? store : readStorage());
    if (!next) return false;
    store = next;
    for (;;) {
      try { window.localStorage.setItem(STORE_KEY, JSON.stringify(next)); saveProblem = ""; return true; }
      catch (e) { if (!trimSteps()) { saveProblem = FULL; return false; } }
    }
  }
  var FULL = "This browser would not save your last change: its storage is full or blocked. What is on screen is unchanged, but it will be lost when this window closes. Save a copy on How it works keeps it.";
  function readSide() { try { return D.read(window.localStorage.getItem(SIDE_KEY), window.localStorage.getItem(NOTES_KEY)).side; } catch (e) { return side; } }
  function readSteps() { try { return D.readHistory(window.localStorage.getItem(STEPS_KEY)); } catch (e) { return steps; } }
  /** Change the tests, marks, typed assumptions and locks. Like mutate: made to what the browser holds now. When storage is full the oldest undo steps go first. */
  function mutateSide(fn) {
    var next = fn(saveProblem ? side : readSide());
    if (!next) return false;
    side = next;
    for (;;) {
      try { var t = D.texts(next); window.localStorage.setItem(NOTES_KEY, t.notes); window.localStorage.setItem(SIDE_KEY, t.side); return true; }
      catch (e) { if (!trimSteps()) { saveProblem = FULL; return false; } }
    }
  }
  /** Drop the oldest undo step and save the rest. False when there is none left to drop or storage is blocked. */
  function trimSteps() {
    var less = D.dropOldest(steps);
    if (!less) return false;
    steps = less;
    try { window.localStorage.setItem(STEPS_KEY, JSON.stringify(steps)); } catch (e) { /* the next round drops one more */ }
    return true;
  }
  /** Change the undo history. It is the first thing to give way when storage is full, and nothing else is lost with it. */
  function mutateSteps(fn) {
    var next = fn(readSteps());
    if (!next) return false;
    steps = next;
    for (;;) {
      try { window.localStorage.setItem(STEPS_KEY, JSON.stringify(steps)); return true; }
      catch (e) { var less = D.dropOldest(steps); if (!less) return false; steps = less; }
    }
  }
  window.addEventListener("storage", function (e) {
    if ((e.key === SIDE_KEY || e.key === NOTES_KEY || e.key === STEPS_KEY) && DATA) { side = readSide(); steps = readSteps(); var f = document.activeElement; if (!(f && (f.tagName === "INPUT" || f.tagName === "TEXTAREA"))) render(); return; }
    if (e.key !== STORE_KEY || !DATA) return;
    store = readStorage();
    var a = document.activeElement, at = store.at[DATA.id];
    /* another option put on screen over there is put on screen here at once, also with the cursor in a box: what is typed next goes to
       the option the browser has open, so it has to be the one he sees. A name being typed is saved to its own option either way. */
    var moved = !!at && !!state.optionAt && at !== state.optionAt && !state.naming;
    if (moved) { state.raw = {}; state.bad = {}; state.testOpen = {}; state.typing = null; }
    if (moved || !(a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA"))) { state.said = "Something was saved in another window and is now shown here."; render(); }
  });

  // ---------------------------------------------------------------- projects
  /** Every project: the published ones, then those the owner added. An added one borrows the rules of a published project in planning. */
  function projects() {
    var like = index.projects.filter(function (p) { return p.stage === "planning"; })[0];
    return index.projects.concat(like ? store.own.map(function (x) { return { id: x.id, name: x.name, stage: "planning", file: like.file, own: true }; }) : []);
  }
  function entryOf(id) { return projects().filter(function (p) { return p.id === id; })[0] || null; }
  function nameOf(entry) { return store.names[entry.id] || entry.name; }
  function pick(id, remember, then) {
    var entry = entryOf(id) || index.projects[0], seq = ++loadSeq;
    if (remember) mutate(function (s) { s.pick = entry.id; return s; });
    loading = nameOf(entry);
    if (DATA) render();
    loadProject(entry, function (problem, data) {
      if (seq !== loadSeq) return;                           // a later pick overtook this one
      loading = "";
      if (problem) return fail(problem, "Reload the page. If it still fails, tell Claude what this screen says.");
      open(entry.own ? ownData(data, entry) : data);
      if (then) then();
    });
  }
  /** The data of a project the owner added: the rules and wording of the one it borrows from, its terms and percentages marked as
   *  estimates, and none of its amounts. */
  function ownData(data, entry) {
    var D = JSON.parse(JSON.stringify(data)), P = window.BudgetPlan, like = P.start(D.deal, D.deal.rules), said = "Estimate. From " + data.names.project + ".";
    D.id = entry.id; D.own = true; D.names.project = D.project.name = D.project.phase = entry.name;
    D.deal.plan = P.empty(like, said); D.deal.lines = null; D.deal.seed = null; D.deal.filled = P.borrowed(D.deal.plan, said); D.deal.sources = {}; D.deal.comps = null; D.deal.seed_name = "Option 1"; D.deal.seed_note = ""; D.checks = []; D.previous = null; D.meta.as_of = null;
    return D;
  }
  function open(data) {
    DATA = data;
    tabs = L.tabsOf(data.views, data.stage, C.tabsFor(data.views, data.stage));
    if (!tabs.length) return fail("The published numbers name no tabs for this project. Tell Claude so they are published again.");
    var keep = state.tab, how = state.howQuery;
    state = freshState();
    state.howQuery = how;
    state.tab = tabs.some(function (t) { return t.key === keep; }) ? keep : tabs[0].key;
    readHash();
    if (store.names[data.id]) data.names.project = store.names[data.id];
    ctx.data = data; ctx.N = data.names; ctx.W = (data.views && data.views.words) || {}; ctx.state = state; ctx.tabs = tabs;
    ctx.engine = T.checkEngine ? T.checkEngine(data) : { off: {}, count: 0 };
    try { if (depth()) history.replaceState(null, "", location.href); } catch (e) { /* no panel is open on a fresh screen, so no step is kept for one */ }
    setHash(false);
    render();
  }

  // ---------------------------------------------------------------- moving around
  /** A tab of an earlier version opens where its content lives now. */
  function home(key) { return tabs.some(function (t) { return t.key === key; }) ? key : L.homeOf(key, DATA && DATA.views); }
  function readHash() {
    var want = home((location.hash || "").replace(/^#/, "").split("/")[0]);
    if (tabs.some(function (t) { return t.key === want; })) state.tab = want;
  }
  /** Keeps the address in step with the screen. A new tab is a new step for the Back button; anything else rewrites the step. */
  function setHash(newStep) {
    try { if (newStep) history.pushState(null, "", "#" + state.tab); else history.replaceState(history.state, "", "#" + state.tab); } catch (e) { /* the screen still works without the address */ }
  }
  /** How many steps for the Back button the open side panel has added: one, or two for a panel opened from inside a panel. */
  function depth() { return (history.state && history.state.panel) || 0; }
  function go(tab) {
    var before = state.tab;
    tab = home(tab);
    if (!tabs.some(function (t) { return t.key === tab; })) return;
    // leaving with a panel open: its step becomes a plain step of the tab, so Back from the next tab returns here
    if (depth()) { try { history.replaceState(null, "", "#" + before); } catch (e) { /* as above */ } }
    state.tab = tab; state.drill = null; state.under = []; state.said = "";
    if (tab !== before) { state.undo = null; setHash(true); }
    render();
    if (tab !== before) { var m = document.querySelector(".main"); if (m) m.scrollTop = 0; }
  }
  function tabLabel(key) { key = home(key); var t = tabs.filter(function (x) { return x.key === key; })[0]; return t ? t.label : key; }
  function tabOf(key) { key = home(key); return tabs.filter(function (x) { return x.key === key; })[0] || null; }

  // ---------------------------------------------------------------- side panel, Undo, and questions that need an answer
  /** d: { title, sub, body: function returning nodes }. Opening the panel is a step for the Back button, so Back closes it and
   *  stays on the tab. A panel opened from inside a panel is one more step, so Back returns to the one under it. */
  function openDrill(d, inside) {
    try {
      if (inside && state.drill && depth()) { state.under.push(state.drill); history.pushState({ panel: depth() + 1 }, "", "#" + state.tab); }
      else if (depth()) { if (!state.drill) state.under = []; history.replaceState({ panel: depth() }, "", "#" + state.tab); }
      else { state.under = []; history.pushState({ panel: 1 }, "", "#" + state.tab); }
    } catch (e) { /* the panel still opens */ }
    state.drill = d; render();
    var p = document.querySelector(".drill"); if (p) p.focus();
  }
  /** Closes the side panel. When the panel added steps for the Back button, going back over them is what closes it. */
  function closeDrill() {
    if (!state.drill) return;
    if (depth()) { history.go(-depth()); return; }
    state.drill = null; state.under = []; render();
  }
  function drillPanel() {
    var d = state.drill;
    if (!d) return null;
    return el("aside", { class: "drill", tabindex: "-1", "aria-label": d.title },
      el("div", { class: "drill-head" }, el("div", null, el("h3", { text: d.title }), d.sub ? el("p", { class: "sub", text: d.sub }) : null),
        el("div", { class: "drill-buttons" },
          state.under.length && depth() > 1 ? el("button", { type: "button", class: "btn plain back", onclick: function () { history.back(); } }, "Back to " + state.under[state.under.length - 1].title) : null,
          el("button", { type: "button", class: "btn plain close", onclick: closeDrill }, "Close"))),
      el("div", { class: "scroll" }, d.body()));
  }
  var undoTimer = null;
  /** Offer to take the last change back, for a while. act puts things back. */
  function offerUndo(text, act) {
    var mine = { text: text, act: act };
    state.undo = mine;
    clearTimeout(undoTimer);
    undoTimer = setTimeout(function () { if (state.undo === mine) { state.undo = null; render(); } }, 20000);
  }
  function undoBar() {
    var u = state.undo;
    if (!u) return null;
    return el("div", { class: "undo", role: "status" }, el("span", { text: u.text }),
      el("button", { type: "button", onclick: function () { state.undo = null; u.act(); render(); } }, "Undo"),
      el("button", { type: "button", onclick: function () { state.undo = null; render(); } }, "Dismiss"));
  }
  /** A question that waits for an answer, shown over the page. options: [{ label, act, kind }]. Escape picks the last one. */
  function ask(text, detail, options) { state.ask = { text: text, detail: detail, options: options }; render(); var b = document.querySelector(".ask button"); if (b) b.focus(); }
  function askBox() {
    var a = state.ask;
    if (!a) return null;
    return el("div", { class: "ask-back" }, el("div", { class: "ask", role: "dialog", "aria-modal": "true", "aria-label": a.text },
      el("h3", { text: a.text }), a.detail ? el("p", { text: a.detail }) : null,
      el("div", { class: "ask-row" }, a.options.map(function (o) {
        return el("button", { type: "button", class: "btn" + (o.kind ? " " + o.kind : ""), onclick: function () { state.ask = null; if (o.act) o.act(); render(); } }, o.label);
      }))));
  }

  // ---------------------------------------------------------------- frame
  function todayIso() { var t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); }
  /** Days since the date of the numbers, when that is past the point the rules say to warn at. */
  function staleDays() {
    var rule = DATA.data_age, age = C.ageDays(DATA.meta.as_of, todayIso());
    return rule && age !== null && age > rule.warn_after_days ? age : null;
  }
  /** Every check to show: the builder's, plus what only the page can know (the age of the numbers, its own engine against the builder). */
  function allChecks() {
    var out = (DATA.checks || []).slice(), stale = staleDays(), rule = DATA.data_age;
    if (ctx.engine && ctx.engine.count) out.unshift({ id: "engine_on_load", level: "stop", tab: "proforma", title: "The page's own arithmetic does not match the published numbers",
      detail: "The page reruns every published sale case when it opens and must land within a cent. " + C.plural(ctx.engine.count, "case does", "cases do") + " not, so those figures show as missing.",
      fix: "Reload once. If it is still here, tell Claude.", items: ctx.engine.list.map(function (t) { return { t: t, v: null }; }) });
    if (stale !== null) out.push({ id: "data_age", level: "look", tab: "how", title: C.fill(rule.title, { days: stale }), detail: rule.detail, fix: rule.fix, items: [] });
    var order = { stop: 0, fix: 1, look: 2 };
    return out.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return order[a.c.level] - order[b.c.level] || a.i - b.i; }).map(function (x) { return x.c; });
  }

  /** The project's name, its pencil, and + for a new one. */
  function picker() {
    var entry = entryOf(DATA.id) || { id: DATA.id, name: DATA.names.project }, V = T.plan;   /* a project just deleted is still on screen for a moment */
    if (state.naming && state.naming.what === "project") return el("span", { class: "projname" }, V.nameBox(ctx, { id: "project-name", label: "Project name", save: function (text) {
      if (entry.own && !text.trim()) return "Type a name.";
      mutate(function (s) { return S.nameProject(s, DATA.id, text, entry.own ? "" : entry.name); });
      DATA.names.project = nameOf(entryOf(DATA.id)); return "";
    } }));
    return el("span", { class: "projname" }, pickerBox(), V.pencil("Rename project", function () { V.rename(ctx, "project", nameOf(entry), "project-name"); }),
      el("button", { type: "button", class: "icon", id: "project-add", title: "New project", "aria-label": "New project", onclick: function () {
        var made = null; mutate(function (s) { made = S.addProject(s, "New project", Date.now()); return made.store; });
        state.tab = "proforma"; state.naming = null; pick(made.id, false, function () { V.rename(ctx, "project", "New project", "project-name"); });
      } }, "+"),
      entry.own ? el("button", { type: "button", class: "icon", id: "project-delete", title: "Delete project", "aria-label": "Delete project", onclick: function () {
        var r = null, name = nameOf(entry), gone = null, went = null; mutate(function (s) { r = S.removeProject(s, entry.id); return r.store; });
        mutateSide(function (x) { var t = D.takeProject(x, entry.id); gone = t.gone; return t.side; }); mutateSteps(function (h) { var t = D.takeProjectSteps(h, entry.id); went = t.gone; return t.history; });
        pick("", false, function () { offerUndo(name + " deleted.", function () { mutate(function (s) { return S.putBackProject(s, r.removed); }); mutateSide(function (x) { return D.giveProject(x, entry.id, gone); }); mutateSteps(function (h) { return D.giveProjectSteps(h, entry.id, went); }); pick(r.removed.project.id, false); }); render(); });
      } }, "\u00d7") : null);
  }
  function pickerBox() {
    var sel = el("select", { class: "picker", "aria-label": "Project", "data-f": "picker", onchange: function (e) { pick(e.target.value, true); } },
      projects().map(function (p) {
        var o = el("option", { value: p.id, text: nameOf(p) + (p.stage === "planning" ? " (in planning)" : "") });
        if (DATA && p.id === DATA.id) o.selected = true;
        return o;
      }));
    return sel;
  }

  function render() {
    if (!DATA) return;
    var m = DATA.meta, checks = allChecks();
    var stops = checks.filter(function (c) { return c.level === "stop"; }).length, fixes = checks.filter(function (c) { return c.level === "fix"; }).length;
    var offTies = (DATA.ties || []).filter(function (t) { return !t.ok; }).length, stale = staleDays();
    var status = stops ? el("button", { type: "button", class: "pill bad", onclick: function () { go(DATA.stage === "construction" ? "risks" : "how"); } }, C.plural(stops, "problem stops", "problems stop") + " the numbers")
      : offTies ? el("button", { type: "button", class: "pill bad", onclick: function () { state.open["f:ties"] = true; go("how"); } }, C.plural(offTies, "source does", "sources do") + " not agree")
      : stale !== null ? el("button", { type: "button", class: "pill warn", onclick: function () { go("how"); } }, "The numbers are " + stale + " days old") : null;
    var sched = DATA.schedule && DATA.schedule.newest, read = L.newsOf(DATA).read_through;
    var facts = [m.as_of ? "Numbers through " + C.usDate(m.as_of) : null, sched ? "Schedule of " + C.usDate(sched.date) : null, read ? "Emails read " + C.usDate(read) : null, "v" + window.BUDGET_APP_VERSION].filter(Boolean);
    var top = el("div", { class: "top" }, el("h1", { text: NAME }), picker(), loading ? el("span", { class: "where", text: "Opening " + loading + "..." }) : null, status,
      el("button", { type: "button", class: "loaded", title: "Open How it works, where the dates and sources are.", onclick: function () { go("how"); }, text: facts.join(" \u00b7 ") }));
    ctx.checks = checks;                                     // the tab's count reads them
    var needs = DATA.stage === "construction" ? T.needs(ctx) : [], waiting = needs.length, late = needs.filter(function (n) { return n.kind === "overdue"; }).length;
    var nav = el("nav", { class: "tabs", "aria-label": "Tabs" }, tabs.map(function (t) {
      return el("button", { type: "button", class: state.tab === t.key ? "on" : null, "aria-current": state.tab === t.key ? "page" : null, "data-tab": t.key, onclick: function () { go(t.key); } }, t.label,
        t.key === "risks" && waiting ? el("span", { class: "count" + (stops || late ? " bad" : ""), title: C.plural(waiting, "thing needs", "things need") + " you" + (late ? ", " + late + " overdue" : "") + (stops + fixes ? ", " + C.plural(stops + fixes, "check", "checks") + " to act on" : ""), text: String(waiting) }) : null);
    }), el("span", { class: "colorkey", id: "colorkey" }, [["in", "Input"], ["out", "Output"], ["key", "Key number"], ["asks", "In question"]].map(function (k) { return el("span", null, el("i", { class: k[0], "aria-hidden": "true", text: k[0] === "asks" ? "?" : "" }), k[1]); })));
    ctx.small = window.innerHeight < 860;
    var fn = T[state.tab + (state.tab === "proforma" && DATA.stage === "planning" ? "_planning" : "")];
    var scrollTop = (document.querySelector(".main") || {}).scrollTop || 0;
    var drillTop = (document.querySelector(".drill .scroll") || {}).scrollTop || 0;
    var a = document.activeElement, focusId = a && a.getAttribute ? a.getAttribute("data-f") : null, selStart = null, selEnd = null;
    if (focusId) { try { selStart = a.selectionStart; selEnd = a.selectionEnd; } catch (e) { /* not a text field */ } }
    var main = el("main", { class: "main tab-" + state.tab }, el("div", { class: "page" }, fn ? fn(ctx) : el("p", { text: "This tab is not available." })));
    var warn = saveProblem || storeNote, old = DATA.stage === "construction" ? !DATA.insight : !DATA.deal.filled && !DATA.deal.comps;
    X.hideTip();
    app.replaceChildren.apply(app, [top, nav, warn ? el("div", { class: "banner", role: "alert", text: warn }) : null,
      old ? el("div", { class: "banner info", id: "older", role: "status", text: "These numbers were built by version " + (m.builder_version || "1.0.0") + " of the app. What is new in this version shows after the next refresh: " + (DATA.stage === "construction" ? "tags, interest paid, possible savings, news and decisions from email, the rough tie and equity." : "where each filled-in input came from and the comps.") }) : null,
      state.said ? el("div", { class: "banner info", role: "status", text: state.said }) : null,
      el("div", { class: "body" }, main, drillPanel()), undoBar(), askBox()].filter(Boolean));
    app.hidden = false; startup.hidden = true;
    document.title = NAME + ": " + tabLabel(state.tab);
    main.scrollTop = scrollTop;
    var ds = document.querySelector(".drill .scroll"); if (ds) ds.scrollTop = drillTop;
    if (focusId) {
      var again = app.querySelector('[data-f="' + focusId.replace(/"/g, "") + '"]');
      if (again) { again.focus(); if (selStart !== null) { try { again.setSelectionRange(selStart, selEnd); } catch (e) { /* not a text field */ } } }
    }
    X.drawAll(main);
  }
  /** Marks this browser keeps for the project on screen: decision id to the date it was marked done. */
  function doneMarks() { return (store.done || {})[DATA.id] || {}; }

  var ctx = {
    data: null, N: {}, W: {}, state: state, tabs: [], engine: null, checks: [],
    store: function () { return store; }, mutate: mutate, side: function () { return side; }, mutateSide: mutateSide, steps: function () { return steps; }, mutateSteps: mutateSteps, render: render, go: go, tabLabel: tabLabel, tabOf: tabOf,
    done: doneMarks, openDrill: openDrill, closeDrill: closeDrill, offerUndo: offerUndo, ask: ask, today: todayIso, staleDays: staleDays,
    say: function (text) { state.said = text; }, index: function () { return index; },
    projectName: function (id) { var entry = entryOf(id); return entry ? nameOf(entry) : id; }
  };
  U.ctx = ctx;

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (state.ask) { var last = state.ask.options[state.ask.options.length - 1]; state.ask = null; if (last && last.act) last.act(); render(); }
    else if (state.drill) closeDrill();
  });
  /* a click on the page beside the open panel closes it, unless the click is on something that does its own job */
  app.addEventListener("click", function (e) {
    if (!state.drill || !e.target.closest || e.target.closest(".drill, .click, button, a, input, select, textarea, th, .undo, .ask")) return;
    if (e.target.closest(".main")) closeDrill();
  });
  window.addEventListener("popstate", function () {
    if (!DATA) return;
    var d = depth();
    readHash(); state.said = "";
    if (d && state.drill && state.under.length >= d) { state.drill = state.under[d - 1]; state.under.length = d - 1; }     // back from a panel to the panel under it
    else { state.drill = null; state.under = []; }
    render();
  });
  var resizeTimer = null;
  window.addEventListener("resize", function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { if (DATA) render(); }, 120); });

  window.BudgetApp = {
    begin: function (theIndex, loader) {
      if (!C || !L || !S || !D || !U || !X) return fail("One of the app's files did not load.");
      index = theIndex; loadProject = loader;
      store = readStorage(); side = readSide(); steps = readSteps();
      pick(store.pick, false);
    }
  };
})();
