/* The rules of 1.1.0 that need no engine and no page: tags, sums on screen, schedule states by the viewer's date, phases,
   the order of Needs you, and the total or per-square-foot switch. Pure functions, tested in tests/logic.test.js. */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------- tags
  /** The tag of a number from the parts it is built on. The builder has the same rule in builder/insight.py (tag_of).
   *  parts: [{ kind, source, t, v }], where a part may be a tag itself. plain: the number is a plain total of entries. */
  function tagOf(parts, plain) {
    var est = parts.filter(function (p) { return p.kind === "estimate"; });
    if (est.length) {
      var named = [], seen = {};
      est.forEach(function (p) {
        (p.est || (p.t ? [{ t: p.t, v: p.v === undefined ? null : p.v }] : [])).forEach(function (e) { if (!seen[e.t]) { seen[e.t] = 1; named.push(e); } });
      });
      return { kind: "estimate", est: named, sum: named.reduce(function (a, e) { return a + (e.v || 0); }, 0) };
    }
    var kinds = {}, sources = {};
    parts.forEach(function (p) { kinds[p.kind] = 1; (p.source ? [p.source] : p.from || []).forEach(function (s) { sources[s] = 1; }); });
    var k = Object.keys(kinds), s = Object.keys(sources).sort();
    if (plain && k.length === 1 && s.length <= 1 && (k[0] === "record" || k[0] === "plan")) return { kind: k[0], source: s[0] };
    return { kind: "calculated", from: s };
  }

  // ---------------------------------------------------------------- sums on screen
  /** Cents to whole dollars, halves away from zero. */
  function whole(cents) { var r = Math.floor(Math.abs(cents) / 100 + 0.5); return cents < 0 ? -r : r; }

  /** Whole dollars for each part, so that they add up to the total shown: each part is rounded down and the dollars left over go
   *  to the parts with the largest remainders, the first of two equal ones first. total: the dollars the parent shows. */
  function parts(cents, total) {
    var out = cents.map(function (c) { return Math.floor(c / 100); });
    var t = total === undefined ? whole(cents.reduce(function (a, b) { return a + b; }, 0)) : total;
    var left = t - out.reduce(function (a, b) { return a + b; }, 0);
    var order = cents.map(function (c, i) { return { i: i, r: c / 100 - Math.floor(c / 100) }; }).sort(function (a, b) { return b.r - a.r || a.i - b.i; });
    for (var k = 0; k < order.length && left > 0; k++, left--) out[order[k].i] += 1;
    return out;
  }

  /** A cost tree with every node's whole-dollar budget, paid and expected cost set so children add to their parent, and ETC and
   *  VAC worked out from those. node: { b, p, e, kids }. Sets node.show = { b, p, e, etc, vac } all the way down. */
  function showTree(node, top) {
    if (top !== false) node.show = finish({ b: whole(node.b), p: whole(node.p), e: whole(node.e) });
    var kids = node.kids || [];
    if (kids.length) {
      var b = parts(kids.map(function (k) { return k.b; }), node.show.b), p = parts(kids.map(function (k) { return k.p; }), node.show.p), e = parts(kids.map(function (k) { return k.e; }), node.show.e);
      kids.forEach(function (k, i) { k.show = finish({ b: b[i], p: p[i], e: e[i] }); showTree(k, false); });
    }
    return node;
  }
  function finish(s) { s.etc = s.e - s.p; s.vac = s.b - s.e; return s; }

  /** The whole budget as a tree: groups, rows, and under a row the contract covers its divisions and lines. A line billed partly
   *  before the loan closed sits in both places, each marked as part of the line. */
  function budgetTree(data) {
    var c = data.contract, divs = {};
    c.divisions.forEach(function (d) { divs[d.code] = d.name; });
    function part(l, pre) {
      var paidPre = pre && c.pre_paid === false ? 0 : l.pre;
      return pre ? { key: "pre:" + l.code, kind: "line", code: l.code, label: l.code + " " + l.line, b: l.pre, p: paidPre, e: l.pre, part: l.pre !== l.control, line: l }
        : { key: "line:" + l.code, kind: "line", code: l.code, label: l.code + " " + l.line, b: l.control - l.pre, p: l.paid - paidPre, e: l.forecast - l.pre, part: l.pre !== 0, line: l };
    }
    var root = { key: "all", label: "Whole project", b: data.budget.budget, p: data.budget.paid, e: data.budget.expected, kids: data.budget.groups.map(function (g) {
      return { key: "g:" + g.key, kind: "group", label: g.label, explain: g.explain, b: g.budget, p: g.paid, e: g.expected, kids: g.rows.map(function (r) {
        var node = { key: "r:" + r.key, kind: "row", label: r.label, row: r, b: r.budget, p: r.paid, e: r.expected, contract: r.how === "contract" || r.how === "contract_precon" };
        if (r.how === "contract_precon") node.kids = c.lines.filter(function (l) { return l.pre; }).map(function (l) { return part(l, true); });
        else if (r.how === "contract") {
          var mine = c.lines.filter(function (l) { return l.row === r.key; }), codes = [];
          mine.forEach(function (l) { if (codes.indexOf(l.div) < 0) codes.push(l.div); });
          if (codes.length < 2) node.kids = mine.map(function (l) { return part(l, false); });
          else node.kids = codes.map(function (d) {
            var kids = mine.filter(function (l) { return l.div === d; }).map(function (l) { return part(l, false); });
            var t = function (k) { return kids.reduce(function (a, x) { return a + x[k]; }, 0); };
            return { key: "d:" + r.key + ":" + d, kind: "division", label: "Division " + d + ", " + (divs[d] || ""), b: t("b"), p: t("p"), e: t("e"), kids: kids };
          });
        }
        return node;
      }) };
    }) };
    return showTree(root);
  }

  // ---------------------------------------------------------------- the schedule on the viewer's own date
  /** done, unconfirmed, now or ahead. */
  function lineState(l, today) {
    if (l.pct === 100) return "done";
    var a = l.start || l.plan_start, b = l.finish || l.plan_finish;
    return b < today ? "unconfirmed" : a <= today ? "now" : "ahead";
  }
  function phaseState(lines, today) {
    if (lines.every(function (l) { return l.pct === 100; })) return "done";
    var a = lines.map(start).sort()[0], b = lines.map(finishOf).sort().pop();
    return b < today ? "unconfirmed" : a <= today ? "now" : "ahead";
  }
  function start(l) { return l.start || l.plan_start; }
  function finishOf(l) { return l.finish || l.plan_finish; }
  function addDays(iso, n) { return new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n)).toISOString().slice(0, 10); }
  /** True when a line touches the days from today through today plus days less one. */
  function near(l, today, days) { return finishOf(l) >= today && start(l) <= addDays(today, days - 1); }

  /** The phases in order, each with its lines, dates and state. Lines with no phase come last under Not sorted. A dropped line stays out. */
  function phases(sched, list, today) {
    var lines = sched.lines.filter(function (l) { return l.match !== "dropped"; }), out = [];
    list.concat([{ key: null, label: "Not sorted" }]).forEach(function (p) {
      var known = p.key === null ? lines.filter(function (l) { return !list.some(function (q) { return q.key === l.phase; }); }) : lines.filter(function (l) { return l.phase === p.key; });
      if (!known.length) return;
      out.push({ key: p.key || "none", label: p.label, lines: known, start: known.map(start).sort()[0], finish: known.map(finishOf).sort().pop(), state: phaseState(known, today) });
    });
    return out;
  }

  // ---------------------------------------------------------------- needs you
  /** Decisions with their state on the viewer's date. done: the marks kept in the browser, by id. */
  function decisions(list, done, today, soonDays) {
    return list.map(function (d) {
      var marked = !!(done && done[d.id]), closed = !!d.done || marked;
      return Object.assign({}, d, { marked: marked, state: closed ? "done" : d.due < today ? "overdue" : d.due <= addDays(today, soonDays || 30) ? "soon" : "later" });
    });
  }

  /** Overdue, oldest first; then Fix; then Chase; then Input needed; then dated items, soonest first. */
  function needsYou(news, checks, done, today) {
    var ds = decisions(news.decisions || [], done, today).filter(function (d) { return d.state !== "done"; }), out = [];
    function by(k) { return function (a, b) { return a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0; }; }
    var open = function (x) { return !x.done && !(done && done[x.id]); };
    ds.filter(function (d) { return d.state === "overdue"; }).sort(by("due")).forEach(function (d) { out.push(Object.assign({ kind: "overdue" }, d)); });
    checks.filter(function (c) { return c.level === "stop" || c.level === "fix"; }).forEach(function (c) { out.push({ kind: "fix", id: "check:" + c.id, text: c.title, detail: c.fix, check: c }); });
    (news.chase || []).filter(open).forEach(function (c) { out.push(Object.assign({ kind: "chase" }, c)); });
    (news.input || []).filter(open).forEach(function (c) { out.push(Object.assign({ kind: "input" }, c)); });
    ds.filter(function (d) { return d.state !== "overdue"; }).sort(by("due")).forEach(function (d) { out.push(Object.assign({ kind: "dated" }, d)); });
    return out;
  }

  // ---------------------------------------------------------------- numbers built by an earlier version
  /** The tabs of this version, for a data file built before it. A tab key from then opens its new home. */
  var TABS = [["overview", "Overview", 0], ["budget", "Budget", 0], ["loan", "Draws and loan", 0], ["schedule", "Schedule", 0], ["proforma", "Pro-forma", 1], ["risks", "Risks and actions", 0], ["how", "How it works", 1]];
  var HOMES = { contract: "budget", draws: "loan", overruns: "risks", check: "risks", questions: "risks", status: "how" };
  function tabsOf(views, stage, fromFile) {
    var known = ((views && views.tabs) || []).some(function (t) { return t.key === "risks"; });
    if (known) return fromFile;
    return stage !== "construction" && stage !== "planning" ? [] : TABS.filter(function (t) { return stage === "construction" || t[2]; }).map(function (t) { return { key: t[0], label: t[1] }; });
  }
  function homeOf(key, views) { return ((views && views.homes) || HOMES)[key] || HOMES[key] || key; }
  /** News and decisions. A data file from before 1.1.0 has only the decisions of its schedule. */
  function newsOf(data) {
    if (data.insight) return data.insight.news;
    var old = (data.schedule && data.schedule.decisions) || [];
    return { news: [], chase: [], input: [], read_through: "", decisions: old.map(function (d) { return { id: d.decision, text: d.decision, detail: "", source: d.source, due: d.due, done: d.done || "" }; }) };
  }

  // ---------------------------------------------------------------- total or per square foot
  /** A total in dollars as dollars and cents a square foot, and back to a total to the dollar. */
  function perSf(total, sf) { return sf ? Math.round(total / sf * 100) / 100 : null; }
  function fromSf(rate, sf) { return Math.round(rate * sf); }

  var api = { tagOf: tagOf, whole: whole, parts: parts, showTree: showTree, budgetTree: budgetTree, lineState: lineState, phaseState: phaseState, near: near, addDays: addDays, phases: phases,
    decisions: decisions, needsYou: needsYou, tabsOf: tabsOf, homeOf: homeOf, newsOf: newsOf, perSf: perSf, fromSf: fromSf, startOf: start, finishOf: finishOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
