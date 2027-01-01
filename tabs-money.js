/* Overview, Budget, Draws and loan. Every figure here was worked out by the builder: these screens only lay it out. Names of
   people and companies come from the data file (ctx.N, ctx.W), never from this file. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, U = window.BudgetUI, X = window.BudgetCharts, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, usd = U.usd, th = U.th, td = U.td, num = U.num;

  function day(iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000; }
  function lower(t) { return t.charAt(0).toLowerCase() + t.slice(1); }
  function upper(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  /** The whole budget as a tree with the dollars each row shows, worked out once for each data file. */
  T.costs = function (ctx) {
    if (ctx.costsFor !== ctx.data) {
      ctx.costsFor = ctx.data; ctx.costs = L.budgetTree(ctx.data);
      /* a lock whose line the published numbers now call finished has done its work */
      var Sd = window.BudgetSide, id = ctx.data.id, done = ctx.data.budget.lock ? L.locksDone(ctx.costs, Sd.locksOf(ctx.side(), id)) : [];
      if (done.length) ctx.mutateSide(function (x) { return Sd.settle(x, id, done); });
    }
    return ctx.costs;
  };
  /** The locks on Budget lines and what they come to. rules is null on numbers built before the lock, and then nothing is offered. */
  T.locked = function (ctx) {
    var D = ctx.data, rules = D.budget.lock || null, locks = rules ? window.BudgetSide.locksOf(ctx.side(), D.id) : {}, tree = T.costs(ctx), S = D.insight && D.insight.savings;
    return { rules: rules, locks: locks, savings: L.lockedSavings(tree, locks), list: L.lockList(tree, locks), possible: S ? L.possibleLess(S, locks) : null };
  };
  /** The key number for Locked savings, the same on Budget and on Risks and actions. Null with no line locked final. */
  T.lockedKey = function (ctx, id) {
    var K = T.locked(ctx);
    if (!K.rules || !K.savings.rows.length) return null;
    return U.key({ id: id, label: "Locked savings", tag: el("span", { class: "tag call", title: K.rules.savings, text: "Your call" }), value: U.usdPlain(K.savings.total), title: U.exact(K.savings.total), sub: C.plural(K.savings.rows.length, "line", "lines") + " locked final. " + K.rules.savings_note });
  };
  /** What a card says when the numbers on file were built before the card existed. */
  T.later = function () { return U.note("Shows after the next refresh. These numbers were built by an earlier version."); };

  function finishedWords(f) { return f ? "Finished, said " + f.who + " on " + C.usDate(f.date) + " (" + f.source + ")" : ""; }
  function finishedMark(f) { return U.mini(f ? "finished: " + f.who + ", " + C.usDate(f.date) : "finished", "good", finishedWords(f)); }
  function payTable(lines, sortId) {
    if (!lines || !lines.length) return U.note("No payments on file.");
    return U.table("tight", [th("Date", false, null, "date"), th("Paid to"), th("Amount", true), th("Note")],
      lines.map(function (p) { return el("tr", null, U.dateTd(p.d), td(p.p), num(p.v), td(p.n, "quiet")); }), sortId);
  }
  /** "$2,338 over" or "$2,338 under", in dollars as shown. */
  function overBy(dollars) { return dollars === 0 ? "On budget" : U.usdPlain(Math.abs(dollars) * 100) + (dollars > 0 ? " over" : " under"); }

  // ---------------------------------------------------------------- overview
  /** What moved since the build before: each change names what changed and by how much. */
  function changedLine(ctx) {
    var D = ctx.data, p = D.previous && D.previous.headline ? D.previous : null, h = D.headline;
    if (!p) return el("p", { class: "changed", id: "ov-changed", text: "This is the first build, so there is nothing to compare with yet." });
    var parts = [];
    [["expected", "EAC is"], ["paid", "Paid is"], ["contract_billed", "Billed on the contract is"], ["loan_balance", "The loan balance is"], ["priced_overruns", "Priced overruns are"]].forEach(function (k) {
      var was = p.headline[k[0]], now = h[k[0]];
      if (was === undefined || was === null || was === now) return;
      parts.push(k[1] + " " + (now > was ? "up " : "down ") + usd(Math.abs(now - was)) + ", to " + usd(now) + ".");
    });
    var had = p.headline.days_behind !== undefined && p.headline.days_behind !== null, has = h.days_behind !== undefined && h.days_behind !== null;
    if (had && has && p.headline.days_behind !== h.days_behind) parts.push("The schedule moved from " + p.headline.days_behind + " to " + h.days_behind + " working days behind.");
    // the first schedule newer than the plan: the build before had no days to compare with, and that is news
    if (!had && !D.schedule.plan_only) parts.push("At the build before only the plan was loaded. The newest schedule now reads " + lower(T.scheduleLead(ctx).big) + ".");
    if (had && D.schedule.plan_only) parts.push("No schedule newer than the plan is loaded now.");
    var compared = "EAC, paid, billed on the contract, the loan balance" + (had && has ? ", priced overruns or the schedule's working days behind" : " or priced overruns");
    return el("p", { class: "changed", id: "ov-changed" }, el("b", { text: "Since the build of " + C.usDate(p.as_of) + ": " }), parts.length ? parts.join(" ") : "no change in " + compared + ".");
  }

  /** The four update steps. Folding leaves one line that opens them again, and the choice is kept in the browser. */
  function strip(ctx) {
    var steps = ctx.data.update_steps, folded = !!ctx.store().strip;
    if (!steps || !steps.length) return null;
    function set(v) { ctx.mutate(function (s) { s.strip = v; return s; }); ctx.render(); }
    /* the locked lines that wait for the refresh are a block of their own under the steps, folded or not */
    if (folded) return el("section", { class: "card proc folded", "data-card": "steps" }, el("div", { class: "proc-row" }, el("b", { text: "To update the numbers" }), el("span", { class: "mut", text: steps.length + " steps" }), U.button("Show", function () { set(false); }, "link", "Show the steps")), lockStep(ctx));
    return el("section", { class: "card proc", "data-card": "steps" }, el("div", { class: "proc-row" }, el("b", { class: "proc-h", text: "To update" }), steps.map(function (x, i) {
      return [i ? el("span", { class: "ar", "aria-hidden": "true", text: "→" }) : null, el("div", { class: "st" }, el("span", { class: "n", text: String(i + 1) }), el("div", { class: "t" }, el("div", { class: "b", text: x.title }),
        el("div", { class: "sm mut" }, el("span", { class: "words", text: x.copy ? "\u201c" + x.text + "\u201d" : x.text }), x.copy ? [" ", U.button("Copy", function () { T.copyText(ctx, x.text, "Copied: " + x.text); }, "link copystep", "Copy these words")] : null)))];
    }), U.button("Hide", function () { set(true); }, "link", "Fold the steps to one line")), lockStep(ctx));
  }
  /** The lines locked final on the page, to hand to the next refresh: line and date, no amount. */
  function lockStep(ctx) {
    var K = T.locked(ctx);
    if (!K.rules || !K.list.keys.length) return null;
    /* only the locks the published numbers have not taken up yet */
    var text = window.BudgetSide.lockText(ctx.side(), ctx.data.id, K.list.labels).split("\n").filter(function (line) { return K.list.keys.some(function (k) { return line.slice(-k.length - 2) === "[" + k + "]"; }); }).join("\n");
    return el("div", { class: "locklist", id: "lock-list" }, el("b", { text: C.plural(K.list.keys.length, "line", "lines") + " locked final on Budget" }), el("span", { class: "sm mut", text: " Paste this with the update, and the refresh marks them finished. " }),
      U.button("Copy", function () { T.copyText(ctx, text, C.plural(K.list.keys.length, "locked line", "locked lines") + " copied."); }, "link copystep", "Copy the list: line and date, no amount"),
      el("ul", { class: "sm mut" }, K.list.keys.map(function (k) { return el("li", { "data-lock": k, text: K.list.labels[k] + ", locked " + C.usDate(K.locks[k].date) }); })));
  }
  T.steps = strip;

  function savingsWords(S) {
    var bits = [usd(S.confirmed) + " confirmed."];
    if (S.twice) bits.push(upper("costs that look counted twice ") + usd(S.twice) + (S.finished ? ", " : "."));
    if (S.finished) bits.push(U.days(S.finished_count, "line that looks", "lines that look") + " finished " + usd(S.finished) + ".");
    return bits.join(" ").replace(/, (\d)/, ", $1") + " Against it: " + C.plural(S.unpriced, "cost", "costs") + " with no price yet.";
  }
  function keys(ctx) {
    var D = ctx.data, h = D.headline, I = D.insight, s = D.schedule, t = T.costs(ctx).show, sl = T.scheduleLead(ctx), weeks = Math.floor((C.ageDays(s.newest.date, ctx.today()) || 0) / 7), n = I && I.interest, S = I && I.savings;
    var parts = n ? U.together(n.charged, [n.confirmed, n.unconfirmed]) : null;
    /* a row that a final lock covers is out of the possible total and count here too, as on Risks and actions: it shows once, as locked */
    var K = S ? T.locked(ctx) : null, allS = S;
    if (K && K.rules && K.possible) S = Object.assign({}, allS, { rows: K.possible.rows, possible: K.possible.total });
    var lockedWords = K && K.rules && K.possible && K.possible.less ? " " + U.usdPlain(K.possible.less) + " of these is on lines locked final and shows as Locked savings." : "";
    return U.band([
      U.key({ id: "eac", big: true, label: "EAC, expected final cost", tag: U.tagFor("eac"), value: U.dollarsOf(t.e), title: U.exact(h.expected),
        sub: [el("b", { class: t.vac < 0 ? "badt" : t.vac > 0 ? "goodt" : null, text: overBy(-t.vac) }), t.vac ? " the " : ", ", U.usdOf(t.b * 100, h.budget), " budget (BAC)"] }),
      U.key({ id: "etc", label: "Left to spend, ETC", tag: U.tagFor("etc"), value: U.dollarsOf(t.etc), title: U.exact(h.left), sub: [U.usdOf(t.p * 100, h.paid), " paid, " + C.percent(h.paid / h.budget, 0) + " of budget"] }),
      n ? U.key({ id: "interest", label: "Interest paid", tag: U.tagFor("interest_paid"), value: U.usdPlain(n.charged), title: U.exact(n.charged),
        sub: n.unconfirmed ? parts(n.unconfirmed) + " of it is on no statement" : "All of it is on the bank's report",
        more: (n.unconfirmed ? parts(n.confirmed) + " on the bank's report, " + parts(n.unconfirmed) + " looks like interest but is on no statement. " : "All of it is on the bank's report. ") + usd(n.forecast) + " forecast at " + C.percent(n.rate, 2) + (n.rate_est ? ", a placeholder rate" : "") }) : U.key({ id: "interest", label: "Interest paid", value: "\u2013", sub: "After the next refresh" }),
      S ? U.key({ id: "savings", label: "Possible savings", tag: U.tagFor("savings"), value: U.usdPlain(S.possible), title: U.exact(S.possible), asks: S.possible > 0, sub: [usd(S.confirmed) + " confirmed. ", S.possible ? U.button("See the " + C.plural(S.rows.length, "item", "items"), function () { ctx.state.open["c:savings"] = true; ctx.go("risks"); }, "link") : null], more: savingsWords(allS) + lockedWords }) : U.key({ id: "savings", label: "Possible savings", value: "\u2013", sub: I ? "No savings file is loaded" : "After the next refresh" }),
      U.key({ id: "finish", label: "Finish", tag: U.tagFor("finish"), value: C.usDate(s.newest.finish), tone: sl.neg ? "badt" : "", sub: (s.plan_only ? U.days(s.days_left, "working day", "working days") + " left, counted from " + T.md(D.meta.as_of) + ". " : sl.big + ". ") + (weeks >= 2 ? "Schedule is " + weeks + " weeks old" : "Schedule of " + C.usDate(s.newest.date)) }),
      T.profitKey ? T.profitKey(ctx) : null]);
  }

  /** Spending against the plan, by month. Plan leaves out the allowance not assigned to a line. */
  function spendingCard(ctx) {
    var D = ctx.data, h = D.headline, I = D.insight, title = C.percent(h.paid / h.budget, 0) + " of the budget is paid";
    if (!I) return U.box("spending", { title: title }, T.later());
    var S = I.spending, from = D.schedule.plan.start.slice(0, 7), all = S.months, at = 0, MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    all.forEach(function (m, i) { if (m.m < from) at = i; });
    /* the plan runs on for years after its last dollar: the chart stops a month after it */
    var to = all.length - 1;
    while (to > at && all[to - 1].plan === all[all.length - 1].plan && all[to - 1].paid === null) to--;
    var show = all.slice(Math.max(0, at - 2), to + 1);
    function end(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10); }
    var asOf = D.meta.as_of, plan = show.map(function (m) { return [day(end(m.m)), m.plan]; }), paid = show.filter(function (m) { return m.paid !== null; }).map(function (m) { return [day(end(m.m) > asOf ? asOf : end(m.m)), m.paid]; });
    var stops = show.map(function (m) {
      var rows = [{ name: "Plan", value: U.usdPlain(m.plan), color: "#aab3c0", kind: "line" }];
      if (m.paid !== null) { rows.unshift({ name: "Paid", value: U.usdPlain(m.paid), color: X.colors.blue, kind: "line" }); if (end(m.m) <= asOf) rows.push({ name: "Paid less plan", value: U.usdPlain(m.paid - m.plan, { plus: true }), kind: "total" }); }
      return { x: day(end(m.m) > asOf && m.paid !== null ? asOf : end(m.m)), title: C.monthName(m.m + "-01") + (m.paid !== null && end(m.m) > asOf ? ", through " + C.usDate(asOf) : ""), rows: rows };
    });
    var last = plan[plan.length - 1], lastDraw = D.last_draw, after = S.last_full && lastDraw && lastDraw.date > S.last_full;
    return U.box("spending", { title: title, howMore: el("p", null, U.tabLink("Month by month, on Schedule", "schedule")) },
      U.legend([["ln", "Paid", U.tagFor("paid")], ["ln plan", "Plan", U.tagFor("bac")]]),
      X.trend({ height: ctx.small ? 200 : 258, title: "Paid against plan, running total by month", ticks: show.map(function (m, i) { return { x: day(end(m.m)), text: MON[+m.m.slice(5) - 1] + (i === 0 || m.m.slice(5) === "01" ? " " + m.m.slice(2, 4) : "") }; }), stops: stops,
        series: [{ name: "Plan", color: "#aab3c0", points: plan, end: [U.usdPlain(last ? last[1] : 0), "plus allowance"] }, { name: "Paid", color: X.colors.blue, area: true, points: paid, below: true, end: [U.usdPlain(h.paid) + " paid"] }] }),
      S.last_full ? el("p", { class: "sm mut", id: "spend-gap", text: "At the end of " + C.monthName(S.last_full).split(" ")[0] + " paid was " + (S.gap ? U.plain(usd(Math.abs(S.gap))) + (S.gap < 0 ? " under" : " over") + " plan." : "on plan.") + (after ? " " + lastDraw.label + " of " + C.usDate(lastDraw.date) + " came after that." : "") + (S.gap < 0 ? " Bills trail the work, so this is mostly timing, not savings." : S.gap > 0 ? " Bills trail the work, so timing does not explain this. Look at Budget for what runs over." : "") }) : null);
  }
  function groupsCard(ctx) {
    var D = ctx.data, G = D.insight && D.insight.cost_groups, t = D.contract.totals, W = ctx.W;
    var title = C.fill(W.contract_billed_title || upper(ctx.N.builder) + "'s contract is {pct} billed", { pct: C.percent(t.pct, 0) });
    if (!G) return U.box("contract_groups", { title: title }, T.later());
    var b = L.parts(G.map(function (g) { return g.billed; }), L.whole(t.billed)), r = L.parts(G.map(function (g) { return g.revised; }), L.whole(t.revised));
    return U.box("contract_groups", { title: title, tag: U.tagFor("billed") }, G.map(function (g, i) {
      return el("div", { class: "gbarrow", "data-group": g.key, tabindex: "0", "data-t": g.label + "\nBilled " + U.exact(g.billed) + " of " + U.exact(g.revised) + "\nEAC " + U.exact(g.forecast) },
        el("div", { class: "gbartop" }, el("span", { text: g.label }), el("b", { text: g.revised ? C.percent(g.billed / g.revised, 0) : "" })), U.meter(g.revised ? g.billed / g.revised : 0, g.billed > g.revised),
        el("div", { class: "sm mut" }, U.dollarsOf(b[i]) + " of " + U.dollarsOf(r[i]), g.over >= 100 ? [" · ", el("b", { class: "badt", text: U.usdPlain(g.over) + " over" })] : null));
    }));
  }

  // ---------------------------------------------------------------- needs you, on Risks and actions, with its count on the tab
  T.needs = function (ctx) { return L.needsYou(L.newsOf(ctx.data), ctx.checks, ctx.done(), ctx.today()); };
  T.mark = function (ctx, item, on) {
    var id = item.id, was = ctx.done()[id];
    ctx.mutate(function (s) { var p = s.done[ctx.data.id] = s.done[ctx.data.id] || {}; if (on) p[id] = ctx.today(); else delete p[id]; return s; });
    if (on) ctx.offerUndo("Marked done: " + item.text + ".", function () { ctx.mutate(function (s) { var p = s.done[ctx.data.id] || {}; if (was) p[id] = was; else delete p[id]; return s; }); });
    ctx.render();
  };
  T.needRow = function (ctx, n) {
    var label = { overdue: "Overdue", fix: "Fix", chase: "Chase", input: "Input needed" }[n.kind] || T.md(n.due), tone = n.kind === "input" ? "asks" : n.kind === "dated" ? (n.state === "soon" ? "soon" : "") : "due";
    var sub = n.kind === "overdue" ? "Due " + T.md(n.due) + ". No answer found. " + (n.detail || "") : n.kind === "fix" ? n.detail : n.detail || "";
    var end = n.check ? (ctx.tabOf(n.check.tab) ? U.tabLink("Open " + ctx.tabLabel(n.check.tab), n.check.tab, "link end") : null)
      : U.button("Mark done", function () { T.mark(ctx, n, true); }, "link end markdone", "Kept in this browser. Can be undone.");
    var row = U.act(tone, label, n.text, sub || null, end);
    row.setAttribute("data-need", n.id); row.setAttribute("data-kind", n.kind);
    if (n.source) U.add(row.lastChild, el("div", { class: "src", text: n.source }));
    return row;
  };
  T.md = function (iso) { return iso ? parseInt(iso.slice(5, 7), 10) + "/" + parseInt(iso.slice(8, 10), 10) : ""; };

  T.overview = function (ctx) {
    return [keys(ctx), el("div", { class: "row21" }, spendingCard(ctx), groupsCard(ctx)), el("div", { class: "row21" }, T.phaseCard(ctx, true), T.saleCard ? T.saleCard(ctx) : null), changedLine(ctx), strip(ctx)];
  };

  // ---------------------------------------------------------------- budget
  function rowMarks(r) {
    return [r.finished ? U.mini("finished", "good", finishedWords(r.finished_by)) : null, r.est ? U.estMark("Not confirmed. " + (r.note || ""), "not confirmed") : null,
      (r.unconfirmed_checks || []).map(function (t) { return U.estMark(t + ", not confirmed. See Risks and actions.", "not confirmed"); }),
      r.allowance ? U.mini("allowance") : null, r.deposit ? U.mini("deposit", "", "Only what the holder keeps is a cost. The rest comes back and sits apart, under the table.") : null];
  }
  function openBudgetRow(ctx, r) {
    var D = ctx.data, lines = D.contract.lines.filter(function (l) { return l.row === r.key; }), rW = U.together(r.expected, [r.paid, r.left]);
    ctx.openDrill({ title: r.label, sub: "Budget " + usd(r.budget) + ", paid " + rW(r.paid) + ", left to pay " + rW(r.left) + ", expected at completion " + rW(r.expected) + (r.pct === null || r.pct === undefined ? "" : ", " + C.percent(r.pct, 0) + " of it paid"), body: function () {
      var aW = r.allowance ? U.together(r.budget, [r.allowance.net_overrun, r.expected]) : null;
      return [
        r.finished ? U.note(finishedWords(r.finished_by) + ". A finished row is expected to cost what was paid on it.") : U.note("Open. An open row counts at the larger of what is paid and its budget plus any priced overrun on it."),
        r.saved ? U.note(U.plain(usd(r.saved)) + " of its budget was counted twice and confirmed, so it is out of what this row is expected to cost.") : null,
        r.note ? U.note(r.note) : null,
        r.allowance ? U.note("The allowance is its budget less the net overrun on the hard cost it covers: " + aW(r.allowance.net_overrun) + " of overrun against " + aW(r.budget) + ", so " + aW(r.expected) + " of it is still expected to be spent.") : null,
        (r.deposit || []).map(function (d) {
          var dW = U.together(d.amount, [d.kept_expected, d.comes_back]);
          return U.note(dW(d.amount) + " paid to " + d.holder + " on " + C.usDate(d.paid_on) + ". Kept so far " + usd(d.kept_so_far) + "; expected to be kept " + dW(d.kept_expected) + (d.growing ? ", still growing because no release date is on file" : d.release_date ? ", counted through " + C.usDate(d.release_date) : "") + ". " + dW(d.comes_back) + " comes back. Terms: " + d.terms_source + ".");
        }),
        lines.length ? [el("h4", { text: "Contract lines under this row" }), U.table("tight", [th("Line"), th("Contract amount", true), th("Paid", true), th("Left to pay", true), th("Expected", true), th("Over", true, null, "signed")],
          lines.map(function (l) { return el("tr", null, el("td", null, el("span", { class: "code", text: l.code + " " }), l.line, l.finished ? finishedMark(l.finished_by) : null), num(l.revised), num(l.paid), num(l.left_to_pay), num(l.forecast), U.overTd(l.over)); }), "drill-lines")] : null,
        el("h4", { text: "Payments counted to this row" }), payTable(r.detail, "drill-pay")];
    } });
  }
  function openLine(ctx, l, inside) {
    var D = ctx.data;
    ctx.openDrill({ title: l.code + " " + l.line, sub: "Contract amount " + usd(l.revised) + ", billed " + usd(l.billed) + ", expected at completion " + usd(l.forecast), body: function () {
      return [
        l.finished ? U.note(finishedWords(l.finished_by) + ".") : U.note("Open. An open line counts at the larger of what is billed and its contract amount plus any priced overrun on it."),
        l.note ? U.note(l.note) : null,
        l.pre ? U.note(usd(l.pre) + " of this line was billed before the loan closed, so it sits under Before construction. The rest sits under its own row.") : null,
        U.facts([["Original contract amount", usd(l.control)], l.signed ? ["Signed changes", usd(l.signed, { plus: true })] : null, l.priced ? ["Priced, not signed", usd(l.priced, { plus: true })] : null,
          ["Billed", usd(l.billed)], ["Paid", usd(l.paid)], l.waiting ? ["Billed, waiting to be paid", usd(l.waiting)] : null, ["Left to pay", usd(l.left_to_pay)], ["Over its contract amount", usd(l.over)]]),
        el("h4", { text: "Billed by draw" }),
        U.table("tight", [th("Draw"), th("Date", false, null, "date"), th("Billed", true)], D.draws.map(function (d, i) { return l.draws[i] ? el("tr", null, td(d.label), U.dateTd(d.date), num(l.draws[i])) : null; }), "drill-draws")];
    } }, inside);
  }

  var COLS = [["b", "BAC (budget)", "Budget at completion."], ["p", "Paid", "Paid to date."], ["etc", "ETC (left)", "Estimate to complete: EAC less paid."], ["e", "EAC (expected)", "Estimate at completion: what it should cost when finished."], ["vac", "VAC", "Variance at completion: BAC less EAC. A minus is over."]];
  /** The nested table. Sorting works inside each group, and every total stays with its rows. */
  function treeTable(ctx, root) {
    var st = ctx.state, open = st.open, sort = st.sort.tree, rows = [], Sd = window.BudgetSide, K = T.locked(ctx), rules = K.rules, locks = K.locks, hide = !!st.hideFinal;
    function stateOf(n) { return rules && (n.kind === "line" || n.kind === "row") ? L.lockState(n, locks) : null; }
    function isFinal(n) { var s = stateOf(n); return !!s && s.kind !== "price"; }
    function setLock(n, key, kind) { var at = n.kind === "line" ? n.line.billed : n.row.paid; ctx.mutateSide(function (x) { return Sd.lock(x, ctx.data.id, key, kind, ctx.today(), at); }); st.lockAsk = null; ctx.render(); }
    /* Lock, the two kinds to pick from, Unlock, or why a line can't be locked */
    function lockCell(n, s) {
      if (!rules) return null;
      var can = L.lockable(n, rules), stop = function (fn) { return function (e) { e.stopPropagation(); fn(); }; };
      function b(text, fn, tip, cls) { return el("button", { type: "button", class: "link lockbtn" + (cls ? " " + cls : ""), title: tip || null, onclick: stop(fn) }, text); }
      if (s && s.kind !== "published" && locks[s.key] && can.ok) return b("Unlock", function () { ctx.mutateSide(function (x) { return Sd.unlock(x, ctx.data.id, s.key); }); ctx.render(); }, "Take the lock off");
      if (s) return null;
      if (!can.ok) return can.why ? el("span", { class: "nolock", title: can.why, text: "no lock" }) : null;
      if (st.lockAsk === can.key) return el("span", { class: "lockask", onclick: function (e) { e.stopPropagation(); } }, b(rules.kinds.final, function () { setLock(n, can.key, "final"); }, null, "pick"), b(rules.kinds.price, function () { setLock(n, can.key, "price"); }, null, "pick"), b("Cancel", function () { st.lockAsk = null; ctx.render(); }));
      var left = n.kind === "line" ? n.line.left_to_pay : n.e - n.p;
      return b("Lock", function () { if (left <= 0) setLock(n, can.key, "final"); else { st.lockAsk = can.key; ctx.render(); } }, left <= 0 ? "Nothing is left to pay, so it locks final." : "Lock this line as final, or as price fixed");
    }
    function lockMarks(s) {
      if (!s || s.kind === "published") return null;
      return [U.mini(s.kind === "final" ? "final, locked " + C.usDate(s.date) : "price fixed, " + C.usDate(s.date), "", s.kind === "final" ? rules.kinds.final : rules.kinds.price), s.late ? U.mini(rules.late, "warn", "More is paid or billed on this line than when it was locked.") : null];
    }
    /* until he opens or closes one, the groups that hold contract rows and the trade lines inside them stand open */
    function isOpen(n) { var set = open["t:" + n.key]; return set !== undefined ? set : n.kind === "group" ? n.kids.some(function (k) { return k.row && k.row.how === "contract"; }) : n.kind === "row" && !!n.kids && n.kids.some(function (k) { return k.kind === "division"; }); }
    function shareOf(n) { return n.b ? n.p / n.b : null; }
    function order(kids) {
      /* what is locked or finished sits at the bottom of its group, in the order the group has */
      function last(list) { return !rules ? list : list.filter(function (k) { return !stateOf(k); }).concat(list.filter(function (k) { return !!stateOf(k); })); }
      if (!sort) return last(kids);
      return last(kids.slice().sort(function (a, b) { var x = sort.col === "share" ? shareOf(a) || 0 : a.show[sort.col], y = sort.col === "share" ? shareOf(b) || 0 : b.show[sort.col]; return sort.mode === "big" ? y - x : x - y; }));
    }
    function money(n, k) {
      var real = k === "etc" ? n.e - n.p : k === "vac" ? n.b - n.e : n[k], v = n.show[k];
      var c = el("td", { class: "num" + (k === "vac" && v < 0 ? " over" : k === "vac" && v > 0 ? " under" : "") + (k === "e" ? " b" : ""), title: U.exact(real), "data-c": k, "data-v": real, text: k === "vac" && v === 0 ? "0" : U.dollarsOf(v) });
      return c;
    }
    function line(n, depth) {
      var kids = n.kids && n.kids.length, r = n.row, l = n.line, share = shareOf(n), state = stateOf(n);
      if (hide && isFinal(n) && !kids) return;
      var act = kids ? function () { open["t:" + n.key] = !isOpen(n); ctx.render(); } : r ? function () { openBudgetRow(ctx, r); } : l ? function () { openLine(ctx, l); } : null;
      var tr = U.row("lv" + depth + " click" + (n.kind === "group" ? " group" : "") + (n.show.vac <= -1 && n.kind !== "group" ? " isover" : "") + (state ? " locked" : ""), act,
        el("td", { class: "nm", title: n.explain || (n.part && l ? "Part of a line billed partly before the loan closed. The whole line: contract amount " + U.exact(l.control) + ", paid " + U.exact(l.paid) + "." : null) },
          kids ? U.caret(isOpen(n)) : el("span", { class: "caret" }), n.label, n.contract ? el("span", { class: "tag in", text: ctx.W.in_contract || "In " + ctx.N.builder + "'s contract" }) : null, n.part ? U.mini("part of the line") : null,
          l && l.finished ? finishedMark(l.finished_by) : null, r ? rowMarks(r) : null, lockMarks(state), !kids ? lockCell(n, state) : null,
          r && kids ? el("button", { type: "button", class: "link payments", title: "Payments and notes for this row", onclick: function (e) { e.stopPropagation(); openBudgetRow(ctx, r); } }, "payments") : null, !kids ? U.more() : null),
        COLS.map(function (c) { return money(n, c[0]); }),
        el("td", { class: "metercell" }, share === null ? null : el("div", { class: "sharecell" }, U.meter(share, share > 1), el("span", { text: C.percent(share, 0) }))));
      tr.setAttribute("data-node", n.key);
      if (kids) tr.setAttribute("aria-expanded", isOpen(n) ? "true" : "false");
      rows.push(tr);
      if (kids && isOpen(n)) order(n.kids).forEach(function (k) { line(k, depth + 1); });
    }
    order(root.kids).forEach(function (g) { line(g, 0); });
    rows.push(el("tr", { class: "total", "data-node": "all" }, td("Whole project"), COLS.map(function (c) { return money(root, c[0]); }), el("td", { class: "metercell" }, el("div", { class: "sharecell" }, U.meter(root.p / root.b), el("span", { text: C.percent(root.p / root.b, 0) })))));
    function head(key, text, tip) {
      var mode = sort && sort.col === key ? sort.mode : null, next = mode === "big" ? "small" : mode === "small" ? null : "big";
      function click() { st.sort.tree = next ? { col: key, mode: next } : null; ctx.render(); }
      return el("th", { class: "num sortable", tabindex: "0", role: "button", title: tip + " Click to sort inside each group.", "aria-sort": mode === "big" ? "descending" : mode ? "ascending" : "none", onclick: click, onkeydown: function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); click(); } } }, text, el("span", { class: "arrow" + (mode ? " on" : ""), "aria-hidden": "true", text: "\u00a0" + (mode === "big" ? "▼" : mode ? "▲" : "↕") }));
    }
    return el("table", { class: "tree", id: "budget-tree" }, el("thead", null, el("tr", null, th("Cost"), COLS.map(function (c) { return head(c[0], c[1], c[2]); }), head("share", "Paid of budget", "Paid as a share of the budget."))), el("tbody", null, rows));
  }
  function everyKey(n, out) { (n.kids || []).forEach(function (k) { if (k.kids && k.kids.length) { out.push("t:" + k.key); everyKey(k, out); } }); return out; }

  /** The contract by itself, as the builder's worksheet has it: contract amounts, billed, left to bill, changes. */
  function contractTable(ctx) {
    var K = ctx.data.contract, t = K.totals, open = ctx.state.open, all = !!open["contract-all"], rows = [], kW = U.together(t.forecast, [t.control, t.signed, t.priced]);
    var head = [th("Line"), th("Contract amount", true, "With signed changes."), th("Billed", true), th("Left to bill", true, "Contract amount less billed. This is not left to pay: it leaves out priced overruns."), th("Billed of contract", true), th("Expected at completion", true), th("Over", true, "Expected at completion less the contract amount.", "signed")];
    K.divisions.forEach(function (d) {
      var isOpen = all || !!open["cd-" + d.code];
      if (!all) rows.push(U.row("group click", function () { open["cd-" + d.code] = !isOpen; ctx.render(); }, el("td", null, U.caret(isOpen), d.code + " " + d.name, el("span", { class: "sub-count", text: " " + d.count })), num(d.revised), num(d.billed), num(d.left), U.pctTd(d.pct), num(d.forecast), U.overTd(d.over)));
      if (isOpen) K.lines.filter(function (l) { return l.div === d.code; }).forEach(function (l) {
        rows.push(U.row("child click" + (l.over >= 100 ? " isover" : ""), function () { openLine(ctx, l); }, el("td", null, el("span", { class: "code", text: l.code + " " }), l.line, l.finished ? finishedMark(l.finished_by) : null, l.billed > l.revised ? U.mini("billed past its contract amount", "bad") : null, U.more()),
          num(l.revised), num(l.billed), num(l.left), U.pctTd(l.pct), num(l.forecast), U.overTd(l.over)));
      });
    });
    rows.push(el("tr", { class: "total" }, td("Total"), num(t.revised), num(t.billed), num(t.left), U.pctTd(t.pct), num(t.forecast), U.overTd(t.over)));
    return [U.facts([["Original contract", kW(t.control)], ["Signed changes", kW(t.signed, { plus: true })], ["Priced, not signed", kW(t.priced, { plus: true })], ["Expected at completion", kW(t.forecast)]], "row"),
      el("div", { class: "cardbar" }, U.toggle([["d", "By division"], ["a", "Every line"]], all ? "a" : "d", function (v) { open["contract-all"] = v === "a"; ctx.state.sort.contract = null; ctx.render(); }, "By division or every line")),
      U.table("contract", head, rows, "contract", all, { ids: [[2, 3, 1], [1, 6, 5]] })];
  }

  T.budget = function (ctx) {
    var D = ctx.data, h = D.headline, root = T.costs(ctx), t = root.show, open = ctx.state.open, deposits = D.budget.deposits || [];
    var keysOf = everyKey(root, []), anyOpen = keysOf.some(function (k) { return open[k]; }), Kl = T.locked(ctx), finals = 0;
    if (Kl.rules) (function walk(n) { if ((n.kids || []).length) n.kids.forEach(walk); else if (n.kind === "line" || n.kind === "row") { var s = L.lockState(n, Kl.locks); if (s && s.kind !== "price") finals++; } })(root);
    return [
      U.band([
        U.key({ id: "vac", big: true, label: "VAC, budget less EAC", tag: U.tagFor("vac"), value: U.dollarsOf(t.vac), title: U.exact(h.budget - h.expected), tone: t.vac < 0 ? "badt" : t.vac > 0 ? "goodt" : "", sub: overBy(-t.vac) + (t.vac ? " budget" : "") }),
        U.key({ id: "bac", label: "BAC, budget", tag: U.tagFor("bac"), value: U.dollarsOf(t.b), title: U.exact(h.budget), sub: "Budget at completion" }),
        U.key({ id: "paid", label: "Paid", tag: U.tagFor("paid"), value: U.dollarsOf(t.p), title: U.exact(h.paid), sub: C.percent(h.paid / h.budget, 0) + " of BAC, " + C.percent(h.pct_paid, 0) + " of EAC" }),
        U.key({ id: "etc", label: "ETC, left to spend", tag: U.tagFor("etc"), value: U.dollarsOf(t.etc), title: U.exact(h.left), sub: "EAC less paid" }),
        U.key({ id: "eac", label: "EAC, expected final cost", tag: U.tagFor("eac"), value: U.dollarsOf(t.e), title: U.exact(h.expected), sub: "Paid plus what is left" }), T.lockedKey(ctx, "locked")], "five"),
      U.box("budget", { title: "The whole budget, with " + (ctx.W.contract_name || ctx.N.builder + "'s contract") + " inside it", tag: U.tagFor("eac"), corner: [el("span", { class: "sm mut", text: "The tagged rows are the " + U.plain(usd(D.contract.totals.revised)) + " contract" }), " ",
        finals ? [U.button(ctx.state.hideFinal ? "Show final lines (" + finals + ")" : "Hide final lines", function () { ctx.state.hideFinal = !ctx.state.hideFinal; ctx.render(); }, "btn small", "Lines that are final or finished"), " "] : null,
        U.button(anyOpen ? "Close all" : "Open all", function () { keysOf.forEach(function (k) { open[k] = !anyOpen; }); ctx.render(); }, "btn small", null)] }, treeTable(ctx, root),
        D.budget.lock ? el("p", { class: "sm mut", id: "lock-note", text: "Lock is beside a line's name. It greys the line and moves no number here. " + D.budget.lock.not_note }) : null),
      U.box("contract", { title: "The contract by itself", cls: "ref", tag: U.tagFor("contract") }, U.fold("contract-table", "Contract amounts, billed and left to bill, by division", function () { return contractTable(ctx); })),
      deposits.length ? U.box("deposits", { title: "Deposits that come back", cls: "ref", tag: U.tagFor("deposits") },
        U.table("tight", [th("Held by"), th("Paid", true), th("Paid on", false, null, "date"), th("Kept so far", true), th("Expected to be kept", true), th("Comes back", true), th("Release date", false, null, "date"), th("Terms")],
          deposits.map(function (d) {
            return el("tr", { "data-deposit": d.row }, td(d.holder), num(d.amount), U.dateTd(d.paid_on), num(d.kept_so_far), num(d.kept_expected), num(d.comes_back),
              d.release_date ? U.dateTd(d.release_date) : td("none on file, still growing", "missing"), td(d.terms_source, "quiet"));
          }).concat([el("tr", { class: "total" }, td("Out now, to come back"), num(D.budget.deposits_out), td(""), td(""), td(""), num(D.budget.deposits_back), td(""), td(""))]), "deposits")) : null
    ];
  };

  // ---------------------------------------------------------------- draws and loan
  function openDraw(ctx, d) {
    var total = d.lines_total || 1;
    ctx.openDrill({ title: d.label, sub: (d.date ? C.usDate(d.date) + ". " : "") + "Billed " + usd(d.total) + ". " + (d.note || ""), body: function () {
      return [el("h4", { text: "Lines billed in this draw" }),
        U.table("tight", [th("Line"), th("Billed", true), th("Share of the draw", true)],
          d.lines.slice().sort(function (a, b) { return b.v - a.v; }).map(function (l) {
            var full = ctx.data.contract.lines.filter(function (x) { return x.code === l.code; })[0];
            var cells = [el("td", null, el("span", { class: "code", text: l.code + " " }), l.line, full ? U.more() : null), num(l.v), U.pctTd(l.v / total, 1)];
            return full ? U.row("click", function () { openLine(ctx, full, true); }, cells) : el("tr", null, cells);
          }).concat([el("tr", { class: "total" }, td("Total"), num(d.lines_total), U.pctTd(1, 1))]), "drill-dl"),
        el("h4", { text: "Payments for this draw" }), payTable(d.payments, "drill-dp")];
    } });
  }
  function drawsCard(ctx) {
    var D = ctx.data, bank = {}, t = D.contract.totals, says = { waiting: "waiting to be paid", "part paid": "paid in part" };
    D.loan.bank_draws.forEach(function (b) { bank[b.name] = b; });
    var billed = L.parts(D.draws.map(function (d) { return d.total; }), L.whole(D.draws.reduce(function (a, d) { return a + d.total; }, 0))), run = 0;
    var rows = D.draws.map(function (d, i) {
      var b = bank[d.bank_draw], a = num(d.total), r = num(d.running);
      run += billed[i]; a.showWhole(billed[i]); r.showWhole(run);
      return U.row("click", function () { openDraw(ctx, d); }, el("td", null, d.label, d.status === "paid" ? U.mini("paid", "good") : U.mini(says[d.status] || d.status, "warn"), U.more()), U.dateTd(d.date), a, r, U.pctTd(d.pct, 1),
        d.inspection_pct === null || d.inspection_pct === undefined ? td(d.n === 0 ? "" : U.MISSING, "num missing", "The bank's report gives no inspection percent for this draw.") : el("td", { class: "num", "data-v": d.inspection_pct, text: d.inspection_pct + "%" }),
        td(d.bank_draw || (d.n === 0 ? "none: paid before the loan" : ""), "quiet"), b ? num(b.v) : td("", "quiet"), num(d.paid));
    });
    return U.box("draws", { title: upper(ctx.N.builder) + " has billed " + U.usdPlain(t.billed) + ", " + C.percent(t.pct, 0) + " of the contract", tag: U.tagFor("billed"), corner: el("span", { class: "sm mut", text: "Click a bill for its lines and payments" }) },
      U.table("draws", [th("Bill"), th("Date", false, null, "date"), th("Billed", true, "What the draw billed, from the worksheet."), th("Running total", true), th("Of contract", true), th("Bank inspection", true, "The bank inspector's percent complete, made for this draw."),
        th("Bank draw"), th("Bank draw amount", true, "The whole bank draw, which can cover more than this bill."), th("Paid", true)], rows, "draws", false, { asIs: true }));
  }
  /** A possible saving that sits on a short bank line, in the same words on both cards. where: the tab the other card is on */
  T.savingLines = function (ctx, where) {
    var D = ctx.data, sv = D.insight && D.insight.savings;
    return ((sv && sv.bank_short) || []).map(function (b) {
      var line = D.loan.short_lines.filter(function (x) { return x.code === b.code; })[0];
      return !line ? null : el("p", { class: "sm mut", "data-saving-line": b.code, text: "Bank line " + b.code + ", " + line.item + ", is short by " + U.plain(usd(b.short)) + ", and " + U.plain(usd(b.saving)) + " of what is left on it is a possible saving (see " + where + "). If that is confirmed, " + (b.saving >= b.short ? "this line is not short." : "it is short by less.") });
    });
  };
  function shortCard(ctx) {
    var D = ctx.data, S = D.loan.short_lines.slice().sort(function (a, b) { return b.short - a.short; }), total = S.reduce(function (a, x) { return a + x.short; }, 0);
    if (!S.length) return U.box("short_lines", { title: "Every bank line covers what is left to pay on it" }, U.note("Nothing is short."));
    return U.box("short_lines", { title: C.plural(S.length, "bank line is", "bank lines are") + " short, " + S[0].item + " the most", tag: U.tagFor("short_lines") },
      U.table("tight", [th("Bank line"), th("Left with the bank", true), th("Left to pay", true), th("Short", true)], S.map(function (x) {
        return el("tr", { "data-short": x.code }, el("td", null, el("span", { class: "code", text: x.code + " " }), x.item), num(x.left), num(x.to_pay), num(x.short, { cls: "over" }));
      }).concat([el("tr", { class: "total" }, td("Short in all"), td(""), td(""), num(total))]), "short", false, { ids: [[1, 3, 2]] }), T.savingLines(ctx, "Risks and actions"),
      U.note("The bank can move contingency to a short line."));
  }
  function walkCard(ctx) {
    var D = ctx.data, S = D.loan.slack, walk = S.walk, after = S.after_priced, start = walk[0], ends = walk.filter(function (w) { return w.kind === "end"; })[0], mid = walk.filter(function (w) { return w.kind !== "end"; });
    /* the last line is the total of all the rest, so the rest take the dollars that add up to it */
    var list = mid.concat([{ label: "Priced overruns that land on the loan", v: after.pressure }]), shown = L.parts(list.map(function (w) { return w.v; }), L.whole(after.v)), k = mid.length;
    var sub = shown.slice(0, k).reduce(function (a, b) { return a + b; }, 0);
    function tr(w, d, cls) { var c = num(w.v, {}); c.showWhole(d); return el("tr", { class: cls || null, title: w.note || null }, el("td", null, w.label, w.est ? U.estMark("Not confirmed.", "not confirmed") : null), c); }
    return U.box("walk", { title: "From left to draw down to what is free", tag: U.tagFor("slack_after") }, U.table("tight walk", [th("Step"), th("Amount", true)],
      mid.map(function (w, i) { return tr(w, shown[i], w === start ? "b" : ""); }).concat([ends ? tr(ends, sub, "b") : null, tr(list[k], shown[k]), tr({ label: after.v < 0 ? "Loan shortfall after priced overruns" : "Left after priced overruns", v: after.v }, L.whole(after.v), "total")]), null, false, { asIs: true }));
  }
  function registerCard(ctx) {
    var L2 = ctx.data.loan, reg = L2.register, sum = reg.reduce(function (a, r) { return a + r.v; }, 0), names = { draw: "Draw", interest: "Interest" };
    var loose = reg.filter(function (r) { return !names[r.kind]; }).length;
    return U.box("register", { title: "Everything the loan has paid", tag: U.tagFor("register"), shut: [C.plural(reg.length, "charge", "charges"), loose ? el("span", { class: "minipill est", text: loose + " not on a statement yet" }) : null] }, U.table("tight", [th("Date", false, null, "date"), th("What"), th("Amount", true), th("Note")], reg.map(function (r) {
      return el("tr", null, U.dateTd(r.d), el("td", null, names[r.kind] || "Looks like interest", names[r.kind] ? null : el("span", { class: "tag asks", text: "Not on a statement yet" })), num(r.v), td(r.n, "quiet"));
    }).concat([el("tr", { class: "total" }, td(sum === L2.balance ? "Loan balance" : "In all"), td(""), num(sum), td(""))]), "register"));
  }
  function bankLines(ctx) {
    var D = ctx.data, Ln = D.loan, open = ctx.state.open, showAll = !!open["loan-all"], offLine = [];
    var rows = Ln.lines.filter(function (x) { return showAll || x.to_pay !== null; }).map(function (x) {
      return el("tr", { class: x.cover !== null && x.cover < 0 ? "isover" : null }, el("td", null, el("span", { class: "code", text: x.code + " " }), x.item), num(x.budget_after), num(x.funded_after), num(x.left),
        x.to_pay === null ? td("", "quiet") : num(x.to_pay), x.cover === null ? td("", "quiet") : num(x.cover, { plus: true, cls: x.cover < 0 ? "over" : "" }), U.pctTd(x.pct));
    });
    D.budget.groups.forEach(function (g) { g.rows.forEach(function (r) { if (r.bank_why && r.left > 0) offLine.push(r); }); });
    var moves = Ln.contingency.moves, moved = moves.reduce(function (a, m) { return a + m.v; }, 0);
    return U.box("bank_lines", { title: "Every bank line, and moves out of contingency", cls: "ref", tag: U.tagFor("bank_lines") },
      U.fold("bank-lines", "Bank budget, funded, left and what is left to pay, line by line", function () { return [
        U.table("loanlines", [th("Bank line"), th("Bank budget", true), th("Funded", true), th("Left on the bank's line", true), th("Left to pay on it", true, "Left to pay on the contract lines and budget rows that draw on this bank line: expected cost at completion less paid."),
          th("Cover", true, "Left on the bank's line less left to pay on it. A minus means the line is short.", "signed"), th("Funded of budget", true)], rows, "loan", false, { ids: [[2, 3, 1], [4, 5, 3]] }),
        U.button(showAll ? "Show only lines with something left to pay" : "Show all " + Ln.lines.length + " bank lines", function () { open["loan-all"] = !showAll; ctx.render(); }, "link"),
        offLine.length ? el("div", { id: "loan-offline" }, el("p", { class: "sub", text: C.plural(offLine.length, "budget row has", "budget rows have") + " money left to pay and " + (offLine.length === 1 ? "draws" : "draw") + " on no bank line, so " + (offLine.length === 1 ? "it is" : "they are") + " not in the table above." }),
          U.table("tight", [th("Budget row"), th("Left to pay", true), th("Why it draws on no bank line")], offLine.map(function (r) { return el("tr", null, td(r.label), num(r.left), td(r.bank_why, "quiet")); }), "loan-offline")) : null]; }),
      moves.length ? U.fold("moves", C.plural(moves.length, "move", "moves") + " out of the bank's contingency, " + U.usdPlain(moved) + " in all", function () {
        return U.table("tight", [th("To"), th("When"), th("Amount", true)], moves.map(function (m) { return el("tr", { title: m.note || null }, td(m.to + " " + m.item), td(m.when), num(m.v)); })
          .concat([el("tr", { class: "total", id: "moves-total" }, td("Moved in all"), td(""), num(moved))]), "moves"); }) : null);
  }

  T.loan = function (ctx) {
    var D = ctx.data, Ln = D.loan, after = Ln.slack.after_priced, c = Ln.contingency, r = Ln.interest, resW = U.together(r.reserve, [r.left, r.used, r.unconfirmed || 0]), loanW = U.together(Ln.amount, [Ln.left_to_draw, Ln.balance]);
    return [
      U.band([
        U.key({ id: "slack-after", big: true, label: after.v < 0 ? "Loan short after priced overruns" : "Left after priced overruns", tag: U.tagFor("slack_after"), value: U.usdPlain(Math.abs(after.v)), title: U.exact(after.v), tone: after.v < 0 ? "badt" : "", sub: after.v < 0 ? "You and " + ctx.N.partner + " would cover it in cash" : "Loan money no known bill is waiting on" }),
        U.key({ id: "balance", label: "Loan balance", tag: U.tagFor("loan_balance"), value: loanW(Ln.balance), sub: C.percent(Ln.pct, 0) + " of the " + U.plain(loanW(Ln.amount)) + " loan" }),
        U.key({ id: "left-to-draw", label: "Left to draw", tag: U.tagFor("left_to_draw"), value: loanW(Ln.left_to_draw), sub: [ctx.N.lender + "'s money still to come"] }),
        U.key({ id: "contingency", label: "Bank contingency left", tag: U.tagFor("contingency"), value: usd(c.left), sub: "of " + U.plain(usd(c.original)) + ", " + C.percent(c.share_of_contract_left, 1) + " of what is left to bill" }),
        U.key({ id: "reserve", label: "Interest reserve left", tag: U.tagFor("reserve_left"), value: resW(r.left), sub: "of " + U.plain(resW(r.reserve)) + ". " + U.plain(resW(r.used)) + " used" + (r.unconfirmed ? ", " + U.plain(resW(r.unconfirmed)) + " more not confirmed" : "") })], "five"),
      drawsCard(ctx), el("div", { class: "two" }, el("div", { class: "stack" }, shortCard(ctx), registerCard(ctx)), el("div", { class: "stack" }, walkCard(ctx), bankLines(ctx)))
    ];
  };
})();
