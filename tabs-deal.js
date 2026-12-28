/* Pro-forma for a project in planning: does it work at the comps, the five inputs that matter with the rest folded under them, what
   the deal leaves with a builder partner, a grid of sale price against hard cost, what a bank would ask first, and saved options to compare. The arithmetic is deal.js and the list of inputs and results is the rules file the data carries. What is typed is kept
   in the browser as it is typed, one deal for each project in planning. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, S = window.BudgetStore, U = window.BudgetUI, Dl = window.BudgetDeal, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, th = U.th, td = U.td;
  var VERDICT = { STRONG: "good", PASS: "good", "THIN MARGIN": "warn", FAIL: "bad" };

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function stamp() { return new Date().toISOString().replace(/\.\d+Z$/, "Z"); }
  function optionsOf(ctx) { return ctx.store().options[ctx.data.id] || []; }
  /** The deal on screen: what was typed, or the starting inputs when nothing has been. */
  function working(ctx) {
    var kept = ctx.store().deals[ctx.data.id];
    return kept || { inputs: ctx.data.deal.seed, from: "" };
  }
  /** Where the deal on screen was opened from: a saved option, or the starting inputs. */
  function sourceOf(ctx, w) {
    var o = w.from ? S.find(ctx.store(), ctx.data.id, w.from) : null;
    return o ? { name: o.name, inputs: o.inputs, option: true } : { name: ctx.W.deal_seed || "Starting inputs", inputs: ctx.data.deal.seed, option: false };
  }
  /** Changes not saved as an option: the inputs are neither the starting inputs nor those of any saved option. */
  function unsavedIn(store, D, inputs) {
    return !S.sameInputs(inputs, D.deal.seed) && !(store.options[D.id] || []).some(function (o) { return S.sameInputs(o.inputs, inputs); });
  }
  function unsaved(ctx) { return unsavedIn(ctx.store(), ctx.data, working(ctx).inputs); }
  function keep(ctx, inputs, from) {
    var D = ctx.data;
    return ctx.mutate(function (s) { s.deals[D.id] = { inputs: clone(inputs), from: from || "", changed: unsavedIn(s, D, inputs) }; return s; });
  }
  /** Put a whole set of inputs on screen. With no inputs the deal goes back to following the starting inputs. */
  function put(ctx, inputs, from) {
    var D = ctx.data, st = ctx.state.deal;
    st.raw = {};
    if (inputs) keep(ctx, inputs, from);
    else ctx.mutate(function (s) { delete s.deals[D.id]; return s; });
    st.view = "deal";
  }

  // ---------------------------------------------------------------- typing
  /** A stored input as the box shows it: percents as typed on the workbook, money with commas. */
  function shown(d, v) {
    if (v === "" || v === null || v === undefined) return "";
    if (typeof v !== "number") return String(v);
    if (d.kind === "percent") return String(+(v * 100).toFixed(6));
    if (d.kind === "money") return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return d.kind === "number" && Math.abs(v) >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 6 }) : String(v);
  }
  function withUnit(d, v) {
    var t = shown(d, v);
    return t === "" ? "blank" : typeof v !== "number" ? t : d.kind === "percent" ? t + "%" : d.kind === "money" ? "$" + t : t;
  }
  /** What a box holds, as the engine takes it. Text that is not a number is kept as typed, so the check can name the input. */
  function parse(d, text) {
    var t = String(text).replace(/[$,%\s]/g, "");
    if (t === "") return "";
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return String(text);
    return d.kind === "percent" ? Number(t) / 100 : Number(t);
  }
  function typedIn(ctx, d, text) {
    var st = ctx.state.deal, w = working(ctx), inputs = clone(w.inputs);
    st.raw = st.raw || {};
    st.raw[d.key] = text;
    inputs[d.key] = d.kind === "yesno" ? text : parse(d, text);
    ctx.say("");
    keep(ctx, inputs, w.from);
    ctx.render();
  }

  // ---------------------------------------------------------------- results as text
  function retText(irr, R) {
    if (!irr) return { text: U.MISSING, cls: "missing" };
    if (irr.state === "rate") return { text: C.percent(irr.rate, 1), cls: irr.rate < 0 ? "neg" : "" };
    if (irr.state === "lost") return { text: R.lost + ": " + U.usdPlain(Math.round(irr.loss * 100)) + " lost", cls: "neg noret" };
    return { text: R.none + (irr.reason ? ": " + irr.reason : ""), cls: "noret" };
  }
  function verdictPill(v, rules, small) {
    var tip = (rules.verdicts || {})[v] || null;
    return small ? U.mini(v, VERDICT[v] || "", tip) : U.pill(VERDICT[v] || "plain", v, tip);
  }
  /** One result as a table cell. attrs: what the browser tests find the cell by. */
  function cell(kind, v, rules, attrs) {
    var c = el("td", attrs || null), none = v === null || v === undefined;
    if (kind === "return") { var r = retText(v, rules.return); c.className = "num " + r.cls; c.textContent = r.text; return c; }
    if (kind === "text") { c.className = "num"; if (VERDICT[v]) U.add(c, verdictPill(v, rules, true)); else c.textContent = none ? "" : String(v); return c; }
    c.className = "num" + (!none && v < 0 ? " neg" : "");
    if (none) { c.className = "num missing"; c.textContent = "not worked out"; return c; }
    if (kind === "money") U.add(c, U.usd(Math.round(v * 100)));
    else if (kind === "money2") c.textContent = (v < 0 ? "-" : "") + "$" + Math.abs(v).toFixed(2);
    else if (kind === "multiple") c.textContent = v.toFixed(2) + "x";
    else if (kind === "percent") c.textContent = C.percent(v, 1);
    else c.textContent = String(v);
    return c;
  }
  function labelCell(row) { return el("td", { class: "rowlabel", title: row.explain || null, text: row.label }); }

  // ---------------------------------------------------------------- the five main inputs
  var MAIN = ["units", "sf", "price_unit", "hard_sf", "land"], NAMES = { units: "Houses to sell", sf: "Finished SF each", price_unit: "Sale price each", hard_sf: "Hard cost", land: "Land value" };
  function n(v) { return typeof v === "number" ? v : v === "" || v === null || v === undefined ? 0 : Number(v); }
  function priceOf(inputs) { return n(inputs.price_unit) || n(inputs.price_sf) * n(inputs.sf); }
  function mainKeys(rules) { return rules.main || MAIN; }
  function dollars(v) { return "$" + C.dollars(Math.round(v) * 100); }
  function perText(v) { return "$" + v.toFixed(2) + " per finished SF"; }
  /** An input still at the value that was filled in for it, with where that value came from. */
  function filledFor(ctx, w, key) {
    var D = ctx.data.deal, t = (D.filled || {})[key], one = {}, two = {};
    if (!t) return null;
    one[key] = w.inputs[key]; two[key] = D.seed[key];
    return S.sameInputs(one, two) ? t : null;
  }
  function dealTag(ctx, w) {
    var D = ctx.data.deal, by = {}, est;
    D.rules.inputs.forEach(function (d) { by[d.key] = d.label; });
    est = Object.keys(D.filled || {}).filter(function (k) { return filledFor(ctx, w, k); }).map(function (k) { return { t: by[k] || k, v: null }; });
    return est.length ? U.tag({ kind: "estimate", est: est }) : U.tag({ kind: "calculated", from: [D.source || ctx.W.deal_seed || "the starting inputs"] });
  }
  /** The units a main input is typed in: what one of them is worth in the engine's own input. */
  function wayOf(ctx, key, inputs) {
    var per = T.perSf(ctx), sf = n(inputs.sf), all = n(inputs.units) * sf;
    if (key === "price_unit") return per && sf ? { show: priceOf(inputs) / sf, back: function (v) { return v * sf; }, two: true, other: dollars(priceOf(inputs)) + " a house" } : { show: priceOf(inputs) || "", back: function (v) { return v; }, other: sf ? perText(priceOf(inputs) / sf) : "" };
    if (key === "hard_sf" && (inputs.hard_sf === "" || inputs.hard_sf === null)) return { show: "", back: function (v) { return per || !sf ? v : v / sf; }, other: "" };
    if (key === "hard_sf") return per || !sf ? { show: n(inputs.hard_sf), back: function (v) { return v; }, two: true, other: sf ? dollars(n(inputs.hard_sf) * sf) + " a house" : "" } : { show: Math.round(n(inputs.hard_sf) * sf), back: function (v) { return v / sf; }, other: "A house, " + perText(n(inputs.hard_sf)) };
    if (key === "land") return per && all ? { show: n(inputs.land) / all, back: function (v) { return v * all; }, two: true, other: dollars(n(inputs.land)) + " in all" } : { show: inputs.land, back: function (v) { return v; }, other: all ? "In all, " + perText(n(inputs.land) / all) : "" };
    return { show: inputs[key], back: function (v) { return v; }, other: "" };
  }
  function mainField(ctx, key, w, bad) {
    var st = ctx.state.deal, d = ctx.data.deal.rules.inputs.filter(function (x) { return x.key === key; })[0], raw = (st.raw || {})[key], way = wayOf(ctx, key, w.inputs), id = "in-" + key, fill = filledFor(ctx, w, key);
    function show() { var x = wayOf(ctx, key, working(ctx).inputs); return x.show === "" || isNaN(x.show) ? shown(d, working(ctx).inputs[key]) : x.two ? x.show.toFixed(2) : shown(d, x.show); }
    var box = el("input", { id: id, "data-f": id, "data-key": key, type: "text", inputmode: "decimal", autocomplete: "off", class: ((fill ? "need" : "") + (bad ? " bad" : "")).trim() || null, "aria-invalid": bad ? "true" : null, value: raw !== undefined ? raw : show(),
      oninput: function (e) {
        var now = working(ctx), inputs = clone(now.inputs), v = parse(d, e.target.value);
        st.raw = st.raw || {}; st.raw[key] = e.target.value;
        inputs[key] = typeof v === "number" ? wayOf(ctx, key, now.inputs).back(v) : v;
        if (key === "price_unit") inputs.price_sf = "";
        ctx.say(""); keep(ctx, inputs, now.from); ctx.render();
      },
      onblur: function (e) { if (st.raw) delete st.raw[key]; e.target.value = show(); } });
    return el("div", { class: "inp" + (bad ? " bad" : "") }, el("label", { for: id, text: NAMES[key] || d.label }), box,
      el("div", { class: "sm mut", id: "says-" + key, role: bad ? "alert" : null }, bad || [fill ? [U.tag({ kind: "estimate", est: [{ t: fill, v: null }] }), " "] : null, way.other, fill ? (way.other ? ". " : "") + fill + "." : null]));
  }
  function mainCard(ctx, w, run) {
    var rules = ctx.data.deal.rules, bad = {}, main = mainKeys(rules), rest, filled, blank;
    if (!run.ok) run.problems.forEach(function (p) { if (!bad[p.key]) bad[p.key] = p.message; });
    /* the price a square foot is the same input as the sale price each: the switch above types either one */
    main = main.concat(["price_sf"]);
    rest = rules.inputs.filter(function (d) { return main.indexOf(d.key) === -1; });
    filled = rest.filter(function (d) { return filledFor(ctx, w, d.key); }).length;
    blank = rest.filter(function (d) { var v = w.inputs[d.key]; return !d.required && (v === "" || v === null || v === undefined); }).length;
    if (rest.some(function (d) { return bad[d.key]; })) ctx.state.open["f:more-inputs"] = true;
    return U.box("deal_inputs", { title: "The five that matter", cls: "inputs", corner: T.perToggle(ctx) }, mainKeys(rules).map(function (k) { return mainField(ctx, k, w, bad[k] || (k === "price_unit" ? bad.price_sf : null)); }),
      U.fold("more-inputs", rest.length + " more inputs, " + (rest.some(function (d) { return bad[d.key]; }) ? "some still to fill in" : "already filled in"), function () { return [el("p", { class: "sm mut", text: (filled ? C.plural(filled, "is an estimate", "are estimates") + ", marked below. " : "") + (blank ? C.plural(blank, "is", "are") + " blank and can stay blank. " : "") + "The rest come from " + (ctx.data.deal.source || "the starting inputs") + "." }), form(ctx, w, bad, main)]; }));
  }

  // ---------------------------------------------------------------- the rest of the form
  function field(ctx, d, w, bad) {
    var st = ctx.state.deal, raw = (st.raw || {})[d.key], v = w.inputs[d.key], id = "in-" + d.key, box;
    if (d.kind === "yesno") {
      box = el("select", { id: id, "data-f": id, "data-key": d.key, class: bad ? "bad" : null, onchange: function (e) { typedIn(ctx, d, e.target.value); } },
        /* a blank reads as a blank: the box never shows Yes for an answer nobody gave */
        (v === "Yes" || v === "No" ? [] : [""]).concat(["Yes", "No"]).map(function (o) { var op = el("option", { value: o, text: o === "" ? "Pick one" : o }); if (v === o || (o === "" && v !== "Yes" && v !== "No")) op.selected = true; return op; }));
    } else {
      box = el("input", { id: id, "data-f": id, "data-key": d.key, type: "text", inputmode: "decimal", autocomplete: "off", class: bad ? "bad" : null, "aria-invalid": bad ? "true" : null,
        placeholder: d.required ? "" : "optional", value: raw !== undefined ? raw : shown(d, v),
        oninput: function (e) { typedIn(ctx, d, e.target.value); },
        onblur: function (e) { if (st.raw) delete st.raw[d.key]; e.target.value = shown(d, working(ctx).inputs[d.key]); } });
    }
    return el("div", { class: "frow" + (bad ? " bad" : ""), title: bad || null }, el("label", { for: id, text: d.label }), box, el("span", { class: "unit", text: d.kind === "money" && d.unit === "$" ? "$" : d.unit || "" }),
      filledFor(ctx, w, d.key) ? el("div", { class: "fill-note sm mut" }, U.tag({ kind: "estimate", est: [{ t: filledFor(ctx, w, d.key), v: null }] }), " " + filledFor(ctx, w, d.key)) : null, bad ? el("div", { class: "fill-note sm badt", text: bad }) : null);
  }
  function form(ctx, w, bad, main) {
    var rules = ctx.data.deal.rules;
    return el("div", { class: "dealform", id: "deal-form" }, rules.groups.map(function (g) {
      var mine = rules.inputs.filter(function (d) { return d.group === g && main.indexOf(d.key) === -1; });
      if (!mine.length) return null;
      return el("fieldset", { class: "fgroup" }, el("legend", { text: g }), mine.map(function (d) { return field(ctx, d, w, bad[d.key]); }));
    }));
  }

  // ---------------------------------------------------------------- results
  /** Every result of the workbook's own list, building alone and with the partner. */
  function everyResult(ctx, run) {
    var rules = ctx.data.deal.rules, st = ctx.state.deal, cols = rules.columns, part = st.part || "results";
    function head() { return [th("")].concat(cols.map(function (c) { return th(c.label, true, c.explain); })); }
    function rows(list, pick, mark) {
      return list.map(function (row) {
        return el("tr", { "data-row": row.key }, labelCell(row), cols.map(function (c) {
          var src = pick(run[c.key]), has = Object.prototype.hasOwnProperty.call(src, row.key);
          var attrs = {}; attrs[mark] = c.key + "-" + row.key;
          return has ? cell(row.kind, src[row.key], rules, attrs) : el("td", attrs);
        }));
      });
    }
    var body = part === "results"
      ? [el("table", { class: "tight results", id: "deal-results" }, el("thead", null, el("tr", null, head())), el("tbody", null, rows(rules.results, function (c) { return c; }, "data-r"))),
        el("h4", { class: "subhead", text: "Downside test" }),
        el("table", { class: "tight results", id: "deal-downside" }, el("thead", null, el("tr", null, head())), el("tbody", null, rows(rules.downside, function (c) { return c.downside; }, "data-d"))),
        rules.downside_note ? el("p", { class: "sub", id: "deal-downside-note", text: rules.downside_note }) : null]
      : [el("table", { class: "tight results", id: "deal-snapshot" }, el("thead", null, el("tr", null, head())), el("tbody", null, rows(rules.snapshot, function (c) { return c.snapshot; }, "data-s"))),
        el("p", { class: "sub", text: rules.model_check })];
    return [
      el("div", { class: "cardbar" }, U.toggle([["results", "Results and downside"], ["snapshot", "Deal snapshot and model check"]], part, function (k) { st.part = k; ctx.render(); }, "Which results"), U.how("Verdict", "How the verdict is set")),
      body, el("p", { class: "sub", text: rules.simplified })];
  }

  // ---------------------------------------------------------------- does it work
  /** Working out the break-even prices takes many runs, so an answer is kept until an input changes. */
  function openingOf(ctx, inputs) {
    var D = ctx.data.deal, st = ctx.state.deal, key = JSON.stringify(Object.assign({}, inputs, { price_unit: 0, price_sf: 0 }));
    if (!st.openAt || st.openAt.key !== key) st.openAt = { key: key, got: Dl.opening(Dl.withPrice(inputs, priceOf(inputs) || 1), compsNow(ctx, inputs), D.rules) };
    return st.openAt.got;
  }
  function compsNow(ctx, inputs) { var D = ctx.data.deal; return Dl.compsFor(D.comps, n(inputs.sf), (D.rules.opening || {}).size_within || 0); }
  function sizesOf(comps) { var l = ((comps && comps.sizes) || []).map(function (c) { return C.dollars(c.sf * 100); }); return l.length > 1 ? l.slice(0, -1).join(", ") + " and " + l[l.length - 1] : l.join(""); }
  function about(v) { return v === null || v === undefined ? el("b", { text: "no price" }) : el("b", null, U.usdOf(Math.round(v / 1000) * 100000, Math.round(v * 100))); }
  function verdictCard(ctx, w, run) {
    var D = ctx.data, deal = D.deal, rules = deal.rules, comps = compsNow(ctx, w.inputs), src = sourceOf(ctx, w), same = S.sameInputs(w.inputs, src.inputs), words = rules.opening || {}, o, says, sub;
    if (!run.ok) return el("section", { class: "card verdict", id: "lead-deal" }, el("div", { class: "k", text: "Does it work?" }), el("div", { class: "v big", text: "No result" }), el("p", { class: "note bad", id: "lead-problem", text: run.problems[0].message }));
    o = openingOf(ctx, w.inputs);
    says = o.verdict ? (words[o.verdict] || {}).label || { works: "Works", thin: "Thin", not: "Not at today's comps" }[o.verdict] : deal.comps ? (words.no_comps || {}).label || "No comps for this size" : "No comps to measure against";
    sub = [el("span", null, "Each house has to sell for about ", el("span", { id: "need-even" }, about(o.break_even)), " for you to break even and ", el("span", { id: "need-margin" }, about(o.at_margin)), " for a " + C.percent(o.min_margin, 0) + " margin on cost."),
      comps ? el("span", { id: "comps-say" }, " The comps" + (comps.sf ? " for a house of about " + C.dollars(comps.sf * 100) + " finished SF" : "") + " say ", U.usdPlain(comps.low * 100), " to ", U.usdPlain(comps.high * 100), priceOf(w.inputs) > comps.high ? ", so the price in the box is above every one." : priceOf(w.inputs) < comps.low ? ", so the price in the box is below every one." : ".")
        : deal.comps ? el("span", { id: "comps-say" }, " The comps on file are for houses of " + sizesOf(deal.comps) + " finished SF, not this size, so nothing here says what it would sell for.") : null,
      el("span", { id: "need-down" }, " In the downside you break even at ", about(o.down_break_even), comps && o.down_break_even !== null ? o.down_break_even > comps.high ? ", above every comp." : o.down_break_even > comps.middle ? ", above the middle comp." : o.down_break_even < comps.low ? ", below every comp." : ", inside the comps." : ".")];
    return el("section", { class: "card verdict", id: "lead-deal", "data-verdict": o.verdict }, el("div", { class: "hd" }, el("div", { class: "k", text: "Does it work?" }), dealTag(ctx, w), el("div", { class: "sp" }, U.how("Does it work"))),
      el("div", { class: "v big " + ({ works: "goodt", thin: "warnt", not: "badt" }[o.verdict] || ""), text: says }), el("p", { class: "vsub" }, sub),
      same ? el("p", { class: "sm mut", text: src.option ? "This is the option " + src.name + " as saved." : comps && comps.source ? "Comps from " + comps.source + ". Land counts at its value in every number here, so part of a loss is land value and not cash." : "These are the starting inputs." }) : wasLine(ctx, w, src, rules));
  }
  function wasLine(ctx, w, src, rules) {
    var base = Dl.run(src.inputs, rules), was = base.ok ? Math.round(base.partner.profit * 100) : null;
    return el("p", { class: "sm mut", id: "deal-was" }, src.option ? "The option " + src.name + " as saved leaves you " : "The starting inputs leave you ", was === null ? "no result" : el("b", null, U.usd(was)), was === null ? "." : ", base case with a partner.");
  }

  // ---------------------------------------------------------------- what it leaves, by price and by hard cost
  function profitText(v) { return el("span", { class: v < 0 ? "badt" : null, title: U.exact(Math.round(v * 100)), text: U.usdPlain(Math.round(v * 100)) }); }
  function keyResults(ctx, run, w) {
    var rules = ctx.data.deal.rules, r = run.partner, R = rules.return;
    function line(label, key, a, b, cls) { return el("tr", { "data-row": key, class: cls || null }, el("td", { text: label }), el("td", { class: "num", "data-k": key + "-base" }, a), el("td", { class: "num", "data-k": key + "-downside" }, b)); }
    function ret(irr) { var t = retText(irr, R); return el("span", { class: t.cls === "" ? null : "badt", title: t.text, text: irr && irr.state === "rate" ? t.text : irr && irr.state === "lost" ? "Money lost" : "None" }); }
    function times(m) { return m === null || m === undefined ? U.MISSING : m.toFixed(2) + "x"; }
    var cash = Dl.cashIn(r.peak, w.inputs), clear = n(w.inputs.land) - n(w.inputs.land_owed);
    return U.box("deal_results", { title: "Results with a builder partner", tag: dealTag(ctx, w) }, el("table", { class: "results2", id: "deal-key" }, el("thead", null, el("tr", null, th(""), th("Base", true), th("Downside", true))), el("tbody", null,
      line("Your profit", "profit", profitText(r.profit), profitText(r.downside.profit), "first"),
      line("Cash and land you put in", "peak", U.usd(Math.round(r.peak * 100)), U.usd(Math.round(r.downside.peak * 100))),
      cash !== null ? line("Cash you bring", "cash", U.usd(Math.round(cash * 100)), U.usd(Math.round(Dl.cashIn(r.downside.peak, w.inputs) * 100))) : null,
      line("Return a year (IRR)", "irr", ret(r.irr), ret(r.downside.irr)),
      line("Money back per dollar in", "multiple", times(r.multiple), times(r.downside.irr.multiple)),
      line("Project margin on cost", "margin", el("span", { class: r.margin < 0 ? "badt" : null, text: C.percent(r.margin, 1) }), el("span", { class: r.downside.margin < 0 ? "badt" : null, text: C.percent(r.downside.margin, 1) })))),
      el("p", { class: "sm mut" }, "Loan ", U.usd(Math.round(r.snapshot.loan * 100)), " and interest ", U.usd(Math.round(r.snapshot.interest * 100)), " in the base case. Downside: price " + C.percent(n(w.inputs.d_price), 0) + ", hard cost +" + C.percent(n(w.inputs.d_hard), 0) + ", " + n(w.inputs.d_months) + " more months."),
      n(w.inputs.land_owed) ? el("p", { class: "sm mut", id: "land-owed-note" }, "The " + U.usdPlain(n(w.inputs.land_owed) * 100) + " mortgage on the land is paid off when the construction loan closes, and the job then needs that much more from you in cash. ",
        clear >= 0 ? "That leaves " + U.usdPlain(clear * 100) + " of the land as yours" + (w.inputs.return_first === "No" ? ", and only that much of it goes into the split with your partner." : ".")
          : "The land is worth " + U.usdPlain(-clear * 100) + " less than its mortgage here, and you bring that in cash too.") : null,
      U.fold("every-result", "Every result, building alone too", function () { return everyResult(ctx, run); }));
  }
  /** The prices the tables run over: the comps, the typed price, and steps above the top comp. */
  function pricesFor(ctx, inputs) {
    var D = ctx.data.deal, comps = compsNow(ctx, inputs), G = D.rules.grid || { hard: [-0.2, -0.1, 0, 0.1], prices: [1.15, 1.25, 1.35] }, now = priceOf(inputs), list = [], out = [];
    if (comps) list = [[comps.low, "comps, low"], [comps.middle, "comps, middle"], [comps.high, "comps, high"]].concat(G.prices.map(function (f) { return [Math.round(comps.high * f / 10000) * 10000, ""]; }));
    else if (D.comps) list = [0.8, 0.9, 1.1, 1.2].map(function (f) { return [Math.round(now * f / 10000) * 10000, ""]; });
    else list = [[now * 0.9, ""], [now * 1.1, ""], [now * 1.2, ""]];
    list.push([now, "on screen"]);
    list.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (x) { var last = out[out.length - 1]; if (last && Math.abs(last[0] - x[0]) < 0.5) { if (x[1]) last[1] = last[1] && last[1] !== "on screen" ? last[1] : x[1]; } else out.push(x.slice()); });
    return { list: out, hard: G.hard, now: now };
  }
  function perHouse(ctx, v, inputs) { return T.perSf(ctx) && n(inputs.sf) ? "$" + (v / n(inputs.sf)).toFixed(0) + " per SF" : dollars(v); }
  function setInputs(ctx, change) { var w = working(ctx); ctx.state.deal.raw = {}; keep(ctx, Object.assign(clone(w.inputs), change), w.from); ctx.render(); }
  function priceCard(ctx, w) {
    var D = ctx.data.deal, P2 = pricesFor(ctx, w.inputs);
    return U.box("deal_prices", { title: "Your profit by sale price", tag: dealTag(ctx, w) }, U.table("tight prices", [th(T.perSf(ctx) ? "Price per SF" : "Price a house"), th("Base", true), th("Downside", true)], P2.list.map(function (x) {
      var r = Dl.run(Dl.withPrice(w.inputs, x[0]), D.rules), on = Math.abs(x[0] - P2.now) < 0.5;
      return U.row("click" + (on ? " on" : ""), function () { setInputs(ctx, { price_unit: x[0], price_sf: "" }); }, el("td", { "data-price": x[0] }, perHouse(ctx, x[0], w.inputs), x[1] ? el("span", { class: "sm mut", text: "  " + x[1] }) : null),
        el("td", { class: "num" }, r.ok ? profitText(r.partner.profit) : U.MISSING), el("td", { class: "num" }, r.ok ? profitText(r.partner.downside.profit) : U.MISSING));
    }), null, true, { asIs: true }), el("p", { class: "sm mut", text: "Click a price to put it in the box." }));
  }
  function heatCard(ctx, w) {
    var D = ctx.data.deal, P2 = pricesFor(ctx, w.inputs), hard = n(w.inputs.hard_sf), most = 1;
    var vals = P2.hard.map(function (h) { return P2.list.map(function (x) { var r = Dl.run(Object.assign(Dl.withPrice(w.inputs, x[0]), { hard_sf: hard * (1 + h) }), D.rules); if (r.ok) most = Math.max(most, Math.abs(r.partner.profit)); return r.ok ? r.partner.profit : null; }); });
    return U.box("deal_grid", { title: "Your profit: sale price against hard cost", tag: dealTag(ctx, w) }, el("table", { class: "heat", id: "deal-heat" }, el("thead", null, el("tr", null, th("Hard cost"), P2.list.map(function (x) { return el("th", { text: T.perSf(ctx) ? perHouse(ctx, x[0], w.inputs) : T.thousands(x[0]) }); }))),
      el("tbody", null, P2.hard.map(function (h, i) { return el("tr", null, el("th", { title: (h ? (h > 0 ? "+" : "") + Math.round(h * 100) + "% " : "As typed, ") + perText(hard * (1 + h)) }, T.perSf(ctx) ? "$" + (hard * (1 + h)).toFixed(0) + " per SF" : dollars(hard * (1 + h) * n(w.inputs.sf))), P2.list.map(function (x, j) {
        var v = vals[i][j], now = h === 0 && Math.abs(x[0] - P2.now) < 0.5;
        if (v === null) return el("td", { class: "cannot", text: "none" });
        var props = U.clickable("click" + (now ? " now" : ""), function () { setInputs(ctx, { price_unit: x[0], price_sf: "", hard_sf: hard * (1 + h) }); });
        props.style = "background:" + (v < 0 ? "rgba(214,58,53," : "rgba(37,125,224,") + (0.07 + Math.abs(v) / most * 0.38).toFixed(3) + ")"; props["data-cell"] = i + "-" + j; props["data-v"] = Math.round(v * 100); props.title = U.exact(Math.round(v * 100));
        return el("td", props, (v < 0 ? "-" : "") + "$" + (Math.abs(v) >= 999500 ? C.compact(Math.abs(v) * 100, 2) : Math.round(Math.abs(v) / 1000) + "K"));
      })); }))), el("p", { class: "sm mut", text: "Hard cost " + (T.perSf(ctx) ? "per finished SF" : "a house") + ", at the typed cost and " + P2.hard.filter(Boolean).map(function (h) { return (h > 0 ? "+" : "") + Math.round(h * 100) + "%"; }).join(", ") + ". Every cell is the base timeline, with the partner." }));
  }
  function bankCard(ctx, w, run) {
    var D = ctx.data.deal, o = openingOf(ctx, w.inputs), b = Dl.bankAsks(w.inputs, run.partner, o, compsNow(ctx, w.inputs)), g = D.guideline;
    function line(key, name, v, reads) { return el("tr", { "data-watch": key }, el("td", { text: name }), el("td", { class: "num b" }, v === null || v === undefined ? U.MISSING : v), el("td", { class: "mut" }, reads)); }
    function pct(x, d) { return x === null || x === undefined ? null : C.percent(x, d === undefined ? 1 : d); }
    return U.box("deal_bank", { title: "What a bank would ask first", tag: dealTag(ctx, w), howMore: g ? el("p", { text: g.text + " (" + g.source + ")." }) : null }, el("table", { class: "tight", id: "deal-bank" }, el("thead", null, el("tr", null, th("Test"), th("Here", true), th("Beside it"))), el("tbody", null,
      line("ltv", "Loan to value", pct(b.ltv), g ? g.text + "." : "The loan against what the houses sell for."),
      line("ltc", "Loan to total cost", pct(b.ltc), "The rest is yours and your partner's to bring, land included."),
      line("even", "Break-even against the top comp", b.over_top === null || b.over_top === undefined ? null : pct(Math.abs(b.over_top)) + (b.over_top > 0 ? " above" : " below"), "Below the comps is where you want it."),
      line("contingency", "Contingency on hard cost", pct(b.contingency, 0), "Set in the inputs."),
      line("presold", "Houses sold before they are built", "None on file", "A presale makes the loan easier to get."))));
  }

  // ---------------------------------------------------------------- saving and opening
  function saveAs(ctx, name, then) {
    var D = ctx.data, w = working(ctx), st = ctx.state.deal;
    name = String(name || "").trim();
    if (!name) { st.saveSays = "Give the option a name first."; return ctx.render(); }
    function done(mode) {
      var r = null;
      ctx.mutate(function (s) { r = S.saveOption(s, D.id, name, w.inputs, stamp(), mode); if (!r.ok) return null; r.store.deals[D.id] = { inputs: clone(w.inputs), from: r.name, changed: false }; return r.store; });
      if (!r.ok) { st.saveSays = r.why; return; }
      st.saveSays = ""; st.name = "";
      ctx.say("Saved as the option " + r.name + ".");
      if (r.replaced) ctx.offerUndo("The option " + r.name + " was replaced.", function () { ctx.mutate(function (s) { return S.restoreOption(s, D.id, r.replaced); }); });
      if (then) then();
    }
    if (S.find(ctx.store(), D.id, name)) {
      return ctx.ask("An option called " + S.find(ctx.store(), D.id, name).name + " is already saved", "Replace it with the deal on screen, or keep both? Keep both saves this one under the next free name.",
        [{ label: "Replace it", act: function () { done("replace"); }, kind: "primary" }, { label: "Keep both", act: function () { done("both"); } }, { label: "Cancel" }]);
    }
    done();
    ctx.render();
  }
  /** Open a saved option or the starting inputs. Over changes not saved as an option it asks first. */
  function openOver(ctx, what, inputs, from) {
    var D = ctx.data, before = ctx.store().deals[D.id] ? clone(ctx.store().deals[D.id]) : null;
    function go() { put(ctx, inputs, from); ctx.say("Opened " + what + "."); }
    if (!unsaved(ctx)) { go(); return ctx.render(); }
    ctx.ask("The deal on screen has changes not saved as an option", "Opening " + what + " replaces it. Save it as an option first, discard it, or cancel.", [
      { label: "Save, then open", kind: "primary", act: function () {
        var w = working(ctx), src = sourceOf(ctx, w), r = null;
        ctx.mutate(function (s) { r = S.saveOption(s, D.id, src.option ? src.name + ", changed" : "Typed deal", w.inputs, stamp(), "both"); return r.ok ? r.store : null; });
        go();
        if (r && r.ok) ctx.say("The typed deal was saved as the option " + r.name + ". Opened " + what + ".");
      } },
      { label: "Discard and open", kind: "danger", act: function () {
        go();
        if (before) ctx.offerUndo("The typed deal was discarded.", function () { ctx.state.deal.raw = {}; ctx.mutate(function (s) { s.deals[D.id] = before; return s; }); });
      } },
      { label: "Cancel" }]);
  }

  function dealBar(ctx, w) {
    var D = ctx.data, st = ctx.state.deal, src = sourceOf(ctx, w), dirty = unsaved(ctx), n = optionsOf(ctx).length, view = st.view || "deal";
    var same = S.sameInputs(w.inputs, src.inputs);
    return el("div", { class: "dealbar" },
      U.toggle([["deal", "The deal"], ["options", "Saved options (" + n + ")"]], view, function (k) { st.view = k; ctx.render(); }, "Deal or saved options"),
      el("span", { class: "from", id: "deal-from" }, same ? "On screen: " : "Opened from: ", el("b", { text: src.name }), src.option ? " (saved option)" : ""),
      dirty ? el("span", { class: "minipill warn", id: "deal-unsaved", title: "What is typed is kept in this browser, but it is not one of your saved options.", text: "changes not saved as an option" }) : null,
      el("span", { class: "spacer" }),
      el("label", { class: "sr", for: "option-name", text: "Name for the option" }),
      el("input", { id: "option-name", "data-f": "optname", type: "text", class: "nameinput", placeholder: "Name this option", maxlength: "60", value: st.name || "",
        oninput: function (e) { st.name = e.target.value; }, onkeydown: function (e) { if (e.key === "Enter") saveAs(ctx, st.name); } }),
      U.button("Save as an option", function () { saveAs(ctx, st.name); }, "btn primary", "Keeps these inputs under a name, in this browser."),
      U.button("Open the starting inputs", function () { openOver(ctx, "the starting inputs", null, ""); }, "btn", D.deal.seed_note || null),
      st.saveSays ? el("span", { class: "says bad", id: "save-says", role: "alert", text: st.saveSays }) : null);
  }
  // the id the tests look for
  function seedButtonId(bar) { var b = bar.querySelectorAll("button.btn"); if (b.length) b[b.length - 1].id = "open-seed"; if (b.length > 1) b[b.length - 2].id = "option-save"; return bar; }

  // ---------------------------------------------------------------- saved options and compare
  function quick(run, rules, colKey) {
    if (!run.ok) return { ret: "no results", verdict: null, v: null };
    var c = run[colKey], r = retText(c.irr, rules.return);
    return { ret: r.text, verdict: c.verdict, v: c.irr.state === "rate" ? c.irr.rate : null };
  }
  function optionsCard(ctx) {
    var D = ctx.data, rules = D.deal.rules, st = ctx.state.deal, list = optionsOf(ctx), max = (rules.options || {}).compare_max || 4;
    var chosen = (st.compare || []).filter(function (n) { return S.find(ctx.store(), D.id, n); });
    st.compare = chosen;
    if (!list.length) return U.card("Saved options", null, U.note("No option is saved yet. Type a deal, name it and press Save as an option."), U.how("Saved options"));
    var rows = list.map(function (o) {
      var run = Dl.run(o.inputs, rules), on = chosen.indexOf(o.name) !== -1, renaming = st.renaming === o.name;
      var tick = el("input", { type: "checkbox", class: "opt-compare", "aria-label": "Compare " + o.name, onchange: function (e) {
        st.compareSays = "";
        if (e.target.checked) {
          if (chosen.length >= max) { st.compareSays = "Compare shows up to " + max + " options. Untick one first."; }
          else chosen.push(o.name);
        } else chosen.splice(chosen.indexOf(o.name), 1);
        ctx.render();
      } });
      tick.checked = on;
      var name = renaming
        ? el("td", null, el("input", { type: "text", class: "nameinput", "data-f": "rename", "aria-label": "New name for " + o.name, maxlength: "60", value: st.renameText === undefined ? o.name : st.renameText,
            oninput: function (e) { st.renameText = e.target.value; }, onkeydown: function (e) { if (e.key === "Enter") rename(); if (e.key === "Escape") { st.renaming = null; ctx.render(); } } }),
            U.button("Save name", rename, "btn small rename-save"), U.button("Cancel", function () { st.renaming = null; st.renameSays = ""; ctx.render(); }, "link"),
            st.renameSays ? el("span", { class: "says bad", id: "rename-says", role: "alert", text: st.renameSays }) : null)
        : el("td", { class: "optname" }, el("b", { text: o.name }), S.sameInputs(o.inputs, working(ctx).inputs) ? U.mini("on screen", "info") : null);
      function rename() {
        var r = null, to = st.renameText === undefined ? o.name : st.renameText;
        ctx.mutate(function (s) { r = S.renameOption(s, D.id, o.name, to); return r.ok ? r.store : null; });
        if (!r.ok) { st.renameSays = r.why; return ctx.render(); }
        st.compare = chosen.map(function (n) { return n === o.name ? r.name : n; });
        st.renaming = null; st.renameSays = ""; st.renameText = undefined;
        ctx.render();
      }
      return el("tr", { "data-option": o.name }, el("td", null, tick), name,
        rules.columns.map(function (c) { var q = quick(run, rules, c.key); return [el("td", { class: "num" + (q.v !== null && q.v < 0 ? " neg" : ""), "data-v": q.v === null ? null : Math.round(q.v * 100000), text: q.ret }), el("td", null, q.verdict ? verdictPill(q.verdict, rules, true) : null)]; }),
        U.dateTd(o.saved_at ? o.saved_at.slice(0, 10) : ""),
        el("td", { class: "acts" },
          U.button("Open", function () { openOver(ctx, "the option " + o.name, o.inputs, o.name); }, "btn small opt-open"),
          U.button("Rename", function () { st.renaming = o.name; st.renameText = undefined; st.renameSays = ""; ctx.render(); }, "link opt-rename"),
          U.button("Delete", function () {
            var r = null;
            ctx.mutate(function (s) { r = S.deleteOption(s, D.id, o.name); return r.ok ? r.store : null; });
            if (r && r.ok) ctx.offerUndo("The option " + o.name + " was deleted.", function () { ctx.mutate(function (s) { return S.restoreOption(s, D.id, r.removed, true); }); });
            ctx.render();
          }, "link opt-delete")));
    });
    var head = [th("Compare"), th("Option")];
    rules.columns.forEach(function (c) { head.push(th("Return a year, " + c.label.toLowerCase(), true, c.explain)); head.push(th("Verdict")); });
    head.push(th("Saved", false, null, "date")); head.push(th(""));
    return U.card("Saved options", "Kept in this browser. Tick up to " + max + " to compare them side by side. Save a copy on How it works writes them to a file.",
      U.table("tight options", head, rows, "options"),
      st.compareSays ? el("p", { class: "says bad", id: "compare-says", role: "alert", text: st.compareSays }) : null, U.how("Saved options"));
  }
  function compareCard(ctx) {
    var D = ctx.data, rules = D.deal.rules, st = ctx.state.deal, col = st.cmpCol || rules.columns[0].key;
    var chosen = (st.compare || []).map(function (n) { return S.find(ctx.store(), D.id, n); }).filter(Boolean);
    if (chosen.length < 2) return U.card("Compare", null, U.note(chosen.length ? "Tick one more option to compare." : "Tick two or more options above to compare them."));
    var runs = chosen.map(function (o) { return Dl.run(o.inputs, rules); });
    function line(row, pick, label) {
      if (row.key === "price_sf_needed" && col !== "solo") return null;
      return el("tr", { "data-row": row.key }, el("td", { class: "rowlabel", title: row.explain || null, text: label || row.label }), runs.map(function (r) {
        if (!r.ok) return el("td", { class: "num missing", title: r.problems[0].message, text: "no results" });
        return cell(row.kind, pick(r[col])[row.key], rules);
      }));
    }
    var differ = rules.inputs.filter(function (d) { return chosen.some(function (o) { var one = {}, two = {}; one[d.key] = o.inputs[d.key]; two[d.key] = chosen[0].inputs[d.key]; return !S.sameInputs(one, two); }); });
    var span = String(chosen.length + 1);
    return U.card("Compare", null,
      el("div", { class: "cardbar" }, U.toggle(rules.columns.map(function (c) { return [c.key, c.label]; }), col, function (k) { st.cmpCol = k; ctx.render(); }, "Building alone or with a partner")),
      el("table", { class: "tight results compare", id: "compare-table" },
        el("thead", null, el("tr", null, th(""), chosen.map(function (o) { return th(o.name, true); }))),
        el("tbody", null,
          rules.results.map(function (row) { return line(row, function (c) { return c; }); }),
          el("tr", { class: "band" }, el("td", { colspan: span, text: "Downside test" })),
          rules.downside.map(function (row) { return line(row, function (c) { return c.downside; }); }),
          el("tr", { class: "band" }, el("td", { colspan: span, text: differ.length ? "Inputs that differ" : "The inputs are the same" })),
          differ.map(function (d) { return el("tr", { "data-input": d.key }, el("td", { class: "rowlabel", text: d.label }), chosen.map(function (o) { return el("td", { class: "num", text: withUnit(d, o.inputs[d.key]) }); })); }))));
  }

  // ---------------------------------------------------------------- the tab
  T.proforma_planning = function (ctx) {
    var D = ctx.data, rules = D.deal.rules, st = ctx.state.deal, w = working(ctx), run = Dl.run(w.inputs, rules), view = st.view || "deal";
    var bar = seedButtonId(dealBar(ctx, w)), top = verdictCard(ctx, w, run);
    if (view === "options") return [top, bar, optionsCard(ctx), compareCard(ctx)];
    if (!run.ok) return [top, bar, el("div", { class: "pf3" }, mainCard(ctx, w, run), U.box("deal_results", { title: "No results yet" }, el("p", { class: "sub", text: "Results show when every input passes its check." }),
      el("ul", { class: "problems", id: "deal-problems" }, run.problems.map(function (p) { return el("li", { "data-key": p.key, text: p.message }); }))))];
    return [top, bar, el("div", { class: "pf3" }, mainCard(ctx, w, run), el("div", { class: "stack" }, keyResults(ctx, run, w), bankCard(ctx, w, run)), el("div", { class: "stack" }, heatCard(ctx, w), priceCard(ctx, w))), D.deal.seed_note ? U.fold("seed-note", "Where the starting inputs come from", el("p", { class: "sub", text: D.deal.seed_note }), "card") : null];
  };
})();
