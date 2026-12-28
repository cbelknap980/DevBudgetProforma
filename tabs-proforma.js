/* Pro-forma for a project under construction: five inputs, what the sale leaves in the base case and the downside, a grid of sale
   price against hard cost, where the sale money goes, what the bank watches and what moves the profit most.
   With every input as published and a price on the list, the money figures are the builder's published ones. Everything typed is
   worked by the page's engine (proforma.js), which is held to the builder within one cent at every list price. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, U = window.BudgetUI, P = window.BudgetProforma, T = window.BudgetTabs = window.BudgetTabs || {};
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

  // ---------------------------------------------------------------- the inputs: what is typed, and what they start at
  function buyerOf(pf) { return (pf.sale_costs || []).filter(function (c) { return c.key === "buyer_commission"; })[0] || null; }
  function startsAt(pf) { var b = buyerOf(pf); return { price: pf.opens_on, hard: pf.model.totals.hard, months: 0, buyer: b ? b.pct : 0, rate: pf.settings.loan_rate === undefined || pf.settings.loan_rate === null ? pf.model.loan.rate : pf.settings.loan_rate }; }
  /** The inputs on screen. The price is kept in the browser until Reset; the other four last until Reset or a reload. */
  function typedNow(ctx) {
    var kept = ctx.store().prices[ctx.data.id], t = Object.assign(startsAt(ctx.data.proforma), ctx.state.typed);
    if (typeof kept === "number") t.price = kept;
    return t;
  }
  function setInput(ctx, key, v) {
    var start = startsAt(ctx.data.proforma);
    if (key === "price") ctx.mutate(function (s) { if (v === start.price) delete s.prices[ctx.data.id]; else s.prices[ctx.data.id] = v; return s; });
    else { ctx.state.typed = Object.assign({}, ctx.state.typed); if (v === start[key]) delete ctx.state.typed[key]; else ctx.state.typed[key] = v; }
  }
  function changed(ctx) { var a = typedNow(ctx), b = startsAt(ctx.data.proforma); return ["price", "hard", "months", "buyer", "rate"].filter(function (k) { return a[k] !== b[k]; }); }
  function resetAll(ctx) { ctx.state.typed = {}; ctx.state.raw = {}; ctx.mutate(function (s) { delete s.prices[ctx.data.id]; return s; }); ctx.render(); }
  T.perSf = function (ctx) { return ctx.store().per === "sf"; };
  T.perToggle = function (ctx) { return U.toggle([["total", "Total $"], ["sf", "$ per SF"]], T.perSf(ctx) ? "sf" : "total", function (k) { ctx.state.raw = {}; ctx.state.deal.raw = {}; ctx.mutate(function (s) { s.per = k; return s; }); ctx.render(); }, "Prices and hard cost in total or per finished square foot"); };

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
  function gridsAt(ctx, t) {
    var pf = ctx.data.proforma, st = ctx.state, key = "g" + [t.price, t.buyer, t.rate].join("|"), out = {};
    st.pfCache = st.pfCache || {};
    if (st.pfCache[key]) return st.pfCache[key];
    var settings = P.typedCase(pf.model, pf.settings, { price: t.price / 100, hard: pf.model.totals.hard, months: 0, buyer: t.buyer, rate: t.rate }, null, pf.sale_costs).settings, model = P.atRate(pf.model, settings);
    ["owner", "project"].forEach(function (which) {
      out[which] = {};
      ["at_cost", "at_market"].forEach(function (view) { out[which][view] = { excel: P.grid(model, settings, pf.rules, which, view, "excel", "excel"), full: P.grid(model, settings, pf.rules, which, view, "full", "full") }; });
    });
    st.pfCache[key] = out;
    return out;
  }
  /** The whole dollars shown for a case's profit split, so the parts add up to the total as shown (rounding rule). Values in cents. */
  function wholeParts(r) {
    var w = U.wholeCents, total = w(r.at_cost.profit), before = w(r.at_cost.owner_profit + r.owner_alone), alone = w(r.owner_alone), land = w(r.at_cost.profit - r.at_market.profit);
    return { profit: { at_cost: total, at_market: total - land }, owner: { at_cost: before - alone, at_market: before - alone - land }, partner: total - before, alone: alone };
  }
  /** A price as a column name: $310K. */
  T.thousands = function (dollars) { return "$" + (Math.round(dollars / 100) / 10).toLocaleString("en-US") + "K"; };
  T.saleModel = function (ctx, plainOnly) {
    var pf = ctx.data.proforma, t = typedNow(ctx);
    if (plainOnly) t = Object.assign(startsAt(pf), { price: t.price });
    return { typed: t, price: { cents: t.price, typed: t.price !== pf.opens_on }, at: runAll(ctx, t), lead: pf.lead, other: pf.lead === "excel" ? "full" : "excel" };
  };

  function returnText(ret, words) {
    if (!ret) return { text: MISS, cls: "missing" };
    if (ret.state === "rate") return { text: C.percent(ret.rate, 1), cls: ret.rate < 0 ? "neg" : "", v: ret.rate };
    if (ret.state === "lost") return { text: words.lost + ": " + U.usdPlain(Math.round(ret.loss * 100)) + " lost, " + (ret.multiple === null ? "no" : ret.multiple.toFixed(2) + "x") + " money multiple", cls: "neg noret", v: null };
    return { text: words.none + ": " + ret.reason, cls: "noret", v: null };
  }
  /** A return in a few words, for the place beside another method's figure: the rate, or that there is none and what was lost. */
  function shortReturn(ret, words) {
    if (!ret) return MISS;
    if (ret.state === "rate") return C.percent(ret.rate, 1);
    if (ret.state === "cannot") return ret.reason;
    var none = words.none.charAt(0).toLowerCase() + words.none.slice(1);
    return ret.state === "lost" ? none + ", " + U.usdPlain(Math.round(ret.loss * 100)) + " lost" : none;
  }
  /** Whether two methods' returns differ enough to show both: two rates more than the rule's points apart, one with a rate and one
   *  without, or two losses more than the rule's dollars apart. `both` is show_both_when in the rules file. */
  function returnsDiffer(a, b, both) {
    if (!a || !b) return false;
    if (a.state === "rate" && b.state === "rate") return Math.abs(a.rate - b.rate) > both.points;
    if (a.state !== b.state) return true;
    return a.state === "lost" && Math.abs(a.loss - b.loss) > both.dollars;
  }
  function multipleText(ret) { return !ret || ret.multiple === null || ret.multiple === undefined ? "" : ret.multiple.toFixed(2) + "x"; }

  // ---------------------------------------------------------------- Overview: the profit, and what the sale leaves at each price
  function neg(v) { return v !== null && v < 0 ? "badt" : null; }
  /** His profit for one case at one price with every other input as published, in cents as shown. */
  function mine(ctx, price, kase, view) {
    var pf = ctx.data.proforma, r = runAll(ctx, Object.assign(startsAt(pf), { price: price })).rows[kase][pf.lead];
    return r.missing ? { v: null, why: r.missing } : { v: wholeParts(r).owner[view], real: r[view].owner_profit };
  }
  function amount(m, kase, view) { return el("span", { class: neg(m.v), "data-sale": kase + "-" + view, title: m.v === null ? m.why : U.exact(m.real), text: m.v === null ? MISS : U.usdPlain(m.v) }); }
  function landAt(pf) { return "land at " + U.usdPlain(pf.land.value); }
  T.profitKey = function (ctx) {
    var pf = ctx.data.proforma, price = T.saleModel(ctx, true).price;
    return U.key({ id: "profit", label: "Your profit at " + U.usdPlain(price.cents), tag: U.tagFor("profit"), value: amount(mine(ctx, price.cents, "base", "at_cost"), "base", "at_cost"),
      second: el("span", { class: "d" }, amount(mine(ctx, price.cents, "downside", "at_cost"), "downside", "at_cost")),
      sub: ["Base, then downside. With " + landAt(pf) + ": ", amount(mine(ctx, price.cents, "base", "at_market"), "base", "at_market"), " and ", amount(mine(ctx, price.cents, "downside", "at_market"), "downside", "at_market")] });
  };
  T.saleCard = function (ctx) {
    var pf = ctx.data.proforma, price = T.saleModel(ctx, true).price, now = runAll(ctx, Object.assign(startsAt(pf), { price: price.cents })).rows.base[pf.lead];
    var list = pf.prices.filter(function (x) { return x.list || x.price === price.cents; }).slice();
    if (!list.some(function (x) { return x.price === price.cents; })) list.push({ price: price.cents, label: "Your price" });
    list.sort(function (a, b) { return a.price - b.price; });
    var small = changed(ctx).filter(function (k) { return k !== "price"; }).length;
    return U.box("sale", { title: "What the sale leaves you", tag: U.tagFor("profit"), corner: U.tabLink("Change the price", "proforma") },
      U.table("tight prices", [th("Sale price", false, null, "signed"), th("Base", true, null, "signed"), th("Downside", true, "Price 10% lower, hard cost 10% higher, sale 3 months later.", "signed"), th("Base, " + landAt(pf), true, null, "signed")], list.map(function (x) {
        return U.row("click" + (x.price === price.cents ? " on" : ""), function () { setInput(ctx, "price", x.price); ctx.render(); }, el("td", { "data-v": x.price, "data-price": x.price, title: x.label }, usd(x.price)),
          [["base", "at_cost"], ["downside", "at_cost"], ["base", "at_market"]].map(function (k) { var m = mine(ctx, x.price, k[0], k[1]); return U.num(m.v, { cls: neg(m.v) || "", why: m.why }); }));
      }), "ov-prices", false, { asIs: true }),
      now.missing ? null : el("p", { class: "sm mut", id: "ov-even" }, "Break-even in the base case is ", usd(now.at_cost.break_even), " with land at your cost."),
      small ? el("p", { class: "note warn", id: "ov-whatif", text: "Inputs changed on Pro-forma are not in this table: it shows each price with everything else as published." }) : null);
  };

  /** One measure across the three cases and both land views. get(result, view) returns { text, cls, title, v, other } or a plain value. */
  function caseTable(ctx, M) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, views = cfg.land_views, N = ctx.N, both = cfg.show_both_when;
    var otherName = M.lead === "excel" ? "fuller interest" : "the workbook's interest rule";
    var head1 = el("tr", null, el("th", { rowspan: "2", text: "With the loan: your money" }), cfg.cases.map(function (c) { return el("th", { colspan: "2", class: "casehead", title: c.explain, text: c.label }); }));
    var head2 = el("tr", null, cfg.cases.map(function (c) { return views.map(function (v) { return el("th", { class: "num viewhead", title: v.explain, text: v.label }); }); }));
    function cell(r, o, view, caseKey, key) {
      if (!r || r.missing) return el("td", { class: "num missing", title: r ? r.missing : null, text: MISS });
      var a = o && !o.missing ? o : null;
      return function (get) {
        var x = get(r, view), y = a ? get(a, view) : null;
        if (x === null || x === undefined) return el("td", { class: "num quiet", text: "" });
        var differs = y && x.v !== null && x.v !== undefined && y.v !== null && y.v !== undefined && Math.abs(x.v - y.v) > (x.kind === "rate" ? both.points : both.dollars * 100) && U.plain(y.text) !== U.plain(x.text);
        // a return with a rate under one method and none under the other, or two losses apart, shows both as well
        var other = differs ? U.plain(y.text) : y && x.ret && y.ret && !(x.ret.state === "rate" && y.ret.state === "rate") && returnsDiffer(x.ret, y.ret, both) ? shortReturn(y.ret, cfg.return) : null;
        return el("td", { class: "num " + (x.cls || ""), title: x.title || null, "data-k": key + "-" + caseKey + "-" + view }, x.text,
          other !== null ? el("span", { class: "beside", title: "The same figure with " + otherName + ".", text: otherName + ": " + other }) : null);
      };
    }
    function row(label, key, get, same, howTerm, cls) {
      var tds = [];
      cfg.cases.forEach(function (c) {
        var r = M.at.rows[c.key][M.lead], o = M.at.rows[c.key][M.other];
        if (same) {
          var one = cell(r, o, "at_cost", c.key, key);
          var node = typeof one === "function" ? one(get) : one;
          node.setAttribute("colspan", "2"); node.classList.add("spans");
          tds.push(node);
        } else views.forEach(function (v) { var one = cell(r, o, v.key, c.key, key); tds.push(typeof one === "function" ? one(get) : one); });
      });
      return el("tr", { class: cls || null, "data-row": key }, el("td", null, howTerm ? U.how(howTerm, label) : label), tds);
    }
    function money(v, title) { return { text: usd(v), cls: v < 0 ? "neg" : "", v: v, title: title }; }
    function shownMoney(shown, real) { return { text: U.usdOf(shown, real), cls: shown < 0 ? "neg" : "", v: real }; }
    function rate(ret) { var t = returnText(ret, cfg.return); return { text: t.text, cls: t.cls, v: t.v, kind: "rate", ret: ret }; }
    function splitText(total, own) { var s = U.split(total, own); return { text: total === 0 ? "$0" : s[0] + " (you " + s[1] + ", " + N.partner + " " + s[2] + ")", v: total }; }
    var anyAlone = cfg.cases.some(function (c) { var r = M.at.rows[c.key][M.lead]; return r && !r.missing && r.owner_alone; });
    var body = [
      row("Project profit after financing", "profit", function (r, v) { return shownMoney(wholeParts(r).profit[v], r[v].profit); }, false, "Project profit after financing"),
      row("Margin on cost", "margin", function (r, v) { return { text: C.percent(r[v].margin, 1), cls: r[v].margin < 0 ? "neg" : "", v: r[v].margin, kind: "rate" }; }, false, "Margin on cost"),
      row("Your profit", "owner", function (r, v) { return shownMoney(wholeParts(r).owner[v], r[v].owner_profit); }, false, "Your profit and the partner's", "strong"),
      row(ctx.W.partner_profit || "The partner's profit", "partner", function (r) { return shownMoney(wholeParts(r).partner, r.partner_profit); }, true, "Your profit and the partner's"),
      anyAlone ? row("Cost that is yours alone", "alone", function (r) { return shownMoney(wholeParts(r).alone, r.owner_alone); }, true, "Cost that is yours alone") : null,
      row("Your return a year", "owner_return", function (r, v) { return rate(r[v].owner_return); }, false, "Return a year", "strong"),
      row("Your money multiple", "owner_multiple", function (r, v) { var m = r[v].owner_return; return { text: multipleText(m), v: m && m.multiple !== null ? m.multiple * 100 : null, kind: "rate" }; }, false, "Money multiple"),
      row("Value today at your discount rate (" + C.percent(pf.model.discount.owner, 0) + ")", "owner_value", function (r, v) { return money(r[v].owner_value_today); }, false, "Value today"),
      row("Interest, against a reserve of " + U.usdPlain(pf.interest_reserve), "interest", function (r) { return money(r.interest, r.interest > pf.interest_reserve ? "Past the interest reserve by " + U.usdPlain(r.interest - pf.interest_reserve) + "." : "Inside the interest reserve."); }, true, "Interest"),
      row("Cash calls before the sale", "calls", function (r) { return splitText(r.calls, r.calls_owner); }, true, "Cash calls before the sale"),
      row("First cash call", "first_call", function (r) { return { text: r.first_call_month === null || r.first_call_month === undefined ? "none" : C.monthName(pf.model.dates[r.first_call_month]), v: null }; }, true, "Cash calls before the sale"),
      row("Cash needed at closing", "closing", function (r) { return splitText(r.closing, r.closing_owner); }, true, "Cash needed at closing"),
      row("Break-even sale price", "break_even", function (r, v) {
        var x = r[v];
        return { text: usd(x.break_even) + (x.break_even_list !== undefined ? " (a list price of " + U.plain(usd(x.break_even_list)) + ")" : ""), v: x.break_even };
      }, false, "Break-even price"),
      el("tr", { class: "section" }, el("td", { colspan: String(1 + cfg.cases.length * 2), text: "Before the loan: the project" })),
      row("Project profit before the loan", "project_profit", function (r, v) { return money(r[v].project_profit); }, false, "Before the loan"),
      row("Project return a year", "project_return", function (r, v) { return rate(r[v].project_return); }, false, "Return a year"),
      row("Project money multiple", "project_multiple", function (r, v) { var m = r[v].project_return; return { text: multipleText(m), v: m && m.multiple !== null ? m.multiple * 100 : null, kind: "rate" }; }, false, "Money multiple"),
      row("Project value today (" + C.percent(pf.model.discount.project, 0) + ")", "project_value", function (r, v) { return money(r[v].project_value_today); }, false, "Value today")
    ];
    return el("table", { class: "cases" }, el("thead", null, head1, head2), el("tbody", null, body));
  }

  function gridCard(ctx, M, which, view, title) {
    var pf = ctx.data.proforma, cfg = pf.rules, steps = cfg.grid.steps, g = gridsAt(ctx, M.typed)[which][view], lead = g[M.lead], other = g[M.other], target = pf.model.target_return;
    var pctText = function (x) { return (x > 0 ? "+" : "") + Math.round(x * 100) + "%"; };
    var head = el("tr", null, el("th", { class: "corner", text: "Cost \\ Price" }), steps.map(function (e) { return el("th", { class: "num", text: pctText(e) }); }));
    var rows = lead.map(function (r, i) {
      return el("tr", null, el("th", { class: "num", text: pctText(steps[i]) }), r.map(function (cellv, j) {
        var o = other[i][j];
        if (cellv.state === "cannot") return el("td", { class: "gcell cannot", title: cellv.reason }, cellv.reason,
          o && o.state !== "cannot" ? el("span", { class: "beside", text: (M.lead === "excel" ? "rerun: " : "shortcut: ") + shortReturn(o, cfg.return) }) : null);
        var t = returnText(cellv, cfg.return), tone = cellv.state !== "rate" ? "loss" : cellv.rate >= target ? "hit" : cellv.rate >= 0 ? "under" : "loss";
        // the other method shows beside the cell wherever the two differ: two rates apart, a rate against none, or two losses apart
        var differs = returnsDiffer(cellv, o, cfg.show_both_when);
        return el("td", { class: "gcell " + tone + (i === 2 && j === 2 ? " mid" : ""), "data-g": which + "-" + view + "-" + i + "-" + j }, t.text,
          differs ? el("span", { class: "beside", text: (M.lead === "excel" ? "rerun: " : "shortcut: ") + shortReturn(o, cfg.return) }) : null);
      }));
    });
    return el("div", null, el("h4", { text: title }), el("table", { class: "grid" }, el("thead", null, head), el("tbody", null, rows)));
  }

  // ---------------------------------------------------------------- the five inputs
  function inputBox(ctx, d, t) {
    var st = ctx.state, raw = st.raw && st.raw[d.key], says = st.bad && st.bad[d.key];
    var box = el("input", { id: "in-" + d.key, "data-f": "in-" + d.key, type: "text", inputmode: "decimal", autocomplete: "off", class: (d.need ? "need" : "") + (says ? " bad" : ""), "aria-invalid": says ? "true" : null, value: raw !== undefined && raw !== null ? raw : d.show(t[d.key]),
      oninput: function (e) {
        var r = d.read(e.target.value);
        st.raw = Object.assign({}, st.raw); st.raw[d.key] = e.target.value;
        st.bad = Object.assign({}, st.bad); if (r.ok) { delete st.bad[d.key]; setInput(ctx, d.key, r.v); } else st.bad[d.key] = r.why;
        ctx.render();
      },
      /* leaving the box tidies it where it stands. Drawing the page again here would swap the button under the pointer, and the click that took the focus away would be lost */
      onblur: function (e) { if (st.raw && !(st.bad && st.bad[d.key])) { delete st.raw[d.key]; e.target.value = d.show(typedNow(ctx)[d.key]); } } });
    return el("div", { class: "inp" + (says ? " bad" : "") }, el("label", { for: "in-" + d.key, text: d.label }), box, el("div", { class: "sm mut", id: "says-" + d.key, role: says ? "alert" : null }, says || d.sub));
  }
  function readNumber(text, low, high, what, make, unit) {
    var n = String(text).replace(/[$,%\s]/g, ""), v = Number(n);
    if (n === "" || !/^-?(\d+\.?\d*|\.\d+)$/.test(n)) return { ok: false, why: "Type a number for " + what + "." };
    v = make(v);
    if (v < low - 1e-9 || v > high + 1e-9) return { ok: false, why: upper(what) + " has to be from " + unit(low) + " to " + unit(high) + "." };
    return { ok: true, v: v };
  }
  function upper(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function profitAt(ctx, t, kase) { var pf = ctx.data.proforma, r = runAll(ctx, t).rows[kase || "base"][pf.lead]; return r.missing ? null : r.at_cost.owner_profit; }
  function inputsCard(ctx, t) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, I = D.insight, house = I && I.house, sf = house && house.finished_sf, per = T.perSf(ctx) && sf, B = cfg.boxes || { hard: { min: 10000, max: 100000000 }, months: { min: 0, max: 12 }, buyer: { min: 0, max: 0.1 }, rate: { min: 0, max: 0.25 } };
    var start = startsAt(pf), buyer = buyerOf(pf), comps = pf.comps, now = profitAt(ctx, t);
    function money(v) { return "$" + C.dollars(Math.round(v) * 100); }
    function perSf(total) { return "$" + L.perSf(total, sf).toFixed(2) + " per finished SF"; }
    function step(change) { var v; if (now === null) return null; v = profitAt(ctx, Object.assign({}, t, change)); return v === null ? null : v - now; }
    var month = t.months < B.months.max ? step({ months: t.months + 1 }) : null, point = step({ buyer: t.buyer + 0.01 }), share = t.hard / start.hard - 1, late = Math.min(B.months.max, P.monthsLater(D.schedule.newest.finish, pf.construction_end));
    var fields = [
      { key: "price", label: "Sale price", show: function (v) { return per ? L.perSf(v / 100, sf).toFixed(2) : C.dollars(v); },
        read: function (x) { return per ? readNumber(x, cfg.price_box.min * 100, cfg.price_box.max * 100, "the sale price", function (v) { return L.fromSf(v, sf) * 100; }, function (v) { return U.usdPlain(v) + " in all"; }) : (function () { var r = P.checkPrice(x, cfg); return r.ok ? { ok: true, v: Math.round(r.price * 100) } : { ok: false, why: r.why }; })(); },
        sub: [sf ? (per ? U.usdPlain(t.price) + " total" : perSf(t.price / 100)) : null, comps ? (sf ? ". " : "") + "Comps " + U.usdPlain(comps.low) + " to " + U.usdPlain(comps.high) + ", " + (comps.middle_name || "middle") + " " + U.usdPlain(comps.middle) + (comps.midpoint ? " (the midpoint)" : "") : null] },
      { key: "hard", label: "Hard cost", show: function (v) { return per ? L.perSf(v, sf).toFixed(2) : C.dollars(Math.round(v * 100)); },
        read: function (x) { return readNumber(x, B.hard.min, B.hard.max, "hard cost", function (v) { var n = per ? L.fromSf(v, sf) : v; return Math.abs(n - start.hard) < 0.5 || (per && L.perSf(start.hard, sf) === v) ? start.hard : n; }, money); },
        sub: [Math.abs(share) < 1e-7 ? "The budget" : (share > 0 ? "+" : "") + C.percent(share, 1) + " against the budget", sf ? ", " + (per ? money(t.hard) + " total" : perSf(t.hard)) : null] },
      { key: "months", label: "Months after " + C.usDate(pf.sale_date), show: String, read: function (x) { var r = readNumber(x, B.months.min, B.months.max, "the months", function (v) { return v; }, String); return r.ok && r.v !== Math.round(r.v) ? { ok: false, why: "Type whole months." } : r; },
        sub: [month === null ? "Whole months, up to " + B.months.max + ". " : ["The next month costs you ", usd(-month), " of profit. "], late > 0 && late !== t.months ? ["The newest schedule finishes " + U.days(late, "month", "months") + " after the money plan's construction end. ", U.button("Use that", function () { setInput(ctx, "months", late); ctx.state.raw = {}; ctx.render(); }, "link", "Move the listing and the sale by the same months")] : null, t.months ? "The listing moves with the sale." : null] },
      buyer ? { key: "buyer", need: buyer.est, label: "Buyer's agent fee", show: function (v) { return +(v * 100).toFixed(3) + "%"; }, read: function (x) { return readNumber(x, B.buyer.min, B.buyer.max, "the fee", function (v) { return Math.abs(v / 100 - start.buyer) < 1e-9 ? start.buyer : v / 100; }, function (v) { return v * 100 + "%"; }); },
        sub: [buyer.est ? U.tag({ kind: "estimate", est: [{ t: "Buyer's agent fee", v: null }] }) : null, " " + U.usdPlain(Math.round(t.price * t.buyer)) + ". Your call when you list.", point === null ? null : [" One more point costs you ", usd(-point)]] } : null,
      { key: "rate", need: pf.rate_placeholder, label: "Loan rate", show: function (v) { return (v * 100).toFixed(2) + "%"; }, read: function (x) { return readNumber(x, B.rate.min, B.rate.max, "the rate", function (v) { return Math.abs(v / 100 - start.rate) < 1e-9 ? start.rate : v / 100; }, function (v) { return v * 100 + "%"; }); },
        sub: [pf.rate_placeholder ? U.tag({ kind: "estimate", est: [{ t: "The loan rate, until the note or a statement gives it", v: null }] }) : null, " ", pf.rate_note || ""] }].filter(Boolean);
    var on = changed(ctx), bad = Object.keys(ctx.state.bad || {}).length > 0, s2 = pf.staging, names = { price: "price", hard: "hard cost", months: "months", buyer: "agent fee", rate: "loan rate" };
    return U.box("inputs", { title: "Change these", cls: "inputs", corner: sf ? T.perToggle(ctx) : null },
      fields.map(function (d) { return inputBox(ctx, d, t); }),
      on.length || bad ? el("div", { class: "typedbar" }, el("span", { class: "sm", id: "typed-says", text: bad ? "Reset puts every box back to its starting number." : "Changed: " + on.map(function (k) { return names[k]; }).join(", ") + ". Only this tab moves." + (on.indexOf("price") !== -1 ? " The price also shows on Overview." : "") }), U.button("Reset", function () { ctx.state.bad = {}; resetAll(ctx); }, "btn small")) : null,
      U.fold("settled", "Already settled", function () { return U.facts([
        house ? ["Houses and size", C.plural(house.units, "house", "houses") + ", " + C.dollars(sf * 100) + " finished SF", house.finished_sf_source, C.dollars(house.gross_sf * 100) + " gross"] : null].concat((pf.sale_costs || []).filter(function (c) { return c.key !== "buyer_commission"; }).map(function (c) {
          return [c.label, [C.percent(c.pct, 1) + ", " + U.usdPlain(Math.round(t.price * c.pct)), c.est ? U.estMark(c.note) : null], c.note, c.est ? null : c.note]; })).concat([
        ["Staging", s2.pick === "left_out" ? "Left out until quoted" : [U.usdPlain(s2.amount), s2.placeholder ? U.estMark(s2.note, "placeholder") : null], s2.note],
        ["Loan", usd(D.loan.amount)], ["Profit split", "You " + C.percent(pf.settings.owner_share, 0) + ", " + ctx.N.partner + " " + C.percent(1 - pf.settings.owner_share, 0)]])); }));
  }

  // ---------------------------------------------------------------- results
  function comingOf(r) { return P.equityOf(r, 0).more; }
  function rateText(ret, cfg) {
    if (!ret) return { text: MISS };
    if (ret.state === "rate") return { text: C.percent(ret.rate, 1), cls: ret.rate < 0 ? "badt" : "", v: ret.rate };
    return { text: ret.state === "lost" ? "Money lost" : "None", cls: "badt", title: U.plain(returnText(ret, cfg.return).text), v: null };
  }
  function resultsCard(ctx, M) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, I = D.insight, E = I && I.equity, both = cfg.show_both_when, sf = I && I.house && I.house.finished_sf, per = T.perSf(ctx) && sf, t = M.typed;
    var cols = ["base", "downside"], R = cols.map(function (k) { return M.at.rows[k][M.lead]; }), O = cols.map(function (k) { return M.at.rows[k][M.other]; });
    var low = E ? runAll(ctx, Object.assign({}, t, { hard: t.hard - E.allowance_left / 100 })).rows : null;
    function cell(i, key, get) {
      var r = R[i], o = O[i];
      if (r.missing) return el("td", { class: "num missing", title: r.missing, "data-k": key + "-" + cols[i], text: MISS });
      var x = get(r, i);
      return el("td", { class: "num " + (x.cls || ""), title: x.title || null, "data-k": key + "-" + cols[i] }, x.text);
    }
    function row(label, key, get, cls) { return el("tr", { class: cls || null, "data-row": key }, el("td", null, label), cell(0, key, get), cell(1, key, get)); }
    /** The same profit with interest worked the other way, where the two are far enough apart to show. */
    function otherWay() {
      if (R.concat(O).some(function (r) { return !r || r.missing; }) || !R.some(function (r, i) { return Math.abs(r.at_cost.owner_profit - O[i].at_cost.owner_profit) > both.dollars * 100; })) return null;
      return el("p", { class: "sm mut", id: "other-way" }, M.lead === "excel" ? "With interest worked out every month from the loan balance instead of " + ctx.N.workbook + "'s shortcut, your profit reads " : "With " + ctx.N.workbook + "'s shortcut on interest, your profit reads ", usd(O[0].at_cost.owner_profit), " and ", usd(O[1].at_cost.owner_profit), ". Every figure both ways is in the detail at the bottom.");
    }
    function money(v, shown) { var s = shown === undefined ? v : shown; return { text: U.usdOf(s, v), cls: s < 0 ? "badt" : "", v: v }; }
    function priceText(v) { return { text: per ? "$" + L.perSf(v / 100, sf).toFixed(2) + " per SF" : usd(v), v: v, title: per ? U.exact(v) : null }; }
    function both2(view) {
      return [row("Your profit", "profit-" + view, function (r) { return money(r[view].owner_profit, wholeParts(r).owner[view]); }, view === "at_cost" ? "first" : "strong"),
        view === "at_cost" && E ? [row([el("b", { text: "Equity required from you, in all" })], "equity", function (r) { return money(E.left_in + comingOf(r), parts(r).total); }, "strong"),
          row([el("span", { class: "in1", text: "Left in when the loan closed" }), " ", U.tagFor("left_in")], "left-in", function (r) { return money(E.left_in, parts(r).left); }, "kid"),
          row(el("span", { class: "in1", text: E.allowance_left ? "Still to come, if all of the " + U.usdPlain(E.allowance_left) + " allowance left is spent" : "Still to come" }), "coming", function (r) { return money(comingOf(r), parts(r).more); }, "kid"),
          E.allowance_left ? row(el("span", { class: "in1", text: "Still to come, if none of it is" }), "coming-none", function (r, i) { var x = low[cols[i]][M.lead]; return x.missing ? { text: "not worked out", title: x.missing } : money(comingOf(x)); }, "kid") : null] : null,
        view === "at_cost" && !E ? row("Your cash calls and cash at closing", "coming", function (r) { return money(comingOf(r)); }) : null,
        row("Return a year (IRR)", "irr-" + view, function (r) { var x = rateText(r[view].owner_return, cfg); x.kind = "rate"; return x; }),
        row("Money back per dollar in", "multiple-" + view, function (r) { return { text: multipleText(r[view].owner_return) || MISS, v: r[view].owner_return.multiple, kind: "rate" }; }),
        row("Break-even price", "even-" + view, function (r) { return priceText(r[view].break_even); }),
        view === "at_cost" ? [row("Project margin on cost", "margin", function (r) { return { text: C.percent(r.at_cost.margin, 1), cls: r.at_cost.margin < 0 ? "badt" : "", v: r.at_cost.margin, kind: "rate" }; }),
          row(["Interest", el("span", { class: "sm mut", text: " against a " + U.usdPlain(pf.interest_reserve) + " reserve" })], "interest", function (r) { return { text: usd(r.interest), cls: r.interest > pf.interest_reserve ? "badt" : "", v: r.interest }; })] : null];
    }
    function parts(r) { var total = L.whole(E.left_in + comingOf(r)), left = L.whole(E.left_in); return { total: total * 100, left: left * 100, more: (total - left) * 100 }; }
    var down = cfg.cases.filter(function (c) { return c.key === "downside"; })[0], n = I && I.interest, p = D.previous, was = p && p.headline.sale && M.at.isList ? ((p.headline.sale[String(M.price.cents)] || {}).base || {}).at_cost : undefined;
    var miss = cols.map(function (k, i) { return R[i].missing ? (k === "base" ? "Base: " : "Downside: ") + R[i].missing + "." : null; }).filter(Boolean);
    return U.box("results", { title: "Results at " + U.usdPlain(M.price.cents), tag: U.tagFor("profit"), corner: was !== undefined && was !== null && !R[0].missing ? U.was(R[0].at_cost.owner_profit, was, p.as_of, "money") : null },
      miss.length ? el("p", { class: "note bad", id: "case-problems", text: "No result. " + miss.join(" ") }) : null,
      el("table", { class: "results2", id: "pf-results" }, el("thead", null, el("tr", null, th(""), th("Base", true), th("Downside", true))), el("tbody", null, both2("at_cost"),
        el("tr", { class: "section" }, el("td", { colspan: "3", text: "The same, counting your land at " + U.usdPlain(pf.land.value) })), both2("at_market"))),
      el("p", { class: "sm mut", text: "Downside: price " + Math.round(down.price_change * 100) + "%, hard cost +" + Math.round(down.hard_change * 100) + "%, " + down.months + " more months, all at once." }), otherWay(),
      E ? el("p", { class: "sm mut", id: "equity-note" }, U.tabLink(null, "proforma", "hidden"), "Your records have you at ", usd(E.in_today), " in today", E.more_today ? [", ", usd(Math.abs(E.more_today)), E.more_today > 0 ? " more" : " less", " than what you left in when the loan closed"] : null, ".", E.owed_by_bank ? [" The bank still owes you ", usd(E.owed_by_bank), E.owed_not_confirmed ? [", ", usd(E.owed_not_confirmed), " of it not confirmed"] : null, "."] : null) : null,
      n ? el("p", { class: "sm mut", id: "interest-note" }, "Interest charged so far is ", usd(n.charged), n.expected_by ? [". " + upper(ctx.N.workbook) + " expected ", usd(n.expected_by.v), " by " + C.usDate(n.expected_by.date)] : null, n.expected_this_month ? [" and ", usd(n.expected_this_month.v), " by " + C.usDate(n.expected_this_month.date)] : null, ".") : null);
  }

  // ---------------------------------------------------------------- the grid
  var MEASURES = [["profit", "Your profit"], ["cash", "Cash still to come"], ["irr", "Return a year"]];
  function gridBox(ctx, M) {
    var pf = ctx.data.proforma, cfg = pf.rules, st = ctx.state, t = M.typed, measure = st.measure || "profit", land = st.land || "at_cost", hard0 = pf.model.totals.hard, sf = ctx.data.insight && ctx.data.insight.house && ctx.data.insight.house.finished_sf, per = T.perSf(ctx) && sf;
    var S = cfg.sensitivity || { hard: [-0.05, 0, 0.05, 0.1, 0.15] }, down = cfg.cases.filter(function (c) { return c.key === "downside"; })[0], cur = t.hard / hard0 - 1;
    S.hard.forEach(function (s) { if (Math.abs(s - cur) < 5e-7) cur = s; });          // a cost on one of the steps is that step, so its cell is the one outlined
    var prices = P.priceAxis(pf.prices.filter(function (x) { return x.list; }).map(function (x) { return x.price / 100; }), t.price / 100, down.price_change), hards = P.hardAxis(S.hard, cur);
    var vals = hards.map(function (h) { return prices.map(function (p) {
      var r = runAll(ctx, Object.assign({}, t, { price: P.roundCents(p), hard: h === cur ? t.hard : hard0 * (1 + h) })).rows.base[M.lead];
      if (r.missing) return { missing: r.missing };
      if (measure === "profit") return { v: wholeParts(r).owner[land], real: r[land].owner_profit };
      if (measure === "cash") return { v: comingOf(r), real: comingOf(r) };
      var x = r[land].owner_return; return { v: x.state === "rate" ? x.rate : -1, text: rateText(x, cfg).text, title: U.plain(returnText(x, cfg.return).text) };
    }); });
    var most = 0; vals.forEach(function (r) { r.forEach(function (c) { if (!c.missing) most = Math.max(most, Math.abs(c.v)); }); });
    function tint(v) { var a = most ? Math.min(1, Math.abs(measure === "irr" ? Math.max(-1, Math.min(1, v)) : v / most)) : 0; return measure === "cash" ? "rgba(244,114,48," + (v ? 0.08 + a * 0.38 : 0).toFixed(3) + ")" : v < 0 ? "rgba(214,58,53," + (0.07 + a * 0.38).toFixed(3) + ")" : "rgba(37,125,224," + (0.07 + a * 0.38).toFixed(3) + ")"; }
    function near(a, b) { return Math.abs(a - b) < 0.005; }
    var downPrice = P.roundCents(t.price / 100 * (1 + down.price_change)) / 100, downHard = cur + down.hard_change;
    return U.box("grid", { title: "Sensitivity: sale price against hard cost", tag: U.tagFor("profit"), corner: U.toggle(MEASURES, measure, function (k) { st.measure = k; ctx.render(); }, "What the grid shows") },
      el("div", { class: "cardbar" }, U.toggle([["at_cost", "Land at your cost"], ["at_market", "Land at " + U.usdPlain(pf.land.value)]], land, function (k) { st.land = k; ctx.render(); }, "Land view"), measure === "cash" ? el("span", { class: "sm mut", text: "Land does not change cash still to come." }) : null),
      el("table", { class: "heat", id: "heat" }, el("thead", null, el("tr", null, th("Hard cost"), prices.map(function (p) { return el("th", { "data-price": p, text: per ? "$" + L.perSf(p, sf).toFixed(0) + " per SF" : T.thousands(p) }); }))),
        el("tbody", null, hards.map(function (h, i) {
          return el("tr", null, el("th", { "data-hard": h, title: U.usdPlain(Math.round(hard0 * (1 + h) * 100)) }, per ? "$" + L.perSf(hard0 * (1 + h), sf).toFixed(0) + " per SF" : h === 0 ? "Budget" : (h > 0 ? "+" : "") + +(h * 100).toFixed(1) + "%"), prices.map(function (p, j) {
            var c = vals[i][j], isNow = near(p, t.price / 100) && h === cur, isDown = near(p, downPrice) && Math.abs(h - downHard) < 1e-9;
            if (c.missing) return el("td", { class: "cannot", title: c.missing, text: "none" });
            var props = U.clickable("click" + (isNow ? " now" : isDown ? " down" : ""), function () { ctx.state.raw = {}; setInput(ctx, "price", P.roundCents(p)); setInput(ctx, "hard", h === cur ? t.hard : h === 0 ? hard0 : hard0 * (1 + h)); ctx.render(); });
            props.style = "background:" + tint(c.v); props["data-cell"] = i + "-" + j; props["data-v"] = c.real === undefined ? c.v : c.real; props.title = (c.title || U.exact(c.real)) + (isNow ? ". The inputs on screen." : isDown ? ". The downside's price and cost." : ". Click to put this price and cost in the boxes.");
            return el("td", props, c.text || (c.v <= -50000 ? "-" : "") + "$" + (Math.abs(c.v) >= 99950000 ? C.compact(Math.abs(c.v), 2) : Math.round(Math.abs(c.v) / 100000) + "K"));
          }));
        }))),
      el("p", { class: "sm mut", text: "Outlined: the inputs on screen" + (hards.some(function (h) { return Math.abs(h - downHard) < 1e-9; }) ? ", and dashed, the downside's price and cost before its " + down.months + " extra months" : "") + "." + (t.months ? " Every cell sells " + U.days(t.months, "month", "months") + " later, as typed." : "") }));
  }

  // ---------------------------------------------------------------- where the sale money goes, what moves it, what the bank watches
  var PIECES = { hard: ["Hard cost", "#257de0"], before: ["Before construction", "#5a9be8"], soft: ["Soft cost and contingency", "#8dbdf3"], over: ["Over the budget", "#ec4647"], loan: ["Loan interest and fee", "#c3dbf8"], selling: ["Agents, title, staging", "#f2a600"], partner: ["", "#aab3c0"], owner: ["", "#00a37f"], short: ["Shortfall", "#b3261e"] };
  function moneyBox(ctx, M) {
    var D = ctx.data, pf = D.proforma, t = M.typed, w;
    var c = P.typedCase(pf.model, pf.settings, { price: t.price / 100, hard: t.hard, months: t.months, buyer: t.buyer, rate: t.rate }, null, pf.sale_costs);
    try { w = P.saleMoney(pf.model, c.settings, c.kase, M.lead, pf.sale_costs); } catch (e) { if (!e.caseError) throw e; return U.box("sale_money", { title: "Where the sale money goes" }, U.note("No result: " + e.message)); }
    var shown = L.parts(w.rows.map(function (r) { return r.v; }), L.whole(w.price)), share = pf.settings.owner_share;
    function name(r) { return r.key === "partner" ? ctx.N.partner + "'s " + C.percent(1 - share, 0) + " of the profit" : r.key === "owner" ? "Yours, " + C.percent(share, 0) + " of the profit" : r.key === "over" && r.v < 0 ? "Under the budget" : PIECES[r.key][0]; }
    var sum = w.rows.reduce(function (a, r) { return a + Math.max(0, r.v); }, 0);
    return U.box("sale_money", { title: "Where the sale money goes, base case", tag: U.tagFor("profit") }, el("div", { class: "stackbar", "aria-hidden": "true" }, w.rows.filter(function (r) { return r.v > 0; }).map(function (r) { return el("i", { style: "width:" + (r.v / sum * 100).toFixed(3) + "%;background:" + PIECES[r.key][1], "data-t": name(r) + "\n" + U.usdPlain(r.v) }); })),
      el("table", { class: "tight", id: "sale-money" }, el("tbody", null, w.rows.map(function (r, i) {
        return el("tr", { "data-piece": r.key }, el("td", null, el("i", { class: "sq", style: "background:" + PIECES[r.key][1] }), name(r), r.key === "short" ? el("span", { class: "sm mut" }, "  you ", usd(Math.round(r.owner * 100)), ", " + ctx.N.partner + " ", usd(Math.round(r.partner * 100))) : null), el("td", { class: "num b" + (r.v < 0 ? " badt" : ""), title: U.exact(r.v), "data-v": r.v, text: U.dollarsOf(shown[i]) }), el("td", { class: "num mut", text: C.percent(r.v / w.price, 1) }));
      }).concat([el("tr", { class: "total" }, td("Sale price"), el("td", { class: "num", title: U.exact(w.price), text: U.usdPlain(w.price) }), td("", "num"))]))),
      (D.proforma.settings.owner_alone || []).length ? U.note("A cost that is yours alone comes out of your part after this split.") : null);
  }
  function movesBox(ctx, M) {
    var pf = ctx.data.proforma, t = M.typed, list = pf.rules.moves;
    if (!list) return null;
    var got = P.moves(pf.model, pf.settings, { price: t.price / 100, hard: t.hard, months: t.months, buyer: t.buyer, rate: t.rate }, list, M.lead, pf.sale_costs).sort(function (a, b) { return Math.abs(b.v || 0) - Math.abs(a.v || 0); }), most = Math.max.apply(null, got.map(function (m) { return Math.abs(m.v || 0); }).concat([1]));
    return U.box("moves_profit", { title: "What moves your profit most", tag: U.tagFor("profit") }, got.map(function (m) {
      return el("div", { class: "mover", "data-move": m.key }, el("div", { class: "track" }, m.missing ? null : el("i", { class: m.v > 0 ? "up" : null, style: "width:" + (Math.abs(m.v) / most * 100).toFixed(2) + "%" })), el("span", { text: m.label }), el("b", { class: m.missing ? "mut" : m.v < 0 ? "badt" : "goodt", title: m.missing || U.exact(m.v), "data-v": m.missing ? null : m.v, text: m.missing ? "no result" : U.usdPlain(m.v, { plus: true }) }));
    }), el("p", { class: "sm mut", text: "Each one alone, against the inputs on screen, base case. Counting the land moves the profit and not these amounts." }));
  }
  function bankBox(ctx, M) {
    var D = ctx.data, B = D.insight && D.insight.bank, Ln = D.loan, t = M.typed, r = M.at.rows.base[M.lead], d = M.at.rows.downside[M.lead], g = D.proforma.rules.guideline;
    if (!B) return U.box("bank_watch", { title: "What the bank watches" }, T.later());
    function row(key, name, now, reads) { return el("tr", { "data-watch": key }, el("td", null, name), el("td", { class: "num b" }, now), el("td", { class: "mut" }, reads)); }
    return U.box("bank_watch", { title: "What the bank watches", howMore: g ? el("p", { text: g.text + " (" + g.source + ")." }) : null }, el("table", { class: "tight", id: "bank-watch" }, el("thead", null, el("tr", null, th("Test"), th("Now", true), th("Beside it"))), el("tbody", null,
      B.finished_value ? row("ltv", ["Loan to value, on the bank's " + U.usdPlain(B.finished_value) + " appraisal ", U.tag({ kind: "record", source: D.insight.source_names.lender || ctx.N.lender })], C.percent(Ln.amount / B.finished_value, 0), "At " + U.usdPlain(t.price) + " it is " + C.percent(Ln.amount / t.price, 0) + "." + (g ? " " + g.text + "." : "")) : null,
      row("slack", ["Loan money left after priced overruns ", U.tagFor("slack_after")], usd(B.slack), C.percent(B.slack_share, 1) + " of what is left on the contract"),
      row("contingency", ["Contingency left ", U.tagFor("contingency")], usd(B.contingency_left), C.percent(B.contingency_left / B.contingency_original, 0) + " of it left, with " + C.percent(B.contract_pct, 0) + " of the contract billed"),
      row("reserve", ["Interest reserve against interest expected ", U.tagFor("interest_forecast")], [usd(B.reserve), " / ", r.missing ? MISS : usd(r.interest)], (B.runs_out_at ? "Runs out near a " + C.percent(B.runs_out_at, 1) + " rate in the published base case. " : "") + (d.missing ? "" : "The downside expects " + U.usdPlain(d.interest) + (d.interest > B.reserve ? ", past the reserve" : ""))),
      B.inspection ? row("inspection", ["Work done, bank inspection of " + C.usDate(B.inspection.date) + " ", U.tagFor("bank_word")], B.inspection.pct + "%", C.percent(B.inspection.billed_pct, 1) + " of the contract was billed at " + B.inspection.draw) : null)));
  }

  // ---------------------------------------------------------------- the detail
  function gapBody(ctx) {
    var E = ctx.data.insight.equity;
    function table(id, parts, coming, title) {
      var short = coming + E.loan_left - parts.reduce(function (t, p) { return t + p.v; }, 0);
      return el("div", null, el("h4", { text: title }), U.table("tight", [th("From the loan money left to the cash still to come"), th("Amount", true)], [el("tr", null, td("Loan money left, after priced overruns, turned around"), U.num(-E.loan_left))].concat(parts.map(function (p) { return el("tr", { "data-gap": p.key }, td(p.label), U.num(p.v)); })).concat(Math.abs(short) > 1 ? [el("tr", { "data-gap": "apart" }, el("td", { class: "missing" }, "Not explained by the parts above"), U.num(short))] : []).concat([el("tr", { class: "total" }, td("Cash calls and cash at closing, you and " + ctx.N.partner), U.num(coming))]), id));
    }
    return el("div", { class: "two" }, table("gap", E.gap_parts, E.calls_total, "If all of the allowance left is spent"), table("gap-none", E.gap_parts_unspent, E.calls_total_unspent, "If none of it is"));
  }
  function detailBox(ctx, M) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, views = cfg.land_views, N = ctx.N, st = ctx.state;
    return U.box("pf_detail", { title: "The detail behind the pro-forma", tag: U.tagFor("profit") },
      U.fold("all-cases", "Every case and every measure, " + N.partner + "'s part included", function () { return [caseTable(ctx, M), el("p", { class: "sub casenotes" }, cfg.cases.map(function (c) { return [el("b", { text: c.label + ": " }), c.explain + " "]; })),
        el("p", { class: "sub casenotes" }, "Your profit, " + N.partner + "'s profit and any cost that is yours alone add up to the project profit shown. Point at a number for its cents.")]; }),
      U.fold("list-prices", "Your profit at each list price, in all three cases", function () {
        return U.table("tight prices", [th("Sale price", true)].concat(cfg.cases.map(function (c) { return th("You, " + c.label.toLowerCase(), true, c.explain, "signed"); })).concat([th("Where the price comes from")]), pf.prices.map(function (x) {
          return el("tr", { "data-list-price": x.price }, el("td", { "data-v": x.price }, usd(x.price), el("span", { class: "quiet", text: "  " + x.label })), cfg.cases.map(function (c) { var m = mine(ctx, x.price, c.key, "at_cost"); return U.num(m.v, { cls: neg(m.v) || "", why: m.why }); }), td(x.source, "quiet"));
        }), "list-prices", false, { asIs: true }); }),
      U.fold("return-grids", "Return grids, as in " + N.workbook, function () {
        var gv = st.gridView || "at_cost", vName = views.filter(function (v) { return v.key === gv; })[0].label;
        return [el("div", { class: "gridbar" }, U.toggle(views.map(function (v) { return [v.key, v.label]; }), gv, function (k) { st.gridView = k; ctx.render(); }, "Land view"),
          el("span", { class: "sub", text: "Cost moves hard cost, soft cost and contingency together. " + (ctx.W.grid_target || "") + " Target " + C.percent(pf.model.target_return, 0) + ". The grids follow the price, the agent fee and the loan rate typed; typed hard cost and months apply to the cases only." })),
          el("div", { class: "two" }, gridCard(ctx, M, "owner", gv, "Your return a year, with the loan. " + vName), gridCard(ctx, M, "project", gv, "The project's return a year, before the loan. " + vName)), el("p", { class: "sub" }, pf.lead === "excel" ? cfg.grid.excel : cfg.grid.full, " ", U.how("Return grids"))]; }),
      D.insight && D.insight.equity ? U.fold("gap", "Why cash still to come is not the loan money left on Draws and loan", function () { return gapBody(ctx); }) : null,
      U.fold("settings", "What the cases cost the job at, and where the app differs from " + N.workbook, function () {
        var st2 = pf.staging, stagingWords = st2.pick === "left_out" ? "Left out until quoted. It is listed as a cost not priced yet." : U.usdPlain(st2.amount) + (st2.placeholder ? " (a placeholder until the stager gives a quote)" : "") + ", " + (st2.pick === "llc" ? "a cost of sale of the project, shared through the split" : "your cost alone");
        return el("div", { class: "two" },
        el("div", null, el("h4", { text: "What the cases cost the job at" }), U.facts([
          ["Expected cost at completion", usd(D.headline.expected), "The same figure as on Overview and Budget."], ["The budget", usd(D.headline.budget)],
          ["Difference, treated as a cost the loan can pay", usd(D.headline.over, { plus: true })],
          ["Staging", [stagingWords, st2.placeholder && st2.pick !== "left_out" ? U.estMark(st2.note, "placeholder") : null], cfg.staging[st2.pick]],
          ["Land at market value", usd(pf.land.value), pf.land.note], ["Sale date in the money plan", C.usDate(pf.sale_date)], ["Listing date in the money plan", C.usDate(pf.listing_date)],
          ["One more month costs", [usd(pf.month_cost), pf.rate_placeholder ? U.estMark("The loan rate is a placeholder until a bank statement gives the real one.", "placeholder rate") : null]]]),
          U.how("One cost for one job")),
        el("div", null, el("h4", { text: ctx.W.differences_title || "Where the app's settings differ" }), pf.differences.length ? null : U.note("Nothing differs."),
          pf.differences.length ? U.table("tight", [th("Setting"), th("The app", true), th("The workbook", true)], pf.differences.map(function (d) {
            return el("tr", null, td(d.what), d.kind === "money" ? U.num(d.app) : el("td", { class: "num", text: C.percent(d.app, 2) }), d.kind === "money" ? U.num(d.workbook) : el("td", { class: "num", text: C.percent(d.workbook, 2) }));
          }), "differs") : null,
          el("p", { class: "sub", text: "The workbook's own results are rerun at every refresh and must come out to the cent: " + (pf.tie.ok ? C.plural(pf.tie.compared, "figure", "figures") + " compared, all equal." : "NOT equal on " + pf.tie.off.join(", ") + ".") }))); }));
  }

  T.proforma = function (ctx) {
    var bad = ctx.state.bad && Object.keys(ctx.state.bad)[0], M = T.saleModel(ctx);
    var inputs = inputsCard(ctx, M.typed);
    if (bad) return [el("div", { class: "pf3" }, inputs, U.box("results", { title: "No results" }, el("p", { class: "note bad", id: "no-result", text: ctx.state.bad[bad] })))];
    return [el("div", { class: "pf3" }, el("div", { class: "stack" }, inputs, movesBox(ctx, M)), el("div", { class: "stack" }, resultsCard(ctx, M), bankBox(ctx, M)), el("div", { class: "stack" }, gridBox(ctx, M), moneyBox(ctx, M))), detailBox(ctx, M)];
  };
})();
