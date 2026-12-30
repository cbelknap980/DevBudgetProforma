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
      short ? null : { key: "npv", label: "NPV at " + C.percent(num(p.opp), 0), kind: "money", v: r.npv },
      short ? null : { key: "project_irr", label: "Project IRR, levered", kind: "irr", v: r.project_irr },
      short ? null : { key: "unlevered_irr", label: "Project IRR, unlevered", kind: "irr", v: r.unlevered_irr },
      { key: "even", label: "Break-even price per unit", kind: "money", v: even.even, title: even.even && sf ? "$" + (even.even / num(p.sf)).toFixed(2) + " per SF." : null },
      short ? null : { key: "even_margin", label: "Price per unit at " + C.percent(num(p.min_margin), 0) + " margin", kind: "money", v: even.margin }
    ].filter(Boolean);
  }
  function financeRows(p, r, w) {
    var n = r.loan, by = { ltc: "loan to cost limit", ltv: "loan to value limit", typed: "typed" };
    return [
      { key: "loan", label: "Loan amount", sub: by[n.by], kind: "money", v: n.amount, strong: true },
      { key: "ltv", label: "Loan to value", kind: "percent", v: n.ltv }, { key: "ltc", label: "Loan to total cost", kind: "percent", v: n.ltc },
      { key: "rate", label: "Interest rate", kind: "percent", v: num(p.rate), digits: 2 },
      { key: "interest", label: "Interest reserve", kind: "money", v: w.interest, real: r.interest }, { key: "fee", label: "Loan fee", kind: "money", v: w.fee, real: r.fee },
      { key: "fin", label: "Total financing cost", kind: "money", v: w.fin, real: r.fee + r.interest, strong: true },
      { key: "equity", label: "Equity required", sub: "before the first draw", kind: "money", v: n.equity, strong: true },
      { key: "due", label: "Equity left to fund at loan closing", kind: "money", v: n.due },
      { key: "calls", label: "Cash calls", kind: "money", v: n.calls },
      { key: "peak_loan", label: "Peak loan balance", sub: "month " + n.peak_month, kind: "money", v: n.peak },
      { key: "paid", label: "Loan paid off", kind: "text", v: "Month " + n.paid_month }
    ];
  }

  // ---------------------------------------------------------------- the inputs
  function inputs(ctx, O, r, live) {
    var p = O.now.inputs, cfg = cfgOf(ctx), t = P.timeline(p), sf = num(p.units) * num(p.sf), w = r.ok ? whole(r, p) : null, G = P.rulesOf(cfg).groups, comps = ctx.data.deal.comps, near = compsFor(ctx, p);
    function put(change) { var q = clone(current(ctx, V.options(ctx, O.seed).now.inputs)); change(q); O.write(q); }
    function fld(key, label, unit, says, opt) {
      var d = P.field(cfg, key), kind = d.kind === "percent" ? "percent" : d.kind === "money" ? "money" : "number";
      return Object.assign({ id: "f-" + key, label: label, kind: kind, v: p[key], unit: unit, says: says, blank: d.required ? null : "none", wrong: function (v) { return P.wrong(d, v); }, set: function (v) { put(function (q) { q[key] = v; }); }, note: noteFor(ctx, p, key) }, opt || {});
    }
    function pick(key, label, list, says) { return { id: "f-" + key, label: label, pick: list, v: p[key], says: says, note: noteFor(ctx, p, key), set: function (v) { put(function (q) { q[key] = v; }); } }; }
    function at(l) { return P.amountOf(l, p, t, cfg); }
    /** A line that can not be worked out yet: nothing typed, or a percent or a rate of something still blank. */
    function open(l) { return l.v === "" || !at(Object.assign({}, l, { v: 1 })); }
    function group(g) {
      var mine = p.lines.filter(function (l) { return l.g === g.key; }), sum = 0, shown = 0;
      /* with no result yet the lines typed so far still add up to their group */
      if (!w) mine.forEach(function (l) { sum += at(l); shown += Math.round(at(l)); });
      return { key: g.key, label: g.label, cost: true, whole: w ? w.groups[g.key] : shown || !mine.some(open) ? shown : null, total: r.ok ? r.groups[g.key] : sum, share: r.ok && g.key !== "sale" ? r.groups[g.key] / r.total : undefined,
        add: function () { var made; put(function (q) { made = P.newLine(q, g.key, cfg); q.lines.push(made); }); ctx.render(); var b = document.getElementById("l-" + made.id + "-name"); if (b) { b.focus(); b.select(); } },
        lines: mine.map(function (l) {
          var win = P.windowOf(l, t, cfg), free = l.g !== "sale" && l.per !== "unsold", off = P.counted(l, p) ? null : "no partner only";
          function on(q) { return q.lines.filter(function (x) { return x.id === l.id; })[0]; }
          function swap(per) { var made = P.rebase(l, per, p, cfg); return settled(made ? made.v : 0, per, [on(O.was), on(O.seed.inputs)]); }
          return { id: "l-" + l.id, name: l.name, label: l.name, v: l.v, kind: l.per === "pct" ? "percent" : "money", per: l.per, pers: P.basesOf(l, p, cfg), pctOf: g.pct_of, note: l.note, off: off, share: g.key !== "sale",
            total: r.ok ? r.lines[l.id] : at(l), whole: w ? w.lines[l.id] : open(l) ? null : Math.round(at(l)),
            wrong: function (v) { return P.wrongAmount(l, v, cfg); },
            set: function (v) { put(function (q) { var x = on(q); x.v = v; delete x.note; }); },
            setPer: function (per) { var made = swap(per); if (ctx.state.raw) { delete ctx.state.raw["l-" + l.id]; delete ctx.state.bad["l-" + l.id]; } put(function (q) { var x = on(q); x.per = per; x.v = made; }); ctx.render(); },
            setName: function (text) { put(function (q) { on(q).name = text; }); },
            drop: l.id === "land" ? null : function () { var at = p.lines.findIndex(function (x) { return x.id === l.id; }); put(function (q) { q.lines.splice(at, 1); }); ctx.offerUndo(l.name + " removed.", function () { put(function (q) { if (!on(q)) q.lines.splice(at, 0, clone(l)); }); }); ctx.render(); },
            start: win.start, end: win.end, curve: win.curve, own: win.own, bar: true, curveText: l.g === "sale" ? "At closings" : l.per === "unsold" ? "While unsold" : null,
            setTime: free ? function (which, v) { put(function (q) { var x = on(q); if (which === "own") { delete x.start; delete x.end; delete x.curve; } else if (v === "") delete x[which]; else x[which] = v; }); if (which === "own" && ctx.state.raw) ["-start", "-end"].forEach(function (s) { delete ctx.state.raw["l-" + l.id + s]; delete ctx.state.bad["l-" + l.id + s]; }); } : null };
        }) };
    }
    function money(v) { return U.usdPlain(Math.round(v) * 100); }
    var unit = P.priceUnit(p), byKey = {}; G.forEach(function (g) { byKey[g.key] = g; });
    var price = { id: "f-price", label: "Sale price", kind: "money", v: p.price, per: p.price_per, pers: num(p.sf) > 0 ? ["unit", "sf", "total"] : ["unit", "total"], note: noteFor(ctx, p, "price"),
      wrong: function (v) { return v === "" || !(v > 0) ? "Needs a number." : v > 1e9 ? "Too large." : null; }, set: function (v) { put(function (q) { q.price = v; }); },
      setPer: function (per) { var made = p.price === "" ? "" : settled(per === "sf" ? unit / num(p.sf) : per === "total" ? unit * num(p.units) : unit, per, [O.was, O.seed.inputs].map(function (q) { return { per: q.price_per, v: q.price }; })); if (ctx.state.raw) { delete ctx.state.raw["f-price"]; delete ctx.state.bad["f-price"]; } put(function (q) { q.price = made; q.price_per = per; }); ctx.render(); },
      says: [p.price === "" ? "" : p.price_per === "unit" ? (num(p.sf) ? "$" + (unit / p.sf).toFixed(2) + "/SF" : "") : money(unit) + "/unit", near ? ". Comps $" + C.compact(Math.round(near.low * 100), 2) + " to $" + C.compact(Math.round(near.high * 100), 2) : ""] };
    var area = sf ? C.dollars(sf * 100) + " SF" : "", months = function (n) { return "months " + n; };
    return V.inputs(ctx, { sf: sf, cost: r.ok ? r.total : 0, live: live, timing: { last: t.last }, groups: [
      { key: "product", label: "Product", open: true, says: [p.units === "" ? "" : p.units + (p.units === 1 ? " unit" : " units"), area].filter(Boolean).join(", "), fields: [fld("units", "Units", ""), fld("sf", "Finished SF per unit", "SF", area && area + " total")] },
      { key: "revenue", label: "Revenue", open: true, says: unit && num(p.units) ? money(unit * num(p.units)) + " gross" : "", fields: [price] },
      group(byKey.land), group(byKey.predev), group(byKey.site), group(byKey.hard), group(byKey.soft), group(byKey.contingency),
      { key: "financing", label: "Financing", cost: true, whole: w ? w.fin : null, total: r.ok ? r.fee + r.interest : 0, share: r.ok ? (r.fee + r.interest) / r.total : undefined,
        fields: [fld("ltc", "Loan to cost limit", ""), fld("ltv", "Loan to value limit", ""), fld("loan_override", "Loan amount, if set", "$", !r.ok ? "" : !(num(p.loan_override) > 0) ? money(r.loan.amount) + " from the limits" : num(p.loan_override) > r.total ? "more than total project cost" : ""), fld("rate", "Interest rate", "a year"), fld("loan_fee_pct", "Loan fee rate", "of loan")],
        lines: r.ok ? [{ id: "l-loan-fee", name: "Loan fee", total: r.fee, whole: w.fee, start: t.pre, end: t.pre, curveText: "At loan closing", bar: true }, { id: "l-loan-interest", name: "Interest reserve", total: r.interest, whole: w.interest, start: t.pre, end: r.loan.paid_month, curveText: "On the balance", bar: true }] : [] },
      { sum: true, key: "cost", label: "Total project cost", whole: w ? w.total : null, total: r.ok ? r.total : 0, share: r.ok ? 1 : undefined },
      group(byKey.sale),
      { key: "timing", label: "Timing", says: t.n + " months", fields: [fld("m_pre", "Pre-development", "months", t.pre ? months("0 to " + (t.pre - 1)) : ""), fld("m_build", "Construction", "months", months(t.pre + " to " + (t.done - 1))), fld("m_sale", "Completion to first closing", "months", "first closing in month " + t.first), fld("closings", "Closings per month", "units", "last closing in month " + t.last)] },
      { key: "partner", label: "Partnership", says: p.partner === "Yes" ? C.percent(1 - num(p.gc_profit), 0) + " / " + C.percent(num(p.gc_profit), 0) : "none", fields: [pick("partner", "Builder partner", [["Yes", "Yes"], ["No", "No"]])].concat(p.partner === "Yes" ? [fld("gc_profit", "Partner's share of profit", ""), fld("gc_calls", "Partner's share of cash calls", ""), pick("return_first", "Land equity returned before the split", [["Yes", "Yes"], ["No", "No"]])] : []).concat(P.field(cfg, "land_owed") ? [fld("land_owed", "Mortgage on the land", "$", "paid off at loan closing")] : []) },
      { key: "targets", label: "Targets", fields: [fld("min_margin", "Minimum margin on cost", ""), fld("opp", "Discount rate", "a year")] }
    ] });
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

  // ---------------------------------------------------------------- cash by month
  function cash(ctx, p, r) {
    var w = whole(r, p), n = r.t.n, R = r.rows, months = [], rows = [], cost = [], G = P.rulesOf(cfgOf(ctx)).groups, m;
    for (m = 0; m < n; m++) months.push("M" + m);
    function add(key, label, by, more) { rows.push(Object.assign({ key: key, label: label, by: by }, more || {})); return by; }
    function plus(lists) { return months.map(function (x, i) { return lists.reduce(function (t, l) { return t + l[i]; }, 0); }); }
    P.COST.forEach(function (g) { if (r.groups[g]) cost.push(add(g, G.filter(function (x) { return x.key === g; })[0].label, V.wholeBy(r.by[g], w.groups[g]))); });
    cost.push(add("fee", "Loan fee", months.map(function (x, i) { return i === r.t.pre ? w.fee : 0; })), add("interest", "Interest", V.wholeBy(R.interest, w.interest)));
    var total = add("total", "Total project cost", plus(cost), { strong: true });
    rows.push({ head: "Funded by" });
    var draw = V.wholeBy(R.draw), left = V.wholeBy(R.left), call = V.wholeBy(R.call);
    function all(l) { return l.reduce(function (a, b) { return a + b; }, 0); }
    var first = V.wholeBy(r.t.n ? R.interest.map(function (x, i) { return P.COST.reduce(function (t, g) { return t + (r.by[g] ? r.by[g][i] : 0); }, 0) + x + (i === r.t.pre ? r.fee : 0) - R.draw[i] - R.call[i]; }) : [], all(total) - all(draw) - all(call));
    V.fund(total, [first, draw, call]);
    add("equity", "Equity", first); add("draw", "Loan draws", draw); add("call", "Cash calls", call);
    rows.push({ head: "Sale" });
    var net = V.wholeBy(R.net), repaid = V.wholeBy(R.repaid);
    add("net", "Net sales", net); add("repaid", "Loan repaid", repaid.map(function (v) { return -v; }));
    if (r.loan.calls && left.some(Boolean)) add("left", "Cash to pay off the loan", left);
    add("dist", "Distributions", net.map(function (v, i) { return v - repaid[i]; }), { strong: true });
    var bal = 0; add("balance", "Loan balance", draw.map(function (v, i) { bal += v - repaid[i] - left[i]; return Math.max(0, bal); }), { kind: "end" });
    add("you", "Your cash flow", V.wholeBy(r.flows.you, profits(p, r).yours), { strong: true });
    return V.cash(ctx, { months: months, rows: rows });
  }

  // ---------------------------------------------------------------- the tab
  T.planOption = function (ctx) { return V.options(ctx, seedOf(ctx)); };
  T.proforma_planning = function (ctx) {
    var cfg = cfgOf(ctx), O = V.options(ctx, seedOf(ctx)), bar = V.optionBar(ctx, O), p, r, even;
    O.now.inputs = current(ctx, O.now.inputs);
    O.was = current(ctx, O.was);
    if (ctx.state.view === "compare" && O.list.length > 1) return [bar, V.compare(ctx, O, O.list.map(function (o) {
      var q = current(ctx, o.inputs), x = P.results(q, cfg, "base");
      return x.ok ? { name: o.name, tone: V.toneOf(O, o.name), rows: compareRows(q, x, cfg) } : { name: o.name, tone: V.toneOf(O, o.name), problem: x.problems[0].message };
    }), cfg)];
    p = O.now.inputs; r = P.results(p, cfg, "base");
    if (!r.ok) return [bar, V.page(inputs(ctx, O, r), V.card("plan_results", "Returns", null, el("ul", { class: "problems", id: "plan-problems" }, r.problems.map(function (x) { return el("li", { "data-key": x.key, text: x.message }); }))), null)];
    even = P.breakEven(p, cfg, "base");
    var rows = resultRows(p, r, even), cells = P.grid(p, cfg), steps = P.rulesOf(cfg).grid, unit = P.priceUnit(p), hardSf = num(p.units) * num(p.sf) ? r.groups.hard / (num(p.units) * num(p.sf)) : 0, left = inputs(ctx, O, r, V.live(rows, cfg));
    function scenario(which, label) {
      var x = P.results(p, cfg, which), pre = which === "downside" ? "d_" : "u_";
      function f(key, text) { var d = P.field(cfg, pre + key); return { id: "f-" + pre + key, label: text, kind: d.kind === "percent" ? "percent" : "number", v: p[pre + key], wrong: function (v) { return v === "" ? "Needs a number." : P.wrong(d, v) || V.wrongWay(which, key, v); }, set: function (v) { var q = clone(current(ctx, V.options(ctx, O.seed).now.inputs)); q[pre + key] = v; O.write(q); } }; }
      return V.scenario(ctx, { which: which, label: label, fields: [f("price", "Sale price"), f("hard", "Hard cost"), f("months", "Months to closing")], rows: x.ok ? resultRows(p, x, P.breakEven(p, cfg, which), true) : [], base: rows, cfg: cfg, problem: x.ok ? null : x.problems[0].message });
    }
    return [bar, V.page(left,
      V.card("plan_results", ["Returns", tagOf(ctx, p)], null, V.table(ctx, "res-base", rows, cfg), scenario("downside", "Downside"), scenario("upside", "Upside")),
      [V.card("plan_financing", ["Financing", tagOf(ctx, p)], null, V.table(ctx, "res-financing", financeRows(p, r, whole(r, p)), cfg)),
        V.grid(ctx, { cells: cells, prices: steps.map(function (s) { return { step: s, text: "$" + C.compact(unit * (1 + s) * 100, 2).replace("$", "") }; }), hards: steps.map(function (s) { return { step: s, text: "$" + (hardSf * (1 + s)).toFixed(0) + "/SF" }; }) })],
      cash(ctx, p, r))];
  };
  function compareRows(p, r, cfg) {
    var w = whole(r, p), sf = num(p.units) * num(p.sf), G = P.rulesOf(cfg).groups, unit = P.priceUnit(p);
    return [{ key: "units", label: "Units", kind: "text", v: p.units }, { key: "sf", label: "Finished SF per unit", kind: "text", v: C.dollars(num(p.sf) * 100) }, { key: "price", label: "Sale price per unit", kind: "money", v: unit }, { key: "price_sf", label: "Sale price per SF", kind: "sf", v: num(p.sf) ? unit / p.sf : null }, { head: "Cost" }]
      .concat(P.COST.map(function (g) { return { key: "c-" + g, label: G.filter(function (x) { return x.key === g; })[0].label, kind: "money", v: w.groups[g], real: r.groups[g] }; }))
      .concat([{ key: "c-fin", label: "Financing", kind: "money", v: w.fin, real: r.fee + r.interest }, { key: "c-total", label: "Total project cost", kind: "money", v: w.total, real: r.total, strong: true }, { key: "c-sf", label: "Total cost per SF", kind: "sf", v: sf ? r.total / sf : null }, { head: "Returns" }])
      .concat(resultRows(p, r, P.breakEven(p, cfg, "base"), true).filter(function (x) { return ["total"].indexOf(x.key) === -1; }))
      .concat([{ key: "loan", label: "Loan amount", kind: "money", v: r.loan.amount }]);
  }
})();
