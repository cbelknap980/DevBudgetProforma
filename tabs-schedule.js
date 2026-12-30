/* Schedule: the plan by phase on one time axis, the next three weeks, decisions, the rough tie of bills to the schedule, and the
   detail behind them. Days behind or ahead are the builder's. Whether a line is done, unconfirmed, now or ahead is worked out on the
   viewer's own date by the rules in logic.js. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, U = window.BudgetUI, X = window.BudgetCharts, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, usd = U.usd, th = U.th, td = U.td, num = U.num;
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAY = { done: "Done", unconfirmed: "Should be done, not confirmed", now: "Planned for now", ahead: "Ahead" };

  function day(iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000; }
  function lower(t) { return t.charAt(0).toLowerCase() + t.slice(1); }
  function nearDays(ctx) { return ctx.data.schedule.near_days || 21; }
  function phasesOf(ctx) { return L.phases(ctx.data.schedule, ctx.data.insight ? ctx.data.insight.phases.list : [], ctx.today()); }

  /** The schedule's own reading, in both states: plan only, and with a newer schedule loaded. */
  T.scheduleLead = function (ctx) {
    var s = ctx.data.schedule;
    if (s.plan_only) return { big: U.days(s.days_left, "working day left in the plan", "working days left in the plan"), n: s.days_left, neg: false,
      line: "The plan finishes " + C.usDate(s.plan.finish) + ". Counted from the day after " + C.usDate(ctx.data.meta.as_of) + ".", planOnly: true };
    var d = s.days_behind, cal = s.calendar_days_behind, none = d === null || d === undefined;
    var big = none ? (cal === 0 ? "On the plan" : U.days(Math.abs(cal), "calendar day ", "calendar days ") + (cal > 0 ? "behind" : "ahead"))
      : d > 0 ? U.days(d, "working day behind", "working days behind") : d < 0 ? U.days(-d, "working day ahead", "working days ahead") : "On the plan";
    return { big: big, n: d, neg: (none ? cal : d) > 0,
      line: "Finish " + C.usDate(s.newest.finish) + " against " + C.usDate(s.plan.finish) + " in the plan." + (none ? " The schedule's list of working days does not reach both dates, so working days cannot be counted." : ""), planOnly: false };
  };

  // ---------------------------------------------------------------- the phases on one time axis
  /** o: { flat, near }. flat: phases only, and a click opens the Schedule tab. near: only what touches the next three weeks. */
  function gantt(ctx, o) {
    var s = ctx.data.schedule, today = ctx.today(), open = ctx.state.open, nd = nearDays(ctx), list = phasesOf(ctx);
    if (!list.length) return U.note("No schedule lines to show.");
    if (o.near) list = list.map(function (p) { return Object.assign({}, p, { lines: p.lines.filter(function (l) { return L.near(l, today, nd); }) }); }).filter(function (p) { return p.lines.length; });
    var a = Infinity, b = -Infinity, sale = o.near || !T.sale ? null : T.sale(ctx);
    if (o.near) { a = day(today) - 1; b = day(today) + nd; }
    else phasesOf(ctx).forEach(function (p) { a = Math.min(a, day(p.start)); b = Math.max(b, day(p.finish) + 1); p.lines.forEach(function (l) { if (l.plan_finish) b = Math.max(b, day(l.plan_finish) + 1); if (l.plan_start) a = Math.min(a, day(l.plan_start)); }); });
    if (sale) b = Math.max(b, day(sale.date) + 1);
    if (!o.near) { a -= 4; b += Math.max(6, (b - a) * 0.045); }
    function at(d) { return Math.max(0, Math.min(100, (d - a) / (b - a) * 100)); }
    function bar(cls, from, to, tip) { var l = at(day(from)), r = at(day(to) + 1); return el("div", { class: "bk " + cls, style: "left:" + l.toFixed(3) + "%;width:" + Math.max(0.45, r - l).toFixed(3) + "%", "data-t": tip }); }
    var rows = [];
    list.forEach(function (p) {
      var isOpen = o.near || (!o.flat && !!open["ph:" + p.key]), dates = T.md(p.start) + " to " + T.md(p.finish);
      var says = p.label + "\n" + C.usDate(p.start) + " to " + C.usDate(p.finish) + "\n" + DAY[p.state] + "\n" + C.plural(p.lines.length, "schedule line", "schedule lines");
      var act = o.near ? null : o.flat ? function () { open["ph:" + p.key] = true; ctx.go("schedule"); } : function () { open["ph:" + p.key] = !isOpen; ctx.render(); };
      var props = act ? U.clickable("row ph", act) : { class: "row ph" };
      props["data-phase"] = p.key; props["data-state"] = p.state; if (act && !o.flat) props["aria-expanded"] = isOpen ? "true" : "false";
      rows.push(el("div", props, el("div", { class: "nm" }, o.flat || o.near ? null : U.caret(isOpen), el("span", { class: "nt", text: p.label }), el("span", { class: "c", text: dates })), el("div", { class: "tr" }, bar(p.state, p.start, p.finish, says))));
      if (isOpen) p.lines.forEach(function (l) {
        var st = L.lineState(l, today), x = L.startOf(l), y = L.finishOf(l), moved = !s.plan_only && l.plan_start && (l.plan_start !== l.start || l.plan_finish !== l.finish);
        var tip = l.name + "\n" + C.usDate(x) + " to " + C.usDate(y) + (l.sub ? "\n" + l.sub : "") + "\n" + DAY[st] + (l.pct === null || l.pct === undefined ? "" : "\n" + l.pct + "% done on the " + C.usDate(s.newest.date) + " schedule") + (moved ? "\nPlan: " + C.usDate(l.plan_start) + " to " + C.usDate(l.plan_finish) : "");
        rows.push(el("div", { class: "row ch", "data-line": l.key, "data-state": st }, el("div", { class: "nm", title: l.name }, el("span", { class: "nt", text: l.name }), el("span", { class: "c", text: T.md(x) + " to " + T.md(y) })),
          el("div", { class: "tr" }, moved ? bar("was", l.plan_start, l.plan_finish, "Plan: " + C.usDate(l.plan_start) + " to " + C.usDate(l.plan_finish)) : null, bar(st + (l.late ? " late" : ""), x, y, tip))));
      });
    });
    if (sale) rows.push(el("div", { class: "row salerow", id: "sale-row" }, el("div", { class: "nm" }, el("span", { class: "nt b", text: "Listed to sold" }), el("span", { class: "c", text: (sale.listing ? C.usDate(sale.listing) + " to " : "") + C.usDate(sale.date) })), el("div", { class: "tr" }, sale.listing ? bar("market", sale.listing, sale.date, "Listed to sold\n" + C.usDate(sale.listing) + " to " + C.usDate(sale.date) + (sale.months ? "\nThe money plan sells " + C.usDate(sale.plan) : "\nThe money plan's dates")) : null,
      el("span", { class: "saleflag", style: "right:calc(" + (100 - at(day(sale.listing || sale.date) + (sale.listing ? 0 : 1))).toFixed(3) + "% + 4px)", text: "Sale " + C.usDate(sale.date) }))));
    var ds = L.decisions(L.newsOf(ctx.data).decisions, ctx.done(), today).filter(function (d) { return d.state !== "done" && (!o.near || (day(d.due) >= a && day(d.due) < b)); });
    if (ds.length) rows.push(el("div", { class: "row dues" }, el("div", { class: "nm" }, el("span", { class: "nt b", text: "Decisions due" })), el("div", { class: "tr" }, ds.map(function (d) {
      return el("span", { class: "dm" + (d.state === "overdue" ? " late" : ""), tabindex: "0", style: "left:" + at(day(d.due) + 0.5).toFixed(2) + "%", "data-t": d.text + "\nDue " + C.usDate(d.due) + (d.state === "overdue" ? ", no answer found" : "") + (d.detail ? "\n" + d.detail : "") });
    }))));
    var ticks = [];
    if (o.near) for (var k = 0; k <= nd; k += 7) ticks.push([day(today) + k, T.md(L.addDays(today, k))]);
    else for (var y = new Date(a * 86400000).getUTCFullYear(), m = new Date(a * 86400000).getUTCMonth(), n = 0; n < 400; n++, m++) {
      if (m > 11) { m = 0; y++; }
      var d0 = Date.UTC(y, m, 1) / 86400000;
      if (d0 >= b) break;
      if (d0 >= a && (b - a < 460 || m % 3 === 0)) ticks.push([d0, MON[m]]);
    }
    var now = day(today);
    return el("div", { class: "g" + (o.near ? " near" : "") }, el("div", { class: "grid" }, ticks.map(function (t) { return [el("i", { style: "left:" + at(t[0]).toFixed(2) + "%" }), el("b", { style: "left:" + at(t[0]).toFixed(2) + "%", text: t[1] })]; }),
      now >= a && now <= b ? el("u", { style: "left:" + at(now + 0.5).toFixed(2) + "%" }) : null, sale ? el("s", { style: "left:" + at(day(sale.date) + 1).toFixed(3) + "%" }) : null), rows);
  }
  function key(ctx, near) {
    var s = ctx.data.schedule;
    return U.legend([["done", "Done"], ["unconfirmed", "Should be done, not confirmed"], ["now", "Planned for now"], ["ahead", "Ahead"], s.plan_only ? null : ["was", "The plan"], near ? null : ["market", "Listed to sold"], ["dia", "Decision due"], ["dia late", "Overdue"]]);
  }
  /** Overview's schedule: the phases, and what is planned for now. */
  T.phaseCard = function (ctx) {
    if (!ctx.data.insight) return U.box("phases", { title: "The schedule by phase", corner: U.tabLink("Open Schedule", "schedule") }, T.later());
    var now = phasesOf(ctx).filter(function (p) { return p.state === "now"; }).map(function (p) { return lower(p.label); });
    return U.box("phases", { title: now.length ? "Planned for now: " + now.join("; ") : "The schedule by phase", tag: U.tagFor("finish"), corner: key(ctx), cls: "wideband" }, gantt(ctx, { flat: true }));
  };

  // ---------------------------------------------------------------- the rough tie
  function tieChart(ctx) {
    var R = ctx.data.insight && ctx.data.insight.rough_tie, W = ctx.W, N = ctx.N;
    if (!ctx.data.insight) return T.later();
    if (!R || R.state !== "shown") return null;
    var run = 0, pts = [[day(R.start), 0]], stops = [], ticks = [];
    R.months.forEach(function (m) {
      var end = new Date(Date.UTC(+m.m.slice(0, 4), +m.m.slice(5, 7), 0)).toISOString().slice(0, 10), x = day(end > R.finish ? R.finish : end);
      run += m.v; pts.push([x, run]); ticks.push({ x: day(m.m + "-15"), text: MON[+m.m.slice(5) - 1] });
      stops.push({ x: x, title: "By the end of " + C.monthName(m.m + "-01"), rows: [{ name: "Expected that month", value: U.usdPlain(m.v), color: "#aab3c0", kind: "line" }, { name: "Expected in all", value: U.usdPlain(run), color: "#aab3c0", kind: "total" }] });
    });
    var billed = [[day(R.start), R.before_dates || 0]].concat(R.draws.map(function (d) { return [day(d.date), d.billed]; })), last = R.draws[R.draws.length - 1];
    R.draws.forEach(function (d) { stops.push({ x: day(d.date), title: d.label + ", " + C.usDate(d.date), rows: [{ name: "Billed", value: U.usdPlain(d.billed), color: X.colors.blue, kind: "line" }, { name: "Expected by then", value: U.usdPlain(d.expected), color: "#aab3c0", kind: "line" }, { name: "Gap", value: U.usdPlain(d.gap, { plus: true }), kind: "total" }] }); });
    stops.sort(function (p, q) { return p.x - q.x; });
    return el("div", { class: "rough", id: "rough-tie" }, el("div", { class: "hd" }, el("h2", { text: W.rough_title || "Rough tie: what the bills should add up to by month" }), U.tagFor("rough_tie")),
      U.legend([["ln", W.billed_by || "Billed by " + N.builder, U.tagFor("billed")], ["ln plan", C.fill(W.expected_from || "Expected from the {date} schedule", { date: C.usDate(R.schedule_date) }), U.tagFor("rough_tie")]]),
      X.trend({ height: 210, right: 76, title: "Expected billing by month against what was billed", ticks: ticks, stops: stops, series: [{ name: "Expected", color: "#aab3c0", points: pts, end: [U.usdPlain(R.total)] },
        { name: "Billed", color: X.colors.blue, points: billed, dots: billed.map(function (_, i) { return i; }).slice(1), below: true, end: last ? [U.usdPlain(last.billed) + " billed, " + U.usdPlain(last.expected) + " expected"] : null }] }),
      last ? el("p", { class: "sm mut", id: "rough-says", text: "At " + last.label + " billed was " + U.plain(usd(Math.abs(last.gap))) + (last.gap < 0 ? " less" : " more") + " than expected. The largest miss so far is " + U.plain(usd(R.largest_miss)) + ". " + (R.can_read ? "The schedule is newer than the newest draw, so " + (last.gap < 0 ? "bills are running behind it." : last.gap > 0 ? "bills are running ahead of it." : "bills are in step with it.") : "Read it as a rough guide to the next bills: it says nothing about the pace until a schedule newer than " + last.label + " arrives.") }) : null,
      U.fold("rough-months", "Expected billing by month, and each draw against it", function () { return el("div", { class: "two" },
        U.table("tight", [th("Month"), th("Expected bills", true)], R.months.map(function (m) { return el("tr", null, el("td", { "data-s": m.m, text: C.monthName(m.m + "-01") }), num(m.v)); }).concat([el("tr", { class: "total" }, td("The contract"), num(R.total))]), "rough-months"),
        U.table("tight", [th("Draw"), th("Billed to date", true), th("Expected", true), th("Gap", true, null, "signed")], R.draws.map(function (d) { return el("tr", null, td(d.label), num(d.billed), num(d.expected), num(d.gap, { plus: true })); }), "rough-draws", false, { ids: [[2, 3, 1]] })); }));
  }

  // ---------------------------------------------------------------- the next three weeks, news and decisions
  function nearCard(ctx) {
    var s = ctx.data.schedule, today = ctx.today(), nd = nearDays(ctx), last = L.addDays(today, nd - 1), N = L.newsOf(ctx.data);
    var lines = s.lines.filter(function (l) { return l.match !== "dropped" && l.pct !== 100 && L.near(l, today, nd); }).sort(function (a, b) { return L.startOf(a) < L.startOf(b) ? -1 : L.startOf(a) > L.startOf(b) ? 1 : 0; });
    var news = N.news.filter(function (n) { return n.date > s.newest.date; });
    return U.box("near", { title: "Next 3 weeks, to " + T.md(last), tag: U.tagFor("finish") },
      lines.length ? lines.map(function (l) {
        var a = L.startOf(l), b = L.finishOf(l);
        return el("div", { class: "act", "data-near": l.key }, el("span", { class: "tag", text: a < today ? "Now to " + T.md(b) : a === b ? T.md(a) : T.md(a) + " to " + T.md(b) }), el("div", { class: "at" }, el("span", { class: "b", text: l.name })));
      }) : U.note("The schedule has nothing in these days."),
      el("h4", { text: "From email since " + C.usDate(s.newest.date) }),
      news.length ? news.map(function (n) { return el("div", { class: "act", "data-news": n.id }, el("span", { class: "tag rec", text: T.md(n.date) }), el("div", { class: "at" }, el("span", { class: "b", text: n.text }), n.detail ? el("div", { class: "x", text: n.detail }) : null, el("div", { class: "src", text: n.source }))); }) : U.note("No news on file."),
      N.read_through ? el("p", { class: "sm mut", id: "read-through", text: "Emails were last read " + C.usDate(N.read_through) + "." }) : null);
  }
  function decisionsCard(ctx) {
    var list = L.decisions(L.newsOf(ctx.data).decisions, ctx.done(), ctx.today()), open = list.filter(function (d) { return d.state !== "done"; }).sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; }), shut = list.filter(function (d) { return d.state === "done"; });
    return U.box("decisions", { title: "Decisions you owe", tag: U.tagFor("decisions") },
      open.length ? open.map(function (d) { return T.needRow(ctx, Object.assign({ kind: d.state === "overdue" ? "overdue" : "dated" }, d)); }) : U.note("No decision is waiting on you."),
      shut.length ? U.fold("decisions-done", shut.length + " done", function () { return shut.map(function (d) {
        return U.act("rec", "Done", d.text, d.marked ? "You marked it done on " + C.usDate(ctx.done()[d.id]) + "." : C.usDate(d.done) + (d.done_by ? ", " + d.done_by : "") + ". " + d.source, d.marked ? U.button("Not done", function () { T.mark(ctx, d, false); }, "link end") : null);
      }); }) : null);
  }

  // ---------------------------------------------------------------- the detail
  /** The lines worth a look now: under way, late to start, or next to start. */
  T.linesNow = function (ctx) {
    var s = ctx.data.schedule, asOf = ctx.data.meta.as_of;
    var real = s.lines.filter(function (l) { return l.match !== "dropped" && (l.start || l.plan_start); });
    var now = real.filter(function (l) { return l.state === "under_way" || l.late; });
    var next = real.filter(function (l) { return l.state === "not_started" && !l.late; }).sort(function (a, b) { return (a.start || a.plan_start) < (b.start || b.plan_start) ? -1 : 1; });
    return s.plan_only ? real.filter(function (l) { return (l.plan_finish || "") >= asOf; }) : now.concat(next);
  };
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
    return [el("p", { class: "sub", text: (s.plan_only ? ctx.W.schedule_plan_only : ctx.W.schedule_pct_note) + (s.groups.length ? " Group rows are headings with their own dates and are not counted as lines." : "") }),
      el("div", { class: "cardbar" }, U.toggle([["now", "Open now and next (" + now.length + ")"], ["all", "All " + all.length + " lines"]], which, function (k) { st.schedLines = k; ctx.render(); }, "Which lines"),
        s.plan_only ? el("span", { class: "sub", id: "sched-late", text: "Lines late to start: " + (ctx.W.late_plan_only || "not known yet.") }) : el("span", { class: "sub", id: "sched-counts", text: c.done + " done, " + c.under_way + " under way, " + c.not_started + " not started, " + c.late + " late to start" + (c.added || c.dropped ? ", " + c.added + " added and " + c.dropped + " dropped since the plan" : "") })),
      U.table("tight sched", head, rows, "sched-" + which)];
  }

  function moneyPlanCard(ctx) {
    var s = ctx.data.schedule, m = s.money_plan, N = ctx.N;
    function gap(n) { return n === 0 ? "the same day" : U.days(Math.abs(n), "day", "days") + (n > 0 ? " after" : " before"); }
    var finish = s.newest.finish;
    return [el("p", { class: "sub", text: "The newest schedule's finish, " + C.usDate(finish) + ", against the dates the money plan in " + N.workbook + " runs on. The money plan never moves by itself." }),
      U.table("tight", [th("Money plan date"), th("Date", false, null, "date"), th("The schedule finishes")], [
        el("tr", null, td("Construction ends"), U.dateTd(m.construction_end), td(gap(m.gaps.construction_end), m.gaps.construction_end > 0 ? "over" : "")),
        el("tr", null, td("Listing"), U.dateTd(m.listing), td(gap(m.gaps.listing), m.gaps.listing > 0 ? "over" : "")),
        el("tr", null, td("Sale"), U.dateTd(m.sale), td(gap(m.gaps.sale), m.gaps.sale > 0 ? "over" : ""))], "money-plan"),
      U.facts([["Months later, by calendar month", m.months_later === 0 ? "0: the schedule finishes no later than the money plan" : String(m.months_later), "The months by which the month of the schedule's finish falls after the month of the money plan's construction end."],
        ["One more month costs", [el("span", { id: "month-cost" }, usd(m.month_cost)), m.rate_placeholder ? U.estMark("The loan rate is a placeholder until a bank statement gives the real one.", "placeholder rate") : null], "One month of interest on the full loan at the rate in the inputs, plus the monthly holding cost."]], "row"),
      U.tabLink("The sale date on Pro-forma", "proforma"), " ", U.how("Schedule against the money plan")];
  }

  /** Payments dated before the money plan's first month: how many, their total, and where they sit. */
  function earlyNote(m) {
    var early = m.before_first_month || [];
    if (!early.length) return null;
    var known = early.every(function (e) { return e && typeof e.v === "number"; }), total = known ? early.reduce(function (a, e) { return a + e.v; }, 0) : null;
    return el("p", { class: "note", id: "early-note", title: known ? early.map(function (e) { return C.usDate(e.d) + ": " + U.exact(e.v); }).join("\n") : null,
      text: C.plural(early.length, "payment", "payments") + (known ? ", " + U.exact(total) + " in all," : "") + (early.length === 1 ? " is" : " are") + " dated before the money plan's first month and " + (early.length === 1 ? "is" : "are") + " counted in its first month, " + C.monthName(m.months[0]) + "." });
  }

  function tieCard(ctx) {
    var t = ctx.data.schedule.tie;
    if (t.state !== "tied") return [el("p", { class: "note waiting", id: "tie-says", text: ctx.W.tie_waiting }), U.how("Budget tied to schedule lines")];
    return [el("p", { class: "sub", text: (ctx.W.tie_ready || "") + " From " + t.who + ", " + C.usDate(t.date) + ". A tie is to lines, never to a group row." }),
      U.table("tight", [th("Schedule line"), th("Budget", true), th("Paid", true), th("Left to pay", true), th("From")], t.lines.map(function (l) {
        return el("tr", null, td(l.name), num(l.budget), num(l.paid), num(l.left), td(l.costs.map(function (c) { return c.label + (c.share < 1 ? " (" + C.percent(c.share, 0) + ")" : ""); }).join(", "), "quiet"));
      }).concat([el("tr", { class: "total" }, td("Tied"), num(t.tied_budget), td(""), td(""), td("")), el("tr", { class: "total" }, td("Not tied to a line"), num(t.untied_budget), td(""), td(""), td("")),
        el("tr", { class: "total" }, td("Budget"), num(t.budget), td(""), td(""), td(""))]), "tie")];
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
      el("p", { class: "sub", text: (ctx.W.planned_source || "") + " Both sides stop at " + C.usDate(m.cut_off) + ", the end of the last full month before the date of the numbers. " + (ctx.W.monthly_caption || "") }),
        el("div", { class: "cardbar" }, U.toggle(options, pick, function (k) { st.monthlyGroup = k; ctx.render(); }, "Cost group")), chart,
      el("div", { class: "two" },
        el("div", null, el("h4", { text: "Month by month: " + label }), U.table("tight months", [th("Month", false, null, "date"), th("Planned", true), th("Paid", true), th("Planned to date", true), th("Paid to date", true), th("Paid less planned", true, "A minus means less has been paid than was planned by then.", "signed")], rows, "monthly")),
        el("div", null, el("h4", { text: "Shown apart, on neither side" }),
          U.facts([["Allowance not yet assigned to a line", usd(m.allowance_apart), "The allowance is not planned in any month and nothing is paid on it."]]),
          m.apart.length ? U.table("tight", [th("Date", false, null, "date"), th("What"), th("Paid to"), th("Amount", true)], m.apart.map(function (p) { return el("tr", null, U.dateTd(p.d), td(p.what), td(p.p, "quiet"), num(p.v)); }), "apart") : U.note("No deposit or outside payment in these months."),
          earlyNote(m),
          m.spread_off.length ? U.note("The monthly spread does not add up to the budget for: " + m.spread_off.join(", ") + ".", "bad") : null, U.how("Planned against paid by month")))
    ];
  }

  /** The sale date, typed here or on Pro-forma: one setting of the option on screen. What a later date costs stands under it. */
  function saleKey(ctx) {
    var s = T.sale && T.sale(ctx), after, early;
    if (!s) return null;
    after = s.after;
    early = after < 0 ? [el("b", { class: "badt", id: "sale-early", text: U.days(-after, "day", "days") + " before the finish. " }), s.fits > s.months ? [U.button("Use the schedule, +" + s.fits, function () { s.set(s.fits); ctx.render(); }, "link", "The newest schedule finishes " + U.days(s.fits, "month", "months") + " after the money plan's construction end."), ". "] : null] : null;
    var box = el("select", { class: "cellin", id: "sale-date", "data-f": "sale-date", "aria-label": "Sale date", onchange: function (e) { s.set(e.target.value); ctx.render(); } }, s.list.map(function (p) { var o = el("option", { value: p[0], text: p[1] }); if (p[0] === String(s.months)) o.selected = true; return o; }));
    var name = s.many ? [T.plan.dot(s.tone), s.option + ". "] : null;
    return el("div", { class: "key saledate", id: "key-sale" }, el("div", { class: "k" }, el("label", { for: "sale-date", text: "Sale date" }), el("span", { class: "tag inp", text: "Input" })), el("div", { class: "v" }, box),
      el("div", { class: "ks" }, name, early, !s.months ? "The money plan's date" + (after < 0 ? "" : ", " + U.days(after, "day", "days") + " after the finish")
        : [U.days(s.months, "month", "months") + " past the money plan" + (after < 0 ? "" : ", " + U.days(after, "day", "days") + " after the finish") + ". ", s.later.why ? "No result: " + s.later.why + "." : ["Costs ", el("b", { id: "sale-cost", text: U.usdPlain(s.later.cost) }), ", your profit ", el("b", { id: "sale-profit", class: s.later.now < 0 ? "badt" : null, text: U.usdPlain(s.later.now) })]]));
  }

  T.schedule = function (ctx) {
    var D = ctx.data, s = D.schedule, st = ctx.state, view = st.schedView || "all", sl = T.scheduleLead(ctx), W = ctx.W, p = D.previous;
    var was = !p ? null : s.plan_only ? U.was(s.days_left, p.headline.days_left, p.as_of, "count")
      : (p.headline.days_behind === null || p.headline.days_behind === undefined) ? el("p", { class: "was", text: "At the build before, on " + C.usDate(p.as_of) + ", only the plan was loaded." }) : U.was(s.days_behind, p.headline.days_behind, p.as_of, "count");
    var title = s.plan_only ? "Plan finishes " + C.usDate(s.plan.finish) + ". " + (C.fill(W.no_update || "No newer schedule since {date}", { date: T.md(s.newest.date) })) : sl.big + ". Finish " + C.usDate(s.newest.finish);
    var note = s.plan_only ? s.plan.pct : s.newest.pct, inspected = D.insight && D.insight.bank && D.insight.bank.inspection;
    return [
      U.band([
        U.key({ id: "finish", big: true, label: "Finish", tag: U.tagFor("finish"), value: C.usDate(s.newest.finish), tone: sl.neg ? "badt" : "", sub: sl.planOnly ? "The plan. No newer schedule is loaded" : "Against " + C.usDate(s.plan.finish) + " in the plan" }),
        U.key({ id: "days", label: s.plan_only ? "Working days left" : "Against the plan", tag: U.tagFor("days_left"), value: s.plan_only ? String(s.days_left) : sl.big, tone: sl.neg ? "badt" : "", sub: was || "Counted from the day after " + C.usDate(D.meta.as_of) }),
        U.key({ id: "time", label: "Time used", tag: U.tagFor("days_left"), value: C.percent(s.time_used, 0), sub: s.time_used_days + " of " + s.time_whole_days + " working days, to " + C.usDate(D.meta.as_of) }),
        U.key({ id: "pct", label: "Percent done", tag: U.tagFor("finish"), value: note === null || note === undefined ? "\u2013" : note + "%", sub: ctx.N.builder + "'s own figure on the " + C.usDate(s.newest.date) + " schedule" + (inspected ? ". The bank's inspector had " + inspected.pct + "% on " + C.usDate(inspected.date) : "") }), saleKey(ctx)], "five"),
      el("div", { class: "side" },
        el("div", { class: "stack" }, U.box("schedule", { title: title, corner: U.toggle([["all", "Full schedule"], ["near", "Next 3 weeks"]], view, function (k) { st.schedView = k; ctx.render(); }, "How much of the schedule") },
          el("div", { class: "keyline" }, key(ctx, view === "near"), view === "all" ? el("span", { class: "sm mut", text: "Click a phase to open it" }) : null), gantt(ctx, { near: view === "near" }), tieChart(ctx)),
          U.box("schedule_detail", { title: "The detail behind the schedule", cls: "ref", tag: U.tagFor("schedule_money") },
          U.fold("sched-lines", "Line by line: " + s.lines.length + " lines, their subs and dates", function () { return linesCard(ctx); }),
          U.fold("sched-money", "The schedule against the money plan, and what one more month costs", function () { return moneyPlanCard(ctx); }),
          U.fold("sched-monthly", "Planned spend against paid, month by month", function () { return monthlyPart(ctx); }),
          U.fold("sched-tie", "Budget tied to schedule lines", function () { return tieCard(ctx); }))),
        el("div", { class: "stack" }, nearCard(ctx), decisionsCard(ctx)))
    ];
  };
})();
