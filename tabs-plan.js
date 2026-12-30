/* What the two pro-formas share: the row of options, the one inputs table with its groups and lines, results with the downside and
   the upside folded under the base case, the financing card, the sensitivity grid, cash by month and the side by side view.
   tabs-deal.js (in planning) and tabs-proforma.js (under construction) say what goes in them. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, S = window.BudgetStore, U = window.BudgetUI, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, V = T.plan = {};

  function stamp() { return new Date().toISOString().replace(/\.\d+Z$/, "Z"); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  // ---------------------------------------------------------------- options
  /** The options of the project on screen. seed: { name, inputs }. */
  V.options = function (ctx, seed) {
    var id = ctx.data.id, v = S.optionsOf(ctx.store(), id, seed), now = v.list.filter(function (o) { return o.name === v.at; })[0], st = ctx.state;
    st.opened = st.opened || {};
    if (!st.opened[now.name]) st.opened[now.name] = clone(now.inputs);
    return { seed: seed, list: v.list, at: v.at, now: now, was: st.opened[now.name],
      write: function (inputs) { ctx.say(""); ctx.mutate(function (s) { return S.edit(S.begin(s, id, seed), id, v.at, inputs, seed, stamp()); }); },
      change: function (fn) { ctx.mutate(function (s) { return fn(S.begin(s, id, seed), id); }); } };
  };
  /** Each option has its own color, by its place in the row, so it reads the same on every tab. */
  V.TONES = ["#0f7f83", "#8e44ad", "#c2417c", "#6f7f12", "#9a5b2b", "#53627a"];
  V.toneOf = function (O, name) { var i = O.list.map(function (o) { return o.name; }).indexOf(name); return V.TONES[Math.max(0, i) % V.TONES.length]; };
  V.dot = function (tone) { return el("i", { class: "odot", "aria-hidden": "true", style: "background:" + tone }); };
  function clean(ctx) { ctx.state.raw = {}; ctx.state.bad = {}; ctx.say(""); }
  function open(ctx, O, name) { clean(ctx); O.change(function (s, id) { return S.choose(s, id, name); }); ctx.state.view = "plan"; ctx.render(); }
  /** A name that turns into a box: Enter or leaving it saves, Escape keeps the old one. o: { id, name, label, save(text) returning a problem or "" } */
  V.nameBox = function (ctx, o) {
    var st = ctx.state, done = false;
    function end(save) {
      if (done) return; done = true;
      var why = save ? o.save(st.naming.text) : "";
      if (why) { done = false; st.naming.why = why; } else st.naming = null;
      ctx.render();
    }
    var box = el("input", { type: "text", class: "nameinput" + (st.naming.why ? " bad" : ""), id: o.id, "data-f": o.id, maxlength: "60", "aria-label": o.label, value: st.naming.text,
      oninput: function (e) { st.naming.text = e.target.value; st.naming.why = ""; }, onkeydown: function (e) { if (e.key === "Enter") end(true); if (e.key === "Escape") { e.stopPropagation(); end(false); } },
      onblur: function () { setTimeout(function () { if (!done && st.naming && !st.naming.why && document.activeElement !== document.getElementById(o.id)) end(true); }, 0); } });
    return [box, st.naming.why ? el("span", { class: "says bad", role: "alert", text: st.naming.why }) : null];
  };
  V.rename = function (ctx, what, name, id) { ctx.state.naming = { what: what, text: name, why: "" }; ctx.render(); var b = document.getElementById(id); if (b) { b.focus(); b.select(); } };
  function pencil(label, act) { return el("button", { type: "button", class: "icon", title: label, "aria-label": label, onclick: act }, "\u270e"); }
  V.pencil = pencil;

  V.optionBar = function (ctx, O) {
    var st = ctx.state, id = ctx.data.id, comparing = st.view === "compare", edited = !S.sameInputs(O.now.inputs, O.was);
    function saveName(text) { var r = null; O.change(function (s, p) { r = S.renameOption(s, p, O.at, text); if (r.ok) { st.opened[r.name] = O.was; if (r.name !== O.at) delete st.opened[O.at]; } return r.ok ? r.store : null; }); return r.ok ? "" : r.why; }
    var tabs = O.list.map(function (o) {
      var on = o.name === O.at, tone = V.toneOf(O, o.name);
      if (on && st.naming && st.naming.what === "option") return el("span", { class: "opt on", style: "--opt:" + tone }, V.dot(tone), V.nameBox(ctx, { id: "option-name", label: "Option name", save: saveName }));
      return el("span", { class: "opt" + (on && !comparing ? " on" : ""), style: "--opt:" + tone }, V.dot(tone), el("button", { type: "button", class: "opt-pick", "data-option": o.name, "aria-pressed": on && !comparing ? "true" : "false", onclick: function () { open(ctx, O, o.name); }, ondblclick: function () { V.rename(ctx, "option", o.name, "option-name"); } }, o.name),
        on && !comparing ? pencil("Rename", function () { V.rename(ctx, "option", o.name, "option-name"); }) : null);
    });
    st.tone = V.toneOf(O, O.at);
    return el("div", { class: "optbar", role: "group", "aria-label": "Options" }, tabs,
      el("button", { type: "button", class: "btn small", id: "option-add", title: "Copy this option", onclick: function () {
        var made = null; clean(ctx); O.change(function (s, p) { made = S.duplicate(s, p, O.at, stamp()); return made.store; }); st.view = "plan"; V.rename(ctx, "option", made.name, "option-name");
      } }, "+ Option"),
      el("span", { class: "spacer" }),
      edited && !comparing ? U.button("Undo changes", function () { var back = O.now.inputs; clean(ctx); O.write(O.was); ctx.offerUndo("Changes to " + O.at + " undone.", function () { V.options(ctx, O.seed).write(back); }); ctx.render(); }, "btn small", "Back to how this option was when you opened it") : null,
      !comparing && !O.now.follows ? U.button("Reset", function () { var back = O.now.inputs; clean(ctx); O.write(O.seed.inputs); ctx.offerUndo(O.at + " reset to the published numbers.", function () { V.options(ctx, O.seed).write(back); }); ctx.render(); }, "btn small opt-reset", "Back to the published numbers") : null,
      !comparing && O.list.length > 1 ? U.button("Delete", function () {
        var r = null, name = O.at; clean(ctx); O.change(function (s, p) { r = S.remove(s, p, name); return r.ok ? r.store : null; });
        if (r.ok) ctx.offerUndo(name + " deleted.", function () { ctx.mutate(function (s) { return S.putBack(s, id, r.removed, r.place); }); });
        ctx.render();
      }, "btn small opt-delete") : null,
      O.list.length > 1 ? U.button(comparing ? "Close" : "Compare", function () { st.view = comparing ? "plan" : "compare"; ctx.render(); }, "btn small" + (comparing ? " primary" : ""), null) : null);
  };

  // ---------------------------------------------------------------- one typed box
  function trim(v, d) { return +v.toFixed(d); }
  V.text = function (kind, v) {
    if (v === "" || v === null || v === undefined || typeof v !== "number") return "";
    if (kind === "percent") return trim(v * 100, 4) + "%";
    if (kind === "money") return v.toLocaleString("en-US", { minimumFractionDigits: Math.abs(v - Math.round(v)) < 0.005 ? 0 : 2, maximumFractionDigits: 2 });
    return v.toLocaleString("en-US", { maximumFractionDigits: 4 });
  };
  /** What was typed, as a number: { v }, { v: "" } for an empty box, or { why }. */
  V.read = function (kind, text) {
    var t = String(text).replace(/[$,%\s]/g, ""), short = kind === "money" ? C.shortAmount(t) : null;
    if (t === "") return { v: "" };
    if (short !== null) return { v: short };
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return { why: "Type a number." };
    return { v: kind === "percent" ? +(Number(t) / 100).toFixed(10) : Number(t) };
  };
  /** o: { id, kind, v, label, wrong(v) returning a problem or null, set(v), blank (the hint in an empty box), cls } */
  V.box = function (ctx, o) {
    var st = ctx.state; st.raw = st.raw || {}; st.bad = st.bad || {};
    var raw = st.raw[o.id], why = st.bad[o.id];
    return el("input", { id: o.id, "data-f": o.id, type: "text", inputmode: "decimal", autocomplete: "off", "aria-label": o.label, class: ("cellin " + (o.cls || "") + (why ? " bad" : "")).trim(), "aria-invalid": why ? "true" : null, title: why || null, placeholder: o.blank || null,
      value: raw !== undefined ? raw : V.text(o.kind, o.v),
      oninput: function (e) {
        var r = V.read(o.kind, e.target.value), bad = r.why || o.wrong(r.v);
        st.raw[o.id] = e.target.value;
        if (bad) st.bad[o.id] = bad; else { delete st.bad[o.id]; o.set(r.v); }
        ctx.render();
      },
      /* leaving a box tidies it where it stands: drawing the page here would swap the button under the pointer */
      onblur: function (e) { if (!st.bad[o.id] && st.raw[o.id] !== undefined) { var r = V.read(o.kind, st.raw[o.id]); delete st.raw[o.id]; e.target.value = V.text(o.kind, r.v === "" ? o.v : r.v); } } });
  };
  function whyRow(ctx, id, span) { var why = ctx.state.bad && ctx.state.bad[id]; return why ? el("tr", { class: "why" }, el("td", { colspan: String(span) }, el("span", { class: "says bad", id: "why-" + id, role: "alert", text: why + " Not used until fixed." }))) : null; }

  // ---------------------------------------------------------------- the inputs table
  var SPAN = 7;
  function isOpen(ctx, g) { var o = ctx.state.open["g:" + g.key]; return o === undefined ? g.open === true : o; }
  /** Null where there is nothing to add up yet: a dash, never a zero. */
  function money(cents, real) { return cents === null ? el("span", { class: "mut", text: "-" }) :  el("span", { title: real === undefined ? null : U.exact(Math.round(real * 100)), text: U.usdPlain(cents) }); }
  function perSfText(v, sf) { return sf ? "$" + (v / sf).toFixed(2) : ""; }
  /**
   * groups, in order. A group is one of
   *   { key, label, fields: [{ id, label, kind, v, unit, says, wrong, set, blank, pick }], says }
   *   { key, label, cost: true, lines: [{ id, name, v, kind, per, pers, total, whole, off, note, wrong, set, setPer, setName, drop, start, end, curve, own, bar }], whole, total, share, add }
   *   { sum: true, label, whole, total, share }
   * whole: the whole dollars shown (they add up); total: the real amount, for the hover and per SF.
   */
  V.inputs = function (ctx, o) {
    var st = ctx.state, timing = o.timing && st.inputsMode === "timing", rows = [], some = o.groups.filter(function (g) { return !g.sum && (g.fields || g.lines); });
    var allOpen = some.every(function (g) { return isOpen(ctx, g); });
    if (timing) { o.groups = o.groups.filter(function (g) { return g.key === "timing"; }).concat(o.groups.filter(function (g) { return g.cost; }).map(function (g) { return g.lines.length ? Object.assign({}, g, { fields: null, add: null }) : null; }).filter(Boolean)); some = o.groups; allOpen = some.every(function (g) { return isOpen(ctx, g); }); }
    o.groups.forEach(function (g) {
      if (g.sum) { rows.push(el("tr", { class: "total", "data-group": g.key }, el("td", { colspan: "4", text: g.label }), el("td", { class: "num", id: "total-" + g.key }, money(g.whole === null ? null : g.whole * 100, g.total)), el("td", { class: "num mut", text: g.whole === null ? "" : perSfText(g.total, o.sf) }), el("td", { class: "num mut", text: g.share === undefined || !isFinite(g.share) ? "" : C.percent(g.share, 1) }))); return; }
      if (!g.fields && !g.lines) { rows.push(el("tr", { class: "grp", "data-group": g.key }, el("td", { colspan: String(SPAN) }, el("span", { class: "caret" }), g.label, el("span", { class: "gsays", text: g.says })))); return; }
      var on = isOpen(ctx, g);
      function flip() { st.open["g:" + g.key] = !on; ctx.render(); }
      rows.push(el("tr", Object.assign(U.clickable("grp click", flip), { "data-group": g.key, "aria-expanded": on ? "true" : "false" }), el("td", { colspan: "4" }, U.caret(on), g.label, g.says ? el("span", { class: "gsays", text: g.says }) : null),
        el("td", { class: "num" }, g.cost ? money(g.whole === null ? null : g.whole * 100, g.total) : null), el("td", { class: "num mut", text: g.cost && !timing && g.whole !== null ? perSfText(g.total, o.sf) : "" }), el("td", { class: "num mut", text: timing || g.share === undefined || !isFinite(g.share) ? "" : C.percent(g.share, 1) })));
      if (!on) { (g.lines || g.fields).forEach(function (l) { if (st.bad && st.bad[l.id]) st.open["g:" + g.key] = true; }); if (!st.open["g:" + g.key]) return; }
      (g.fields || []).forEach(function (f) {
        rows.push(el("tr", { class: "ln" + askRow(f.note), "data-field": f.id }, el("td", null, el("label", { for: f.id, text: f.label }), mark(f.note)), el("td", { class: "cin" }, f.pick ? select(ctx, f) : V.box(ctx, f)), el("td", { class: "per", id: "unit-" + f.id }, f.per ? perSelect(f) : f.unit || ""), el("td", { colspan: "4", class: "says", id: "says-" + f.id }, f.says || "")));
        U.add({ appendChild: function (x) { rows.push(x); } }, whyRow(ctx, f.id, SPAN));
      });
      if (g.cost) {
        g.lines.forEach(function (l) { rows.push(timing ? timeRow(ctx, l, o) : costRow(ctx, l, o)); var w = whyRow(ctx, l.id, SPAN) || whyRow(ctx, l.id + "-start", SPAN) || whyRow(ctx, l.id + "-end", SPAN); if (w) rows.push(w); });
        if (g.add) rows.push(el("tr", { class: "ln addrow" }, el("td", { colspan: String(SPAN) }, U.button("+ Line", g.add, "link", "Add a line to " + g.label))));
      }
    });
    var head = timing ? ["", "Start month", "End month", "Curve", "Total", "", ""] : ["", "Input", "", "", "Total", "$/SF", "% cost"];
    return el("section", { class: "card inputs", "data-card": "plan_inputs" }, el("div", { class: "hd" }, el("h2", { text: "Inputs" }), o.live ? el("div", { class: "live", "aria-hidden": "true" }, o.live.map(function (r) { return el("span", null, r.label + " ", el("b", { class: r.bad ? "badt" : null, text: r.text })); })) : null, el("div", { class: "sp" },
      U.button(allOpen ? "Collapse all" : "Expand all", function () { some.forEach(function (g) { st.open["g:" + g.key] = !allOpen; }); ctx.render(); }, "link", null),
      o.timing ? U.toggle([["cost", "Cost"], ["timing", "Timing"]], timing ? "timing" : "cost", function (k) { st.inputsMode = k; ctx.render(); }, "Cost or timing of each line") : null)),
      el("table", { class: "plan" + (timing ? " timing" : ""), id: "plan-inputs" }, el("thead", null, el("tr", null, head.map(function (h, i) { return el("th", { class: i > 3 || i === 1 || (timing && i === 2) ? "num" : null, text: h }); }))), el("tbody", null, rows)));
  };
  /** The results that stay in view at the top of the inputs once the page is scrolled past Returns. */
  V.live = function (rows, cfg) { return ["total", "profit", "irr"].map(function (k) { var r = rows.filter(function (x) { return x.key === k; })[0], s = V.show(r, cfg); return { label: r.label, text: s.text.replace(k === "total" ? "-" : "", ""), bad: s.bad }; }); };
  document.addEventListener("scroll", function (e) { if (e.target.classList && e.target.classList.contains("main")) document.body.classList.toggle("down", e.target.scrollTop > 260); }, true);
  /** Where a number came from, on hover: est for an estimate or a placeholder, src for a number with a source. */
  var FAR = /not counted until typed/i;
  function kindOf(note) { return !note ? "" : !/^(placeholder|estimate)/i.test(note) && /\bactual\b|agreed|signed/i.test(note) ? "src" : FAR.test(note) ? "not counted" : "est"; }
  function mark(note) { return note ? el("span", { class: "nmark" + (kindOf(note) === "src" ? "" : " asks"), title: note, text: kindOf(note) }) : null; }
  /** The look of a row's boxes: an input that rests on an estimate, or on nothing yet, is in question. */
  function askRow(note) { return note && kindOf(note) !== "src" ? " asks" : ""; }
  var PER = { total: "$", sf: "$/SF", unit: "$/unit", pct: "%", month: "$/month", unsold: "$/unit/month" };
  function perSelect(f) {
    if (!f.pers || f.pers.length < 2) return el("span", { class: "unit", text: f.perText || PER[f.per] || "" });
    return el("select", { class: "persel", id: f.id + "-per", "data-f": f.id + "-per", "aria-label": f.label + ", basis", onchange: function (e) { f.setPer(e.target.value); } }, f.pers.map(function (p) { var o = el("option", { value: p, text: p === "pct" && f.pctOf ? "% of " + f.pctOf : PER[p] }); if (p === f.per) o.selected = true; return o; }));
  }
  function select(ctx, f) { return el("select", { class: "cellin", id: f.id, "data-f": f.id, "aria-label": f.label, onchange: function (e) { f.set(e.target.value); ctx.render(); } }, f.pick.map(function (p) { var o = el("option", { value: p[0], text: p[1] }); if (p[0] === f.v) o.selected = true; return o; })); }
  function nameCell(ctx, l) {
    var inner = l.setName ? el("textarea", { rows: "1", class: "linename", id: l.id + "-name", "data-f": l.id + "-name", "aria-label": "Line name", maxlength: "80", value: l.name, title: l.name, onkeydown: function (e) { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } }, oninput: function (e) { if (/\n/.test(e.target.value)) e.target.value = e.target.value.replace(/\s*\n\s*/g, " "); l.setName(e.target.value); } }) : el("label", { for: l.id, text: l.name });
    return el("td", { class: "lname" + (l.setName && FAR.test(l.note || "") ? " far" : "") }, inner, mark(l.note), l.tag || null, l.drop ? el("button", { type: "button", class: "icon drop", title: "Remove line", "aria-label": "Remove " + l.name, onclick: l.drop }, "\u00d7") : null);
  }
  function costRow(ctx, l, o) {
    return el("tr", { class: "ln" + (l.off ? " off" : "") + askRow(l.note), "data-line": l.id }, nameCell(ctx, l),
      el("td", { class: "cin" }, l.set ? V.box(ctx, l) : el("span", { class: "fixed", text: l.shown || "" })), el("td", { class: "per", colspan: "2" }, l.set ? perSelect(l) : l.perText || ""),
      el("td", { class: "num" }, l.off ? el("span", { class: "mut", text: l.off }) : money(l.whole === null ? null : l.whole * 100, l.total)), el("td", { class: "num mut", text: l.off || l.whole === null ? "" : perSfText(l.total, o.sf) }), el("td", { class: "num mut", text: l.off || l.whole === null || !o.cost || l.share === false ? "" : C.percent(l.total / o.cost, 1) }));
  }
  function timeRow(ctx, l, o) {
    function month(which, v) { return V.box(ctx, { id: l.id + "-" + which, kind: "number", v: v, label: l.name + ", " + which + " month", cls: "mo", wrong: function (x) { return x === "" ? null : Math.floor(x) !== x || x < 0 || x > o.timing.last ? "Whole months, 0 to " + o.timing.last + "." : null; }, set: function (x) { l.setTime(which, x); } }); }
    var at = l.at || [l.start, l.end], bar = l.bar && !l.off ? el("div", { class: "tbar" }, el("i", { class: l.curve === "s" ? "s" : null, style: "left:" + (at[0] / (o.timing.last + 1) * 100).toFixed(2) + "%;width:" + ((at[1] - at[0] + 1) / (o.timing.last + 1) * 100).toFixed(2) + "%" })) : null;
    if (!l.setTime) return el("tr", { class: "ln", "data-line": l.id }, el("td", { text: l.name }), el("td", { class: "num", text: l.start === undefined ? "" : String(l.start) }), el("td", { class: "num", text: l.end === undefined ? "" : String(l.end) }), el("td", { class: "per", text: l.curveText || (l.curve === "s" ? "S-curve" : "Straight line") }), el("td", { class: "num" }, l.off ? el("span", { class: "mut", text: l.off }) : money(l.whole === null ? null : l.whole * 100, l.total)), el("td", { colspan: "2" }, bar));
    return el("tr", { class: "ln", "data-line": l.id }, el("td", { class: "lname" }, el("span", { text: l.name })), el("td", { class: "cin" }, month("start", l.start)), el("td", { class: "cin" }, month("end", l.end)),
      el("td", { class: "per" }, el("select", { class: "persel", id: l.id + "-curve", "data-f": l.id + "-curve", "aria-label": l.name + ", curve", onchange: function (e) { l.setTime("curve", e.target.value); ctx.render(); } }, [["line", "Straight line"], ["s", "S-curve"]].map(function (c) { var x = el("option", { value: c[0], text: c[1] }); if (c[0] === l.curve) x.selected = true; return x; })),
        l.own ? null : el("button", { type: "button", class: "link", title: "Back to the phase's own months", onclick: function () { l.setTime("own"); ctx.render(); } }, "reset")),
      el("td", { class: "num" }, l.off ? el("span", { class: "mut", text: l.off }) : money(l.whole === null ? null : l.whole * 100, l.total)), el("td", { colspan: "2" }, bar));
  }

  // ---------------------------------------------------------------- results
  /** One result as text. row: { key, label, kind: "money" | "percent" | "times" | "irr" | "text" | "sf", v, title, strong, line } with money in dollars. */
  V.show = function (row, cfg) {
    var v = row.v, bad = false, text, tip = row.title || null;
    if (row.kind === "irr") {
      if (v && v.state === "rate") { text = C.percent(v.rate, 1); bad = v.rate < 0; }
      else { text = "n/a"; tip = v ? v.state === "lost" ? "Less came back than went in, and no yearly rate fits." : v.reason || null : null; }
    } else if (v === null || v === undefined) text = "n/a";
    else if (row.kind === "money") { text = U.usdPlain(Math.round(v) * 100); bad = Math.round(v) < 0 && !row.cost; tip = (tip ? tip + " " : "") + U.exact(Math.round((row.real === undefined ? v : row.real) * 100)); }
    else if (row.kind === "sf") text = "$" + v.toFixed(2);
    else if (row.kind === "percent") { text = C.percent(v, row.digits === undefined ? 1 : row.digits); bad = v < 0; }
    else if (row.kind === "times") text = v.toFixed(2) + "x";
    else text = String(v);
    return { text: text, bad: bad, tip: tip };
  };
  /** The rows that read as key numbers. */
  var KEYROW = { profit: 1, loan: 1 };
  V.table = function (ctx, id, rows, cfg) {
    return el("table", { class: "res", id: id }, el("tbody", null, rows.filter(Boolean).map(function (r) {
      if (r.head) return el("tr", { class: "head" }, el("td", { colspan: "2", text: r.head }));
      var s = V.show(r, cfg);
      return el("tr", { "data-row": r.key, class: KEYROW[r.key] ? "strong keyrow" : r.strong ? "strong" : null }, el("td", null, r.label, r.sub ? el("span", { class: "rsub", text: r.sub }) : null), el("td", { class: "num" + (s.bad ? " badt" : ""), title: s.tip, text: s.text }));
    })));
  };
  /** A downside typed the wrong way round: 5% on the price is a higher price. */
  V.wrongWay = function (which, key, v) { return which !== "downside" || typeof v !== "number" ? null : key === "price" && v > 0 ? "Type " + V.text("percent", -v) + " for a lower price." : key === "hard" && v < 0 ? "Type " + V.text("percent", -v) + " for a higher cost." : null; };
  /** A folded case: its three percentages, then its results beside the base. o: { which, label, fields, rows, base, problem } */
  V.scenario = function (ctx, o) {
    var prefix = o.which === "downside" ? "d" : "u", bad = Object.keys(ctx.state.bad || {}).some(function (k) { return k.indexOf("f-" + prefix + "_") === 0; });
    if (bad) ctx.state.open["f:case-" + o.which] = true;
    return U.fold("case-" + o.which, o.label, function () {
      return [el("div", { class: "shocks" }, o.fields.map(function (f) { return el("label", { for: f.id }, el("span", { text: f.label }), V.box(ctx, f)); })),
        o.fields.map(function (f) { var w = ctx.state.bad[f.id]; return w ? el("p", { class: "says bad", id: "why-" + f.id, role: "alert", text: f.label + ": " + w }) : null; }),
        o.problem ? el("p", { class: "note bad", text: o.problem }) : el("table", { class: "res", id: "res-" + o.which }, el("thead", null, el("tr", null, U.th(""), U.th(o.label, true), U.th("vs base", true))), el("tbody", null, o.rows.map(function (r) {
          var b = o.base.filter(function (x) { return x.key === r.key; })[0], s = V.show(r, o.cfg), d = "";
          if (b && typeof b.v === "number" && typeof r.v === "number") d = r.kind === "money" ? U.usdPlain((Math.round(r.v) - Math.round(b.v)) * 100, { plus: true }) : r.kind === "percent" ? pts(r.v - b.v) : r.kind === "times" ? (r.v >= b.v ? "+" : "") + (r.v - b.v).toFixed(2) + "x" : "";
          else if (b && r.kind === "irr" && r.v && b.v && r.v.state === "rate" && b.v.state === "rate") d = pts(r.v.rate - b.v.rate);
          return el("tr", { "data-row": r.key, class: r.strong ? "strong" : null }, el("td", { text: r.label }), el("td", { class: "num" + (s.bad ? " badt" : ""), title: s.tip, text: s.text }), el("td", { class: "num mut", text: d }));
        })))];
    }, "case");
  };
  function pts(x) { return (x >= 0 ? "+" : "-") + Math.abs(x * 100).toFixed(1) + " pts"; }
  V.card = function (id, title, corner) { var c = el("section", { class: "card", "data-card": id }, el("div", { class: "hd" }, [].concat(title).map(function (t) { return typeof t === "string" ? el("h2", { text: t }) : t; }), corner ? el("div", { class: "sp" }, corner) : null)); for (var i = 3; i < arguments.length; i++) U.add(c, arguments[i]); return c; };

  /** Sale price across, hard cost down. cells[i][j]: { profit, irr }. */
  V.grid = function (ctx, o) {
    var m = ctx.state.measure || "profit", most = 1;
    function val(c) { return m === "profit" ? c.profit : c.irr.state === "rate" ? c.irr.rate : null; }
    o.cells.forEach(function (r) { r.forEach(function (c) { var v = c.missing ? null : val(c); if (v !== null) most = Math.max(most, Math.abs(v)); }); });
    if (m === "irr") most = 1;
    function pct(x) { return (x > 0 ? "+" : "") + trim(x * 100, 1) + "%"; }
    return V.card("plan_grid", "Sensitivity", U.toggle([["profit", "Your profit"], ["irr", "Your IRR"]], m, function (k) { ctx.state.measure = k; ctx.render(); }, "What the grid shows"),
      el("table", { class: "heat", id: "plan-grid" }, el("thead", null, el("tr", null, el("th", { text: "Hard \\ Price" }), o.prices.map(function (p) { return el("th", null, pct(p.step), el("span", { class: "rsub", text: p.text })); }))), el("tbody", null, o.cells.map(function (r, i) {
        return el("tr", null, el("th", null, pct(o.hards[i].step), el("span", { class: "rsub", text: o.hards[i].text })), r.map(function (c, j) {
          var v = c.missing ? null : val(c), now = o.hards[i].step === 0 && o.prices[j].step === 0;
          return el("td", { class: now ? "now" : null, "data-cell": i + "-" + j, title: c.missing || (m === "profit" ? U.exact(Math.round(c.profit * 100)) : null), style: v === null ? null : "background:" + (v < 0 ? "rgba(214,58,53," : "rgba(37,125,224,") + (0.07 + Math.min(1, Math.abs(v) / most) * 0.38).toFixed(3) + ")", text: v === null ? "n/a" : m === "irr" ? C.percent(v, 1) : short(v) });
        }));
      }))));
  };
  function short(v) { var a = Math.abs(v); return (v < 0 && a >= 500 ? "-" : "") + "$" + (a >= 999500 ? C.compact(a * 100, 2) : Math.round(a / 1000) + "K"); }

  // ---------------------------------------------------------------- cash by month
  /** Whole dollars by month that add up to the whole total: each month shows what the running total, rounded, went up by. */
  function wholeBy(row, total) { var run = 0, was = 0, t = total === undefined ? Math.round(row.reduce(function (a, b) { return a + b; }, 0)) : total; return row.map(function (v, i) { run += v; var now = i === row.length - 1 ? t : (run < 0 ? -1 : 1) * Math.round(Math.abs(run) + 1e-7), out = now - was; was = now; return out; }); }
  V.wholeBy = wholeBy;
  /** Whole-dollar rows that fund a whole-dollar total, month by month: the odd dollar of a month goes to its largest row, and each
   *  row gets back what it gave up in a month that two rows share, so the rows keep their own totals too. */
  V.fund = function (total, rows) {
    var owed = rows.map(function () { return 0; });
    total.forEach(function (t, m) {
      var gap = t - rows.reduce(function (a, r) { return a + r[m]; }, 0), k = 0;
      if (!gap) return;
      rows.forEach(function (r, i) { if (r[m] > rows[k][m]) k = i; });
      rows[k][m] += gap; owed[k] += gap;
    });
    rows.forEach(function (a, i) { rows.forEach(function (b, j) {
      if (owed[i] <= 0 || owed[j] >= 0) return;
      var x = Math.min(owed[i], -owed[j]);
      for (var m = 0; m < total.length; m++) if (a[m] > x && b[m] > 0) { a[m] -= x; b[m] += x; owed[i] -= x; owed[j] += x; return; }
    }); });
    return rows;
  };
  /** o: { months: [label], rows: [{ key, label, by, total, kind: "sum" | "end", strong, head }] }, every number in whole dollars already. */
  V.cash = function (ctx, o) {
    var st = ctx.state, n = o.months.length, room = Math.floor((window.innerWidth - 420) / 84), size = st.cashBy || (n <= room ? "1" : "3"), step = Number(size), cols = [];
    for (var i = 0; i < n; i += step) cols.push([i, Math.min(n, i + step) - 1]);
    function cell(r, c) { if (r.kind === "end") return r.by[c[1]]; var t = 0; for (var k = c[0]; k <= c[1]; k++) t += r.by[k]; return t; }
    function td(v, strong) { return el("td", { class: "num" + (v < 0 ? " badt" : v === 0 ? " zero" : ""), text: v === 0 ? "-" : (v < 0 ? "-" : "") + Math.abs(v).toLocaleString("en-US") }); }
    return U.fold("cash", "Cash flow by month", function () {
      return [el("div", { class: "cardbar" }, U.toggle([["1", "Month"], ["3", "Quarter"], ["12", "Year"]], size, function (k) { st.cashBy = k; ctx.render(); }, "Month, quarter or year"), o.says ? el("span", { class: "sm mut", text: o.says }) : null),
        el("div", { class: "wide" }, el("table", { class: "cash", id: "cash-table" }, el("thead", null, el("tr", null, el("th", { text: "" }), el("th", { class: "num", text: "Total" }), cols.map(function (c) { return el("th", { class: "num", text: c[0] === c[1] ? o.months[c[0]] : o.months[c[0]] + " to " + o.months[c[1]] }); }))),
          el("tbody", null, o.rows.map(function (r) {
            if (r.head) return el("tr", { class: "head" }, el("td", { colspan: String(cols.length + 2), text: r.head }));
            return el("tr", { "data-row": r.key, class: r.strong ? "strong" : null }, el("td", { text: r.label }), r.kind === "end" ? el("td", { class: "num" }) : td(r.by.reduce(function (a, b) { return a + b; }, 0)), cols.map(function (c) { return td(cell(r, c)); }));
          }))))];
    }, "card");
  };

  // ---------------------------------------------------------------- side by side
  /** cols: [{ name, rows, problem }]: rows with the same keys in each. */
  V.compare = function (ctx, O, cols, cfg) {
    var first = cols.filter(function (c) { return c.rows; })[0];
    if (!first) return V.card("plan_compare", "Compare", null, el("p", { class: "note bad", text: cols[0].problem }));
    return V.card("plan_compare", "Compare, base case", null, el("div", { class: "wide" }, el("table", { class: "res cmp", id: "compare-table" }, el("thead", null, el("tr", null, U.th(""), cols.map(function (c) { return el("th", { class: "num opth", style: "--opt:" + c.tone }, V.dot(c.tone), U.button(c.name, function () { open(ctx, O, c.name); }, "link", "Open")); }))),
      el("tbody", null, first.rows.map(function (r) {
        if (r.head) return el("tr", { class: "head" }, el("td", { colspan: String(cols.length + 1), text: r.head }));
        return el("tr", { "data-row": r.key, class: r.strong ? "strong" : null }, el("td", { text: r.label }), cols.map(function (c) {
          var x = c.rows && c.rows.filter(function (y) { return y.key === r.key; })[0], s = x ? V.show(x, cfg) : { text: "n/a", tip: c.problem };
          return el("td", { class: "num optd" + (s.bad ? " badt" : ""), style: "--opt:" + c.tone, title: s.tip, text: s.text });
        }));
      })))));
  };
  /** The foot sits outside the grid, so columns that stay in view while the inputs scroll stop above it. */
  V.page = function (left, mid, right, foot) { return el("div", { class: "toned", style: "--opt:" + U.ctx.state.tone }, el("div", { class: "planpage" }, el("div", { class: "pc1" }, left), el("div", { class: "pc2 stack" }, mid), el("div", { class: "pc3 stack" }, right)), foot ? el("div", { class: "pcf" }, foot) : null); };
})();
