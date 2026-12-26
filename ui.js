/* Small builders every tab uses. All arithmetic on money happens in the builder or in the two engines. This file only lays
   numbers out: whole dollars on screen, with the cents shown to anyone who points at a number. */
(function () {
  "use strict";
  var C = window.BudgetCore;
  var U = { ctx: null };                       // app.js sets ctx: { data, state, render }

  /* An amount in a sentence is shown in whole dollars and keeps its cents for anyone who points at it. usd() wraps the cents in two
     marks that never show. el() and add() turn a marked amount into a span whose title is the cents, and take the marks out of
     anything that is not text on the page. */
  var M1 = "\u2063", M2 = "\u2064", MARKED = /\u2063([^\u2064]*)\u2064([^\u2063]*)\u2063/g;
  function marked(v) { return typeof v === "string" && v.indexOf(M1) !== -1; }
  function plain(v) { return marked(v) ? v.replace(MARKED, "$2") : v; }
  function rich(node, text) {
    var at = 0, m;
    MARKED.lastIndex = 0;
    while ((m = MARKED.exec(text))) {
      if (m.index > at) node.appendChild(document.createTextNode(text.slice(at, m.index)));
      var sp = document.createElement("span");
      sp.className = "amt"; sp.title = m[1]; sp.textContent = m[2]; node.appendChild(sp);
      at = m.index + m[0].length;
    }
    if (at < text.length) node.appendChild(document.createTextNode(text.slice(at)));
  }
  function el(tag, props) {
    var node = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class") node.className = v;
      else if (k === "text") { if (marked(v)) rich(node, v); else node.textContent = v; }
      else if (k === "value") node.value = v;
      else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : plain(v));
    });
    for (var i = 2; i < arguments.length; i++) add(node, arguments[i]);
    return node;
  }
  function add(node, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) return kid.forEach(function (k) { add(node, k); });
    if (marked(kid)) return rich(node, kid);
    node.appendChild(typeof kid === "string" || typeof kid === "number" ? document.createTextNode(String(kid)) : kid);
  }

  var MISSING = "not on file";
  var TO_THE_CENT = "Shown to the cent: rounded to whole dollars, these would not add up.";
  /** Whole dollars, no sign of its own for zero. */
  function amt(cents, opts) { return C.dollars(cents, opts); }
  function exact(cents) {
    if (cents === null || cents === undefined) return null;
    var t = C.money(Math.abs(cents));
    return (cents < 0 && t !== "0.00" ? "-" : "") + "$" + t;
  }
  /** An amount with its dollar sign and nothing else, for charts and anywhere that is not text on the page. */
  function usdPlain(cents, opts) {
    if (cents === null || cents === undefined) return MISSING;
    var t = amt(Math.abs(cents));
    var neg = cents < 0 && t !== "0";
    return (neg ? "-" : opts && opts.plus && t !== "0" ? "+" : "") + "$" + t;
  }
  /** An amount with its dollar sign, for sentences and lead numbers. Pointing at it shows the cents. */
  function usd(cents, opts) { return usdOf(cents, cents, opts); }
  /** One amount shown while pointing at it gives another: a part rounded so that the parts of a total add up as shown. */
  function usdOf(shown, real, opts) {
    var t = usdPlain(shown, opts), x = exact(real);
    return x === null ? t : M1 + x + M2 + t + M1;
  }
  /** A total split in two, in whole dollars that add up to the total as shown: [total, first part, second part] as text with cents on hover. */
  function split(total, first) {
    if (total === null || total === undefined) return [MISSING, MISSING, MISSING];
    var t = wholeCents(total), f = wholeCents(first);
    return [usdOf(t, total), usdOf(f, first), usdOf(t - f, total - first)];
  }
  var wholeCents = C.wholeCents;
  /**
   * Amounts shown together in one sentence, where the parts add up to the total. Whole dollars when they still add up
   * as shown; all of them to the cent when rounding would break that. Gives back the way to write any one of them
   * (with the cents on hover while it is in whole dollars), and .cents says which way it went.
   */
  function together(total, parts) {
    var cents = parts.reduce(function (a, p) { return a + p; }, 0) === total && !C.addsUpWhole(total, parts);
    function write(c, opts) { return cents ? (opts && opts.plus && c > 0 ? "+" : "") + exact(c) : usd(c, opts); }
    write.cents = cents;
    return write;
  }

  function num(cents, opts) {
    var missing = cents === null || cents === undefined;
    var quiet = opts && opts.quiet && cents === 0;
    var cell = el("td", { class: "num" + (missing ? " missing" : "") + (quiet ? " nothing" : "") + (opts && opts.cls ? " " + opts.cls : ""), "data-v": missing ? null : cents, title: missing ? (opts && opts.why) || null : exact(cents) },
      missing ? (opts && opts.blank ? "" : (opts && opts.missing) || MISSING) : quiet ? "" : opts && opts.plain ? amt(cents, opts) : usdPlain(cents, opts));
    cell.isMoney = !missing;
    /* a table whose whole dollars would not add up shows its money to the cent instead: see table() */
    if (!missing && !quiet) cell.toCents = function () { cell.textContent = opts && opts.plain ? C.money(cents, opts) : (opts && opts.plus && cents > 0 ? "+" : "") + exact(cents); };
    return cell;
  }
  /** Over or under: a plus is red, a minus is green, zero is left empty. Under a dollar either way reads 0 and takes no colour, with the cents on hover. */
  function overTd(cents) {
    var cell = num(cents, { plus: true, quiet: true, plain: true }), toCents = cell.toCents;
    function mark(v) { cell.classList.toggle("over", v > 0); cell.classList.toggle("under", v < 0); }
    if (toCents) { mark(wholeCents(cents)); cell.toCents = function () { toCents(); mark(cents); }; }
    return cell;
  }
  /**
   * True when the whole dollars in these rows would not add up as shown although the cents do: down a column (the
   * groups to the one total row, or every row to it, and the rows under a group to the group) or across a row
   * (ids are [a, b, c] column numbers where a + b = c).
   */
  function breaks(body, ids) {
    var totals = body.filter(function (tr) { return tr.classList.contains("total"); });
    var rest = body.filter(function (tr) { return !tr.classList.contains("total") && !tr.classList.contains("fixed"); });
    var groups = rest.filter(function (tr) { return tr.classList.contains("group"); });
    function value(c) { return c && c.isMoney ? Number(c.getAttribute("data-v")) : null; }
    function down(top, kids) {
      return kids.length > 0 && Array.prototype.some.call(top.children, function (t, col) {
        var total = value(t), vals = kids.map(function (tr) { return value(tr.children[col]); });
        if (total === null || vals.some(function (v) { return v === null; })) return false;
        return vals.reduce(function (a, v) { return a + v; }, 0) === total && !C.addsUpWhole(total, vals);
      });
    }
    function under(g) { var kids = [], at = body.indexOf(g) + 1; while (at < body.length && body[at].classList.contains("child")) kids.push(body[at++]); return kids; }
    function across(tr) {
      return (ids || []).some(function (t) {
        var a = value(tr.children[t[0]]), b = value(tr.children[t[1]]), c = value(tr.children[t[2]]);
        return a !== null && b !== null && c !== null && a + b === c && !C.addsUpWhole(c, [a, b]);
      });
    }
    return (totals.length === 1 && down(totals[0], groups.length ? groups : rest)) || groups.some(function (g) { return down(g, under(g)); }) || body.some(across);
  }
  function cnt(n, text) { return el("td", { class: "num", "data-v": n === null || n === undefined ? null : n, text: text === undefined ? (n === null || n === undefined ? "" : String(n)) : text }); }
  function pctTd(x, digits) { return el("td", { class: "num", "data-v": x === null || x === undefined ? null : Math.round(x * 100000), text: x === null || x === undefined ? "" : C.percent(x, digits || 0) }); }
  function dateTd(iso) { return el("td", { "data-s": iso || "", class: "date", text: C.usDate(iso) }); }
  function td(text, cls, tip) { return el("td", { class: cls || null, title: tip || null, text: text === null || text === undefined ? "" : text }); }
  function th(text, isNum, tip, cls) { return el("th", { class: ((isNum ? "num" : "") + (cls ? " " + cls : "")).trim() || null, title: tip || null, text: text }); }
  function card(title, sub) {
    var c = el("div", { class: "card" }, title ? el("h3", { text: title }) : null, sub ? el("p", { class: "sub", text: sub }) : null);
    for (var i = 2; i < arguments.length; i++) add(c, arguments[i]);
    return c;
  }
  function flatten(list) { var out = []; (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x) out.push(x); })(list); return out; }

  /**
   * A table. With a sortId, a click on a column name sorts by that column: numbers largest first, then smallest first,
   * then back to the starting order; words A to Z, then Z to A. Total rows stay at the bottom and a row's sub-rows stay under it.
   */
  function table(cls, head, rows, sortId, flat, opts) {
    var state = U.ctx.state, heads = flatten(head), body = flatten(rows), chosen = sortId ? state.sort[sortId] : null;
    /* house standard: numbers shown together add up as shown, and where rounding breaks that the table shows cents */
    var toCent = opts && opts.cents !== undefined && opts.cents !== null ? !!opts.cents : breaks(body, opts && opts.ids);
    if (toCent) body.forEach(function (tr) { Array.prototype.forEach.call(tr.children, function (c) { if (c.toCents) c.toCents(); }); });
    var names = heads.map(function (h) { return h.textContent || ""; }), chosenCol = chosen ? names.indexOf(chosen.name) : -1;
    if (sortId) heads.forEach(function (h, col) {
      if (!names[col]) return;
      var mode = chosenCol === col ? chosen.mode : null;
      var steps = h.classList.contains("signed") ? ["high", "low"] : h.classList.contains("num") ? ["big", "small"] : ["az", "za"];
      var says = { big: "largest first", small: "smallest first", az: "A to Z", za: "Z to A", low: "lowest first", high: "highest first" };
      if (h.classList.contains("date")) { says.az = "oldest first"; says.za = "newest first"; }
      function click() { var next = steps[steps.indexOf(mode) + 1] || null; state.sort[sortId] = next ? { name: names[col], mode: next } : null; U.ctx.render(); }
      h.classList.add("sortable"); h.tabIndex = 0; h.setAttribute("role", "button");
      h.setAttribute("aria-sort", mode === "big" || mode === "za" || mode === "high" ? "descending" : mode ? "ascending" : "none");
      h.title = (h.title ? h.title + " " : "") + (mode ? "Sorted " + says[mode] + ". Click to change." : "Click to sort, " + says[steps[0]] + ".");
      h.appendChild(el("span", { class: "arrow" + (mode ? " on" : ""), "aria-hidden": "true", text: "\u00a0" + (mode === "big" || mode === "za" || mode === "high" ? "▼" : mode ? "▲" : "↕") }));
      h.addEventListener("click", click);
      h.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); click(); } });
    });
    if (chosenCol !== -1) {
      var units = [], pinned = [];
      var keyOf = function (tr) {
        var cell = tr.children[chosenCol], v = cell ? cell.getAttribute("data-v") : null;
        return { n: v === null || v === "" ? null : Number(v), s: cellText(cell) };
      };
      body.forEach(function (tr) {
        if (tr.classList.contains("total") || tr.classList.contains("fixed")) pinned.push(tr);
        else if (flat && tr.classList.contains("group")) return;
        else if (!flat && tr.classList.contains("child") && units.length) units[units.length - 1].push(tr);
        else units.push([tr]);
      });
      /* the rows under a group sort the same way as the groups do */
      units = units.map(function (u) { return u.length > 2 ? [u[0]].concat(C.sortBy(u.slice(1), keyOf, chosen.mode)) : u; });
      var sorted = C.sortBy(units, function (u) { return keyOf(u[0]); }, chosen.mode);
      body = flatten(sorted).concat(pinned);
    }
    return el("table", { class: ((cls || "") + (toCent ? " tothecent" : "")).trim() || null }, toCent && !/\btothecent\b/.test(cls || "") ? el("caption", { text: TO_THE_CENT }) : null,
      el("thead", null, el("tr", null, heads)), el("tbody", null, body));
  }
  function cellText(cell) {
    if (!cell) return "";
    if (cell.getAttribute("data-s") !== null) return cell.getAttribute("data-s");
    var out = "";
    cell.childNodes.forEach(function (n) { if (n.nodeType === 3) out += n.nodeValue; else if (!/chev|caret|sub-count|minipill|code/.test(n.className || "")) out += n.textContent; });
    return out.trim();
  }
  function more() { return el("span", { class: "chev", "aria-hidden": "true", text: "\u00a0›" }); }
  function caret(open) { return el("span", { class: "caret", "aria-hidden": "true", text: open ? "▾" : "▸" }); }
  function wide(x) { return (Math.max(0, Math.min(1, x || 0)) * 100).toFixed(2) + "%"; }
  function pill(kind, text, tip) { return el("span", { class: "pill " + kind, title: tip || null, text: text }); }
  function mini(text, kind, tip) { return el("span", { class: "minipill" + (kind ? " " + kind : ""), title: tip || null, text: text }); }
  function toggle(options, current, pick, label) {
    return el("div", { class: "toggle", role: "group", "aria-label": label || null }, options.map(function (o) {
      return el("button", { type: "button", class: o[0] === current ? "on" : null, "aria-pressed": o[0] === current ? "true" : "false", onclick: function () { pick(o[0]); } }, o[1]);
    }));
  }
  /** A moment in time as this computer's own clock reads it: "3/5/2030 at 1:00 AM". The data file keeps it in universal time. */
  function localStamp(iso) {
    var d = new Date(iso || "");
    if (!iso || isNaN(d.getTime())) return iso || "";
    var day = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
    return C.usDate(day) + " at " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  function button(text, act, cls, tip) { return el("button", { type: "button", class: cls || "btn", title: tip || null, onclick: act }, text); }
  /** Something that opens something else: works with a click and with Enter or Space. */
  function clickable(cls, act) {
    return { class: cls, tabindex: "0", role: "button", onclick: act, onkeydown: function (e) { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); act(); } } };
  }
  function row(cls, act) { var tr = el("tr", act ? clickable(cls, act) : { class: cls }); for (var i = 2; i < arguments.length; i++) add(tr, arguments[i]); return tr; }
  /** A share as a bar. Past the whole, the bar is full and marked over. */
  function meter(share, over, tip) {
    return el("div", { class: "meter" + (over ? " over" : ""), title: tip || null }, el("div", { class: "fill", style: "width:" + wide(share) }));
  }
  function meterTd(share, over) {
    if (share === null || share === undefined) return el("td", { class: "metercell" });
    return el("td", { class: "metercell", "data-v": Math.round(share * 100000) }, meter(share, over, C.percent(share, 0)));
  }
  function facts(list, cls) {
    return el("dl", { class: "facts" + (cls ? " " + cls : "") }, list.map(function (f) {
      return f ? el("div", null, el("dt", { text: f[0] }), el("dd", { title: f[2] || null }, f[1], f[3] ? el("span", { class: "fsub", text: f[3] }) : null)) : null;
    }));
  }
  /** The top of every tab: its label, the one lead number, last time directly under it, how it stands, and what it means.
   *  o: { label, big, title, neg, was, chips, explain, side } */
  function lead(o) {
    return el("div", { class: "headline" },
      el("div", { class: "hl-main" }, el("h2", { class: "lead-label", text: o.label }),
        el("div", { class: "hl-row" }, el("span", { class: "hero" + (o.neg ? " neg" : ""), title: o.title || null, text: o.big }), o.chips || null),
        o.was || null, o.under || null),
      el("div", { class: "hl-side" }, o.explain ? el("p", { class: "explain", text: o.explain }) : null, o.side || null));
  }
  /** Last time next to this time: what this number was at the build before, with what moved and by how much. kind: "money", "days" or "count". */
  function was(now, before, when, kind) {
    if (before === undefined || before === null || now === undefined || now === null) return el("p", { class: "was", text: "No earlier build to compare with yet." });
    var diff = now - before, on = when ? " on " + C.usDate(when) : "";
    var show = kind === "money" ? usd : function (v) { return String(v); };
    if (diff === 0) return el("p", { class: "was", text: "Same as the build before" + (when ? ", " + C.usDate(when) : "") + "." });
    return el("p", { class: "was" }, "Was " + show(before) + on + ", so ", el("b", { text: (diff > 0 ? "up " : "down ") + show(Math.abs(diff)) }), ".");
  }
  function estMark(tip, text) { return el("span", { class: "minipill est", title: tip || null, text: text || "estimate" }); }
  function note(text, cls) { return el("p", { class: "note" + (cls ? " " + cls : ""), text: text }); }
  /** A link that opens another tab. */
  function tabLink(text, tab, cls) { return el("button", { type: "button", class: cls || "link", onclick: function () { U.ctx.go(tab); } }, text); }
  /** A link that opens How it works on one entry. */
  function how(term, text) { return el("button", { type: "button", class: "link how", title: "Open How it works: " + term, onclick: function () { U.ctx.state.howQuery = term; U.ctx.go("how"); } }, text || "How this is worked out"); }
  function days(n, one, many) { return n + " " + (Math.abs(n) === 1 ? one : many); }

  Object.assign(U, { el: el, add: add, plain: plain, amt: amt, exact: exact, usd: usd, usdPlain: usdPlain, usdOf: usdOf, split: split, wholeCents: wholeCents, num: num, overTd: overTd, together: together, cnt: cnt,
    pctTd: pctTd, dateTd: dateTd, td: td, th: th, card: card, flatten: flatten, table: table, more: more, caret: caret, wide: wide, pill: pill, mini: mini, toggle: toggle,
    button: button, localStamp: localStamp, clickable: clickable, row: row, meter: meter, meterTd: meterTd, facts: facts, lead: lead, was: was, estMark: estMark, note: note, tabLink: tabLink, how: how, days: days, MISSING: MISSING });
  window.BudgetUI = U;
})();
