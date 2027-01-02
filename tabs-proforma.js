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
  /* a price picked from the list is a step of its own: it never joins the step of the price box */
  function setPrice(ctx, cents) { var O = optionOf(ctx), t = Object.assign({}, O.now.inputs); if (cents === ctx.data.proforma.opens_on) delete t.price; else t.price = cents; O.write(t, { what: "Sale price", box: null }); }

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
  /** The fewest months the sale date can move by: back to the month after the money plan's construction end or the month of the numbers, whichever is later, and no further than the rule's own limit. */
  function soonest(pf) { return Math.min(0, Math.max(((pf.rules.boxes || {}).months || { min: 0 }).min, Math.max(pf.model.months.construction_end + 1, pf.settings.now_month) - pf.model.sale.month)); }
  T.sale = function (ctx) {
    var D = ctx.data, pf = D.proforma, plan = D.schedule && D.schedule.money_plan;
    if (!pf) return null;
    if (!plan || !plan.sale) plan = { sale: pf.model.dates[pf.model.sale.month] };
    var O = optionOf(ctx), x = O.now.inputs, n = x.months || 0, box = (pf.rules.boxes || {}).months || { min: 0, max: 12 }, list = [];
    for (var i = soonest(pf); i <= box.max; i++) list.push([String(i), C.usDate(C.addMonths(plan.sale, i))]);
    // a date kept from before that the list no longer offers stays in the box as the date in use
    var kept = [String(n), C.usDate(C.addMonths(plan.sale, n)) + (pf.model.sale.month + n <= pf.model.months.construction_end ? ", too early" : "")];
    if (n < Number(list[0][0])) list.unshift(kept); else if (n > box.max) list.push(kept);
    var out = { months: n, plan: plan.sale, date: C.addMonths(plan.sale, n), listing: plan.listing ? C.addMonths(plan.listing, n) : null, list: list, after: D.schedule && D.schedule.newest ? Math.round((Date.parse(C.addMonths(plan.sale, n)) - Date.parse(D.schedule.newest.finish)) / 864e5) : null, fits: fits(ctx), option: O.now.name, tone: V.toneOf(O, O.at), rate: typeof x.rate === "number" && x.rate !== startsAt(pf).rate ? x.rate : null, many: O.list.length > 1, later: null,
      set: function (v) { var q = clone(optionOf(ctx).now.inputs); v = Number(v); if (v) q.months = v; else delete q.months; clearRaw(ctx, "f-months"); O.write(q, { what: "Sale date", box: null }); } };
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
  /** How many months after the money plan's construction end the newest schedule finishes, with no limit. */
  function fitsReal(ctx) { var D = ctx.data; return D.schedule && D.schedule.newest ? P.monthsLater(D.schedule.newest.finish, D.proforma.construction_end) : 0; }
  /** The words under "Use the schedule": the real count, and where the box stops when it is past its limit. */
  function fitsWords(ctx) { var real = fitsReal(ctx), most = fits(ctx); return "The newest schedule finishes " + U.days(real, "month", "months") + " after the money plan's construction end." + (real > most ? " The sale date goes to " + U.days(most, "month", "months") + " past the money plan, so this sets " + most + "." : ""); }
  T.fitsWords = fitsWords;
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
    var out = { price: pf.opens_on, months: 0, rate: s.rate, land: pf.land.value / 100, staging: pf.staging.pick === "llc" ? pf.staging.amount / 100 : 0, hold_before: 0, d_price: down.price_change, d_hard: down.hard_change, d_months: down.months, u_price: up.price_change, u_hard: up.hard_change, u_months: up.months };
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
        (split.length > 1 ? split : [r]).forEach(function (n) { out.push({ id: n.key.replace(/[^A-Za-z0-9]+/g, "-"), g: g.group || key, name: n.label, v: n.e, paid: n.p, at: monthsAt(ctx, g.group || key, r), node: n, row: split.length > 1 ? null : r.row }); });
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
      var w = P.optionCase(pf.model, t.hold_before ? Object.assign({}, pf.settings, { hold_before: t.hold_before }) : pf.settings, { price: t.price / 100, rate: t.rate, sale_pct: pct, staging: pf.staging.pick === "llc" ? t.staging : pf.settings.fixed_cost_of_sale, land: t.land, months: t.months, adds: adds }, shock);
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
      m("even", "Break-even price", U.wholeCents(x.break_even), x.break_even, { title: sf ? "$" + (x.break_even / 100 / sf).toFixed(2) + " per SF." : null })
    ].filter(Boolean);
  }
  /** Holding after completion for a sale date that is not the money plan's, in cents: a month's amount for each month later, or what the plan
   *  holds for the months after an earlier sale, below zero. */
  function heldAfter(W, model) { return W.t.months < 0 && W.r.raw ? -Math.round(W.r.raw.hold_saved * 100) : Math.round(W.t.months * model.holding_month * 100); }
  /** The four cost groups in whole dollars that add up to the total cost. */
  function groupRows(ctx, W) {
    var pf = ctx.data.proforma, eac = W.eac, sums = { predev: 0, hard: 0, soft: heldAfter(W, pf.model) + (W.r.raw ? Math.round(W.r.raw.hold_before * 100) : 0) };
    costLines(ctx).forEach(function (l) { if (sums[l.g] !== undefined) sums[l.g] += eac[l.id] === undefined ? l.v : eac[l.id] * 100; });
    var cents = [sums.predev, sums.hard, sums.soft, W.r.interest + Math.round(pf.model.loan.fee * 100)], part = L.parts(cents, L.whole(W.r.project_cost));
    return [["predev", "Pre-development"], ["hard", "Hard costs"], ["soft", "Soft costs"], ["financing", "Financing"]].map(function (g, i) { return { key: "g_" + g[0], label: g[1], kind: "money", v: part[i], real: cents[i] / 100 }; });
  }
  /** The cost groups for Compare. Where the numbers name holding rows, Holding costs is a row of its own, in the same whole dollars
   *  as the inputs show: it and Soft costs add to what Soft costs is in the four groups. */
  function compareGroups(ctx, W) {
    var F = figures(ctx, W), label = (ctx.data.proforma.rules.holding || {}).label;
    if (!F.some || !label) return groupRows(ctx, W);
    return [["predev", "Pre-development"], ["hard", "Hard costs"], ["soft", "Soft costs"], ["holding", label], ["financing", "Financing"]].map(function (g) { return { key: "g_" + g[0], label: g[1], kind: "money", v: F.whole[g[0]], real: F.cents[g[0]] / 100 }; });
  }
  /** The project with no loan, land at cost, for Compare. */
  function noLoanRows(W) {
    var x = W.r.at_cost;
    if (!x || !x.project_return) return [];
    return [{ head: "Project, no loan" }, { key: "u-profit", label: "Profit", kind: "money", v: U.wholeCents(x.project_profit) / 100, real: x.project_profit / 100 }, { key: "u-irr", label: "IRR", kind: "irr", v: x.project_return }, { key: "u-multiple", label: "Equity multiple", kind: "times", v: x.project_return.multiple }];
  }
  /** The project paid in cash beside his share with the loan, in the land view on screen. */
  function twoWays(ctx, W, view, id) {
    var x = W.r[view], d = ctx.data.proforma.model.discount, w = wholeParts(W.r);
    return V.twoWays(id, { profit: U.wholeCents(x.project_profit) / 100, irr: x.project_return, multiple: x.project_return.multiple, npv: U.wholeCents(x.project_value_today) / 100, money_in: U.wholeCents(x.project_money_in) / 100, rate: d.project, real: { profit: x.project_profit / 100 } },
      { profit: w.owner[view] / 100, irr: x.owner_return, multiple: x.owner_return.multiple, npv: U.wholeCents(x.owner_value_today) / 100, money_in: U.wholeCents(x.owner_money_in) / 100, rate: d.owner, real: { profit: x.owner_profit / 100 } }, ctx.data.proforma.rules.return,
      "The second column is your share, so the gap is the loan and " + ctx.N.partner + "'s split. " + (view === "at_market" ? "Land is in both at " + money(W.t.land) + " at the start." : "Land is in both at cost."));
  }
  /** Equity payback, as the workbook's block: the sale, the loan, the equity returned, the split, and what he ends with. Whole dollars
   *  that add down the block, and the last row is the profit Returns shows in the same land view. */
  function payback(ctx, W, view, id) {
    var r = W.r, pb = r.raw.payback, w = wholeParts(r), R = Math.round, partner = ctx.N.partner, land = view === "at_market" ? U.wholeCents(R(W.t.land * 100)) / 100 : 0;
    var gross = U.wholeCents(r.sale_price) / 100, listed = R(pb.listed), sale = gross - U.wholeCents(r.project_cost) / 100 - w.profit.at_cost / 100 - listed;
    if (Math.abs(sale - pb.sale_costs) > 1.01) sale = R(pb.sale_costs);
    var net = gross - sale, payoff = R(pb.payoff), needed = pb.closing > 0.005 ? payoff - net : 0, after = net - payoff + needed, returned = Math.min(after, R(pb.returned)), split = after - returned;
    var put = R(pb.put_owner), needMine = R(pb.closing_owner), alone = w.alone / 100, receives = w.owner.at_cost / 100 + alone + put + needMine;
    if (Math.abs(receives - pb.receives_owner) > 2) receives = R(pb.receives_owner);
    var retMine = Math.min(returned, R(pb.returned_owner)), short = R(pb.not_returned);
    function m(key, label, v, more) { return Object.assign({ key: key, label: label, kind: "money", v: v }, more || {}); }
    var rows = [
      m("price", "Sale price", gross), m("sale_costs", "Sale costs at closing", -sale, { cost: true }), m("net", "Net sale proceeds", net, { strong: true }), m("payoff", "Loan payoff", -payoff, { cost: true }),
      needed ? m("needed", "Cash needed at closing", needed, { sub: "you " + money(needMine) }) : null, m("after", "Cash after the loan", after, { strong: true }),
      { head: "Equity returned" },
      m("returned", "Equity returned", returned, { sub: "of " + money(pb.pool) + " in: " + money(pb.credit) + " left in at loan closing, " + money(pb.calls) + " of cash calls" }),
      m("returned_owner", "Yours", retMine), m("returned_partner", partner + "'s", returned - retMine),
      short > 0 ? m("not_returned", "Not returned", -short) : null,
      { head: "Profit to split" },
      m("split", "Profit to split", split), m("split_owner", "Your share", receives - retMine), m("split_partner", partner + "'s share", split - (receives - retMine)),
      { head: "You" },
      m("receives", "You receive in all", receives, { strong: true }), m("put", "You put in", -put, { cost: true, sub: "before the sale, less cash the loan returned" }),
      needMine ? m("put_closing", "Your part of cash needed at closing", -needMine, { cost: true }) : null, alone ? m("alone", "Yours alone", -alone, { cost: true }) : null,
      land ? m("land", "Land put in, at market value", -land, { cost: true }) : null,
      m("profit", "Your profit", w.owner[view] / 100, { strong: true })
    ];
    return U.fold(id, "Equity payback", function () {
      return [V.table(ctx, "res-" + id, rows, ctx.data.proforma.rules.return),
        short > 0 ? el("p", { class: "note bad", id: id + "-short", text: "Equity not returned: " + money(short) + "." }) : null,
        listed ? el("p", { class: "sm mut", id: id + "-staging", text: "Staging of " + money(listed) + " is paid at listing. It is in the cash calls and not in sale costs at closing, so Sale costs in Returns is higher by that amount." }) : null,
        el("p", { class: "sm mut", text: view === "at_market" ? "Land at " + money(W.t.land) + ", as the land switch has it." : "Land at cost: nothing is added for the land." })];
    }, "case");
  }
  /** The loan, as the returns use it. */
  function financeRows(ctx, W) {
    var D = ctx.data, pf = D.proforma, r = W.r, t = W.t, loan = pf.model.loan, I = D.insight || {}, E = I.equity, amount = loan.amount * 100, fee = Math.round(loan.fee * 100), fin = L.parts([fee, r.interest], groupRows(ctx, W)[3].v);
    function m(key, label, cents, more) { return Object.assign({ key: key, label: label, kind: "money", v: U.wholeCents(cents) / 100, real: cents / 100 }, more || {}); }
    function month(i) { return C.monthName(pf.model.dates[i]); }
    return [
      m("loan", "Loan amount", amount, { strong: true }), m("drawn", "Drawn to date", D.loan.balance), m("left", "Left to draw", D.loan.left_to_draw),
      { key: "rate", label: "Interest rate", kind: "percent", v: t.rate, digits: 2 }, { key: "interest", label: "Interest", kind: "money", v: fin[1], real: r.interest / 100 },
      { key: "fee", label: "Loan fees", kind: "money", v: fin[0], real: fee / 100 }, { key: "fin", label: "Total financing cost", kind: "money", v: fin[0] + fin[1], real: (fee + r.interest) / 100, strong: true },
      E ? m("left_in", "Equity in at loan closing", E.left_in, { sub: "land at cost" }) : null,
      m("calls", "Cash calls before the sale", r.calls, { strong: true, sub: r.calls ? "you " + U.usdPlain(U.wholeCents(r.calls_owner)) : null }),
      { key: "first_call", label: "First cash call", kind: "text", v: r.first_call_month === null || r.first_call_month === undefined ? "none" : month(r.first_call_month) },
      m("closing", "Cash needed at closing", r.closing), { key: "paid", label: "Loan paid off", kind: "text", v: month(r.sale_month) }
    ].filter(Boolean);
  }
  /** The bank's view: what the bank's own papers and the workbook's bank block say, each with its source, and two rows worked against
   *  the option on screen. None of it feeds a cost, a profit or a return. Without the builder's rows the page says so. */
  function bankRows(ctx, W) {
    var pf = ctx.data.proforma, r = W.r, amount = pf.model.loan.amount * 100, over = r.interest - pf.interest_reserve, view = pf.bank_view;
    var rows = ((view && view.rows) || []).map(function (x) {
      if (x.head) return { head: x.head };
      var sub = [x.mark === "workbook" ? "workbook input" : null, x.source || null, x.date ? C.usDate(x.date) : null].filter(Boolean).join(", ");
      if (x.missing) return { key: x.key, label: x.label, kind: "text", v: "missing", sub: x.note || sub || null };
      return { key: x.key, label: x.label, kind: x.kind === "money" ? "money" : x.kind, v: x.kind === "money" ? U.wholeCents(x.v) / 100 : x.v, real: x.kind === "money" ? x.v / 100 : undefined, digits: x.digits, sub: sub || null, title: x.note || null };
    });
    return rows.concat([view ? { head: "Against the option on screen" } : null,
      { key: "ltp", label: "Loan to sale price", kind: "percent", v: amount / r.sale_price },
      { key: "reserve_plan", label: "Interest reserve against this plan's interest", kind: "money", v: U.wholeCents(pf.interest_reserve) / 100, real: pf.interest_reserve / 100, sub: U.usdPlain(Math.abs(U.wholeCents(over))) + (over > 0 ? " short" : " left") }].filter(Boolean));
  }
  function sizeOf(ctx) { var I = ctx.data.insight; return I && I.house && I.house.finished_sf || 0; }

  // ---------------------------------------------------------------- the inputs
  function forget(ctx, id) { if (ctx.state.raw) { delete ctx.state.raw[id]; delete ctx.state.bad[id]; } }
  /** The rows the page shows as Holding costs, by the id of their cost line. Empty on numbers built before the rule. */
  function heldRows(ctx) { var out = {}, h = ctx.data.proforma.rules.holding; ((h && h.rows) || []).forEach(function (k) { out["r-" + k] = true; }); return out; }
  /** Every group and line of one run in whole dollars that add up to its total cost as shown. Holding costs is a way of showing: its
   *  whole dollars and Soft costs' add to what Soft costs is in the four groups everything else uses. */
  function figures(ctx, W) {
    var pf = ctx.data.proforma, model = pf.model, t = W.t, r = W.r, ok = !r.missing, eac = W.eac, fee = Math.round(model.loan.fee * 100), held = heldRows(ctx), some = Object.keys(held).length > 0;
    var after = heldAfter(W, model), before = ok && r.raw ? Math.round(r.raw.hold_before * 100) : 0, groups = { predev: [], hard: [], soft: [], holding: [] }, typed = {}, line = {};
    costLines(ctx).forEach(function (l) { var g = held[l.id] ? "holding" : l.g; if (!groups[g]) return; typed[l.id] = eac[l.id] === undefined ? l.v : Math.round(eac[l.id] * 100); groups[g].push(l); });
    function sum(g) { return groups[g].reduce(function (a, l) { return a + typed[l.id]; }, 0); }
    var hold = sum("holding") + after + before, cents = [sum("predev"), sum("hard"), sum("soft") + hold, ok ? r.interest + fee : fee], total = ok ? r.project_cost : cents.reduce(function (a, b) { return a + b; }, 0), four = L.parts(cents, L.whole(total));
    var two = L.parts([sum("soft"), hold], four[2]), whole = { predev: four[0], hard: four[1], soft: some ? two[0] : four[2], holding: two[1], financing: four[3] };
    function lay(g, extra) { var got = L.parts(groups[g].map(function (l) { return typed[l.id]; }).concat(extra || []), whole[g]); groups[g].forEach(function (l, i) { line[l.id] = got[i]; }); return got.slice(groups[g].length); }
    lay("predev"); lay("hard");
    var rest = some ? lay("holding", [after, before]) : lay("soft", [after, before]);
    if (some) lay("soft");
    var fin = ok ? L.parts([fee, r.interest], whole.financing) : [L.whole(fee), 0];
    return { ok: ok, some: some, groups: groups, typed: typed, line: line, whole: whole, cents: { predev: cents[0], hard: cents[1], soft: some ? sum("soft") : cents[2], holding: hold, financing: cents[3] }, total: total, after: { cents: after, whole: rest[0] }, before: { cents: before, whole: rest[1] }, fee: { cents: fee, whole: fin[0] }, interest: { cents: ok ? r.interest : 0, whole: ok ? fin[1] : null } };
  }
  /** The boxes beside the cost lines that carry a test too, and what each one is in an option. */
  var FIELDS = { "f-land": "land", "f-rate": "rate", "f-months": "months" };
  /** The test of an option, kept to what it can still apply to. */
  function testOf(ctx, O) {
    var out = {}, pub = published(ctx), ids = {};
    costLines(ctx).forEach(function (l) { ids[l.id] = true; });
    Object.keys(O.test).forEach(function (k) { if (typeof O.test[k] === "number" && (k === "price" || k === "staging" || FIELDS[k] || ids[k] || (k === "hold_before" && pub.hold_before !== undefined) || (k.slice(0, 4) === "pct_" && pub[k] !== undefined))) out[k] = O.test[k]; });
    return out;
  }
  /** An option with each test value in place of its line's number. A test value is kept the way its box shows it, in total or per square foot. */
  function withTest(ctx, x, test) {
    var q = clone(x), sf = sizeOf(ctx), per = x.per || {};
    function dollars(id, v) { return per[id] === "sf" && sf ? Math.round(v * sf * 100) / 100 : v; }
    Object.keys(test).forEach(function (k) {
      if (k === "price") q.price = Math.round(dollars("f-price", test[k]) * 100);
      else if (k === "staging") q.staging = dollars("l-staging", test[k]);
      else if (k === "hold_before") q.hold_before = test[k];
      else if (FIELDS[k]) q[FIELDS[k]] = k === "f-land" ? dollars(k, test[k]) : test[k];
      else if (k.slice(0, 4) === "pct_") q[k] = test[k];
      else { q.eac = Object.assign({}, q.eac); q.eac[k] = dollars("l-" + k, test[k]); }
    });
    return q;
  }
  /** An option with nothing in it that equals the published numbers, so the rest of it keeps moving with a refresh. */
  function tidy(ctx, q) {
    var pub = published(ctx);
    Object.keys(q).forEach(function (k) { if (k !== "eac" && k !== "per" && pub[k] !== undefined && typeof q[k] === "number" && Math.abs(q[k] - pub[k]) < 1e-9) delete q[k]; });
    if (q.eac) { costLines(ctx).forEach(function (l) { if (q.eac[l.id] !== undefined && Math.abs(q.eac[l.id] * 100 - l.v) < 0.5) delete q.eac[l.id]; }); if (!Object.keys(q.eac).length) delete q.eac; }
    return q;
  }
  function testRun(ctx, O) {
    var st = ctx.state, test = testOf(ctx, O), any = Object.keys(test).length > 0, on = st.testOn === undefined ? any : st.testOn;
    return { on: on, any: any, n: Object.keys(test).length, test: test, W: on ? work(ctx, withTest(ctx, O.now.inputs, test), "base") : null };
  }
  function inputs(ctx, O, W, live, X) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, B = cfg.boxes || { months: { min: 0, max: 12 }, rate: { min: 0, max: 0.25, least: 0.01 } }, model = pf.model, x = O.now.inputs, pub = published(ctx), t = W.t, r = W.r, ok = !r.missing, sf = sizeOf(ctx), house = D.insight && D.insight.house, comps = pf.comps, per = x.per || {}, st = ctx.state;
    var eac = W.eac, dates = model.dates, price = t.price / 100, F = figures(ctx, W), steps = cfg.click_steps || null, test = X ? X.test : {}, TW = X && X.on && !X.W.r.missing ? X.W : null, FT = TW ? figures(ctx, TW) : null, noTest = X && X.on && !TW;
    var locks = window.BudgetSide.locksOf(ctx.side(), D.id), finals = cfg.final || null;
    function put(change, o) { var q = clone(optionOf(ctx).now.inputs); change(q); O.write(q, o); }
    function tv(v) { return FT ? v : noTest ? null : undefined; }
    function setKey(key, v, o) { put(function (q) { if (v === "" || Math.abs(v - pub[key]) < 1e-9) delete q[key]; else q[key] = v; }, o); }
    function restate(key, to) { if (test[key] === undefined) return; var out = Object.assign({}, O.test); if (to === null || to === undefined) delete out[key]; else out[key] = to; O.putTest(out); }
    /** The basis of a box, total or per square foot. A test value on the box is restated so its amount stays. */
    function setPer(id, basis, key) {
      var mine = test[key] === undefined || !sf ? null : basis === "sf" ? +(test[key] / sf).toFixed(2) : Math.round(test[key] * sf * 100) / 100;
      forget(ctx, id); forget(ctx, id + "-t");
      put(function (q) { q.per = Object.assign({}, q.per); if (basis === "total") delete q.per[id]; else q.per[id] = basis; if (!Object.keys(q.per).length) delete q.per; }, { what: "Basis", box: null });
      if (key) restate(key, mine); ctx.render();
    }
    function range(low, high, show, least) { return function (v) { if (v === "") return null; if (v < low - 1e-9 || v > high + 1e-9) return "From " + show(low) + " to " + show(high) + "."; return least ? C.typedAsShare(v, least) : null; }; }
    function pct(v) { return +(v * 100).toFixed(3) + "%"; }
    function mon(i) { return C.monthName(dates[i]).replace(/^(\w{3})\w* /, "$1 "); }
    function back(v, text, act) { return v ? { text: text, act: act } : null; }
    /** The test value of a box: it shows the baseline's number until changed, and is a test only while it differs. now and was in dollars. */
    function testBox(key, f, was, now, held) {
      var has = test[key] !== undefined;
      return { id: f.id + "-t", kind: f.kind, v: has ? test[key] : f.v, label: f.label + ", test", unit: f.perText || V.PER[f.per] || "", steps: f.steps, lim: f.lim, wrong: f.wrong, on: has, held: has ? held : null, amount: has && FT ? now : null, diff: has && FT ? now - was : null,
        set: function (v) { var same = v === "" || Math.abs(v - f.v) < 1e-9; if (!same) st.testOn = true; O.setTest(key, same ? "" : v, { what: f.label + ", test", box: f.id + "-t" }); } };
    }
    var overs = (D.overruns || {}).rows || [], derived = overs.filter(function (o) { return o.derived; })[0] || null;
    function plus(c) { return U.usdPlain(c, { plus: true }); }
    /** Two whole-dollar parts that end on the total the table shows: the second keeps its own dollars and the first takes the odd one. */
    function upTo(total, second) { var b = L.whole(Math.round(second)); return [total - b, b]; }
    function dollarsOf(n) { return U.usdPlain(n * 100); }
    function signed(a, d) { return d ? dollarsOf(a) + (d > 0 ? " + " : " - ") + dollarsOf(Math.abs(d)) : dollarsOf(a); }
    /** What stands behind a budget line: its budget rows, the contract lines in it, and each priced overrun that lands on it. */
    function lineAsm(l) {
      var n = l.node, mine = eac[l.id], kids = (n.kids || []).filter(function (k) { return k.line; }), codes = kids.map(function (k) { return k.code; }), total = F.line[l.id], u = U.usdPlain;
      /* an overrun on the contract lands on its contract line, one on a bank line on the budget row it names. The insurance that added
         contract cost brings is spread over the lines that carry it, so each shows its own part: what the others leave of its priced amount */
      var over = overs.filter(function (o) { return !o.derived && (o.lands_on === "contract" ? codes.indexOf(o.code) >= 0 : !!l.row && !!o.row && o.row === l.row.key); });
      var priced = kids.length ? kids.reduce(function (a, k) { return a + (k.line.priced || 0); }, 0) : l.row ? l.row.priced || 0 : 0, rest = priced - over.reduce(function (a, o) { return a + o.base; }, 0);
      var says = over.map(function (o) { return (o.est ? "Estimate. " : "") + o.item + ", " + plus(o.base) + ": " + [o.source, o.status].filter(Boolean).join(" "); });
      if (derived && Math.abs(rest) >= 50) says.push(derived.item + ", " + plus(rest) + " of it here: " + derived.source);
      var from = [mine !== undefined ? "Your number. Was " + u(l.v) + "." : "", codes.length ? "Construction contract, " + C.plural(codes.length, "line", "lines") : "", l.row && l.row.note ? (l.row.est && !/^(an )?estimate/i.test(l.row.note) ? "Estimate. " : "") + l.row.note : ""].concat(says).filter(Boolean);
      var a = upTo(total, mine !== undefined ? F.typed[l.id] - n.e : n.e - n.b), paid = Math.abs(F.typed[l.id] - n.p) < 50 ? total : Math.min(total, L.whole(Math.round(n.p))), moved = TW && Math.abs(FT.typed[l.id] - F.typed[l.id]) >= 0.5;
      return V.asm(O, l.id, from.length ? from : ["No source on file"],
        [mine !== undefined ? "Published EAC " + signed(a[0], a[1]) + " = " + dollarsOf(total) : "Budget " + signed(a[0], a[1]) + " = EAC " + dollarsOf(total), "Paid " + dollarsOf(paid) + " + left " + dollarsOf(total - paid) + " = " + dollarsOf(total), moved ? "Test: " + dollarsOf(FT.line[l.id]) + ", " + plus(FT.typed[l.id] - F.typed[l.id]) : ""]);
    }
    /** Money typed in total or per square foot. get and set are in dollars. */
    function amount(id, v, set, low, high, key, kind) {
      var sfOn = per[id] === "sf" && sf, table = steps ? (steps[kind || "line"] || {})[sfOn ? "sf" : "total"] : null;
      return { id: id, kind: "money", v: sfOn ? +(v / sf).toFixed(2) : +v.toFixed(2), per: sfOn ? "sf" : "total", pers: sf ? ["total", "sf"] : ["total"], setPer: function (k) { setPer(id, k, key); }, steps: table, lim: sfOn ? [Math.ceil(low / sf * 100) / 100, Math.floor(high / sf * 100) / 100] : [low, high],
        wrong: function (n) { if (n === "") return null; n = sfOn ? n * sf : n; return n < low - 0.005 ? low > 0 ? U.usdPlain(Math.round(low * 100)) + " is already paid." : "Zero or more." : n > high ? "Too large." : null; }, set: function (n) { set(n === "" ? "" : sfOn ? Math.round(n * sf * 100) / 100 : n); } };
    }
    function group(key, label, part) {
      var mine = F.groups[key].filter(function (l) { return !part || (part === "final") === finalOf(l).final; }), months = [model.months.construction_end + 1, model.sale.month + t.months], extra = [];
      function add(G, list) { return mine.reduce(function (a, l) { return a + G[list][l.id]; }, 0); }
      var out = { key: part === "final" ? "fx-" + key : key, label: label, cost: true, lines: mine.map(function (l) {
        var span = l.at, id = "l-" + l.id, fin = finalOf(l);
        var f = Object.assign(amount(id, F.typed[l.id] / 100, function (v) { put(function (q) { q.eac = Object.assign({}, q.eac); if (v === "" || Math.abs(v * 100 - l.v) < 0.5) delete q.eac[l.id]; else q.eac[l.id] = v; if (!Object.keys(q.eac).length) delete q.eac; }); }, l.paid / 100, 1e8, l.id), {
          name: l.name, label: l.name, tag: W.raised[l.id] !== undefined ? el("span", { class: "nmark on warn", title: "This option had " + U.usdPlain(Math.round(W.raised[l.id] * 100)) + ". " + U.usdPlain(l.paid) + " is already paid.", text: "at paid" }) : eac[l.id] !== undefined ? el("span", { class: "nmark on", title: "Expected cost " + U.exact(l.v) + ".", text: "edited" }) : null,
          chip: !finals || !fin.n ? null : fin.final ? { text: "final", cls: "fin", title: "Finished in the published numbers, or locked on Budget." } : { text: fin.n + " of " + fin.of + " lines final", cls: "fin", title: U.usdPlain(fin.amount) + " of it is final." }, grey: !!finals && fin.final,
          back: back(eac[l.id] !== undefined, U.usdPlain(l.v), function () { forget(ctx, id + "-t"); put(function (q) { if (!q.eac) return; q.eac = Object.assign({}, q.eac); delete q.eac[l.id]; if (!Object.keys(q.eac).length) delete q.eac; }, { what: l.name + ", back to published", box: null }); }),
          whole: F.line[l.id], total: F.typed[l.id] / 100, testWhole: tv(FT ? FT.line[l.id] : 0), testReal: FT ? FT.typed[l.id] / 100 : undefined, start: mon(span[0]), end: mon(span[1]), curve: key === "hard" ? "s" : "line", at: span, bar: true });
        f.detail = { asm: lineAsm(l), test: testBox(l.id, f, F.typed[l.id] / 100, FT ? FT.typed[l.id] / 100 : 0, TW && TW.raised[l.id] !== undefined ? "This test had " + U.usdPlain(Math.round(TW.raised[l.id] * 100)) + ". " + U.usdPlain(l.paid) + " is already paid, so the test runs at that." : null) };
        return f;
      }) };
      if (key === (F.some ? "holding" : "soft") && part !== "final") {
        var held0 = Math.min(model.sale.month, months[1]) + 1, held1 = Math.max(model.sale.month, months[1]);
        if (F.after.cents || (FT && FT.after.cents)) { if (!F.after.cents) { held0 = Math.min(model.sale.month, model.sale.month + TW.t.months) + 1; held1 = Math.max(model.sale.month, model.sale.month + TW.t.months); } out.lines.push({ id: "l-held", name: (F.after.cents ? t : TW.t).months < 0 ? "Holding, months saved" : "Holding, added months", total: F.after.cents / 100, whole: F.after.whole, testWhole: tv(FT ? FT.after.whole : 0), testReal: FT ? FT.after.cents / 100 : undefined, start: mon(held0), end: mon(held1), at: [held0, held1], bar: true, label: "Holding, by the sale date", detail: { asm: V.asm(O, "held", [rowNote("holding") || "No source on file"], [heldMath(t.months, F.after.whole), TW && TW.t.months !== t.months ? "Test: " + heldMath(TW.t.months, FT.after.whole) : ""]) } }); extra.push("after"); }
        if (F.some && cfg.holding.before) {
          var now = pf.settings.now_month, end = Math.min(model.months.construction_end, model.sale.month + t.months), n = Math.max(0, end - now), nt = TW ? Math.max(0, Math.min(model.months.construction_end, model.sale.month + TW.t.months) - now) : n;
          var hb = { id: "l-hold-before", name: cfg.holding.before.label, label: cfg.holding.before.label, kind: "money", v: t.hold_before, per: "month", pers: ["month"], perText: "$/month, " + C.plural(n, "month", "months"), steps: steps ? steps.line.month : null, lim: [0, 1e6], share: true,
            wrong: function (v) { return v === "" ? null : v < 0 ? "Zero or more." : v > 1e6 ? "Too large." : null; }, set: function (v) { setKey("hold_before", v === "" ? 0 : v); }, back: back(t.hold_before !== pub.hold_before, U.usdPlain(pub.hold_before * 100), function () { setKey("hold_before", pub.hold_before, { what: cfg.holding.before.label + ", back to published", box: null }); }),
            total: F.before.cents / 100, whole: F.before.whole, testWhole: tv(FT ? FT.before.whole : 0), testReal: FT ? FT.before.cents / 100 : undefined, start: n ? mon(now + 1) : "", end: n ? mon(end) : "", at: n ? [now + 1, end] : [now, now], bar: n > 0, curveText: "By the month" };
          hb.detail = { asm: V.asm(O, "hold_before", [t.hold_before !== pub.hold_before ? "Your number. Was " + U.usdPlain(pub.hold_before * 100) + "." : "No source on file"], [U.usdPlain(t.hold_before * 100) + " x " + C.plural(n, "month", "months") + " = " + U.usdPlain(F.before.whole * 100), TW && (test.hold_before !== undefined || nt !== n) ? "Test: " + U.usdPlain(TW.t.hold_before * 100) + " x " + C.plural(nt, "month", "months") + " = " + U.usdPlain(FT.before.whole * 100) : ""]), test: testBox("hold_before", hb, F.before.cents / 100, FT ? FT.before.cents / 100 : 0, null) };
          out.lines.push(hb); extra.push("before"); out.foot = cfg.holding.note;
        }
      }
      function tot(G, f) { return extra.reduce(function (a, k) { return a + G[k][f]; }, 0); }
      out.whole = add(F, "line") + tot(F, "whole"); out.total = (add(F, "typed") + tot(F, "cents")) / 100; out.share = out.total * 100 / F.total; out.test = tv(FT ? add(FT, "line") + tot(FT, "whole") : 0); out.testReal = FT ? (add(FT, "typed") + tot(FT, "cents")) / 100 : undefined;
      return out;
    }
    /** The note of a budget row, as the numbers carry it. */
    function rowNote(key) { var out = ""; ((D.budget || {}).groups || []).forEach(function (g) { g.rows.forEach(function (x) { if (x.key === key) out = x.note || ""; }); }); return out; }
    function heldMath(n, whole) { return n > 0 ? money(model.holding_month) + " x " + C.plural(n, "month", "months") + " = " + money(whole) : n < 0 ? "The plan's holding for the " + U.days(-n, "month", "months") + " after the sale, not paid = " + money(whole) : "The money plan's date = " + money(0); }
    function finalOf(l) { return finals && l.node ? L.finalOf(l.node, locks) : { n: 0, of: 0, amount: 0, final: false }; }
    function share(key, label, note, est) {
      var f = { id: "l-" + key, name: label, label: label, kind: "percent", v: t[key], per: "pct", pers: ["pct"], perText: "% of sale price", note: note ? (est ? "Estimate. " : "Agreed. ") + note : null, whole: Math.round(price * t[key]), total: price * t[key], share: false, steps: steps ? steps.line.pct : null, lim: [0, 0.1],
        wrong: range(0, 0.1, pct, 0.001), set: function (v) { setKey(key, v); }, back: back(Math.abs(t[key] - pub[key]) > 1e-9, pct(pub[key]), function () { setKey(key, pub[key], { what: label + ", back to published", box: null }); }),
        start: mon(r.sale_month || model.sale.month), end: mon(r.sale_month || model.sale.month), curveText: "At closing", at: [r.sale_month || model.sale.month, r.sale_month || model.sale.month], bar: true };
      f.testAmount = TW ? TW.t.price / 100 * TW.t[key] : 0;
      f.math = function (w, whole) { return pct(w.t[key]) + " x " + money(w.t.price / 100) + " = " + money(whole); };
      f.detail = { asm: V.asm(O, key, [Math.abs(t[key] - pub[key]) > 1e-9 ? "Your number. Was " + pct(pub[key]) + "." : "", note || (Math.abs(t[key] - pub[key]) > 1e-9 ? "" : "No source on file")], []), test: testBox(key, f, f.total, f.testAmount) };
      return f;
    }
    var sale = (pf.sale_costs || []).map(function (c) { return share("pct_" + c.key, c.label, c.note, c.est); }), listing = model.months.listing + t.months;
    if (pf.staging.pick === "llc") {
      var stg = Object.assign(amount("l-staging", t.staging, function (v) { setKey("staging", v); }, 0, 1e6, "staging"), { name: "Staging", label: "Staging", note: pf.staging.placeholder ? "Estimate. " + pf.staging.note : pf.staging.note, whole: Math.round(t.staging), total: t.staging, share: false, start: mon(listing), end: mon(listing), curveText: "At listing", at: [listing, listing], bar: true,
        back: back(Math.abs(t.staging - pub.staging) > 1e-9, U.usdPlain(Math.round(pub.staging * 100)), function () { setKey("staging", pub.staging, { what: "Staging, back to published", box: null }); }) });
      stg.math = function (w, whole) { return money(whole) + " lump sum"; }; stg.testAmount = TW ? TW.t.staging : 0; stg.detail = { asm: V.asm(O, "staging", [Math.abs(t.staging - pub.staging) > 1e-9 ? "Your number. Was " + U.usdPlain(Math.round(pub.staging * 100)) + "." : "", pf.staging.note], []), test: testBox("staging", stg, t.staging, stg.testAmount) };
      sale.push(stg);
    }
    /* sale costs take the odd dollar of rounding, here and in Returns, so gross sales less both costs is the profit shown */
    function saleWholes(w, list, amounts, okay) { var all = amounts.reduce(function (a, b) { return a + b; }, 0), sum = okay ? (U.wholeCents(w.r.sale_price) - U.wholeCents(w.r.project_cost) - wholeParts(w.r).profit.at_cost) / 100 : Math.round(all); return { total: all, whole: sum, parts: L.parts(amounts.map(function (v) { return Math.round(v * 100); }), sum) }; }
    var S = saleWholes(W, sale, sale.map(function (l) { return l.total; }), ok), ST = TW ? saleWholes(TW, sale, sale.map(function (l) { return l.testAmount; }), true) : null;
    sale.forEach(function (l, i) { l.whole = S.parts[i]; l.testWhole = tv(ST ? ST.parts[i] : 0); l.testReal = ST ? l.testAmount : undefined; l.detail.asm.math = [l.math(W, l.whole), ST && Math.abs(l.testAmount - l.total) > 0.005 ? "Test: " + l.math(TW, ST.parts[i]) : ""].filter(Boolean); });
    var priceField = Object.assign(amount("f-price", price, function (v) { setKey("price", v === "" ? "" : Math.round(v * 100)); }, cfg.price_box.min, cfg.price_box.max, "price", "price"), { label: "Sale price",
      back: back(t.price !== pub.price, U.usdPlain(pub.price), function () { forget(ctx, "f-price-t"); setKey("price", pub.price, { what: "Sale price, back to published", box: null }); }),
      says: [sf ? per["f-price"] === "sf" ? money(price) : "$" + (price / sf).toFixed(2) + "/SF" : null, comps ? (sf ? ". " : "") + "Comps $" + C.compact(comps.low, 2) + " to $" + C.compact(comps.high, 2) : null] });
    /** A test date before the schedule's finish says so, as the baseline's own does. */
    function earlyBy(months) { var end = D.schedule && D.schedule.newest ? D.schedule.newest.finish : null, n = end ? Math.round((Date.parse(C.addMonths(when.plan, months)) - Date.parse(end)) / 864e5) : 0; return n < 0 ? U.days(-n, "day", "days") + " before the finish" : ""; }
    /** The dates the test can take: the same as the baseline's, and one kept from before that is no longer offered. */
    function testDates(when) { var v = test["f-months"], has = v === undefined || when.list.some(function (x) { return Number(x[0]) === v; }); return has ? when.list : when.list.concat([[String(v), C.usDate(C.addMonths(when.plan, v))]]); }
    /* the boxes that are not a cost line: a test of one moves the lines and the results, and has no amount of its own */
    function fieldTest(key, f) { if (X) f.detail.test = Object.assign(testBox(key, f, 0, 0), { amount: null, diff: null }); return f; }
    priceField.wrong = function (v) { if (v === "") return null; var n = priceField.per === "sf" ? v * sf : v; return n < cfg.price_box.min || n > cfg.price_box.max ? "From " + money(cfg.price_box.min) + " to " + money(cfg.price_box.max) + "." : null; };
    var listed = (pf.prices || []).filter(function (x) { return x.price === t.price; })[0];
    function priceMath(v) { return money(v) + " / " + C.dollars(sf * 100) + " SF = $" + (v / sf).toFixed(2) + "/SF"; }
    priceField.detail = { asm: V.asm(O, "price", [listed ? listed.label + ". " + listed.source : "Your number. Was " + U.usdPlain(pub.price) + ".", comps ? "Comps " + U.usdPlain(comps.low) + " to " + U.usdPlain(comps.high) + (comps.source ? ": " + comps.source : "") : ""], sf ? [priceMath(price), TW && TW.t.price !== t.price ? "Test: " + priceMath(TW.t.price / 100) : ""] : []), test: Object.assign(testBox("price", priceField, price, TW ? TW.t.price / 100 : 0), { gain: true }) };
    var late = fits(ctx), lastMonth = r.sale_month || model.sale.month + t.months, when = T.sale(ctx), testEarly = X && X.on && test["f-months"] !== undefined ? earlyBy(test["f-months"]) : "";
    var finance = { key: "financing", label: "Financing", cost: true, whole: ok ? F.whole.financing : null, total: F.cents.financing / 100, share: F.cents.financing / F.total, test: tv(FT ? FT.whole.financing : 0), testReal: FT ? FT.cents.financing / 100 : undefined, fields: [fieldTest("f-rate", { id: "f-rate", label: "Interest rate", kind: "percent", v: t.rate, unit: "a year", note: pf.rate_placeholder ? "Placeholder. " + (pf.rate_note || "") : null, detail: { asm: V.asm(O, "rate", [Math.abs(t.rate - pub.rate) > 1e-9 ? "Your number. Was " + pct(pub.rate) + "." : "", pf.rate_note], []) }, wrong: range(B.rate.min, B.rate.max, pct, B.rate.least), set: function (v) { setKey("rate", v); }, back: back(Math.abs(t.rate - pub.rate) > 1e-9, pct(pub.rate), function () { setKey("rate", pub.rate, { what: "Interest rate, back to published", box: null }); }) })],
      lines: [{ id: "l-fee", label: "Loan fees", detail: { asm: V.asm(O, "fee", [rowNote("loan_fees") || "No source on file"], [dollarsOf(F.fee.whole) + " lump sum"]) }, name: "Loan fees", total: F.fee.cents / 100, whole: F.fee.whole, testWhole: tv(FT ? FT.fee.whole : 0), testReal: FT ? FT.fee.cents / 100 : undefined, start: mon(model.loan.start_month), end: mon(model.loan.start_month), at: [model.loan.start_month, model.loan.start_month], curveText: "At loan closing", bar: true }, { id: "l-interest", label: "Interest", detail: { asm: V.asm(O, "interest", ["Worked out month by month from the loan balance" + (t.months > 0 ? ", and on the full loan for each month past the money plan" : ""), Math.abs(t.rate - pub.rate) > 1e-9 ? "" : rowNote("interest")], ok ? [V.interestMath(t.rate, r.raw.flows.interest, F.interest.whole), TW && Math.abs(FT.interest.cents - F.interest.cents) >= 1 ? "Test: " + V.interestMath(TW.t.rate, TW.r.raw.flows.interest, FT.interest.whole) : ""] : []) }, name: "Interest", total: F.interest.cents / 100, whole: F.interest.whole, testWhole: tv(FT ? FT.interest.whole : 0), testReal: FT ? FT.interest.cents / 100 : undefined, start: mon(model.loan.start_month), end: mon(lastMonth), at: [model.loan.start_month, lastMonth], curveText: "On the balance", bar: true }] };
    /* open lines first, and what is final in one block at the bottom */
    var KEYS = [["predev", "Pre-development"], ["hard", "Hard costs"], ["soft", "Soft costs"]].concat(F.some ? [["holding", cfg.holding.label]] : []), anyFinal = !!finals && KEYS.some(function (k) { return F.groups[k[0]].some(function (l) { return finalOf(l).final; }); });
    var view = !anyFinal ? "category" : st.kindView || finals.opens || "bottom", costs;
    if (view === "bottom") {
      var open = KEYS.map(function (k) { return group(k[0], k[1], "open"); }).filter(function (g) { return g.lines.length; }), done = KEYS.map(function (k) { return group(k[0], k[1], "final"); }).filter(function (g) { return g.lines.length; });
      var sumOf = function (list, f) { return list.reduce(function (a, g) { return a + (g[f] || 0); }, 0); };
      var block = function (key, label, list) { return { block: true, key: key, label: label, whole: sumOf(list, "whole"), total: sumOf(list, "total"), share: sumOf(list, "total") * 100 / F.total, test: tv(FT ? sumOf(list, "test") : 0), testReal: FT ? sumOf(list, "testReal") : undefined }; };
      costs = [block("open", "Open costs", open.concat([finance]))].concat(open, [finance, block("final", "Final costs", done)], done);
    } else costs = KEYS.map(function (k) { return group(k[0], k[1]); }).concat([finance]);
    var out = [
      { key: "product", label: "Product", open: true, says: house ? C.plural(house.units, "unit", "units") + ", " + C.dollars(sf * 100) + " SF" : "", fields: [] },
      { key: "revenue", label: "Revenue", open: true, says: money(price) + " gross", fields: [priceField], whole: Math.round(price), test: tv(TW ? Math.round(TW.t.price / 100) : 0) },
      { key: "land", label: "Land", says: money(t.land) + " value, not in cost", fields: [fieldTest("f-land", Object.assign(amount("f-land", t.land, function (v) { setKey("land", v); }, 0, 1e8, "f-land"), { label: "Land value", note: pf.land.note, detail: { asm: V.asm(O, "land", [Math.abs(t.land - pub.land) > 1e-9 ? "Your number. Was " + money(pub.land) + "." : "", pf.land.note], []) }, steps: null, back: back(Math.abs(t.land - pub.land) > 1e-9, U.usdPlain(Math.round(pub.land * 100)), function () { setKey("land", pub.land, { what: "Land value, back to published", box: null }); }) }))] }
    ].concat(costs, [
      { sum: true, key: "cost", label: "Total project cost", whole: ok ? L.whole(F.total) : null, total: F.total / 100, share: 1, test: tv(FT ? L.whole(FT.total) : 0), testReal: FT ? FT.total / 100 : undefined },
      { key: "sale", label: "Sale costs", cost: true, whole: S.whole, total: S.total, test: tv(ST ? ST.whole : 0), testReal: ST ? ST.total : undefined, lines: sale },
      { key: "timing", label: "Timing", open: true, says: "closing " + mon(lastMonth), fields: [{ id: "f-months", label: "Sale date", pick: when.list, v: String(t.months), detail: { asm: V.asm(O, "months", [t.months ? "Your date. The money plan's is " + C.usDate(when.plan) : "The money plan's date"], [t.months ? C.usDate(when.plan) + (t.months > 0 ? " + " : " - ") + U.days(Math.abs(t.months), "month", "months") + " = " + C.usDate(when.date) : "", testEarly ? "Test: " + testEarly : ""]), test: !X ? null : { id: "f-months-t", label: "Sale date, test", pick: testDates(when), on: test["f-months"] !== undefined, v: String(test["f-months"] === undefined ? t.months : test["f-months"]),
        set: function (v) { var same = v === "" || Number(v) === t.months; if (!same) st.testOn = true; O.setTest("f-months", same ? "" : Number(v), { what: "Sale date, test", box: null }); } } }, unit: t.months ? (t.months > 0 ? "+" : "-") + U.days(Math.abs(t.months), "month", "months") : "", set: function (v) { setKey("months", Number(v), { what: "Sale date", box: null }); },
        says: [testEarly ? el("b", { class: "testt", id: "months-test-early", text: "Test: " + testEarly + ". " }) : null, when.after < 0 || (late > 0 && late !== t.months) ? [when.after < 0 ? el("b", { class: "badt", id: "months-early", text: U.days(-when.after, "day", "days") + " before the finish. " }) : null, late > 0 && late !== t.months ? U.button("Use the schedule, +" + late, function () { clearRaw(ctx, "f-months"); setKey("months", late, { what: "Sale date", box: null }); ctx.render(); }, "link", fitsWords(ctx)) : null].filter(Boolean) : "Listing moves with it"] }] }
    ]);
    if (!sf) out.shift(); else out[0].fields = null;
    function tested() { return tidy(ctx, withTest(ctx, optionOf(ctx).now.inputs, test)); }
    return V.inputs(ctx, { sf: sf, cost: F.total / 100, live: live, timing: { last: lastMonth }, groups: out,
      kinds: anyFinal ? { view: view, pick: [["category", "By category"], ["bottom", "Final at the bottom"]], set: function (k) { st.kindView = k; } } : null,
      test: X ? { on: X.on, any: X.any, n: X.n, set: function (on) { st.testOn = on; }, clear: function () { st.testOn = X.on; O.clearTest(); }, adopt: function () { O.adopt(tested()); st.testOn = undefined; }, save: function () { st.testOn = undefined; return O.saveTest(tested()); } } : null });
  }
  function clearRaw(ctx, id) { if (ctx.state.raw) { delete ctx.state.raw[id]; delete ctx.state.bad[id]; } }

  // ---------------------------------------------------------------- cash flow timing
  var STAGES = [["predev", "Pre-development", "#257de0"], ["hard", "Hard costs", "#f2a600"], ["soft", "Soft costs", "#ee7fac"], ["holding", "Holding costs", "#008a17"], ["financing", "Interest and loan fees", "#ec4647"], ["staging", "Staging, at listing", "#00b894"]];
  function cash(ctx, W, view) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, r = W.r, raw = r.raw, n = r.sale_month + 1, f = raw.flows, out = [], cost = [], model = pf.model, F = figures(ctx, W), w = wholeParts(r), x = r[view];
    var months = model.dates.slice(0, n).map(function (d) { return C.monthName(d).slice(0, 3) + " " + d.slice(2, 4); }), start = model.loan.start_month, held = costLines(ctx).filter(function (l) { return heldRows(ctx)[l.id]; })[0];
    var card = P.card(r, view, model, { now: pf.settings.now_month, targets: { before: F.cents.predev / 100, hard: F.cents.hard / 100, soft: F.cents.soft / 100, holding: F.cents.holding / 100 }, hold_row: held ? [held.at[0], held.at[1], F.typed[held.id] / 100] : null });
    function cut(a) { return a.slice(0, n); }
    function add(key, label, list, more) { out.push(Object.assign({ key: key, label: label, by: list }, more || {})); return list; }
    function plus(lists) { return lists[0].map(function (v, i) { return lists.reduce(function (a, l) { return a + l[i]; }, 0); }); }
    function one(at, v) { return months.map(function (d, i) { return i === at ? v : 0; }); }
    function all(l) { return l.reduce(function (a, b) { return a + b; }, 0); }
    function stage(k) { return card.stage.filter(function (s) { return s.key === k; })[0].by; }
    function usd(v) { return U.usdPlain(Math.round(v) * 100); }
    /* whole dollars, by one rule: the loan is the loan's own, the calls are the key's, and the cash before the loan is what they leave */
    var kinds = [["predev", "Pre-development"], ["hard", "Hard costs"], ["soft", "Soft costs"]].concat(F.some ? [["holding", cfg.holding.label]] : []), staged = stage("staging").some(Boolean), callsAll = Math.round((r.calls + r.closing) / 100);
    var net1 = Math.round(raw.net_proceeds), owed = Math.round(all(cut(f.draws))), short = raw.closing > 0.5 ? owed - net1 : 0, called = all(cut(f.calls)) > 0.005 ? callsAll - short : 0;
    var fit1 = L.fundWhole(kinds.map(function (k) { return { by: stage(k[0]), total: F.whole[k[0]] }; }).concat([{ by: one(start, F.fee.whole), total: F.fee.whole }, { by: cut(f.interest), total: F.interest.whole }], staged ? [{ by: stage("staging"), total: Math.round(all(stage("staging"))) }] : []),
      one(start, model.loan.cash_out || 0), [{ by: card.who[0].by }, { by: cut(f.draws), total: owed }, { by: cut(f.calls), total: called }]);
    kinds.concat([["fee", "Loan fees"], ["interest", "Interest"]]).forEach(function (k, i) { cost.push(add(k[0], k[1], fit1.costs[i])); });
    add("total", "Total project cost", plus(cost), { strong: true });
    if (staged) add("staging", "Staging, paid at listing", fit1.costs[cost.length]);
    out.push({ head: "Funded by" });
    var mine = fit1.funds[0], draw = fit1.funds[1], call = fit1.funds[2], back = one(start, Math.round(model.loan.cash_out || 0));
    add("equity", "Your cash before the loan", mine); add("draw", "Loan draws", draw); add("call", "Cash calls", call);
    if (model.loan.cash_out) add("back", "Returned to you at loan closing", back.map(function (v) { return -v; }));
    out.push({ head: "Sale" });
    var net = one(r.sale_month, net1), paid = one(r.sale_month, -owed);
    add("net", "Net sales, before staging", net); add("repaid", "Loan repaid", paid); if (short) add("closing", "Cash to pay off the loan", one(r.sale_month, short));
    add("dist", "Distributions", plus([net, paid, one(r.sale_month, short)]), { strong: true });
    var bal = 0, balance = add("balance", "Loan balance", draw.map(function (v, i) { bal += v; return i === r.sale_month ? 0 : bal; }), { kind: "end" });
    out.push({ head: "What the returns are worked from" + (view === "at_market" ? ", land at " + money(W.t.land) : ", land at cost") });
    function fit(row, shown) { var t = all(row); return V.wholeBy(row, Math.abs(t - shown) < 1.01 ? shown : Math.round(t)); }
    if (view === "at_market" && Math.abs(card.land) > 0.005) add("land", "Land value, first month", one(0, Math.round(card.land)));
    var proj = add("project", "Project cash flow, before the loan", fit(card.project, w.profit[view] / 100), { strong: true }); add("project_run", "Running total", V.running(proj), { kind: "end" });
    var you = add("you", "Your cash flow", fit(card.you, w.owner[view] / 100), { strong: true }); add("you_run", "Running total", V.running(you), { kind: "end" });
    /* the key numbers */
    var K = C.cashKeys(card.you), calls = (r.calls + r.closing) / 100, mine2 = (r.calls_owner + r.closing_owner) / 100, firstCall = r.first_call_month !== null && r.first_call_month !== undefined ? r.first_call_month : r.closing > 0 ? r.sale_month : null;
    var rec = L.recorded(D, model.dates), peakLoan = 0; card.loan.forEach(function (v, i) { if (v > card.loan[peakLoan]) peakLoan = i; });
    function irr(v) { var s = V.show({ kind: "irr", v: v }, cfg); return { value: s.text, bad: s.bad, title: s.tip }; }
    function tag(text, cls, tip) { return el("span", { class: "tag " + cls, title: tip || null, text: text }); }
    var backText = K.back_month === null ? "not in this plan" : months[K.back_month], peakName = view === "at_market" ? "Peak equity, land included" : "Peak cash in";
    return V.cashCard(ctx, { card: card, months: months, stages: STAGES, table: { rows: out }, plan: true, says: "Timing is the money plan's, also for months already paid.",
      head: [peakName + " " + usd(K.peak) + (K.peak_month === null ? "" : ", " + months[K.peak_month]), "Your money back: " + backText],
      recorded: rec.line && rec.month !== null ? { line: rec.line.slice(0, n), upto: Math.min(n, rec.month + 1) } : null,
      keys: [{ id: "peak", label: peakName, value: usd(K.peak), sub: K.peak_month === null ? "" : months[K.peak_month] },
        { id: "loan", label: "Peak loan balance", value: usd(card.loan[peakLoan]), sub: months[peakLoan], mark: tag("Plan", "plan") },
        { id: "calls", label: "Cash calls", value: usd(calls), sub: calls > 0.5 ? "you " + usd(mine2) + (firstCall === null ? "" : ", first in " + months[firstCall]) : "none" },
        { id: "back", label: "Your money back", value: backText, bad: K.back_month === null, sub: K.back_month === null ? "ends at " + usd(K.end) : "the running total stays at zero or above" },
        Object.assign({ id: "irr", label: "Your IRR" }, irr(x.owner_return)), Object.assign({ id: "unlevered_irr", label: "Project IRR, no loan" }, irr(x.project_return)),
        rec.paid !== null ? { id: "paid", label: "Paid to date", value: U.usdPlain(U.wholeCents(rec.paid)), sub: "plan " + U.usdPlain(U.wholeCents(rec.plan)) + ". Loan fees and interest included, allowance left out", mark: tag("Recorded", "rec", "As of " + C.usDate(rec.as_of) + ", Overview's spending series.") } : null,
        rec.balance !== null ? { id: "balance", label: "Loan balance", value: U.usdPlain(U.wholeCents(rec.balance)), sub: rec.month !== null && rec.month < n ? "plan " + usd(balance[rec.month]) + " at the end of " + months[rec.month] : "", mark: tag("Recorded", "rec", "As of " + C.usDate(rec.as_of) + ", the loan's register.") } : null],
      notes: [view === "at_market" ? "Land counts at " + money(W.t.land) + " in the first month of both cash rows, as the land switch on Returns has it." : "Land at cost: nothing is added for the land. The land switch on Returns changes it.",
        "IRR is the yearly rate that brings a row to zero, and profit is the row's total. Money in is the total of a row's months below zero, and the multiple is the months above zero over it, as the workbook's Returns tab does."] });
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
      return { name: o.name, tone: V.toneOf(O, o.name), rows: [{ key: "price", label: "Sale price", kind: "money", v: w.t.price / 100 }, { key: "price_sf", label: "Sale price per SF", kind: "sf", v: sf ? w.t.price / 100 / sf : null }, { key: "close", label: "Closing", kind: "text", v: C.monthName(pf.model.dates[w.r.sale_month]) }, { key: "rate", label: "Interest rate", kind: "percent", v: w.t.rate, digits: 2 }, { head: "Cost" }].concat(compareGroups(ctx, w), [{ head: "Returns, land at cost" }], rows(ctx, w, "at_cost", true, true).filter(function (x) { return x.key !== "gross"; }), noLoanRows(w)) };
    }), ret)];
    var W = work(ctx, O.now.inputs, "base"), X = testRun(ctx, O);
    if (W.r.missing) return [bar, V.page(inputs(ctx, O, W, null, X), V.card("plan_results", "Returns", null, el("p", { class: "note bad", id: "no-result", text: "No result: " + W.r.missing + "." })), null)];
    var base = rows(ctx, W, view), last = lastTime(ctx, O.now.inputs, W, view), steps = (window.BudgetPlan || {}).RULES.grid, hard = groupRows(ctx, W)[1].real, pub = published(ctx), left;
    /* the Test column: the option run again on its test values. Everything else on the page stays on the baseline */
    var tested = !X.on ? null : X.W.r.missing ? { problem: "No result: " + X.W.r.missing + "." } : { rows: rows(ctx, X.W, view) };
    left = inputs(ctx, O, W, V.live(base, ret, tested), X);
    if (last) base.filter(function (x) { return x.key === "profit"; })[0].sub = last;
    var landToggle = U.toggle([["at_cost", "Land at cost"], ["at_market", "Land at " + money(W.t.land)]], view, function (k) { st.land = k; ctx.render(); }, "Land view");
    function scenario(which, label) {
      var w = work(ctx, O.now.inputs, which), p = which[0] + "_", max = (cfg.boxes || { months: { max: 12 } }).months.max;
      function f(key, text, kind, low, high) { return { id: "f-" + p + key, label: text, kind: kind, v: W.t[p + key], wrong: function (v) { if (v === "") return "Needs a number."; if (v < low || v > high) return kind === "percent" ? "From " + low * 100 + "% to " + high * 100 + "%." : "From " + low + " to " + high + "."; return kind === "percent" ? C.typedAsShare(v, 0.005) || V.wrongWay(which, key, v) : Math.floor(v) !== v ? "Whole months only." : null; },
        set: function (v) { var q = clone(optionOf(ctx).now.inputs); if (v === pub[p + key]) delete q[p + key]; else q[p + key] = v; O.write(q); },
        back: Math.abs(W.t[p + key] - pub[p + key]) > 1e-9 ? { text: V.text(kind, pub[p + key]), act: function () { var q = clone(optionOf(ctx).now.inputs); delete q[p + key]; O.write(q, { what: label + " " + text.toLowerCase() + ", back to published", box: null }); } } : null }; }
      return V.scenario(ctx, { which: which, label: label, fields: [f("price", "Sale price", "percent", -0.9, 0.5), f("hard", "Hard cost", "percent", -0.5, 1), f("months", "Months to closing", "number", 0, max)], rows: w.r.missing ? [] : rows(ctx, w, view, true), base: base, cfg: ret, problem: w.r.missing ? "No result: " + w.r.missing + "." : null,
        more: function () { return [twoWays(ctx, w, view, "two-" + which), payback(ctx, w, view, "payback-" + which)]; } });
    }
    var cells = steps.map(function (h) { return steps.map(function (s) {
      var q = clone(O.now.inputs); q.u_price = s; q.u_hard = h; q.u_months = 0;
      var w = s === 0 && h === 0 ? W : work(ctx, q, "upside");
      return w.r.missing ? { missing: w.r.missing } : { profit: w.r[view].owner_profit / 100, irr: w.r[view].owner_return };
    }); });
    return [bar, V.page(left, V.card("plan_results", ["Returns", U.tagFor("profit")], landToggle, V.table(ctx, "res-base", base, ret, tested), twoWays(ctx, W, view, "two-base"), payback(ctx, W, view, "payback"), scenario("downside", "Downside"), scenario("upside", "Upside")),
      [V.card("plan_financing", ["Financing", U.tagFor("profit")], null, el("div", { class: "fin2" }, el("div", null, V.sub("The loan"), V.table(ctx, "res-financing", financeRows(ctx, W), ret)),
        el("div", null, V.sub("The bank's view", el("span", { class: "tag notused", text: "not used in profit or returns" })), V.table(ctx, "res-bank", bankRows(ctx, W), ret),
          ctx.data.proforma.bank_view ? null : el("p", { class: "sm mut", id: "bank-later", text: "The bank's own figures show after the next refresh." })))),
        V.grid(ctx, { cells: cells, prices: steps.map(function (s) { return { step: s, text: "$" + C.compact(W.t.price * (1 + s), 2).replace("$", "") }; }), hards: steps.map(function (s) { return { step: s, text: money(hard * (1 + s)) }; }) })],
      [cash(ctx, W, view), tieFold(ctx)])];
  };
})();
