/* What the two pro-formas share: the row of options, the one inputs table with its groups and lines, results with the downside and
   the upside folded under the base case, the financing card, the sensitivity grid, cash by month and the side by side view.
   tabs-deal.js (in planning) and tabs-proforma.js (under construction) say what goes in them. */
(function () {
  "use strict";
  var C = window.BudgetCore, L = window.BudgetLogic, S = window.BudgetStore, D = window.BudgetSide, U = window.BudgetUI, X = window.BudgetCharts, T = window.BudgetTabs = window.BudgetTabs || {};
  var el = U.el, V = T.plan = {}, latest = null;

  function stamp() { return new Date().toISOString().replace(/\.\d+Z$/, "Z"); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  // ---------------------------------------------------------------- options
  /** The options of the project on screen. seed: { name, inputs }.
   *  Every change to the option on screen is a step that Undo takes back: write, setTest, clearTest, flip and reset each keep how the
   *  option was before (its inputs or that it followed the published numbers, its test and its flipped marks) in the history the
   *  browser keeps beside the options. o: { what: the step's name, box: the box it came from, so changes to one box are one step }. */
  V.options = function (ctx, seed) {
    var id = ctx.data.id, v = S.optionsOf(ctx.store(), id, seed), now = v.list.filter(function (o) { return o.name === v.at; })[0], st = ctx.state;
    st.opened = st.opened || {};
    if (!st.opened[now.name]) st.opened[now.name] = clone(now.inputs);
    st.optionAt = v.at;
    function fresh() { var x = S.optionsOf(ctx.store(), id, seed); return x.list.filter(function (o) { return o.name === x.at; })[0]; }
    function picture(what) { var o = fresh(), p = { what: what || "", test: D.testOf(ctx.side(), id, v.at), flips: D.flipsOf(ctx.side(), id, v.at) }; if (o.follows) p.follows = true; else p.inputs = clone(o.inputs); return p; }
    function focused() { var a = acting || document.activeElement, f = a && a.getAttribute ? a.getAttribute("data-for") || a.getAttribute("data-f") : null; return f ? { box: f, what: a.getAttribute("data-what") || a.getAttribute("aria-label") || "" } : {}; }
    function looks() { return JSON.stringify(picture("")); }
    function keep(o) { var f = focused(), what = (o && o.what) || f.what || "the last change", box = o && o.box !== undefined ? o.box : f.box; if (box !== st.typing) st.typing = null; /* a change from anywhere else ends the typing */ ctx.mutateSteps(function (h) { return D.record(h, id, v.at, picture(what), box || null, V.stepLimit(ctx)); }); }
    function put(inputs) { ctx.mutate(function (s) { return S.edit(S.begin(s, id, seed), id, v.at, inputs, seed, stamp()); }); }
    /* a test or a mark goes with an option the browser keeps, so the option on screen is written down with it */
    function aside(fn) { ctx.mutate(function (s) { var kept = S.begin(s, id, seed); return kept === s ? null : kept; }); return ctx.mutateSide(fn); }
    function lay(p) {
      ctx.mutate(function (s) { s = S.begin(s, id, seed); return p.follows ? S.follow(s, id, v.at) : S.edit(s, id, v.at, p.inputs, seed, stamp()); });
      ctx.mutateSide(function (x) { return D.setBoth(x, id, v.at, p.test, p.flips); });
    }
    function show(p) { lay(p); st.typing = null; st.raw = {}; st.bad = {}; st.testOpen = {}; }
    function turn(which) { var r = null; ctx.mutateSteps(function (h) { r = D[which](h, id, v.at, picture("")); return r ? r.history : null; }); if (r) { show(r.snap); ctx.say(""); } return !!r; }
    return latest = { seed: seed, list: v.list, at: v.at, now: now, was: st.opened[now.name], test: D.testOf(ctx.side(), id, v.at), flips: D.flipsOf(ctx.side(), id, v.at), notes: D.notesOf(ctx.side(), id, v.at), next: D.next(ctx.steps(), id, v.at),
      write: function (inputs, o) { ctx.say(""); keep(o); put(inputs); },
      change: function (fn) { ctx.mutate(function (s) { return fn(S.begin(s, id, seed), id); }); },
      /** A box whose value is refused goes back to the number it had when typing began, and the step that typing opened goes with it. */
      cancel: function (box) {
        var f = st.from; if (!f || f.box !== box || f.at !== id + "|" + v.at || !f.wrote) return;
        f.wrote = false; ctx.mutateSteps(function (h) { var r = D.cancel(h, id, v.at, box, f.redo); return r ? r.history : null; }); lay(f.snap); f.now = looks();
      },
      /** Typing begins in a box: how the option is now, kept on the page, since a full browser store may hold no steps to go back to. */
      begin: function (box) { V.seal(ctx, box); st.typing = box; st.from = { box: box, at: id + "|" + v.at, snap: picture(""), redo: D.stepsOf(ctx.steps(), id, v.at).redo, wrote: false, now: looks() }; },
      /** Whether typing in a box goes on: same box, same option, and nothing changed since its last key. A change from another window ends it,
       *  so a value refused after that puts back what the other window saved too. */
      goesOn: function (box) { var f = st.from; return st.typing === box && !!f && f.at === id + "|" + v.at && f.now === looks(); },
      wrote: function () { if (st.from) { st.from.wrote = true; st.from.now = looks(); } },
      /** One test value: the line's id or "price", and the value in the line's own basis. An empty value takes it out. */
      setTest: function (key, value, o) { keep(o); aside(function (x) { return D.setTest(x, id, v.at, key, value); }); },
      /** A whole test at once, as a basis switch restates one. Not a step of its own: it rides with the write beside it. */
      putTest: function (test) { aside(function (x) { return D.setBoth(x, id, v.at, test, D.flipsOf(x, id, v.at)); }); },
      clearTest: function () { keep({ what: "Clear test", box: null }); ctx.mutateSide(function (x) { return D.clearTest(x, id, v.at); }); st.raw = {}; st.bad = {}; },
      /** The test values become the option's own numbers, and the test is cleared. One step. */
      adopt: function (inputs) { keep({ what: "Make test the baseline", box: null }); put(inputs); ctx.mutateSide(function (x) { return D.clearTest(x, id, v.at); }); st.raw = {}; st.bad = {}; },
      /** The test becomes an option of its own beside this one, which goes back to its baseline. The step is on this one. Returns the new name. */
      saveTest: function (inputs) {
        var made = null; keep({ what: "Save test as option", box: null });
        ctx.mutate(function (s) { var x = S.duplicate(S.begin(s, id, seed), id, v.at, stamp()); made = x.name; return S.edit(x.store, id, made, inputs, seed, stamp()); });
        ctx.mutateSide(function (x) { return D.moveTest(x, id, v.at, made); }); st.raw = {}; st.bad = {}; return made;
      },
      /** What is typed beside a line. It is words, so it is not a step of Undo: the box has the browser's own. */
      setNote: function (key, text) { return aside(function (x) { return D.setNote(x, id, v.at, key, text); }); },
      flip: function (line, kind, name) { keep({ what: (name || "A line") + (kind ? " marked " + kind : " back to its own mark"), box: null }); aside(function (x) { return D.setFlip(x, id, v.at, line, kind); }); },
      /** Back on the published numbers, with no test and no flipped mark. One step. */
      reset: function () { keep({ what: "Reset", box: null }); ctx.mutate(function (s) { return S.follow(S.begin(s, id, seed), id, v.at); }); ctx.mutateSide(function (x) { return D.setBoth(x, id, v.at, null, null); }); st.raw = {}; st.bad = {}; st.testOpen = {}; },
      undo: function () { return turn("undo"); }, redo: function () { return turn("redo"); } };
  };
  /** How many steps of an option are kept: the rules' number, and the store's own cap where the numbers are older than the rule. */
  V.stepLimit = function (ctx) { var u = (ctx.data.views || {}).undo; return u && u.steps ? u.steps : D.STEPS; };
  /** Leaving a box ends its step, so the next change to the same box is a new one. */
  V.seal = function (ctx, box) { if (!box || ctx.state.typing === box) ctx.state.typing = null; if (ctx.data && ctx.state.optionAt) ctx.mutateSteps(function (h) { var s = D.seal(h, ctx.data.id, ctx.state.optionAt, box); return s === h ? null : s; }); };
  /* a box and the up and down buttons beside it are one place: going from one to the other does not end the step */
  function placeOf(n) { return n && n.getAttribute ? n.getAttribute("data-for") || n.getAttribute("data-f") : null; }
  /* The box a change comes from is the one the event is on, which is not always the one with the cursor in it: a list picked with the
     cursor still in another box is its own step. Set while the event runs, cleared once its handlers are done. */
  var acting = null;
  ["input", "change", "click", "keydown"].forEach(function (t) {
    document.addEventListener(t, function (e) { var n = e.target; while (n && n.getAttribute && !placeOf(n)) n = n.parentNode; acting = n && n.getAttribute ? n : null; }, true);
    document.addEventListener(t, function () { acting = null; });
  });
  /* drawing the page again takes the box out and puts it back, which is not leaving it: so look once things have settled */
  document.addEventListener("focusout", function (e) { var k = placeOf(e.target); if (k && U.ctx && placeOf(e.relatedTarget) !== k) setTimeout(function () { if (placeOf(document.activeElement) !== k) V.seal(U.ctx, k); }, 0); });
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
    var st = ctx.state, id = ctx.data.id, comparing = st.view === "compare", changed = !O.now.follows || Object.keys(O.test).length > 0 || Object.keys(O.flips).length > 0;
    function saveName(text) {
      var r = null; O.change(function (s, p) { r = S.renameOption(s, p, O.at, text); if (r.ok) { st.opened[r.name] = O.was; if (r.name !== O.at) delete st.opened[O.at]; } return r.ok ? r.store : null; });
      /* the test, the marks and the steps go with the name */
      if (r.ok && r.name !== O.at) { ctx.mutateSide(function (x) { return D.renameOption(x, id, O.at, r.name); }); ctx.mutateSteps(function (h) { return D.renameSteps(h, id, O.at, r.name); }); }
      return r.ok ? "" : r.why;
    }
    var tabs = O.list.map(function (o) {
      var on = o.name === O.at, tone = V.toneOf(O, o.name);
      if (on && st.naming && st.naming.what === "option") return el("span", { class: "opt on", style: "--opt:" + tone }, V.dot(tone), V.nameBox(ctx, { id: "option-name", label: "Option name", save: saveName }));
      return el("span", { class: "opt" + (on && !comparing ? " on" : ""), style: "--opt:" + tone }, V.dot(tone), el("button", { type: "button", class: "opt-pick", "data-option": o.name, "aria-pressed": on && !comparing ? "true" : "false", onclick: function () { open(ctx, O, o.name); }, ondblclick: function () { V.rename(ctx, "option", o.name, "option-name"); } }, o.name),
        on && !comparing ? pencil("Rename", function () { V.rename(ctx, "option", o.name, "option-name"); }) : null);
    });
    st.tone = V.toneOf(O, O.at);
    function turn(which, name) { return el("button", { type: "button", class: "btn small", id: "option-" + which, disabled: name ? null : "disabled", title: name ? (which === "undo" ? "Undo: " : "Redo: ") + name : "Nothing to " + which, onclick: function () { O[which](); ctx.render(); } }, which === "undo" ? "\u21b6 Undo" : "\u21b7 Redo"); }
    return el("div", { class: "optbar", role: "group", "aria-label": "Options" }, tabs,
      el("button", { type: "button", class: "btn small", id: "option-add", title: "Copy this option", onclick: function () {
        var made = null; clean(ctx); O.change(function (s, p) { made = S.duplicate(s, p, O.at, stamp()); return made.store; });
        ctx.mutateSide(function (x) { return D.copyOption(x, id, O.at, made.name); });       /* the copy starts with the same test and marks, and no steps */
        st.view = "plan"; V.rename(ctx, "option", made.name, "option-name");
      } }, "+ Option"),
      el("span", { class: "spacer" }),
      comparing ? null : turn("undo", O.next.undo), comparing ? null : turn("redo", O.next.redo),
      !comparing && changed ? U.button("Reset", function () { clean(ctx); O.reset(); ctx.render(); }, "btn small opt-reset", "Back to the published numbers, with no test and no flipped mark. Undo takes it back.") : null,
      !comparing && O.list.length > 1 ? U.button("Delete", function () {
        var r = null, name = O.at, gone = null, went = null; clean(ctx); O.change(function (s, p) { r = S.remove(s, p, name); return r.ok ? r.store : null; });
        if (r.ok) {
          ctx.mutateSide(function (x) { var t = D.takeOption(x, id, name); gone = t.gone; return t.side; }); ctx.mutateSteps(function (h) { var t = D.takeSteps(h, id, name); went = t.gone; return t.history; });
          ctx.offerUndo(name + " deleted.", function () {
            var back = null; ctx.mutate(function (s) { var out = S.putBack(s, id, r.removed, r.place); back = out.at[id]; return out; });
            ctx.mutateSide(function (x) { return D.giveOption(x, id, back, gone); }); ctx.mutateSteps(function (h) { return D.giveSteps(h, id, back, went); });
          });
        }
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
  /** An amount too wide for a box at its usual size: millions with cents. */
  function wide(text) { return String(text).replace(/\D/g, "").length > 8; }
  /** o: { id, kind, v, label, wrong(v) returning a problem or null, set(v), blank (the hint in an empty box), cls } */
  V.box = function (ctx, o) {
    var st = ctx.state; st.raw = st.raw || {}; st.bad = st.bad || {};
    var raw = st.raw[o.id], why = st.bad[o.id], shown = raw !== undefined ? raw : V.text(o.kind, o.v);
    return el("input", { id: o.id, "data-f": o.id, type: "text", inputmode: "decimal", autocomplete: "off", "aria-label": o.label, class: ("cellin " + (o.cls || "") + (why ? " bad" : "") + (wide(shown) ? " long" : "")).trim(), "aria-invalid": why ? "true" : null, title: why || null, placeholder: o.blank || null,
      value: shown,
      oninput: function (e) {
        var r = V.read(o.kind, e.target.value), bad = r.why || o.wrong(r.v);
        /* typing that follows a click of the up or down button is a step of its own, so a refused value goes back to the clicked number */
        if (latest && !latest.goesOn(o.id)) latest.begin(o.id);
        st.raw[o.id] = e.target.value;
        if (bad) { st.bad[o.id] = bad; if (latest) latest.cancel(o.id); } else { delete st.bad[o.id]; o.set(r.v); if (latest) latest.wrote(); }
        ctx.render();
      },
      onkeydown: o.steps ? function (e) { if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); V.step(ctx, o, e.key === "ArrowUp" ? 1 : -1); ctx.render(); } : null,
      /* leaving a box tidies it where it stands: drawing the page here would swap the button under the pointer */
      onblur: function (e) { if (st.bad[o.id]) return; var r = V.read(o.kind, e.target.value); delete st.raw[o.id]; if (r.why) return; e.target.value = V.text(o.kind, r.v === "" ? o.v : r.v); e.target.classList.toggle("long", wide(e.target.value)); } });
  };
  function whyRow(ctx, id, span) { var why = ctx.state.bad && ctx.state.bad[id]; return why ? el("tr", { class: "why" }, el("td", { colspan: String(span) }, el("span", { class: "says bad", id: "why-" + id, role: "alert", text: why + " Not used until fixed." }))) : null; }

  // ---------------------------------------------------------------- the inputs table
  var SPAN = 7;
  function isOpen(ctx, g) { var o = ctx.state.open["g:" + g.key]; return o === undefined ? g.open === true : o; }
  /** Null where there is nothing to add up yet: a dash, never a zero. */
  function money(cents, real) { return cents === null ? el("span", { class: "mut", text: "-" }) :  el("span", { title: real === undefined ? null : U.exact(Math.round(real * 100)), text: U.usdPlain(cents) }); }
  function perSfText(v, sf) { return sf ? (v / sf <= -0.005 ? "-" : "") + "$" + Math.abs(v / sf).toFixed(2) : ""; }
  function forget(ctx, id) { if (ctx.state.raw) { delete ctx.state.raw[id]; delete ctx.state.bad[id]; } }
  /** One click of an up or down button, or an arrow key in the box. f: the box, with steps (the rules' list for its basis) and lim, its
   *  lowest and highest in its own basis. A value the box refuses is a limit too: the number stays where it is. */
  V.step = function (ctx, f, dir) {
    var st = ctx.state, raw = st.raw && !(st.bad || {})[f.id] ? st.raw[f.id] : undefined, r = raw === undefined ? null : V.read(f.kind, raw), v = r && typeof r.v === "number" ? r.v : typeof f.v === "number" ? f.v : 0, lim = f.lim || [], next = C.step(v, dir, f.steps, lim[0], lim[1]);
    if (next === v || f.wrong(next)) return false;
    forget(ctx, f.id); st.typing = null; f.set(next);
    return true;
  };
  function stepper(ctx, f) {
    if (!f.steps) return null;
    function b(dir) { return el("button", { type: "button", class: "stp", tabindex: "-1", "data-for": f.id, "data-f": f.id + (dir > 0 ? "+" : "-"), "data-what": f.label, "aria-label": f.label + (dir > 0 ? ", up" : ", down"), onclick: function () { V.step(ctx, f, dir); ctx.render(); } }, dir > 0 ? "\u25B4" : "\u25BE"); }
    return el("span", { class: "stps" }, b(1), b(-1));
  }
  /** A box with its up and down buttons. */
  V.stepBox = function (ctx, f) { return f.steps ? el("span", { class: "cinw" }, V.box(ctx, f), stepper(ctx, f)) : V.box(ctx, f); };
  /** The published value of a changed number, and one click back to it. f.back: { text, act }. */
  function backTo(ctx, f) {
    return f.back ? el("button", { type: "button", class: "backto", id: f.id + "-back", tabindex: "-1", title: "Back to the published " + f.back.text, "aria-label": f.label + ", back to the published " + f.back.text, onclick: function () { forget(ctx, f.id); f.back.act(); ctx.render(); } }, "\u21A9\u00a0" + f.back.text) : null;
  }
  /** The button that opens what is under a line: its assumptions, its fixed or variable mark, and what the reference project paid.
   *  skip: Tab passes it by, so it goes from one field's box to the next. The Assumptions button opens it from the keyboard. */
  function more(ctx, f, skip) {
    if (!f.detail) return null;
    var st = ctx.state, on = detailOn(ctx, f), a = f.detail.asm;
    if (!a && !f.detail.kind && !f.detail.ref) return null;
    return el("button", { type: "button", tabindex: skip ? "-1" : null, class: "icon more" + (a && a.text ? " has" : ""), id: f.id + "-more", "data-f": f.id + "-more", "aria-expanded": on ? "true" : "false", "aria-label": (on ? "Close " : "Open ") + f.label, title: f.detail.hint || "Assumptions", onclick: function () { st.open["t:" + f.id] = !on; ctx.render(); } }, on ? "\u25BE" : "\u25B8");
  }
  /** Open by its own arrow, or with every other line by the Assumptions button. Its own arrow wins. */
  function detailOn(ctx, f) { var own = ctx.state.open["t:" + f.id]; return own === undefined ? !!ctx.state.asmAll : own; }
  /** What stands behind a line, as detail.asm. from: where the number comes from. math: how it gets to its total, the test's under the
   *  baseline's. Both are words the page makes from what it already shows. text: the owner's own, kept with the option. */
  V.asm = function (O, key, from, math) { return { from: from.filter(Boolean), math: math.filter(Boolean), text: O.notes[key] || "", set: function (v) { return O.setNote(key, v); } }; };
  /** How interest gets to its total: each month's balance times the rate, said as the average balance over the months that carry any. */
  V.interestMath = function (rate, by, whole) {
    var n = by.filter(function (v) { return v > 0.005; }).length;
    if (!n || !rate) return V.text("percent", rate) + " a year = " + U.usdPlain(whole * 100);
    return V.text("percent", rate) + " / 12 x " + C.plural(n, "month", "months") + " x " + U.usdPlain(Math.round(whole / (rate / 12 * n)) * 100) + " average balance = " + U.usdPlain(whole * 100);
  };
  function asmBox(ctx, f) {
    var a = f.detail.asm, id = f.id + "-asm";
    function row(k, list) { return list.length ? el("div", { class: "arow" }, el("span", { class: "ak", text: k }), el("div", { class: "av", "data-asm": k.toLowerCase() }, list.map(function (x) { return el("div", { text: x }); }))) : null; }
    return el("div", { class: "asm" }, row("Source", a.from), row("Math", a.math), el("div", { class: "arow" }, el("label", { class: "ak", for: id, text: "Assumption" }),
      el("textarea", { rows: "1", class: "asmtext", id: id, "data-f": id, maxlength: "2000", placeholder: "Type one", "aria-label": f.label + ", assumption", value: a.text,
        oninput: function (e) { if (a.set(e.target.value) === false) ctx.render(); var b = document.getElementById(f.id + "-more"); if (b) b.classList.toggle("has", e.target.value.trim() !== ""); } })));
  }
  function detailRows(ctx, f, span) {
    var d = f.detail, parts = [], own = ctx.state.open["t:" + f.id];
    if (!d || !(d.asm || d.kind || d.ref) || !detailOn(ctx, f)) return [];
    if (d.asm) parts.push(asmBox(ctx, f));
    if (own) {
      if (d.kind) parts.push(el("div", { class: "dkind" }, el("span", { class: "mut", text: "Counts as" }), U.toggle(d.kind.pick, d.kind.v, function (k) { d.kind.set(k); ctx.render(); }, f.label + ", " + d.kind.pick.map(function (x) { return x[1].toLowerCase(); }).join(" or ")), d.kind.flipped ? el("span", { class: "nmark on", title: "Your mark. The rule gives " + d.kind.rule + ".", text: "flipped" }) : null));
      if (d.ref) parts.push(d.ref());
    }
    return [el("tr", { class: "ln detail", "data-detail": f.id }, el("td", { colspan: String(span) }, el("div", { class: "dwrap" }, parts)))];
  }
  /** The Test column: a box of its own beside the line's, in the test's color. It shows the baseline's number until changed. */
  function testCell(ctx, f) {
    var t = f && f.detail && f.detail.test;
    return el("td", { class: "cin tbx" + (t && t.on ? " set" : "") }, t ? el("div", { class: "tboxw" }, t.pick ? select(ctx, t) : V.stepBox(ctx, t), t.on ? el("button", { type: "button", class: "tclr", id: t.id + "-clear", tabindex: "-1", title: "Back to the baseline's number", "aria-label": t.label + ", back to the baseline's number", onclick: function () { forget(ctx, t.id); t.set(""); ctx.render(); } }, "\u00d7") : null) : null);
  }
  /** A test value's amount and what it moves the line by. test.gain: more is better on this line (the sale price), so a higher test
   *  shows in the good color and a lower one in the bad. */
  function testSays(t, whole) {
    if (!t || !t.on || t.amount === null || t.amount === undefined) return null;
    return el("span", { class: "dnow", id: t.id + "-says" }, whole === undefined ? null : el("b", { text: U.usdPlain((whole === null ? t.amount : whole) * 100) }),
      t.diff === null || t.diff === undefined ? null : el("span", { class: !t.diff ? "mut" : (t.diff > 0) === !!t.gain ? "dnc" : "upc", text: U.usdPlain(t.diff * 100, { plus: true }) }), t.held ? el("span", { class: "nmark on warn", title: t.held, text: "at paid" }) : null);
  }
  /**
   * groups, in order. A group is one of
   *   { key, label, fields: [{ id, label, kind, v, unit, says, wrong, set, blank, pick }], says }
   *   { key, label, cost: true, lines: [{ id, name, v, kind, per, pers, total, whole, off, note, wrong, set, setPer, setName, drop, start, end, curve, own, bar }], whole, total, share, add }
   *   { sum: true, label, whole, total, share }
   *   { block: true, label, whole, total, share, says }      the head of a block of groups, as Fixed costs
   * whole: the whole dollars shown (they add up); total: the real amount, for the hover and per SF. test: the same whole dollars in the test.
   * A line or a field can carry steps and lim (up and down buttons), back (the published value) and detail: { test, asm, kind, ref }.
   * o.test: { on, any, n, set(on), adopt(), save(), clear() }, the Test column. n: how many boxes are in test. o.kinds: { view, pick, set(view) }, how the lines are listed.
   */
  V.inputs = function (ctx, o) {
    var st = ctx.state, timing = o.timing && st.inputsMode === "timing", T = !timing && o.test && o.test.on, span = T ? SPAN + 2 : SPAN, lead = T ? "5" : "4", rows = [], some = o.groups.filter(function (g) { return !g.sum && !g.block && (g.fields || g.lines); });
    var allOpen = some.every(function (g) { return isOpen(ctx, g); });
    if (timing) { o.groups = o.groups.filter(function (g) { return g.key === "timing"; }).concat(o.groups.filter(function (g) { return g.cost; }).map(function (g) { return g.lines.length ? Object.assign({}, g, { fields: null, add: null }) : null; }).filter(Boolean)); some = o.groups; allOpen = some.every(function (g) { return isOpen(ctx, g); }); }
    function push(x) { if (x) rows.push(x); }
    /* the test's amount beside the baseline's, marked where the two differ */
    /* A row reads as changed by the test only when its real amount moved: the whole dollars of an untouched row can differ by one,
       because each column shares out its own rounding. real and was: the row's amount in the test and in the baseline, where it has them. */
    function tcell(v, base, real, was, t) { var moved = typeof real === "number" && typeof was === "number" ? Math.abs(real - was) > 0.005 : v !== base; return T ? el("td", { class: "num tcol" + (v !== undefined && v !== null && moved ? " chg" : "") }, v === undefined ? null : v !== null && testSays(t, v) || money(v === null ? null : v * 100)) : null; }
    function sums(g, cls, first) {
      return el("tr", { class: cls, "data-group": g.key }, first, el("td", { class: "num", id: g.sum ? "total-" + g.key : null }, money(g.whole === null ? null : g.whole * 100, g.total)), tcell(g.test, g.whole, g.testReal, g.total),
        el("td", { class: "num mut psf", text: g.whole === null ? "" : perSfText(g.total, o.sf) }), el("td", { class: "num mut pc", text: g.share === undefined || !isFinite(g.share) ? "" : C.percent(g.share, 1) }));
    }
    o.groups.forEach(function (g) {
      if (g.sum) { rows.push(sums(g, "total", el("td", { colspan: lead, text: g.label }))); return; }
      if (g.block) { rows.push(sums(g, "blk", el("td", { colspan: lead }, g.label, g.says ? el("span", { class: "gsays", text: g.says }) : null))); return; }
      if (!g.fields && !g.lines) { rows.push(el("tr", { class: "grp", "data-group": g.key }, el("td", { colspan: String(span) }, el("span", { class: "caret" }), g.label, el("span", { class: "gsays", text: g.says })))); return; }
      var on = isOpen(ctx, g);
      function flip() { st.open["g:" + g.key] = !on; ctx.render(); }
      rows.push(el("tr", Object.assign(U.clickable("grp click", flip), { "data-group": g.key, "aria-expanded": on ? "true" : "false" }), el("td", { colspan: lead }, U.caret(on), g.label, g.says ? el("span", { class: "gsays", text: g.says }) : null),
        el("td", { class: "num" }, g.cost ? money(g.whole === null ? null : g.whole * 100, g.total) : null), tcell(g.test, g.whole, g.testReal, g.total), el("td", { class: "num mut psf", text: g.cost && !timing && g.whole !== null ? perSfText(g.total, o.sf) : "" }), el("td", { class: "num mut pc", text: timing || g.share === undefined || !isFinite(g.share) ? "" : C.percent(g.share, 1) })));
      if (!on) { (g.lines || []).concat(g.fields || []).forEach(function (l) { if (st.bad && (st.bad[l.id] || st.bad[l.id + "-t"])) st.open["g:" + g.key] = true; }); if (!st.open["g:" + g.key]) return; }
      (g.fields || []).forEach(function (f) {
        rows.push(el("tr", { class: "ln" + askRow(f.note), "data-field": f.id }, el("td", null, more(ctx, f, true), el("label", { for: f.id, text: f.label }), mark(f.note)), /* a list with no unit beside it takes the unit's column too, so a month and its year fit in the narrow columns of the Timing view */
          f.pick && !(T ? f.detail && f.detail.test : f.per || f.unit) ? el("td", { class: "cin", colspan: "2" }, select(ctx, f)) : [el("td", { class: "cin" }, f.pick ? select(ctx, f) : f.locked ? el("span", { class: "fixed mut", id: f.id, text: V.text(f.kind, f.v) }) : V.stepBox(ctx, f)), T ? testCell(ctx, f) : null, el("td", { class: "per", id: "unit-" + f.id }, f.per ? perSelect(f) : f.unit || "")],
          el("td", { colspan: String(T && !(f.pick && !(f.detail && f.detail.test)) ? span - 4 : span - 3), class: "says", id: "says-" + f.id }, backTo(ctx, f), T ? testSays(f.detail && f.detail.test) : null, f.says || "")));
        push(whyRow(ctx, f.id, span)); if (T) push(whyRow(ctx, f.id + "-t", span));
        if (!timing) detailRows(ctx, f, span).forEach(push);
      });
      if (g.cost) {
        (g.lines || []).forEach(function (l) {
          rows.push(timing ? timeRow(ctx, l, o) : costRow(ctx, l, o, tcell, T)); push(whyRow(ctx, l.id, span) || whyRow(ctx, l.id + "-start", span) || whyRow(ctx, l.id + "-end", span)); if (T) push(whyRow(ctx, l.id + "-t", span));
          if (!timing) detailRows(ctx, l, span).forEach(push);
        });
        if (g.add) rows.push(el("tr", { class: "ln addrow" }, el("td", { colspan: String(span) }, U.button("+ Line", g.add, "link", "Add a line to " + g.label))));
        if (g.foot) rows.push(el("tr", { class: "ln gfoot" }, el("td", { colspan: String(span), class: "says", text: g.foot })));
      }
    });
    var head = timing ? ["", "Start month", "End month", "Curve", "Total", "", ""] : T ? ["", "Input", "Test", "", "", "Total", "Test total", "$/SF", "% cost"] : ["", "Input", "", "", "Total", "$/SF", "% cost"];
    var K = o.kinds, X = o.test, bar = !timing && (K || X) ? el("div", { class: "cardbar inbar" },
      K ? U.toggle(K.pick, K.view, function (k) { K.set(k); ctx.render(); }, "How the cost lines are listed") : null, el("button", { type: "button", class: "link", id: "asm-all", "aria-pressed": st.asmAll ? "true" : "false", title: "Source, math and your own words under every line", onclick: function () { st.asmAll = !st.asmAll; Object.keys(st.open).forEach(function (k) { if (k.slice(0, 2) === "t:") delete st.open[k]; }); ctx.render(); } }, st.asmAll ? "Hide assumptions" : "Assumptions"), el("span", { class: "spacer" }),
      X ? el("button", { type: "button", class: "btn small testbtn" + (T ? " on" : ""), id: "test-column", "aria-pressed": T ? "true" : "false", title: T ? "Close the Test column. What is in it is kept." : "A second entry box beside every line, to try a number without changing the option", onclick: function () { X.set(!T); if (T) [st.raw, st.bad].forEach(function (m) { Object.keys(m || {}).forEach(function (k) { if (/-t$/.test(k)) delete m[k]; }); }); ctx.render(); } }, (T ? "Close test" : "Test column") + (X.n ? " (" + X.n + ")" : "")) : null) : null, testbar = !timing && T ? el("div", { class: "cardbar testbar", role: "group", "aria-label": "Test" }, el("span", { text: X.n ? C.plural(X.n, "number", "numbers") + " in test" : "Type in the Test column. The option does not change." }), el("span", { class: "spacer" }),
      X && X.any ? U.button("Make test the baseline", function () { X.adopt(); ctx.render(); }, "btn small", "Write the test values into this option and clear the test. Undo takes it back.") : null,
      X && X.any ? U.button("Save test as option", function () { var made = X.save(); ctx.say(""); V.rename(ctx, "option", made, "option-name"); }, "btn small", "Keep the test values as an option of their own. This one goes back to its baseline.") : null,
      X && X.any ? U.button("Clear test", function () { X.clear(); ctx.render(); }, "btn small", "Drop every test value. Undo takes it back.") : null) : null;
    return el("section", { class: "card inputs", "data-card": "plan_inputs" }, el("div", { class: "hd" }, el("h2", { text: "Inputs" }), o.live ? el("div", { class: "live" + (o.live.test ? " two" : ""), "aria-hidden": "true" }, o.live.test ? el("span", { class: "lk" }, el("i", { text: "Base" }), el("i", { class: "lt", text: "Test" })) : null, o.live.map(function (r) { return el("span", { "data-live": r.key }, r.label + " ", el("span", { class: "lv" }, el("b", { class: r.bad ? "badt" : null, text: r.text }), r.test ? el("b", { class: "lt", text: r.test }) : null)); })) : null, el("div", { class: "sp" },
      U.button(allOpen ? "Collapse all" : "Expand all", function () { some.forEach(function (g) { st.open["g:" + g.key] = !allOpen; }); ctx.render(); }, "link", null),
      o.timing ? U.toggle([["cost", "Cost"], ["timing", "Timing"]], timing ? "timing" : "cost", function (k) { st.inputsMode = k; ctx.render(); }, "Cost or timing of each line") : null)), bar, testbar,
      el("table", { class: "plan" + (timing ? " timing" : "") + (T ? " t9" : ""), id: "plan-inputs" }, el("thead", null, el("tr", null, head.map(function (h, i) { return el("th", { class: (i > 3 || i === 1 || (!!T && i === 2) || (timing && i === 2) ? "num" : "") + (T && i === 2 ? " tbh" : "") + (!timing && i === head.length - 1 ? " pc" : !timing && i === head.length - 2 ? " psf" : "") || null, text: h }); }))), el("tbody", null, rows)));
  };
  /** The results that stay in view at the top of the inputs once the page is scrolled past Returns. tested: the Test column's rows while it
   *  is open, so a test typed far down the page shows what it does; { problem } when the test has no result. */
  V.live = function (rows, cfg, tested) {
    function one(list, k) { var r = list.filter(function (x) { return x.key === k; })[0], s = V.show(r, cfg); return { key: k, label: r.label, text: s.text.replace(k === "total" ? "-" : "", ""), bad: s.bad }; }
    var out = ["total", "profit", "irr"].map(function (k) { var x = one(rows, k); if (tested) x.test = tested.rows ? one(tested.rows, k).text : "no result"; return x; });
    out.test = !!tested;
    return out;
  };
  document.addEventListener("scroll", function (e) { if (e.target.classList && e.target.classList.contains("main")) document.body.classList.toggle("down", e.target.scrollTop > 260); }, true);
  /** Where a number came from, on hover: est for an estimate or a placeholder, src for a number with a source. */
  var FAR = /not counted until typed/i;
  function kindOf(note) { return !note ? "" : !/^(placeholder|estimate)/i.test(note) && /\bactual\b|agreed|signed/i.test(note) ? "src" : FAR.test(note) ? "not counted" : "est"; }
  function mark(note) { return note ? el("span", { class: "nmark" + (kindOf(note) === "src" ? "" : " asks"), title: note, text: kindOf(note) }) : null; }
  /** The look of a row's boxes: an input that rests on an estimate, or on nothing yet, is in question. */
  function askRow(note) { return note && kindOf(note) !== "src" ? " asks" : ""; }
  var PER = { total: "$", sf: "$/SF", unit: "$/unit", pct: "%", month: "$/month", unsold: "$/unit/month" };
  V.PER = PER;
  function perSelect(f) {
    if (!f.pers || f.pers.length < 2) return el("span", { class: "unit", text: f.perText || PER[f.per] || "" });
    return el("select", { class: "persel", id: f.id + "-per", "data-f": f.id + "-per", "aria-label": f.label + ", basis", onchange: function (e) { f.setPer(e.target.value); } }, f.pers.map(function (p) { var o = el("option", { value: p, text: p === "pct" && f.pctOf ? "% of " + f.pctOf : PER[p] }); if (p === f.per) o.selected = true; return o; }));
  }
  function select(ctx, f) { return el("select", { class: "cellin", id: f.id, "data-f": f.id, "aria-label": f.label, onchange: function (e) { f.set(e.target.value); ctx.render(); } }, f.pick.map(function (p) { var o = el("option", { value: p[0], text: p[1] }); if (p[0] === f.v) o.selected = true; return o; })); }
  function nameCell(ctx, l) {
    var inner = l.setName ? el("textarea", { rows: "1", class: "linename", id: l.id + "-name", "data-f": l.id + "-name", "aria-label": "Line name", maxlength: "80", value: l.name, title: l.name, onkeydown: function (e) { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } }, oninput: function (e) { if (/\n/.test(e.target.value)) e.target.value = e.target.value.replace(/\s*\n\s*/g, " "); l.setName(e.target.value); } }) : el("label", { for: l.id, text: l.name });
    return el("td", { class: "lname" + (l.detail ? " hasmore" : "") + (l.back ? " hasback" : "") + (l.chip ? " haschip" : "") + (l.setName && FAR.test(l.note || "") ? " far" : "") }, more(ctx, l), inner, mark(l.note), el("span", { class: "lx" }, l.chip ? el("span", { class: "kchip " + l.chip.cls, title: l.chip.title || null, text: l.chip.text }) : null, l.tag || null, backTo(ctx, l), l.drop ? el("button", { type: "button", class: "icon drop", title: "Remove line", "aria-label": "Remove " + l.name, onclick: function () { ["", "-t", "-start", "-end"].forEach(function (x) { forget(ctx, l.id + x); }); l.drop(); } }, "\u00d7") : null));
  }
  function costRow(ctx, l, o, tcell, T) {
    return el("tr", { class: "ln" + (l.off ? " off" : "") + (l.grey ? " final" : "") + askRow(l.note), "data-line": l.id, "data-kind": l.kindOf || null }, nameCell(ctx, l),
      el("td", { class: "cin" }, l.set ? V.stepBox(ctx, l) : el("span", { class: "fixed", text: l.shown || "" })), T ? testCell(ctx, l.off ? null : l) : null, el("td", { class: "per", colspan: "2" }, l.set ? perSelect(l) : l.perText || ""),
      el("td", { class: "num" }, l.off ? el("span", { class: "mut", text: l.off }) : money(l.whole === null ? null : l.whole * 100, l.total)), tcell(l.off ? undefined : l.testWhole, l.whole, l.testReal, l.total, l.detail && l.detail.test), el("td", { class: "num mut psf", text: l.off || l.whole === null ? "" : perSfText(l.total, o.sf) }), el("td", { class: "num mut pc", text: l.off || l.whole === null || !o.cost || l.share === false ? "" : C.percent(l.total / o.cost, 1) }));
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
  var KEYROW = { profit: 1, loan: 1 }, NONE = { "$0": 1, "+0.0 pts": 1, "-0.0 pts": 1, "+0.00x": 1 };
  /** What a result moved by against another: dollars, points or times. */
  function delta(b, r) {
    if (b && typeof b.v === "number" && typeof r.v === "number") return r.kind === "money" ? U.usdPlain((Math.round(r.v) - Math.round(b.v)) * 100, { plus: true }) : r.kind === "percent" ? pts(r.v - b.v) : r.kind === "times" ? (r.v >= b.v ? "+" : "") + (r.v - b.v).toFixed(2) + "x" : "";
    if (b && r.kind === "irr" && r.v && b.v && r.v.state === "rate" && b.v.state === "rate") return pts(r.v.rate - b.v.rate);
    return "";
  }
  /** test: { rows } with the same keys, shown in a Test column with what changed, or { problem } where the test gives no result. */
  V.table = function (ctx, id, rows, cfg, test) {
    return el("table", { class: "res" + (test ? " tested" : ""), id: id }, test ? el("thead", null, el("tr", null, U.th(""), U.th("Base", true), U.th("Test", true), U.th("Change", true))) : null, el("tbody", null, rows.filter(Boolean).map(function (r) {
      if (r.head) return el("tr", { class: "head" }, el("td", { colspan: test ? "4" : "2", text: r.head }));
      var s = V.show(r, cfg), x = test && test.rows ? test.rows.filter(function (y) { return y && y.key === r.key; })[0] : null, xs = x ? V.show(x, cfg) : null, d = x ? delta(r, x) : "";
      return el("tr", { "data-row": r.key, class: KEYROW[r.key] ? "strong keyrow" : r.strong ? "strong" : null }, el("td", null, r.label, r.sub ? el("span", { class: "rsub", text: r.sub }) : null), el("td", { class: "num" + (s.bad ? " badt" : ""), title: s.tip, text: s.text }),
        test ? el("td", { class: "num tcol" + (xs && xs.bad ? " badt" : ""), "data-test": r.key, title: xs ? xs.tip : test.problem || null, text: xs ? xs.text : test.problem ? "n/a" : "" }) : null,
        test ? el("td", { class: "num mut chgc", "data-change": r.key, text: NONE[d] ? "" : d }) : null);
    })), test && test.problem ? el("tfoot", null, el("tr", null, el("td", { colspan: "4", class: "says bad", id: id + "-test-problem", text: "Test: " + test.problem }))) : null);
  };
  /** A downside typed the wrong way round: 5% on the price is a higher price. */
  V.wrongWay = function (which, key, v) { return which !== "downside" || typeof v !== "number" ? null : key === "price" && v > 0 ? "Type " + V.text("percent", -v) + " for a lower price." : key === "hard" && v < 0 ? "Type " + V.text("percent", -v) + " for a higher cost." : null; };
  /** A folded case: its three percentages, then its results beside the base. o: { which, label, fields, rows, base, problem } */
  V.scenario = function (ctx, o) {
    var prefix = o.which === "downside" ? "d" : "u", bad = Object.keys(ctx.state.bad || {}).some(function (k) { return k.indexOf("f-" + prefix + "_") === 0; });
    if (bad) ctx.state.open["f:case-" + o.which] = true;
    return U.fold("case-" + o.which, o.label, function () {
      return [el("div", { class: "shocks" }, o.fields.map(function (f) { return el("div", { class: "shock", "data-field": f.id }, el("label", { for: f.id }, el("span", { text: f.label }), V.box(ctx, f)), backTo(ctx, f)); })),
        o.fields.map(function (f) { var w = ctx.state.bad[f.id]; return w ? el("p", { class: "says bad", id: "why-" + f.id, role: "alert", text: f.label + ": " + w }) : null; }),
        o.problem ? el("p", { class: "note bad", text: o.problem }) : el("table", { class: "res", id: "res-" + o.which }, el("thead", null, el("tr", null, U.th(""), U.th(o.label, true), U.th("vs base", true))), el("tbody", null, o.rows.map(function (r) {
          var b = o.base.filter(function (x) { return x.key === r.key; })[0], s = V.show(r, o.cfg), d = delta(b, r);
          return el("tr", { "data-row": r.key, class: r.strong ? "strong" : null }, el("td", { text: r.label }), el("td", { class: "num" + (s.bad ? " badt" : ""), title: s.tip, text: s.text }), el("td", { class: "num mut", text: d }));
        }))), o.problem || !o.more ? null : o.more()];
    }, "case");
  };
  /** A small heading inside a card, with a mark beside it. */
  V.sub = function (text, mark) { return el("div", { class: "subhd" }, el("h3", { text: text }), mark || null); };
  /** "With and without the loan": the project paid in cash beside his share with the loan, each row worked the same way in both.
   *  a, b: { profit, irr, multiple, npv, money_in, rate } in dollars. id: the table's id. */
  V.twoWays = function (id, a, b, cfg, says) {
    var rate = Math.abs(a.rate - b.rate) < 1e-9 ? C.percent(a.rate, 0) : C.percent(a.rate, 0) + " and " + C.percent(b.rate, 0);
    var rows = [["profit", "Profit", "money"], ["irr", "IRR", "irr"], ["multiple", "Equity multiple", "times"], ["npv", "NPV at " + rate, "money"], ["money_in", "Money in", "money"]];
    return el("div", { class: "twoways" }, V.sub("With and without the loan"), el("table", { class: "res twocol", id: id }, el("thead", null, el("tr", null, U.th(""), U.th("Project, no loan", true), U.th("Yours, with the loan", true))), el("tbody", null, rows.map(function (r) {
      return el("tr", { "data-row": r[0] }, el("td", { text: r[1] }), [a, b].map(function (x, i) { var s = V.show({ kind: r[2], v: x[r[0]], real: x.real && x.real[r[0]] }, cfg); return el("td", { class: "num" + (s.bad ? " badt" : ""), "data-col": i ? "yours" : "project", title: s.tip, text: s.text }); }));
    }))), says ? el("p", { class: "sm mut", text: says }) : null);
  };
  /** A plain table of money by column. o: { id, head: [text], rows: [{ key, label, cells: [dollars or null or text], strong, note }] } */
  V.moneyTable = function (o) {
    function cell(v) { return typeof v === "string" ? el("td", { class: "num", text: v }) : v === null || v === undefined ? el("td", { class: "num" }) : el("td", { class: "num" + (v < 0 ? " badt" : ""), text: U.usdPlain(Math.round(v) * 100) }); }
    return el("div", { class: "wide" }, el("table", { class: "res cols", id: o.id }, el("thead", null, el("tr", null, o.head.map(function (h, i) { return U.th(h, i > 0); }))), el("tbody", null, o.rows.map(function (r) {
      return el("tr", { "data-row": r.key, class: r.strong ? "strong" : null }, el("td", null, r.label, r.sub ? el("span", { class: "rsub", text: r.sub }) : null), r.cells.map(cell));
    }))));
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

  // ---------------------------------------------------------------- cash flow timing
  /** Whole dollars by month that add up to the whole total: each month shows what the running total, rounded, went up by. */
  function wholeBy(row, total) {
    var run = 0, was = 0, t = total === undefined ? Math.round(row.reduce(function (a, b) { return a + b; }, 0)) : total, last = row.length - 1;
    /* the dollar that rounding leaves over goes in the last month that has money in it, never in an empty month after it */
    while (last > 0 && Math.abs(row[last]) < 0.005) last--;
    if (!row.some(function (v) { return Math.abs(v) >= 0.005; })) last = row.length - 1;
    return row.map(function (v, i) { run += v; var now = i >= last ? t : (run < 0 ? -1 : 1) * Math.round(Math.abs(run) + 1e-7), out = now - was; was = now; return out; });
  }
  V.wholeBy = wholeBy;
  /** A running total of a row. */
  V.running = function (by) { var t = 0; return by.map(function (v) { t += v; return t; }); };
  var WHO = [["equity", "Equity", "#257de0"], ["draw", "Loan draws", "#f47230"], ["call", "Cash calls", "#00b894"]];
  /** A column's months as one label: one month, or its first to its last, with the year once where both are in it. */
  function spanName(months, c) { var a = months[c[0]], b = months[c[1]]; return c[0] === c[1] ? b : (/ \d\d$/.test(a) && a.slice(-3) === b.slice(-3) ? a.slice(0, -3) : a) + " to " + b; }
  /** The table under the charts. o: { months: [label], rows: [{ key, label, by, kind: "sum" | "end", strong, head }] }, every number in whole dollars already. */
  function cashTable(o, step) {
    var n = o.months.length, cols = [];
    for (var i = 0; i < n; i += step) cols.push([i, Math.min(n, i + step) - 1]);
    function cell(r, c) { if (r.kind === "end") return r.by[c[1]]; var t = 0; for (var k = c[0]; k <= c[1]; k++) t += r.by[k]; return t; }
    function td(v) { return el("td", { class: "num" + (v < 0 ? " badt" : v === 0 ? " zero" : ""), text: v === 0 ? "-" : (v < 0 ? "-" : "") + Math.abs(v).toLocaleString("en-US") }); }
    return el("div", { class: "wide" }, el("table", { class: "cash", id: "cash-table" }, el("thead", null, el("tr", null, el("th", { text: "" }), el("th", { class: "num", text: "Total" }), cols.map(function (c) { return el("th", { class: "num", text: spanName(o.months, c) }); }))),
      el("tbody", null, o.rows.map(function (r) {
        if (r.head) return el("tr", { class: "head" }, el("td", { colspan: String(cols.length + 2), text: r.head }));
        return el("tr", { "data-row": r.key, class: (r.strong ? "strong" : "") + (r.kind === "end" ? " run" : "") || null }, el("td", { text: r.label }), r.kind === "end" ? el("td", { class: "num" }) : td(r.by.reduce(function (a, b) { return a + b; }, 0)), cols.map(function (c) { return td(cell(r, c)); }));
      }))));
  }
  /**
   * The card under the page: key numbers, three charts that share their months, and the table the returns are worked from.
   * o: { card: the engine's rows by month in dollars { stage, who, loan, you, project, marks }, months: [label], stages: [[key, label, color]],
   *      head: words beside the title while it is folded, keys: [{ id, label, value, sub, mark }], table: { rows } as whole dollars,
   *      peak: the key's peak loan in dollars, which can sit inside a closing month, above every month end,
   *      plan: true where the months are a plan beside a record, says: the caption, recorded: { line: cents by month or null, upto, text } , notes: [words] }
   */
  V.cashCard = function (ctx, o) {
    var st = ctx.state, open = st.open, n = o.months.length, width = Math.min(window.innerWidth - 74, 2696) - 42, room = Math.floor((width - 280) / 84), size = st.cashBy || (n <= room ? "1" : "3"), step = Number(size), bars = st.cashBars || "stage";
    var d = el("details", { class: "fold card cashcard", "data-fold": "cash", "data-card": "cash_timing" }, el("summary", null, el("span", { class: "ftitle", text: "Cash flow timing" }), el("span", { class: "fsum", id: "cash-head" }, o.head.filter(Boolean).map(function (t) { return el("span", { text: t }); })))), drawn = false;
    function cents(list) { return list.map(function (v) { return v === null || v === undefined ? null : Math.round(v * 100); }); }
    function spanOf(c) { return spanName(o.months, c); }
    function body() {
      var g = L.cashGroup(o.card, step), labels = g.cols.map(spanOf), tagged = o.plan ? el("span", { class: "tag plan", title: "The money plan's months, also for months already paid.", text: "Plan" }) : null;
      function titleOf(text, more) { return el("div", { class: "ctitle" }, el("h3", { text: text }), o.plan ? tagged.cloneNode(true) : null, more || null); }
      function words(m) { var v = "$" + C.compact(Math.round(m.v * 100), 2); return m.kind === "closing" ? (m.units > 1 ? m.units + " closings, " : "Closing, ") + v + " net" : m.kind === "returned" ? v + " back to you at loan closing" : v + " needed to pay off the loan"; }
      /* marks: closings, and cash that is no cost: together by column over the bars, each at its own month on the lines */
      function marked(kinds, size) { var at = {}, marks = [];
        o.card.marks.forEach(function (m) { var k = Math.floor(m.m / size) + "|" + m.kind; if (!at[k]) marks.push(at[k] = { at: Math.floor(m.m / size), kind: m.kind, v: 0, units: 0 }); at[k].v += m.v; at[k].units += m.units || 0; });
        return marks.map(function (m) { return { at: m.at, kind: m.kind, text: kinds.indexOf(m.kind) >= 0 ? words(m) : null }; }); }
      var rows = bars === "who" ? WHO.map(function (w) { return { name: w[1], color: w[2], values: cents(g.who.filter(function (r) { return r.key === w[0]; })[0].by) }; })
        : o.stages.map(function (s) { var r = g.stage.filter(function (x) { return x.key === s[0]; })[0]; return r ? { name: s[1], color: s[2], values: cents(r.by) } : null; }).filter(function (s) { return s && s.values.some(Boolean); });
      var wide = Math.max(70, 6 * Math.max.apply(null, labels.map(function (t) { return t.length; })) + 12);   /* room for the longest date */
      var every = Math.max(1, Math.ceil(labels.length / Math.max(6, Math.floor((window.innerWidth - 200) / wide)))), common = { labels: labels, edges: step > 1, fmt: U.usdPlain, left: 64, labelEvery: every, skipZero: true };
      /* the two lines are the table's own rows, by month in every view: drawn, labelled and read from one place. The bars are labelled with the table's total */
      var TB = {}; o.table.rows.forEach(function (r) { if (r.key) TB[r.key] = r.by; });
      var tops = g.cols.map(function (c) { var t = 0; for (var k = c[0]; k <= c[1]; k++) t += TB.total[k] + (TB.staging ? TB.staging[k] : 0); return t * 100; });   /* the bars carry staging too, where the table has a row for it */
      function far(line, way) { var at = 0; line.forEach(function (v, i) { if (way * v > way * line[at]) at = i; }); return at; }
      function named(word, line, at) { return word + " " + U.usdPlain(line[at]) + (step > 1 ? ", in " + o.months[at] : ""); }
      var run = cents(TB.you_run), loan = cents(TB.balance), low = far(run, -1), top = far(loan, 1), rec = o.recorded && o.recorded.line && o.recorded.upto > 0 ? o.recorded : null;
      var lines = { kind: "lines", by: { size: step, months: o.months } };
      var loanSeries = rec ? [{ name: "Recorded balance", color: "#257de0", values: rec.line, upto: rec.upto }] : [{ name: "Loan balance", color: "#257de0", values: loan }];
      var loanPoints = rec ? [{ at: rec.upto - 1, text: U.usdPlain(rec.line[rec.upto - 1]) + " recorded" }] : [{ at: top, text: named(o.peak && o.peak * 100 > loan[top] + 100 ? "Highest month end" : "Peak", loan, top) }];
      return [el("div", { class: "ckeys", id: "cash-keys" }, o.keys.filter(Boolean).map(function (k) { return el("div", { class: "ckey", "data-key": k.id }, el("div", { class: "k" }, el("span", { text: k.label }), k.mark || null), el("div", { class: "v" + (k.bad ? " badt" : ""), title: k.title || null }, k.value), el("div", { class: "ks" }, k.sub || null)); })),
        el("div", { class: "cardbar" }, U.toggle([["1", "Month"], ["3", "Quarter"], ["12", "Year"]], size, function (k) { st.cashBy = k; ctx.render(); }, "Month, quarter or year"), U.toggle([["stage", "By stage"], ["who", "By who pays"]], bars, function (k) { st.cashBars = k; ctx.render(); }, "What the cost bars show"), o.says ? el("span", { class: "sm mut", id: "cash-says", text: o.says }) : null),
        el("div", { class: "cchart", "data-chart": "costs" }, titleOf("Costs by " + (step === 1 ? "month" : step === 3 ? "quarter" : "year") + (bars === "who" ? ", by who pays" : ", by stage")),
          X.chart(Object.assign({ kind: "columns", series: rows, title: "Costs by month, " + (bars === "who" ? "by who pays" : "by stage"), height: 230, marks: marked(["closing"], step), tops: tops }, common))),
        el("div", { class: "cchart", "data-chart": "loan" }, titleOf("Loan balance", rec ? el("span", { class: "tag rec", title: "Record: the loan's own register, to the date of the numbers.", text: "Recorded, solid" }) : null),
          X.chart(Object.assign({}, lines, { series: loanSeries, ref: rec ? { label: "Plan", values: loan, plain: true } : null, title: "Loan balance at the end of each month", height: 170, marks: marked(["returned", "needed"], 1), noLegendValue: true, points: loanPoints }, common))),
        el("div", { class: "cchart", "data-chart": "you" }, titleOf("Your cash in and out, running total"),
          X.chart(Object.assign({}, lines, { series: [{ name: "Your cash, running total", color: "#6a4ce2", values: run }], title: "Your cash in and out as a running total", height: 190, marks: marked([], 1),
            points: [{ at: low, text: run[low] < 0 ? named("Low", run, low) : null, below: true }, { at: n - 1, text: "Ends " + U.usdPlain(run[n - 1]) }] }, common))),
        cashTable({ months: o.months, rows: o.table.rows }, step),
        (o.notes || []).filter(Boolean).map(function (t) { return el("p", { class: "sm mut", text: t }); })];
    }
    function draw() { if (!drawn) { drawn = true; U.add(d, body()); } }
    if (open["f:cash"]) { d.open = true; draw(); }
    d.addEventListener("toggle", function () { open["f:cash"] = d.open; if (d.open && !drawn) { draw(); X.drawAll(d); } });
    return d;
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
