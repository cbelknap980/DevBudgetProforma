/* Pro-forma for a project under construction: five inputs, what the sale leaves in the base case and the downside, a grid of sale
   price against hard cost, where the sale money goes, what the bank watches and what moves the profit most.
   With every input as published and a price on the list, the money figures are the builder's published ones. Everything typed is
   worked by the page's engine (proforma.js), which is held to the builder within one cent at every list price. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, U = window.BudgetUI, P = window.BudgetProforma, T = window.BudgetTabs = window.BudgetTabs || {}, V = T.plan;
  var el = U.el, usd = U.usd, th = U.th, td = U.td;
  var MISS = U.MISSING;

  /** On every load: rerun each published case and list the ones the engine does not give within one cent. */
  T.checkEngine = function (data) {
    var out = { off: {}, count: 0, list: [] };
    if (data.stage !== "construction" || !P) return out;
    var pf = data.proforma, model = pf.model, cfg = pf.rules;
    pf.prices.forEach(function (x) {
      var settings = Object.assign({}, pf.settings, { price: x.price / 100 });
      cfg.cases.forEach(function (c) {
        ["excel", "full"].forEach(function (rule) {
          var pub = ((pf.cases[String(x.price)] || {})[c.key] || {})[rule], mine, bad;
          try { mine = P.shown(P.runCase(model, settings, P.caseOf(model, c), rule), c.price_change || 0); } catch (e) { if (!e.caseError) throw e; mine = { missing: e.message }; }
          if (!pub) bad = ["not published"];
          else if (pub.missing || mine.missing) bad = pub.missing && mine.missing ? [] : ["one side has no result"];
          else bad = P.disagreements(pub, mine);
          if (bad.length) { out.off[x.price + "|" + c.key + "|" + rule] = bad; out.count++; out.list.push(c.label + " at $" + C.dollars(x.price) + (rule === "full" ? ", fuller interest" : "") + ": " + bad.slice(0, 4).join(", ")); }
        });
      });
    });
    return out;
  };

  // ---------------------------------------------------------------- the option on screen
  function buyerOf(pf) { return (pf.sale_costs || []).filter(function (c) { return c.key === "buyer_commission"; })[0] || null; }
  function startsAt(pf) { var b = buyerOf(pf); return { price: pf.opens_on, hard: pf.model.totals.hard, months: 0, buyer: b ? b.pct : 0, rate: pf.settings.loan_rate === undefined || pf.settings.loan_rate === null ? pf.model.loan.rate : pf.settings.loan_rate }; }
  /** An option keeps only what the owner changed, so the rest moves with the next refresh. The published numbers are the option with nothing changed. */
  function optionOf(ctx) { return V.options(ctx, { name: ctx.data.proforma.option_name || "Current plan", inputs: {} }); }
  function priceNow(ctx) { var v = optionOf(ctx).now.inputs.price; return typeof v === "number" ? v : ctx.data.proforma.opens_on; }
  function setPrice(ctx, cents) { var O = optionOf(ctx), t = Object.assign({}, O.now.inputs); if (cents === ctx.data.proforma.opens_on) delete t.price; else t.price = cents; O.write(t); }

  /** Every case at a set of inputs, under both interest rules: rows[case][rule] is a result or { missing }. */
  function runAll(ctx, t) {
    var pf = ctx.data.proforma, model = pf.model, cfg = pf.rules, st = ctx.state, start = startsAt(pf);
    var key = [t.price, t.hard, t.months, t.buyer, t.rate].join("|");
    st.pfCache = st.pfCache || {};
    if (st.pfCache[key]) return st.pfCache[key];
    var plain = t.hard === start.hard && t.months === 0 && t.buyer === start.buyer && t.rate === start.rate, isList = plain && !!pf.cases[String(t.price)], rows = {};
    cfg.cases.forEach(function (c) {
      rows[c.key] = {};
      ["excel", "full"].forEach(function (rule) {
        if (isList && ctx.engine.off[t.price + "|" + c.key + "|" + rule]) { rows[c.key][rule] = { missing: "the page's own arithmetic and the published numbers disagree here, so it is not shown" }; return; }
        var r, w = P.typedCase(model, pf.settings, { price: t.price / 100, hard: t.hard, months: t.months, buyer: t.buyer, rate: t.rate }, c, pf.sale_costs);
        try { r = P.results(model, w.settings, w.kase, rule, cfg); } catch (e) { if (!e.caseError) throw e; rows[c.key][rule] = { missing: e.message }; return; }
        if (isList) {                                        // at a list price the money shown is the builder's published figure
          var pub = pf.cases[String(t.price)][c.key][rule];
          if (pub.missing) { rows[c.key][rule] = { missing: pub.missing }; return; }
          Object.keys(pub).forEach(function (k) {
            if (pub[k] !== null && typeof pub[k] === "object") Object.keys(pub[k]).forEach(function (j) { r[k][j] = pub[k][j]; });
            else r[k] = pub[k];
          });
        }
        rows[c.key][rule] = r;
      });
    });
    st.pfCache[key] = { rows: rows, isList: isList, plain: plain };
    return st.pfCache[key];
  }
  /** The whole dollars shown for a case's profit split, so the parts add up to the total as shown (rounding rule). Values in cents. */
  function wholeParts(r) {
    var w = U.wholeCents, total = w(r.at_cost.profit), before = w(r.at_cost.owner_profit + r.owner_alone), alone = w(r.owner_alone), land = w(r.at_cost.profit - r.at_market.profit);
    return { profit: { at_cost: total, at_market: total - land }, owner: { at_cost: before - alone, at_market: before - alone - land }, partner: total - before, alone: alone };
  }
  T.saleModel = function (ctx) {
    var pf = ctx.data.proforma, t = Object.assign(startsAt(pf), { price: priceNow(ctx) });
    return { typed: t, price: { cents: t.price, typed: t.price !== pf.opens_on }, at: runAll(ctx, t), lead: pf.lead, other: pf.lead === "excel" ? "full" : "excel" };
  };

  // ---------------------------------------------------------------- Overview: the profit, and what the sale leaves at each price
  function neg(v) { return v !== null && v < 0 ? "badt" : null; }
  /** The sale date of the option on screen: the money plan's own, or a number of whole months later. set writes it to the option, so Schedule,
   *  Overview and Pro-forma always run on the same one. later is what the wait costs against the money plan's date, and his profit then. rate is the option's own loan rate where it has one.
   *  after is the days from the newest schedule's finish to the sale, minus when the sale comes first, and fits the months the schedule asks for. */
  T.sale = function (ctx) {
    var D = ctx.data, pf = D.proforma, plan = D.schedule && D.schedule.money_plan;
    if (!pf) return null;
    if (!plan || !plan.sale) plan = { sale: pf.model.dates[pf.model.sale.month] };
    var O = optionOf(ctx), x = O.now.inputs, n = x.months || 0, max = ((pf.rules.boxes || {}).months || { max: 12 }).max, list = [];
    for (var i = 0; i <= max; i++) list.push([String(i), C.usDate(C.addMonths(plan.sale, i))]);
    var out = { months: n, plan: plan.sale, date: C.addMonths(plan.sale, n), listing: plan.listing ? C.addMonths(plan.listing, n) : null, list: list, after: D.schedule && D.schedule.newest ? Math.round((Date.parse(C.addMonths(plan.sale, n)) - Date.parse(D.schedule.newest.finish)) / 864e5) : null, fits: fits(ctx), option: O.now.name, tone: V.toneOf(O, O.at), rate: typeof x.rate === "number" && x.rate !== startsAt(pf).rate ? x.rate : null, many: O.list.length > 1, later: null,
      set: function (v) { var q = clone(optionOf(ctx).now.inputs); v = Number(v); if (v) q.months = v; else delete q.months; clearRaw(ctx, "f-months"); O.write(q); } };
    if (n) {
      var then = clone(x), a = work(ctx, x, "base").r, b; delete then.months; b = work(ctx, then, "base").r;
      out.later = a.missing || b.missing ? { why: a.missing || b.missing } : { cost: a.project_cost - b.project_cost, now: wholeParts(a).owner.at_cost };
    }
    return out;
  };
  /** His profit for one case at one price and the option's sale date, with every other input as published, in cents as shown. */
  function mine(ctx, price, kase, view) {
    var pf = ctx.data.proforma, r = atSale(ctx, price, kase);
    return r.missing ? { v: null, why: r.missing } : { v: wholeParts(r).owner[view], real: r[view].owner_profit };
  }
  function atSale(ctx, price, kase) { var n = optionOf(ctx).now.inputs.months, x = { price: price }; if (n) x.months = n; return work(ctx, x, kase).r; }
  function amount(m, kase, view) { return el("span", { class: neg(m.v), "data-sale": kase + "-" + view, title: m.v === null ? m.why : U.exact(m.real), text: m.v === null ? MISS : U.usdPlain(m.v) }); }
  function landAt(pf) { return "land at " + U.usdPlain(pf.land.value); }
  /** The months later that the newest schedule's finish asks for, against the money plan's construction end. */
  function fits(ctx) { var D = ctx.data, pf = D.proforma; return D.schedule && D.schedule.newest ? Math.min(((pf.rules.boxes || {}).months || { max: 12 }).max, P.monthsLater(D.schedule.newest.finish, pf.construction_end)) : 0; }
  /** What the option on screen changes that Overview leaves out: anything but its price, its sale date and the downside's and upside's own numbers. */
  function others(ctx) { return Object.keys(optionOf(ctx).now.inputs).filter(function (k) { return k !== "price" && k !== "per" && k !== "months"; }).length; }
  T.profitKey = function (ctx) {
    var pf = ctx.data.proforma, price = T.saleModel(ctx).price, when = T.sale(ctx);
    return U.key({ id: "profit", lead: true, label: "Your profit at " + U.usdPlain(price.cents), tag: U.tagFor("profit"), value: amount(mine(ctx, price.cents, "base", "at_cost"), "base", "at_cost"),
      second: el("span", { class: "d" }, amount(mine(ctx, price.cents, "downside", "at_cost"), "downside", "at_cost")),
      sub: [others(ctx) ? el("b", { class: "warnt", id: "profit-only" }, "Only the price and sale date of ", V.dot(when.tone), when.option + ". ") : when.many ? el("span", { class: "onoption" }, V.dot(when.tone), when.option + ". ") : null, when.months ? el("b", { id: "profit-when", text: "Base sold " + C.usDate(when.date) + ", downside " + C.usDate(C.addMonths(when.plan, when.months + published(ctx).d_months)) + ". " }) : "Base, then downside. ", "With " + landAt(pf) + ": ", amount(mine(ctx, price.cents, "base", "at_market"), "base", "at_market"), " and ", amount(mine(ctx, price.cents, "downside", "at_market"), "downside", "at_market")] });
  };
  T.saleCard = function (ctx) {
    var pf = ctx.data.proforma, price = T.saleModel(ctx).price, now = atSale(ctx, price.cents, "base"), when = T.sale(ctx);
    var list = pf.prices.filter(function (x) { return x.list || x.price === price.cents; }).slice();
    if (!list.some(function (x) { return x.price === price.cents; })) list.push({ price: price.cents, label: "Your price" });
    list.sort(function (a, b) { return a.price - b.price; });
    var small = others(ctx);
    return U.box("sale", { title: "What the sale leaves you", tag: U.tagFor("profit"), corner: U.tabLink("Change the price", "proforma") },
      U.table("tight prices", [th("Sale price", false, null, "signed"), th("Base", true, null, "signed"), th("Downside", true, "Price 10% lower, hard cost 10% higher, sale 3 months later.", "signed"), th("Base, " + landAt(pf), true, null, "signed")], list.map(function (x) {
        return U.row("click" + (x.price === price.cents ? " on" : ""), function () { setPrice(ctx, x.price); ctx.render(); }, el("td", { "data-v": x.price, "data-price": x.price, title: x.label }, usd(x.price)),
          [["base", "at_cost"], ["downside", "at_cost"], ["base", "at_market"]].map(function (k) { var m = mine(ctx, x.price, k[0], k[1]); return U.num(m.v, { cls: neg(m.v) || "", why: m.why }); }));
      }), "ov-prices", false, { asIs: true }),
      now.missing ? null : el("p", { class: "sm mut", id: "ov-even" }, when ? "Sale date " + C.usDate(when.date) : null, when && when.after < 0 ? el("b", { class: "badt", id: "ov-early", text: ", " + U.days(-when.after, "day", "days") + " before the finish" }) : null, when ? ". " : null, "Break-even in the base case is ", usd(now.at_cost.break_even), " with land at your cost."),
      small ? el("p", { class: "note warn", id: "ov-whatif", text: "The option on Pro-forma has other changes. This table uses only its price and sale date." }) : null);
  };

  // ---------------------------------------------------------------- the pro-forma: every input of the option, filled out
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function clean(v) { return +v.toFixed(6); }
  /** The published value of every input the owner can change. Dollars and shares. */
  function published(ctx) {
    var D = ctx.data, pf = D.proforma, s = startsAt(pf), cfg = pf.rules, down = cfg.cases.filter(function (c) { return c.key === "downside"; })[0], up = cfg.upside || { price_change: 0.1, hard_change: -0.1, months: 0 };
    var out = { price: pf.opens_on, months: 0, rate: s.rate, land: pf.land.value / 100, staging: pf.staging.pick === "llc" ? pf.staging.amount / 100 : 0, d_price: down.price_change, d_hard: down.hard_change, d_months: down.months, u_price: up.price_change, u_hard: up.hard_change, u_months: up.months };
    (pf.sale_costs || []).forEach(function (c) { out["pct_" + c.key] = c.pct; });
    return out;
  }
  /** The budget's rows as cost lines: the contract by division, every other row as it is. Whole cents. */
  function costLines(ctx) {
    if (ctx.state.pfLines) return ctx.state.pfLines;
    var tree = L.budgetTree(ctx.data), out = [];
    (tree.kids || []).forEach(function (g) {
      var key = g.key.replace(/^g:/, "");
      (g.kids || []).forEach(function (r) {
        var split = (r.kids || []).filter(function (k) { return k.kind === "division"; });
        (split.length > 1 ? split : [r]).forEach(function (n) { out.push({ id: n.key.replace(/[^A-Za-z0-9]+/g, "-"), g: g.group || key, name: n.label, v: n.e, paid: n.p, at: monthsAt(ctx, g.group || key, r) }); });
      });
    });
    ctx.state.pfLines = out;
    return out;
  }
  /** The months a line's cost sits in, first and last. */
  function monthsAt(ctx, group, r) {
    var model = ctx.data.proforma.model, m = model.months, own = { predev: [0, m.construction_start - 1], hard: [m.construction_start, m.construction_end], soft: [m.construction_start, m.construction_end] }[group];
    return own ? P.monthsOf(model, group, r.row ? r.row.budget : r.b) || own : null;
  }
  /** What an option expects each line to cost, in dollars, never under what is paid on it. raised: the lines held at paid, with what the option says. */
  function expected(ctx, x) {
    var eac = {}, raised = {}, saved = x.eac || {};
    costLines(ctx).forEach(function (l) { var v = saved[l.id]; if (v === undefined) return; if (v * 100 < l.paid - 0.5) { raised[l.id] = v; v = l.paid / 100; } eac[l.id] = v; });
    return { eac: eac, raised: raised };
  }
  /** One option worked out for one case. Plain numbers at any price are the same run the builder publishes, and show the published figures at a listed price. */
  function work(ctx, x, which, rule) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, pub = published(ctx), t = Object.assign({}, pub, x), lines = costLines(ctx), e = expected(ctx, x), eac = e.eac, adds = { hard: 0, soft: 0, other: 0, lines: [] }, base = 0, now = 0;
    var shock = which === "base" ? {} : { price: t[which[0] + "_price"], hard: t[which[0] + "_hard"], months: t[which[0] + "_months"] }, r;
    lines.forEach(function (l) { if (eac[l.id] === undefined) return; var v = eac[l.id] - l.v / 100, own = l.g === "hard" || l.g === "soft"; adds[own ? l.g : "other"] += v; if (own) adds.lines.push({ g: l.g, v: v, first: l.at[0], last: l.at[1] }); });
    (pf.sale_costs || []).forEach(function (c) { base += c.pct; now += t["pct_" + c.key]; });
    var same = Object.keys(x).every(function (k) { return k === "price" || k === "per" || k.slice(0, 2) === "d_" || k.slice(0, 2) === "u_" || (k === "eac" && !Object.keys(eac).length); });
    var plain = same && which !== "upside" && (which === "base" || (t.d_price === pub.d_price && t.d_hard === pub.d_hard && t.d_months === pub.d_months));
    if (plain) r = runAll(ctx, Object.assign(startsAt(pf), { price: t.price })).rows[which][rule || pf.lead];
    else {
      var pct = Math.abs(now - base) < 1e-12 ? pf.settings.cost_of_sale_pct : pf.settings.cost_of_sale_pct - base + now;
      var w = P.optionCase(pf.model, pf.settings, { price: t.price / 100, rate: t.rate, sale_pct: pct, staging: pf.staging.pick === "llc" ? t.staging : pf.settings.fixed_cost_of_sale, land: t.land, months: t.months, adds: adds }, shock);
      try { r = P.results(w.model, w.settings, w.kase, rule || pf.lead, cfg); } catch (e) { if (!e.caseError) throw e; r = { missing: e.message }; }
    }
    return { r: r, t: t, eac: eac, raised: e.raised, adds: adds, pct: now, shock: shock };
  }

  // ---------------------------------------------------------------- results and financing as rows, in dollars
  function money(v) { return U.usdPlain(Math.round(v) * 100); }
  function rows(ctx, W, view, short, many) {
    var D = ctx.data, pf = D.proforma, r = W.r, t = W.t, x = r[view], w = wholeParts(r), E = D.insight && D.insight.equity, gross = U.wholeCents(r.sale_price), profit = w.profit[view], owner = w.owner[view], land = view === "at_market" ? U.wholeCents(Math.round(t.land * 100)) : 0;
    var cost = U.wholeCents(r.project_cost), sale = gross - cost - land - profit, sf = sizeOf(ctx);
    function m(key, label, cents, real, more) { return Object.assign({ key: key, label: label, kind: "money", v: cents / 100, real: (real === undefined ? cents : real) / 100 }, more || {}); }
    return [
      m("gross", "Gross sales", gross, r.sale_price), m("sale_costs", "Sale costs", -sale, -(r.sale_price - r.project_cost - r.at_cost.profit), { cost: true }), m("total", "Total project cost", -cost, -r.project_cost, { cost: true }), land ? m("land", "Land value", -land, undefined, { cost: true }) : null,
      m("project", "Project profit", profit, x.profit, { strong: true }), { key: "margin", label: "Margin on cost", kind: "percent", v: x.margin },
      short ? null : { key: "on_sales", label: "Margin on sales", kind: "percent", v: x.profit / r.sale_price },
      m("partner", ctx.N.partner + "'s share", w.partner, r.partner_profit), r.owner_alone ? m("alone", "Yours alone", -w.alone, -r.owner_alone, { cost: true }) : null,
      m("profit", "Your profit", owner, x.owner_profit, { strong: true }), view === "at_cost" ? m("profit_land", "Your profit, land at " + (many ? "its value" : money(t.land)), owner - U.wholeCents(Math.round(t.land * 100)), x.owner_profit - t.land * 100) : null,
      { key: "irr", label: "Your IRR", kind: "irr", v: x.owner_return, strong: true }, { key: "multiple", label: "Equity multiple", kind: "times", v: x.owner_return.multiple },
      E ? m("equity", "Equity required", U.wholeCents(E.left_in + r.calls_owner + r.closing_owner), E.left_in + r.calls_owner + r.closing_owner) : null,
      short ? null : m("npv", "NPV at " + C.percent(pf.model.discount.owner, 0), U.wholeCents(x.owner_value_today), x.owner_value_today),
      short ? null : { key: "unlevered_irr", label: "Project IRR, unlevered", kind: "irr", v: x.project_return },
      m("even", "Break-even price", U.wholeCents(x.break_even), x.break_even, { title: sf ? "$" + (x.break_even / 100 / sf).toFixed(2) + " per SF." : null })
    ].filter(Boolean);
  }
  /** The four cost groups in whole dollars that add up to the total cost. */
  function groupRows(ctx, W) {
    var pf = ctx.data.proforma, eac = W.eac, sums = { predev: 0, hard: 0, soft: W.t.months * pf.model.holding_month * 100 };
    costLines(ctx).forEach(function (l) { if (sums[l.g] !== undefined) sums[l.g] += eac[l.id] === undefined ? l.v : eac[l.id] * 100; });
    var cents = [sums.predev, sums.hard, sums.soft, W.r.interest + Math.round(pf.model.loan.fee * 100)], part = L.parts(cents, L.whole(W.r.project_cost));
    return [["predev", "Pre-development"], ["hard", "Hard costs"], ["soft", "Soft costs"], ["financing", "Financing"]].map(function (g, i) { return { key: "g_" + g[0], label: g[1], kind: "money", v: part[i], real: cents[i] / 100 }; });
  }
  function financeRows(ctx, W) {
    var D = ctx.data, pf = D.proforma, r = W.r, t = W.t, loan = pf.model.loan, I = D.insight || {}, B = I.bank || {}, E = I.equity, amount = loan.amount * 100, fee = Math.round(loan.fee * 100), over = r.interest - pf.interest_reserve, fin = L.parts([fee, r.interest], groupRows(ctx, W)[3].v);
    function m(key, label, cents, more) { return Object.assign({ key: key, label: label, kind: "money", v: U.wholeCents(cents) / 100, real: cents / 100 }, more || {}); }
    function month(i) { return C.monthName(pf.model.dates[i]); }
    return [
      m("loan", "Loan amount", amount, { strong: true }), m("drawn", "Drawn to date", D.loan.balance), m("left", "Left to draw", D.loan.left_to_draw),
      B.finished_value ? { key: "ltv", label: "Loan to value", sub: "appraised at " + U.usdPlain(B.finished_value), kind: "percent", v: amount / B.finished_value, title: B.finished_value_source || null } : null,
      { key: "ltp", label: "Loan to sale price", kind: "percent", v: amount / r.sale_price }, D.loan.bank_budget ? { key: "ltc", label: "Loan to cost", sub: "bank budget, land included", kind: "percent", v: amount / D.loan.bank_budget } : null,
      { key: "rate", label: "Interest rate", kind: "percent", v: t.rate, digits: 2 }, { key: "interest", label: "Interest", kind: "money", v: fin[1], real: r.interest / 100 },
      m("reserve", "Interest reserve", pf.interest_reserve, { sub: U.usdPlain(Math.abs(U.wholeCents(over))) + (over > 0 ? " short" : " left") }), { key: "fee", label: "Loan fees", kind: "money", v: fin[0], real: fee / 100 }, { key: "fin", label: "Total financing cost", kind: "money", v: fin[0] + fin[1], real: (fee + r.interest) / 100, strong: true },
      E ? m("left_in", "Equity in at loan closing", E.left_in, { sub: "land at cost" }) : null,
      m("calls", "Cash calls before the sale", r.calls, { strong: true, sub: r.calls ? "you " + U.usdPlain(U.wholeCents(r.calls_owner)) : null }),
      { key: "first_call", label: "First cash call", kind: "text", v: r.first_call_month === null || r.first_call_month === undefined ? "none" : month(r.first_call_month) },
      m("closing", "Cash needed at closing", r.closing), { key: "paid", label: "Loan paid off", kind: "text", v: month(r.sale_month) }
    ].filter(Boolean);
  }
  function sizeOf(ctx) { var I = ctx.data.insight; return I && I.house && I.house.finished_sf || 0; }

  // ---------------------------------------------------------------- the inputs
  function inputs(ctx, O, W, live) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, B = cfg.boxes || { months: { min: 0, max: 12 }, rate: { min: 0, max: 0.25, least: 0.01 } }, model = pf.model, x = O.now.inputs, pub = published(ctx), t = W.t, r = W.r, ok = !r.missing, sf = sizeOf(ctx), house = D.insight && D.insight.house, comps = pf.comps, per = x.per || {};
    var lines = costLines(ctx), eac = W.eac, dates = model.dates, fee = Math.round(model.loan.fee * 100), price = t.price / 100;
    function put(change) { var q = clone(optionOf(ctx).now.inputs); change(q); O.write(q); }
    function setKey(key, v) { put(function (q) { if (v === "" || Math.abs(v - pub[key]) < 1e-9) delete q[key]; else q[key] = v; }); }
    function setPer(id, basis) { ["", "-x"].forEach(function () { if (ctx.state.raw) { delete ctx.state.raw[id]; delete ctx.state.bad[id]; } }); put(function (q) { q.per = Object.assign({}, q.per); if (basis === "total") delete q.per[id]; else q.per[id] = basis; if (!Object.keys(q.per).length) delete q.per; }); ctx.render(); }
    function range(low, high, show, least) { return function (v) { if (v === "") return null; if (v < low - 1e-9 || v > high + 1e-9) return "From " + show(low) + " to " + show(high) + "."; return least ? C.typedAsShare(v, least) : null; }; }
    function pct(v) { return +(v * 100).toFixed(3) + "%"; }
    function mon(i) { return C.monthName(dates[i]).replace(/^(\w{3})\w* /, "$1 "); }
    /** Money typed in total or per square foot. get and set are in dollars. */
    function amount(id, v, set, low, high) { var sfOn = per[id] === "sf" && sf; return { id: id, kind: "money", v: sfOn ? +(v / sf).toFixed(2) : +v.toFixed(2), per: sfOn ? "sf" : "total", pers: sf ? ["total", "sf"] : ["total"], setPer: function (k) { setPer(id, k); },
      wrong: function (n) { if (n === "") return null; n = sfOn ? n * sf : n; return n < low - 0.005 ? low > 0 ? U.usdPlain(Math.round(low * 100)) + " is already paid." : "Zero or more." : n > high ? "Too large." : null; }, set: function (n) { set(n === "" ? "" : sfOn ? Math.round(n * sf * 100) / 100 : n); } }; }
    /* the whole dollars of every group and line add up to the total cost as shown */
    var after = Math.round(t.months * model.holding_month * 100), groups = { predev: [], hard: [], soft: [] }, typed = {};
    lines.forEach(function (l) { if (!groups[l.g]) return; typed[l.id] = eac[l.id] === undefined ? l.v : Math.round(eac[l.id] * 100); groups[l.g].push(l); });
    var cents = ["predev", "hard", "soft"].map(function (g) { return groups[g].reduce(function (a, l) { return a + typed[l.id]; }, g === "soft" ? after : 0); }).concat([ok ? r.interest + fee : fee]);
    var total = ok ? r.project_cost : cents.reduce(function (a, b) { return a + b; }, 0), whole = L.parts(cents, L.whole(total));
    function group(key, label, i) {
      var held = key === "soft" && after ? [after] : [], part = L.parts(groups[key].map(function (l) { return typed[l.id]; }).concat(held), whole[i]), months = [model.months.construction_end + 1, model.sale.month + t.months];
      return { key: key, label: label, cost: true, whole: whole[i], total: cents[i] / 100, share: cents[i] / total, lines: groups[key].map(function (l, k) {
        var span = l.at;
        return Object.assign(amount("l-" + l.id, typed[l.id] / 100, function (v) { put(function (q) { q.eac = Object.assign({}, q.eac); if (v === "" || Math.abs(v * 100 - l.v) < 0.5) delete q.eac[l.id]; else q.eac[l.id] = v; if (!Object.keys(q.eac).length) delete q.eac; }); }, l.paid / 100, 1e8), {
          name: l.name, label: l.name, tag: W.raised[l.id] !== undefined ? el("span", { class: "nmark on warn", title: "This option had " + U.usdPlain(Math.round(W.raised[l.id] * 100)) + ". " + U.usdPlain(l.paid) + " is already paid.", text: "at paid" }) : eac[l.id] !== undefined ? el("span", { class: "nmark on", title: "Expected cost " + U.exact(l.v) + ".", text: "edited" }) : null, whole: part[k], total: typed[l.id] / 100, start: mon(span[0]), end: mon(span[1]), curve: key === "hard" ? "s" : "line", at: span, bar: true });
      }).concat(held.map(function () { return { id: "l-held", name: "Holding, added months", total: after / 100, whole: part[part.length - 1], start: mon(model.sale.month + 1), end: mon(months[1]), at: [model.sale.month + 1, months[1]], bar: true }; })) };
    }
    function share(key, label, note, est) { return { id: "l-" + key, name: label, label: label, kind: "percent", v: t[key], per: "pct", pers: ["pct"], perText: "% of sale price", note: note ? (est ? "Estimate. " : "Agreed. ") + note : null, whole: Math.round(price * t[key]), total: price * t[key], share: false,
      wrong: range(0, 0.1, pct, 0.001), set: function (v) { setKey(key, v); }, start: mon(r.sale_month || model.sale.month), end: mon(r.sale_month || model.sale.month), curveText: "At closing", at: [r.sale_month || model.sale.month, r.sale_month || model.sale.month], bar: true }; }
    var sale = (pf.sale_costs || []).map(function (c) { return share("pct_" + c.key, c.label, c.note, c.est); }), listing = model.months.listing + t.months;
    if (pf.staging.pick === "llc") sale.push(Object.assign(amount("l-staging", t.staging, function (v) { setKey("staging", v); }, 0, 1e6), { name: "Staging", label: "Staging", note: pf.staging.placeholder ? "Estimate. " + pf.staging.note : pf.staging.note, whole: Math.round(t.staging), total: t.staging, share: false, start: mon(listing), end: mon(listing), curveText: "At listing", at: [listing, listing], bar: true }));
    /* sale costs take the odd dollar of rounding, here and in Returns, so gross sales less both costs is the profit shown */
    var saleTotal = sale.reduce(function (a, l) { return a + l.total; }, 0), saleWhole = ok ? (U.wholeCents(r.sale_price) - U.wholeCents(r.project_cost) - wholeParts(r).profit.at_cost) / 100 : Math.round(saleTotal), saleParts = L.parts(sale.map(function (l) { return Math.round(l.total * 100); }), saleWhole); sale.forEach(function (l, i) { l.whole = saleParts[i]; });
    var priceField = Object.assign(amount("f-price", price, function (v) { setKey("price", v === "" ? "" : Math.round(v * 100)); }, cfg.price_box.min, cfg.price_box.max), { label: "Sale price",
      says: [sf ? per["f-price"] === "sf" ? money(price) : "$" + (price / sf).toFixed(2) + "/SF" : null, comps ? (sf ? ". " : "") + "Comps $" + C.compact(comps.low, 2) + " to $" + C.compact(comps.high, 2) : null] });
    priceField.wrong = function (v) { if (v === "") return null; var n = priceField.per === "sf" ? v * sf : v; return n < cfg.price_box.min || n > cfg.price_box.max ? "From " + money(cfg.price_box.min) + " to " + money(cfg.price_box.max) + "." : null; };
    var late = fits(ctx);
    var fin = ok ? L.parts([fee, r.interest], whole[3]) : [L.whole(fee), 0], lastMonth = r.sale_month || model.sale.month + t.months;
    var when = T.sale(ctx);
    var out = [
      { key: "product", label: "Product", open: true, says: house ? C.plural(house.units, "unit", "units") + ", " + C.dollars(sf * 100) + " SF" : "", fields: [] },
      { key: "revenue", label: "Revenue", open: true, says: money(price) + " gross", fields: [priceField] },
      { key: "land", label: "Land", says: money(t.land) + " value, not in cost", fields: [Object.assign(amount("f-land", t.land, function (v) { setKey("land", v); }, 0, 1e8), { label: "Land value", note: pf.land.note })] },
      group("predev", "Pre-development", 0), group("hard", "Hard costs", 1), group("soft", "Soft costs", 2),
      { key: "financing", label: "Financing", cost: true, whole: ok ? whole[3] : null, total: cents[3] / 100, share: cents[3] / total, fields: [{ id: "f-rate", label: "Interest rate", kind: "percent", v: t.rate, unit: "a year", note: pf.rate_placeholder ? "Placeholder. " + (pf.rate_note || "") : null, wrong: range(B.rate.min, B.rate.max, pct, B.rate.least), set: function (v) { setKey("rate", v); } }],
        lines: [{ id: "l-fee", name: "Loan fees", total: fee / 100, whole: fin[0], start: mon(model.loan.start_month), end: mon(model.loan.start_month), at: [model.loan.start_month, model.loan.start_month], curveText: "At loan closing", bar: true }, { id: "l-interest", name: "Interest", total: ok ? r.interest / 100 : 0, whole: ok ? fin[1] : null, start: mon(model.loan.start_month), end: mon(lastMonth), at: [model.loan.start_month, lastMonth], curveText: "On the balance", bar: true }] },
      { sum: true, key: "cost", label: "Total project cost", whole: ok ? L.whole(total) : null, total: total / 100, share: 1 },
      { key: "sale", label: "Sale costs", cost: true, whole: saleWhole, total: saleTotal, lines: sale },
      { key: "timing", label: "Timing", open: true, says: "closing " + mon(lastMonth), fields: [{ id: "f-months", label: "Sale date", pick: when.list, v: String(t.months), unit: t.months ? "+" + U.days(t.months, "month", "months") : "", set: function (v) { setKey("months", Number(v)); },
        says: late > 0 && late !== t.months ? [U.button("Use the schedule, +" + late, function () { clearRaw(ctx, "f-months"); setKey("months", late); ctx.render(); }, "link", "The newest schedule finishes " + U.days(late, "month", "months") + " after the money plan's construction end.")] : "Listing moves with it" }] }
    ];
    if (!sf) out.shift(); else out[0].fields = null;
    return V.inputs(ctx, { sf: sf, cost: total / 100, live: live, timing: { last: lastMonth }, groups: out });
  }
  function clearRaw(ctx, id) { if (ctx.state.raw) { delete ctx.state.raw[id]; delete ctx.state.bad[id]; } }

  // ---------------------------------------------------------------- cash by month
  function cash(ctx, W) {
    var pf = ctx.data.proforma, r = W.r, raw = r.raw, n = r.sale_month + 1, by = raw.by, f = raw.flows, out = [], cost = [], model = pf.model;
    function cut(a) { return a.slice(0, n); }
    function add(key, label, list, more) { out.push(Object.assign({ key: key, label: label, by: list }, more || {})); return list; }
    function plus(lists) { return lists[0].map(function (v, i) { return lists.reduce(function (a, l) { return a + l[i]; }, 0); }); }
    function one(at, v) { return cut(model.dates.map(function (d, i) { return i === at ? v : 0; })); }
    /* the rows come to the groups of the inputs table. What a group is expected to cost over the plan lands in the current month, as the run has it */
    var whole = groupRows(ctx, W), now = pf.settings.now_month, start = model.loan.start_month;
    ["before", "hard", "soft"].forEach(function (k, i) {
      var list = cut(by[k]), gap = whole[i].real - list.reduce(function (a, b) { return a + b; }, 0);
      list[now] += gap; cost.push(add(k, whole[i].label, V.wholeBy(list, whole[i].v)));
    });
    var fees = L.parts([Math.round(model.loan.fee * 100), r.interest], whole[3].v);
    cost.push(add("fee", "Loan fees", one(start, fees[0]))); cost.push(add("interest", "Interest", V.wholeBy(cut(f.interest), fees[1])));
    var total = add("total", "Total project cost", plus(cost), { strong: true }), need = total;
    if (by.staging.some(Boolean)) need = plus([total, add("staging", "Staging, paid at listing", V.wholeBy(cut(by.staging)))]);
    out.push({ head: "Funded by" });
    var draw = V.wholeBy(cut(f.draws)), call = V.wholeBy(cut(f.calls)), back = one(start, Math.round(model.loan.cash_out)), mine = need.map(function (v, i) { return i < start ? v : 0; });
    V.fund(plus([need, back]), [mine, draw, call]);
    add("draw", "Loan draws", draw); add("call", "Cash calls", call); add("equity", "Your cash before the loan", mine);
    if (model.loan.cash_out) add("back", "Returned to you at loan closing", back.map(function (v) { return -v; }));
    out.push({ head: "Sale" });
    var net = one(r.sale_month, Math.round(raw.net_proceeds)), owed = draw.reduce(function (a, b) { return a + b; }, 0), paid = one(r.sale_month, -Math.min(owed, Math.round(raw.net_proceeds + raw.closing)));
    add("net", "Net sales, before staging", net); add("repaid", "Loan repaid", paid); if (raw.closing > 0.5) add("closing", "Cash to pay off the loan", one(r.sale_month, Math.round(raw.closing)));
    add("dist", "Distributions", plus([net, paid]).map(function (v, i) { return v + (raw.closing > 0.5 && i === r.sale_month ? Math.round(raw.closing) : 0); }), { strong: true });
    var bal = 0; add("balance", "Loan balance", draw.map(function (v, i) { bal += v; return i === r.sale_month ? 0 : bal; }), { kind: "end" });
    add("you", "Your cash flow", V.wholeBy(cut(f.owner)), { strong: true });
    return V.cash(ctx, { says: "Timing is the money plan's, also for months already paid.", months: cut(model.dates).map(function (d) { return C.monthName(d).slice(0, 3) + " " + d.slice(2, 4); }), rows: out });
  }

  /** The workbook works interest by a shortcut. Its rule leads; worked on the loan's balance it is this, for the option on screen,
   *  wherever the two differ by more than the rules file's dollar or tenth of a point. */
  function interestTable(ctx) {
    var pf = ctx.data.proforma, x = optionOf(ctx).now.inputs, lim = pf.rules.show_both_when, out = [];
    ["base", "downside", "upside"].forEach(function (c) {
      var a = work(ctx, x, c, "excel").r, b = work(ctx, x, c, "full").r, i, j;
      if (a.missing || b.missing) return;
      [["interest", "Interest, " + c, a.interest, b.interest], ["profit", "Your profit, " + c, a.at_cost.owner_profit, b.at_cost.owner_profit]].forEach(function (r) { if (Math.abs(r[2] - r[3]) > lim.dollars * 100) out.push([c + "-" + r[0]].concat(r.slice(1))); });
      i = a.at_cost.owner_return; j = b.at_cost.owner_return;
      if (i.state === "rate" && j.state === "rate" && Math.abs(i.rate - j.rate) > lim.points) out.push([c + "-irr", "Your IRR, " + c, i.rate, j.rate, true]);
    });
    return out.length ? el("table", { class: "res", id: "interest-table" }, el("thead", null, el("tr", null, th(""), th("Workbook's rule", true), th("On the balance", true))), el("tbody", null, out.map(function (r) {
      return el("tr", { "data-row": r[0] }, el("td", { text: r[1] }), [r[2], r[3]].map(function (v) { return el("td", { class: "num", title: r[4] ? null : U.exact(v), text: r[4] ? C.percent(v, 1) : U.usdPlain(v) }); }));
    }))) : null;
  }

  /** What the app adds to the workbook, and the rerun of the workbook's own numbers. */
  function tieFold(ctx) {
    var pf = ctx.data.proforma;
    return U.fold("tie", "Tie to " + ctx.N.workbook, function () {
      return [el("table", { class: "res", id: "tie-table" }, el("thead", null, el("tr", null, th(""), th("App", true), th("Workbook", true))), el("tbody", null, pf.differences.map(function (d) {
        return el("tr", null, el("td", { text: d.what }), [d.app, d.workbook].map(function (v) { return el("td", { class: "num", text: d.kind === "money" ? U.usdPlain(v) : C.percent(v, 2) }); }));
      }))), el("p", { class: "sm mut", text: pf.tie.ok ? C.plural(pf.tie.compared, "figure", "figures") + " rerun from the workbook, all equal to the cent." : "NOT equal on " + pf.tie.off.join(", ") + "." }), interestTable(ctx)];
    }, "card");
  }

  /** His profit at the build before, beside today's, where the option changes nothing but the price. */
  function lastTime(ctx, x, W, view) {
    var p = ctx.data.previous, was = p && p.headline.sale && ((p.headline.sale[String(W.t.price)] || {}).base || {})[view];
    if (was === undefined || was === null || Object.keys(x).some(function (k) { return k !== "price" && k !== "per"; }) || U.wholeCents(was) === wholeParts(W.r).owner[view]) return null;
    return "was " + U.usdPlain(U.wholeCents(was)) + " on " + C.usDate(p.as_of);
  }

  // ---------------------------------------------------------------- the tab
  T.proforma = function (ctx) {
    var pf = ctx.data.proforma, cfg = pf.rules, ret = { "return": cfg.return }, O = optionOf(ctx), bar = V.optionBar(ctx, O), st = ctx.state, view = st.land || "at_cost", sf = sizeOf(ctx);
    if (st.view === "compare" && O.list.length > 1) return [bar, V.compare(ctx, O, O.list.map(function (o) {
      var w = work(ctx, o.inputs, "base");
      if (w.r.missing) return { name: o.name, tone: V.toneOf(O, o.name), problem: w.r.missing };
      return { name: o.name, tone: V.toneOf(O, o.name), rows: [{ key: "price", label: "Sale price", kind: "money", v: w.t.price / 100 }, { key: "price_sf", label: "Sale price per SF", kind: "sf", v: sf ? w.t.price / 100 / sf : null }, { key: "close", label: "Closing", kind: "text", v: C.monthName(pf.model.dates[w.r.sale_month]) }, { key: "rate", label: "Interest rate", kind: "percent", v: w.t.rate, digits: 2 }, { head: "Cost" }].concat(groupRows(ctx, w), [{ head: "Returns, land at cost" }], rows(ctx, w, "at_cost", true, true).filter(function (x) { return x.key !== "gross"; })) };
    }), ret)];
    var W = work(ctx, O.now.inputs, "base");
    if (W.r.missing) return [bar, V.page(inputs(ctx, O, W), V.card("plan_results", "Returns", null, el("p", { class: "note bad", id: "no-result", text: "No result: " + W.r.missing + "." })), null)];
    var base = rows(ctx, W, view), last = lastTime(ctx, O.now.inputs, W, view), steps = (window.BudgetPlan || {}).RULES.grid, hard = groupRows(ctx, W)[1].real, pub = published(ctx), left = inputs(ctx, O, W, V.live(base, ret));
    if (last) base.filter(function (x) { return x.key === "profit"; })[0].sub = last;
    var landToggle = U.toggle([["at_cost", "Land at cost"], ["at_market", "Land at " + money(W.t.land)]], view, function (k) { st.land = k; ctx.render(); }, "Land view");
    function scenario(which, label) {
      var w = work(ctx, O.now.inputs, which), p = which[0] + "_", max = (cfg.boxes || { months: { max: 12 } }).months.max;
      function f(key, text, kind, low, high) { return { id: "f-" + p + key, label: text, kind: kind, v: W.t[p + key], wrong: function (v) { if (v === "") return "Needs a number."; if (v < low || v > high) return kind === "percent" ? "From " + low * 100 + "% to " + high * 100 + "%." : "From " + low + " to " + high + "."; return kind === "percent" ? C.typedAsShare(v, 0.005) || V.wrongWay(which, key, v) : Math.floor(v) !== v ? "Whole months only." : null; },
        set: function (v) { var q = clone(optionOf(ctx).now.inputs); if (v === pub[p + key]) delete q[p + key]; else q[p + key] = v; O.write(q); } }; }
      return V.scenario(ctx, { which: which, label: label, fields: [f("price", "Sale price", "percent", -0.9, 0.5), f("hard", "Hard cost", "percent", -0.5, 1), f("months", "Months to closing", "number", 0, max)], rows: w.r.missing ? [] : rows(ctx, w, view, true), base: base, cfg: ret, problem: w.r.missing ? "No result: " + w.r.missing + "." : null });
    }
    var cells = steps.map(function (h) { return steps.map(function (s) {
      var q = clone(O.now.inputs); q.u_price = s; q.u_hard = h; q.u_months = 0;
      var w = s === 0 && h === 0 ? W : work(ctx, q, "upside");
      return w.r.missing ? { missing: w.r.missing } : { profit: w.r[view].owner_profit / 100, irr: w.r[view].owner_return };
    }); });
    return [bar, V.page(left, V.card("plan_results", ["Returns", U.tagFor("profit")], landToggle, V.table(ctx, "res-base", base, ret), scenario("downside", "Downside"), scenario("upside", "Upside")),
      [V.card("plan_financing", ["Financing", U.tagFor("profit")], null, V.table(ctx, "res-financing", financeRows(ctx, W), ret)),
        V.grid(ctx, { cells: cells, prices: steps.map(function (s) { return { step: s, text: "$" + C.compact(W.t.price * (1 + s), 2).replace("$", "") }; }), hards: steps.map(function (s) { return { step: s, text: money(hard * (1 + s)) }; }) })],
      [cash(ctx, W), tieFold(ctx)])];
  };
})();
