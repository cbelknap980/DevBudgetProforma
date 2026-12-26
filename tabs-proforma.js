/* Pro-forma for a project under construction: what the sale leaves at the price in the price box.
   At a price on the list the money figures are the builder's published ones. At any other price, and for every what-if,
   they come from the page's engine (proforma.js), which is held to the builder within one cent at every list price.
   Returns, money multiples, value today and the grids always come from the engine. */
(function () {
  "use strict";
  var C = window.BudgetCore, U = window.BudgetUI, P = window.BudgetProforma, T = window.BudgetTabs = window.BudgetTabs || {};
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

  // ---------------------------------------------------------------- the price in the box and the what-ifs
  /** { cents, typed, text, problem }: the price every case is worked at. A typed price is kept in the browser until Reset price. */
  function priceOf(ctx) {
    var D = ctx.data, pf = D.proforma, kept = ctx.store().prices[D.id], st = ctx.state;
    if (st.priceText !== undefined && st.priceText !== null) {
      var r = P.checkPrice(st.priceText, pf.rules);
      if (!r.ok) return { cents: null, typed: true, text: st.priceText, problem: r.why };
    }
    var cents = typeof kept === "number" ? kept : pf.opens_on;
    return { cents: cents, typed: typeof kept === "number" && kept !== pf.opens_on, text: st.priceText !== undefined && st.priceText !== null ? st.priceText : C.dollars(cents), problem: "" };
  }
  function setPrice(ctx, cents) {
    ctx.state.priceText = null;
    ctx.mutate(function (s) { if (cents === null || cents === ctx.data.proforma.opens_on) delete s.prices[ctx.data.id]; else s.prices[ctx.data.id] = cents; return s; });
  }
  function typed(ctx, text) {
    ctx.state.priceText = text;
    var r = P.checkPrice(text, ctx.data.proforma.rules);
    if (r.ok) { var cents = Math.round(r.price * 100); ctx.mutate(function (s) { if (cents === ctx.data.proforma.opens_on) delete s.prices[ctx.data.id]; else s.prices[ctx.data.id] = cents; return s; }); }
    ctx.render();
  }
  function whatOf(ctx) { var w = ctx.state.what; return { hard: w.hard || 0, months: w.months || 0, listing: !!w.listing }; }
  function anyWhat(w) { return !!(w.hard || w.months); }

  /** Every case at the price in the box, under both interest rules: rows[case][rule] is a result or { missing }. Kept until the price or a what-if changes. */
  function casesAt(ctx, cents, what) {
    var D = ctx.data, pf = D.proforma, model = pf.model, cfg = pf.rules, st = ctx.state;
    var key = cents + "|" + what.hard + "|" + what.months + "|" + (what.listing ? 1 : 0);
    st.pfCache = st.pfCache || {};
    if (st.pfCache[key]) return st.pfCache[key];
    var settings = Object.assign({}, pf.settings, { price: cents / 100 }), isList = !!pf.cases[String(cents)] && !anyWhat(what), rows = {};
    cfg.cases.forEach(function (c) {
      rows[c.key] = {};
      ["excel", "full"].forEach(function (rule) {
        var r;
        if (isList && ctx.engine.off[cents + "|" + c.key + "|" + rule]) { rows[c.key][rule] = { missing: "the page's own arithmetic and the published numbers disagree here, so it is not shown" }; return; }
        try { r = P.results(model, settings, P.caseOf(model, c, what), rule, cfg); } catch (e) { if (!e.caseError) throw e; rows[c.key][rule] = { missing: e.message }; return; }
        if (isList) {                                        // at a list price the money shown is the builder's published figure
          var pub = pf.cases[String(cents)][c.key][rule];
          if (pub.missing) { rows[c.key][rule] = { missing: pub.missing }; return; }
          Object.keys(pub).forEach(function (k) {
            if (pub[k] !== null && typeof pub[k] === "object") Object.keys(pub[k]).forEach(function (j) { r[k][j] = pub[k][j]; });
            else r[k] = pub[k];
          });
        }
        rows[c.key][rule] = r;
      });
    });
    st.pfCache[key] = { rows: rows, isList: isList, settings: settings };
    return st.pfCache[key];
  }
  function gridsAt(ctx, cents) {
    var D = ctx.data, pf = D.proforma, st = ctx.state, key = "g" + cents;
    st.pfCache = st.pfCache || {};
    if (st.pfCache[key]) return st.pfCache[key];
    var settings = Object.assign({}, pf.settings, { price: cents / 100 }), out = {};
    ["owner", "project"].forEach(function (which) {
      out[which] = {};
      ["at_cost", "at_market"].forEach(function (view) {
        out[which][view] = { excel: P.grid(pf.model, settings, pf.rules, which, view, "excel", "excel"), full: P.grid(pf.model, settings, pf.rules, which, view, "full", "full") };
      });
    });
    st.pfCache[key] = out;
    return out;
  }
  /** The whole dollars shown for a case's profit split, so the parts add up to the total as shown (rounding rule). Values in cents. */
  function wholeParts(r) {
    var w = U.wholeCents, total = w(r.at_cost.profit), before = w(r.at_cost.owner_profit + r.owner_alone), alone = w(r.owner_alone), land = w(r.at_cost.profit - r.at_market.profit);
    return { profit: { at_cost: total, at_market: total - land }, owner: { at_cost: before - alone, at_market: before - alone - land }, partner: total - before, alone: alone };
  }
  T.saleModel = function (ctx) {
    var price = priceOf(ctx), what = whatOf(ctx), pf = ctx.data.proforma;
    var at = price.cents === null ? null : casesAt(ctx, price.cents, what);
    return { price: price, what: what, at: at, lead: pf.lead, other: pf.lead === "excel" ? "full" : "excel" };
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

  // ---------------------------------------------------------------- the sale box on Overview
  T.saleCard = function (ctx, small) {
    var D = ctx.data, pf = D.proforma, M = T.saleModel(ctx), views = pf.rules.land_views;
    var down = pf.rules.cases.filter(function (c) { return c.key === "downside"; })[0];
    function mine(caseKey, view) { var r = M.at && M.at.rows[caseKey][M.lead]; return !r || r.missing ? null : wholeParts(r).owner[view]; }
    function exactOf(caseKey, view) { var r = M.at && M.at.rows[caseKey][M.lead]; return !r || r.missing ? null : r[view].owner_profit; }
    function big(caseKey, view) { var v = mine(caseKey, view); return el("span", { class: "hero mid" + (v !== null && v < 0 ? " neg" : ""), "data-sale": caseKey + "-" + view, title: U.exact(exactOf(caseKey, view)), text: v === null ? MISS : U.usdPlain(v) }); }
    function inline(caseKey, view) { var v = mine(caseKey, view); return el("b", { class: v !== null && v < 0 ? "neg" : null, "data-sale": caseKey + "-" + view, title: U.exact(exactOf(caseKey, view)), text: v === null ? MISS : U.usdPlain(v) }); }
    var list = pf.prices.slice();
    if (M.price.cents !== null && !list.some(function (x) { return x.price === M.price.cents; })) list.push({ price: M.price.cents, label: "Your price", yours: true });
    list.sort(function (a, b) { return a.price - b.price; });
    var rows = list.map(function (x) {
      var at = casesAt(ctx, x.price, { hard: 0, months: 0, listing: false }), b = at.rows.base[M.lead], d = at.rows.downside[M.lead];
      var bw = b.missing ? null : wholeParts(b).owner.at_cost, dw = d.missing ? null : wholeParts(d).owner.at_cost;
      return U.row("click" + (x.price === M.price.cents ? " on" : ""), function () { setPrice(ctx, x.price); ctx.state.what = {}; ctx.render(); },
        el("td", { "data-v": x.price }, usd(x.price), x.label ? el("span", { class: "quiet", text: "  " + x.label }) : null),
        U.num(bw, { cls: bw !== null && bw < 0 ? "neg" : "", why: b.missing }), U.num(dw, { cls: dw !== null && dw < 0 ? "neg" : "", why: d.missing }));
    });
    return el("section", { class: "card ov-sale" },
      el("h3", null, "What the sale leaves you, at ", el("span", { id: "ov-price", text: M.price.cents === null ? "the price typed" : U.usdPlain(M.price.cents) }), M.price.typed ? U.mini("your price", "warn", ctx.W.price_yours) : null, " ", U.tabLink("Change the price", "proforma")),
      M.price.problem ? U.note(M.price.problem, "bad") : null,
      el("div", { class: "sale-pair" },
        el("div", null, big("base", "at_cost"), el("div", { class: "sub", text: "Base case, " + views[0].label.toLowerCase() })),
        el("div", null, big("downside", "at_cost"), el("div", { class: "sub", text: "Downside, " + views[0].label.toLowerCase() + ": " + (down ? "price " + Math.round(down.price_change * 100) + "%, hard cost +" + Math.round(down.hard_change * 100) + "%, " + down.months + " more months" : "") }))),
      el("p", { class: "sub landline" }, views[1].label + ": ", inline("base", "at_market"), " base, ", inline("downside", "at_market"), " downside."),
      // the two big figures and the land line follow the what-if. The table of list prices never does: it shows the published figures
      anyWhat(M.what) ? el("p", { class: "note warn", id: "ov-whatif", text: "A what-if from Pro-forma is on. The figures above include it" + (small && rows.length > 8 ? "." : "; the table below shows each price without it.") }) : null,
      small && rows.length > 8 ? null : U.table("tight prices", [th("Sale price", false, null, "signed"), th("You, base", true, views[0].label + ".", "signed"), th("You, downside", true, views[0].label + ".", "signed")], rows, "ov-prices"));
  };

  // ---------------------------------------------------------------- the tab
  function priceBox(ctx, M) {
    var pf = ctx.data.proforma, step = Math.round(pf.model.steps.price * 100), hardStep = pf.model.steps.hard, what = M.what, st = ctx.state, max = pf.rules.step_buttons.months_max;
    var sched = ctx.data.schedule, later = P.monthsLater(sched.newest.finish, pf.construction_end);
    function bump(by) { if (M.price.cents === null) return; var next = M.price.cents + by; if (next >= pf.rules.price_box.min * 100 && next <= pf.rules.price_box.max * 100) { setPrice(ctx, next); ctx.render(); } }
    function setWhat(k, v) { st.what = Object.assign({}, st.what); st.what[k] = v; if (k === "months") st.what.listing = false; ctx.render(); }
    return el("div", { class: "pricebox" },
      el("div", { class: "pb-row" },
        el("label", { for: "price-box", text: "Sale price" }),
        U.button("−", function () { bump(-step); }, "btn step", "Lower by " + U.usdPlain(step)),
        el("span", { class: "money-in" }, "$", el("input", { id: "price-box", "data-f": "price", type: "text", inputmode: "numeric", autocomplete: "off", value: M.price.text, "aria-invalid": M.price.problem ? "true" : null,
          oninput: function (e) { typed(ctx, e.target.value); }, /* leaving the box tidies the price where it stands. Drawing the page again here would swap the button under the pointer, and the click that took the focus away would be lost */
          onblur: function (e) { if (!M.price.problem && st.priceText !== null && st.priceText !== undefined) { st.priceText = null; e.target.value = C.dollars(M.price.cents); } } })),
        U.button("+", function () { bump(step); }, "btn step", "Raise by " + U.usdPlain(step)),
        U.button("Reset price", function () { setPrice(ctx, null); ctx.render(); }, "btn", "Put the workbook's price back."),
        M.price.typed ? U.mini("your price", "warn") : U.mini("the workbook's price")),
      el("p", { class: "sub" + (M.price.problem ? " bad" : ""), id: "price-says", role: M.price.problem ? "alert" : null, text: M.price.problem || (M.price.typed ? ctx.W.price_yours : ctx.W.price_from_workbook) }),
      el("div", { class: "pb-row whatif" },
        el("span", { class: "pb-group" }, el("span", { class: "pb-label", text: "Try a cost" }),
          U.button("−", function () { setWhat("hard", what.hard - 1); }, "btn step", "Hard cost down by " + U.usdPlain(hardStep * 100)),
          el("span", { class: "pb-val", id: "what-hard", text: what.hard ? (what.hard > 0 ? "+" : "-") + U.usdPlain(Math.abs(what.hard) * hardStep * 100) + " hard cost" : "hard cost as expected" }),
          U.button("+", function () { setWhat("hard", what.hard + 1); }, "btn step", "Hard cost up by " + U.usdPlain(hardStep * 100))),
        el("span", { class: "pb-group" }, el("span", { class: "pb-label", text: "Try a later sale" }),
          U.button("−", function () { setWhat("months", Math.max(0, what.months - 1)); }, "btn step", "One month sooner"),
          el("span", { class: "pb-val", id: "what-months", text: what.months ? "+" + U.days(what.months, "month", "months") + (what.listing ? ", listing too" : "") : "sale as planned" }),
          U.button("+", function () { setWhat("months", Math.min(max, what.months + 1)); }, "btn step", "One month later, up to " + max)),
        U.button("Try the schedule's finish", function () { st.what = Object.assign({}, st.what, { months: Math.min(max, later), listing: later > 0, tried: true }); ctx.render(); }, "btn", "Move the listing and the sale by the months the newest schedule finishes after the money plan's construction end."),
        anyWhat(what) || st.what.tried ? U.button("Reset what-ifs", function () { st.what = {}; ctx.render(); }, "btn") : null),
      st.what.tried ? el("p", { class: "sub", id: "tried-says", text: later > 0
        ? "The newest schedule finishes " + C.usDate(sched.newest.finish) + ", " + U.days(later, "calendar month", "calendar months") + " after the money plan's construction end (" + C.usDate(pf.construction_end) + "), so the listing and the sale move " + U.days(Math.min(max, later), "month", "months") + " later."
        : "The newest schedule finishes " + C.usDate(sched.newest.finish) + ", no later than the money plan's construction end (" + C.usDate(pf.construction_end) + "), so nothing moves." }) : null,
      anyWhat(what) ? U.note("A what-if is on. It changes nothing published and clears on Reset what-ifs and on Reload. The months of a step add to the months a case already has.", "warn") : null);
  }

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
    var pf = ctx.data.proforma, cfg = pf.rules, steps = cfg.grid.steps, g = gridsAt(ctx, M.price.cents)[which][view], lead = g[M.lead], other = g[M.other], target = pf.model.target_return;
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
    return U.card(title, null, el("table", { class: "grid" }, el("thead", null, head), el("tbody", null, rows)));
  }

  T.proforma = function (ctx) {
    var D = ctx.data, pf = D.proforma, cfg = pf.rules, M = T.saleModel(ctx), st = ctx.state, views = cfg.land_views, N = ctx.N;
    var sub = st.pfSub || "cases";
    var base = M.at ? M.at.rows.base[M.lead] : null, ok = base && !base.missing;
    var leadV = ok ? wholeParts(base).owner.at_cost : null;
    var p = D.previous, wasSale = p && p.headline.sale && M.price.cents !== null && !anyWhat(M.what) ? ((p.headline.sale[String(M.price.cents)] || {}).base || {}).at_cost : undefined;
    var unconf = (ctx.checks.filter(function (c) { return c.id === "unconfirmed"; })[0] || { items: [] }).items.map(function (i) { return i.t; });
    var leans = unconf;
    var head = U.lead({ label: (ctx.tabOf("proforma") || {}).lead + ", " + views[0].label.toLowerCase(), big: M.price.problem ? "No result" : leadV === null ? MISS : U.usdOf(leadV, base.at_cost.owner_profit), neg: leadV !== null && leadV < 0,
      title: base && base.missing ? base.missing : null,
      was: M.price.problem ? el("p", { class: "was", text: "Type a price in range to see the cases." }) : anyWhat(M.what) ? el("p", { class: "was", text: "With the what-if below. Published figures are unchanged." })
        : wasSale === undefined ? el("p", { class: "was", text: p ? "The build before has no figure at this price." : "No earlier build to compare with yet." }) : U.was(base.at_cost.owner_profit, wasSale, p.as_of, "money"),
      chips: [el("span", { class: "chip", text: "at " + (M.price.cents === null ? "the price typed" : U.usdPlain(M.price.cents)) }),
        ok ? el("span", { class: "chip", id: "lead-market", title: views[1].explain, text: views[1].label + ": " + U.usdPlain(wholeParts(base).owner.at_market) }) : null,
        leans.length ? U.estMark("These cases lean on: " + leans.join(" • "), "leans on " + C.plural(leans.length, "unconfirmed input", "unconfirmed inputs")) : null],
      explain: (pf.lead === "excel" ? ctx.W.lead_excel : ctx.W.lead_full) + " Every case costs the job at expected cost at completion, " + U.usdPlain(D.headline.expected) + ".",
      side: [priceBox(ctx, M)] });
    var subnav = U.toggle([["cases", "Cases"], ["grids", "Return grids"], ["costs", "Costs and settings"]], sub, function (k) { st.pfSub = k; ctx.render(); }, "Part of Pro-forma");
    if (M.price.problem) return [head, subnav, U.card(null, null, U.note("No results: " + M.price.problem, "bad"))];

    var body;
    if (sub === "cases") {
      var listRows = pf.prices.map(function (x) {
        var at = casesAt(ctx, x.price, { hard: 0, months: 0, listing: false });
        return U.row("click" + (x.price === M.price.cents ? " on" : ""), function () { setPrice(ctx, x.price); ctx.render(); },
          el("td", { "data-v": x.price, "data-price": x.price }, usd(x.price), x.label ? el("span", { class: "quiet", text: "  " + x.label }) : null),
          cfg.cases.map(function (c) { var r = at.rows[c.key][M.lead]; var v = r.missing ? null : wholeParts(r).owner.at_cost; return U.num(v, { cls: v !== null && v < 0 ? "neg" : "", why: r.missing }); }));
      });
      // a case that cannot be worked shows no number, and says why in words
      var noResult = cfg.cases.map(function (c) { var r = M.at.rows[c.key][M.lead]; return r && r.missing ? c.label + ": " + r.missing + "." : null; }).filter(Boolean);
      body = el("div", { class: "pf-cases" },
        U.card("The cases at " + U.usdPlain(M.price.cents), null, noResult.length ? el("p", { class: "note bad", id: "case-problems", text: "No result for " + noResult.join(" ") }) : null, caseTable(ctx, M),
          el("p", { class: "sub casenotes" }, cfg.cases.map(function (c) { return [el("b", { text: c.label + ": " }), c.explain + " "]; })),
          el("p", { class: "sub casenotes" }, "Your profit, " + N.partner + "'s profit and any cost that is yours alone add up to the project profit shown. Point at a number for its cents.")),
        U.card("Your profit at each list price", "Land at your cost. Click a price to put it in the box.",
          anyWhat(M.what) ? el("p", { class: "note warn", id: "list-whatif", text: "A what-if is on. This list shows each price without it." }) : null,
          U.table("tight prices", [th("Sale price", true)].concat(cfg.cases.map(function (c) { return th("You, " + c.label.toLowerCase(), true, c.explain, "signed"); })), listRows, "list-prices")));
    } else if (sub === "grids") {
      var gv = st.gridView || "at_cost", vName = views.filter(function (v) { return v.key === gv; })[0].label;
      body = [el("div", { class: "gridbar" }, U.toggle(views.map(function (v) { return [v.key, v.label]; }), gv, function (k) { st.gridView = k; ctx.render(); }, "Land view"),
          el("span", { class: "sub", text: "Cost moves hard cost, soft cost and contingency together. " + (ctx.W.grid_target || "") + " Target " + C.percent(pf.model.target_return, 0) + ". The grids follow the price in the box; cost and month what-ifs apply to the cases only." })),
        el("div", { class: "two" }, gridCard(ctx, M, "owner", gv, "Your return a year, with the loan. " + vName), gridCard(ctx, M, "project", gv, "The project's return a year, before the loan. " + vName)),
        el("p", { class: "sub" }, pf.lead === "excel" ? cfg.grid.excel : cfg.grid.full, " ", U.how("Return grids"))];
    } else {
      var st2 = pf.staging, stagingWords = st2.pick === "left_out" ? "Left out until quoted. It is listed as a cost not priced yet." : U.usdPlain(st2.amount) + (st2.placeholder ? " (a placeholder until the stager gives a quote)" : "") + ", " + (st2.pick === "llc" ? "a cost of sale of the project, shared through the split" : "your cost alone");
      body = el("div", { class: "two" },
        U.card("What the cases cost the job at", null, U.facts([
          ["Expected cost at completion", usd(D.headline.expected), "The same figure as on Overview and Budget."], ["The budget", usd(D.headline.budget)],
          ["Difference, treated as a cost the loan can pay", usd(D.headline.over, { plus: true })],
          ["Staging", [stagingWords, st2.placeholder && st2.pick !== "left_out" ? U.estMark(st2.note, "placeholder") : null], cfg.staging[st2.pick]],
          ["Land at market value", usd(pf.land.value), pf.land.note], ["Sale date in the money plan", C.usDate(pf.sale_date)], ["Listing date in the money plan", C.usDate(pf.listing_date)],
          ["One more month costs", [usd(pf.month_cost), pf.rate_placeholder ? U.estMark("The loan rate is a placeholder until a bank statement gives the real one.", "placeholder rate") : null]]]),
          U.how("One cost for one job")),
        U.card(ctx.W.differences_title || "Where the app's settings differ", pf.differences.length ? null : "Nothing differs.",
          pf.differences.length ? U.table("tight", [th("Setting"), th("The app", true), th("The workbook", true)], pf.differences.map(function (d) {
            return el("tr", null, td(d.what), d.kind === "money" ? U.num(d.app) : el("td", { class: "num", text: C.percent(d.app, 2) }), d.kind === "money" ? U.num(d.workbook) : el("td", { class: "num", text: C.percent(d.workbook, 2) }));
          }), "differs") : null,
          el("p", { class: "sub", text: "The workbook's own results are rerun at every refresh and must come out to the cent: " + (pf.tie.ok ? C.plural(pf.tie.compared, "figure", "figures") + " compared, all equal." : "NOT equal on " + pf.tie.off.join(", ") + ".") })));
    }
    return [head, subnav, body];
  };
})();
