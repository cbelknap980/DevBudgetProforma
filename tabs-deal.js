/* Pro-forma for a project in planning: options, one inputs table grouped as the money plan workbook groups it, results, financing,
   sensitivity and cash by month. The arithmetic is plan.js. What is typed is kept in the browser, in the option on screen. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, U = window.BudgetUI, P = window.BudgetPlan, T = window.BudgetTabs = window.BudgetTabs || {}, V = T.plan;
  var el = U.el;

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function num(v) { return typeof v === "number" ? v : 0; }
  function cfgOf(ctx) { return ctx.data.deal.rules; }
  function seedOf(ctx) {
    var D = ctx.data.deal, st = ctx.state;
    if (!st.planSeed) st.planSeed = { name: D.seed_name || "Option 1", inputs: P.start(D, cfgOf(ctx)) };
    return st.planSeed;
  }
  /** An option as this version keeps it. A number saved by an earlier version keeps its mark while it is still the filled-in one. */
  function current(ctx, inputs) {
    var D = ctx.data.deal, from = D.filled || {}, seed = D.seed || {}, notes = {};
    if (inputs && !Array.isArray(inputs.lines)) Object.keys(from).forEach(function (k) { if (P.near(inputs[k], seed[k])) notes[k] = from[k]; });
    return P.upgrade(inputs, cfgOf(ctx), notes);
  }
  /** The value a basis switch gives, or the number the option or the published plan already holds on that basis when it is the same one. */
  function settled(v, per, held) { held.forEach(function (h) { if (h && h.per === per && P.near(h.v, v)) v = h.v; }); return v; }
  /** Dollars as whole dollars that add up: each group to the total, each line to its group. Gives { total, groups: {}, lines: {} }. */
  function whole(r, p) {
    var keys = P.COST, fin = [r.fee, r.interest], all = keys.map(function (g) { return r.groups[g]; }).concat([r.fee + r.interest]), total = Math.round(r.total), w = parts(all, total), out = { total: total, groups: {}, lines: {}, fin: Math.round(0) };
    keys.forEach(function (g, i) { out.groups[g] = w[i]; }); out.fin = w[w.length - 1]; out.groups.sale = Math.round(r.sale_costs);
    var f = parts(fin, out.fin); out.fee = f[0]; out.interest = f[1];
    Object.keys(out.groups).forEach(function (g) { var mine = p.lines.filter(function (l) { return l.g === g; }), got = parts(mine.map(function (l) { return r.lines[l.id]; }), out.groups[g]); mine.forEach(function (l, i) { out.lines[l.id] = got[i]; }); });
    return out;
  }
  function parts(list, total) { return L.parts(list.map(function (v) { return Math.round(v * 100); }), total); }

  // ---------------------------------------------------------------- results and financing as rows
  /** Project profit and your profit in whole dollars, from the rows above them. With no partner they are one number. */
  function profits(p, r) {
    var project = Math.round(r.gross) - Math.round(r.sale_costs) - Math.round(r.total);
    return { project: project, yours: p.partner === "Yes" ? Math.round(r.profit) : project };
  }
  function resultRows(p, r, even, short) {
    var sf = num(p.units) * num(p.sf), two = profits(p, r), project = two.project, yours = two.yours, partner = p.partner === "Yes";
    return [
      { key: "gross", label: "Gross sales", kind: "money", v: Math.round(r.gross), real: r.gross },
      { key: "sale_costs", label: "Sale costs", kind: "money", v: -Math.round(r.sale_costs), real: -r.sale_costs, cost: true },
      { key: "total", label: "Total project cost", kind: "money", v: -Math.round(r.total), real: -r.total, cost: true },
      { key: "project", label: "Project profit", kind: "money", v: project, real: r.project, strong: true },
      { key: "margin", label: "Margin on cost", kind: "percent", v: r.total ? r.margin : null },
      short ? null : { key: "on_sales", label: "Margin on sales", kind: "percent", v: r.on_sales },
      partner ? { key: "partner", label: "Partner's share", kind: "money", v: project - yours, real: r.partner } : null,
      { key: "profit", label: "Your profit", kind: "money", v: yours, real: r.profit, strong: true },
      { key: "irr", label: "Your IRR", kind: "irr", v: r.irr, strong: true },
      { key: "multiple", label: "Equity multiple", kind: "times", v: r.multiple },
      { key: "peak", label: "Peak equity, land included", kind: "money", v: r.peak },
      short || num(p.land_owed) <= 0 ? null : { key: "cash", label: "Peak cash, net of land equity", kind: "money", v: r.peak - (r.groups.land - num(p.land_owed)) },
      short ? null : { key: "project_irr", label: "Project IRR, levered", kind: "irr", v: r.project_irr },
      { key: "even", label: "Break-even price per unit", kind: "money", v: even.even, title: even.even && sf ? "$" + (even.even / num(p.sf)).toFixed(2) + " per SF." : null },
      short ? null : { key: "even_margin", label: "Price per unit at " + C.percent(num(p.min_margin), 0) + " margin", kind: "money", v: even.margin }
    ].filter(Boolean);
  }
  /** The project paid in cash beside his share with the loan. */
  function twoWays(p, r, cfg, id) {
    var two = profits(p, r), u = r.unlevered;
    return V.twoWays(id, { profit: Math.round(u.profit), irr: u.irr, multiple: u.multiple, npv: u.npv, money_in: u.money_in, rate: num(p.opp) },
      { profit: two.yours, irr: r.irr, multiple: r.multiple, npv: r.npv, money_in: r.money_in, rate: num(p.opp), real: { profit: r.profit } }, cfg,
      (p.partner === "Yes" ? "The second column is your share, so the gap is the loan and the partner's split." : "The gap between the columns is the loan.") + " Land is in both at month 0.");
  }
  /** Equity payback: one row a closing, then what each put in and gets back. Whole dollars that add: a closing's net sales less the
   *  loan repaid is the cash returned plus the profit paid, and each profit is the one Returns shows. */
  function payback(ctx, p, r, id) {
    var pb = r.payback, months = monthLabels(p, r.t.n), partner = p.partner === "Yes", two = profits(p, r), rows = pb.rows;
    function col(k, total) { return V.wholeBy(rows.map(function (x) { return x[k]; }), total); }
    function all(l) { return l.reduce(function (a, b) { return a + b; }, 0); }
    var put = Math.round(pb.put), yourPut = partner ? Math.round(pb.your_put) : put, back = put + two.project, net = col("net", Math.round(r.gross) - Math.round(r.sale_costs)), realRepaid = all(funding(ctx, p, r).repaid), repaidAll = all(net) - back;
    /* The loan repaid is the loan's own whole dollars, as Financing shows them. Where rounding leaves a dollar between that and
       cost less cash put in, the cash put in takes it here, so every row of the block still adds. */
    if (Math.abs(repaidAll - realRepaid) <= 2 && repaidAll !== realRepaid) { put += repaidAll - realRepaid; if (!partner) yourPut = put; back = put + two.project; }
    /* where nothing is left after the loan, the loan took all the sales brought */
    repaidAll = pb.total.returned + pb.total.profit < 0.5 ? all(net) : realRepaid;
    /* with no profit paid, all that is left after the loan is cash put in coming back */
    var repaid = col("repaid", repaidAll), returned = col("returned", pb.total.profit < 0.5 ? Math.max(0, all(net) - repaidAll) : Math.min(Math.round(pb.total.returned) === Math.round(pb.put) ? put : Math.round(pb.total.returned), Math.max(0, all(net) - repaidAll))), needed = col("needed"), anyNeeded = needed.some(Boolean);
    var paid = rows.map(function (x, i) { return net[i] - repaid[i] - returned[i]; }), yourBack = Math.round(pb.total.your_returned);
    /* the loan left after a closing is what the rows after it still repay, where that is the engine's balance to the rounding dollar */
    function leftAt(i, x) { var rest = 0; for (var k = i + 1; k < repaid.length; k++) rest += repaid[k]; return Math.abs(rest - x.balance) <= 2 ? rest : Math.round(x.balance); }
    var head = ["Closing", "Net sales", anyNeeded ? "Loan repaid from the sale" : "Loan repaid", "Cash put in returned", "Profit paid", "Loan left"].concat(anyNeeded ? ["Cash to pay off the loan"] : []);
    var body = rows.map(function (x, i) { return { key: "m" + x.m, label: months[x.m], sub: x.units ? C.plural(x.units, "unit", "units") : null, cells: [net[i], -repaid[i], returned[i], paid[i], leftAt(i, x)].concat(anyNeeded ? [needed[i]] : []) }; });
    body.push({ key: "total", label: "Total", strong: true, cells: [all(net), -all(repaid), all(returned), all(paid), null].concat(anyNeeded ? [all(needed)] : []) });
    /* what was due back before the split and did not come back, and the land equity the split did not cover. Together they are the loss, in the block's own whole dollars: the land's part is what the first leaves of it */
    var landOut = pb.land_out > 0.5 ? Math.round(pb.land_out) : 0, loss = Math.max(0, -two.project), short = Math.max(0, put - all(returned) - landOut), landShort = landOut ? Math.max(0, loss - short) : 0, sum = [
      { key: "put", label: "Cash put in", cells: partner ? [yourPut, put - yourPut, put] : [put] },
      { key: "back", label: "Comes back", sub: "returned and profit paid", cells: partner ? [yourPut + two.yours, back - yourPut - two.yours, back] : [back] },
      { key: "profit", label: two.project < 0 ? "Loss" : "Profit", strong: true, cells: partner ? [two.yours, two.project - two.yours, two.project] : [two.project] }];
    return U.fold(id, "Equity payback", function () {
      return [V.moneyTable({ id: "res-" + id, head: head, rows: body }), V.moneyTable({ id: "res-" + id + "-sum", head: partner ? ["", "You", "Partner", "Total"] : ["", "You"], rows: sum }),
        short > 0 && two.project < 0 ? el("p", { class: "note bad", id: id + "-short", text: "Cash put in that is not returned: " + U.usdPlain(short * 100) + "." + (landShort ? " Land equity that is not covered: " + U.usdPlain(landShort * 100) + "." : "") })
          : landShort ? el("p", { class: "note bad", id: id + "-short", text: "Land equity that is not covered: " + U.usdPlain(landShort * 100) + "." }) : null,
        landOut ? el("p", { class: "sm mut", id: id + "-land", text: "Land equity that goes into the split: " + U.usdPlain(landOut * 100) + ". It is not returned first" + (all(paid) > 0 ? ", and the same dollars are inside the two shares." : ".") }) : null,
        el("p", { class: "sm mut", text: "Each closing's cash after the loan first returns the cash put in, to each in proportion to what he put in. What is left is split by the profit share." + (partner && yourBack ? "" : "") })];
    }, "case");
  }
  /**
   * The plan's money in whole dollars, worked out once for Financing, the bank's view, Equity payback and the cash table: the loan keeps
   * its own dollars, the calls are the key's, and equity is what they leave of the cost. Two cases have no row for the dollar that
   * rounding leaves, and there the loan takes it: no equity in the plan, and no cost or source that runs across the month of the dollar.
   * left: cash that only pays the loan off at a closing. parts: the cost rows [key, by month, whole total]. fit: the table's months.
   */
  var paidFor = new WeakMap();
  function funding(ctx, p, r) {
    if (paidFor.has(r)) return paidFor.get(r);
    var R = r.rows, n = r.t.n, ids = holdingOf(ctx), w = whole(r, p), card = P.card(r, p, ids), parts = [], held = 0, heldIn = {}, out = null;
    function sum(l) { return l.reduce(function (a, b) { return a + b; }, 0); }
    if (ids) p.lines.forEach(function (l) { if (l.g !== "sale" && P.holds(l, ids)) { heldIn[l.g] = (heldIn[l.g] || 0) + w.lines[l.id]; held += w.lines[l.id]; } });
    card.stage.forEach(function (s) {
      if (s.key === "financing") return;
      var total = s.key === "holding" ? held : w.groups[s.key] - (heldIn[s.key] || 0);
      if (total || s.by.some(function (v) { return Math.abs(v) > 0.005; })) parts.push([s.key, s.by, total]);
    });
    parts.push(["fee", R.net.map(function (x, i) { return i === r.t.pre ? w.fee : 0; }), w.fee], ["interest", R.interest, w.interest]);
    var total = Math.round(r.total), drawn = Math.round(sum(R.draw)), calls = Math.round(r.loan.calls), short = sum(R.left) > 0.005, none = sum(R.equity) < 0.5;
    [0, 1, -1].some(function (d) {
      var owed = (none && !short ? total - calls : drawn) + d, repaid = V.wholeBy(R.repaid, short ? undefined : owed), left = V.wholeBy(R.left, short ? owed - sum(repaid) : 0), called = sum(R.call) < 0.005 ? 0 : none ? total - owed : calls - sum(left);
      var fit = L.fundWhole(parts.map(function (x) { return { by: x[1], total: x[2] }; }), null, [{ by: card.who[0].by }, { by: R.draw, total: owed }, { by: R.call, total: called }]);
      if (!out || fit.tied) out = { card: card, parts: parts, fit: fit, owed: owed, repaid: repaid, left: left, called: called, equity: total - owed - called };
      return fit.tied;
    });
    paidFor.set(r, out); return out;
  }
  /** How a bank would look at the plan: worked from the inputs and used in no result. Its equity is the one above it in Financing, and
   *  the last of its parts with money in it takes the dollar of rounding. */
  function bankRows(ctx, p, r) {
    var b = r.bank, equity = funding(ctx, p, r).equity, mine = b.other > 0.5 || b.mortgage > 0.5 ? Math.round(b.land_equity) : equity, mortgage = b.other > 0.5 ? Math.round(b.mortgage) : equity - mine, by = { ltc: "the loan to cost limit", ltv: "the loan to value limit", typed: "the typed amount" };
    return [
      { key: "value", label: "Value when complete", sub: "gross sales", kind: "money", v: b.value },
      { key: "to_value", label: "Loan to value", sub: "limit " + C.percent(b.limit_value, 0), kind: "percent", v: b.to_value },
      { key: "cost", label: "Cost the loan is sized on", sub: "before loan fee, interest and holding on unsold units", kind: "money", v: b.cost },
      { key: "to_cost", label: "Loan to cost", sub: "limit " + C.percent(b.limit_cost, 0), kind: "percent", v: b.to_cost },
      { key: "sets", label: "The loan is set by", kind: "text", v: by[b.by] || b.by },
      { head: "Equity the bank counts" },
      { key: "land_equity", label: "Land equity", sub: "land less what is owed on it", kind: "money", v: mine, real: b.land_equity },
      { key: "mortgage", label: "Mortgage paid off at loan closing", kind: "money", v: mortgage, real: b.mortgage },
      { key: "other", label: "Other cash", kind: "money", v: equity - mine - mortgage, real: b.other },
      { key: "bank_equity", label: "Equity required", kind: "money", v: equity, real: b.equity, strong: true },
      b.covered > 0.5 ? { key: "covered", label: "Land equity and mortgage the loan covers", kind: "money", v: Math.round(r.groups.land) - mine - mortgage, real: b.covered } : null
    ];
  }
  function financeRows(ctx, p, r, w) {
    var n = r.loan, by = { ltc: "loan to cost limit", ltv: "loan to value limit", typed: "typed" }, dated = p.begin ? monthLabels(p, r.t.n) : null;   /* dates once the plan has a start month, as on the cash flow card */
    return [
      { key: "loan", label: "Loan amount", sub: by[n.by], kind: "money", v: n.amount, strong: true },
      { key: "rate", label: "Interest rate", kind: "percent", v: num(p.rate), digits: 2 },
      { key: "interest", label: "Interest reserve", kind: "money", v: w.interest, real: r.interest }, { key: "fee", label: "Loan fee", kind: "money", v: w.fee, real: r.fee },
      { key: "fin", label: "Total financing cost", kind: "money", v: w.fin, real: r.fee + r.interest, strong: true },
      { key: "equity", label: "Equity required", sub: "before the first draw", kind: "money", v: funding(ctx, p, r).equity, real: n.equity, strong: true },
      { key: "due", label: "Equity left to fund at loan closing", kind: "money", v: n.due },
      { key: "calls", label: "Cash calls", kind: "money", v: n.calls },
      { key: "peak_loan", label: "Peak loan balance", sub: dated && dated[n.peak_month] ? dated[n.peak_month] : "month " + n.peak_month, kind: "money", v: n.peak },
      { key: "paid", label: "Loan paid off", kind: "text", v: dated && dated[n.paid_month] ? dated[n.paid_month] : "Month " + n.paid_month }
    ];
  }

  // ---------------------------------------------------------------- the inputs
  var PERTEXT = { total: "", sf: "/SF", unit: "/unit", month: "/month", unsold: "/unit/month" };
  /** A line's number as words: $33,200/unit, 5.7%. */
  function lineText(v, per) { return per === "pct" ? V.text("percent", v) : "$" + V.text("money", v) + (PERTEXT[per] || ""); }
  /** What the page reads beside the plan part of the rules. Numbers built before 1.4.0 carry none, and the parts that need it stay away. */
  function pageOf(ctx) { return cfgOf(ctx).plan_page || null; }
  function holdingOf(ctx) { var r = pageOf(ctx); return r && r.holding ? r.holding.ids || [] : null; }
  /** The test of an option, kept to the lines it still has and the fields still typed by hand. */
  var SET_BY_CLOSE = { "f-m_sale": 1, "f-closings": 1 };
  function testOf(O, p, cfg) { var out = {}; Object.keys(O.test).forEach(function (k) { if (k === "price" || (k.slice(0, 2) === "f-" && typeof O.test[k] === "number" && P.field(cfg, k.slice(2)) && !(P.closeOf(p) && SET_BY_CLOSE[k])) || p.lines.some(function (l) { return l.id === k; })) out[k] = O.test[k]; }); return out; }
  /** The option run again with each test value in place of its line's number: { p, r }, or null with no test switch on. */
  function testRun(ctx, O, p) {
    var cfg = cfgOf(ctx), test = testOf(O, p, cfg), any = Object.keys(test).length > 0, st = ctx.state, on = st.testOn === undefined ? any : st.testOn, q = on ? P.withTest(p, test) : null;
    return { on: on, any: any, n: Object.keys(test).length, test: test, p: q, r: q ? P.results(q, cfg, "base") : null };
  }
  /** What the reference project paid on the rows behind a line. Nothing here changes a number of this project. */
  function refOf(ctx, p, l) {
    var R = ctx.data.deal.reference;
    return function () {
      if (!R) return el("p", { class: "sm mut dref", "data-ref": l.id, text: "What the reference project paid shows after the next refresh." });
      var keys = (R.lines || {})[l.id] || [], sf = R.finished_sf || 0, units = R.units || 0;
      if (!keys.length) return el("p", { class: "sm mut dref", "data-ref": l.id, text: "No " + R.name + " line behind this." });
      function also(k) { return p.lines.filter(function (x) { return x.id !== l.id && ((R.lines || {})[x.id] || []).indexOf(k) >= 0; }).map(function (x) { return x.name; }); }
      function c(v) { return el("td", { class: "num", title: v === null || v === undefined ? null : U.exact(v), text: v === null || v === undefined ? U.MISSING : U.usdPlain(v) }); }
      return el("div", { class: "dref", "data-ref": l.id }, el("table", { class: "tight refs" }, el("thead", null, el("tr", null, U.th(R.name), U.th("Budget", true), el("th", { class: "num" }, "Paid ", el("span", { class: "tag rec", title: "Record: paid to date in " + R.name + "'s books.", text: "Record" })), U.th("% paid", true), el("th", { class: "num" }, "EAC ", el("span", { class: "tag calc", title: "Calculated: what is paid plus what is still expected.", text: "Calculated" })), U.th("EAC/SF", true), U.th("EAC/unit", true))),
        el("tbody", null, keys.map(function (k) {
          var x = (R.rows || {})[k], share = x ? also(k) : [];
          if (!x) return null;
          return el("tr", { "data-ref-row": k }, el("td", null, x.label, share.length ? el("span", { class: "rsub", text: "also behind " + share.join(", ") }) : null, x.note || (x.gross && R.gross_sf) ? el("span", { class: "rsub", text: [x.note, x.gross && R.gross_sf ? "$" + (x.eac / 100 / R.gross_sf).toFixed(2) + " per gross SF" : ""].filter(Boolean).join(": ") }) : null),
            c(x.budget), c(x.paid), el("td", { class: "num", text: x.budget ? C.percent(x.paid / x.budget, 0) : "" }), c(x.eac), el("td", { class: "num", text: sf ? "$" + (x.eac / 100 / sf).toFixed(2) : "" }), el("td", { class: "num", text: units ? U.usdPlain(Math.round(x.eac / units)) : "" }));
        }))), el("p", { class: "sm mut", text: "Numbers of " + C.usDate(R.as_of) + ". " + (sf ? C.dollars(sf * 100) + " finished SF" : "") + (units ? ", " + C.plural(units, "unit", "units") : "") + ". Reference only." }));
    };
  }
  /** A rate per SF with as many decimals as its amount needs: one worked out from a total carries more than the box shows. */
  function rateText(v, sf) { var x = lineText(v, "total"); for (var d = 3; d < 8 && Math.round(Number(x.replace(/[$,]/g, "")) * sf) !== Math.round(v * sf); d++) x = "$" + v.toLocaleString("en-US", { maximumFractionDigits: d }); return x; }
  /** How a line gets to its amount, in words: its number, what it is taken by, and the amount the table shows. */
  function mathOf(l, p, cfg, amount, of) {
    if (l.v === "") return "Nothing typed yet";
    var by = P.amountOf(Object.assign({}, l, { v: 1 }), p, P.timeline(p), cfg), units = num(p.units), x = lineText(l.v, l.per).replace(/\/.*$/, "");
    if (l.per === "sf") x = rateText(l.v, by);
    if (l.per === "total") return U.usdPlain(amount * 100) + " lump sum";
    return x + " x " + (l.per === "pct" ? U.usdPlain(Math.round(by) * 100) + " " + of : l.per === "sf" ? C.dollars(by * 100) + " SF" + (units > 1 ? " (" + units + " units x " + C.dollars(num(p.sf) * 100) + ")" : "") : l.per === "unit" ? C.plural(units, "unit", "units") : l.per === "unsold" ? C.plural(by, "unit-month", "unit-months") + " unsold" : C.plural(by, "month", "months")) + " = " + U.usdPlain(amount * 100);
  }
  function inputs(ctx, O, r, live, X) {
    var p = O.now.inputs, cfg = cfgOf(ctx), st = ctx.state, t = P.timeline(p), sf = num(p.units) * num(p.sf), w = r.ok ? whole(r, p) : null, G = P.rulesOf(cfg).groups, comps = ctx.data.deal.comps, near = compsFor(ctx, p), seed = O.seed.inputs, filled = ctx.data.deal.filled || {}, from = ctx.data.deal.sources || {};
    var PR = pageOf(ctx), ids = holdingOf(ctx), steps = PR ? PR.click_steps : null, fixed = PR ? PR.fixed : null, test = X ? X.test : {}, tw = X && X.on && X.r.ok ? whole(X.r, X.p) : null, noTest = X && X.on && !X.r.ok;
    /* the view is his pick and never follows a value: a box stays where it is while he types in it */
    var view = !fixed ? "category" : st.kindView || fixed.opens || "bottom";
    function put(change, o) { var q = clone(current(ctx, V.options(ctx, O.seed).now.inputs)); change(q); O.write(q, o); }
    function tv(v) { return tw ? v : noTest ? null : undefined; }
    function differs(a, b) { return !(a === b || P.near(a, b)); }
    /** The test value of a box: it shows the baseline's number until changed, and is a test only while it differs. */
    function testBox(key, id, label, kind, v, unit, wrong, table, lim, was, now) {
      var has = test[key] !== undefined;
      return { id: id + "-t", kind: kind, v: has ? test[key] : v, label: label + ", test", unit: unit, steps: table, lim: lim, wrong: wrong, on: has, amount: has && tw ? now : null, diff: has && tw && w && was !== null ? now - was : null, blank: kind !== "percent" && v === "" && !has ? "none" : null,
        set: function (x) { var same = x === "" || P.near(x, v); if (!same) st.testOn = true; O.setTest(key, same ? "" : x, { what: label + ", test", box: id + "-t" }); } };
    }
    /** A test value kept in a line's basis, restated when the basis changes so its amount stays. */
    function restate(key, to) { if (test[key] === undefined) return; var out = Object.assign({}, O.test); if (to === null || to === undefined) delete out[key]; else out[key] = to; O.putTest(out); }
    /** Where a field's number comes from, as sourceOf says it for a line. was: the published one as text. */
    function fieldSource(key, was) {
      var said = filled[key] || from[key] || "", none = p[key] === "" || p[key] === undefined;
      return differs(p[key], seed[key]) ? "Your number. Was " + (was || "blank") + (said ? ": " + said : "") : said || (none ? "Blank, so not used" : "No source on file");
    }
    function fld(key, label, unit, says, opt) {
      var d = P.field(cfg, key), kind = d.kind === "percent" ? "percent" : d.kind === "money" ? "money" : "number", was = seed[key];
      var wrong = function (v) { return P.wrong(d, v); }, asm = V.asm(O, "f-" + key, [fieldSource(key, V.text(kind, was))], []);
      return Object.assign({ id: "f-" + key, label: label, kind: kind, v: p[key], unit: unit, says: says, blank: d.required ? null : "none", wrong: wrong, set: function (v) { put(function (q) { q[key] = v; }); }, note: noteFor(ctx, p, key),
        back: typeof was === "number" && differs(p[key], was) ? { text: V.text(kind, was), act: function () { put(function (q) { q[key] = was; }, { what: label + ", back to published", box: null }); } } : null,
        detail: { asm: asm, test: X ? testBox("f-" + key, "f-" + key, label, kind, p[key], unit, wrong, null, null, null, null) : null } }, opt || {});
    }
    /* a target is what the results are held against, not part of the cost model, so it has no test box */
    function target(key, label, unit) { var f = fld(key, label, unit, ""); f.detail = { asm: f.detail.asm }; return f; }
    function pick(key, label, list, says) { return { detail: { asm: V.asm(O, "f-" + key, [fieldSource(key, String(seed[key] || ""))], []) }, id: "f-" + key, label: label, pick: list, v: p[key], says: says, note: noteFor(ctx, p, key), set: function (v) { put(function (q) { q[key] = v; }, { what: label, box: null }); } }; }
    function at(l) { return P.amountOf(l, p, t, cfg); }
    /** Another basis is not another number: the same amount in $/unit and in $/SF is the published one still. */
    function sameAmount(l, pub) { var was = at(Object.assign({}, l, { v: pub.v, per: pub.per })); return Math.abs(at(l) - was) < 0.5 && (was !== 0 || Number(l.v) === Number(pub.v)); }
    /** Where a line's number comes from: its source while it is the published number, and what it was once it is not. */
    function sourceOf(l, pub) {
      if (!pub) return "Line added by you";
      var said = pub.note || filled[l.id] || from[l.id] || "", same = l.per === pub.per ? !differs(l.v, pub.v) : l.v !== "" && pub.v !== "" && sameAmount(l, pub);
      return same ? said || "No source on file" : "Your number. Was " + (pub.v === "" ? "blank" : lineText(pub.v, pub.per)) + (said ? ": " + said : "");
    }
    /** A line that can not be worked out yet: nothing typed, or a percent or a rate of something still blank. */
    function open(l) { return l.v === "" || !at(Object.assign({}, l, { v: 1 })); }
    function kindOf(l) { return fixed ? P.kindOf(l, { flips: O.flips, holding: ids, seed: seed.lines, rule: fixed.rule }) : null; }
    function lineOf(l, g) {
      var win = P.windowOf(l, t, cfg), free = l.g !== "sale" && l.per !== "unsold", off = P.counted(l, p) ? null : "no partner only", id = "l-" + l.id, pub = seed.lines.filter(function (x) { return x.id === l.id; })[0] || null, kind = l.g === "sale" ? null : kindOf(l), rule = kind ? P.kindOf(l, { holding: ids, seed: seed.lines, rule: fixed.rule }) : null;
      var boxKind = l.per === "pct" ? "percent" : "money", lim = [0, l.per === "pct" ? 1 : 1e9], table = steps ? steps.line[l.per] : null;
      function on(q) { return q.lines.filter(function (x) { return x.id === l.id; })[0]; }
      function swap(per) { var made = P.rebase(l, per, p, cfg); return settled(made ? made.v : 0, per, [on(O.was), on(seed)]); }
      function wrong(v) { return P.wrongAmount(l, v, cfg); }
      return { id: id, name: l.name, label: l.name, v: l.v, kind: boxKind, per: l.per, pers: P.basesOf(l, p, cfg), pctOf: g.pct_of, note: l.note, off: off, share: g.key !== "sale", steps: table, lim: lim, kindOf: kind,
        chip: kind === "fixed" && view === "category" ? { text: "fixed", cls: "fx", title: "A fixed cost: it does not move with size, unit count or time." } : null,
        total: r.ok ? r.lines[l.id] : at(l), whole: w ? w.lines[l.id] : open(l) ? null : Math.round(at(l)), testWhole: tv(tw ? tw.lines[l.id] : 0), testReal: tw ? X.r.lines[l.id] : undefined,
        wrong: wrong,
        set: function (v) { put(function (q) { var x = on(q); x.v = v; delete x.note; }); },
        setPer: function (per) { var made = swap(per), mine = test[l.id] === undefined ? null : P.rebase(Object.assign({}, l, { v: test[l.id] }), per, p, cfg); forget(id); forget(id + "-t"); put(function (q) { var x = on(q); x.per = per; x.v = made; }, { what: l.name + ", basis", box: null }); restate(l.id, mine ? mine.v : null); ctx.render(); },
        setName: function (text) { put(function (q) { on(q).name = text; }); },
        back: pub && pub.v !== "" && (differs(l.v, pub.v) || l.per !== pub.per) ? { text: lineText(pub.v, pub.per), act: function () { forget(id + "-t"); put(function (q) { var x = on(q); x.v = pub.v; x.per = pub.per; if (pub.note) x.note = pub.note; else delete x.note; }, { what: l.name + ", back to published", box: null }); if (l.per !== pub.per) restate(l.id, null); } } : null,
        drop: l.id === "land" ? null : function () { var at = p.lines.findIndex(function (x) { return x.id === l.id; }); put(function (q) { q.lines.splice(at, 1); }, { what: l.name + " removed", box: null }); restate(l.id, null); ctx.render(); },
        detail: off ? null : { hint: "Assumptions" + (ctx.data.deal.reference ? ", and what " + ctx.data.deal.reference.name + " paid" : ""),
          asm: V.asm(O, l.id, [sourceOf(l, pub)], [mathOf(l, p, cfg, w ? w.lines[l.id] : Math.round(at(l)), g.pct_of), tw && (test[l.id] !== undefined || Math.abs(X.r.lines[l.id] - r.lines[l.id]) > 0.005) ? "Test: " + mathOf(Object.assign({}, l, { v: test[l.id] === undefined ? l.v : test[l.id] }), X.p, cfg, tw.lines[l.id], g.pct_of) : null]),
          test: testBox(l.id, id, l.name, boxKind, l.v, l.per === "pct" ? "% of " + g.pct_of : V.PER[l.per], wrong, table, lim, w ? w.lines[l.id] : 0, tw ? tw.lines[l.id] : 0),
          kind: kind ? { v: kind, rule: rule, flipped: kind !== rule, pick: [["fixed", "Fixed"], ["variable", "Variable"]], set: function (k) { O.flip(l.id, k === rule ? null : k, l.name); var shown = held(l) ? "holding" : l.g; ctx.state.open["g:" + (k === "fixed" ? "fx-" + shown : shown)] = true; } } : null,
          ref: l.g === "sale" ? null : refOf(ctx, p, l) },
        start: win.start, end: win.end, curve: win.curve, own: win.own, bar: true, curveText: l.g === "sale" ? "At closings" : l.per === "unsold" ? "While unsold" : null,
        setTime: free ? function (which, v) { put(function (q) { var x = on(q); if (which === "own") { delete x.start; delete x.end; delete x.curve; } else if (v === "") delete x[which]; else x[which] = v; }, which === "own" ? { what: l.name + ", months back to the phase's own", box: null } : undefined); if (which === "own") ["-start", "-end"].forEach(function (s) { forget(id + s); }); } : null };
    }
    function forget(id) { if (st.raw) { delete st.raw[id]; delete st.bad[id]; } }
    /** One group as shown: its lines, or the lines of one kind. key is the group the lines are published in, which a new line joins. */
    function group(key, label, mine, more) {
      var g = byKey[key], sum = 0, shown = 0, o = more || {};
      /* with no result yet the lines typed so far still add up to their group */
      if (!w) mine.forEach(function (l) { sum += at(l); shown += Math.round(at(l)); });
      function add(lists, list) { return mine.reduce(function (a, l) { return a + lists[list][l.id]; }, 0); }
      return { key: o.as || key, label: label, cost: true, says: o.says, foot: o.foot, whole: w ? add(w, "lines") : shown || !mine.some(open) ? shown : null, total: r.ok ? add(r, "lines") : sum, share: r.ok && key !== "sale" ? add(r, "lines") / r.total : undefined, test: tv(tw ? add(tw, "lines") : 0), testReal: tw ? add(X.r, "lines") : undefined,
        add: function () {
          var made; put(function (q) { made = P.newLine(q, key, cfg, Object.assign({}, O.notes, O.test, O.flips), o.newId ? o.newId.replace(/-$/, "") : null); if (o.newPer) made.per = o.newPer; q.lines.push(made); }, { what: "Line added to " + label, box: null });
          ctx.render(); var b = document.getElementById("l-" + made.id + "-name"); if (b) { b.focus(); b.select(); }
        },
        lines: mine.map(function (l) { return lineOf(l, g); }) };
    }
    function money(v) { return U.usdPlain(Math.round(v) * 100); }
    var unit = P.priceUnit(p), byKey = {}; G.forEach(function (g) { byKey[g.key] = g; });
    var priceWrong = function (v) { return v === "" || !(v > 0) ? "Needs a number." : v > 1e9 ? "Too large." : null; }, seedUnit = P.priceUnit(seed);
    var price = { id: "f-price", label: "Sale price", kind: "money", v: p.price, per: p.price_per, pers: num(p.sf) > 0 ? ["unit", "sf", "total"] : ["unit", "total"], note: noteFor(ctx, p, "price"), steps: steps ? steps.price[p.price_per] : null, lim: [0, 1e9],
      wrong: priceWrong, set: function (v) { put(function (q) { q.price = v; }); },
      setPer: function (per) {
        function to(u) { return per === "sf" ? u / num(p.sf) : per === "total" ? u * num(p.units) : u; }
        var made = p.price === "" ? "" : settled(to(unit), per, [O.was, seed].map(function (q) { return { per: q.price_per, v: q.price }; })), mine = test.price === undefined ? null : to(P.priceUnit(Object.assign({}, p, { price: test.price })));
        forget("f-price"); forget("f-price-t"); put(function (q) { q.price = made; q.price_per = per; }, { what: "Sale price, basis", box: null }); restate("price", mine); ctx.render();
      },
      back: seed.price !== "" && (differs(p.price, seed.price) || p.price_per !== seed.price_per) ? { text: lineText(seed.price, seed.price_per), act: function () { forget("f-price-t"); put(function (q) { q.price = seed.price; q.price_per = seed.price_per; }, { what: "Sale price, back to published", box: null }); if (p.price_per !== seed.price_per) restate("price", null); } } : null,
      detail: { asm: V.asm(O, "price", [p.price !== "" && seed.price !== "" && Math.abs(unit - seedUnit) < 0.005 ? filled.price_unit || "No source on file" : sourceOf({ v: p.price, per: p.price_per, id: "price" }, { v: seed.price, per: seed.price_per, note: filled.price_unit }), near && near.source ? "Comps: " + near.source : ""], r.ok ? [priceMath(p, r.gross), X && X.r && X.r.ok && Math.abs(X.r.gross - r.gross) > 0.005 ? "Test: " + priceMath(X.p, X.r.gross) : null] : []),
        test: Object.assign(testBox("price", "f-price", "Sale price", "money", p.price, V.PER[p.price_per], priceWrong, steps ? steps.price[p.price_per] : null, [0, 1e9], Math.round(r.ok ? r.gross : 0), X && X.r && X.r.ok ? Math.round(X.r.gross) : 0), { gain: true }) },
      says: [p.price === "" ? "" : p.price_per === "unit" ? (num(p.sf) ? "$" + (unit / p.sf).toFixed(2) + "/SF" : "") : money(unit) + "/unit", near ? ". Comps $" + C.compact(Math.round(near.low * 100), 2) + " to $" + C.compact(Math.round(near.high * 100), 2) : ""] };
    function priceMath(q, gross) { return q.price_per === "total" ? money(gross) + " for the whole project" : (q.price_per === "sf" ? rateText(q.price, num(q.units) * num(q.sf)) : lineText(q.price, "total")) + " x " + (q.price_per === "sf" ? C.dollars(num(q.units) * num(q.sf) * 100) + " SF" : C.plural(num(q.units), "unit", "units")) + " = " + money(gross); }
    var area = sf ? C.dollars(sf * 100) + " SF" : "", months = function (n) { return "months " + n; };
    /* the cost groups as shown: a holding line keeps its published group in the numbers and shows in a group of its own */
    function held(l) { return ids !== null && l.g !== "sale" && P.holds(l, ids); }
    var SHOWN = ["land", "predev", "site", "hard", "soft", "holding", "contingency"], lists = {}, labels = {};
    SHOWN.forEach(function (k) { lists[k] = k === "holding" ? p.lines.filter(held) : p.lines.filter(function (l) { return l.g === k && !held(l); }); labels[k] = k === "holding" ? PR && PR.holding ? PR.holding.label : "" : byKey[k].label; });
    if (ids === null) SHOWN.splice(SHOWN.indexOf("holding"), 1);
    function shownGroup(k, kind) {
      var mine = kind ? lists[k].filter(function (l) { return kindOf(l) === kind; }) : lists[k], pers = byKey[k === "holding" ? "soft" : k].per, more = { as: kind === "fixed" ? "fx-" + k : k };
      if (k === "holding") { more.newId = PR.holding.new_id; more.newPer = PR.holding.new_basis; more.foot = PR.holding.note; }
      else if (kind === "variable") more.newPer = pers.filter(function (x) { return x !== "total"; })[0];
      else if (kind === "fixed") more.newPer = "total";
      return { g: group(k === "holding" ? "soft" : k, labels[k], mine, more), mine: mine };
    }
    /** A part shows when it has a line, whatever the line's number: a zero or a blank typed on the way to a number hides nothing. */
    function alive(x) { return x.mine.length > 0; }
    var finance = { key: "financing", label: "Financing", cost: true, whole: w ? w.fin : null, total: r.ok ? r.fee + r.interest : 0, share: r.ok ? (r.fee + r.interest) / r.total : undefined, test: tv(tw ? tw.fin : 0), testReal: tw ? X.r.fee + X.r.interest : undefined,
      fields: [fld("ltc", "Loan to cost limit", ""), fld("ltv", "Loan to value limit", ""), fld("loan_override", "Loan amount, if set", "$", !r.ok ? "" : !(num(p.loan_override) > 0) ? money(r.loan.amount) + " from the limits" : num(p.loan_override) > r.total ? "more than total project cost" : ""), fld("rate", "Interest rate", "a year"), fld("loan_fee_pct", "Loan fee rate", "of loan")],
      lines: r.ok ? [{ id: "l-loan-fee", label: "Loan fee", detail: { asm: V.asm(O, "l-loan-fee", ["Worked out from this plan's loan"], [feeMath(p, r, w.fee), tw && Math.abs(X.r.fee - r.fee) > 0.005 ? "Test: " + feeMath(X.p, X.r, tw.fee) : ""]) }, name: "Loan fee", total: r.fee, whole: w.fee, testWhole: tv(tw ? tw.fee : 0), testReal: tw ? X.r.fee : undefined, start: t.pre, end: t.pre, curveText: "At loan closing", bar: true }, { id: "l-loan-interest", label: "Interest reserve", detail: { asm: V.asm(O, "l-loan-interest", ["Worked out month by month from this plan's loan balance"], [V.interestMath(num(p.rate), r.rows.interest, w.interest), tw && Math.abs(X.r.interest - r.interest) > 0.005 ? "Test: " + V.interestMath(num(X.p.rate), X.r.rows.interest, tw.interest) : ""]) }, name: "Interest reserve", total: r.interest, whole: w.interest, testWhole: tv(tw ? tw.interest : 0), testReal: tw ? X.r.interest : undefined, start: t.pre, end: r.loan.paid_month, curveText: "On the balance", bar: true }] : [] };
    function feeMath(q, x, fee) { return V.text("percent", num(q.loan_fee_pct)) + " x " + money(x.loan.amount) + " loan = " + money(fee); }
    var costs = [];
    if (view === "bottom") {
      var vars = SHOWN.map(function (k) { return shownGroup(k, "variable"); }).filter(alive), fix = SHOWN.map(function (k) { return shownGroup(k, "fixed"); }).filter(alive);
      var sumOf = function (list, f) { return list.reduce(function (a, x) { return a + (x.g[f] || 0); }, 0); };
      /* with no result yet a block still adds what its groups show, and is missing when one of them is */
      var block = function (key, label, list, extra) { var parts = list.map(function (x) { return x.g; }).concat(extra ? [extra] : []), gap = parts.some(function (g) { return g.whole === null; }), total = sumOf(list, "total") + (extra ? extra.total : 0);
        return { block: true, key: key, label: label, whole: gap ? null : sumOf(list, "whole") + (extra ? extra.whole : 0), total: total, share: r.ok ? total / r.total : undefined, test: tv(tw ? sumOf(list, "test") + (extra ? extra.test : 0) : 0), testReal: tw ? sumOf(list, "testReal") + (extra ? extra.testReal : 0) : undefined }; };
      costs = [block("variable", "Variable costs", vars, finance)].concat(vars.map(function (x) { return x.g; }), [finance, block("fixed", "Fixed costs", fix)], fix.map(function (x) { return x.g; }));
    } else costs = SHOWN.map(function (k) { return shownGroup(k).g; }).concat([finance]);
    /* closing month by unit: kept as months after completion, shown as the plan month */
    var typed = P.closeOf(p), closeAt = typed || P.closings(p), last = cfg.max_months - 1, timingFields;
    function patternField(key, label, unit, says) { return typed ? Object.assign(fld(key, label, unit, "set by closing months"), { locked: true, detail: { asm: V.asm(O, "f-" + key, ["Not used: the closing months are typed"], []) }, back: { text: "the pattern", act: function () { closeAt.forEach(function (c, i) { forget("f-close-" + i); }); put(function (q) { delete q.close; }, { what: "Closing months back to the pattern", box: null }); } } }) : fld(key, label, unit, says); }
    timingFields = [fld("m_pre", "Pre-development", "months", t.pre ? months("0 to " + (t.pre - 1)) : ""), fld("m_build", "Construction", "months", months(t.pre + " to " + (t.done - 1))), patternField("m_sale", "Completion to first closing", "months", "first closing in month " + t.first), patternField("closings", "Closings per month", "units", "last closing in month " + t.last)];
    /* a start month turns the plan's month numbers into dates on the cash flow card. It changes no figure */
    if (PR) {
      var starts = [["", "Month numbers"]], first = ctx.today().slice(0, 7) + "-01";
      for (var k = -12; k <= 36; k++) { var d = C.addMonths(first, k); starts.push([d.slice(0, 7), C.monthName(d)]); }
      if (p.begin && !starts.some(function (x) { return x[0] === p.begin; })) starts.push([p.begin, C.monthName(p.begin + "-01")]);
      timingFields.unshift({ detail: { asm: V.asm(O, "f-begin", [p.begin ? "Your pick" : "Not set"], []) }, id: "f-begin", label: "Start month", pick: starts, v: p.begin || "", unit: "", says: p.begin ? "month 0 of the plan" : "",
        set: function (v) { put(function (q) { if (v) q.begin = v; else delete q.begin; }, { what: "Start month", box: null }); } });
    }
    if (PR && r.ok && closeAt.length === num(p.units)) closeAt.forEach(function (c, i) {
      timingFields.push({ detail: { asm: V.asm(O, "f-close-" + i, [typed ? "Your months" : "The pattern: " + C.plural(num(p.m_sale), "month", "months") + " to the first closing, then " + V.text("number", num(p.closings)) + " a month"], []) }, id: "f-close-" + i, label: "Closing month, unit " + (i + 1), kind: "number", v: t.done + c, unit: "month", says: c === 0 ? "at completion" : c + (c === 1 ? " month" : " months") + " after completion",
        wrong: function (v) { return v === "" ? "Needs a month." : Math.floor(v) !== v ? "Whole months only." : v < t.done ? "On or after completion, month " + t.done + "." : v > last ? "The plan's limit is month " + last + "." : null; },
        set: function (v) { put(function (q) { var now = P.closeOf(q) || P.closings(q); now[i] = v - t.done; q.close = now; });
          /* the two fields of the pattern stand down, and a test on them with it: it would be kept with nothing on screen to clear it */
          if (Object.keys(SET_BY_CLOSE).some(function (k) { return O.test[k] !== undefined; })) { var kept = Object.assign({}, O.test); Object.keys(SET_BY_CLOSE).forEach(function (k) { delete kept[k]; forget(k + "-t"); }); O.putTest(kept); } } });
    });
    var unitsField = fld("units", "Units", "");
    unitsField.set = function (v) { var had = !!typed; closeAt.forEach(function (c, i) { forget("f-close-" + i); }); put(function (q) { q.units = v; delete q.close; }); if (had) ctx.say("The number of units changed, so the closing months went back to the pattern. Undo brings them back."); };
    /** The option with the test values as its own numbers. A number that was in test is the owner's, so its source goes. */
    function tested() { var q = P.withTest(p, test); q.lines.forEach(function (l) { if (test[l.id] !== undefined) delete l.note; }); return q; }
    return V.inputs(ctx, { sf: sf, cost: r.ok ? r.total : 0, live: live, timing: { last: t.last },
      kinds: fixed ? { view: view, pick: [["category", "By category"], ["bottom", "Fixed at the bottom"]], set: function (k) { st.kindView = k; } } : null,
      test: X ? { on: X.on, any: X.any, n: X.n, set: function (on) { st.testOn = on; }, clear: function () { st.testOn = X.on; O.clearTest(); }, adopt: function () { O.adopt(tested()); st.testOn = undefined; }, save: function () { st.testOn = undefined; return O.saveTest(tested()); } } : null,
      groups: [
        { key: "product", label: "Product", open: true, says: [p.units === "" ? "" : p.units + (p.units === 1 ? " unit" : " units"), area].filter(Boolean).join(", "), fields: [unitsField, fld("sf", "Finished SF per unit", "SF", area && area + " total")] },
        { key: "revenue", label: "Revenue", open: true, says: unit && num(p.units) ? money(unit * num(p.units)) + " gross" : "", fields: [price], whole: r.ok ? Math.round(r.gross) : null, test: tv(X && X.r && X.r.ok ? Math.round(X.r.gross) : 0) }
      ].concat(costs, [
        { sum: true, key: "cost", label: "Total project cost", whole: w ? w.total : null, total: r.ok ? r.total : 0, share: r.ok ? 1 : undefined, test: tv(tw ? tw.total : 0), testReal: tw ? X.r.total : undefined },
        group("sale", byKey.sale.label, p.lines.filter(function (l) { return l.g === "sale"; })),
        { key: "timing", label: "Timing", says: t.n + " months", fields: timingFields },
        { key: "partner", label: "Partnership", says: p.partner === "Yes" ? C.percent(1 - num(p.gc_profit), 0) + " / " + C.percent(num(p.gc_profit), 0) : "none", fields: [pick("partner", "Builder partner", [["Yes", "Yes"], ["No", "No"]])].concat(p.partner === "Yes" ? [fld("gc_profit", "Partner's share of profit", ""), fld("gc_calls", "Partner's share of cash calls", ""), pick("return_first", "Land equity returned before the split", [["Yes", "Yes"], ["No", "No"]])] : []).concat(P.field(cfg, "land_owed") ? [fld("land_owed", "Mortgage on the land", "$", "paid off at loan closing")] : []) },
        { key: "targets", label: "Targets", fields: [target("min_margin", "Minimum margin on cost", ""), target("opp", "Discount rate", "a year")] }
      ]) });
  }
  /** Where a number filled in by a refresh came from, for as long as it is still that number. */
  function noteFor(ctx, p, key) {
    var seed = seedOf(ctx).inputs, from = ctx.data.deal.filled || {}, note = from[key === "price" ? "price_unit" : key];
    return note && (key === "price" ? P.near(P.priceUnit(p), P.priceUnit(seed)) : p[key] === seed[key]) ? note : null;
  }
  /** Estimate while any number behind the results is still a filled-in one, naming each. Calculated once none is. */
  function tagOf(ctx, p) {
    var cfg = cfgOf(ctx), est = p.lines.filter(function (l) { return l.note && P.counted(l, p); }).map(function (l) { return { t: l.name, v: null }; });
    Object.keys(ctx.data.deal.filled || {}).forEach(function (k) { if (k === "target" || k === "stretch") return; var key = k === "price_unit" || k === "price_sf" ? "price" : k, d = P.field(cfg, key); if (noteFor(ctx, p, key)) est.unshift({ t: key === "price" ? "Sale price" : key === "partner" ? "Builder partner" : d ? d.label : key, v: null }); });
    return U.tag(est.length ? { kind: "estimate", est: est } : { kind: "calculated", from: ["your inputs"] });
  }
  function compsFor(ctx, p) { var D = ctx.data.deal; return window.BudgetDeal.compsFor(D.comps, num(p.sf), (D.rules.opening || {}).size_within || 0); }

  // ---------------------------------------------------------------- cash flow timing
  var STAGES = [["land", "Land", "#f47230"], ["predev", "Pre-development", "#257de0"], ["site", "Site work", "#00b894"], ["hard", "Hard costs", "#f2a600"], ["soft", "Soft costs", "#ee7fac"], ["holding", "Holding costs", "#008a17"], ["contingency", "Contingency", "#6a4ce2"], ["financing", "Interest and loan fee", "#ec4647"]];
  /** The name of a plan month: its number, or its date once the plan has a start month. */
  function monthLabels(p, n) { var out = [], m, d; for (m = 0; m < n; m++) { d = p.begin ? C.addMonths(p.begin + "-01", m) : null; out.push(d ? C.monthName(d).slice(0, 3) + " " + d.slice(2, 4) : "M" + m); } return out; }
  function cash(ctx, p, r) {
    var cfg = cfgOf(ctx), n = r.t.n, R = r.rows, pays = funding(ctx, p, r), repaid = pays.repaid, left = pays.left, card = pays.card, months = monthLabels(p, n), rows = [], cost = [], G = P.rulesOf(cfg).groups, two = profits(p, r), partner = p.partner === "Yes";
    function add(key, label, by, more) { rows.push(Object.assign({ key: key, label: label, by: by }, more || {})); return by; }
    function plus(lists) { return months.map(function (x, i) { return lists.reduce(function (t, l) { return t + l[i]; }, 0); }); }
    function all(l) { return l.reduce(function (a, b) { return a + b; }, 0); }
    /* every month's whole dollars, and what pays for them, are worked out with Financing's */
    pays.parts.forEach(function (x, i) { cost.push(add(x[0], x[0] === "fee" ? "Loan fee" : x[0] === "interest" ? "Interest" : x[0] === "holding" ? STAGES[5][1] : G.filter(function (g) { return g.key === x[0]; })[0].label, pays.fit.costs[i])); });
    add("total", "Total project cost", plus(cost), { strong: true });
    rows.push({ head: "Funded by" });
    var first = pays.fit.funds[0], draw = pays.fit.funds[1], call = pays.fit.funds[2];
    add("equity", "Equity", first); add("draw", "Loan draws", draw); add("call", "Cash calls", call);
    rows.push({ head: "Sale" });
    var net = V.wholeBy(R.net);
    /* the whole loan, as on a project under construction: what the sales pay of it and, in the row under it, the cash that pays the rest */
    add("net", "Net sales", net); add("repaid", "Loan repaid", repaid.map(function (v, i) { return -v - left[i]; }));
    if (left.some(Boolean)) add("left", "Cash to pay off the loan", left);
    add("dist", "Distributions", net.map(function (v, i) { return v - repaid[i]; }), { strong: true });
    var bal = 0; add("balance", "Loan balance", draw.map(function (v, i) { bal += v - repaid[i] - left[i]; return Math.max(0, bal); }), { kind: "end" });
    rows.push({ head: "What the returns are worked from" });
    var proj = add("project", "Project cash flow, before the loan", V.wholeBy(r.flows.unlevered, Math.round(r.unlevered.profit)), { strong: true }); add("project_run", "Running total", V.running(proj), { kind: "end" });
    var you = add("you", "Your cash flow", V.wholeBy(r.flows.you, two.yours), { strong: true }); add("you_run", "Running total", V.running(you), { kind: "end" });
    /* the key numbers, each under the name Returns uses for it */
    var K = C.cashKeys(r.flows.you), calls = r.loan.calls, mine = partner ? calls * (1 - num(p.gc_calls)) : calls, firstCall = null, landEq = r.groups.land - num(p.land_owed);
    R.call.forEach(function (v, i) { if (firstCall === null && v + R.left[i] > 0.005) firstCall = i; });
    function usd(v) { return U.usdPlain(Math.round(v) * 100); }
    function irr(x) { var s = V.show({ kind: "irr", v: x }, cfg); return { value: s.text, bad: s.bad, title: s.tip }; }
    var back = K.back_month === null ? "not in this plan" : months[K.back_month], inside = r.loan.peak > R.balance.reduce(function (a, v) { return Math.max(a, v); }, 0) + 1;
    return V.cashCard(ctx, { card: card, months: months, stages: STAGES, table: { rows: rows }, peak: Math.round(r.loan.peak),
      head: ["Peak equity " + usd(r.peak) + (K.peak_month === null ? "" : ", " + months[K.peak_month]), "Your money back: " + back],
      keys: [{ id: "peak", label: "Peak equity, land included", value: usd(r.peak), sub: K.peak_month === null ? "" : months[K.peak_month] },
        num(p.land_owed) > 0 ? { id: "cash", label: "Peak cash, net of land equity", value: usd(r.peak - landEq), sub: usd(landEq) + " of land equity" } : null,
        { id: "loan", label: "Peak loan balance", value: usd(r.loan.peak), sub: months[r.loan.peak_month] + (inside ? ", before the sale pays it down" : "") },
        { id: "calls", label: "Cash calls", value: usd(calls), sub: calls > 0.5 ? (partner ? "you " + usd(mine) + ", " : "") + "first in " + months[firstCall] : "none" },
        { id: "back", label: "Your money back", value: back, bad: K.back_month === null, sub: K.back_month === null ? "ends at " + usd(K.end) : "the running total stays at zero or above" },
        Object.assign({ id: "irr", label: "Your IRR" }, irr(r.irr)), Object.assign({ id: "unlevered_irr", label: "Project IRR, no loan" }, irr(r.unlevered_irr))],
      notes: ["IRR is the yearly rate that brings a row to zero, and profit is the row's total. Money in counts every dollar put in, and the multiple is every dollar back over it, as the workbook's screener does."] });
  }

  // ---------------------------------------------------------------- the tab
  T.planOption = function (ctx) { return V.options(ctx, seedOf(ctx)); };
  T.proforma_planning = function (ctx) {
    var cfg = cfgOf(ctx), O = V.options(ctx, seedOf(ctx)), bar = V.optionBar(ctx, O), p, r, even;
    O.now.inputs = current(ctx, O.now.inputs);
    O.was = current(ctx, O.was);
    var PRc = pageOf(ctx), hold = PRc && PRc.holding ? { ids: PRc.holding.ids || [], label: PRc.holding.label } : null;
    if (ctx.state.view === "compare" && O.list.length > 1) return [bar, V.compare(ctx, O, O.list.map(function (o) {
      var q = current(ctx, o.inputs), x = P.results(q, cfg, "base");
      return x.ok ? { name: o.name, tone: V.toneOf(O, o.name), rows: compareRows(q, x, cfg, hold) } : { name: o.name, tone: V.toneOf(O, o.name), problem: x.problems[0].message };
    }), cfg)];
    p = O.now.inputs; r = P.results(p, cfg, "base");
    var X = testRun(ctx, O, p);
    if (!r.ok) return [bar, V.page(inputs(ctx, O, r, null, X), V.card("plan_results", "Returns", null, el("ul", { class: "problems", id: "plan-problems" }, r.problems.map(function (x) { return el("li", { "data-key": x.key, text: x.message }); }))), null)];
    even = P.breakEven(p, cfg, "base");
    var rows = resultRows(p, r, even), cells = P.grid(p, cfg), steps = P.rulesOf(cfg).grid, unit = P.priceUnit(p), hardSf = num(p.units) * num(p.sf) ? r.groups.hard / (num(p.units) * num(p.sf)) : 0, left;
    /* the Test column: the option run again on its test values. Everything else on the page stays on the baseline */
    var tested = !X.on ? null : X.r.ok ? { rows: resultRows(X.p, X.r, P.breakEven(X.p, cfg, "base")) } : { problem: X.r.problems[0].message };
    left = inputs(ctx, O, r, V.live(rows, cfg, tested), X);
    function scenario(which, label) {
      var x = P.results(p, cfg, which), pre = which === "downside" ? "d_" : "u_";
      function f(key, text) { var d = P.field(cfg, pre + key), kind = d.kind === "percent" ? "percent" : "number", was = O.seed.inputs[pre + key]; return { id: "f-" + pre + key, label: text, kind: kind, v: p[pre + key], wrong: function (v) { return v === "" ? "Needs a number." : P.wrong(d, v) || V.wrongWay(which, key, v); }, set: function (v) { var q = clone(current(ctx, V.options(ctx, O.seed).now.inputs)); q[pre + key] = v; O.write(q); },
        back: typeof was === "number" && !(p[pre + key] === was || P.near(p[pre + key], was)) ? { text: V.text(kind, was), act: function () { var q = clone(current(ctx, V.options(ctx, O.seed).now.inputs)); q[pre + key] = was; O.write(q, { what: label + " " + text.toLowerCase() + ", back to published", box: null }); } } : null }; }
      return V.scenario(ctx, { which: which, label: label, fields: [f("price", "Sale price"), f("hard", "Hard cost"), f("months", "Months to closing")], rows: x.ok ? resultRows(p, x, P.breakEven(p, cfg, which), true) : [], base: rows, cfg: cfg, problem: x.ok ? null : x.problems[0].message,
        more: function () { return [twoWays(p, x, cfg, "two-" + which), payback(ctx, p, x, "payback-" + which)]; } });
    }
    return [bar, V.page(left,
      V.card("plan_results", ["Returns", tagOf(ctx, p)], null, V.table(ctx, "res-base", rows, cfg, tested), twoWays(p, r, cfg, "two-base"), payback(ctx, p, r, "payback"), scenario("downside", "Downside"), scenario("upside", "Upside")),
      [V.card("plan_financing", ["Financing", tagOf(ctx, p)], null, el("div", { class: "fin2" }, el("div", null, V.sub("The loan"), V.table(ctx, "res-financing", financeRows(ctx, p, r, whole(r, p)), cfg)),
        el("div", null, V.sub("The bank's view", [el("span", { class: "tag calc", text: "Worked out" }), el("span", { class: "tag notused", text: "not used in profit or returns" })]), V.table(ctx, "res-bank", bankRows(ctx, p, r), cfg)))),
        V.grid(ctx, { cells: cells, prices: steps.map(function (s) { return { step: s, text: "$" + C.compact(unit * (1 + s) * 100, 2).replace("$", "") }; }), hards: steps.map(function (s) { return { step: s, text: "$" + (hardSf * (1 + s)).toFixed(0) + "/SF" }; }) })],
      cash(ctx, p, r))];
  };
  /** hold: { ids, label } of the holding lines, or null on numbers that name none. Holding costs is a row of its own, taken out of
   *  the group its lines are counted in, so the rows still add to the total. */
  function compareRows(p, r, cfg, hold) {
    var w = whole(r, p), sf = num(p.units) * num(p.sf), G = P.rulesOf(cfg).groups, unit = P.priceUnit(p), u = r.unlevered;
    var held = hold ? p.lines.filter(function (l) { return l.g !== "sale" && P.holds(l, hold.ids); }) : [];
    function heldIn(g, from) { return held.reduce(function (a, l) { return a + (g === null || l.g === g ? from.lines[l.id] : 0); }, 0); }
    return [{ key: "units", label: "Units", kind: "text", v: p.units }, { key: "sf", label: "Finished SF per unit", kind: "text", v: C.dollars(num(p.sf) * 100) }, { key: "price", label: "Sale price per unit", kind: "money", v: unit }, { key: "price_sf", label: "Sale price per SF", kind: "sf", v: num(p.sf) ? unit / p.sf : null }, { head: "Cost" }]
      .concat(P.COST.map(function (g) { return { key: "c-" + g, label: G.filter(function (x) { return x.key === g; })[0].label, kind: "money", v: w.groups[g] - heldIn(g, w), real: r.groups[g] - heldIn(g, r) }; }))
      .concat(hold ? [{ key: "c-holding", label: hold.label, kind: "money", v: heldIn(null, w), real: heldIn(null, r) }] : [])
      .concat([{ key: "c-fin", label: "Financing", kind: "money", v: w.fin, real: r.fee + r.interest }, { key: "c-total", label: "Total project cost", kind: "money", v: w.total, real: r.total, strong: true }, { key: "c-sf", label: "Total cost per SF", kind: "sf", v: sf ? r.total / sf : null }, { head: "Returns" }])
      .concat(resultRows(p, r, P.breakEven(p, cfg, "base"), true).filter(function (x) { return ["total"].indexOf(x.key) === -1; }))
      .concat([{ key: "loan", label: "Loan amount", kind: "money", v: r.loan.amount }])
      .concat(u ? [{ head: "Project, no loan" }, { key: "u-profit", label: "Profit", kind: "money", v: Math.round(u.profit), real: u.profit }, { key: "u-irr", label: "IRR", kind: "irr", v: u.irr }, { key: "u-multiple", label: "Equity multiple", kind: "times", v: u.multiple }] : []);
  }
})();
