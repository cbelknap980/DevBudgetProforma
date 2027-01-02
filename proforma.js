/* The pro-forma engine for a project under construction. Pure functions, no page access, tested in tests/proforma.test.js.
   It works a case month by month: loan first, then cash calls, then the sale and the split. The builder has its own
   version of the money part (builder/proforma.py). The two are written apart and must agree within one cent.
   Money is carried unrounded in dollars and rounded once, at the end, to whole cents.

   model     the money plan month by month (model-monthly.json, carried in the data file)
   settings  what the app knows that the money plan does not: price, cost of sale, expected cost less budget, land value
   kase      { price_change, hard_add, cost_scale, months }  */
(function (root) {
  "use strict";
  var Core = typeof module !== "undefined" && module.exports ? require("./core.js") : root.BudgetCore;
  var LOAN_GROUPS = ["hard", "soft", "contingency"], OWNER_GROUPS = ["acquisition", "predev"];

  function CaseError(message) { this.message = message; this.caseError = true; }

  /** Dollars to whole cents, halves away from zero. */
  function roundCents(x) { var r = Math.floor(Math.abs(x) * 100 + 0.5 + 1e-7); return x < 0 ? -r : r; }
  function sum(a) { var t = 0; for (var i = 0; i < a.length; i++) t += a[i]; return t; }
  function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }

  /** The index of the month a date falls in. Dates are month ends. */
  function monthOf(dates, iso) {
    var key = iso.slice(0, 7);
    for (var i = 0; i < dates.length; i++) if (dates[i].slice(0, 7) === key) return i;
    return iso < dates[0] ? 0 : dates.length - 1;
  }

  /** Where a change in cost lands in time: over the months after `now` through `end`, in proportion to what is still planned. */
  function spreadChange(plan, amount, now, end) {
    var out = zeros(plan.length), m, left = 0;
    if (!amount) return out;
    for (m = now + 1; m <= end; m++) left += Math.max(0, plan[m]);
    if (amount < 0 && -amount > left + 0.005) throw new CaseError("more than is left to spend");
    if (left <= 0) { out[now] = amount; return out; }
    for (m = now + 1; m <= end; m++) out[m] = amount * Math.max(0, plan[m]) / left;
    return out;
  }

  function loanCost(model) {
    var n = model.dates.length, out = zeros(n);
    LOAN_GROUPS.forEach(function (g) { for (var m = 0; m < n; m++) out[m] += model.costs[g][m]; });
    return out;
  }
  function ownerCost(model) {
    var n = model.dates.length, out = zeros(n);
    OWNER_GROUPS.forEach(function (g) { for (var m = 0; m < n; m++) out[m] += model.costs[g][m]; });
    return out;
  }

  /** Loan first: each month's cost is drawn from the loan until it is used up, and only then called. */
  function run(model, cost, saleMonth, fixedInterest) {
    var loan = model.loan, start = loan.start_month, rate = loan.rate, n = model.dates.length;
    var calls = zeros(n), draws = zeros(n), interest = zeros(n), room = 0, balance = 0;
    for (var m = 0; m <= saleMonth; m++) {
      if (m < start) { calls[m] = cost[m]; continue; }
      if (m === start) room = loan.amount;
      interest[m] = fixedInterest ? fixedInterest[m] : balance * rate / 12;
      var need = cost[m] + interest[m] + (m === start ? loan.fee + loan.cash_out : 0);
      var draw = Math.min(need, room);
      room -= draw; balance += draw;
      draws[m] = draw; calls[m] = need - draw;
    }
    return { calls: calls, draws: draws, interest: interest, balance: balance };
  }

  /** The money plan at the rate the settings name, or at its own rate when they name none. Only the interest changes. */
  function atRate(model, settings) {
    var rate = settings.loan_rate;
    if (rate === undefined || rate === null || rate === model.loan.rate) return model;
    return Object.assign({}, model, { loan: Object.assign({}, model.loan, { rate: rate }) });
  }

  /** Interest by month on the money plan's own costs: the workbook's base schedule. */
  function baseInterest(model) { return run(model, loanCost(model), model.sale.month, null).interest; }

  /** What a case changes, from its line in the rules file and the what-if buttons: { price_change, hard_add, months, listing_months }.
   *  A later-sale step adds its months to the ones the case already has. The listing moves too only when the whole finish does. */
  function caseOf(model, c, what) {
    what = what || {};
    return { price_change: c.price_change || 0, hard_add: (c.hard_change || 0) * model.totals.hard + (what.hard || 0) * model.steps.hard,
      months: (c.months || 0) + (what.months || 0), listing_months: what.listing ? (what.months || 0) : 0 };
  }

  /** One case, unrounded. rule "excel" holds interest at the base schedule and adds a month of interest on the full loan
   *  for each month the sale moves later; rule "full" works interest out every month from the loan balance. */
  function runCase(model, settings, kase, rule) {
    kase = kase || {};
    model = atRate(model, settings);
    var dates = model.dates, costs = model.costs, loan = model.loan, n = dates.length, m;
    var sale0 = model.sale.month, months = kase.months || 0, sale = sale0 + months;
    if (sale >= n) throw new CaseError("the sale would fall after the last month of the money plan");
    // numbers dated after the sale: what is still to be added lands in the month of the sale, so no cost falls off behind it
    var now = Math.min(settings.now_month, sale), end = model.months.construction_end;
    if (sale <= end) throw new CaseError("the sale would fall before construction ends in the money plan");
    var cost = loanCost(model), owned = ownerCost(model), added = zeros(n);
    added[now] += settings.cost_delta || 0;
    var hard = spreadChange(costs.hard, kase.hard_add || 0, now, end);
    for (m = 0; m < n; m++) added[m] += hard[m];
    if (kase.cost_scale) {
      LOAN_GROUPS.forEach(function (g) {
        var part = spreadChange(costs[g], kase.cost_scale * sum(costs[g]), now, end);
        for (var i = 0; i < n; i++) added[i] += part[i];
      });
    }
    var fixedSaleCost = settings.fixed_cost_of_sale || 0;
    // a fixed cost of sale is paid in the listing month. When the whole finish moves later, the listing moves with the sale
    var listAt = (settings.fixed_cost_month === undefined || settings.fixed_cost_month === null ? model.months.listing : settings.fixed_cost_month) + (kase.listing_months || 0);
    if (listAt >= n) throw new CaseError("the listing would fall after the last month of the money plan");
    added[listAt] += fixedSaleCost;
    for (m = sale0 + 1; m <= sale; m++) added[m] += model.holding_month;
    // holding before completion: an amount a month from the month after the date of the numbers through construction end,
    // so it never covers a month of the holding after completion. Paid like any added cost: loan first, then called
    var holdBefore = settings.hold_before || 0, held = zeros(n);
    for (m = now + 1; m <= Math.min(end, sale); m++) { held[m] = holdBefore; added[m] += holdBefore; }
    for (m = 0; m < n; m++) cost[m] += added[m];
    // a sale before the money plan's: the holding planned for the months after it is not paid
    var saved = 0;
    for (m = sale + 1; m < n; m++) saved += cost[m];

    var fixed = null;
    if (rule !== "full") {
      // holding before completion is part of the plan's costs for the base schedule, as a cost typed on a line is
      fixed = holdBefore ? run(model, loanCost(model).map(function (v, i) { return v + held[i]; }), sale0, null).interest : baseInterest(model);
      for (m = sale0 + 1; m <= sale; m++) fixed[m] = loan.amount * loan.rate / 12;
    }
    var r = run(model, cost, sale, fixed);

    var price = settings.price * (1 + (kase.price_change || 0)), pct = settings.cost_of_sale_pct;
    var net = price * (1 - pct), after = net - r.balance;
    var closing = Math.max(0, -after), left = Math.max(0, after);
    var callsTotal = sum(r.calls), credit = model.equity_credit, pool = credit + callsTotal;
    var own = settings.owner_share, par = 1 - own;
    var ownCall = settings.owner_call_share === undefined || settings.owner_call_share === null ? own : settings.owner_call_share;
    var refund = Math.max(0, Math.min(left, pool)), rest = left - refund;
    var refundShare = pool ? (credit + ownCall * callsTotal) / pool : 1;

    var owner = zeros(n), partner = zeros(n), project = zeros(n);
    for (m = 0; m < n; m++) {
      owner[m] = -owned[m] - ownCall * r.calls[m];
      partner[m] = -(1 - ownCall) * r.calls[m];
      project[m] = m <= sale ? -owned[m] - cost[m] : 0;
    }
    owner[loan.start_month] += loan.cash_out;
    owner[sale] += refund * refundShare + rest * own - ownCall * closing;
    partner[sale] += refund * (1 - refundShare) + rest * par - (1 - ownCall) * closing;
    project[sale] += net;

    var interestTotal = sum(r.interest);
    var projectCost = sum(owned) + sum(cost.slice(0, sale + 1)) - fixedSaleCost + interestTotal + loan.fee;
    var profit = sum(owner) + sum(partner), allCosts = net - profit;
    var alone = 0;
    (settings.owner_alone || []).forEach(function (a) { alone += a.amount; });
    var land = settings.land_value || 0, firstCall = null;
    for (m = 0; m < n; m++) if (r.calls[m] > 0.005) { firstCall = m; break; }
    return {
      sale_month: sale, sale_price: price, net_proceeds: net,
      profit: profit, owner_before: sum(owner), partner: sum(partner), owner_alone: alone, land: land,
      project_cost: projectCost, interest: interestTotal,
      calls: callsTotal, calls_owner: ownCall * callsTotal, first_call_month: firstCall,
      closing: closing, closing_owner: ownCall * closing,
      break_even: allCosts / (1 - pct), break_even_land: (allCosts + land) / (1 - pct),
      project_profit: sum(project),
      hold_saved: saved, hold_before: sum(held), hold_months: Math.max(0, Math.min(end, sale) - now),
      /* the sale and what it pays back, as the workbook's block has it. Sale costs here are the ones paid at closing: a fixed cost of
         sale is paid at listing and sits in the cash calls. put_owner is all he put in before the sale, less what the loan handed back */
      payback: { price: price, sale_costs: price * pct, net: net, payoff: r.balance, closing: closing, closing_owner: ownCall * closing, after: left,
        pool: pool, credit: credit, calls: callsTotal, returned: refund, returned_owner: refund * refundShare, not_returned: Math.max(0, pool - refund),
        split: rest, split_owner: rest * own, receives_owner: refund * refundShare + rest * own,
        put_owner: sum(owned) + ownCall * callsTotal - loan.cash_out, put_partner: (1 - ownCall) * callsTotal, listed: fixedSaleCost },
      flows: { owner: owner, partner: partner, project: project, calls: r.calls, draws: r.draws, interest: r.interest },
      /* each cost in the month it falls, for the cash flow by month */
      by: { before: owned, hard: costs.hard.map(function (v, i) { return v + hard[i]; }), soft: costs.soft.map(function (v, i) { return v + costs.contingency[i] + (i > sale0 && i <= sale ? model.holding_month : 0); }),
        over: zeros(n).map(function (v, i) { return i === now ? settings.cost_delta || 0 : 0; }), staging: zeros(n).map(function (v, i) { return i === listAt ? fixedSaleCost : 0; }),
        /* holding before completion by month. Every row of by is a cost of its own, so they add to the total cost and staging */
        hold_before: held },
      /* the holding a later sale adds, by month. It is inside by.soft, and is given apart for the Holding costs group */
      hold_added: zeros(n).map(function (v, i) { return i > sale0 && i <= sale ? model.holding_month : 0; })
    };
  }

  function splitShown(total, ownerPart) { var t = roundCents(total), o = roundCents(ownerPart); return [t, o, t - o]; }

  /** One case as the screens show it, in whole cents, in both land views. Mirrors shown() in builder/proforma.py. */
  function shown(raw, priceChange) {
    var p = splitShown(raw.profit, raw.owner_before), alone = roundCents(raw.owner_alone), land = roundCents(raw.land);
    var c = splitShown(raw.calls, raw.calls_owner), g = splitShown(raw.closing, raw.closing_owner), cost = raw.project_cost;
    var out = {
      sale_month: raw.sale_month, sale_price: roundCents(raw.sale_price), first_call_month: raw.first_call_month,
      partner_profit: p[2], owner_alone: alone, interest: roundCents(raw.interest),
      calls: c[0], calls_owner: c[1], calls_partner: c[2], closing: g[0], closing_owner: g[1], closing_partner: g[2],
      project_cost: roundCents(cost),
      at_cost: { profit: p[0], owner_profit: p[1] - alone, margin: cost ? raw.profit / cost : null,
        project_profit: roundCents(raw.project_profit), break_even: roundCents(raw.break_even) },
      at_market: { profit: p[0] - land, owner_profit: p[1] - alone - land, margin: cost + raw.land ? (raw.profit - raw.land) / (cost + raw.land) : null,
        project_profit: roundCents(raw.project_profit) - land, break_even: roundCents(raw.break_even_land) }
    };
    if (priceChange) {
      out.at_cost.break_even_list = roundCents(raw.break_even / (1 + priceChange));
      out.at_market.break_even_list = roundCents(raw.break_even_land / (1 + priceChange));
    }
    out.partner_off_by = p[2] - roundCents(raw.partner);
    return out;
  }

  // ---------------------------------------------------------------- returns
  function days(iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000; }

  /** Value today of dated flows at a yearly rate, counted from the first date, as a spreadsheet's XNPV does. */
  function xnpv(rate, flows, dates) {
    var d0 = days(dates[0]), t = 0;
    for (var i = 0; i < flows.length; i++) if (flows[i]) t += flows[i] / Math.pow(1 + rate, (days(dates[i]) - d0) / 365);
    return t;
  }

  /** The yearly rate that sets dated flows to zero. Returns { state, rate } or, with no rate, why:
   *  state "lost" when less came back than went in, "none" otherwise. Never zero for a loss. */
  function xirr(flows, dates, cfg) {
    cfg = cfg || {};
    var low = cfg.low === undefined ? -0.999 : cfg.low, high = cfg.high === undefined ? 10 : cfg.high, guess = cfg.guess === undefined ? 0.1 : cfg.guess;
    var pos = 0, neg = 0, i;
    for (i = 0; i < flows.length; i++) { if (flows[i] > 0) pos += flows[i]; else neg -= flows[i]; }
    var multiple = neg > 0 ? pos / neg : null;
    if (neg <= 0.005) return { state: "none", reason: "no money went in", multiple: null };
    if (pos <= 0.005) return { state: "lost", loss: neg, multiple: 0 };
    // look for every change of sign across the range, on steps that are fine near zero and wider further out
    var points = [], x;
    for (x = low; x < -0.9; x += 0.003) points.push(x);
    for (x = -0.9; x < 1; x += 0.01) points.push(x);
    for (x = 1; x < high; x += 0.05) points.push(x);
    points.push(high);
    var roots = [], prev = xnpv(points[0], flows, dates);
    for (i = 1; i < points.length; i++) {
      var cur = xnpv(points[i], flows, dates);
      if (prev === 0) roots.push(points[i - 1]);
      else if (prev * cur < 0) {
        var a = points[i - 1], b = points[i], fa = prev;
        for (var k = 0; k < 200; k++) { var mid = (a + b) / 2, fm = xnpv(mid, flows, dates); if (fa * fm <= 0) b = mid; else { a = mid; fa = fm; } }
        roots.push((a + b) / 2);
      }
      prev = cur;
    }
    if (!roots.length) {
      if (pos < neg) return { state: "lost", loss: neg - pos, multiple: multiple };
      return { state: "none", reason: "no yearly rate between " + Math.round(low * 1000) / 10 + "% and " + Math.round(high * 100) + "% fits these cash flows", multiple: multiple };
    }
    roots.sort(function (p, q) { return Math.abs(p - guess) - Math.abs(q - guess); });
    return { state: "rate", rate: roots[0], multiple: multiple };
  }

  function withOut(flows, month, amount) { var f = flows.slice(); f[month] -= amount; return f; }

  /** A case in full: the money as shown, plus return a year, money multiple and value today, in both land views. */
  function results(model, settings, kase, rule, cfg) {
    var raw = runCase(model, settings, kase, rule), out = shown(raw, (kase || {}).price_change || 0), dates = model.dates;
    var owner = raw.flows.owner.slice();
    (settings.owner_alone || []).forEach(function (a) { owner[a.month === undefined ? raw.sale_month : a.month] -= a.amount; });
    var views = { at_cost: 0, at_market: raw.land };
    Object.keys(views).forEach(function (v) {
      var o = withOut(owner, 0, views[v]), p = withOut(raw.flows.project, 0, views[v]);
      var ro = xirr(o, dates, cfg && cfg.return), rp = xirr(p, dates, cfg && cfg.return);
      out[v].owner_return = ro; out[v].project_return = rp;
      out[v].flows = { owner: o, project: p };            // the dated flows behind the two returns
      out[v].owner_keys = Core.cashKeys(o); out[v].project_keys = Core.cashKeys(p);
      out[v].owner_money_in = roundCents(out[v].owner_keys.money_in); out[v].project_money_in = roundCents(out[v].project_keys.money_in);
      out[v].owner_value_today = roundCents(xnpv(model.discount.owner, o, dates));
      out[v].project_value_today = roundCents(xnpv(model.discount.project, p, dates));
    });
    out.raw = raw;
    return out;
  }

  /** One return grid: cost steps down the side, price steps across. which: "owner" (with the loan) or "project" (before it).
   *  method "excel" is the workbook's shortcut, a fixed share of the change in cost and price; "full" reruns the case. */
  function grid(model, settings, cfg, which, view, method, rule) {
    var steps = cfg.grid.steps, base = runCase(model, settings, {}, rule), land = view === "at_market" ? base.land : 0;
    var plan = loanCost(model), dates = model.dates, n = dates.length, rows = [];
    var owner0 = base.flows.owner.slice();
    (settings.owner_alone || []).forEach(function (a) { owner0[a.month === undefined ? base.sale_month : a.month] -= a.amount; });
    steps.forEach(function (d) {
      var row = [];
      steps.forEach(function (e) {
        var flows, cell;
        if (method === "full") {
          try {
            var r = runCase(model, settings, { cost_scale: d, price_change: e }, rule);
            flows = which === "owner" ? r.flows.owner.slice() : r.flows.project.slice();
            if (which === "owner") (settings.owner_alone || []).forEach(function (a) { flows[a.month === undefined ? r.sale_month : a.month] -= a.amount; });
          } catch (err) {
            if (!err.caseError) throw err;
            row.push({ cost: d, price: e, state: "cannot", reason: err.message }); return;
          }
        } else {
          var share = which === "owner" ? settings.owner_share : 1, from = which === "owner" ? owner0 : base.flows.project;
          flows = from.slice();
          for (var m = 0; m < n; m++) flows[m] += share * (-d * plan[m]);
          flows[base.sale_month] += share * e * base.net_proceeds;
        }
        flows[0] -= land;
        cell = xirr(flows, dates, cfg.return);
        cell.cost = d; cell.price = e;
        row.push(cell);
      });
      rows.push(row);
    });
    return rows;
  }

  // ---------------------------------------------------------------- the typed inputs and what they give
  /** The settings and the case for one set of typed inputs.
   *  typed  { price, hard, months, buyer, rate }: dollars, total hard cost in dollars, whole months, shares
   *  line   the case from the rules file: base, downside. Its hard cost change is on the budget's hard cost, as in the workbook */
  function typedCase(model, settings, typed, line, saleCosts) {
    line = line || {};
    var was = 0;
    (saleCosts || []).forEach(function (c) { if (c.key === "buyer_commission") was = c.pct; });
    var set = Object.assign({}, settings, { price: typed.price, loan_rate: typed.rate, cost_of_sale_pct: settings.cost_of_sale_pct - was + typed.buyer });
    if (!(saleCosts || []).length || typed.buyer === was) set.cost_of_sale_pct = settings.cost_of_sale_pct;
    var own = typed.hard - model.totals.hard;
    if (Math.abs(own) < 0.005) own = 0;
    return { settings: set, kase: { price_change: line.price_change || 0, hard_add: own + (line.hard_change || 0) * model.totals.hard, months: (line.months || 0) + typed.months, listing_months: typed.months } };
  }

  /** The first and last month of a cost line: those of the money plan's line with the same budget, else the ones most lines of its group share. */
  function monthsOf(model, group, cents) {
    var mine = (model.lines || []).filter(function (l) { return l.group === group && !l.allowance; }), same = mine.filter(function (l) { return Math.round(l.amount * 100) === cents; }), count = {}, best = null;
    function key(l) { return l.first + "-" + l.last; }
    if (same.length && same.every(function (l) { return key(l) === key(same[0]); })) return [same[0].first, same[0].last];
    mine.forEach(function (l) { count[key(l)] = (count[key(l)] || 0) + 1; if (!best || count[key(l)] > count[key(best)]) best = l; });
    return best ? [best.first, best.last] : null;
  }
  /** Hard and soft costs by month with each line's change in its own months still to come. A line with none left lands in the current
   *  month. Null when a cut is more than its months hold: it is then spread over the whole group, or refused there. */
  function placed(costs, lines, now) {
    var out = { hard: costs.hard, soft: costs.soft }, ok = true;
    lines.forEach(function (l) {
      if (!l.v || !ok) return;
      var from = Math.max(now, l.first - 1), left = 0, m, add;
      for (m = from + 1; m <= l.last; m++) left += Math.max(0, costs[l.g][m]);
      if (l.v < 0 && -l.v > left + 0.005) { ok = false; return; }
      add = left > 0 ? spreadChange(costs[l.g], l.v, from, l.last) : zeros(costs[l.g].length);
      if (left <= 0) add[now] = l.v;
      out[l.g] = out[l.g].map(function (v, i) { return v + add[i]; });
    });
    return ok && out.hard.concat(out.soft).every(function (v) { return v > -0.005; }) ? out : null;
  }

  /** The model, the settings and the case for one saved option of the pro-forma.
   *  t      { price, rate, sale_pct, staging, land, months, adds: { hard, soft, other, lines } }: dollars and shares, adds against the
   *         expected cost. lines: [{ g, v, first, last }], the same hard and soft adds by the months of each line
   *  shock  { price, hard, months } of the downside or the upside
   *  A cost typed into the option is part of the plan: it lands over its line's months still to come in proportion to the plan, and the base
   *  interest is worked on it, as when the cost is changed in the workbook. The shock's hard cost keeps the workbook's shortcut on interest. */
  function optionCase(model, settings, t, shock) {
    var now = Math.min(settings.now_month, model.sale.month + t.months), end = model.months.construction_end, costs = Object.assign({}, model.costs), adds = t.adds || {}, k = shock || {}, held = null, ends;
    var byLine = adds.lines ? placed(costs, adds.lines, now) : null;
    if (byLine) Object.assign(costs, byLine);
    else ["hard", "soft"].forEach(function (g) {
      if (!adds[g]) return;
      ends = g === "soft" ? Math.min(model.sale.month, model.sale.month + t.months) : end;
      held = spreadChange(costs[g], adds[g], now, ends);
      costs[g] = costs[g].map(function (v, i) { return v + held[i]; });
    });
    var mod = Object.assign({}, model, { costs: costs, totals: Object.assign({}, model.totals, { hard: model.totals.hard + (adds.hard || 0) }) });
    var set = Object.assign({}, settings, { price: t.price, loan_rate: t.rate, cost_of_sale_pct: t.sale_pct, fixed_cost_of_sale: t.staging, land_value: t.land, cost_delta: (settings.cost_delta || 0) + (adds.other || 0) });
    return { model: mod, settings: set, kase: { price_change: k.price || 0, hard_add: (k.hard || 0) * mod.totals.hard, months: t.months + (k.months || 0), listing_months: t.months } };
  }

  /** The cash flow card's rows by month for one result, in dollars, up to the sale month. stage and who are the same money, the costs
   *  of each month by what they are and by who pays them, so they come to the same amount every month. Money that is no cost is not in
   *  them and comes as marks: cash the loan hands back at loan closing, the sale with its net proceeds, and cash needed to pay the loan off.
   *  view: "at_cost" or "at_market", which puts the land in the first month of both cash rows.
   *  o: { now, targets: what each stage comes to in all, { before, hard, soft, holding } (the page's expected costs by group: what is over
   *  the plan lands in the month of the numbers, as the run has it), hold_row: [first, last, dollars] of the budget's own holding row }.
   *  draw_off: the most the draws worked out here differ from the run's own draws less the cash handed back. Zero when they tie. */
  function card(r, view, model, o) {
    var raw = r.raw, n = r.sale_month + 1, by = raw.by, f = raw.flows, start = model.loan.start_month, back = model.loan.cash_out || 0, now = Math.min(n - 1, o.now), marks = [], total = zeros(n), i;
    function cut(a) { return a.slice(0, n); }
    var before = cut(by.before), hard = cut(by.hard), soft = cut(by.soft), hold = cut(by.hold_before), row = o.hold_row, per;
    cut(raw.hold_added).forEach(function (v, m) { soft[m] -= v; hold[m] += v; });
    if (row && row[1] >= row[0]) { per = row[2] / (row[1] - row[0] + 1); for (i = row[0]; i <= row[1] && i < n; i++) { var x = Math.max(0, Math.min(per, soft[i])); soft[i] -= x; hold[i] += x; } }
    var rows = { before: before, hard: hard, soft: soft, holding: hold };
    if (o.targets) Object.keys(rows).forEach(function (k) { rows[k][now] += (o.targets[k] || 0) - sum(rows[k]); });
    else cut(by.over).forEach(function (v, m) { soft[m] += v; });
    var stage = [{ key: "predev", by: before }, { key: "hard", by: hard }, { key: "soft", by: soft }, { key: "holding", by: hold },
      { key: "financing", by: cut(f.interest).map(function (v, m) { return v + (m === start ? model.loan.fee : 0); }) }, { key: "staging", by: cut(by.staging) }];
    stage.forEach(function (s) { s.by.forEach(function (v, m) { total[m] += v; }); });
    var call = cut(f.calls), equity = total.map(function (v, m) { return m < start ? v : 0; }), draw = total.map(function (v, m) { return m < start ? 0 : v - call[m]; }), off = 0, bal = 0;
    cut(f.draws).forEach(function (v, m) { off = Math.max(off, Math.abs(draw[m] - (v - (m === start ? back : 0)))); });
    if (back > 0.005) marks.push({ m: start, kind: "returned", v: back });
    marks.push({ m: r.sale_month, kind: "closing", v: raw.net_proceeds, units: 1 });
    if (raw.closing > 0.005) marks.push({ m: r.sale_month, kind: "needed", v: raw.closing });
    return { n: n, stage: stage, who: [{ key: "equity", by: equity }, { key: "draw", by: draw }, { key: "call", by: call }], loan: cut(f.draws).map(function (v, m) { bal += v; return m === r.sale_month ? 0 : bal; }),
      loan_peak: bal, you: cut(r[view].flows.owner), project: cut(r[view].flows.project), land: r[view].flows.owner[0] - r.at_cost.flows.owner[0], marks: marks, draw_off: off };
  }

  /** What the owner has to bring: what stayed in when the loan closed, plus calls before the sale, plus cash at closing. Whole cents. */
  function equityOf(result, leftIn) {
    var more = result.calls_owner + result.closing_owner;
    return { left_in: leftIn, more: more, total: leftIn + more };
  }

  /** The prices across the grid: the list, the current price and the current price less the downside's cut, no repeats. Dollars. */
  function priceAxis(list, current, cut) {
    var out = [];
    list.concat([current, current * (1 + cut)]).forEach(function (p) {
      var c = roundCents(p);
      if (c > 0 && out.indexOf(c) < 0) out.push(c);
    });
    return out.sort(function (a, b) { return a - b; }).map(function (c) { return c / 100; });
  }

  /** Hard cost down the grid, as shares over the budget: the rules' steps, plus the current one when it is not among them. */
  function hardAxis(steps, current) {
    var out = steps.slice();
    if (!out.some(function (s) { return Math.abs(s - current) < 5e-7; })) out.push(current);
    return out.sort(function (a, b) { return a - b; });
  }

  /** Each of the four changes on its own against the inputs as typed: two full runs and the difference in the owner's profit, in cents. */
  function moves(model, settings, typed, shocks, rule, saleCosts, line) {
    function profit(t, l) { var c = typedCase(model, settings, t, l, saleCosts); return shown(runCase(model, c.settings, c.kase, rule), 0).at_cost.owner_profit; }
    var from;
    try { from = profit(typed, line || {}); } catch (e) { if (!e.caseError) throw e; return shocks.map(function (s) { return { key: s.key, label: s.label, missing: e.message }; }); }
    return shocks.map(function (s) {
      var out = { key: s.key, label: s.label };
      try {
        var t = Object.assign({}, typed, { rate: typed.rate + (s.rate || 0), months: typed.months + (s.months || 0) });
        out.v = profit(t, Object.assign({}, line, { price_change: ((line || {}).price_change || 0) + (s.price_change || 0), hard_change: ((line || {}).hard_change || 0) + (s.hard_change || 0) })) - from;
      } catch (e) { if (!e.caseError) throw e; out.missing = e.message; }
      return out;
    });
  }

  /** Where the sale price goes. Every part comes from its own place in the plan and the settings, none from what is left over.
   *  In a loss the shortfall is its own row, below zero. Returns whole cents that add up to the sale price. */
  function saleMoney(model, settings, kase, rule, saleCosts) {
    var raw = runCase(model, settings, kase, rule), price = raw.sale_price, sale = raw.sale_month, costs = model.costs;
    function group(names) { var t = 0; names.forEach(function (g) { for (var m = 0; m <= sale; m++) t += costs[g][m]; }); return t; }
    var staging = settings.fixed_cost_of_sale || 0, rows = [
      { key: "hard", v: group(["hard"]) + (kase.hard_add || 0) },
      { key: "before", v: group(OWNER_GROUPS) },
      { key: "soft", v: group(["soft", "contingency"]) + model.holding_month * Math.max(0, sale - model.sale.month) + raw.hold_before },
      { key: "over", v: settings.cost_delta || 0 },
      { key: "loan", v: raw.interest + model.loan.fee },
      { key: "selling", v: price * settings.cost_of_sale_pct + staging }
    ];
    var profit = raw.profit;
    if (profit >= 0) { rows.push({ key: "partner", v: raw.partner }); rows.push({ key: "owner", v: raw.owner_before }); }
    else rows.push({ key: "short", v: profit, owner: raw.owner_before, partner: raw.partner });
    var whole = roundCents(price), total = 0;
    rows.forEach(function (r) { r.v = roundCents(r.v); total += r.v; });
    var off = whole - total;                                   // fractions of a cent only; the test holds it to a few cents
    if (off && Math.abs(off) <= rows.length) rows[0].v += off;
    return { price: whole, rows: rows.filter(function (r) { return r.v !== 0; }), off: off, rate: saleCosts || [] };
  }

  /** Months later, counted by calendar month: how many months the month of the schedule's finish falls after the month of the
   *  money plan's construction end. Zero when it is the same month or an earlier one. */
  function monthsLater(finishIso, endIso) {
    var k = (+finishIso.slice(0, 4) - +endIso.slice(0, 4)) * 12 + (+finishIso.slice(5, 7) - +endIso.slice(5, 7));
    return Math.max(0, k);
  }

  /** A typed sale price: { ok, price } or { ok: false, why }. */
  function checkPrice(text, cfg) {
    var t = String(text === null || text === undefined ? "" : text).replace(/[$,\s]/g, "");
    if (t === "") return { ok: false, why: "Type a sale price." };
    var short = Core.shortAmount(t), v;                                          // 950k and 1.1M are read as typed in full
    if (short !== null) v = short;
    else if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false, why: "That is not a price. Use digits, like 1100000 or 1.1M." };
    else v = parseFloat(t);
    if (v < cfg.price_box.min || v > cfg.price_box.max) return { ok: false, why: "A sale price has to be between $" + cfg.price_box.min.toLocaleString("en-US") + " and $" + cfg.price_box.max.toLocaleString("en-US") + "." };
    return { ok: true, price: v };
  }

  /** Where the builder's published figures and this engine differ by more than a cent: a list of the fields. */
  function disagreements(published, mine) {
    var out = [];
    function walk(a, b, path) {
      Object.keys(a).forEach(function (k) {
        if (k === "partner_off_by") return;
        if (k === "margin") { if (a[k] === null ? b[k] !== null : (typeof b[k] !== "number" || Math.abs(a[k] - b[k]) > 1e-9)) out.push(path + k); return; }
        if (a[k] !== null && typeof a[k] === "object") { if (b[k] && typeof b[k] === "object") walk(a[k], b[k], path + k + "."); else out.push(path + k); return; }
        if (typeof a[k] === "number" && (typeof b[k] !== "number" || Math.abs(a[k] - b[k]) > 1)) out.push(path + k);
        else if (typeof a[k] !== "number" && a[k] !== b[k]) out.push(path + k);
      });
    }
    walk(published, mine, "");
    return out;
  }

  var api = { typedCase: typedCase, optionCase: optionCase, monthsOf: monthsOf, equityOf: equityOf, priceAxis: priceAxis, hardAxis: hardAxis, moves: moves, saleMoney: saleMoney, atRate: atRate, roundCents: roundCents, monthOf: monthOf, spreadChange: spreadChange, baseInterest: baseInterest, caseOf: caseOf, runCase: runCase, shown: shown,
    xnpv: xnpv, xirr: xirr, results: results, card: card, grid: grid, checkPrice: checkPrice, monthsLater: monthsLater, disagreements: disagreements, CaseError: CaseError };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetProforma = api;
})(typeof window !== "undefined" ? window : globalThis);
