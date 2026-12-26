/* Things to check, Questions, How it works, Status. Nothing here is sent anywhere: questions and notes are copied or saved
   to a file by the person at the screen. */
(function () {
  "use strict";
  var C = window.BudgetCore, S = window.BudgetStore, U = window.BudgetUI, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, th = U.th, td = U.td;
  var LEVEL = { stop: ["Stop", "bad"], fix: ["Fix", "warn"], look: ["Look", "plain"] };

  function copyText(ctx, text, said) {
    function done(ok) { ctx.say(ok ? said : "This browser would not copy. Select the text and copy it by hand."); ctx.render(); }
    try { navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
  }
  function saveFile(name, text) {
    var a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function stamp() { return new Date().toISOString().replace(/\.\d+Z$/, "Z"); }

  // ---------------------------------------------------------------- things to check
  T.check = function (ctx) {
    var checks = ctx.checks, D = ctx.data, p = D.previous;
    var failing = checks.filter(function (c) { return c.level !== "look"; }).length, looks = checks.length - failing;
    var before = p && p.headline.stops !== undefined ? p.headline.stops + p.headline.fixes : null;
    var cards = checks.map(function (c) {
      var lv = LEVEL[c.level], tab = c.tab && ctx.tabOf(c.tab) ? c.tab : null;
      return el("div", { class: "check " + c.level, "data-check": c.id, "data-level": c.level },
        el("div", { class: "check-head" }, U.pill(lv[1], lv[0], D.levels[c.level]), el("h3", { text: c.title + (c.unconfirmed ? ", not confirmed" : "") }),
          tab ? el("button", { type: "button", class: "link checklink", "data-tab": tab, onclick: function () { ctx.go(tab); } }, "Open " + ctx.tabLabel(tab)) : null),
        el("p", { text: c.detail }), el("p", { class: "fix" }, el("b", { text: "What to do: " }), c.fix),
        c.items && c.items.length ? el("ul", null, c.items.map(function (i) { return el("li", { text: i.t }); })) : null,
        c.listed && c.since ? el("p", { class: "sub", text: "Listed since " + C.usDate(c.since) + "." }) : null);
    });
    return [
      U.lead({ label: (ctx.tabOf("check") || {}).lead || "", big: String(failing), neg: failing > 0,
        was: before === null ? U.was(1, null) : U.was(failing, before, p.as_of, "count"),
        chips: [el("span", { class: "chip", text: failing === 1 ? "is a Stop or a Fix" : "are Stops or Fixes" }), looks ? el("span", { class: "chip", text: "and " + looks + " worth a look" }) : null],
        explain: "Failing checks come first, then by level. Stop: " + D.levels.stop + " Fix: " + D.levels.fix + " Look: " + D.levels.look, side: U.how("Things to check") }),
      checks.length ? el("div", { class: "checks" }, cards) : U.card(null, null, U.note(D.stage === "planning" ? "A project in planning has no source files to check yet. Its deal is checked as you type, on Pro-forma." : "Nothing to check."))
    ];
  };

  // ---------------------------------------------------------------- questions
  T.questions = function (ctx) {
    var D = ctx.data, qs = D.questions, st = ctx.state, show = st.qShow || "open";
    var open = qs.filter(function (q) { return !q.answered; }), list = show === "open" ? open : qs;
    function text(q) { return q.n + ". " + q.question + (q.why ? "\n   Why it matters: " + q.why : ""); }
    var p = D.previous;
    return [
      U.lead({ label: (ctx.tabOf("questions") || {}).lead || "", big: String(open.length),
        was: p && p.headline.open_questions !== undefined && p.headline.open_questions !== null ? U.was(open.length, p.headline.open_questions, p.as_of, "count") : U.was(1, null),
        chips: [el("span", { class: "chip", text: ctx.W.questions_title || "" }), el("span", { class: "chip", text: qs.length - open.length ? (qs.length - open.length) + " of " + qs.length + " answered" : "none of " + qs.length + " answered yet" })], explain: ctx.W.questions_explain || "", side: U.how("Questions") }),
      U.card(null, null,
        el("div", { class: "cardbar" }, U.toggle([["open", "Open (" + open.length + ")"], ["all", "All (" + qs.length + ")"]], show, function (k) { st.qShow = k; ctx.render(); }, "Which questions"),
          U.button("Copy the questions shown", function () { copyText(ctx, list.map(text).join("\n\n"), C.plural(list.length, "question", "questions") + " copied, with the numbers shown here."); }, "btn", "Puts the text on the clipboard. Nothing is sent.")),
        list.length ? U.table("questions", [th("#", true), th("About"), th("Question"), th("Why it matters"), th("State"), th("")], list.map(function (q) {
          return el("tr", { "data-q": String(q.n) }, U.cnt(q.n), td(q.topic), td(q.question), td(q.why, "quiet"),
            el("td", null, q.answered ? U.mini("answered", "good") : q.sent ? U.mini("sent, no answer yet", "warn") : U.mini("draft")),
            el("td", null, U.button("Copy", function () { copyText(ctx, text(q), "Question " + q.n + " copied."); }, "link")));
        }), "questions") : U.note("No open questions."))
    ];
  };

  // ---------------------------------------------------------------- how it works
  T.how = function (ctx) {
    var D = ctx.data, st = ctx.state, entries = D.how.entries, found = C.search(entries, st.howQuery);
    return [
      el("div", { class: "headline how-head" }, el("div", { class: "hl-main" }, el("h2", { class: "lead-label" }, el("label", { for: "how-search", text: "Search How it works" })),
        el("div", { class: "hl-row" }, el("input", { id: "how-search", "data-f": "how", class: "hero-input", type: "search", placeholder: "A word or two, like left to pay", autocomplete: "off", value: st.howQuery || "",
          oninput: function (e) { st.howQuery = e.target.value; ctx.render(); } }),
          el("span", { class: "chip", id: "how-count", text: found.length + " of " + entries.length + " entries" }),
          st.howQuery ? U.button("Clear", function () { st.howQuery = ""; ctx.render(); }, "btn") : null)),
        el("div", { class: "hl-side" }, el("p", { class: "explain", text: "What every number means and where it comes from. Rules version " + D.how.version + "." }))),
      found.length ? el("div", { class: "how-list" }, found.map(function (e) { return el("div", { class: "how-entry", "data-term": e.term }, el("h3", { text: e.term }), el("p", { text: e.text })); }))
        : U.card(null, null, U.note("Nothing matches. Try one word, or clear the box to see every entry."))
    ];
  };

  // ---------------------------------------------------------------- status
  function notesCard(ctx) {
    var D = ctx.data, st = ctx.state, store = ctx.store(), notes = store.notes;
    function addNote() {
      var text = (st.noteDraft || "").trim();
      if (!text) return;
      var ok = ctx.mutate(function (s) { s.notes.push({ text: text, at: stamp(), tab: "status", project: D.id }); return s; });
      st.noteDraft = "";
      if (ok) ctx.say("Note saved in this browser.");
      ctx.render();
    }
    return U.card("Notes", "Kept in this browser only. Copy notes puts every note on the clipboard, to paste into the project chat.",
      el("textarea", { id: "note-box", "data-f": "note", rows: "3", placeholder: "Something to change, check or remember", value: st.noteDraft || "", oninput: function (e) { st.noteDraft = e.target.value; } }),
      el("div", { class: "cardbar" }, U.button("Add note", addNote, "btn primary"),
        U.button("Copy notes", function () { copyText(ctx, notes.map(function (n) { return (n.at ? n.at.slice(0, 10) + ": " : "") + n.text; }).join("\n"), C.plural(notes.length, "note", "notes") + " copied."); }, "btn")),
      notes.length ? el("ul", { class: "notes" }, notes.map(function (n, i) {
        return el("li", null, el("span", { class: "note-text", text: n.text }), el("span", { class: "quiet", text: n.at ? "  " + C.usDate(n.at.slice(0, 10)) : "" }),
          U.button("Delete", function () {
            var gone = notes[i];
            ctx.mutate(function (s) { s.notes = s.notes.filter(function (x) { return !(x.text === gone.text && x.at === gone.at); }); return s; });
            ctx.say("");
            ctx.offerUndo("Note deleted.", function () { ctx.mutate(function (s) { s.notes.push(gone); return s; }); });
            ctx.render();
          }, "link"));
      })) : U.note("No notes yet."));
  }
  function copiesCard(ctx) {
    var store = ctx.store(), count = Object.keys(store.options).reduce(function (a, p) { return a + store.options[p].length; }, 0);
    var file = el("input", { type: "file", id: "copy-file", accept: ".json,application/json", class: "hidden", onchange: function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var result = null;
        ctx.mutate(function (s) { result = S.bringBack(s, String(reader.result)); return result.ok ? result.store : null; });
        if (!result.ok) ctx.say(result.why);
        else {
          var added = result.added, n = added.options.length + added.notes.length;
          ctx.say(n ? "Brought back " + C.plural(added.options.length, "option", "options") + " and " + C.plural(added.notes.length, "note", "notes") + ". " + (result.skipped ? result.skipped + " already here and skipped. " : "") + "Nothing already here was replaced."
            : "Everything in that copy is already here, so nothing was added.");
          if (n) ctx.offerUndo("Brought back " + n + (n === 1 ? " item." : " items."), function () { ctx.mutate(function (s) { return S.undoBringBack(s, added); }); });
        }
        ctx.render();
      };
      reader.onerror = function () { ctx.say("That file could not be read, so nothing was changed."); ctx.render(); };
      reader.readAsText(f);
      e.target.value = "";
    } });
    return U.card("Save a copy and Bring back a copy", "A copy is a file with every saved option and every note: " + C.plural(count, "option", "options") + " and " + C.plural(store.notes.length, "note", "notes") + " now. Bring back a copy adds to what is here and replaces nothing.",
      el("div", { class: "cardbar" }, U.button("Save a copy", function () { saveFile("development-budget-proforma-copy-" + ctx.today() + ".json", S.copyText(ctx.store(), stamp())); ctx.say("A copy was saved to your downloads."); ctx.render(); }, "btn"),
        U.button("Bring back a copy", function () { document.getElementById("copy-file").click(); }, "btn"), file), U.how("Save a copy and Bring back a copy"));
  }

  T.status = function (ctx) {
    var D = ctx.data, m = D.meta, p = D.previous, start = window.BudgetStart, last = start && start.lastCheck && start.lastCheck(), SITE = window.BUDGET_SITE || {};
    var ties = D.ties || [], off = ties.filter(function (t) { return !t.ok; }).length;
    var age = C.ageDays(m.as_of, ctx.today());
    var sources = U.table("tight", [th("Source"), th("File"), th("Its own date", false, null, "date")], (m.sources || []).map(function (s) {
      return el("tr", { "data-source": s.key }, td(s.name), td(s.file, "quiet"), U.dateTd(s.date));
    }).concat(D.schedule ? [el("tr", null, td("Plan schedule"), td(D.schedule.plan.source, "quiet"), U.dateTd(D.schedule.plan.date))].concat(D.schedule.plan_only ? [] : [el("tr", null, td("Newest schedule"), td(D.schedule.newest.source, "quiet"), U.dateTd(D.schedule.newest.date))]) : []), "sources");
    var stops = ctx.checks.filter(function (c) { return c.level === "stop"; }).length, fixes = ctx.checks.filter(function (c) { return c.level === "fix"; }).length;
    return [
      U.lead({ label: (ctx.tabOf("status") || {}).lead || "", big: m.as_of ? C.usDate(m.as_of) : "not set",
        was: !p ? U.was(1, null) : p.as_of === m.as_of ? el("p", { class: "was", text: "The same date as the build before." }) : el("p", { class: "was", text: "At the build before it was " + C.usDate(p.as_of) + "." }),
        chips: [age !== null && age >= 0 ? el("span", { class: "chip", text: age === 0 ? "today" : U.days(age, "day ago", "days ago") }) : null, off ? U.pill("bad", C.plural(off, "source does", "sources do") + " not agree") : ties.length ? U.pill("good", "Sources agree to the cent") : null],
        explain: D.stage === "construction" ? "The last day the paid figures cover. The newest payment line in them is dated " + C.usDate(m.newest_payment) + "; the file they come from has its own date in the list below." : "A project in planning has no paid figures. This is the date its starting inputs were set.",
        side: U.how("Date of the numbers") }),
      el("div", { class: "two" },
        el("div", null,
          U.card("This build", null, U.facts([
            ["App version", el("span", { id: "app-version", text: window.BUDGET_APP_VERSION })], ["Numbers built", el("span", { id: "built-at", text: U.localStamp(m.built_at) })],
            ["Builder version", m.builder_version], m.rules_version ? ["Rules version", m.rules_version] : null,
            ["Read from", start ? start.where() : ""], ["Last looked for newer numbers", last ? last.toLocaleTimeString() : "not yet"],
            ["Checks", stops + " Stop, " + fixes + " Fix, " + (ctx.checks.length - stops - fixes) + " Look"], m.update && m.update.note ? ["Last update", (m.update.date ? C.usDate(m.update.date) + ": " : "") + m.update.note] : null]),
            el("div", { class: "cardbar" },
              U.button("Reload", function () { location.reload(); }, "btn primary", "Load the page and the numbers again."),
              U.button("Look for newer numbers", function () { if (start) start.checkNow(function (what, why) { ctx.say(what === "same" ? "These are the newest numbers." : what === "newer" ? "Newer numbers were found." : what === "busy" ? "Already looking." : what === "nokey" ? "The access key is gone from this browser. Reload to paste it again." : why || "Could not look just now."); ctx.render(); }); }, "btn"),
              U.button("Forget the access key on this computer", function () {
                ctx.ask("Forget the access key?", "The page will ask for the key again. Your notes and saved options stay.", [{ label: "Forget the key", act: function () { if (start) start.forget(); }, kind: "danger" }, { label: "Cancel" }]);
              }, "link")),
            el("p", { class: "sub", text: ctx.W.refresh_how || "" })),
          U.card("Source files", "Each file the numbers were built from, with its own date.", sources)),
        el("div", null,
          ties.length ? U.card("Do the sources agree?", "Each row is one number worked out two ways. They must match to the cent.",
            U.table("tight tothecent", [th("Number"), th("One way"), th("Amount", true), th("The other way"), th("Amount", true), th("")], ties.map(function (t) {
              return el("tr", { class: t.ok ? null : "isover" }, td(t.label), td(t.a_name, "quiet"), el("td", { class: "num", text: "$" + C.money(t.a) }), td(t.b_name, "quiet"), el("td", { class: "num", text: "$" + C.money(t.b) }), el("td", null, t.ok ? U.mini("agree", "good") : U.mini("off by $" + C.money(Math.abs(t.a - t.b)), "bad")));
            }), "ties")) : null,
          notesCard(ctx), copiesCard(ctx)))
    ];
  };
})();
