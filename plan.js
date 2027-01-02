/* The pro-forma of a project in planning: cost lines grouped by kind, each with its own basis and its own months, worked month by
   month. Pure functions, no page access, tested in tests/plan.test.js. The funding, the split and the returns are deal.js, so with
   every cost spread evenly and the fees paid at the start this gives the Deal Screener's own results (the test holds it to that).

   A plan is one option of a project:
     units, sf, price with price_per "unit" | "sf" | "total"
     lines  [{ id, g: group, name, v, per, start, end, curve, only, note }]
     m_pre, m_build, m_sale, closings             months, and units closed a month
     ltc, ltv, loan_override, rate, loan_fee_pct  the loan
     partner "Yes" | "No", gc_profit, gc_calls, return_first, land_owed
     target, min_margin, opp                      return targets and the discount rate
     d_price, d_hard, d_months, u_price, u_hard, u_months   what the downside and the upside change */
(function (root) {
  "use strict";
  var node = typeof module !== "undefined" && module.exports;
  var Core = node ? require("./core.js") : root.BudgetCore, Deal = node ? require("./deal.js") : root.BudgetDeal;

  /** Used when the data carries no "plan" part in its rules (numbers built before 1.2.0). tests/plan.test.js holds the two equal. */
  var RULES = {
    steepness: 4,
    groups: [
      { key: "land", label: "Land", per: ["total", "sf", "unit", "pct"], pct_of: "land price", least: 0.001 },
      { key: "predev", label: "Pre-development", per: ["total", "sf", "unit", "month"] },
      { key: "site", label: "Site work", per: ["total", "sf", "unit"], curve: "s" },
      { key: "hard", label: "Hard costs", per: ["total", "sf", "unit"], curve: "s" },
      { key: "soft", label: "Soft costs", per: ["total", "sf", "unit", "pct", "month", "unsold"], pct_of: "hard cost", least: 0.001 },
      { key: "contingency", label: "Contingency", per: ["pct", "total", "sf"], pct_of: "hard cost", least: 0.005, curve: "s" },
      { key: "sale", label: "Sale costs", per: ["pct", "total", "sf", "unit"], pct_of: "sale price", least: 0.001 }
    ],
    upside: { u_price: 0.1, u_hard: -0.1, u_months: 0 },
    grid: [-0.1, -0.05, 0, 0.05, 0.1]
  };
  var COST = ["land", "predev", "site", "hard", "soft", "contingency"];

  function rulesOf(cfg) { return cfg && cfg.plan ? cfg.plan : RULES; }
  function groupOf(cfg, key) { return rulesOf(cfg).groups.filter(function (g) { return g.key === key; })[0]; }
  function sum(a) { return a.reduce(function (t, x) { return t + x; }, 0); }
  function num(v) { return v === "" || v === null || v === undefined ? 0 : Number(v); }
  function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  // ---------------------------------------------------------------- months
  /** The share of a normal curve below z, to about 1e-15: a series near the middle, a continued fraction in the tails. */
  function normal(z) {
    var x = Math.abs(z), t, k, s;
    if (x < 5) { s = t = x; for (k = 1; k < 200 && t > 1e-18 * s; k++) { t = t * x * x / (2 * k + 1); s += t; } t = 0.5 + s * Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); }
    else { s = 0; for (k = 60; k > 0; k--) s = k / (x + s); t = 1 - Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) / (x + s); }
    return z < 0 ? 1 - t : t;
  }
  /** The share of a cost that falls in each month of its window. "s" is the money plan workbook's S-curve: a normal curve centred on
   *  the window whose spread is the length over the steepness, cut at both ends. Anything else is a straight line. */
  function spread(length, curve, steepness) {
    var out = [], i, mid = length / 2, sd = length / steepness, cut = 1 - 2 * normal(-steepness / 2);
    for (i = 0; i < length; i++) out.push(curve === "s" ? (normal((i + 1 - mid) / sd) - normal((i - mid) / sd)) / cut : 1 / length);
    return out;
  }
  /** The closing month typed for each unit, as months after completion, or null when the plan closes by its pattern. A list that
   *  does not fit the number of units is not used: the page clears it when the count changes. */
  function closeOf(p) {
    var c = p.close, units = num(p.units);
    return Array.isArray(c) && c.length === units && units > 0 && c.every(function (v) { return !blank(v) && Number.isInteger(Number(v)) && Number(v) >= 0; }) ? c.map(Number) : null;
  }
  /** The months of a plan: construction, first and last closing, and units closed and unsold by month. more: the months a case adds
   *  to every closing. */
  function timeline(p, more) {
    var pre = num(p.m_pre), build = num(p.m_build), units = num(p.units), typed = closeOf(p), first, last, closed, unsold, left = units, m;
    if (typed) {
      typed = typed.map(function (c) { return pre + build + c + (more || 0); });
      first = Math.min.apply(null, typed); last = Math.max.apply(null, typed); closed = zeros(Math.max(last, pre + build) + 1); unsold = zeros(closed.length);
      typed.forEach(function (at) { if (at >= 0) closed[at] += 1; });
      for (m = 0; m <= last; m++) { if (m >= pre + build) unsold[m] = left; left -= closed[m]; }
      return { pre: pre, build: build, done: pre + build, first: first, last: last, n: last + 1, closed: closed.slice(0, last + 1), unsold: unsold.slice(0, last + 1), typed: true };
    }
    first = pre + build + num(p.m_sale) + (more || 0);
    last = first + Math.ceil(units / Math.max(1, num(p.closings))) - 1; closed = zeros(last + 1); unsold = zeros(last + 1);
    for (m = 0; m <= last; m++) { if (m >= pre + build) unsold[m] = left; closed[m] = m >= first ? Math.min(num(p.closings), left) : 0; left -= closed[m]; }
    return { pre: pre, build: build, done: pre + build, first: first, last: last, n: last + 1, closed: closed, unsold: unsold };
  }
  /** The closing month of each unit as the plan has it now, in months after completion: what the page shows before any is typed. */
  function closings(p) {
    var t = timeline(p), out = [];
    t.closed.forEach(function (u, m) { for (var k = 0; k < u; k++) out.push(m - t.done); });
    return out;
  }
  /** A line's first and last month and its curve: as typed, or its group's own. */
  function windowOf(line, t, cfg) {
    var own = line.per === "unsold" ? [t.done, t.last] : line.g === "land" ? [0, 0] : line.g === "predev" ? [0, Math.max(0, t.pre - 1)] : line.g === "sale" ? [t.first, t.last] : [t.pre, t.done - 1];
    var a = blank(line.start) ? own[0] : num(line.start), b = blank(line.end) ? Math.max(own[1], a) : num(line.end);
    return { start: a, end: b, curve: line.curve || (groupOf(cfg, line.g) || {}).curve || "line", own: blank(line.start) && blank(line.end) && !line.curve };
  }
  function blank(v) { return v === "" || v === null || v === undefined; }

  // ---------------------------------------------------------------- amounts
  function priceUnit(p) { var v = num(p.price); return p.price_per === "sf" ? v * num(p.sf) : p.price_per === "total" ? v / (num(p.units) || 1) : v; }
  function counted(line, p) { return !(line.only === "alone" && p.partner !== "No"); }
  /** What 1 of a line's basis is worth in dollars: 1 for a total, the square feet for $ per SF, and so on. */
  function worth(line, per, p, t, cfg) {
    var units = num(p.units), w;
    if (per === "sf") return units * num(p.sf);
    if (per === "unit") return units;
    if (per === "month") { w = windowOf(line, t, cfg); return w.end - w.start + 1; }
    if (per === "unsold") return sum(t.unsold);
    if (per === "pct") return line.g === "sale" ? units * priceUnit(p) : baseOf(p, line.g === "land" ? "land" : "hard", t, cfg);
    return 1;
  }
  /** What a percentage is taken of: the land price, which is the line called land, or the hard cost lines. Never a line on the same basis. */
  function baseOf(p, g, t, cfg) { return sum(p.lines.filter(function (l) { return l.g === g && l.per !== "pct" && (g !== "land" || l.id === "land") && counted(l, p); }).map(function (l) { return num(l.v) * worth(l, l.per, p, t, cfg); })); }
  function amountOf(line, p, t, cfg) { return counted(line, p) ? num(line.v) * worth(line, line.per, p, t || timeline(p), cfg) : 0; }
  /** The same money typed another way: $ in all to $ per SF, and back. Null when the new basis has nothing to divide by. */
  function rebase(line, per, p, cfg) {
    var t = timeline(p), w = worth(line, per, p, t, cfg);
    return w ? Object.assign({}, line, { per: per, v: num(line.v) * worth(line, line.per, p, t, cfg) / w }) : null;
  }

  /** The bases a line can switch to and keep its amount. The land price is never a percentage of itself, and an amount can't move to a
   *  basis with nothing in it yet (8% of a hard cost still to be typed). A line with no amount can take any of them. */
  function basesOf(line, p, cfg) {
    var t = timeline(p), has = amountOf(line, p, t, cfg) !== 0;
    return groupOf(cfg, line.g).per.filter(function (per) { return per === line.per || (!(per === "pct" && line.id === "land") && (!has || worth(line, per, p, t, cfg) > 0)); });
  }
  /** Two amounts that read the same, so a number switched to another basis and back is the number it was. */
  function near(a, b) { return typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)); }

  // ---------------------------------------------------------------- checks
  /** The fields typed as one number: label and limits, by key. The limits are the rules file's own. */
  function field(cfg, key) {
    var twin = { u_price: "d_price", u_hard: "d_hard", u_months: "d_months" }[key] || key;
    return cfg.inputs.filter(function (d) { return d.key === twin; })[0] || null;
  }
  var FIELDS = ["units", "sf", "m_pre", "m_build", "m_sale", "closings", "ltc", "ltv", "loan_override", "rate", "loan_fee_pct", "gc_profit", "gc_calls", "land_owed", "target", "min_margin", "opp",
    "d_price", "d_hard", "d_months", "u_price", "u_hard", "u_months"];
  /** What is wrong with one typed number, or null. */
  function wrong(d, v) {
    if (blank(v)) return d.required ? "Needs a number." : null;
    if (typeof v !== "number" || !isFinite(v)) return "Not a number.";
    if (v < d.min || v > d.max) return "From " + Deal.limit(d, d.min) + " to " + Deal.limit(d, d.max) + ".";
    if (d.kind === "percent" && Core.typedAsShare(v, d.least)) return Core.typedAsShare(v, d.least);
    return d.whole && Math.floor(v) !== v ? "Whole numbers only." : null;
  }
  function wrongAmount(line, v, cfg) {
    if (blank(v)) return null;
    if (typeof v !== "number" || !isFinite(v)) return "Not a number.";
    if (v < 0) return "Zero or more.";
    if (line.per !== "pct") return v > 1e9 ? "Too large." : null;
    return v > 1 ? "From 0% to 100%." : Core.typedAsShare(v, groupOf(cfg, line.g).least);
  }
  function check(p, cfg) {
    var out = [], t, months;
    FIELDS.forEach(function (k) { var d = field(cfg, k), w = d && wrong(d, p[k]); if (w) out.push({ key: k, message: d.label + ": " + w }); });
    if (blank(p.price) || !(num(p.price) > 0)) out.push({ key: "price", message: "Sale price: Needs a number." });
    p.lines.forEach(function (l) { var w = l.id === "land" && blank(l.v) ? "Needs a number." : wrongAmount(l, l.v, cfg); if (w) out.push({ key: "line:" + l.id, message: l.name + ": " + w }); });
    if (p.lines.every(function (l) { return l.g !== "hard" || blank(l.v); })) out.push({ key: "hard", message: groupOf(cfg, "hard").label + ": Needs a number." });
    if (!blank(p.close) && !(Array.isArray(p.close) && p.close.length === 0) && !closeOf(p)) out.push({ key: "close", message: "Closing months: each unit needs a month on or after completion." });
    if (out.length) return out;
    months = timeline(p, Math.max(num(p.d_months), num(p.u_months), 0)).n;
    if (months > cfg.max_months) return [{ key: "m_pre", message: "The plan runs " + months + " months. The limit is " + cfg.max_months + "." }];
    t = timeline(p, Math.min(0, num(p.u_months)));
    if (t.first < t.done) return [{ key: "u_months", message: "Upside months: the first closing would fall before completion." }];
    p.lines.forEach(function (l) {
      var w = windowOf(l, timeline(p), cfg);
      if (l.g === "sale" || l.per === "unsold") return;
      if (w.end < w.start) out.push({ key: "line:" + l.id, message: l.name + ": ends before it starts." });
      else if (w.start < 0 || w.end > t.last) out.push({ key: "line:" + l.id, message: l.name + ": has to fall in months 0 to " + t.last + "." });
    });
    return out;
  }

  // ---------------------------------------------------------------- the run
  var NONE = { price: 0, hard: 0, months: 0 };
  function shockOf(p, which) { return which === "downside" ? { price: num(p.d_price), hard: num(p.d_hard), months: num(p.d_months) } : which === "upside" ? { price: num(p.u_price), hard: num(p.u_hard), months: num(p.u_months) } : NONE; }

  /** Every cost by line and month, before the loan. A shock changes the price, the hard cost lines and the months to the first
   *  closing. Percentages of hard cost stay on the base hard cost, as in the workbook. */
  function phase(p, cfg, shock) {
    var t = timeline(p, shock.months), steep = rulesOf(cfg).steepness, lines = {}, groups = {}, by = {}, byLine = {};
    rulesOf(cfg).groups.forEach(function (g) { groups[g.key] = 0; by[g.key] = zeros(t.n); });
    p.lines.forEach(function (l) {
      var amount = amountOf(l, p, t, cfg) * (l.g === "hard" ? 1 + shock.hard : 1) * (l.g === "sale" && l.per === "pct" ? 1 + shock.price : 1), w = windowOf(l, t, cfg), row = by[l.g], units = num(p.units), all;
      var mine = byLine[l.id] = zeros(t.n);
      lines[l.id] = amount; groups[l.g] += amount;
      if (l.g === "sale") t.closed.forEach(function (u, m) { mine[m] = amount * u / units; });
      else if (l.per === "unsold") { all = sum(t.unsold); t.unsold.forEach(function (u, m) { if (all) mine[m] = amount * u / all; }); }
      else spread(w.end - w.start + 1, w.curve, steep).forEach(function (s, i) { mine[w.start + i] = amount * s; });
      mine.forEach(function (v, m) { row[m] += v; });
    });
    return { t: t, lines: lines, groups: groups, by: by, by_line: byLine };
  }
  /** The loan: the lower of the two limits, or the amount typed. Sized on every cost but holding, before the fee and the interest. */
  function sizeLoan(p, cfg) {
    var x = phase(p, cfg, NONE), held = sum(p.lines.filter(function (l) { return l.per === "unsold"; }).map(function (l) { return x.lines[l.id]; }));
    var cost = sum(COST.map(function (g) { return x.groups[g]; })) - held, value = num(p.units) * priceUnit(p), byCost = num(p.ltc) * cost, byValue = num(p.ltv) * value;
    return num(p.loan_override) > 0 ? { amount: num(p.loan_override), by: "typed" } : { amount: Math.min(byCost, byValue), by: byCost <= byValue ? "ltc" : "ltv" };
  }

  /** One case, month by month. The loan stays what the base case borrows. */
  function runCase(p, cfg, shock) {
    shock = shock || NONE;
    var x = phase(p, cfg, shock), t = x.t, loan = sizeLoan(p, cfg), fee = num(p.loan_fee_pct) * loan.amount, partner = p.partner === "Yes", price = priceUnit(p) * (1 + shock.price), gross = num(p.units) * price;
    var held = sum(p.lines.filter(function (l) { return l.per === "unsold"; }).map(function (l) { return x.lines[l.id]; })), before = sum(COST.map(function (g) { return x.groups[g]; }));
    var equity = Math.max(0, before - held + fee - loan.amount), costs = zeros(t.n), nets = zeros(t.n), m;
    for (m = 0; m < t.n; m++) { costs[m] = sum(COST.map(function (g) { return x.by[g][m]; })) + (m === t.pre ? fee : 0); nets[m] = t.closed[m] * price - x.by.sale[m]; }
    var landOut = partner && p.return_first === "No" ? Math.max(0, x.groups.land - num(p.land_owed)) : 0;
    var f = Deal.fund({ costs: costs, nets: nets, closed: t.closed, loan_start: t.pre, loan: loan.amount, equity: equity, rate: num(p.rate), partner_calls: partner ? num(p.gc_calls) : 0, partner_profit: partner ? num(p.gc_profit) : 0, land_out: landOut }), r = f.rows;
    var interest = sum(r.interest), total = before + fee + interest, peak = r.balance.reduce(function (b, v, i) { var at = v + r.repaid[i] + r.left[i]; return at > b.v ? { v: at, m: i } : b; }, { v: 0, m: t.pre }), yourIn = sum(r.yourIn), yourOut = sum(f.yourDist), paid = 0;
    r.balance.forEach(function (v, i) { if (v < 0.005 && !paid && i >= t.first) paid = i; });
    return { t: t, lines: x.lines, groups: x.groups, by: x.by, by_line: x.by_line, rows: r, fee: fee, interest: interest, total: total, price: price, gross: gross, sale_costs: x.groups.sale, net: gross - x.groups.sale,
      project: f.project, margin: total ? f.project / total : 0, on_sales: gross ? f.project / gross : 0, profit: sum(f.yourFlow), partner: sum(f.gcFlow), peak: f.peak, multiple: yourIn ? yourOut / yourIn : null, loss: yourIn - yourOut,
      money_in: yourIn, money_back: yourOut, unlevered: unleveredOf(costs, nets, fee), payback: paybackOf(f, t, partner ? num(p.gc_profit) : 0), bank: bankOf(p, x, loan, gross, before - held, equity),
      flows: { you: f.yourFlow, dist: f.yourDist, partner: f.gcFlow, project: r.dist.map(function (d, i) { return d - r.cashIn[i]; }), unlevered: nets.map(function (v, i) { return v - costs[i] + (i === t.pre ? fee : 0); }) },
      loan: { amount: loan.amount, by: loan.by, ltv: gross ? loan.amount / gross : null, ltc: total ? loan.amount / total : null, equity: equity, due: Math.max(0, equity - sum(r.equity.slice(0, t.pre))), calls: sum(r.call) + sum(r.left), peak: peak.v, peak_month: peak.m, paid_month: paid || t.last, drawn: sum(r.draw) },
      off: Math.abs(r.balance[t.last]) >= 1 || Math.abs(f.project - (sum(nets) - sum(costs) - interest)) >= 1 };
  }

  /** The project with no loan: every cost before the loan fee and interest paid in cash in its month, net sales in at each closing.
   *  Money in counts every dollar put in, as the workbook's screener does for a project in planning. */
  function unleveredOf(costs, nets, fee) {
    var put = sum(costs) - fee, back = sum(nets);
    return { profit: back - put, money_in: put, money_back: back, multiple: put ? back / put : null };
  }
  /** Equity payback, one row for each month with a closing. Each closing's cash after the loan first returns the cash put in, to each
   *  in proportion to what he put in, and the rest is split by the profit share. needed: cash put in at the last closing to pay the
   *  loan off. In every row net + needed - repaid - needed - returned - profit = 0. */
  function paybackOf(f, t, partnerProfit) {
    var r = f.rows, rows = [], tot = { net: 0, repaid: 0, needed: 0, returned: 0, your_returned: 0, profit: 0, your_profit: 0 };
    r.net.forEach(function (net, m) {
      if (!t.closed[m] && Math.abs(r.dist[m]) < 0.005 && Math.abs(net) < 0.005 && r.left[m] < 0.005) return;
      var row = { m: m, units: t.closed[m], net: net, repaid: r.repaid[m], needed: r.left[m], returned: f.refund[m], your_returned: f.yourRefund[m], profit: r.dist[m] - f.refund[m], your_profit: (r.dist[m] - f.refund[m]) * (1 - partnerProfit), balance: r.balance[m] };
      rows.push(row);
      Object.keys(tot).forEach(function (k) { tot[k] += row[k]; });
    });
    var put = sum(r.cashIn), yours = sum(r.yourIn);
    return { rows: rows, total: tot, put: put, your_put: yours, partner_put: put - yours, land_out: f.land_out || 0,
      your_back: tot.your_returned + tot.your_profit, partner_back: tot.returned - tot.your_returned + tot.profit - tot.your_profit };
  }
  /** How a bank would look at the plan, worked from the inputs and used in no result: the loan against value and against the cost it
   *  is sized on, and the equity in three parts filled in order, none below zero. covered: the part of the land equity and of the
   *  mortgage that the loan, not the owner's equity, ends up carrying. */
  function bankOf(p, x, loan, gross, sized, equity) {
    var land = x.groups.land || 0, owed = Math.min(num(p.land_owed), land), mine = Math.min(equity, Math.max(0, land - owed)), mortgage = Math.min(equity - mine, owed), other = equity - mine - mortgage;
    return { value: gross, cost: sized, loan: loan.amount, by: loan.by, to_value: gross ? loan.amount / gross : null, to_cost: sized ? loan.amount / sized : null, limit_value: num(p.ltv), limit_cost: num(p.ltc),
      equity: equity, land_equity: mine, mortgage: mortgage, other: other, covered: Math.max(0, land - owed - mine) + Math.max(0, owed - mortgage) };
  }

  /** Every result of one case: runCase with its returns. which: "base", "downside" or "upside". */
  function results(p, cfg, which) {
    var problems = check(p, cfg);
    if (problems.length) return { ok: false, problems: problems };
    var r = runCase(p, cfg, shockOf(p, which));
    if (r.off) return { ok: false, problems: [{ key: "model", message: "The plan does not balance. Check timing and loan." }] };
    r.ok = true;
    r.irr = Deal.returnOf(r.flows.you, cfg); r.project_irr = Deal.returnOf(r.flows.project, cfg); r.unlevered_irr = Deal.returnOf(r.flows.unlevered, cfg);
    r.npv = Deal.valueToday(num(p.opp), r.flows.you); r.unlevered.irr = r.unlevered_irr; r.unlevered.npv = Deal.valueToday(num(p.opp), r.flows.unlevered);
    return r;
  }

  function atPrice(p, unit) { return Object.assign({}, p, { price: unit, price_per: "unit" }); }
  /** The price a unit at which want(case) turns from under zero to zero or more. Null when there is none. */
  function solve(p, cfg, shock, want) {
    var low = 1000, high = 2000, k, mid;
    function at(v) { return want(runCase(atPrice(p, v), cfg, shock)); }
    while (at(high) < 0) { low = high; high *= 2; if (high > 1e9) return null; }
    if (low === 1000 && at(low) >= 0) return null;
    for (k = 0; k < 60 && high - low > 0.005; k++) { mid = (low + high) / 2; if (at(mid) < 0) low = mid; else high = mid; }
    return high;
  }
  /** Break-even: the price a unit where your profit is zero, and where the project's margin on cost is the minimum. */
  function breakEven(p, cfg, which) {
    var s = shockOf(p, which), back = 1 + s.price, even = solve(p, cfg, s, function (r) { return r.profit; }), min = solve(p, cfg, s, function (r) { return r.margin - num(p.min_margin); });
    return { even: even === null ? null : even * back, margin: min === null ? null : min * back };
  }
  /** Your profit and return at steps of sale price (across) and hard cost (down). Each cell is the case those two changes make, so the
   *  corner with the downside's or the upside's percentages and no extra months is that case. */
  function grid(p, cfg) {
    var steps = rulesOf(cfg).grid;
    return steps.map(function (h) { return steps.map(function (s) { var r = runCase(p, cfg, { price: s, hard: h, months: 0 }); return { price: s, hard: h, profit: r.profit, irr: Deal.returnOf(r.flows.you, cfg) }; }); });
  }

  // ---------------------------------------------------------------- from a deal typed in 1.1.0
  function line(id, g, name, v, per, more) { return Object.assign({ id: id, g: g, name: name, v: num(v), per: per }, more || {}); }
  /** An option as this version keeps it. A deal saved by an earlier version becomes the same amounts on lines. notes: { input key: where its number came from }. */
  function upgrade(d, cfg, notes) {
    if (d && Array.isArray(d.lines)) return Object.assign({}, rulesOf(cfg).upside, d);
    d = d || {}; notes = notes || {};
    function n(key) { return notes[key] ? { note: notes[key] } : null; }
    var out = Object.assign({ price: num(d.price_unit) > 0 ? num(d.price_unit) : num(d.price_sf), price_per: num(d.price_unit) > 0 ? "unit" : "sf", partner: "Yes" }, rulesOf(cfg).upside);
    ["units", "sf", "m_pre", "m_build", "m_sale", "closings", "ltc", "ltv", "loan_override", "rate", "loan_fee_pct", "gc_profit", "gc_calls", "return_first", "land_owed", "target", "min_margin", "opp", "d_price", "d_hard", "d_months"].forEach(function (k) { out[k] = d[k] === undefined ? "" : d[k]; });
    out.lines = [
      line("land", "land", "Land", d.land, "total", n("land")), line("land_close", "land", "Closing costs", d.land_close, "pct", n("land_close")),
      line("predev", "predev", "Pre-development", d.predev, "total", n("predev")),
      line("site", "site", "Site work", d.site, "total", n("site")),
      line("hard", "hard", "Construction", d.hard_sf, "sf", n("hard_sf")),
      line("fees", "soft", "Permits, taps and city fees", d.fees_unit, "unit", n("fees_unit")), line("soft", "soft", "Other soft costs", d.soft_pct, "pct", n("soft_pct")),
      line("gc_fee", "soft", "Builder fee, no partner", d.fee_pct, "pct", Object.assign({ only: "alone" }, n("fee_pct"))), line("holding", "soft", "Holding after completion", d.holding, "unsold", n("holding")),
      line("contingency", "contingency", "Contingency", d.cont_pct, "pct", n("cont_pct")),
      line("cost_of_sale", "sale", "Commission and closing", d.cost_of_sale, "pct", n("cost_of_sale"))
    ];
    return out;
  }
  /** The published starting plan of a project: deal is the data file's own part. Its lines, when it carries them, are the inputs broken out. */
  /** The option with each test value in place of its own number, and nothing else changed. test: { line id, "price" or "f-" and a
   *  field's key: value }, each in the basis its line has now. Another number of units puts the closing months back on the pattern. A value for a line that is gone is left out. */
  function withTest(p, test) {
    var out = clone(p);
    Object.keys(test || {}).forEach(function (k) {
      if (k === "price") out.price = test[k];
      else if (k.slice(0, 2) === "f-") { out[k.slice(2)] = test[k]; if (k === "f-units") delete out.close; }
      else out.lines.forEach(function (l) { if (l.id === k) l.v = test[k]; });
    });
    return out;
  }
  /** Is a line a holding cost: held by the month for each unsold unit, or named as one by the published numbers. */
  function holds(line, ids) { return line.per === "unsold" || (ids || []).indexOf(line.id) >= 0 || String(line.id).indexOf("hold-") === 0; }
  /** Fixed or variable. A mark the owner flipped wins. Holding moves with time, so it is variable. Otherwise the rule the rules file
   *  names: "basis" calls a lump sum fixed, going by the published line where there is one, so that showing a published line
   *  another way does not change its kind, and an added line follows its own basis. "source" calls a number with a firm source fixed. */
  function kindOf(line, o) {
    o = o || {};
    if ((o.flips || {})[line.id]) return o.flips[line.id];
    if (holds(line, o.holding)) return "variable";
    var seed = (o.seed || []).filter(function (l) { return l.id === line.id; })[0];
    if (o.rule === "source") return (seed || line).src ? "fixed" : "variable";
    return (seed || line).per === "total" ? "fixed" : "variable";
  }
  /** The cost groups as Pro-forma shows them: holding lines in a group of their own, taken out of the group that holds them in the
   *  numbers. The total is the same. */
  function shown(r, p, ids) {
    var out = Object.assign({}, r.groups, { holding: 0 });
    p.lines.forEach(function (l) { if (l.g !== "sale" && holds(l, ids)) { out.holding += r.lines[l.id] || 0; out[l.g] -= r.lines[l.id] || 0; } });
    return out;
  }
  /** The cash flow card's rows by month, in dollars. stage and who are the same money, the costs of each month by what they are and
   *  by who pays them, so they come to the same amount every month. Holding lines are a stage of their own (ids: the published list;
   *  null leaves them in their groups). Money that is no cost is not in them and comes as marks: each closing with its net sales, and
   *  cash put in to pay the loan off. loan: the balance at each month's end. you and project: the two rows the returns are worked from. */
  function card(r, p, ids) {
    var t = r.t, n = t.n, R = r.rows, hold = zeros(n), inGroup = {}, stage = [], marks = [], total = zeros(n), m;
    COST.forEach(function (g) { inGroup[g] = zeros(n); });
    if (ids) p.lines.forEach(function (l) { if (l.g !== "sale" && holds(l, ids)) r.by_line[l.id].forEach(function (v, i) { hold[i] += v; inGroup[l.g][i] += v; }); });
    COST.forEach(function (g) { stage.push({ key: g, by: r.by[g].map(function (v, i) { return v - inGroup[g][i]; }) }); if (g === "soft" && ids) stage.push({ key: "holding", by: hold }); });
    stage.push({ key: "financing", by: R.interest.map(function (v, i) { return v + (i === t.pre ? r.fee : 0); }) });
    stage.forEach(function (s) { s.by.forEach(function (v, i) { total[i] += v; }); });
    for (m = 0; m < n; m++) {
      if (t.closed[m]) marks.push({ m: m, kind: "closing", v: R.net[m], units: t.closed[m] });
      if (R.left[m] > 0.005) marks.push({ m: m, kind: "needed", v: R.left[m] });
    }
    return { n: n, stage: stage, who: [{ key: "equity", by: total.map(function (v, i) { return v - R.draw[i] - R.call[i]; }) }, { key: "draw", by: R.draw.slice() }, { key: "call", by: R.call.slice() }],
      loan: R.balance.slice(), you: r.flows.you.slice(), project: r.flows.unlevered.slice(), marks: marks };
  }
  function start(deal, cfg) { var p = deal.plan || upgrade(deal.seed, cfg, deal.filled); return deal.lines ? Object.assign({}, p, { lines: clone(deal.lines) }) : p; }
  /** A new line in a group: no amount, on the group's first basis. */
  /** A new line in a group, under the first free id. used: ids that something is still kept under (words typed on a line since removed,
   *  a test, a mark), so a new line never picks up what belonged to another. root: what the id starts with, when it is not the group. */
  function newLine(p, g, cfg, used, root) {
    var k = 1, id, taken = used || {}; do { id = (root || g) + "-" + k++; } while (taken[id] || p.lines.some(function (l) { return l.id === id; }));
    return line(id, g, "New line", 0, groupOf(cfg, g).per[0]);
  }
  var OWN = ["units", "sf", "price", "land_owed", "loan_override"];
  /** An empty plan with the workbook's usual lines, for a project the owner adds. from: a plan whose timing, loan and partner terms and
   *  percentages it starts with, each marked with said. */
  function empty(from, said) {
    var p = clone(from);
    p.units = 1; p.sf = ""; p.price = ""; p.price_per = "unit"; p.land_owed = ""; p.loan_override = "";
    p.lines.forEach(function (l) { delete l.note; if (l.per !== "pct") l.v = ""; else if (num(l.v)) l.note = said; delete l.start; delete l.end; });
    return p;
  }
  /** The terms such a project starts with, by key, each with where it came from. The case percentages are the app's own. */
  function borrowed(p, said) {
    var out = {};
    FIELDS.concat(["partner", "return_first"]).forEach(function (k) { if (OWN.indexOf(k) < 0 && !/^[du]_/.test(k) && !blank(p[k])) out[k] = said; });
    return out;
  }

  var api = { RULES: RULES, COST: COST, rulesOf: rulesOf, groupOf: groupOf, normal: normal, spread: spread, timeline: timeline, windowOf: windowOf, priceUnit: priceUnit, amountOf: amountOf, counted: counted, basesOf: basesOf, near: near, rebase: rebase, field: field, wrong: wrong, wrongAmount: wrongAmount,
    check: check, shockOf: shockOf, runCase: runCase, results: results, breakEven: breakEven, grid: grid, upgrade: upgrade, start: start, newLine: newLine, empty: empty, borrowed: borrowed, atPrice: atPrice, closeOf: closeOf, closings: closings, withTest: withTest, holds: holds, kindOf: kindOf, shown: shown, card: card };
  if (node) module.exports = api;
  else root.BudgetPlan = api;
})(typeof window !== "undefined" ? window : globalThis);
