/* What the browser keeps for this app: notes, the project last picked, a typed sale price for each project under construction,
   the deal as typed for each project in planning, the options saved from it, the decisions marked done, and how two things were last
   set: the update steps folded or not, and prices in total or per square foot. Pure functions: nothing here touches the page
   or the browser's storage, so every one is unit tested (tests/store.test.js). The page reads the stored text, hands it to
   these functions and writes back what they return. */
(function (root) {
  "use strict";
  var SCHEMA = 2, KIND = "development budget and pro-forma copy";

  function empty() { return { schema: SCHEMA, notes: [], pick: "", prices: {}, deals: {}, options: {}, done: {}, strip: false, per: "total" }; }
  function isObject(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function cleanNotes(list) {
    return (Array.isArray(list) ? list : []).filter(function (n) { return n && typeof n.text === "string" && n.text.trim(); })
      .map(function (n) { return { text: n.text, at: typeof n.at === "string" ? n.at : "", tab: typeof n.tab === "string" ? n.tab : "", project: typeof n.project === "string" ? n.project : "" }; });
  }
  function cleanOptions(byProject) {
    var out = {};
    if (!isObject(byProject)) return out;
    Object.keys(byProject).forEach(function (p) {
      var list = (Array.isArray(byProject[p]) ? byProject[p] : []).filter(function (o) { return o && typeof o.name === "string" && o.name.trim() && isObject(o.inputs); })
        .map(function (o) { return { name: o.name.trim(), inputs: clone(o.inputs), saved_at: typeof o.saved_at === "string" ? o.saved_at : "" }; });
      if (list.length) out[p] = list;
    });
    return out;
  }

  /** Done marks: { project: { decision id: the date it was marked } }. */
  function cleanDone(byProject) {
    var out = {};
    if (isObject(byProject)) Object.keys(byProject).forEach(function (p) {
      if (!isObject(byProject[p])) return;
      Object.keys(byProject[p]).forEach(function (id) { var at = byProject[p][id]; if (typeof at === "string" && /^\d{4}-\d\d-\d\d$/.test(at)) (out[p] = out[p] || {})[id] = at; });
    });
    return out;
  }

  /** Stored text, or the text of a copy file's store, into a safe shape. Never throws.
   *  Returns { store, unreadable, note }. Schema 1 is the notes-only store the draft saved; it opens as it was, with nothing else in it. */
  function read(text) {
    var out = { store: empty(), unreadable: false, note: "" };
    if (text === null || text === undefined || text === "") return out;
    var raw;
    try { raw = JSON.parse(text); } catch (e) { raw = null; }
    if (!isObject(raw) || (raw.schema !== 1 && raw.schema !== SCHEMA)) {
      out.unreadable = true; out.note = "What this browser had saved for the app could not be read. It was set aside, not deleted, and the app started empty.";
      return out;
    }
    var s = out.store;
    s.notes = cleanNotes(raw.notes);
    if (raw.schema === 1) return out;
    s.pick = typeof raw.pick === "string" ? raw.pick : "";
    if (isObject(raw.prices)) Object.keys(raw.prices).forEach(function (p) { if (typeof raw.prices[p] === "number" && isFinite(raw.prices[p])) s.prices[p] = raw.prices[p]; });
    if (isObject(raw.deals)) Object.keys(raw.deals).forEach(function (p) {
      var d = raw.deals[p];
      if (isObject(d) && isObject(d.inputs)) s.deals[p] = { inputs: clone(d.inputs), from: typeof d.from === "string" ? d.from : "", changed: !!d.changed };
    });
    s.options = cleanOptions(raw.options);
    s.done = cleanDone(raw.done);
    s.strip = raw.strip === true;
    s.per = raw.per === "sf" ? "sf" : "total";
    return out;
  }

  /** Two sets of deal inputs are the same when every input reads the same once typed: "" and a missing input are both blank. */
  function sameInputs(a, b) {
    var keys = {};
    Object.keys(a || {}).concat(Object.keys(b || {})).forEach(function (k) { keys[k] = 1; });
    return Object.keys(keys).every(function (k) {
      var x = a[k] === undefined || a[k] === null ? "" : String(a[k]).trim(), y = b[k] === undefined || b[k] === null ? "" : String(b[k]).trim();
      if (x === y) return true;
      return x !== "" && y !== "" && !isNaN(Number(x)) && Number(x) === Number(y);
    });
  }

  function listOf(store, project) { return store.options[project] || []; }
  function find(store, project, name) { var key = String(name).trim().toLowerCase(); return listOf(store, project).filter(function (o) { return o.name.toLowerCase() === key; })[0] || null; }
  /** A name not yet used: "Name", then "Name (2)", "Name (3)". */
  function freeName(store, project, name) {
    if (!find(store, project, name)) return name;
    for (var i = 2; ; i++) if (!find(store, project, name + " (" + i + ")")) return name + " (" + i + ")";
  }

  /** Save the inputs as a named option. With the name already used and no mode, nothing changes and the answer says clash.
   *  mode "replace" swaps the old one out and hands it back for Undo; mode "both" saves under the next free name. */
  function saveOption(store, project, name, inputs, now, mode) {
    name = String(name || "").trim();
    if (!name) return { ok: false, why: "Give the option a name." };
    var had = find(store, project, name), out = clone(store), made = { name: name, inputs: clone(inputs), saved_at: now || "" };
    out.options[project] = out.options[project] || [];
    if (had && !mode) return { ok: false, clash: true, why: "An option called " + had.name + " is already saved." };
    if (had && mode === "replace") {
      made.name = had.name;
      out.options[project] = out.options[project].map(function (o) { return o.name === had.name ? made : o; });
      return { ok: true, store: out, name: made.name, replaced: clone(had) };
    }
    if (had) made.name = freeName(store, project, name);
    out.options[project].push(made);
    return { ok: true, store: out, name: made.name };
  }

  /** Put back an option that Delete or Replace took out. After Replace, the option now under that name is the one that took its
   *  place, and it is swapped out again. After Delete (keepBoth), an option saved since under that name stays, and the one put
   *  back takes the next free name, unless the two hold the same inputs. */
  function restoreOption(store, project, option, keepBoth) {
    var out = clone(store), back = clone(option), now = find(out, project, option.name);
    if (keepBoth && now) {
      if (sameInputs(now.inputs, back.inputs)) return out;
      back.name = freeName(out, project, back.name);
      out.options[project].push(back);
      return out;
    }
    var list = (out.options[project] || []).filter(function (o) { return o.name.toLowerCase() !== option.name.toLowerCase(); });
    list.push(back);
    out.options[project] = list;
    return out;
  }

  function deleteOption(store, project, name) {
    var had = find(store, project, name);
    if (!had) return { ok: false, why: "No option is called " + name + "." };
    var out = clone(store);
    out.options[project] = out.options[project].filter(function (o) { return o.name !== had.name; });
    if (!out.options[project].length) delete out.options[project];
    return { ok: true, store: out, removed: clone(had) };
  }

  /** Rename an option. A name already used by another option is refused and nothing changes. */
  function renameOption(store, project, from, to) {
    to = String(to || "").trim();
    var had = find(store, project, from), other = find(store, project, to);
    if (!had) return { ok: false, why: "No option is called " + from + "." };
    if (!to) return { ok: false, why: "Give the option a name." };
    if (other && other.name !== had.name) return { ok: false, why: "An option called " + other.name + " is already saved. Pick another name." };
    var out = clone(store);
    out.options[project].forEach(function (o) { if (o.name === had.name) o.name = to; });
    Object.keys(out.deals).forEach(function (p) { if (p === project && out.deals[p].from === had.name) out.deals[p].from = to; });
    return { ok: true, store: out, name: to };
  }

  /** The text of a copy file: every option, every note and every done mark. The key, the pick and typed prices stay in the browser. */
  function copyText(store, now) {
    return JSON.stringify({ kind: KIND, schema: SCHEMA, saved_at: now || "", options: store.options, notes: store.notes, deals: store.deals, done: store.done || {} }, null, 1);
  }

  /** Add a copy file's options and notes to what is there. Nothing already there is replaced: an option the same in name and
   *  inputs is skipped, a clash of names with different inputs keeps both, and a note already there word for word is skipped.
   *  Returns { ok: false, why } for a file that is not a copy, else { ok, store, added: { options: [[project, name]], notes: [text], done: [[project, id]] }, skipped }. */
  function bringBack(store, text) {
    var raw;
    try { raw = JSON.parse(text); } catch (e) { raw = null; }
    if (!isObject(raw) || raw.kind !== KIND) return { ok: false, why: "That file is not a copy saved from this app, so nothing was changed." };
    if (raw.schema !== 1 && raw.schema !== SCHEMA) return { ok: false, why: "That copy was saved by a newer version of the app, so nothing was changed." };
    var out = clone(store), added = { options: [], notes: [], done: [] }, skipped = 0, options = cleanOptions(raw.options);
    Object.keys(options).forEach(function (p) {
      options[p].forEach(function (o) {
        var had = find(out, p, o.name);
        if (had && sameInputs(had.inputs, o.inputs)) { skipped++; return; }
        // a clash of names with different inputs keeps both; a second round finds the copy already kept under its new name
        var twin = listOf(out, p).filter(function (x) { return x.name.toLowerCase().indexOf(o.name.toLowerCase() + " (") === 0 && sameInputs(x.inputs, o.inputs); })[0];
        if (had && twin) { skipped++; return; }
        var name = had ? freeName(out, p, o.name) : o.name;
        out.options[p] = out.options[p] || [];
        out.options[p].push({ name: name, inputs: o.inputs, saved_at: o.saved_at });
        added.options.push([p, name]);
      });
    });
    cleanNotes(raw.notes).forEach(function (n) {
      if (out.notes.some(function (h) { return h.text === n.text; })) { skipped++; return; }
      out.notes.push(n); added.notes.push(n.text);
    });
    var done = cleanDone(raw.done);
    out.done = out.done || {};
    Object.keys(done).forEach(function (p) { Object.keys(done[p]).forEach(function (id) {
      if (out.done[p] && out.done[p][id]) { skipped++; return; }
      (out.done[p] = out.done[p] || {})[id] = done[p][id]; added.done.push([p, id]);
    }); });
    return { ok: true, store: out, added: added, skipped: skipped };
  }

  /** Undo of Bring back a copy: takes out only what it added. */
  function undoBringBack(store, added) {
    var out = clone(store);
    added.options.forEach(function (pair) {
      out.options[pair[0]] = (out.options[pair[0]] || []).filter(function (o) { return o.name !== pair[1]; });
      if (!out.options[pair[0]].length) delete out.options[pair[0]];
    });
    added.notes.forEach(function (text) {
      for (var i = out.notes.length - 1; i >= 0; i--) if (out.notes[i].text === text) { out.notes.splice(i, 1); break; }
    });
    (added.done || []).forEach(function (pair) { if (out.done && out.done[pair[0]]) { delete out.done[pair[0]][pair[1]]; if (!Object.keys(out.done[pair[0]]).length) delete out.done[pair[0]]; } });
    return out;
  }

  var api = { SCHEMA: SCHEMA, KIND: KIND, empty: empty, read: read, sameInputs: sameInputs, find: find, freeName: freeName, saveOption: saveOption, restoreOption: restoreOption,
    deleteOption: deleteOption, renameOption: renameOption, copyText: copyText, bringBack: bringBack, undoBringBack: undoBringBack };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetStore = api;
})(typeof window !== "undefined" ? window : globalThis);
