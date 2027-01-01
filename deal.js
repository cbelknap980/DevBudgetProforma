/* The deal engine for a project in planning. Pure functions, no page access, tested in tests/deal.test.js.
   It follows the Deal Screener tab of the money plan workbook, month by month: closing equity first, then the loan,
   then cash calls; sales repay the loan and the rest is paid out. Two columns: building alone, and with a builder partner.
   The run covers every month to the last closing, however long the deal, up to the limit in rules/deal-screener.json.

   inputs  the typed deal: one value for each key in rules/deal-screener.json
   cfg     rules/deal-screener.json, carried in the data file  */
(function (root) {
  "use strict";
  var Core = typeof module !== "undefined" && module.exports ? require("./core.js") : root.BudgetCore;

  function sum(a) { var t = 0; for (var i = 0; i < a.length; i++) t += a[i]; return t; }
  function num(v) { return v === "" || v === null || v === undefined ? 0 : Number(v); }

  /** Each typed input against its allowed range. Nothing is filled in: a blank required input is a problem. */
  /** A limit as the person types it: a percent as a percent, money with its dollar sign. */
  function limit(d, v) {
    if (d.kind === "percent") return +(v * 100).toFixed(6) + "%";
    if (d.kind === "money") return (v < 0 ? "-" : "") + "$" + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return String(v);
  }
  function check(inputs, cfg) {
    var problems = [];
    cfg.inputs.forEach(function (d) {
      var v = inputs[d.key], blank = v === "" || v === null || v === undefined;
      if (d.kind === "yesno") {
        if (v !== "Yes" && v !== "No") problems.push({ key: d.key, message: d.label + ": pick Yes or No." });
        return;
      }
      if (blank) { if (d.required) problems.push({ key: d.key, message: d.label + ": needs a number." }); return; }
      if (typeof v !== "number" || !isFinite(v)) { problems.push({ key: d.key, message: d.label + ": is not a number." }); return; }
      if (v < d.min || v > d.max) problems.push({ key: d.key, message: d.label + ": must be from " + limit(d, d.min) + " to " + limit(d, d.max) + "." });
      else if (d.kind === "percent" && Core.typedAsShare(v, d.least)) problems.push({ key: d.key, message: d.label + ": " + Core.typedAsShare(v, d.least) });
      else if (d.whole && Math.floor(v) !== v) problems.push({ key: d.key, message: d.label + ": must be a whole number." });
    });
    (cfg.one_of || []).forEach(function (o) {
      if (!o.keys.some(function (k) { return num(inputs[k]) > 0; })) problems.push({ key: o.keys[0], message: o.message });
    });
    if (!problems.length) {
      var months = lastClosing(inputs, true) + 1;
      if (months > cfg.max_months) {
        problems.push({ key: "m_pre", message: "The deal runs " + months + " months with the downside's extra months, past the limit of " + cfg.max_months +
          ". Check months before construction, construction, completion to first closing and closings per month." });
      }
    }
    return problems;
  }

  function lastClosing(p, downside) {
    var first = num(p.m_pre) + num(p.m_build) + num(p.m_sale) + (downside ? num(p.d_months) : 0);
    return first + Math.ceil(num(p.units) / Math.max(1, num(p.closings))) - 1;
  }

  /** One column of the Deal Screener, month by month. */
  function runCase(p, partner, downside, landStep, heldLoan) {
    var units = num(p.units), sf = num(p.sf), closings = num(p.closings), mPre = num(p.m_pre), mBuild = num(p.m_build);
    var land = num(p.land) + (landStep || 0), landCost = land * (1 + num(p.land_close));
    var price = (num(p.price_unit) > 0 ? num(p.price_unit) : num(p.price_sf) * sf) * (1 + (downside ? num(p.d_price) : 0));
    var hardBase = num(p.hard_sf) * units * sf, hard = hardBase * (1 + (downside ? num(p.d_hard) : 0));
    var fee = partner ? 0 : num(p.fee_pct) * hardBase;
    var build = hard + (num(p.soft_pct) + num(p.cont_pct)) * hardBase + fee;
    var total = landCost + num(p.predev) + num(p.fees_unit) * units + num(p.site) + build;
    var gross = units * price;
    // the downside keeps the loan of its own column's base case, as the tab does: the lender does not lend more because the job cost more
    var loan = typeof heldLoan === "number" ? heldLoan : num(p.loan_override) > 0 ? num(p.loan_override) : Math.min(num(p.ltc) * total, num(p.ltv) * gross);
    var loanFee = num(p.loan_fee_pct) * loan, equity = Math.max(0, total + loanFee - loan);
    var gcCalls = partner ? num(p.gc_calls) : 0, gcProfit = partner ? num(p.gc_profit) : 0, returnFirst = partner ? p.return_first : "Yes";
    var first = mPre + mBuild + num(p.m_sale) + (downside ? num(p.d_months) : 0), last = lastClosing(p, downside), n = last + 1;
    var closedSoFar = 0, costs = [], nets = [], closed = [], m;
    for (m = 0; m < n; m++) {
      var u = m >= first && m <= last ? Math.min(closings, units - closedSoFar) : 0;
      costs.push((m === 0 ? landCost : 0) +
        (mPre === 0 ? (m === 0 ? num(p.predev) : 0) : (m < mPre ? num(p.predev) / mPre : 0)) +
        (m === mPre ? num(p.fees_unit) * units + num(p.site) + loanFee : 0) +
        (m >= mPre && m < mPre + mBuild ? build / mBuild : 0) +
        (m >= mPre + mBuild && m <= last ? num(p.holding) * (units - closedSoFar) : 0));
      closedSoFar += u; closed.push(u);
      nets.push(u * price * (1 - num(p.cost_of_sale)));
    }
    /* a mortgage on the land is paid off ahead of the partners: only the owner's equity in the land goes into the split */
    var landOut = returnFirst === "No" ? Math.max(0, landCost - num(p.land_owed)) : 0;
    var f = fund({ costs: costs, nets: nets, closed: closed, loan_start: mPre, loan: loan, equity: equity, rate: num(p.rate), partner_calls: gcCalls, partner_profit: gcProfit, land_out: landOut }), r = f.rows;
    var project = f.project, costWithInterest = sum(r.cost) + sum(r.interest), netPerSf = 0;
    for (m = 0; m < n; m++) netPerSf += r.closed[m] * sf * (1 - num(p.cost_of_sale)) / Math.pow(1 + num(p.target), m / 12);
    return { rows: r, n: n, land: land, price: price, gross: gross, loan: loan, equity: equity, fee: fee, last: last, yourDist: f.yourDist, yourFlow: f.yourFlow, gcFlow: f.gcFlow,
      profit: sum(f.yourFlow), yourIn: sum(r.yourIn), yourOut: sum(f.yourDist), peak: f.peak, project: project, costWithInterest: costWithInterest,
      margin: costWithInterest ? project / costWithInterest : 0, gcTake: partner ? sum(f.gcFlow) : fee, interest: sum(r.interest), calls: sum(r.call) + sum(r.left),
      totalBeforeInterest: sum(r.cost), netSales: sum(r.net), netPerSf: netPerSf, balanceAtLast: r.balance[last] };
  }

  /** The money month by month: closing equity first, then the loan from loan_start on, then cash calls. Sales repay the loan first and
   *  the rest is paid out. What was put in comes back before the split, less land_out, which goes into the split instead.
   *  s: { costs, nets, closed (by month), loan_start, loan, equity, rate, partner_calls, partner_profit, land_out } */
  function fund(s) {
    var n = s.costs.length, last = n - 1, m;
    var r = { cost: [], net: [], interest: [], equity: [], draw: [], call: [], repaid: [], left: [], balance: [], dist: [], cashIn: [], yourIn: [], closed: [] };
    var equityUsed = 0, drawn = 0, bal = 0;
    for (m = 0; m < n; m++) {
      var cost = s.costs[m], net = s.nets[m], interest = bal * s.rate / 12, need = cost + interest;
      var e = Math.min(need, Math.max(0, s.equity - equityUsed)); equityUsed += e;
      var d = m >= s.loan_start ? Math.min(need - e, Math.max(0, s.loan - drawn)) : 0; drawn += d;
      var call = need - e - d, repaid = Math.min(net, bal + d);
      var left = m === last ? Math.max(0, bal + d - repaid) : 0;
      bal = bal + d - repaid - left;
      r.cost.push(cost); r.net.push(net); r.interest.push(interest); r.equity.push(e); r.draw.push(d); r.call.push(call); r.repaid.push(repaid);
      r.left.push(left); r.balance.push(bal); r.dist.push(net - repaid); r.cashIn.push(e + call + left);
      r.yourIn.push(e + (m < s.loan_start ? 1 : 1 - s.partner_calls) * (call + left)); r.closed.push(s.closed[m]);
    }
    var refunded = sum(r.cashIn) - s.land_out, yourShare = refunded ? (sum(r.yourIn) - s.land_out) / refunded : 1;
    var yourDist = [], yourFlow = [], gcFlow = [], refund = [], yourRefund = [], cum = 0, before = 0, peak = -Infinity, inSoFar = 0, outSoFar = 0;
    for (m = 0; m < n; m++) {
      cum += r.dist[m];
      var ref = Math.min(cum, refunded) - before; before = Math.min(cum, refunded);
      var mine = ref * yourShare + (r.dist[m] - ref) * (1 - s.partner_profit);
      yourDist.push(mine); refund.push(ref); yourRefund.push(ref * yourShare); yourFlow.push(mine - r.yourIn[m]); gcFlow.push((r.dist[m] - mine) - (r.cashIn[m] - r.yourIn[m]));
      inSoFar += r.yourIn[m]; outSoFar += mine; peak = Math.max(peak, inSoFar - outSoFar);
    }
    return { rows: r, yourDist: yourDist, yourFlow: yourFlow, gcFlow: gcFlow, peak: peak, project: sum(r.dist) - sum(r.cashIn), refund: refund, yourRefund: yourRefund, land_out: s.land_out };
  }

  function npvMonthly(rate, flows) { var t = 0; for (var i = 0; i < flows.length; i++) t += flows[i] / Math.pow(1 + rate, i); return t; }
  /** Value today at a yearly rate, by month, as the workbook's NPV does. */
  function valueToday(yearly, flows) { return npvMonthly(Math.pow(1 + yearly, 1 / 12) - 1, flows); }

  /** The monthly rate that sets the flows to zero, nearest each starting guess in turn, as a yearly rate. */
  function returnOf(flows, cfg) {
    var c = cfg.return, lo = c.low, hi = c.high, steps = 2200, roots = [], prevR = lo, prevV = npvMonthly(lo, flows), i;
    var pos = flows.some(function (f) { return f > 0; }), neg = flows.some(function (f) { return f < 0; });
    var back = 0, put = 0;
    flows.forEach(function (f) { if (f > 0) back += f; else put -= f; });
    function none(reason) {
      return back < put ? { state: "lost", words: c.lost, loss: put - back, multiple: put ? back / put : null, reason: reason }
        : { state: "none", words: c.none, reason: reason, multiple: put ? back / put : null };
    }
    if (!pos || !neg) return none(!pos && !neg ? "There is no money in or out." : pos ? "No money goes in." : "No money comes back.");
    for (i = 1; i <= steps; i++) {
      // closer steps at the low end, wider ones far out: the rate is by month
      var rr = lo + (hi - lo) * Math.pow(i / steps, 3), v = npvMonthly(rr, flows);
      if (isFinite(v) && isFinite(prevV) && (v === 0 || (v < 0) !== (prevV < 0))) {
        var a = prevR, b = rr, fa = prevV;
        for (var k = 0; k < 200; k++) {
          var mid = (a + b) / 2, fm = npvMonthly(mid, flows);
          if ((fm < 0) === (fa < 0)) { a = mid; fa = fm; } else b = mid;
        }
        roots.push((a + b) / 2);
      }
      prevR = rr; prevV = v;
    }
    if (!roots.length) return none("No rate sets the money in and out to zero.");
    var guess = c.guesses[0], best = roots[0];
    roots.forEach(function (x) { if (Math.abs(x - guess) < Math.abs(best - guess)) best = x; });
    return { state: "rate", rate: Math.pow(1 + best, 12) - 1, monthly: best, multiple: put ? back / put : null };
  }

  function verdictOf(irr, margin, p) {
    if (irr.state !== "rate") return "FAIL";
    var stretch = !(p.stretch === "" || p.stretch === null || p.stretch === undefined);       // blank: no STRONG reading, and nothing else changes
    if (stretch && irr.rate >= num(p.stretch) && margin >= num(p.min_margin)) return "STRONG";
    if (irr.rate >= num(p.target) && margin >= num(p.min_margin)) return "PASS";
    return irr.rate >= num(p.target) ? "THIN MARGIN" : "FAIL";
  }

  /** The workbook's model check: money in, the loan payoff and money out balance to within a dollar. */
  function checkOf(d) {
    var failed = [];
    if (Math.abs(d.project - (d.netSales - d.costWithInterest)) >= 1) failed.push("project profit is not sales less cost");
    if (Math.abs(d.balanceAtLast) >= 1) failed.push("the loan is not paid off at the last closing");
    if (Math.abs(sum(d.yourFlow) + sum(d.gcFlow) - d.project) >= 1) failed.push("your money and the builder's do not add up to the project's");
    return failed;
  }

  function column(p, cfg, partner, runner) {
    var base = runner(p, partner, false, 0), stepped = runner(p, partner, false, cfg.land_step), down = runner(p, partner, true, 0, base.loan);
    var irr = returnOf(base.yourFlow, cfg), irrDown = returnOf(down.yourFlow, cfg);
    var atTarget = valueToday(num(p.target), base.yourFlow), atTargetStepped = valueToday(num(p.target), stepped.yourFlow);
    var slope = atTargetStepped - atTarget;
    var out = {
      verdict: verdictOf(irr, base.margin, p), irr: irr, profit: base.profit, multiple: base.yourIn ? base.yourOut / base.yourIn : null, peak: base.peak,
      npv: valueToday(num(p.opp), base.yourFlow), project: base.project, margin: base.margin, gc_take: base.gcTake,
      max_land: slope ? base.land - atTarget * cfg.land_step / slope : null,
      downside: { irr: irrDown, profit: down.profit, peak: down.peak, margin: down.margin, verdict: verdictOf(irrDown, down.margin, p) },
      snapshot: { price_unit: base.price, gross: base.gross, total_before_interest: base.totalBeforeInterest, interest: base.interest, loan: base.loan,
        equity: base.equity, calls: base.calls, last_closing: base.last,
        break_even_sf: base.costWithInterest / (1 - num(p.cost_of_sale)) / (num(p.units) * num(p.sf)), check: "OK" },
      months: base.n, months_downside: down.n,
      failed: checkOf(base).concat(checkOf(down)),
    };
    // the money multiple and the loss shown with a missing return are the tab's own: money back over money in
    [[irr, base], [irrDown, down]].forEach(function (x) { x[0].multiple = x[1].yourIn ? x[1].yourOut / x[1].yourIn : null; if (x[0].state === "lost") x[0].loss = -x[1].profit; });
    if (!partner) out.price_sf_needed = base.netPerSf ? base.price / num(p.sf) - atTarget / base.netPerSf : null;
    return out;
  }

  /** Every result on the tab, or the problems that stop it. `runner` is only replaced in tests. */
  function run(inputs, cfg, runner) {
    var problems = check(inputs, cfg);
    if (problems.length) return { ok: false, problems: problems };
    var solo = column(inputs, cfg, false, runner || runCase), partner = column(inputs, cfg, true, runner || runCase);
    var failed = solo.failed.concat(partner.failed);
    if (failed.length) {
      return { ok: false, problems: [{ key: "model_check", message: "The deal does not balance (" + failed[0] + "), so no results are shown. Check the timing, loan and closing inputs." }] };
    }
    return { ok: true, solo: solo, partner: partner };
  }

  // ---------------------------------------------------------------- the opening line
  function withPrice(inputs, price) { return Object.assign({}, inputs, { price_unit: price, price_sf: "" }); }
  function hardToPrice(inputs) { return num(inputs.hard_sf) * num(inputs.sf); }

  /** The price a unit at which want(partner column) turns from under zero to zero or more, to a tenth of a cent. Null when none is found. */
  function priceFor(inputs, cfg, want) {
    var floor = 1000, low = floor, high = 2000, k, at = function (p) { return want(column(withPrice(inputs, p), cfg, true, runCase)); };
    while (at(high) < 0) { low = high; high *= 2; if (high > 1e9) return null; }
    if (low === floor && at(low) >= 0) return null;
    for (k = 0; k < 70 && high - low > 0.0005; k++) { var mid = (low + high) / 2; if (at(mid) < 0) low = mid; else high = mid; }
    return high;
  }

  /** The comps for a house of this size: { low, high, middle, ... }, or null when none on file is near it. */
  function compsFor(comps, sf, within) {
    if (!comps || !comps.sizes || !comps.sizes.length) return comps || null;
    return comps.sizes.filter(function (c) { return Math.abs(sf - c.sf) <= c.sf * within; }).sort(function (a, b) { return Math.abs(sf - a.sf) - Math.abs(sf - b.sf); })[0] || null;
  }
  /** Does it work? Uses the owner's profit with the partner and the project's margin on cost, base case.
   *  works: at the middle comp the margin is at or above the minimum. thin: not that, and his profit at the top comp is zero or more.
   *  not: his profit at the top comp is below zero. */
  function opening(inputs, comps, cfg) {
    var problems = check(inputs, cfg);
    if (problems.length) return { ok: false, problems: problems };
    var out = { ok: true, break_even: priceFor(inputs, cfg, function (c) { return c.profit; }), min_margin: num(inputs.min_margin),
      at_margin: priceFor(inputs, cfg, function (c) { return c.margin - num(inputs.min_margin); }),
      down_break_even: priceFor(inputs, cfg, function (c) { return c.downside.profit; }) };
    if (!comps) return Object.assign(out, { verdict: null });
    var at = function (p) { return column(withPrice(inputs, p), cfg, true, runCase); };
    var mid = at(comps.middle), top = at(comps.high), low = at(comps.low);
    out.verdict = mid.margin >= num(inputs.min_margin) ? "works" : top.profit >= 0 ? "thin" : "not";
    out.middle = { margin: mid.margin, profit: mid.profit, down: mid.downside.profit };
    out.top = { profit: top.profit, down: top.downside.profit };
    out.low = { profit: low.profit, down: low.downside.profit };
    return out;
  }

  /** The cash the owner brings: all he puts in but the land he owns clear of its mortgage. A mortgage larger than the land adds what it is over by. Null when nobody has said what is owed. */
  function cashIn(putIn, inputs) {
    return inputs.land_owed === "" || inputs.land_owed === null || inputs.land_owed === undefined ? null : putIn - (num(inputs.land) - num(inputs.land_owed));
  }

  /** What a bank asks first, from the run's own figures. */
  function bankAsks(inputs, side, open, comps) {
    var s = side.snapshot, cost = s.total_before_interest + s.interest;
    return { ltv: s.gross ? s.loan / s.gross : null, ltc: cost ? s.loan / cost : null, loan: s.loan,
      break_even: open && open.break_even, over_top: open && open.break_even && comps ? open.break_even / comps.high - 1 : null, contingency: num(inputs.cont_pct) };
  }

  var api = { fund: fund, limit: limit, priceFor: priceFor, opening: opening, compsFor: compsFor, cashIn: cashIn, bankAsks: bankAsks, withPrice: withPrice, hardPerUnit: hardToPrice, check: check, runCase: runCase, run: run, returnOf: returnOf, valueToday: valueToday, verdictOf: verdictOf, checkOf: checkOf, lastClosing: lastClosing };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetDeal = api;
})(typeof window !== "undefined" ? window : globalThis);
