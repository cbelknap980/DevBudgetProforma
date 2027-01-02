/* What the browser keeps beside the options, under keys of its own: the test of each option, the fixed or variable marks the owner
   flipped, the assumptions typed beside a line, the locks on Budget lines, and the undo history. None of it is part of an option's inputs, so an option that follows the
   published numbers still follows them with a test, a flip or a lock on, and a page of an earlier version never reads or writes it.
   Pure functions: nothing here touches the page or the browser's storage, so every one is unit tested (tests/side.test.js). */
(function (root) {
  "use strict";
  var SCHEMA = 1, STEPS = 20, KINDS = { fixed: 1, variable: 1 }, LOCKS = { final: 1, price: 1 };

  function isObject(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function empty() { return { schema: SCHEMA, tests: {}, flips: {}, notes: {}, locks: {} }; }
  function emptyHistory() { return { schema: SCHEMA, steps: {} }; }
  function value(v) { return typeof v === "number" ? isFinite(v) : typeof v === "string" && v.trim() !== ""; }

  function words(v) { return typeof v === "string" && v.trim() !== ""; }

  /** Two levels down, project then option, keeping only what check lets through. */
  function cleanTwo(raw, check) {
    var out = {};
    if (isObject(raw)) Object.keys(raw).forEach(function (p) {
      if (isObject(raw[p])) Object.keys(raw[p]).forEach(function (o) {
        var kept = {};
        if (isObject(raw[p][o])) Object.keys(raw[p][o]).forEach(function (k) { if (check(raw[p][o][k])) kept[k] = raw[p][o][k]; });
        if (Object.keys(kept).length) (out[p] = out[p] || {})[o] = kept;
      });
    });
    return out;
  }
  function cleanLocks(raw) {
    var out = {};
    if (isObject(raw)) Object.keys(raw).forEach(function (p) {
      if (isObject(raw[p])) Object.keys(raw[p]).forEach(function (k) {
        var l = raw[p][k];
        if (isObject(l) && LOCKS[l.kind] && typeof l.date === "string" && /^\d{4}-\d\d-\d\d$/.test(l.date))
          (out[p] = out[p] || {})[k] = { kind: l.kind, date: l.date, at: typeof l.at === "number" && isFinite(l.at) ? l.at : null };
      });
    });
    return out;
  }
  function shape(raw) { return { schema: SCHEMA, tests: cleanTwo(raw.tests, value), flips: cleanTwo(raw.flips, function (v) { return KINDS[v] === 1; }), notes: cleanTwo(raw.notes, words), locks: cleanLocks(raw.locks) }; }
  /** Stored text into a safe shape. Never throws. Text that cannot be read opens empty and says so. noteText: the typed assumptions,
   *  which the browser keeps under a key of their own, since a page of an earlier version writes the first one back without them. */
  function read(text, noteText) {
    var out = { side: empty(), unreadable: false }, raw, own;
    if (text !== null && text !== undefined && text !== "") {
      try { raw = JSON.parse(text); } catch (e) { raw = null; }
      if (!isObject(raw) || raw.schema !== SCHEMA) out.unreadable = true; else out.side = shape(raw);
    }
    try { own = JSON.parse(noteText || "null"); } catch (e) { own = null; }
    if (isObject(own) && own.schema === SCHEMA) out.side.notes = cleanTwo(own.notes, words);
    return out;
  }
  /** The two texts the browser keeps: the typed assumptions apart from the rest. */
  function texts(side) { var rest = clone(side), notes = rest.notes; delete rest.notes; return { side: JSON.stringify(rest), notes: JSON.stringify({ schema: SCHEMA, notes: notes || {} }) }; }

  // ---------------------------------------------------------------- tests and flipped marks, by project and option
  function at(side, part, p, o) { return clone((side[part][p] || {})[o] || {}); }
  function put(side, part, p, o, key, v) {
    var out = clone(side), now = ((out[part][p] = out[part][p] || {})[o] = out[part][p][o] || {});
    if (v === null || v === undefined || v === "") delete now[key]; else now[key] = v;
    if (!Object.keys(now).length) delete out[part][p][o];
    if (!Object.keys(out[part][p]).length) delete out[part][p];
    return out;
  }
  /** The test of an option: { line id or "price": the test value, in the line's own basis }. */
  function testOf(side, p, o) { return at(side, "tests", p, o); }
  /** Set one test value. An empty value takes it out: the page passes one when the box is back on the baseline's number. */
  function setTest(side, p, o, key, v) { return put(side, "tests", p, o, key, v); }
  function clearTest(side, p, o) { var out = clone(side); if (out.tests[p]) { delete out.tests[p][o]; if (!Object.keys(out.tests[p]).length) delete out.tests[p]; } return out; }
  /** The marks the owner flipped: { line id: "fixed" or "variable" }. */
  function flipsOf(side, p, o) { return at(side, "flips", p, o); }
  function setFlip(side, p, o, line, kind) { return put(side, "flips", p, o, line, KINDS[kind] ? kind : null); }
  /** What the owner typed beside a line, by the same keys as the test: { line id or "price": text }. No number is ever read from it. */
  function notesOf(side, p, o) { return at(side, "notes", p, o); }
  function setNote(side, p, o, key, text) { return put(side, "notes", p, o, key, words(text) ? String(text) : null); }
  function setNotes(side, p, o, notes) {
    var out = clone(side);
    out.notes[p] = out.notes[p] || {};
    if (isObject(notes) && Object.keys(notes).length) out.notes[p][o] = clone(notes); else delete out.notes[p][o];
    if (!Object.keys(out.notes[p]).length) delete out.notes[p];
    return out;
  }
  /** Put a whole test and set of flips on an option, as Undo and Reset do. What was typed beside the lines stays. */
  function setBoth(side, p, o, test, flips) {
    var out = clone(side);
    [["tests", test], ["flips", flips]].forEach(function (x) {
      out[x[0]][p] = out[x[0]][p] || {};
      if (isObject(x[1]) && Object.keys(x[1]).length) out[x[0]][p][o] = clone(x[1]); else delete out[x[0]][p][o];
      if (!Object.keys(out[x[0]][p]).length) delete out[x[0]][p];
    });
    return out;
  }

  // ---------------------------------------------------------------- what happens to them when an option or a project changes
  function moveKey(group, p, from, to) { if (group[p] && group[p][from] !== undefined && from !== to) { group[p][to] = group[p][from]; delete group[p][from]; } }
  function renameOption(side, p, from, to) { var out = clone(side); moveKey(out.tests, p, from, to); moveKey(out.flips, p, from, to); moveKey(out.notes, p, from, to); return out; }
  /** A copy of an option starts with the same test, the same marks and the same typed assumptions. */
  function copyOption(side, p, from, to) { return setNotes(setBoth(side, p, to, testOf(side, p, from), flipsOf(side, p, from)), p, to, notesOf(side, p, from)); }
  /** A test saved as an option of its own: the new one takes the marks and the assumptions and carries no test, and the test leaves the first. */
  function moveTest(side, p, from, to) { return clearTest(setNotes(setBoth(side, p, to, null, flipsOf(side, p, from)), p, to, notesOf(side, p, from)), p, from); }
  /** Take an option's test, marks and assumptions out, and hand them back for Delete's own Undo. */
  function takeOption(side, p, o) { return { side: setNotes(setBoth(side, p, o, null, null), p, o, null), gone: { test: testOf(side, p, o), flips: flipsOf(side, p, o), notes: notesOf(side, p, o) } }; }
  function giveOption(side, p, o, gone) { return gone ? setNotes(setBoth(side, p, o, gone.test, gone.flips), p, o, gone.notes) : side; }
  function takeProject(side, p) {
    var out = clone(side), gone = { tests: out.tests[p] || null, flips: out.flips[p] || null, notes: out.notes[p] || null, locks: out.locks[p] || null };
    delete out.tests[p]; delete out.flips[p]; delete out.notes[p]; delete out.locks[p];
    return { side: out, gone: gone };
  }
  function giveProject(side, p, gone) {
    var out = clone(side);
    if (gone) ["tests", "flips", "notes", "locks"].forEach(function (k) { if (gone[k]) out[k][p] = clone(gone[k]); });
    return out;
  }

  // ---------------------------------------------------------------- locks on Budget lines
  /** The locks of a project: { line key: { kind "final" | "price", date, at: what was paid or billed on the line then } }. */
  function locksOf(side, p) { return clone(side.locks[p] || {}); }
  function lock(side, p, key, kind, date, paid) {
    if (!LOCKS[kind] || !/^\d{4}-\d\d-\d\d$/.test(String(date))) return side;
    var out = clone(side);
    (out.locks[p] = out.locks[p] || {})[key] = { kind: kind, date: date, at: typeof paid === "number" && isFinite(paid) ? paid : null };
    return out;
  }
  function unlock(side, p, key) { var out = clone(side); if (out.locks[p]) { delete out.locks[p][key]; if (!Object.keys(out.locks[p]).length) delete out.locks[p]; } return out; }
  /** Once the published numbers call a line finished, its lock has done its work and leaves. finished: the keys of those lines. */
  function settle(side, p, finished) {
    var out = side;
    (finished || []).forEach(function (k) { if ((out.locks[p] || {})[k]) out = unlock(out, p, k); });
    return out;
  }
  /** The text handed to the next refresh: one line for each lock of the kind "final", with the line and the date. No amount. */
  function lockText(side, p, labels) {
    var locks = side.locks[p] || {};
    return Object.keys(locks).filter(function (k) { return locks[k].kind === "final"; }).sort()
      .map(function (k) { return "Final, locked " + locks[k].date + ": " + ((labels || {})[k] || k) + " [" + k + "]"; }).join("\n");
  }

  // ---------------------------------------------------------------- copies
  /** What goes in Save a copy: tests, marks, typed assumptions and locks. The history stays in the browser. */
  function forCopy(side) { return { schema: SCHEMA, tests: clone(side.tests), flips: clone(side.flips), notes: clone(side.notes), locks: clone(side.locks) }; }
  /** Does an option in a copy carry a test, marks or typed assumptions other than the option here? Bring back uses it, so a copy is not dropped for
   *  having the same name and inputs when only these differ. */
  function differs(side, copy, p, there, here) {
    var c = shape(isObject(copy) ? copy : {});
    function all(s, o) { return JSON.stringify([testOf(s, p, o), flipsOf(s, p, o), notesOf(s, p, o)].map(sorted)); }
    return all(c, there) !== all(side, here);
  }
  function sorted(x) { var out = {}; Object.keys(x).sort().forEach(function (k) { out[k] = x[k]; }); return out; }
  /** Add a copy's tests, marks, typed assumptions and locks. map: [[project, the option's name in the copy, its name here]] for the options that were
   *  added. A lock already here stays as it is. */
  function bring(side, copy, map) {
    var c = shape(isObject(copy) ? copy : {}), out = clone(side);
    (map || []).forEach(function (m) { out = setNotes(setBoth(out, m[0], m[2], testOf(c, m[0], m[1]), flipsOf(c, m[0], m[1])), m[0], m[2], notesOf(c, m[0], m[1])); });
    Object.keys(c.locks).forEach(function (p) { Object.keys(c.locks[p]).forEach(function (k) { if (!(out.locks[p] || {})[k]) (out.locks[p] = out.locks[p] || {})[k] = c.locks[p][k]; }); });
    return out;
  }

  // ---------------------------------------------------------------- the undo history
  function cleanSnap(s) {
    if (!isObject(s) || (s.follows !== true && !isObject(s.inputs))) return null;
    var out = { what: typeof s.what === "string" ? s.what : "", test: isObject(s.test) ? clone(s.test) : {}, flips: isObject(s.flips) ? clone(s.flips) : {} };
    if (s.follows === true) out.follows = true; else out.inputs = clone(s.inputs);
    if (typeof s.box === "string") out.box = s.box;
    if (s.open === true) out.open = true;
    return out;
  }
  function readHistory(text) {
    var raw, out = emptyHistory();
    if (text === null || text === undefined || text === "") return out;
    try { raw = JSON.parse(text); } catch (e) { raw = null; }
    if (!isObject(raw) || raw.schema !== SCHEMA || !isObject(raw.steps)) return out;
    Object.keys(raw.steps).forEach(function (p) {
      if (isObject(raw.steps[p])) Object.keys(raw.steps[p]).forEach(function (o) {
        var h = raw.steps[p][o], one = { undo: [], redo: [] };
        if (!isObject(h)) return;
        ["undo", "redo"].forEach(function (k) { one[k] = (Array.isArray(h[k]) ? h[k] : []).map(cleanSnap).filter(Boolean).slice(-STEPS); });
        if (one.undo.length || one.redo.length) (out.steps[p] = out.steps[p] || {})[o] = one;
      });
    });
    return out;
  }
  function stepsOf(history, p, o) { return (history.steps[p] || {})[o] || { undo: [], redo: [] }; }
  function withSteps(history, p, o, steps) {
    var out = clone(history);
    out.steps[p] = out.steps[p] || {};
    if (steps.undo.length || steps.redo.length) out.steps[p][o] = steps; else delete out.steps[p][o];
    if (!Object.keys(out.steps[p]).length) delete out.steps[p];
    return out;
  }
  /** Keep how the option was before a change. snap: { what, follows or inputs, test, flips }. Changes one after another to the same
   *  box are one step: the first one's picture of before is the one kept. A new change drops what could have been redone. */
  function record(history, p, o, snap, box, limit) {
    var s = clone(stepsOf(history, p, o)), last = s.undo[s.undo.length - 1], one = cleanSnap(snap);
    if (!one) return history;
    s.redo = [];
    if (!(box && last && last.open && last.box === box)) {
      if (last) delete last.open;
      if (box) { one.box = box; one.open = true; }
      s.undo.push(one);
      s.undo = s.undo.slice(-(limit || STEPS));
    }
    return withSteps(history, p, o, s);
  }
  /** Leaving a box ends its step: the next change to it is a new one. box: the box that was left. A step that another box has
   *  opened since stays open, so typing that starts in a second box before the first one's leaving is seen is still one step. */
  function seal(history, p, o, box) {
    var s = clone(stepsOf(history, p, o)), last = s.undo[s.undo.length - 1];
    if (!last || !last.open || (box && last.box !== box)) return history;
    delete last.open;
    return withSteps(history, p, o, s);
  }
  function turn(history, p, o, now, from, to) {
    var s = clone(stepsOf(history, p, o)), back = s[from].pop(), keep = cleanSnap(now);
    if (!back || !keep) return null;
    keep.what = back.what; delete keep.box; delete keep.open;
    delete back.open; delete back.box;
    s[to].push(keep);
    return { history: withSteps(history, p, o, s), snap: back };
  }
  /** Take the last step back. now: the option as it is, kept so Redo can return to it. Null when there is nothing to take back. */
  function undo(history, p, o, now) { return turn(history, p, o, now, "undo", "redo"); }
  function redo(history, p, o, now) { return turn(history, p, o, now, "redo", "undo"); }
  /** The open step of a box taken out again, with its picture of before: { history, snap }, or null where that box has none open.
   *  For a value that turned out to be refused: what was typed on the way to it counts for nothing, so it is not a step either.
   *  redo: what could be redone before that step cleared it, put back. */
  function cancel(history, p, o, box, redo) {
    var s = clone(stepsOf(history, p, o)), last = s.undo[s.undo.length - 1];
    if (!box || !last || !last.open || last.box !== box) return null;
    s.undo.pop(); s.redo = clone(redo || []);
    return { history: withSteps(history, p, o, s), snap: cleanSnap(last) };
  }
  /** What the two buttons would do next: { undo: the step's name or null, redo: the same }. */
  function next(history, p, o) {
    var s = stepsOf(history, p, o), u = s.undo[s.undo.length - 1], r = s.redo[s.redo.length - 1];
    return { undo: u ? u.what || "the last change" : null, redo: r ? r.what || "the last change" : null };
  }
  function renameSteps(history, p, from, to) { var out = clone(history); moveKey(out.steps, p, from, to); return out; }
  function takeSteps(history, p, o) { var gone = clone(stepsOf(history, p, o)); return { history: withSteps(history, p, o, { undo: [], redo: [] }), gone: gone }; }
  function giveSteps(history, p, o, gone) { return gone ? withSteps(history, p, o, clone(gone)) : history; }
  function takeProjectSteps(history, p) { var out = clone(history), gone = out.steps[p] || null; delete out.steps[p]; return { history: out, gone: gone }; }
  function giveProjectSteps(history, p, gone) { var out = clone(history); if (gone) out.steps[p] = clone(gone); return out; }
  /** When the browser's storage is full: drop the oldest step of the option that holds the most. False when no step is left. */
  function dropOldest(history) {
    var best = null;
    Object.keys(history.steps).forEach(function (p) { Object.keys(history.steps[p]).forEach(function (o) {
      var n = history.steps[p][o].undo.length + history.steps[p][o].redo.length;
      if (n && (!best || n > best.n)) best = { p: p, o: o, n: n };
    }); });
    if (!best) return null;
    var s = clone(stepsOf(history, best.p, best.o));
    if (s.undo.length) s.undo.shift(); else s.redo.shift();
    return withSteps(history, best.p, best.o, s);
  }

  var api = { SCHEMA: SCHEMA, STEPS: STEPS, empty: empty, emptyHistory: emptyHistory, read: read, readHistory: readHistory,
    testOf: testOf, setTest: setTest, clearTest: clearTest, flipsOf: flipsOf, setFlip: setFlip, setBoth: setBoth, notesOf: notesOf, setNote: setNote, setNotes: setNotes, moveTest: moveTest, texts: texts,
    renameOption: renameOption, copyOption: copyOption, takeOption: takeOption, giveOption: giveOption, takeProject: takeProject, giveProject: giveProject,
    locksOf: locksOf, lock: lock, unlock: unlock, settle: settle, lockText: lockText, forCopy: forCopy, differs: differs, bring: bring,
    stepsOf: stepsOf, record: record, seal: seal, undo: undo, redo: redo, cancel: cancel, next: next, renameSteps: renameSteps, takeSteps: takeSteps, giveSteps: giveSteps,
    takeProjectSteps: takeProjectSteps, giveProjectSteps: giveProjectSteps, dropOldest: dropOldest };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetSide = api;
})(typeof window !== "undefined" ? window : globalThis);
