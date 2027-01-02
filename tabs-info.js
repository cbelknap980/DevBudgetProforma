/* Risks and actions, How it works. Nothing here is sent anywhere: questions and notes are copied or saved
   to a file by the person at the screen. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, S = window.BudgetStore, U = window.BudgetUI, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, th = U.th, td = U.td, usd = U.usd;

  function copyText(ctx, text, said) {
    function done(ok) { ctx.say(ok ? said : "This browser would not copy. Select the text and copy it by hand."); ctx.render(); }
    try { navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
  }
  T.copyText = copyText;
  function saveFile(name, text) {
    var a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function stamp() { return new Date().toISOString().replace(/\.\d+Z$/, "Z"); }

  // ---------------------------------------------------------------- risks and actions
  /** What it costs: the priced overruns, then the known costs with no price, which are counted and never given an amount. */
  function costCard(ctx) {
    var O = ctx.data.overruns, lands = { contract: "a contract line", bank: "a bank line", owner: "you" }, high = O.all_high !== undefined;
    var sale = T.sale ? T.sale(ctx) : null;
    return U.box("priced", { title: "Risks to budget", tag: U.tagFor("overruns"), cls: "side-risk", corner: el("b", { class: "badt", text: "+" + U.usdPlain(O.all_base) }) }, U.table("tight", [th("Priced, already in EAC"), th("Likely", true), high ? th("High", true) : null].filter(Boolean), O.rows.map(function (r) {
      return el("tr", { "data-overrun": r.key }, el("td", null, r.item, r.est ? [" ", U.tag({ kind: "estimate", est: [{ t: r.item, v: r.base }], sum: r.base })] : null, el("div", { class: "sm mut", title: r.source, text: "Lands on " + (lands[r.lands_on] || r.lands_on) + (r.code ? " " + r.code : "") + ". " + r.status })), U.num(r.base), high ? U.num(r.high) : null);
    }).concat([el("tr", { class: "total" }, td("Priced risks in all"), U.num(O.all_base), high ? U.num(O.all_high) : null)]), "priced"),
      el("h4", { class: O.unpriced.length ? "qm" : null, text: "No price yet" }), O.unpriced.length ? el("div", { id: "unpriced" }, O.unpriced.map(function (u) { return el("div", { class: "act one unpriced" }, el("div", { class: "at" }, el("span", { class: "b", text: u.item }), u.note || u.source ? el("div", { class: "x", text: [u.note, u.source ? "From " + u.source + "." : ""].filter(Boolean).join(" ") }) : null)); })) : U.note("None on file."),
      el("h4", { text: "Sale date" }), el("p", { class: "sm", id: "risk-month" }, "Each month later adds ", U.usd(O.month_cost), " of interest and holding" + (O.rate_placeholder ? ", at a placeholder rate" : "") + ". ", sale && sale.months ? [sale.many ? [T.plan.dot(sale.tone), sale.option + " sells "] : "The sale date is ", U.days(Math.abs(sale.months), "month", "months") + (sale.months > 0 ? " past" : " before") + " the money plan", sale.later.cost !== undefined ? [sale.later.cost < 0 ? ", which saves " : ", which costs ", U.usd(Math.abs(sale.later.cost)), sale.rate !== null ? " at its own " + C.percent(sale.rate, 2) + " rate" : "", ". EAC leaves it out"] : null, ". "] : null, U.tabLink("Change the sale date", "schedule")));
  }
  function overCard(ctx) {
    var D = ctx.data, O = D.overruns, rows = O.over_lines.map(function (l) { return { where: "Contract line", name: l.code + " " + l.line, over: l.over, billed_over: l.billed_over }; });
    D.budget.groups.forEach(function (g) { g.rows.forEach(function (r) {
      if (r.over < 100) return;
      rows.push({ where: D.contract.lines.some(function (l) { return l.row === r.key; }) ? "Budget row, over by its contract lines" : "Budget row", name: r.label, over: r.over });
    }); });
    return U.box("over_lines", { title: rows.length ? "Lines expected to finish over budget" : "No line is expected to finish over", tag: U.tagFor("over_lines"), shut: C.plural(rows.length, "line", "lines") }, rows.length ? U.table("tight overlist", [th("Line or row"), th("Over", true)], rows.map(function (x) {
      return el("tr", { "data-over": x.name }, el("td", null, x.name, x.billed_over ? U.mini("billed past its contract amount", "bad") : null, x.over > O.line_limit && x.where === "Contract line" ? U.mini("needs both of you", "warn") : null, el("div", { class: "sm mut", text: x.where })), U.num(x.over));
    }), "overlist") : null, el("p", { class: "sm mut", text: "A contract line more than " + U.usdPlain(O.line_limit) + " over needs both you and " + ctx.N.partner + " to agree (" + O.line_limit_source + ")." }));
  }
  function savingsCard(ctx) {
    var S = ctx.data.insight && ctx.data.insight.savings, KIND = { twice: "Looks counted twice", finished: "Looks finished" };
    if (!S) return null;
    /* a row that a final lock covers is out of the possible list and total: it shows once, as locked */
    var K = T.locked(ctx), all = S; S = Object.assign({}, all, { rows: K.possible.rows, possible: K.possible.total });
    return U.box("savings", { title: "Possible savings", tag: U.tagFor("savings"), cls: "side-save", corner: el("b", { class: S.possible ? "qm" : null, text: (S.possible ? "-" : "") + U.usdPlain(S.possible) }) }, S.rows.length ? U.table("tight", [th("What"), th("Amount", true)], S.rows.map(function (r) {
      return el("tr", { "data-saving": r.id }, el("td", null, r.text || r.label, r.confirmed ? U.mini("confirmed by " + r.confirmed, "good") : null, r.confirmed ? el("div", { class: "sm mut", text: !r.to_allowance ? "Out of EAC." : r.to_allowance >= r.amount ? "Back in the allowance, which EAC still counts as spent." : U.usdPlain(r.to_allowance) + " is back in the allowance, and the rest is out of EAC." }) : null, el("div", { class: "sm mut", text: (KIND[r.kind] || "") + (r.text && r.label ? ", on " + r.label : "") + ". " + (r.source || "") })), U.num(r.amount));
    }).concat([el("tr", { class: "total" }, td(S.confirmed ? "Still possible, in no number" : "In all, in no number yet"), U.num(S.possible)), S.confirmed ? el("tr", { class: "total" }, td("Confirmed"), U.num(S.confirmed)) : null]), "savings") : U.note("None found."),
      K.rules && K.savings.rows.length ? [el("h4", { text: "Locked savings" }), U.table("tight", [th("Line locked final"), th("Budget less billed or paid", true)], K.savings.rows.map(function (r) { return el("tr", { "data-locked": r.key }, el("td", null, r.label, r.late ? U.mini(K.rules.late, "warn") : null), U.num(r.v)); }).concat([el("tr", { class: "total" }, td("Locked savings, your call"), U.num(K.savings.total))]), "locked"),
        el("p", { class: "sm mut" }, K.rules.savings_note + (K.possible.less ? " " + U.usdPlain(K.possible.less) + " left the possible savings above, so nothing shows twice." : "") + " ", U.button("The list, on Overview", function () { ctx.go("overview"); var list = document.getElementById("lock-list"); if (list) list.scrollIntoView({ block: "center" }); }, "link"))] : null,
      T.savingLines(ctx, "Draws and loan"));
  }
  function actCard(ctx) {
    var D = ctx.data, needs = T.needs(ctx), looks = ctx.checks.filter(function (c) { return c.level === "look"; }), done = L.decisions(L.newsOf(D).decisions || [], ctx.done(), ctx.today()).filter(function (d) { return d.marked; });
    function detail(c) { return el("div", { class: "check " + c.level, "data-check": c.id, "data-level": c.level }, el("div", null, el("b", { text: c.title + (c.unconfirmed ? ", not confirmed" : "") }), c.tab && ctx.tabOf(c.tab) && c.tab !== "risks" ? [" ", U.tabLink("Open " + ctx.tabLabel(c.tab), c.tab, "link checklink")] : null), el("p", { text: c.detail }), el("p", null, el("b", { text: "What to do: " }), c.fix),
      c.items && c.items.length ? el("ul", null, c.items.map(function (i) { return el("li", { text: i.t }); })) : null, c.listed && c.since ? el("p", { class: "sm mut", text: "Listed since " + C.usDate(c.since) + "." }) : null); }
    var failing = ctx.checks.filter(function (c) { return c.level !== "look"; });
    return U.box("act", { title: "Needs you", corner: el("span", { class: "sm mut", text: C.plural(needs.length, "item", "items") + ", overdue first" }) }, needs.length ? needs.map(function (n) { return T.needRow(ctx, n); }) : U.note("Nothing is waiting on you."),
      failing.length ? U.fold("failing", C.plural(failing.length, "check that failed", "checks that failed") + ", in full", function () { return failing.map(detail); }) : null,
      looks.length ? U.fold("looks", C.plural(looks.length, "more thing", "more things") + " to look at", function () { return looks.map(detail); }) : null,
      done.length ? U.fold("marked", C.plural(done.length, "decision", "decisions") + " you marked done", function () { return done.map(function (d) { return U.act("rec", "Done", d.text, "Marked on " + C.usDate(ctx.done()[d.id]) + ".", U.button("Not done", function () { T.mark(ctx, d, false); }, "link end")); }); }) : null);
  }
  function askCard(ctx) {
    var D = ctx.data, qs = D.questions || [], open = qs.filter(function (q) { return !q.answered; }), shut = qs.filter(function (q) { return q.answered; }), sent = open.filter(function (q) { return q.sent; }).length, max = 6;
    function text(q) { return q.n + ". " + q.question + (q.why ? "\n   Why it matters: " + q.why : ""); }
    function row(q) {
      return el("div", { class: "act one", "data-q": String(q.n) }, el("div", { class: "at" }, el("span", { class: "b", text: q.n + ". " + q.topic }), " ", q.answered ? U.mini("answered", "good") : q.sent ? U.mini("sent, no answer yet", "warn") : U.mini("draft"),
        U.button("Copy", function () { copyText(ctx, text(q), "Question " + q.n + " copied."); }, "link end"), el("div", { class: "x", text: q.question }), q.why ? U.fold("why-" + q.n, "Why it matters", el("p", { text: q.why }), "how") : null));
    }
    return U.box("ask", { title: ctx.W.ask_title || ctx.W.questions_title || "Questions", shut: el("span", { class: open.length ? "qm" : null, text: open.length + " open" + (sent ? ", " + sent + " sent" : "") }), corner: open.length ? U.button("Copy all " + open.length, function () { copyText(ctx, open.map(text).join("\n\n"), C.plural(open.length, "question", "questions") + " copied, with the numbers shown here."); }, "btn small", "Puts the text on the clipboard. Nothing is sent.") : null },
      open.length ? open.slice(0, max).map(row) : U.note("No open questions."), open.length > max ? U.fold("more-questions", (open.length - max) + " more", function () { return open.slice(max).map(row); }) : null,
      shut.length ? U.fold("answered", C.plural(shut.length, "question", "questions") + " answered", function () { return shut.map(row); }) : null);
  }
  T.risks = function (ctx) {
    var D = ctx.data, O = D.overruns;
    var S = D.insight && D.insight.savings, used = O.allowance - O.allowance_left, t = T.costs(ctx).show, PL = S ? T.locked(ctx).possible : null;
    return [U.band([
      U.key({ id: "overruns", big: true, label: "Risks to budget, priced", tag: U.tagFor("overruns"), value: U.usdPlain(O.all_base), title: U.exact(O.all_base), sub: [O.all_high !== undefined ? ["Up to ", usd(O.all_high), ". "] : null, O.est_base ? [usd(O.est_base), " of it is not confirmed"] : "All confirmed"] }),
      U.key({ id: "unpriced", label: "Risks with no price yet", tag: U.tagFor("unpriced"), asks: O.unpriced.length > 0, value: String(O.unpriced.length), sub: "In no number, so the total is a floor" }),
      S ? U.key({ id: "risk-savings", label: "Possible savings", tag: U.tagFor("savings"), asks: PL.total > 0, value: U.usdPlain(PL.total), title: U.exact(PL.total), sub: ["Not taken out of EAC. ", S.confirmed ? [usd(S.confirmed), " more is confirmed"] : "None confirmed"] }) : null, T.lockedKey(ctx, "risk-locked"),
      U.key({ id: "allowance", label: "Allowance left to absorb risks", tag: U.tagFor("allowance_left"), value: U.usdPlain(O.allowance_left), title: U.exact(O.allowance_left), sub: ["of ", usd(O.allowance), used > 0 ? [". Overruns took ", U.usdOf(L.whole(O.allowance) * 100 - L.whole(O.allowance_left) * 100, used)] : null] }),
      U.key({ id: "risk-eac", label: "EAC against budget", tag: U.tagFor("eac"), value: t.vac === 0 ? "On budget" : U.usdPlain(Math.abs(t.vac) * 100) + (t.vac < 0 ? " over" : " under"), title: U.exact(Math.abs(D.budget.budget - D.budget.expected)), tone: t.vac < 0 ? "badt" : t.vac > 0 ? "goodt" : "", sub: ["EAC ", U.usdOf(t.e * 100, D.budget.expected)] })], "five"),
      el("div", { class: "riskgrid" }, actCard(ctx), el("div", { class: "stack risks-side" }, costCard(ctx), overCard(ctx)), el("div", { class: "stack save-side" }, savingsCard(ctx), askCard(ctx)))];
  };

  // ---------------------------------------------------------------- how it works
  function wordsCard(ctx) {
    var D = ctx.data, st = ctx.state, entries = D.how.entries, found = C.search(entries, st.howQuery), show = st.howQuery || st.open["how-all"] ? found : found.slice(0, 12);
    return el("section", { class: "card", "data-card": "words" }, el("div", { class: "hd" }, el("h2", null, el("label", { for: "how-search", text: "What every word and number means" })), el("div", { class: "sp" },
      el("input", { id: "how-search", "data-f": "how", type: "search", placeholder: "Search, like left to pay", autocomplete: "off", value: st.howQuery || "", oninput: function (e) { st.howQuery = e.target.value; ctx.render(); } }),
      st.howQuery ? U.button("Clear", function () { st.howQuery = ""; ctx.render(); }, "btn small") : null)),
      el("p", { class: "sm mut", id: "how-count", text: found.length + " of " + entries.length + " entries. Rules version " + D.how.version + "." }),
      found.length ? el("div", { class: "how-list" }, show.map(function (e) { return el("div", { class: "how-entry", "data-term": e.term }, el("h3", { text: e.term }), el("p", { text: e.text })); })) : U.note("Nothing matches. Try one word, or clear the box to see every entry."),
      show.length < found.length ? U.button("Show the other " + (found.length - show.length), function () { st.open["how-all"] = true; ctx.render(); }, "btn", "Show every entry") : null);
  }
  function kindsCard(ctx) {
    var I = ctx.data.insight, src = (I && I.source_names) || {}, name = src.actuals || ctx.W.actuals || "Source name", plan = src.schedule || ctx.N.builder || "Source name";
    return U.box("kinds", { title: "Four kinds of number" }, [[{ kind: "record", source: name }, "Copied straight from the source it names. It happened."], [{ kind: "plan", source: plan }, "A plan or a forecast copied from the source it names. It has not happened."],
      [{ kind: "calculated", from: [] }, "Arithmetic on records and plans, nothing assumed."], [{ kind: "estimate", est: [{ t: "Point at a tag on a number to see what makes that one an estimate", v: null }] }, "Something inside it is an assumption or a judgment."]].map(function (k) { return el("div", { class: "act" }, U.tag(k[0]), el("div", { class: "at", text: k[1] })); }));
  }

  // ---------------------------------------------------------------- status
  function notesCard(ctx) {
    var D = ctx.data, st = ctx.state, store = ctx.store(), notes = store.notes;
    function addNote() {
      var text = (st.noteDraft || "").trim();
      if (!text) return;
      var ok = ctx.mutate(function (s) { s.notes.push({ text: text, at: stamp(), tab: "how", project: D.id }); return s; });
      st.noteDraft = "";
      if (ok) ctx.say("Note saved in this browser.");
      ctx.render();
    }
    return U.box("notes", { title: "Notes" },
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
  /** A locked line by the name Budget shows, when it is a line of the project on screen. Null for another project: its lines are not loaded. */
  function lockName(ctx, p, k) {
    var D = ctx.data, found = null;
    if (!D || D.id !== p) return null;
    if (k.indexOf("row:") === 0) ((D.budget || {}).groups || []).forEach(function (g) { (g.rows || []).forEach(function (x) { if (x.key === k.slice(4)) found = x.label; }); });
    else if (k.indexOf("line:") === 0) ((D.contract || {}).lines || []).forEach(function (x) { if (x.code === k.slice(5)) found = x.code + " " + x.line; });
    return found || k;
  }
  /** Where locks that came back sit: the lines of the project on screen by name, and for another project how many on which. */
  function lockPlaces(ctx, locks) {
    var names = locks.filter(function (l) { return l.name; }).map(function (l) { return l.name; }).sort(), others = {};
    locks.forEach(function (l) { if (!l.name) others[l.p] = (others[l.p] || 0) + 1; });
    return names.concat(Object.keys(others).map(function (p) { return others[p] + " on " + ctx.projectName(p); })).join(", ");
  }
  function copiesCard(ctx) {
    var store = ctx.store(), count = Object.keys(store.options).reduce(function (a, p) { return a + store.options[p].length; }, 0);
    var file = el("input", { type: "file", id: "copy-file", accept: ".json,application/json", class: "hidden", onchange: function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var result = null;
        var Sd = window.BudgetSide, before = ctx.side(), text = String(reader.result), copy = null;
        try { copy = (JSON.parse(text) || {}).side || null; } catch (err) { copy = null; }
        ctx.mutate(function (s) { result = S.bringBack(s, text, function (p, there, here) { return Sd.differs(before, copy, p, there, here); }, function (p, name) { return Object.keys(Sd.testOf(before, p, name)).length + Object.keys(Sd.flipsOf(before, p, name)).length + Object.keys(Sd.notesOf(before, p, name)).length > 0; }); return result.ok ? result.store : null; });
        if (!result.ok) ctx.say(result.why);
        else {
          /* tests, marks and locks come back beside the options they belong to; a lock already here stays as it is */
          var next = before;
          if (result.side) ctx.mutateSide(function (x) { next = Sd.bring(x, result.side, result.map); return next; });
          /* a lock that came back goes to the next refresh, so it is counted, named and undone like anything else brought back */
          var locks = [];
          Object.keys(next.locks || {}).forEach(function (p) { Object.keys(next.locks[p]).forEach(function (k) { if (!((before.locks || {})[p] || {})[k]) locks.push({ p: p, name: lockName(ctx, p, k) }); }); });
          var added = result.added, marks = (added.done || []).length, n = added.options.length + added.notes.length + marks, all = n + locks.length;
          var lockWords = locks.length ? C.plural(locks.length, "Budget lock", "Budget locks") + " (" + lockPlaces(ctx, locks) + ")" : "";
          ctx.say(n ? "Brought back " + C.plural(added.options.length, "option", "options") + " and " + C.plural(added.notes.length, "note", "notes") + (marks ? " and " + C.plural(marks, "done mark", "done marks") : "") + (lockWords ? " and " + lockWords : "") + ". " + (result.skipped ? result.skipped + " already here and skipped. " : "") + "Nothing already here was replaced."
            : locks.length ? "Brought back " + lockWords + ". Nothing already here was replaced."
            : "Everything in that copy is already here, so nothing was added.");
          if (all) ctx.offerUndo("Brought back " + all + (all === 1 ? " item." : " items."), function () { ctx.mutate(function (s) { return S.undoBringBack(s, added); }); if (result.side) ctx.mutateSide(function () { return before; }); });
        }
        ctx.render();
      };
      reader.onerror = function () { ctx.say("That file could not be read, so nothing was changed."); ctx.render(); };
      reader.readAsText(f);
      e.target.value = "";
    } });
    return U.box("copies", { title: "Save a copy, Bring back a copy" }, el("p", { class: "sm mut", text: "A copy is a file with every option with its test values, marks and assumptions, every note, done mark, Budget lock and project you added: " + C.plural(count, "option", "options") + " and " + C.plural(store.notes.length, "note", "notes") + " now. Bring back a copy adds to what is here and replaces nothing." }),
      el("div", { class: "cardbar" }, U.button("Save a copy", function () { saveFile("development-budget-proforma-copy-" + ctx.today() + ".json", S.copyText(ctx.store(), stamp(), window.BudgetSide.forCopy(ctx.side()))); ctx.say("A copy was saved to your downloads."); ctx.render(); }, "btn"),
        U.button("Bring back a copy", function () { document.getElementById("copy-file").click(); }, "btn"), file));
  }

  T.how = function (ctx) {
    var D = ctx.data, m = D.meta, start = window.BudgetStart, last = start && start.lastCheck && start.lastCheck();
    var ties = D.ties || [], off = ties.filter(function (t) { return !t.ok; }).length, news = L.newsOf(D);
    var age = C.ageDays(m.as_of, ctx.today());
    var sources = U.table("tight", [th("Source"), th("File"), th("Its own date", false, null, "date")], (m.sources || []).map(function (s) {
      return el("tr", { "data-source": s.key }, td(s.name), td(s.file, "quiet"), U.dateTd(s.date));
    }).concat(D.schedule ? [el("tr", null, td("Plan schedule"), td(D.schedule.plan.source, "quiet"), U.dateTd(D.schedule.plan.date))].concat(D.schedule.plan_only ? [] : [el("tr", null, td("Newest schedule"), td(D.schedule.newest.source, "quiet"), U.dateTd(D.schedule.newest.date))]) : []), "sources");
    var stops = ctx.checks.filter(function (c) { return c.level === "stop"; }).length, fixes = ctx.checks.filter(function (c) { return c.level === "fix"; }).length;
    return [ctx.state.howQuery ? null : T.steps(ctx), el("div", { class: "row21 how" }, wordsCard(ctx), el("div", { class: "stack" }, kindsCard(ctx),
      U.box("status", { title: "Status", tag: U.tagFor("ties") }, U.facts([
        ["App version", el("span", { id: "app-version", text: window.BUDGET_APP_VERSION })], ["Numbers built", el("span", { id: "built-at", text: U.localStamp(m.built_at) }), null, m.builder_version ? "Builder version " + m.builder_version : null],
        ["Numbers through", el("span", { id: "through", text: m.as_of ? C.usDate(m.as_of) : "not set" }), null, (age !== null && age >= 0 ? (age === 0 ? "Today" : U.days(age, "day ago", "days ago")) : "") + (m.newest_payment ? ", newest payment " + C.usDate(m.newest_payment) : "")],
        D.schedule ? ["Schedule", C.usDate(D.schedule.newest.date), D.schedule.newest.source] : null, D.last_draw ? ["Newest draw", D.last_draw.label + ", " + C.usDate(D.last_draw.date)] : null, news.read_through ? ["Emails read through", C.usDate(news.read_through)] : null,
        ["Checks", stops + " Stop, " + fixes + " Fix, " + (ctx.checks.length - stops - fixes) + " Look"], ties.length ? ["Do the sources agree?", off ? U.pill("bad", C.plural(off, "source does", "sources do") + " not agree") : U.pill("good", "All " + ties.length + ", to the cent")] : null,
        ["Read from", start ? start.where() : ""], ["Last looked for newer numbers", last ? last.toLocaleTimeString() : "not yet"], m.update && m.update.note ? ["Last update", (m.update.date ? C.usDate(m.update.date) + ": " : "") + m.update.note] : null]),
            el("div", { class: "cardbar" },
              U.button("Reload", function () { location.reload(); }, "btn primary", "Load the page and the numbers again."),
              U.button("Look for newer numbers", function () { if (start) start.checkNow(function (what, why) { ctx.say(what === "same" ? "These are the newest numbers." : what === "newer" ? "Newer numbers were found." : what === "busy" ? "Already looking." : what === "nokey" ? "The access key is gone from this browser. Reload to paste it again." : why || "Could not look just now."); ctx.render(); }); }, "btn"),
              U.button("Forget the access key on this computer", function () {
                ctx.ask("Forget the access key?", "The page will ask for the key again. Your notes and saved options stay.", [{ label: "Forget the key", act: function () { if (start) start.forget(); }, kind: "danger" }, { label: "Cancel" }]);
              }, "link")),
            el("p", { class: "sub", text: ctx.W.refresh_how || "" }),
        U.fold("sources", "Source files, each with its own date", function () { return sources; }),
        ties.length ? U.fold("ties", "Each number worked out two ways", function () { return U.table("tight tothecent", [th("Number"), th("One way"), th("Amount", true), th("The other way"), th("Amount", true), th("")], ties.map(function (t) {
              return el("tr", { class: t.ok ? null : "isover" }, td(t.label), td(t.a_name, "quiet"), el("td", { class: "num", text: "$" + C.money(t.a) }), td(t.b_name, "quiet"), el("td", { class: "num", text: "$" + C.money(t.b) }), el("td", null, t.ok ? U.mini("agree", "good") : U.mini("off by $" + C.money(Math.abs(t.a - t.b)), "bad")));
            }), "ties"); }) : null),
      notesCard(ctx), copiesCard(ctx)))];
  };
})();
