/* Charts. Draws numbers the builder made. The only arithmetic here turns cents into pixels. */
(function () {
  "use strict";
  var C = window.BudgetCore;
  var NS = "http://www.w3.org/2000/svg";
  var INK = "#1a2330", MUTED = "#5f6b7a", GRID = "#e7e9ed", AXIS = "#c2c7ce", SURFACE = "#ffffff", WASH = "#eef2f7";
  var COLORS = { blue: "#257de0", orange: "#f47230", aqua: "#00b894", gray: "#b9c0ca" };
  var tipEl = null;

  function s(tag, attrs, text) {
    var n = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]); });
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }

  // ---------------------------------------------------------------- tooltip (one for the whole page)
  function tip() {
    if (!tipEl || !tipEl.isConnected) { tipEl = h("div", "tip"); tipEl.setAttribute("role", "status"); tipEl.hidden = true; document.body.appendChild(tipEl); }
    return tipEl;
  }
  /** rows: [{name, value, color, kind: "bar" | "line" | "ref" | "total"}]. Names and values go in as text, never as markup. */
  function showTip(title, rows, x, y) {
    var t = tip();
    t.replaceChildren(h("div", "tip-title", title));
    rows.forEach(function (r) {
      var row = h("div", "tip-row" + (r.kind === "total" ? " total" : ""));
      var key = h("span", "tip-key " + (r.kind === "bar" || !r.kind ? "sq" : r.kind));
      if (r.color) key.style.background = r.color;
      row.appendChild(key); row.appendChild(h("span", "tip-name", r.name)); row.appendChild(h("span", "tip-value", r.value));
      t.appendChild(row);
    });
    t.hidden = false;
    var w = t.offsetWidth, ht = t.offsetHeight, vw = document.documentElement.clientWidth;
    var left = x + 14 + w > vw - 8 ? x - 14 - w : x + 14;
    t.style.left = Math.max(8, left) + "px";
    t.style.top = Math.max(8, y - ht / 2) + "px";
  }
  function hideTip() { if (tipEl) tipEl.hidden = true; }

  // ---------------------------------------------------------------- shapes
  /** A bar from the zero line (y0) to its data end (y1): rounded at the data end, square at the zero line. */
  function barPath(x, w, y0, y1, round) {
    var r = round ? Math.min(4, w / 2, Math.abs(y1 - y0)) : 0, d = y1 < y0 ? 1 : -1;   // d = 1 when the bar goes up
    return "M" + x + "," + y0 + "L" + x + "," + (y1 + d * r) + "Q" + x + "," + y1 + " " + (x + r) + "," + y1 + "L" + (x + w - r) + "," + y1 +
      "Q" + (x + w) + "," + y1 + " " + (x + w) + "," + (y1 + d * r) + "L" + (x + w) + "," + y0 + "Z";
  }
  /** Names the series. On a graph of several lines it also gives where each line stands now, so no label has to sit on the lines. */
  function legend(o) {
    var box = h("div", "legend"), upto = o.upto === undefined ? o.labels.length : o.upto;
    o.series.forEach(function (sr) {
      var item = h("span", "legend-item"), key = h("span", "legend-key " + (o.kind === "lines" ? "line" : "sq"));
      key.style.background = sr.color; item.appendChild(key); item.appendChild(document.createTextNode(sr.name));
      if (o.kind === "lines" && o.series.length > 1 && upto > 0 && !o.noLegendValue) item.appendChild(h("strong", "legend-value", o.fmt(sr.values[upto - 1] || 0)));
      box.appendChild(item);
    });
    if (o.ref) {
      var it = h("span", "legend-item"); it.appendChild(h("span", "legend-key ref")); it.appendChild(document.createTextNode(o.ref.label));
      if (!o.ref.plain) it.appendChild(h("strong", "legend-value", o.ref.values ? o.fmt(o.ref.values[o.ref.values.length - 1]) : o.fmt(o.ref.value)));
      box.appendChild(it);
    }
    return box;
  }

  /**
   * A chart of one value per month.
   *   kind     "columns" (one bar per month, several series stack) or "lines" (one line per series)
   *   labels   the month names
   *   series   [{name, color, values}] in whole cents
   *   upto     how many months have data; later months are left empty
   *   ref      {label, value} for a level line or {label, values} for a line that moves; drawn dashed
   *   fmt      cents to the text shown in tooltips and labels
   *   title    what the chart shows, read by screen readers
   *   left     the least room for the axis numbers, so charts one over another share their months
   *   marks    [{ at, text }] a marked month: a thin line down the plot with a few words at its top
   *   points   [{ at, series, text }] a ringed point on a line with a few words beside it
   *   tops     [cents] the whole dollars a table beside the chart shows for each column, used for the label over it
   *   a series of a lines chart can carry its own upto, where it stops before the others
   *   by       { size, months } on a lines chart whose columns hold several months: its values, points and marks are all by month, each
   *            at its own place in its column, and pointing at it reads one month. labels stay the columns' names
   *   edges    true where a column holds several months: a short mark on the axis at each column's start and end
   */
  function chart(opts) {
    var node = h("div", "chart");
    var holder = h("div", "chart-plot");
    if (opts.series.length > 1 || opts.ref) node.appendChild(legend(opts));
    node.appendChild(holder);
    node.draw = function () { var w = holder.clientWidth; if (w > 0) draw(holder, opts, w); };
    return node;
  }

  function draw(holder, o, W) {
    /* the label over a column is the table's own whole dollars for it, where the caller hands them over and they are the same money but for the rounding of its rows */
    function topOf(j, own) { var t = o.tops ? o.tops[j] : null; return typeof t === "number" && Math.abs(t - own) <= 1000 ? t : own; }
    var n = o.labels.length, upto = o.upto === undefined ? n : Math.min(n, o.upto), H = o.height || 220, fmt = o.fmt;
    var stacked = o.kind === "columns";
    /* a lines chart is by month also where a column holds several months */
    var size = o.by ? o.by.size : 1, N = o.by ? o.by.months.length : n; if (o.by) upto = N;
    // ---- the range the axis must cover
    var lo = 0, hi = 0, i, k;
    var stacks = [];                                         // per month: [{series, from, to}]
    for (i = 0; i < upto; i++) {
      var up = 0, down = 0, segs = [];
      for (k = 0; k < o.series.length; k++) {
        var v = o.series[k].values[i] || 0;
        if (stacked) { if (v >= 0) { segs.push({ k: k, from: up, to: up + v }); up += v; } else { segs.push({ k: k, from: down, to: down + v }); down += v; } hi = Math.max(hi, up); lo = Math.min(lo, down); }
        else { hi = Math.max(hi, v); lo = Math.min(lo, v); }
      }
      stacks.push(segs);
    }
    var refAt = function (j) { return !o.ref ? null : o.ref.values ? o.ref.values[j] : o.ref.value; };
    if (o.ref) for (i = 0; i < N; i++) { var rv = refAt(i); if (rv !== null && rv !== undefined) { hi = Math.max(hi, rv); lo = Math.min(lo, rv); } }
    var ticks = C.niceTicks(lo, hi, H < 170 ? 3 : 4), tMin = ticks[0], tMax = ticks[ticks.length - 1];
    var tickText = C.axisLabels(ticks);
    var marks = (o.marks || []).filter(function (m) { return m.at >= 0 && m.at < N; }), told = marks.filter(function (m) { return m.text; });
    var left = Math.max(o.left || 0, Math.max.apply(null, tickText.map(function (t) { return t.length; })) * 6.6 + 12), right = 14, top = 16 + (told.length ? 12 * Math.min(3, told.length) : 0), bottom = 24;
    var pw = W - left - right, ph = H - top - bottom, band = pw / n;
    var y = function (v) { return top + ph * (tMax - v) / (tMax - tMin); };
    var cx = function (j) { return left + band * (j + 0.5); };
    /* where a month sits inside its column, and which month a place is */
    function inCol(j) { return Math.min(size, N - j * size); }
    function mx(m) { var j = Math.floor(m / size); return left + band * (j + (m - j * size + 0.5) / inCol(j)); }
    function monthAt(px) { var j = Math.max(0, Math.min(n - 1, Math.floor((px - left) / band))); return j * size + Math.max(0, Math.min(inCol(j) - 1, Math.floor((px - left - band * j) / band * inCol(j)))); }

    var root = s("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": o.title, tabindex: "0", class: "chart-svg" });
    var wash = s("rect", { x: 0, y: top, width: band, height: ph, fill: WASH, visibility: "hidden" });
    if (stacked) root.appendChild(wash);
    ticks.forEach(function (t, ti) {
      root.appendChild(s("line", { x1: left, x2: W - right, y1: y(t), y2: y(t), stroke: t === 0 ? AXIS : GRID, "stroke-width": 1, "shape-rendering": "crispEdges" }));
      root.appendChild(s("text", { x: left - 8, y: y(t) + 4, "text-anchor": "end", class: "tick" }, tickText[ti]));
    });
    var every = o.labelEvery || (band < 30 ? 2 : 1);
    o.labels.forEach(function (lab, j) { if (j % every === 0) root.appendChild(s("text", { x: cx(j), y: H - 7, "text-anchor": "middle", class: "tick" + (j >= upto ? " faint" : "") }, lab)); });

    /* where a column holds several months, a short mark on the axis shows where it starts and ends */
    if (o.edges) for (i = 0; i <= n; i++) root.appendChild(s("line", { x1: left + band * i, x2: left + band * i, y1: top + ph, y2: top + ph + 6, stroke: AXIS, "stroke-width": 1, "shape-rendering": "crispEdges", "data-edge": i }));

    var labelsToDraw = [];                                   // {x, y, text, anchor}
    marks.forEach(function (mk) {
      var x = mx(mk.at), k = told.indexOf(mk), far = x > W - 170;
      root.appendChild(s("line", { x1: x, x2: x, y1: mk.text ? 6 + 12 * (k % 3) : top, y2: top + ph, stroke: MUTED, "stroke-width": 1, "stroke-dasharray": "2 3", "data-mark": mk.kind || "mark", "data-m": mk.at }));
      if (mk.text) root.appendChild(s("text", { x: x + (far ? -5 : 5), y: 14 + 12 * (k % 3), "text-anchor": far ? "end" : "start", class: "marklabel" }, mk.text));
    });
    if (stacked) {
      var bw = Math.min(24, Math.max(6, band * 0.62));
      var ends = [];
      stacks.forEach(function (segs, j) {
        var lastUp = -1, lastDown = -1;
        segs.forEach(function (g, gi) { if (g.to > g.from) lastUp = gi; if (g.to < g.from) lastDown = gi; });
        segs.forEach(function (g, gi) {
          if (g.to === g.from) return;
          var y0 = y(g.from), y1 = y(g.to), goingUp = g.to > g.from, sr = o.series[g.k];
          root.appendChild(s("path", { d: barPath(cx(j) - bw / 2, bw, y0, y1, gi === (goingUp ? lastUp : lastDown)), fill: sr.signed && !goingUp ? COLORS.orange : sr.color, "data-m": j, "data-h": Math.abs(y1 - y0).toFixed(2) }));
          if (g.from !== 0 && Math.abs(y1 - y0) > 4) root.appendChild(s("rect", { x: cx(j) - bw / 2, y: y0 - 1, width: bw, height: 2, fill: SURFACE }));   // the gap between stacked parts
        });
        var upTo = segs.reduce(function (a, g) { return Math.max(a, g.to); }, 0), downTo = segs.reduce(function (a, g) { return Math.min(a, g.to); }, 0);
        ends.push({ j: j, total: upTo + downTo, yTop: y(upTo), yBottom: y(downTo) });
      });
      // label the newest month and the largest one; the axis and the tooltip carry the rest
      var pick = {}, biggest = null;
      ends.forEach(function (e) { if (e.total !== 0 && (biggest === null || Math.abs(e.total) > Math.abs(biggest.total))) biggest = e; });
      if (biggest) pick[biggest.j] = biggest;
      for (i = ends.length - 1; i >= 0; i--) if (ends[i].total !== 0) { pick[ends[i].j] = ends[i]; break; }
      Object.keys(pick).forEach(function (j) { var e = pick[j]; labelsToDraw.push({ x: cx(e.j), y: e.total >= 0 ? e.yTop - 5 : e.yBottom + 13, text: fmt(topOf(e.j, e.total)), anchor: "middle" }); });
    } else {
      o.series.forEach(function (sr, si) {
        var pts = [], mine = sr.upto === undefined ? upto : Math.min(upto, sr.upto);
        for (i = 0; i < mine; i++) pts.push([mx(i), y(sr.values[i] || 0)]);
        if (!pts.length) return;
        var line = pts.map(function (p, pi) { return (pi ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1); }).join("");
        if (o.series.length === 1) root.appendChild(s("path", { d: line + "L" + pts[pts.length - 1][0].toFixed(1) + "," + y(0) + "L" + pts[0][0].toFixed(1) + "," + y(0) + "Z", fill: sr.color, opacity: 0.1 }));
        root.appendChild(s("path", { d: line, fill: "none", stroke: sr.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        var end = pts[pts.length - 1];
        if (o.mark === undefined || o.mark === null) root.appendChild(s("circle", { cx: end[0], cy: end[1], r: 4.5, fill: sr.color, stroke: SURFACE, "stroke-width": 2 }));
        // one line is labelled at its end; with several lines the legend gives each one's latest number instead
        if (o.series.length === 1 && !o.points) labelsToDraw.push({ x: Math.min(end[0] + 10, W - 4), y: end[1] - 10, text: fmt(sr.values[mine - 1] || 0), anchor: "end" });
      });
      (o.points || []).forEach(function (p) {
        var sr = o.series[p.series || 0], px = mx(p.at), py = y(sr.values[p.at] || 0), far = px > W - 190;
        root.appendChild(s("circle", { cx: px, cy: py, r: 4.5, fill: SURFACE, stroke: sr.color, "stroke-width": 2 }));
        if (p.text) labelsToDraw.push({ x: px + (far ? -9 : 9), y: p.below ? Math.min(py + 16, H - bottom - 4) : py - 8, text: p.text, anchor: far ? "end" : "start" });
      });
    }

    if (o.ref) {
      var rp = [];
      for (i = 0; i < N; i++) { var r0 = refAt(i); if (r0 !== null && r0 !== undefined) rp.push([o.ref.values ? mx(i) : (i === 0 ? left : i === N - 1 ? W - right : cx(i)), y(r0), r0]); }
      if (rp.length) {
        root.appendChild(s("path", { d: rp.map(function (p, pi) { return (pi ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(""), fill: "none", stroke: MUTED, "stroke-width": 1.5, "stroke-dasharray": "6 4" }));
      }
    }
    labelsToDraw.forEach(function (l) { root.appendChild(s("text", { x: l.x, y: Math.max(11, l.y), "text-anchor": l.anchor, class: "datalabel" }, l.text)); });

    // ---- hover and keyboard: the pointer only has to be over a month, never on a mark
    if (!stacked && o.mark !== undefined && o.mark !== null && o.mark >= 0 && o.mark < n) {
      root.appendChild(s("line", { x1: cx(o.mark), x2: cx(o.mark), y1: top, y2: top + ph, stroke: MUTED, "stroke-width": 1, "stroke-dasharray": "3 3" }));
      o.series.forEach(function (sr) { root.appendChild(s("circle", { cx: cx(o.mark), cy: y(sr.values[o.mark] || 0), r: 4.5, fill: sr.color, stroke: SURFACE, "stroke-width": 2 })); });
    }
    var cross = s("line", { y1: top, y2: top + ph, stroke: AXIS, "stroke-width": 1, visibility: "hidden", "shape-rendering": "crispEdges" });
    var dots = o.series.map(function (sr) { return s("circle", { r: 4.5, fill: sr.color, stroke: SURFACE, "stroke-width": 2, visibility: "hidden" }); });
    if (!stacked) { root.appendChild(cross); dots.forEach(function (d) { root.appendChild(d); }); }
    var at = -1;
    function point(j) {
      if (upto === 0) return;
      j = Math.max(0, Math.min(upto - 1, j)); at = j;
      if (stacked) { wash.setAttribute("x", left + band * j); wash.setAttribute("visibility", "visible"); }
      else {
        cross.setAttribute("x1", mx(j)); cross.setAttribute("x2", mx(j)); cross.setAttribute("visibility", "visible");
        dots.forEach(function (d, di) { var sr = o.series[di]; d.setAttribute("cx", mx(j)); d.setAttribute("cy", y(sr.values[j] || 0)); d.setAttribute("visibility", sr.upto === undefined || j < sr.upto ? "visible" : "hidden"); });
      }
      var rows = o.series.filter(function (sr) { return stacked || sr.upto === undefined || j < sr.upto; }).map(function (sr) { var v = sr.values[j] || 0; return { name: sr.name, value: fmt(v), color: stacked && sr.signed && v < 0 ? COLORS.orange : sr.color, kind: stacked ? "bar" : "line" }; }).filter(function (r) { return !o.skipZero || r.value !== fmt(0); });
      if (stacked && o.series.length > 1) rows.push({ name: "Together", value: fmt(o.series.reduce(function (a, sr) { return a + (sr.values[j] || 0); }, 0)), kind: "total" });
      var rj = refAt(j);
      if (rj !== null && rj !== undefined) rows.push({ name: o.ref.label, value: fmt(rj), kind: "ref" });
      var box = root.getBoundingClientRect();
      showTip((o.by ? o.by.months : o.labels)[j] + (o.period ? " " + o.period : "") + (o.partial && j === upto - 1 ? " " + o.partial : ""), rows, box.left + (mx(j) + (stacked ? Math.min(12, band / 2) : 0)) * box.width / W, box.top + (top + ph * 0.35) * box.width / W);
    }
    function leave() { at = -1; wash.setAttribute("visibility", "hidden"); cross.setAttribute("visibility", "hidden"); dots.forEach(function (d) { d.setAttribute("visibility", "hidden"); }); hideTip(); }
    root.addEventListener("pointermove", function (e) {
      var box = root.getBoundingClientRect(), k = W / box.width, px = (e.clientX - box.left) * k, py = (e.clientY - box.top) * k;
      if (px < left || px > W - right || py < top - 6 || py > top + ph + 6) return leave();
      var j = monthAt(px);
      if (j >= upto) return leave();
      if (j !== at) point(j);
    });
    root.addEventListener("pointerleave", leave);
    root.addEventListener("focus", function () { if (root.matches(":focus-visible")) point(upto - 1); });
    root.addEventListener("blur", leave);
    root.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { point((at < 0 ? upto : at) - 1); e.preventDefault(); }
      else if (e.key === "ArrowRight") { point(at + 1); e.preventDefault(); }
      else if (e.key === "Escape") leave();
    });
    holder.replaceChildren(root);
  }

  // ---------------------------------------------------------------- lines on a time axis
  /**
   * Lines over time, drawn to the width there is.
   *   series  [{ name, color, area, dots, points: [[x, cents]], end: [text, text under it] }]   x in days
   *   ticks   [{ x, text }] on the time axis, dropped where they would touch
   *   stops   [{ x, title, rows: [{ name, value, color, kind }] }] what pointing at a place says, the nearest one is taken
   *   height, title (read by screen readers), right (room for the words at the end of a line)
   */
  function trend(opts) {
    var node = h("div", "chart"), holder = h("div", "chart-plot");
    node.appendChild(holder);
    node.draw = function () { var w = holder.clientWidth; if (w > 0) drawTrend(holder, opts, w); };
    return node;
  }
  function drawTrend(holder, o, W) {
    var H = o.height || 240, left = 46, right = o.right === undefined ? 96 : o.right, top = 12, bottom = 24, hi = 0, x0 = Infinity, x1 = -Infinity;
    o.series.forEach(function (sr) { sr.points.forEach(function (p) { hi = Math.max(hi, p[1]); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }); });
    if (o.from !== undefined) x0 = o.from;
    if (o.to !== undefined) x1 = o.to;
    var ticks = C.niceTicks(0, hi, H < 200 ? 3 : 4), names = C.axisLabels(ticks), max = ticks[ticks.length - 1];
    var X = function (v) { return left + (v - x0) / Math.max(1, x1 - x0) * (W - left - right); }, Y = function (v) { return top + (1 - v / max) * (H - top - bottom); };
    var root = s("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": o.title, tabindex: "0", class: "chart-svg" });
    ticks.forEach(function (t, i) {
      root.appendChild(s("line", { x1: left, x2: W - right, y1: Y(t), y2: Y(t), stroke: t === 0 ? AXIS : GRID, "stroke-width": 1 }));
      root.appendChild(s("text", { x: left - 8, y: Y(t) + 4, "text-anchor": "end", class: "tick" }, names[i]));
    });
    var last = -Infinity;
    (o.ticks || []).forEach(function (t) { var at = X(t.x); if (at - last < 46 || at < left - 1 || at > W - right + 1) return; last = at; root.appendChild(s("text", { x: at, y: H - 6, "text-anchor": "middle", class: "tick" }, t.text)); });
    var placed = [];
    o.series.forEach(function (sr) {
      if (!sr.points.length) return;
      var d = sr.points.map(function (p, i) { return (i ? "L" : "M") + X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(""), end = sr.points[sr.points.length - 1];
      if (sr.area) root.appendChild(s("path", { d: d + "L" + X(end[0]).toFixed(1) + "," + Y(0) + "L" + X(sr.points[0][0]).toFixed(1) + "," + Y(0) + "Z", fill: sr.color, opacity: 0.1 }));
      root.appendChild(s("path", { d: d, fill: "none", stroke: sr.color, "stroke-width": sr.area || sr.dots ? 2.5 : 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      (sr.dots || [sr.points.length - 1]).forEach(function (i) { root.appendChild(s("circle", { cx: X(sr.points[i][0]), cy: Y(sr.points[i][1]), r: 4.5, fill: sr.color, stroke: SURFACE, "stroke-width": 2 })); });
      if (sr.end) placed.push({ x: X(end[0]) + 9, y: Y(end[1]) + (sr.below ? 16 : 4), text: sr.end });
    });
    placed.forEach(function (l) { l.text.forEach(function (t, i) { if (t) root.appendChild(s("text", { x: l.x, y: l.y + i * 14, class: i ? "tick" : "datalabel" }, t)); }); });
    var stops = o.stops || [], cross = s("line", { y1: top, y2: H - bottom, stroke: AXIS, "stroke-width": 1, visibility: "hidden" }), at = -1;
    root.appendChild(cross);
    function point(i) {
      if (!stops.length) return;
      at = Math.max(0, Math.min(stops.length - 1, i));
      var st = stops[at], box = root.getBoundingClientRect(), k = box.width / W;
      cross.setAttribute("x1", X(st.x)); cross.setAttribute("x2", X(st.x)); cross.setAttribute("visibility", "visible");
      showTip(st.title, st.rows, box.left + X(st.x) * k, box.top + H * k * 0.35);
    }
    function leave() { at = -1; cross.setAttribute("visibility", "hidden"); hideTip(); }
    root.addEventListener("pointermove", function (e) {
      var box = root.getBoundingClientRect(), px = (e.clientX - box.left) * W / box.width, best = -1;
      if (px < left - 10 || px > W - right + 10) return leave();
      stops.forEach(function (st, i) { if (best < 0 || Math.abs(X(st.x) - px) < Math.abs(X(stops[best].x) - px)) best = i; });
      if (best !== at) point(best);
    });
    root.addEventListener("pointerleave", leave); root.addEventListener("blur", leave);
    root.addEventListener("focus", function () { if (root.matches(":focus-visible")) point(stops.length - 1); });
    root.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { point(at < 0 ? stops.length - 1 : at - 1); e.preventDefault(); }
      else if (e.key === "ArrowRight") { point(at + 1); e.preventDefault(); }
      else if (e.key === "Escape") leave();
    });
    holder.replaceChildren(root);
  }

  /** A few lines of words beside whatever carries data-t: shown to a pointer and to the keyboard. Text only, never markup. */
  function showWords(node) {
    var t = tip(), lines = node.getAttribute("data-t").split("\n"), box = node.getBoundingClientRect();
    t.replaceChildren.apply(t, lines.map(function (l, i) { return h("div", i ? "tip-line" : "tip-first", l); }));
    t.hidden = false;
    var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight, w = t.offsetWidth, ht = t.offsetHeight;
    t.style.left = Math.max(8, Math.min(vw - w - 8, box.left)) + "px";
    t.style.top = (box.bottom + ht + 12 > vh ? Math.max(8, box.top - ht - 8) : box.bottom + 8) + "px";
  }
  function wordsOf(e) { return e.target && e.target.closest ? e.target.closest("[data-t]") : null; }
  document.addEventListener("pointerover", function (e) { var n = wordsOf(e); if (n) showWords(n); });
  document.addEventListener("pointerout", function (e) { if (wordsOf(e)) hideTip(); });
  document.addEventListener("focusin", function (e) { var n = wordsOf(e); if (n && n.matches(":focus-visible")) showWords(n); });
  document.addEventListener("focusout", function (e) { if (wordsOf(e)) hideTip(); });

  /** Draw every chart now in the page. Charts need their real width, so this runs after the page is laid out. */
  function drawAll(scope) { Array.prototype.forEach.call((scope || document).querySelectorAll(".chart"), function (n) { if (n.draw) n.draw(); }); }
  var waiting = null;
  window.addEventListener("resize", function () { clearTimeout(waiting); waiting = setTimeout(function () { hideTip(); drawAll(); }, 80); });

  window.BudgetCharts = { chart: chart, trend: trend, drawAll: drawAll, hideTip: hideTip, colors: COLORS };
})();
