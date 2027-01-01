/* Pure functions. No page access here, so every one of these is unit tested (tests/core.test.js).
   Money arrives from the builder in whole cents. Nothing here adds, shares out or forecasts money. It only formats, sorts, searches and checks what was loaded. */
(function (root) {
  "use strict";

  /** Whole cents to "1,234.56". null or undefined gives the missing mark. */
  function money(cents, opts) {
    if (cents === null || cents === undefined || Number.isNaN(cents)) return "not on file";
    var neg = cents < 0;
    var abs = Math.abs(Math.round(cents));
    var whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    var frac = (abs % 100).toString().padStart(2, "0");
    var out = whole + "." + frac;
    if (neg) out = "-" + out;
    else if (opts && opts.plus && abs > 0) out = "+" + out;
    return out;
  }

  /** Whole cents shown as whole dollars, "1,235". Halves round away from zero. Done on whole numbers, so no float drift. */
  function dollars(cents, opts) {
    if (cents === null || cents === undefined || Number.isNaN(cents)) return "not on file";
    var abs = Math.abs(Math.round(cents));
    var whole = Math.floor(abs / 100) + (abs % 100 >= 50 ? 1 : 0);
    var out = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (cents < 0 && whole > 0) out = "-" + out;
    else if (opts && opts.plus && whole > 0) out = "+" + out;
    return out;
  }

  /** Cents rounded to a whole dollar, still in cents, halves away from zero. */
  function wholeCents(c) { var a = Math.abs(Math.round(c)), w = Math.floor(a / 100) + (a % 100 >= 50 ? 1 : 0); return (c < 0 ? -w : w) * 100; }

  /** An amount the way the display rule says: "whole_dollars" or "cents". */
  function show(cents, rule, opts) { return rule === "whole_dollars" ? dollars(cents, opts) : money(cents, opts); }

  /** A short amount: 0, 500, 2,000, 10K, 25K, 1.5M. Whole cents in. digits sets the decimals kept past a million. */
  function compact(cents, digits) {
    var d = Math.abs(cents) / 100, sign = cents < 0 ? "-" : "";
    if (d < 10000) return sign + Math.round(d).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (d < 1000000) return sign + String(Number((d / 1000).toFixed(1))) + "K";
    return sign + String(Number((d / 1000000).toFixed(digits === undefined ? 1 : digits))) + "M";
  }

  /** Round axis values that cover min..max in about `count` steps and always include zero. Whole cents in and out. */
  function niceTicks(min, max, count) {
    min = Math.min(0, min); max = Math.max(0, max);
    if (min === max) { max = 100; }
    var raw = (max - min) / Math.max(1, count || 4);
    var pow = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = [1, 2, 2.5, 5, 10].map(function (m) { return m * pow; }).filter(function (x) { return x >= raw; })[0] || 10 * pow;
    if (step < 1000) step = [100, 200, 500, 1000].filter(function (x) { return x >= raw; })[0] || 1000;     // whole dollars on a small axis
    step = Math.round(step);
    var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
    for (var v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v));
    return out;
  }

  /** The labels for one axis, all in one style: in full when the axis stays under 10,000, in K when it reaches it, in M past a million. */
  function axisLabels(ticks) {
    var top = Math.max.apply(null, ticks.map(function (t) { return Math.abs(t); })) / 100;
    return ticks.map(function (t) {
      var d = Math.abs(t) / 100, sign = t < 0 ? "-" : "";
      if (t === 0) return "0";
      if (top >= 1000000) return sign + String(Number((d / 1000000).toFixed(2))) + "M";
      if (top >= 10000) return sign + String(Number((d / 1000).toFixed(1))) + "K";
      return sign + Math.round(d).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    });
  }

  /**
   * Order for a column of a table. Each key is {n: number or null, s: text}. "big" puts the largest size first,
   * "small" the smallest size first, "high" and "low" go by the number itself, sign and all, "az" and "za" sort text.
   * Rows with no value go last either way. Returns a new array of the same items.
   */
  function sortBy(items, keyFn, mode) {
    var tagged = items.map(function (item, i) { return { item: item, key: keyFn(item), i: i }; });
    tagged.sort(function (a, b) {
      var an = a.key.n, bn = b.key.n, r;
      if (mode === "big" || mode === "small" || mode === "low" || mode === "high") {
        if (an === null && bn === null) r = 0;
        else if (an === null) return 1;
        else if (bn === null) return -1;
        else if (mode === "low" || mode === "high") r = mode === "low" ? an - bn : bn - an;
        else r = mode === "big" ? Math.abs(bn) - Math.abs(an) : Math.abs(an) - Math.abs(bn);
      } else {
        var as = String(a.key.s === null || a.key.s === undefined ? "" : a.key.s).trim(), bs = String(b.key.s === null || b.key.s === undefined ? "" : b.key.s).trim();
        if (!as && !bs) r = 0;
        else if (!as) return 1;
        else if (!bs) return -1;
        else { r = as.localeCompare(bs, undefined, { numeric: true, sensitivity: "base" }); if (mode === "za") r = -r; }
      }
      return r || a.i - b.i;
    });
    return tagged.map(function (t) { return t.item; });
  }

  /** This time against last time. dir is "up", "down" or "same"; null when there is no last time. */
  function change(now, before) {
    if (before === undefined || before === null || now === undefined || now === null) return null;
    var diff = now - before;
    return { diff: diff, dir: diff > 0 ? "up" : diff < 0 ? "down" : "same" };
  }

  /** Text someone typed to whole cents. Returns null when it is not a number. Accepts $, commas, spaces and (1,234.56). */
  function parseMoney(text) {
    if (text === null || text === undefined) return null;
    var s = String(text).trim();
    if (!s) return null;
    var neg = false, paren = false;
    if (/^\(.*\)$/.test(s)) { neg = true; paren = true; s = s.slice(1, -1); }
    s = s.replace(/[$\s]/g, "");
    if (s.charAt(0) === "-") { if (paren) return null; neg = true; s = s.slice(1); } else if (s.charAt(0) === "+") { if (paren) return null; s = s.slice(1); }
    if (s.indexOf(",") !== -1) {                             // commas only as thousands marks: 1,234 or 12,345,678.90
      if (!/^\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(s)) return null;
      s = s.replace(/,/g, "");
    }
    if (!/^\d+(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return null;
    var parts = s.split(".");
    var cents = parseInt(parts[0] || "0", 10) * 100 + parseInt(((parts[1] || "") + "00").slice(0, 2), 10);
    return neg ? -cents : cents;
  }

  /** Round to a whole cent, halves away from zero. */
  function roundCents(x) { var r = Math.round(Math.abs(x) + 1e-7); return x < 0 ? -r : r; }

  /** Days between two ISO dates. */
  function ageDays(lastIso, todayIso) {
    if (!lastIso || !todayIso) return null;
    var a = Date.UTC(+lastIso.slice(0, 4), +lastIso.slice(5, 7) - 1, +lastIso.slice(8, 10));
    var b = Date.UTC(+todayIso.slice(0, 4), +todayIso.slice(5, 7) - 1, +todayIso.slice(8, 10));
    return Math.round((b - a) / 86400000);
  }

  /** Every entry whose term or text holds all the words typed. */
  function search(entries, query) {
    var split = /[^a-z0-9$%]+/;
    var words = String(query || "").toLowerCase().split(split).filter(Boolean);
    if (!words.length) return entries.slice();
    return entries.filter(function (e) {
      var hay = (e.term + " " + e.text).toLowerCase().split(split);
      /* every typed word has to start a word in the entry, so "oa" does not find "loan" */
      return words.every(function (w) { return hay.some(function (h) { return h.indexOf(w) === 0; }); });
    });
  }

  function usDate(iso) {
    if (!iso) return "";
    return parseInt(iso.slice(5, 7), 10) + "/" + parseInt(iso.slice(8, 10), 10) + "/" + iso.slice(0, 4);
  }

  /** The same day n months later, or the last day of a shorter month. */
  function addMonths(iso, n) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, last = new Date(Date.UTC(y, m + 1, 0));
    return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(+iso.slice(8, 10), last.getUTCDate()))).toISOString().slice(0, 10);
  }

  /** A share (0.208) as "20.8%". */
  function percent(fraction, digits) {
    if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return "not on file";
    return (fraction * 100).toFixed(digits === undefined ? 1 : digits) + "%";
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  /** Why the published page could not get its numbers, in plain words. status: the HTTP status, 0 when GitHub could not be reached. */
  function sourceProblem(status, repo) {
    if (status === 0) return "GitHub could not be reached. Check the internet connection and try again.";
    if (status === 401) return "GitHub did not accept the access key. It may have expired or been deleted. Paste a new one.";
    if (status === 403) return "GitHub refused the access key for " + repo + ". Check that the key has Contents set to Read-only on that repo, or wait a few minutes if GitHub is limiting requests.";
    if (status === 404) return "The access key cannot see " + repo + ", or no numbers have been published there yet. Check that the key covers that repo.";
    return "GitHub answered with an error (" + status + "). Try again in a few minutes.";
  }

  /** Why a project's data file cannot be shown, or an empty string when it can. */
  function dataProblem(data, schema) {
    var whole = data && typeof data === "object" && data.meta && data.views && data.names &&
      (data.stage === "planning" ? !!data.deal : data.stage === "construction" && !!data.budget && !!data.contract && !!data.proforma && !!data.schedule);
    if (!whole) return "The published numbers could not be read. Tell Claude so they are published again.";
    if (data.schema !== schema) return "The published numbers were made for a different version of the app (data layout " + data.schema + ", app expects " + schema + ").";
    return "";
  }

  /** Why the list of projects cannot be used, or an empty string when it can. */
  function indexProblem(index, schema) {
    if (!index || typeof index !== "object" || !Array.isArray(index.projects)) return "The list of projects could not be read. Tell Claude so the numbers are published again.";
    if (index.schema !== schema) return "The published numbers were made for a different version of the app (data layout " + index.schema + ", app expects " + schema + ").";
    if (!index.projects.length || index.projects.some(function (p) { return !p || !p.id || !p.file || !p.name; })) return "The list of projects is empty or incomplete. Tell Claude so the numbers are published again.";
    return "";
  }

  /** The tabs a project shows: the ones the views file gives its stage, in the file's order. */
  function tabsFor(views, stage) {
    return ((views && views.tabs) || []).filter(function (t) { return (t.stages || []).indexOf(stage) !== -1; });
  }

  /** Put words into the {slots} of a sentence. A slot with no word is left as it is, so a gap shows instead of hiding.
      A word that starts a sentence takes a capital, as the builder gives it one. */
  function fill(text, words) {
    return String(text === null || text === undefined ? "" : text).replace(/(^|[.!?] )?\{([a-z_0-9]+)\}/g, function (all, before, k, at) {
      if (!words || words[k] === undefined || words[k] === null) return all;
      var word = String(words[k]);
      return before === undefined && at > 0 ? word : (before || "") + word.charAt(0).toUpperCase() + word.slice(1);
    });
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  /** "2030-03" or a full date as "Mar 2030". */
  function monthName(iso) { return iso ? MONTHS[parseInt(iso.slice(5, 7), 10) - 1] + " " + iso.slice(0, 4) : ""; }
  /** A date as "Mar 5", for a chart axis or a tight column. */
  function shortDate(iso) { return iso ? MONTHS[parseInt(iso.slice(5, 7), 10) - 1] + " " + parseInt(iso.slice(8, 10), 10) : ""; }

  /** An amount typed short, "950k" or "2.1M", in full. Null for any other text, a plain number included. */
  function shortAmount(text) {
    var m = /^(\d+\.?\d*|\.\d+)([km])$/i.exec(String(text).replace(/[$,\s]/g, ""));
    return m ? Math.round(parseFloat(m[1]) * (m[2].toLowerCase() === "m" ? 1e8 : 1e5)) / 100 : null;
  }
  /** A percent typed as a share: 0.075 in a percent box is 0.075%, and 7.5% was meant. Says so, or null when the value is fine.
   *  value and least are shares. least comes from the rules file: the smallest real value for that input. Zero is a real value. */
  function typedAsShare(value, least) {
    var v = Math.abs(value);
    if (!least || !v || v >= least - 1e-12) return null;
    var typed = +(value * 100).toFixed(6);
    return typed + " here means " + typed + "%. For " + +(value * 10000).toFixed(4) + "%, type " + +(value * 10000).toFixed(4) + ".";
  }

  /** What a row of cash flows by month says, for the cash flow card and the returns worked from it:
   *  peak and peak_month  the lowest point of the running total (most money in) and its month, null when it never goes below zero
   *  back_month           the last month in which the running total rises to zero or above and stays there to the end, null when it ends below
   *  end                  where the running total ends: the row's total
   *  money_in, money_back the total of the months below zero and of the months above, the way the workbook's returns count a multiple */
  function cashKeys(flows) {
    var run = [], t = 0, peak = 0, at = null, i, inn = 0, back = 0;
    for (i = 0; i < flows.length; i++) { t += flows[i]; run.push(t); if (t < peak - 0.005) { peak = t; at = i; } if (flows[i] < 0) inn -= flows[i]; else back += flows[i]; }
    var month = null;
    if (flows.length && t >= -0.005) { month = flows.length - 1; while (month > 0 && run[month - 1] >= -0.005) month--; }
    return { peak: at === null ? 0 : -peak, peak_month: at, back_month: month, end: t, running: run, money_in: inn, money_back: back };
  }
  /** One click of an up or down button. table: the steps by size, smallest first, [{ under, step }, ..., { step }]. The step is the one
   *  for the number before the click. A size where the step changes belongs to the larger step going up and to the smaller going down,
   *  and a click down never crosses it: it stops on it. low and high are the limits of the box. */
  function step(v, dir, table, low, high) {
    var i, floor = null, eps = 1e-9;
    for (i = 0; i < table.length - 1; i++) { if (dir > 0 ? v < table[i].under - eps : v <= table[i].under + eps) break; floor = table[i].under; }
    var out = v + (dir > 0 ? 1 : -1) * table[i].step;
    if (dir < 0 && floor !== null && out < floor) out = floor;
    out = +out.toFixed(6);
    if (low !== undefined && low !== null && out < low) out = low;
    if (high !== undefined && high !== null && out > high) out = high;
    return out;
  }
  var api = { cashKeys: cashKeys, step: step, shortAmount: shortAmount, typedAsShare: typedAsShare, money: money, dollars: dollars, show: show, compact: compact, niceTicks: niceTicks, axisLabels: axisLabels, sortBy: sortBy, change: change,
    parseMoney: parseMoney, roundCents: roundCents, wholeCents: wholeCents, ageDays: ageDays, search: search, usDate: usDate, addMonths: addMonths, monthName: monthName, shortDate: shortDate,
    percent: percent, plural: plural, sourceProblem: sourceProblem, dataProblem: dataProblem, indexProblem: indexProblem, tabsFor: tabsFor, fill: fill, DATA_SCHEMA: 2 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetCore = api;
})(typeof window !== "undefined" ? window : globalThis);
