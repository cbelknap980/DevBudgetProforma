/* Pro-forma for a project in planning: a deal typed in, its results building alone and with a builder partner, and saved options
   to compare. The arithmetic is deal.js and the list of inputs and results is the rules file the data carries. What is typed is kept
   in the browser as it is typed, one deal for each project in planning. */
(function () {
  "use strict";
  var C = window.BudgetCore, S = window.BudgetStore, U = window.BudgetUI, Dl = window.BudgetDeal, T = window.BudgetTabs = window.BudgetTabs || {};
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
    return String(v);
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

  // ---------------------------------------------------------------- the form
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
    return el("div", { class: "frow" + (bad ? " bad" : ""), title: bad || null }, el("label", { for: id, text: d.label }), box, el("span", { class: "unit", text: d.kind === "money" && d.unit === "$" ? "$" : d.unit || "" }));
  }
  function form(ctx, w, run) {
    var rules = ctx.data.deal.rules, bad = {};
    if (!run.ok) run.problems.forEach(function (p) { if (!bad[p.key]) bad[p.key] = p.message; });
    return el("div", { class: "dealform", id: "deal-form" }, rules.groups.map(function (g) {
      var mine = rules.inputs.filter(function (d) { return d.group === g; });
      var hint = (rules.one_of || []).filter(function (o) { return mine.some(function (d) { return o.keys.indexOf(d.key) !== -1; }); })[0];
      return el("fieldset", { class: "fgroup" }, el("legend", { text: g }), mine.map(function (d) { return field(ctx, d, w, bad[d.key]); }),
        hint && hint.hint ? el("p", { class: "fhint", text: hint.hint }) : null);
    }));
  }

  // ---------------------------------------------------------------- results
  function resultsCard(ctx, run) {
    var rules = ctx.data.deal.rules, st = ctx.state.deal, cols = rules.columns, part = st.part || "results";
    if (!run.ok) {
      return U.card("No results yet", "Results show when every input passes its check.",
        el("ul", { class: "problems", id: "deal-problems" }, run.problems.map(function (p) { return el("li", { "data-key": p.key, text: p.message }); })));
    }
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
    return U.card(null, null,
      el("div", { class: "cardbar" }, U.toggle([["results", "Results and downside"], ["snapshot", "Deal snapshot and model check"]], part, function (k) { st.part = k; ctx.render(); }, "Which results"), U.how("Verdict", "How the verdict is set")),
      body, el("p", { class: "sub", text: rules.simplified }));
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
    return U.card("Saved options", "Kept in this browser. Tick up to " + max + " to compare them side by side. Save a copy on the Status tab writes them to a file.",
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
    var first = rules.columns[0], other = rules.columns.slice(1), src = sourceOf(ctx, w), R = rules.return;
    var big, neg = false, chips = [], was;
    if (run.ok) {
      var mine = run[first.key], r = retText(mine.irr, R);
      big = r.text; neg = mine.irr.state !== "rate" || mine.irr.rate < 0;
      chips = [el("span", { class: "chip", text: first.label.toLowerCase() }), verdictPill(mine.verdict, rules)].concat(other.map(function (c) {
        return el("span", { class: "chip", id: "lead-" + c.key }, c.label + ": ", el("b", { text: retText(run[c.key].irr, R).text }), " ", verdictPill(run[c.key].verdict, rules, true));
      }));
    } else {
      big = "No result"; neg = true;
      chips = [el("span", { class: "chip bad", id: "lead-problem", text: run.problems[0].message })];
    }
    if (S.sameInputs(w.inputs, src.inputs)) was = el("p", { class: "was", text: src.option ? "This is the option " + src.name + " as saved." : "These are the starting inputs. " + (D.deal.seed_note || "") });
    else {
      var base = Dl.run(src.inputs, rules);
      was = el("p", { class: "was", id: "deal-was" }, (src.option ? "The option " + src.name + " as saved gives " : "The starting inputs give "),
        el("b", { text: base.ok ? retText(base[first.key].irr, R).text : "no result" }), base.ok ? " a year " + first.label.toLowerCase() + "." : ".");
    }
    var lead = U.lead({ label: (ctx.tabOf("proforma") || {}).lead_planning || "", big: big, neg: neg, chips: chips, was: was,
      explain: rules.about, side: U.how("Deal inputs", "How a deal is worked out") });
    lead.id = "lead-deal";
    var bar = seedButtonId(dealBar(ctx, w));
    if (view === "options") return [lead, bar, optionsCard(ctx), compareCard(ctx)];
    return [lead, bar, el("div", { class: "dealgrid" }, el("div", { class: "card dealinputs" }, form(ctx, w, run)), resultsCard(ctx, run))];
  };
})();
