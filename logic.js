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

  // ---------------------------------------------------------------- locks on Budget lines
  /** Can this node of the budget tree be locked? rules: the lock part of the budget rules, as published.
   *  { ok: true, key } with the key the lock is kept under, or { ok: false, why } where why is words to show, or empty for no button.
   *  A contract line has one lock, by its line code, offered in its own group. Its part billed before the loan closed has none and
   *  answers with the key it greys with. */
  function lockable(node, rules) {
    if (!rules) return { ok: false, why: "" };
    if (node.kind === "line") {
      if (node.key.indexOf("pre:") === 0) return { ok: false, why: "", greys_with: "line:" + node.code };
      if (node.line.finished) return { ok: false, why: "" };
      if (node.line.priced > 0) return { ok: false, why: rules.why.priced };
      return { ok: true, key: "line:" + node.code };
    }
    if (node.kind !== "row" || (node.kids || []).length) return { ok: false, why: "" };
    var r = node.row;
    if (r.finished || rules.not_rows.indexOf(r.key) >= 0 || rules.not_how.indexOf(r.how) >= 0) return { ok: false, why: "" };
    if (r.priced > 0) return { ok: false, why: rules.why.priced };
    return { ok: true, key: "row:" + r.key };
  }
  /** What a line's lock is measured against: billed on a contract line, paid on any other row. Budget is the whole line's. Cents. */
  function lockBase(node) { return node.kind === "line" ? { budget: node.line.control, at: node.line.billed } : { budget: node.row.budget, at: node.row.paid }; }
  /** Every node of the tree that a lock key can name, by that key. */
  function lockNodes(tree) {
    var out = {};
    (function walk(n) { if (n.kind === "line" && n.key.indexOf("line:") === 0) out[n.key] = n; else if (n.kind === "row" && !(n.kids || []).length) out["row:" + n.row.key] = n; (n.kids || []).forEach(walk); })(tree);
    return out;
  }
  /** How a node reads on Budget: null, or { kind: "published" | "final" | "price", date, late }. published: the numbers themselves call it
   *  finished, so there is nothing to unlock. late: more was paid or billed than when it was locked final. */
  function lockState(node, locks) {
    var key = node.kind === "line" ? "line:" + node.code : node.kind === "row" ? "row:" + node.row.key : null, done = node.kind === "line" ? node.line.finished : node.kind === "row" ? node.row.finished === true : false;
    if (!key) return null;
    if (done) return { kind: "published", key: key };
    var l = (locks || {})[key];
    if (!l || (node.kind === "row" && (node.kids || []).length)) return null;
    return { kind: l.kind, key: key, date: l.date, late: l.kind === "final" && l.at !== null && lockBase(node).at > l.at };
  }
  /** Locked savings: over the lines locked final, budget less what is billed (a contract line) or paid (another row), never below
   *  zero. A lock the published numbers have overtaken, and a price-fixed lock, add nothing. Cents, with the rows behind it. */
  function lockedSavings(tree, locks) {
    var nodes = lockNodes(tree), rows = [], total = 0;
    Object.keys(locks || {}).sort().forEach(function (k) {
      var n = nodes[k], s = n ? lockState(n, locks) : null;
      if (!s || s.kind !== "final") return;
      var b = lockBase(n), v = Math.max(0, b.budget - b.at);
      rows.push({ key: k, label: n.label, v: v, late: s.late }); total += v;
    });
    return { total: total, rows: rows };
  }
  /** The locks to hand to the next refresh: the final ones the published numbers do not call finished yet. { keys, labels }. */
  function lockList(tree, locks) {
    var nodes = lockNodes(tree), keys = [], labels = {};
    Object.keys(locks || {}).sort().forEach(function (k) { var n = nodes[k], s = n ? lockState(n, locks) : null; if (s && s.kind === "final") { keys.push(k); labels[k] = n.label; } });
    return { keys: keys, labels: labels };
  }
  /** The locks the published numbers have overtaken: their lines are finished there, so the locks can leave. */
  function locksDone(tree, locks) {
    var nodes = lockNodes(tree);
    return Object.keys(locks || {}).filter(function (k) { var n = nodes[k]; return n && lockState(n, locks).kind === "published"; });
  }
  /** Possible savings with the rows a final lock covers taken out, so no dollar shows as possible and as locked. savings: the published list. */
  function possibleLess(savings, locks) {
    var less = 0, rows = ((savings || {}).rows || []).filter(function (s) {
      var covered = ["line:" + s.key, "row:" + s.key].some(function (k) { return ((locks || {})[k] || {}).kind === "final"; });
      if (covered && !s.confirmed) less += s.amount;
      return !covered;
    });
    return { rows: rows, total: ((savings || {}).possible || 0) - less, less: less };
  }
  /** Final lines under a cost line of the pro-forma: the contract lines under a row or a division, or the row itself.
   *  { n, of, amount, final }: how many are final, of how many, their expected cost in cents, and whether all are. */
  function finalOf(node, locks) {
    var leaves = [];
    (function walk(n) { if ((n.kids || []).length) n.kids.forEach(walk); else leaves.push(n); })(node);
    var n = 0, amount = 0;
    leaves.forEach(function (l) { var s = lockState(l, locks); if (s && s.kind !== "price") { n++; amount += l.e; } });
    return { n: n, of: leaves.length, amount: amount, final: leaves.length > 0 && n === leaves.length };
  }

  // ---------------------------------------------------------------- the cash flow card
  /** The card's rows gathered by month, quarter or year. card: { stage: [{ key, by }], who: [{ key, by }], loan: [balance at each
   *  month's end], you: [...], project: [...] }, every list one number a month. size: 1, 3 or 12.
   *  Bars add up over a column's months. The loan balance and the running totals are those of the column's last month. */
  function cashGroup(card, size) {
    var n = card.you.length, cols = [], i;
    for (i = 0; i < n; i += size) cols.push([i, Math.min(n, i + size) - 1]);
    function add(by) { return cols.map(function (c) { var t = 0; for (var k = c[0]; k <= c[1]; k++) t += by[k]; return t; }); }
    function run(by) { var t = 0, all = by.map(function (v) { t += v; return t; }); return cols.map(function (c) { return all[c[1]]; }); }
    return { cols: cols, stage: card.stage.map(function (r) { return Object.assign({}, r, { by: add(r.by) }); }), who: card.who.map(function (r) { return Object.assign({}, r, { by: add(r.by) }); }),
      loan: cols.map(function (c) { return card.loan[c[1]]; }), you: add(card.you), you_run: run(card.you), project: add(card.project), project_run: run(card.project) };
  }
  /**
   * The cash table's whole dollars: each cost row and each source keeps the total it has on the rest of the page, and every month's
   * costs equal what pays for them. Every source keeps its own months: each shows what its running total, rounded, went up by. A month's
   * odd dollar then moves inside one cost row, or where none can take it inside one source, between two months that both have money in it.
   * costs: [{ by: dollars by month, total: whole dollars }]. back: cash handed back by month, or null.
   * funds: [{ by, total }] in the order they pay; the first one's total is what the others leave. Returns { costs, funds, tied }.
   */
  function fundWhole(costs, back, funds) {
    var n = funds[0].by.length, sum = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };
    /* the running total in whole dollars: nothing before the first month with money, the whole total from the last one on (a row with no money: the last month paid for) */
    var end = 0; funds.forEach(function (f) { f.by.forEach(function (v, m) { if (Math.abs(v) >= 0.005) end = Math.max(end, m); }); });
    function running(by, total) {
      var t = 0, last = -1, lo = Math.min(0, total), hi = Math.max(0, total);
      by.forEach(function (v, m) { if (Math.abs(v) >= 0.005) last = m; });
      return by.map(function (v, m) { t += v; return m >= last && (last >= 0 || m >= end) ? total : Math.max(lo, Math.min(hi, Math.round(t))); });
    }
    function steps(run) { return run.map(function (v, m) { return v - (m ? run[m - 1] : 0); }); }
    var given = back || funds[0].by.map(function () { return 0; }), backRun = running(given, Math.round(sum(given))), all = sum(costs.map(function (c) { return c.total; })) + backRun[n - 1];
    var totals = funds.map(function (f) { return f.total; }); totals[0] = all - sum(totals.slice(1));
    var paid = funds.map(function (f, i) { return running(f.by, totals[i]); }), runs = costs.map(function (c) { return running(c.by, c.total); }), m, tied = true;
    var real = costs.map(function (c) { var t = 0; return c.by.map(function (v) { t += v; return t; }); });
    var drawn = funds.map(function (f) { var t = 0; return f.by.map(function (v) { t += v; return t; }); });
    var whole = costs.map(function (c) { return c.by.every(function (v) { return Math.abs(v - Math.round(v)) < 0.005; }); });
    /* One dollar moved inside one row, between month m and the next month with money in it: the row with the most rounding to give takes it.
       dir 1 brings the dollar forward to month m, dir -1 puts it off. False when no row has money in month m and again later. any: month m need not have money */
    function shift(list, runs, reals, m, dir, last, any) {
      var best = -1, until = 0, most = -Infinity;
      list.forEach(function (c, i) {
        if (!any && Math.abs(c.by[m]) < 2) return;
        for (var k = m + 1; k < n && Math.abs(c.by[k]) < 2; k++);
        var room = dir * (reals[i][m] - runs[i][m]) - (last && last[i] ? 10 : 0);
        if (k < n && room > most) { most = room; best = i; until = k; }
      });
      if (best < 0) return false;
      for (var q = m; q < until; q++) runs[best][q] += dir;
      return true;
    }
    for (m = 0; m < n - 1; m++) {
      var gap = sum(paid.map(function (r) { return r[m]; })) - backRun[m] - sum(runs.map(function (r) { return r[m]; }));
      while (gap) {
        var way = gap > 0 ? 1 : -1;
        /* a cost row takes the dollar, those in whole dollars by month (a monthly amount as typed) last. Where no cost has money in this month and again later, a source that does */
        if (!shift(costs, runs, real, m, way, whole) && !shift(funds, paid, drawn, m, -way)) {
          /* the totals themselves leave the dollar no place: that one dollar crosses, and nothing else moves */
          tied = false; if (!shift(funds, paid, drawn, m, -way, null, true)) break;
        }
        gap -= way;
      }
    }
    var rows = runs.map(steps), pay = paid.map(steps);
    return { costs: rows, funds: pay, tied: tied };
  }
  /** The most the two views of the bars differ by in any month: zero when they cover the same money. */
  function barsOff(card) {
    var worst = 0;
    card.you.forEach(function (x, m) { var a = card.stage.reduce(function (t, r) { return t + r.by[m]; }, 0), b = card.who.reduce(function (t, r) { return t + r.by[m]; }, 0); worst = Math.max(worst, Math.abs(a - b)); });
    return worst;
  }
  /** What is recorded, for the card of a project under construction, up to the date of the numbers. dates: the money plan's month ends.
   *  paid and its plan are Overview's spending series at the month of the date of the numbers. balance is the loan's recorded balance, and
   *  line is that balance at each month end from the loan's register, null after the date of the numbers. Cents. Null where a part is not published. */
  function recorded(data, dates) {
    var asOf = (data.meta || {}).as_of, months = ((data.insight || {}).spending || {}).months, loan = data.loan || {}, out = { as_of: asOf || null, paid: null, plan: null, balance: null, line: null, month: null };
    if (!asOf) return out;
    (months || []).forEach(function (x) { if (x.m === asOf.slice(0, 7) && x.paid !== null && x.paid !== undefined) { out.paid = x.paid; out.plan = x.plan; } });
    if (typeof loan.balance === "number") out.balance = loan.balance;
    if (Array.isArray(loan.register) && dates) {
      out.line = dates.map(function (d, i) {
        if (d.slice(0, 7) > asOf.slice(0, 7)) return null;
        if (d.slice(0, 7) === asOf.slice(0, 7)) out.month = i;
        var cut = d.slice(0, 7) === asOf.slice(0, 7) ? asOf : d, t = 0;
        loan.register.forEach(function (e) { if (e.d <= cut) t += e.v; });
        return t;
      });
    }
    return out;
  }

  var api = { lockable: lockable, lockState: lockState, lockedSavings: lockedSavings, lockList: lockList, locksDone: locksDone, possibleLess: possibleLess, finalOf: finalOf, cashGroup: cashGroup, fundWhole: fundWhole, barsOff: barsOff, recorded: recorded,
    tagOf: tagOf, whole: whole, parts: parts, showTree: showTree, budgetTree: budgetTree, lineState: lineState, phaseState: phaseState, near: near, addDays: addDays, phases: phases,
    decisions: decisions, needsYou: needsYou, tabsOf: tabsOf, homeOf: homeOf, newsOf: newsOf, perSf: perSf, fromSf: fromSf, startOf: start, finishOf: finishOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
