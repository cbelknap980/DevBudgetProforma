/* Overview, Budget, Contract, Draws, Loan, Overruns and risks. Every figure here was worked out by the builder: these screens
   only lay it out. Names of people and companies come from the data file (ctx.N), never from this file. */
(function () {
  "use strict";
  var C = window.BudgetCore, U = window.BudgetUI, X = window.BudgetCharts, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, usd = U.usd, th = U.th, td = U.td, num = U.num;

  function leadLabel(ctx, key, alt) { var t = ctx.tabOf(key); return (t && (alt && t[alt] || t.lead)) || ""; }
  function prev(ctx) { return ctx.data.previous && ctx.data.previous.headline ? ctx.data.previous : null; }
  function wasOf(ctx, key, kind) {
    var p = prev(ctx);
    return U.was(ctx.data.headline[key], p ? p.headline[key] : null, p ? p.as_of : null, kind || "money");
  }
  function overPill(over) {
    if (over >= 100) return U.pill("warn", "Over");
    if (over <= -100) return U.pill("good", "Under");
    return U.pill("good", "On budget");
  }
  function overWords(over, budget) {
    var w = U.together(budget + over, [budget, over]);
    if (over >= 100) return w(over) + " over the " + w(budget) + " budget";
    if (over <= -100) return w(-over) + " under the " + w(budget) + " budget";
    return "On the " + usd(budget) + " budget";
  }
  function finishedWords(f) { return f ? "Finished, said " + f.who + " on " + C.usDate(f.date) + " (" + f.source + ")" : ""; }
  /** The finished mark on a contract line, with who said so and when in view. */
  function finishedMark(f) { return U.mini(f ? "finished: " + f.who + ", " + C.usDate(f.date) : "finished", "good", finishedWords(f)); }
  function payTable(lines, sortId) {
    if (!lines || !lines.length) return U.note("No payments on file.");
    return U.table("tight", [th("Date", false, null, "date"), th("Paid to"), th("Amount", true), th("Note")],
      lines.map(function (p) { return el("tr", null, U.dateTd(p.d), td(p.p), num(p.v), td(p.n, "quiet")); }), sortId);
  }

  // ---------------------------------------------------------------- the schedule lead, shared by Overview and Schedule
  /** The Schedule tab's lead number, in both states: plan only, and with a newer schedule loaded. */
  T.scheduleLead = function (ctx) {
    var s = ctx.data.schedule, t = ctx.tabOf("schedule") || {};
    if (s.plan_only) return { label: t.lead_plan_only || t.lead, big: U.days(s.days_left, "working day left in the plan", "working days left in the plan"), n: s.days_left, neg: false,
      line: "The plan finishes " + C.usDate(s.plan.finish) + ". Counted from the day after " + C.usDate(ctx.data.meta.as_of) + ".", planOnly: true };
    var d = s.days_behind, cal = s.calendar_days_behind;
    var big = d === null || d === undefined ? U.days(Math.abs(cal), "calendar day ", "calendar days ") + (cal > 0 ? "behind" : cal < 0 ? "ahead" : "on the plan")
      : d > 0 ? U.days(d, "working day behind", "working days behind") : d < 0 ? U.days(-d, "working day ahead", "working days ahead") : "On the plan";
    return { label: t.lead, big: big, n: d, neg: (d === null || d === undefined ? cal : d) > 0,
      line: "Finish " + C.usDate(s.newest.finish) + " against " + C.usDate(s.plan.finish) + " in the plan." + (d === null || d === undefined ? " The schedule's list of working days does not reach both dates, so working days cannot be counted." : ""), planOnly: false };
  };

  /** Plan against newest, as bars on one time axis. lines: schedule lines; today: the date of the numbers. */
  T.gantt = function (ctx, lines, max, onSchedule) {
    var s = ctx.data.schedule, show = lines.slice(0, max);
    if (!show.length) return U.note("No schedule lines to show.");
    show.sort(function (a, b) { var x = a.plan_start || a.start || "", y = b.plan_start || b.start || ""; return x < y ? -1 : x > y ? 1 : 0; });
    var t0 = Infinity, t1 = -Infinity;
    function day(iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000; }
    show.forEach(function (l) { [l.plan_start, l.plan_finish, l.start, l.finish].forEach(function (d) { if (d) { t0 = Math.min(t0, day(d)); t1 = Math.max(t1, day(d) + 1); } }); });
    var today = day(ctx.data.meta.as_of);
    t0 = Math.min(t0, today - 1); t1 = Math.max(t1, today + 2);
    var span = Math.max(1, t1 - t0);
    function bar(cls, a, b, tip) {
      if (!a || !b) return null;
      return el("div", { class: "gbar " + cls, title: tip, style: "left:" + ((day(a) - t0) / span * 100).toFixed(2) + "%;width:" + Math.max(0.6, (day(b) + 1 - day(a)) / span * 100).toFixed(2) + "%" });
    }
    var rows = show.map(function (l) {
      return el("div", { class: "grow" }, el("div", { class: "gname", title: l.name + (l.sub ? ", " + l.sub : ""), text: l.name }),
        el("div", { class: "gtrack" },
          bar("plan", l.plan_start, l.plan_finish, "Plan: " + C.usDate(l.plan_start) + " to " + C.usDate(l.plan_finish)),
          s.plan_only ? null : bar("new" + (l.late ? " late" : ""), l.start, l.finish, "Newest: " + C.usDate(l.start) + " to " + C.usDate(l.finish) + (l.late ? ". Late to start." : ""))));
    });
    var mark = el("div", { class: "gtoday", style: "left:" + ((today - t0) / span * 100).toFixed(2) + "%", title: "The date of the numbers, " + C.usDate(ctx.data.meta.as_of) });
    // one tick for each month on the axis, named below the bars; every third month when the axis is long
    var ticks = [], first = new Date(t0 * 86400000), y = first.getUTCFullYear(), m = first.getUTCMonth(), months = Math.round(span / 30.4), every = months > 14 ? 3 : 1;
    var NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    for (var k = 0; k < 400; k++) {
      var at = Date.UTC(y, m, 1) / 86400000;
      if (at > t1) break;
      if (at >= t0 && m % every === 0) ticks.push(el("div", { class: "gtick", style: "left:" + ((at - t0) / span * 100).toFixed(2) + "%" }, el("span", { text: NAMES[m] + (m === 0 || !ticks.length ? " " + y : "") })));
      m++; if (m > 11) { m = 0; y++; }
    }
    return el("div", { class: "gantt" + (s.plan_only ? " planonly" : "") }, el("div", { class: "grows" }, rows, el("div", { class: "goverlay" }, ticks, mark)),
      el("div", { class: "glegend" }, el("span", { class: "key plan", text: "Plan (" + C.usDate(s.plan.date) + ")" }), s.plan_only ? null : el("span", { class: "key new", text: "Newest (" + C.usDate(s.newest.date) + ")" }),
        !s.plan_only && show.some(function (l) { return l.late; }) ? el("span", { class: "key late", text: "Late to start" }) : null,
        el("span", { class: "key today", text: "Date of the numbers" }), !onSchedule && s.lines.length > show.length ? U.tabLink("All " + s.lines.length + " lines", "schedule") : null));
  };
  /** The lines worth a look now: under way, late to start, or next to start. */
  T.linesNow = function (ctx) {
    var s = ctx.data.schedule, asOf = ctx.data.meta.as_of;
    var real = s.lines.filter(function (l) { return l.match !== "dropped" && (l.start || l.plan_start); });
    var now = real.filter(function (l) { return l.state === "under_way" || l.late; });
    var next = real.filter(function (l) { return l.state === "not_started" && !l.late; }).sort(function (a, b) { return (a.start || a.plan_start) < (b.start || b.plan_start) ? -1 : 1; });
    var done = real.filter(function (l) { return l.state === "done"; }).sort(function (a, b) { return (a.finish || a.plan_finish) > (b.finish || b.plan_finish) ? -1 : 1; });
    return s.plan_only ? real.filter(function (l) { return (l.plan_finish || "") >= asOf; }).concat(done) : now.concat(next).concat(done);
  };

  // ---------------------------------------------------------------- overview
  function meterRow(label, share, text, tip, over, howTerm) {
    return el("div", { class: "mrow", title: tip || null }, el("div", { class: "mlabel" }, howTerm ? U.how(howTerm, label) : label), U.meter(share, over, share === null || share === undefined ? null : C.percent(share, 0)), el("div", { class: "mval", text: text }));
  }
  /** What moved since the build before: each change names what changed and by how much. */
  function changedLine(ctx) {
    var p = prev(ctx), h = ctx.data.headline;
    if (!p) return el("p", { class: "changed", text: "This is the first build, so there is nothing to compare with yet." });
    var parts = [];
    [["expected", "Expected cost at completion is"], ["paid", "Paid is"], ["contract_billed", "Billed on the contract is"], ["loan_balance", "The loan balance is"], ["priced_overruns", "Priced overruns are"]].forEach(function (k) {
      var was = p.headline[k[0]], now = h[k[0]];
      if (was === undefined || was === null || was === now) return;
      parts.push(k[1] + " " + (now > was ? "up " : "down ") + usd(Math.abs(now - was)) + ", to " + usd(now) + ".");
    });
    var had = p.headline.days_behind !== undefined && p.headline.days_behind !== null, has = h.days_behind !== undefined && h.days_behind !== null;
    if (had && has && p.headline.days_behind !== h.days_behind)
      parts.push("The schedule moved from " + p.headline.days_behind + " to " + h.days_behind + " working days behind.");
    // the first schedule newer than the plan: the build before had no days to compare with, and that is news
    if (!had && !ctx.data.schedule.plan_only) {
      var now = T.scheduleLead(ctx).big;
      parts.push("At the build before only the plan was loaded. The newest schedule now reads " + now.charAt(0).toLowerCase() + now.slice(1) + ".");
    }
    if (had && ctx.data.schedule.plan_only) parts.push("No schedule newer than the plan is loaded now.");
    // with nothing to report, the line names what it compared: it does not look at anything else
    var compared = "expected cost at completion, paid, billed on the contract, the loan balance" + (had && has ? ", priced overruns or the schedule's working days behind" : " or priced overruns");
    return el("p", { class: "changed", id: "ov-changed" }, el("b", { text: "Since the build of " + C.usDate(p.as_of) + ": " }), parts.length ? parts.join(" ") : "no change in " + compared + ".");
  }
  T.overview = function (ctx) {
    var D = ctx.data, h = D.headline, s = D.schedule, L = D.loan, small = window.innerHeight < 860;
    var needs = ctx.checks.filter(function (c) { return c.level !== "look"; }), maxNeeds = small ? 3 : 6;
    var cont = L.contingency, moved = cont.original - cont.left;
    var left = el("section", { class: "card ov-main" },
      el("h2", { class: "lead-label", text: leadLabel(ctx, "overview") }),
      el("div", { class: "hero big", id: "lead-overview", title: U.exact(h.expected), text: U.usdPlain(h.expected) }),
      wasOf(ctx, "expected"),
      el("p", { class: "ov-over" }, overPill(h.over), " ", el("b", { text: overWords(h.over, h.budget) }), " ", U.how("Expected cost at completion", "How it is worked out")),
      el("div", { class: "meters" },
        meterRow("Paid", h.pct_paid, usd(h.paid) + " of " + usd(h.expected), "Paid of expected cost at completion. Newest payment line " + C.usDate(D.meta.newest_payment) + ".", false, "Percent paid"),
        meterRow("Billed on the contract", h.contract_pct, usd(h.contract_billed) + " of " + usd(h.contract_estimate), "Billed of the contract estimate with signed changes.", h.contract_billed > h.contract_estimate, "Billed"),
        meterRow("Loan drawn", h.loan_pct, usd(h.loan_balance) + " of " + usd(h.loan_amount), "The loan balance, interest included, of the loan amount.", false, "Loan"),
        meterRow("Contingency used", cont.original ? moved / cont.original : null, usd(moved) + " of " + usd(cont.original), "The bank's contingency line: what has been moved out of it.", false, "Bank contingency"),
        meterRow("Time used, to " + C.usDate(D.meta.as_of), h.time_used, s.time_used_days + " of " + s.time_whole_days + " working days", "Working days from the plan's start through " + C.usDate(D.meta.as_of) + ", of the working days to the newest schedule's finish.", false, "Time used")),
      changedLine(ctx),
      el("div", { class: "needs" }, el("h3", { text: "Needs you" }),
        needs.length ? el("ul", null, needs.slice(0, maxNeeds).map(function (c) {
          return el("li", null, el("button", { type: "button", class: "link need", "data-tab": c.tab || "check", onclick: function () { ctx.go(c.tab && ctx.tabOf(c.tab) ? c.tab : "check"); } }, el("b", { text: c.title + "." }), " " + c.fix));
        })) : U.note("Nothing is waiting on you."),
        needs.length > maxNeeds ? U.tabLink("and " + (needs.length - maxNeeds) + " more on Things to check", "check") : null));

    var sl = T.scheduleLead(ctx), ganttRows = small ? 4 : 10;
    var schedule = el("section", U.clickable("card ov-sched click", function () { ctx.go("schedule"); }),
      el("h3", { text: "Schedule against the plan" }),
      el("div", { class: "hero mid" + (sl.neg ? " neg" : ""), id: "ov-schedule", text: sl.big }),
      el("p", { class: "sub", text: sl.line + (sl.planOnly ? " Plan only: no newer schedule is loaded." : "") }),
      T.gantt(ctx, T.linesNow(ctx), ganttRows));

    return el("div", { class: "ov-grid" }, left, el("div", { class: "ov-right" }, schedule, T.saleCard ? T.saleCard(ctx, small) : null));
  };

  // ---------------------------------------------------------------- budget
  function rowMarks(r) {
    return [r.finished ? U.mini("finished", "good", finishedWords(r.finished_by)) : null, r.est ? U.estMark("Not confirmed. " + (r.note || ""), "not confirmed") : null,
      (r.unconfirmed_checks || []).map(function (t) { return U.estMark(t + ", not confirmed. See Things to check.", "not confirmed"); }),
      r.allowance ? U.mini("allowance") : null, r.deposit ? U.mini("deposit", "", "Only what the holder keeps is a cost. The rest comes back and sits apart, under the table.") : null];
  }
  function openBudgetRow(ctx, r) {
    var D = ctx.data, lines = D.contract.lines.filter(function (l) { return l.row === r.key; }), rW = U.together(r.expected, [r.paid, r.left]);
    ctx.openDrill({ title: r.label, sub: "Budget " + usd(r.budget) + ", paid " + rW(r.paid) + ", left to pay " + rW(r.left) + ", expected at completion " + rW(r.expected), body: function () {
      var aW = r.allowance ? U.together(r.budget, [r.allowance.net_overrun, r.expected]) : null;
      return [
        r.finished ? U.note(finishedWords(r.finished_by) + ". A finished row is expected to cost what was paid on it.") : U.note("Open. An open row counts at the larger of what is paid and its budget plus any priced overrun on it."),
        r.note ? U.note(r.note) : null,
        r.allowance ? U.note("The allowance is its budget less the net overrun on the hard cost it covers: " + aW(r.allowance.net_overrun) + " of overrun against " + aW(r.budget) + ", so " + aW(r.expected) + " of it is still expected to be spent.") : null,
        (r.deposit || []).map(function (d) {
          var dW = U.together(d.amount, [d.kept_expected, d.comes_back]);
          return U.note(dW(d.amount) + " paid to " + d.holder + " on " + C.usDate(d.paid_on) + ". Kept so far " + usd(d.kept_so_far) + "; expected to be kept " + dW(d.kept_expected) + (d.growing ? ", still growing because no release date is on file" : d.release_date ? ", counted through " + C.usDate(d.release_date) : "") + ". " + dW(d.comes_back) + " comes back. Terms: " + d.terms_source + ".");
        }),
        lines.length ? [el("h4", { text: "Contract lines under this row" }), U.table("tight", [th("Line"), th("Estimate", true), th("Paid", true), th("Left to pay", true), th("Expected", true), th("Over", true, null, "signed")],
          lines.map(function (l) { return el("tr", null, el("td", null, el("span", { class: "code", text: l.code + " " }), l.line, l.finished ? finishedMark(l.finished_by) : null), num(l.revised), num(l.paid), num(l.left_to_pay), num(l.forecast), U.overTd(l.over)); }), "drill-lines")] : null,
        el("h4", { text: "Payments counted to this row" }), payTable(r.detail, "drill-pay")];
    } });
  }
  T.budget = function (ctx) {
    var D = ctx.data, B = D.budget, h = D.headline, open = ctx.state.open;
    var head = [th("Budget row"), th("Budget", true), th("Paid", true), th("Left to pay", true), th("Expected at completion", true), th("Over or under", true, "Expected at completion less the budget.", "signed"), th("Paid of expected", true), th("Finished, who said so and when")];
    var rows = [], all = !!open["budget-all"];
    B.groups.forEach(function (g) {
      var isOpen = all || open["bg-" + g.key] !== false;
      if (!all) rows.push(U.row("group click", function () { open["bg-" + g.key] = !isOpen; ctx.render(); },
        el("td", { title: g.explain }, U.caret(isOpen), g.label, el("span", { class: "sub-count", text: " " + g.rows.length })), num(g.budget), num(g.paid), num(g.left), num(g.expected), U.overTd(g.over), U.pctTd(g.pct), td("")));
      if (isOpen) g.rows.forEach(function (r) {
        rows.push(U.row("child click" + (r.over >= 100 ? " isover" : ""), function () { openBudgetRow(ctx, r); },
          el("td", { "data-row": r.key }, r.label, rowMarks(r), U.more()), num(r.budget), num(r.paid), num(r.left), num(r.expected), U.overTd(r.over), U.pctTd(r.pct),
          td(r.finished_by ? r.finished_by.who + ", " + C.usDate(r.finished_by.date) : "", "quiet", r.finished_by ? r.finished_by.source : null)));
      });
    });
    rows.push(el("tr", { class: "total" }, td("Total"), num(B.budget), num(B.paid), num(B.left), num(B.expected), U.overTd(B.over), U.pctTd(B.pct), td("")));
    var overRows = [], three = U.together(h.expected, [h.paid, h.left]);
    B.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.over >= 100) overRows.push(r); }); });
    var deposits = B.deposits || [];
    return [
      U.lead({ label: leadLabel(ctx, "budget"), big: usd(h.left), was: wasOf(ctx, "left"),
        chips: [overPill(h.over), el("span", { class: "chip", text: overWords(h.over, h.budget) })],
        explain: "Left to pay is expected cost at completion (" + U.plain(three(h.expected)) + ") less what is paid (" + U.plain(three(h.paid)) + ")" + (three.cents ? ", " + three(h.left) : "") + ". " + (ctx.W.budget_explain || ""),
        side: [U.how("Left to pay"), overRows.length ? U.tabLink(C.plural(overRows.length, "row is", "rows are") + " over budget: see Overruns and risks", "overruns") : null] }),
      U.card(null, "Pick a group to open it, and a row to see its payments. In Every row, a click on a column name sorts all the rows together.",
        el("div", { class: "cardbar" }, U.toggle([["g", "Groups"], ["a", "Every row"]], all ? "a" : "g", function (v) { open["budget-all"] = v === "a"; ctx.state.sort.budget = null; ctx.render(); }, "Groups or every row")),
        U.table("budget", head, rows, "budget", all, { cents: C.roundingBreaks(B, function (n) { return n.groups || n.rows; }, ["budget", "paid", "left", "expected", "over"], [["budget", "over", "expected"], ["paid", "left", "expected"]]) })),
      deposits.length ? U.card("Deposits that come back", "Money out that comes back. It is in no cost total: only what the holder keeps is a cost, and that part is in its row above.",
        U.table("tight", [th("Held by"), th("Paid", true), th("Paid on", false, null, "date"), th("Kept so far", true), th("Expected to be kept", true), th("Comes back", true), th("Release date", false, null, "date"), th("Terms")],
          deposits.map(function (d) {
            return el("tr", { "data-deposit": d.row }, td(d.holder), num(d.amount), U.dateTd(d.paid_on), num(d.kept_so_far), num(d.kept_expected), num(d.comes_back),
              d.release_date ? U.dateTd(d.release_date) : td("none on file, still growing", "missing"), td(d.terms_source, "quiet"));
          }).concat([el("tr", { class: "total" }, td("Out now, to come back"), num(B.deposits_out), td(""), td(""), td(""), num(B.deposits_back), td(""), td(""))]), "deposits")) : null
    ];
  };

  // ---------------------------------------------------------------- contract
  function openLine(ctx, l, inside) {
    var D = ctx.data;
    ctx.openDrill({ title: l.code + " " + l.line, sub: "Estimate " + usd(l.revised) + ", billed " + usd(l.billed) + ", expected at completion " + usd(l.forecast), body: function () {
      return [
        l.finished ? U.note(finishedWords(l.finished_by) + ".") : U.note("Open. An open line counts at the larger of what is billed and its estimate plus any priced overrun on it."),
        l.note ? U.note(l.note) : null,
        U.facts([["Original estimate", usd(l.control)], l.signed ? ["Signed changes", usd(l.signed, { plus: true })] : null, l.priced ? ["Priced, not signed", usd(l.priced, { plus: true })] : null,
          ["Billed", usd(l.billed)], ["Paid", usd(l.paid)], l.waiting ? ["Billed, waiting to be paid", usd(l.waiting)] : null, ["Left to pay", usd(l.left_to_pay)], ["Over its estimate", usd(l.over)]]),
        el("h4", { text: "Billed by draw" }),
        U.table("tight", [th("Draw"), th("Date", false, null, "date"), th("Billed", true)], D.draws.map(function (d, i) { return l.draws[i] ? el("tr", null, td(d.label), U.dateTd(d.date), num(l.draws[i])) : null; }), "drill-draws")];
    } }, inside);
  }
  T.contract = function (ctx) {
    var D = ctx.data, K = D.contract, t = K.totals, open = ctx.state.open, kW = U.together(t.forecast, [t.control, t.signed, t.priced]);
    var head = [th("Line"), th("Estimate", true, "The contract estimate with signed changes."), th("Billed", true), th("Left on the estimate", true, "Estimate less billed. This is not left to pay: it leaves out priced overruns."), th("Billed of estimate", true),
      th("Expected at completion", true), th("Over", true, "Expected at completion less the estimate.", "signed")];
    var rows = [], all = !!open["contract-all"];
    K.divisions.forEach(function (d) {
      var isOpen = all || !!open["cd-" + d.code];
      if (!all) rows.push(U.row("group click", function () { open["cd-" + d.code] = !isOpen; ctx.render(); },
        el("td", null, U.caret(isOpen), d.code + " " + d.name, el("span", { class: "sub-count", text: " " + d.count })), num(d.revised), num(d.billed), num(d.left), U.pctTd(d.pct), num(d.forecast), U.overTd(d.over)));
      if (isOpen) K.lines.filter(function (l) { return l.div === d.code; }).forEach(function (l) {
        rows.push(U.row("child click" + (l.over >= 100 ? " isover" : ""), function () { openLine(ctx, l); },
          el("td", null, el("span", { class: "code", text: l.code + " " }), l.line, l.finished ? finishedMark(l.finished_by) : null, l.billed > l.revised ? U.mini("billed past its estimate", "bad") : null, U.more()),
          num(l.revised), num(l.billed), num(l.left), U.pctTd(l.pct), num(l.forecast), U.overTd(l.over)));
      });
    });
    rows.push(el("tr", { class: "total" }, td("Total"), num(t.revised), num(t.billed), num(t.left), U.pctTd(t.pct), num(t.forecast), U.overTd(t.over)));
    return [
      U.lead({ label: leadLabel(ctx, "contract"), big: usd(t.billed), was: wasOf(ctx, "contract_billed"),
        chips: [el("span", { class: "chip", text: "of " + usd(t.revised) + " (" + C.percent(t.pct, 1) + ")" })],
        explain: (ctx.W.contract_explain || "") + " Through " + D.last_draw.label + " of " + C.usDate(D.last_draw.date) + ".",
        side: [U.how("The contract"), U.facts([["Original estimate", kW(t.control)], ["Signed changes", kW(t.signed, { plus: true })], ["Priced, not signed", kW(t.priced, { plus: true })], ["Expected at completion", kW(t.forecast)]], "row")] }),
      U.card(null, "Click a division to see its lines, and a line to see what each draw billed on it. In Every line, a click on a column name sorts all the lines together.",
        el("div", { class: "cardbar" }, U.toggle([["d", "By division"], ["a", "Every line"]], all ? "a" : "d", function (v) { open["contract-all"] = v === "a"; ctx.state.sort.contract = null; ctx.render(); }, "By division or every line")),
        U.table("contract", head, rows, "contract", all, { cents: C.roundingBreaks({ revised: t.revised, billed: t.billed, left: t.left, forecast: t.forecast, over: t.over, top: true },
          function (n) { return n.top ? K.divisions : n.count !== undefined ? K.lines.filter(function (l) { return l.div === n.code; }) : null; }, ["revised", "billed", "left", "forecast", "over"], [["billed", "left", "revised"], ["revised", "over", "forecast"]]) }))
    ];
  };

  // ---------------------------------------------------------------- draws
  function openDraw(ctx, d) {
    var total = d.lines_total || 1;
    ctx.openDrill({ title: d.label, sub: (d.date ? C.usDate(d.date) + ". " : "") + "Billed " + usd(d.total) + ". " + (d.note || ""), body: function () {
      return [el("h4", { text: "Lines billed in this draw" }),
        U.table("tight", [th("Line"), th("Billed", true), th("Share of the draw", true)],
          d.lines.slice().sort(function (a, b) { return b.v - a.v; }).map(function (l) {
            var full = ctx.data.contract.lines.filter(function (x) { return x.code === l.code; })[0];
            var cells = [el("td", null, el("span", { class: "code", text: l.code + " " }), l.line, full ? U.more() : null), num(l.v), U.pctTd(l.v / total, 1)];
            return full ? U.row("click", function () { openLine(ctx, full, true); }, cells) : el("tr", null, cells);
          })
            .concat([el("tr", { class: "total" }, td("Total"), num(d.lines_total), U.pctTd(1, 1))]), "drill-dl"),
        el("h4", { text: "Payments for this draw" }), payTable(d.payments, "drill-dp")];
    } });
  }
  T.draws = function (ctx) {
    var D = ctx.data, last = D.draws[D.draws.length - 1], bank = {};
    D.loan.bank_draws.forEach(function (b) { bank[b.name] = b; });
    var statusWords = { paid: "Paid", waiting: "Billed, waiting to be paid", "part paid": "Paid in part" };
    var head = [th("Draw"), th("Date", false, null, "date"), th("Asked", true, "What the draw billed, from the worksheet."), th("Bank draw that funded it"), th("Bank draw amount", true, "The whole bank draw, which can cover more than this draw."), th("Paid", true), th("Status"),
      th("Billed to date", true), th("Of the contract", true), th("Bank's inspection", true, "The bank inspector's percent complete for this draw, when the bank's report gives one.")];
    var rows = D.draws.map(function (d) {
      var b = bank[d.bank_draw];
      return U.row("click", function () { openDraw(ctx, d); }, el("td", null, d.label, U.more()), U.dateTd(d.date), num(d.total), td(d.bank_draw || (d.n === 0 ? "none: paid before the loan" : "")), b ? num(b.v) : td("", "quiet"), num(d.paid),
        el("td", null, d.status === "paid" ? U.mini("paid", "good") : U.mini(statusWords[d.status] || d.status, "warn")), num(d.running), U.pctTd(d.pct, 1),
        d.inspection_pct === null || d.inspection_pct === undefined ? td(d.n === 0 ? "" : U.MISSING, "num missing", "The bank's report gives no inspection percent for this draw.") : el("td", { class: "num", "data-v": d.inspection_pct, text: d.inspection_pct + "%" }));
    });
    var p = prev(ctx), sameDraw = p && p.headline.last_draw_label === D.headline.last_draw_label;
    return [
      U.lead({ label: leadLabel(ctx, "draws"), big: usd(last.total),
        was: !p ? U.was(1, null) : sameDraw ? el("p", { class: "was", text: "Still " + last.label + ", as at the build before on " + C.usDate(p.as_of) + "." })
          : el("p", { class: "was", text: "At the build before, on " + C.usDate(p.as_of) + ", the latest was " + (p.headline.last_draw_label || "an earlier draw") + " at " + U.plain(usd(p.headline.last_draw_total)) + "." }),
        chips: [el("span", { class: "chip", text: last.label + (last.date ? ", " + C.usDate(last.date) : "") }), last.status === "paid" ? U.pill("good", "Paid") : U.pill("warn", statusWords[last.status] || last.status)],
        explain: ctx.W.draws_explain || "", side: U.how("Draw") }),
      U.card(null, "Click a draw to see its lines and the payments for it.", U.table("draws", head, rows, "draws")),
      U.card("Billed in each draw", null, X.chart({ kind: "columns", labels: D.draws.map(function (d) { return d.label; }), fmt: U.usdPlain, title: "Billed in each draw", height: window.innerHeight < 860 ? 150 : 210,
        series: [{ name: "Billed", color: X.colors.blue, values: D.draws.map(function (d) { return d.total; }) }], upto: D.draws.length }))
    ];
  };

  // ---------------------------------------------------------------- loan
  T.loan = function (ctx) {
    var D = ctx.data, L = D.loan, h = D.headline, S = L.slack, after = S.after_priced, open = ctx.state.open, P = D.proforma;
    var base = ((P.cases[String(P.opens_on)] || {}).base || {})[P.lead] || null;
    var shortTotal = L.short_lines.reduce(function (a, x) { return a + x.short; }, 0);
    var head = [th("Bank line"), th("Bank budget", true), th("Funded", true), th("Left on the bank's line", true), th("Left to pay on it", true, "Left to pay on the contract lines and budget rows that draw on this bank line: expected cost at completion less paid."),
      th("Cover", true, "Left on the bank's line less left to pay on it. A minus means the line is short.", "signed"), th("Funded of budget", true)];
    var showAll = !!open["loan-all"], lines = L.lines.filter(function (x) { return showAll || x.to_pay !== null; });
    var rows = lines.map(function (x) {
      return el("tr", { class: x.cover !== null && x.cover < 0 ? "isover" : null }, el("td", null, el("span", { class: "code", text: x.code + " " }), x.item), num(x.budget_after), num(x.funded_after), num(x.left),
        x.to_pay === null ? td("", "quiet") : num(x.to_pay), x.cover === null ? td("", "quiet") : num(x.cover, { plus: true, cls: x.cover < 0 ? "over" : "" }), U.pctTd(x.pct));
    });
    var offLine = [];
    D.budget.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.bank_why && r.left > 0) offLine.push(r); }); });
    var walk = U.table("tight walk", [th("From loan left to draw to slack"), th("Amount", true)], S.walk.map(function (w) {
      return el("tr", { class: w.kind === "end" ? "total" : null, title: w.note || null }, el("td", null, w.label, w.est ? U.estMark("Not confirmed.", "not confirmed") : null), num(w.v, { plus: w.kind !== "start" && w.kind !== "end" }));
    }));
    var moves = L.contingency.moves, movedSum = moves.reduce(function (a, m) { return a + m.v; }, 0);
    var slackW = U.together(S.slack, [after.v, -after.pressure]), resW = U.together(L.interest.reserve, [L.interest.left, L.interest.used, L.interest.unconfirmed || 0]), loanW = U.together(L.amount, [L.left_to_draw, L.balance]);
    return [
      U.lead({ label: leadLabel(ctx, "loan"), big: usd(L.left_to_draw), was: wasOf(ctx, "loan_left"),
        chips: [el("span", { class: "chip", title: "The balance holds " + U.exact(L.drawn) + " of draws and " + U.exact(L.interest.used) + " of interest charged. " + (L.interest_unconfirmed ? U.exact(L.interest_unconfirmed) + " more was added to the loan and looks like interest, but is not confirmed and is not in the balance yet." : "Nothing is waiting to be confirmed."),
          text: loanW(L.balance) + " drawn of " + loanW(L.amount) + " (" + C.percent(L.pct, 1) + ")" })],
        explain: ctx.W.loan_explain || "", side: U.how("Loan") }),
      el("div", { class: "tiles" },
        el("div", { class: "tile" + (after.v < 0 ? " bad" : "") }, el("div", { class: "tile-label", text: after.v < 0 ? "Loan shortfall after priced overruns" : "Slack left after priced overruns" }),
          el("div", { class: "tile-value", id: "loan-shortfall", text: usd(Math.abs(after.v)) }),
          el("p", { class: "sub", text: "Slack of " + U.plain(slackW(S.slack)) + " less " + U.plain(slackW(-after.pressure)) + " of priced overruns the loan would pay" + (slackW.cents ? ", " + slackW(after.v) : "") + ". This is the bank's side: the allowance is not in the bank's budget." }), U.how("Loan shortfall")),
        el("div", { class: "tile" }, el("div", { class: "tile-label", text: "Cash calls before the sale, base case, if the whole allowance is spent" }),
          el("div", { class: "tile-value", text: base && !base.missing ? usd(base.calls) : U.MISSING }),
          el("p", { class: "sub", text: "From Pro-forma, at the sale price of " + U.plain(usd(P.opens_on)) + ": the job at expected cost at completion, loan first, then cash calls. It counts what is left of the allowance as spent." }), U.tabLink("Open Pro-forma", "proforma")),
        el("div", { class: "tile" }, el("div", { class: "tile-label", text: "Bank contingency left" }), el("div", { class: "tile-value", text: usd(L.contingency.left) }),
          el("p", { class: "sub", text: "Of " + U.plain(usd(L.contingency.original)) + ". " + C.percent(L.contingency.share_of_contract_left, 1) + " of the contract still to bill." }), U.how("Bank contingency")),
        el("div", { class: "tile" }, el("div", { class: "tile-label", text: "Interest reserve left" }), el("div", { class: "tile-value", text: usd(L.interest.left) }),
          el("p", { class: "sub", text: U.plain(resW(L.interest.used)) + " charged so far of " + U.plain(resW(L.interest.reserve)) + (L.interest.unconfirmed ? ", and " + U.plain(resW(L.interest.unconfirmed)) + " more not confirmed" : "") + (resW.cents ? ", leaving " + resW(L.interest.left) : "") + "." }), U.how("Interest reserve"))),
      el("div", { class: "two wideleft" },
        U.card("Does the loan cover what is left to pay?", L.short_lines.length ? C.plural(L.short_lines.length, "bank line has", "bank lines have") + " less left than is left to pay on " + (L.short_lines.length === 1 ? "it" : "them") + ", short by " + U.plain(usd(shortTotal)) + " in all. The bank can move contingency to a short line."
          : "Every bank line has at least what is left to pay on it.",
          U.table("loanlines", head, rows, "loan", false, { ids: [[2, 3, 1], [4, 5, 3]] }),
          U.button(showAll ? "Show only lines with something left to pay" : "Show all " + L.lines.length + " bank lines", function () { open["loan-all"] = !showAll; ctx.render(); }, "link"),
          offLine.length ? el("div", { id: "loan-offline" }, el("p", { class: "sub", text: C.plural(offLine.length, "budget row has", "budget rows have") + " money left to pay and " + (offLine.length === 1 ? "draws" : "draw") + " on no bank line, so " + (offLine.length === 1 ? "it is" : "they are") + " not in the table above." }),
            U.table("tight", [th("Budget row"), th("Left to pay", true), th("Why it draws on no bank line")], offLine.map(function (r) { return el("tr", null, td(r.label), num(r.left), td(r.bank_why, "quiet")); }), "loan-offline")) : null),
        el("div", null, U.card("Slack: loan money nothing is waiting on", "Point at a row for where it comes from.", walk, U.how("Slack")),
          moves.length ? U.card("Moves out of the bank's contingency", "Shown to the cent so the moves add up to the total.", U.table("tight tothecent", [th("To"), th("When"), th("Amount", true)],
            moves.map(function (m) { return el("tr", { title: m.note || null }, td(m.to + " " + m.item), td(m.when), el("td", { class: "num", "data-v": m.v, text: "$" + C.money(m.v) })); })
              .concat([el("tr", { class: "total" }, td("Moved in all"), td(""), el("td", { class: "num", id: "moves-total", text: "$" + C.money(movedSum) }))]), "moves")) : null))
    ];
  };

  // ---------------------------------------------------------------- overruns and risks
  T.overruns = function (ctx) {
    var D = ctx.data, O = D.overruns, h = D.headline, S = D.schedule, after = D.loan.slack.after_priced, cushionW = U.together(D.loan.slack.slack, [after.v, O.loan_base]);
    var overRows = [];
    D.budget.groups.forEach(function (g) { g.rows.forEach(function (r) {
      if (r.over < 100) return;
      var covered = D.contract.lines.some(function (l) { return l.row === r.key; });
      overRows.push({ where: covered ? "Budget row, over by its contract lines" : "Budget row", name: r.label, over: r.over, key: r.key });
    }); });
    var overLines = O.over_lines.map(function (l) { return { where: "Contract line", name: l.code + " " + l.line, over: l.over, billed_over: l.billed_over }; });
    var lands = { contract: "A contract line", bank: "A bank line", owner: "Paid by you" };
    var priced = U.table("tight", [th("Priced overrun"), th("Amount", true), th("Lands on"), th("Status"), th("Source")], O.rows.map(function (r) {
      return el("tr", null, el("td", null, r.item, r.est ? U.estMark("An estimate, not confirmed in writing.", "estimate, not confirmed") : null), num(r.base), td((lands[r.lands_on] || r.lands_on) + (r.code ? " " + r.code : "")), td(r.status, "quiet"), td(r.source, "quiet"));
    }).concat([el("tr", { class: "total" }, td("Priced overruns in all"), num(O.all_base), td(""), td(""), td(""))]), "priced");
    var late = S.lines.filter(function (l) { return l.late; });
    // the lead is the bank's side only. Pro-forma costs the whole job, so say what it shows, or "Covered" here reads as no cash needed at all
    var P = D.proforma, base = ((P.cases[String(P.opens_on)] || {}).base || {})[P.lead] || null;
    var calls = !base || base.missing ? "" : base.calls > 0
      ? " Pro-forma's base case shows " + U.plain(usd(base.calls)) + " of cash calls before the sale, because it costs the job at expected cost at completion and counts what is left of the allowance as spent."
      : " Pro-forma's base case shows no cash calls before the sale.";
    return [
      U.lead({ label: leadLabel(ctx, "overruns"), big: usd(after.v), neg: after.v < 0, was: wasOf(ctx, "slack_after_priced"),
        chips: [after.v < 0 ? U.pill("bad", "The loan is short") : U.pill("good", "Covered")],
        explain: "The loan's slack (" + U.plain(cushionW(D.loan.slack.slack)) + ") less the priced overruns the loan would pay (" + U.plain(cushionW(O.loan_base)) + ")" + (cushionW.cents ? ", " + cushionW(after.v) : "") + ". A minus is a shortfall you and " + ctx.N.partner + " would cover in cash." + calls,
        side: [U.how("Overruns and risks"), U.facts([["Priced overruns", usd(O.all_base)], ["Of that, estimates not confirmed", usd(O.est_base)], ["Your allowance", usd(O.allowance)], ["Allowance still expected to be spent", usd(O.allowance_left)]], "row")] }),
      el("div", { class: "two" },
        el("div", null, U.card("Priced overruns", "Costs with a price that are not in the contract estimate or the budget yet.", priced),
          U.card("Costs not priced yet", "Known costs with no price. They are counted, never given an amount.",
            O.unpriced.length ? U.table("tight", [th("Cost"), th("Amount", true), th("Note")], O.unpriced.map(function (u) { return el("tr", null, td((u.code ? u.code + " " : "") + u.item), el("td", { class: "num missing unpriced", text: "not known" }), td(u.note, "quiet")); }), "unpriced") : U.note("None on file."))),
        el("div", null,
          U.card("Lines over budget", "Every contract line and budget row expected to finish over. A contract line more than " + U.plain(usd(O.line_limit)) + " over needs both you and " + ctx.N.partner + " to agree (" + O.line_limit_source + ").",
            overLines.length + overRows.length ? U.table("tight overlist", [th("What"), th("Line or row"), th("Over", true)], overLines.concat(overRows).map(function (x) {
              return el("tr", { "data-over": x.name }, td(x.where), el("td", null, x.name, x.billed_over ? U.mini("billed past its estimate", "bad") : null, x.over > O.line_limit && x.where === "Contract line" ? U.mini("needs both of you", "warn") : null), num(x.over));
            }), "overlist") : U.note("Nothing is expected to finish over.")),
          U.card("Schedule slip and what a month costs", null,
            U.facts([["Schedule", T.scheduleLead(ctx).big], ["Lines late to start", ctx.data.schedule.plan_only ? el("span", { class: "missing", id: "late-unknown", text: ctx.W.late_plan_only || "Not known yet" }) : String(late.length),
              "A line is late to start when it is at 0% in the newest schedule and its plan start has passed. With only the plan loaded that cannot be told."],
              ["One more month costs", [usd(O.month_cost), O.rate_placeholder ? U.estMark("The loan rate is a placeholder until a bank statement gives the real one.", "placeholder rate") : null], "One month of interest on the full loan at the rate in the inputs, plus the monthly holding cost."]]),
            U.tabLink("Open Schedule", "schedule"), " ", U.how("What one more month costs")))
      )];
  };
})();
