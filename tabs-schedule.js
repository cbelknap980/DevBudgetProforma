/* Schedule: the plan against the newest schedule, the schedule against the money plan, decisions due, planned spend against
   paid by month, and the tie of budget to schedule lines once the builder gives it. All counting of days is the builder's. */
(function () {
  "use strict";
  var C = window.BudgetCore, U = window.BudgetUI, X = window.BudgetCharts, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, usd = U.usd, th = U.th, td = U.td, num = U.num;
  var STATE = { done: ["Done", "good"], under_way: ["Under way", "info"], not_started: ["Not started", ""] };

  function stateCell(l, planOnly) {
    if (l.match === "dropped") return el("td", null, U.mini("dropped from the newest schedule", "warn", "In the plan and not in the newest schedule. It is listed, never guessed to be another line."));
    var key = planOnly ? l.by_plan : l.state, s = STATE[key] || [key || "", ""];
    return el("td", { "data-s": key || "" }, U.mini(s[0], s[1]), l.late ? U.mini("late to start", "bad", "At 0% in the newest schedule, and its plan start has passed.") : null,
      l.match === "added" ? U.mini("added since the plan", "warn", "In the newest schedule and not in the plan.") : null);
  }
  function slipCell(l) {
    if (l.slip === null || l.slip === undefined) return el("td", { class: "num quiet", text: "" });
    return el("td", { class: "num " + (l.slip > 0 ? "over" : l.slip < 0 ? "under" : ""), "data-v": l.slip, text: l.slip === 0 ? "0" : (l.slip > 0 ? "+" : "") + l.slip });
  }

  function linesCard(ctx) {
    var s = ctx.data.schedule, st = ctx.state, which = st.schedLines || "now", N = ctx.N;
    var all = s.lines, now = T.linesNow(ctx).filter(function (l) { return s.plan_only ? l.by_plan !== "done" : l.state !== "done" || l.late; }).slice(0, 12);
    var show = which === "now" ? now : all;
    var head = s.plan_only
      ? [th("Line"), th("Sub"), th("Plan start", false, null, "date"), th("Plan finish", false, null, "date"), th("By the plan, on " + C.usDate(ctx.data.meta.as_of), false, "Where the plan itself has this line by the date of the numbers. With only the plan loaded, no line is marked late.")]
      : [th("Line"), th("Sub"), th("Plan start", false, null, "date"), th("Plan finish", false, null, "date"), th("Newest start", false, null, "date"), th("Newest finish", false, null, "date"),
        th("Slip, working days", true, "Working days from the plan's finish to the newest finish. A plus is later.", "signed"), th("Done", true, N.builder + "'s percent done on the newest schedule."), th("State")];
    var rows = show.map(function (l) {
      var sub = el("td", { class: "quiet" }, l.sub || "", l.sub_was ? U.mini("was " + l.sub_was, "warn", "The sub changed since the plan.") : null);
      return s.plan_only
        ? el("tr", { "data-line": l.key }, td(l.name), sub, U.dateTd(l.plan_start), U.dateTd(l.plan_finish), stateCell(l, true))
        : el("tr", { "data-line": l.key, class: l.late ? "isover" : null }, td(l.name), sub, U.dateTd(l.plan_start), U.dateTd(l.plan_finish), U.dateTd(l.start), U.dateTd(l.finish), slipCell(l),
          l.pct === null || l.pct === undefined ? td("", "num") : el("td", { class: "num", "data-v": l.pct, text: l.pct + "%" }), stateCell(l, false));
    });
    var c = s.counts;
    return U.card("Line by line", (s.plan_only ? ctx.W.schedule_plan_only : ctx.W.schedule_pct_note) + (s.groups.length ? " Group rows are headings with their own dates and are not counted as lines." : ""),
      el("div", { class: "cardbar" }, U.toggle([["now", "Open now and next (" + now.length + ")"], ["all", "All " + all.length + " lines"]], which, function (k) { st.schedLines = k; ctx.render(); }, "Which lines"),
        s.plan_only ? null : el("span", { class: "sub", id: "sched-counts", text: c.done + " done, " + c.under_way + " under way, " + c.not_started + " not started, " + c.late + " late to start" + (c.added || c.dropped ? ", " + c.added + " added and " + c.dropped + " dropped since the plan" : "") })),
      U.table("tight sched", head, rows, "sched-" + which));
  }

  function moneyPlanCard(ctx) {
    var s = ctx.data.schedule, m = s.money_plan, N = ctx.N;
    function gap(n) { return n === 0 ? "the same day" : U.days(Math.abs(n), "day", "days") + (n > 0 ? " after" : " before"); }
    var finish = s.newest.finish;
    return U.card("The schedule against the money plan", "The newest schedule's finish, " + C.usDate(finish) + ", against the dates the money plan in " + N.workbook + " runs on. The money plan never moves by itself.",
      U.table("tight", [th("Money plan date"), th("Date", false, null, "date"), th("The schedule finishes")], [
        el("tr", null, td("Construction ends"), U.dateTd(m.construction_end), td(gap(m.gaps.construction_end), m.gaps.construction_end > 0 ? "over" : "")),
        el("tr", null, td("Listing"), U.dateTd(m.listing), td(gap(m.gaps.listing), m.gaps.listing > 0 ? "over" : "")),
        el("tr", null, td("Sale"), U.dateTd(m.sale), td(gap(m.gaps.sale), m.gaps.sale > 0 ? "over" : ""))], "money-plan"),
      U.facts([["Months later, by calendar month", m.months_later === 0 ? "0: the schedule finishes no later than the money plan" : String(m.months_later), "The months by which the month of the schedule's finish falls after the month of the money plan's construction end."],
        ["One more month costs", [el("span", { id: "month-cost" }, usd(m.month_cost)), m.rate_placeholder ? U.estMark("The loan rate is a placeholder until a bank statement gives the real one.", "placeholder rate") : null], "One month of interest on the full loan at the rate in the inputs, plus the monthly holding cost."]], "row"),
      U.tabLink("Try the schedule's finish on Pro-forma", "proforma"), " ", U.how("Schedule against the money plan"));
  }

  /** Payments dated before the money plan's first month: how many, their total, and where they sit. */
  function earlyNote(m) {
    var early = m.before_first_month || [];
    if (!early.length) return null;
    var known = early.every(function (e) { return e && typeof e.v === "number"; }), total = known ? early.reduce(function (a, e) { return a + e.v; }, 0) : null;
    return el("p", { class: "note", id: "early-note", title: known ? early.map(function (e) { return C.usDate(e.d) + ": " + U.exact(e.v); }).join("\n") : null,
      text: C.plural(early.length, "payment", "payments") + (known ? ", " + U.exact(total) + " in all," : "") + (early.length === 1 ? " is" : " are") + " dated before the money plan's first month and " + (early.length === 1 ? "is" : "are") + " counted in its first month, " + C.monthName(m.months[0]) + "." });
  }

  function decisionsCard(ctx) {
    var list = ctx.data.schedule.decisions, words = { done: ["done", "good"], overdue: ["overdue", "bad"], due_soon: ["due soon", "warn"], later: ["later", ""] };
    if (!list.length) return U.card("Decisions due", null, U.note("No decisions are on file."));
    return U.card("Decisions due", "Selections and other decisions with a date, each with where the date comes from.",
      U.table("tight", [th("Decision"), th("Due", false, null, "date"), th("State"), th("Done on", false, null, "date"), th("Source")], list.map(function (d) {
        var w = words[d.state] || [d.state, ""];
        return el("tr", { class: d.state === "overdue" ? "isover" : null }, td(d.decision), U.dateTd(d.due), el("td", null, U.mini(w[0], w[1])), U.dateTd(d.done), td(d.source, "quiet"));
      }), "decisions"));
  }

  function tieCard(ctx) {
    var t = ctx.data.schedule.tie;
    if (t.state !== "tied") return U.card("Budget tied to schedule lines", null, el("p", { class: "note waiting", id: "tie-says", text: ctx.W.tie_waiting }), U.how("Budget tied to schedule lines"));
    return U.card("Budget tied to schedule lines", (ctx.W.tie_ready || "") + " From " + t.who + ", " + C.usDate(t.date) + ". A tie is to lines, never to a group row.",
      U.table("tight", [th("Schedule line"), th("Budget", true), th("Paid", true), th("Left to pay", true), th("From")], t.lines.map(function (l) {
        return el("tr", null, td(l.name), num(l.budget), num(l.paid), num(l.left), td(l.costs.map(function (c) { return c.label + (c.share < 1 ? " (" + C.percent(c.share, 0) + ")" : ""); }).join(", "), "quiet"));
      }).concat([el("tr", { class: "total" }, td("Tied"), num(t.tied_budget), td(""), td(""), td("")), el("tr", { class: "total" }, td("Not tied to a line"), num(t.untied_budget), td(""), td(""), td("")),
        el("tr", { class: "total" }, td("Budget"), num(t.budget), td(""), td(""), td(""))]), "tie"));
  }

  function monthlyPart(ctx) {
    var m = ctx.data.schedule.monthly, st = ctx.state, pick = st.monthlyGroup || "all";
    var options = [["all", "All three groups"]].concat(m.groups.map(function (g) { return [g.key, g.label]; })).concat([["financing", "Financing"]]);
    var n = m.months.length, planned = [], paid = [], label;
    function zero() { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
    if (pick === "financing") { planned = m.financing.planned; paid = m.financing.paid; label = "Financing: loan fees and interest"; }
    else if (pick === "all") { planned = zero(); paid = zero(); m.groups.forEach(function (g) { for (var i = 0; i < n; i++) { planned[i] += g.planned[i]; paid[i] += g.paid[i]; } }); var names = m.groups.map(function (g, i) { return i ? g.label.toLowerCase() : g.label; }); label = (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0] || "") + " together"; }
    else { var g = m.groups.filter(function (x) { return x.key === pick; })[0]; planned = g.planned; paid = g.paid; label = g.label; }
    var cp = [], cd = [], a = 0, b = 0;
    for (var i = 0; i < n; i++) { a += planned[i]; b += paid[i]; cp.push(a); cd.push(b); }
    var labels = m.months.map(function (x) { return C.monthName(x); });
    var chart = n ? X.chart({ kind: "lines", labels: labels, fmt: U.usdPlain, title: "Planned spend against paid, running total by month: " + label, height: window.innerHeight < 860 ? 170 : 240, labelEvery: Math.max(1, Math.ceil(n / 10)),
      series: [{ name: "Paid to date", color: X.colors.blue, values: cd }], ref: { label: "Planned to date", values: cp }, upto: n }) : U.note("No full month has passed yet.");
    var rows = m.months.map(function (x, i) {
      return el("tr", null, el("td", { "data-s": x, text: C.monthName(x) }), num(planned[i], { quiet: true }), num(paid[i], { quiet: true }), num(cp[i]), num(cd[i]), U.overTd(cd[i] - cp[i]));
    }).concat([el("tr", { class: "total" }, td("Through " + C.usDate(m.cut_off)), num(a), num(b), num(a), num(b), U.overTd(b - a))]);
    return [
      U.card("Planned spend against paid, by month", (ctx.W.planned_source || "") + " Both sides stop at " + C.usDate(m.cut_off) + ", the end of the last full month before the date of the numbers. " + (ctx.W.monthly_caption || ""),
        el("div", { class: "cardbar" }, U.toggle(options, pick, function (k) { st.monthlyGroup = k; ctx.render(); }, "Cost group")), chart),
      el("div", { class: "two" },
        U.card("Month by month: " + label, null, U.table("tight months", [th("Month", false, null, "date"), th("Planned", true), th("Paid", true), th("Planned to date", true), th("Paid to date", true), th("Paid less planned", true, "A minus means less has been paid than was planned by then.", "signed")], rows, "monthly")),
        U.card("Shown apart, on neither side", null,
          U.facts([["Allowance not yet assigned to a line", usd(m.allowance_apart), "The allowance is not planned in any month and nothing is paid on it."]]),
          m.apart.length ? U.table("tight", [th("Date", false, null, "date"), th("What"), th("Paid to"), th("Amount", true)], m.apart.map(function (p) { return el("tr", null, U.dateTd(p.d), td(p.what), td(p.p, "quiet"), num(p.v)); }), "apart") : U.note("No deposit or outside payment in these months."),
          earlyNote(m),
          m.spread_off.length ? U.note("The monthly spread does not add up to the budget for: " + m.spread_off.join(", ") + ".", "bad") : null, U.how("Planned against paid by month")))
    ];
  }

  T.schedule = function (ctx) {
    var D = ctx.data, s = D.schedule, st = ctx.state, sub = st.schedSub || "lines", L = T.scheduleLead(ctx), p = D.previous;
    var was = !p ? U.was(1, null) : s.plan_only ? U.was(s.days_left, p.headline.days_left, p.as_of, "count")
      : (p.headline.days_behind === null || p.headline.days_behind === undefined) ? el("p", { class: "was", text: "At the build before, on " + C.usDate(p.as_of) + ", only the plan was loaded." })
      : U.was(s.days_behind, p.headline.days_behind, p.as_of, "count");
    var head = U.lead({ label: L.label, big: L.big, neg: L.neg, was: was,
      chips: [s.plan_only ? U.pill("plain", "Plan only") : null, el("span", { class: "chip", text: L.line })],
      explain: s.plan_only ? ctx.W.schedule_plan_only : "The plan is the schedule of " + C.usDate(s.plan.date) + " (" + s.plan.source + "). The newest is the schedule of " + C.usDate(s.newest.date) + " (" + s.newest.source + "). " +
        (s.calendar_days_behind ? "In calendar days: " + Math.abs(s.calendar_days_behind) + (s.calendar_days_behind > 0 ? " behind." : " ahead.") : ""),
      side: [U.facts([["Time used, to " + C.usDate(D.meta.as_of), s.time_used_days + " of " + s.time_whole_days + " working days", "Working days from the plan's start through " + C.usDate(D.meta.as_of) + ", of the working days to the newest schedule's finish."],
        [ctx.N.builder + "'s percent done", (s.plan_only ? s.plan.pct : s.newest.pct) + "% as of " + C.usDate(s.plan_only ? s.plan.date : s.newest.date)]], "row"), U.how(s.plan_only ? "Working days left in the plan" : "Days behind or ahead")] });
    var nav = U.toggle([["lines", "Plan against newest"], ["money", "Planned spend against paid"], ["tie", "Decisions and the tie to budget"]], sub, function (k) { st.schedSub = k; ctx.render(); }, "Part of Schedule");
    var body = sub === "lines" ? [el("div", { class: "two wideleft" }, U.card("On one time axis", null, T.gantt(ctx, T.linesNow(ctx), window.innerHeight < 860 ? 6 : 10, true)), moneyPlanCard(ctx)), linesCard(ctx)]
      : sub === "money" ? monthlyPart(ctx) : el("div", { class: "two" }, decisionsCard(ctx), tieCard(ctx));
    return [head, nav, body];
  };
})();
