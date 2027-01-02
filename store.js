/* What the browser keeps for this app: notes, the project last picked, a typed sale price for each project under construction,
   the options of each project and the one on screen, the names the owner gave, the projects the owner added, the decisions marked done,
   and how two things were last set: the update steps folded or not, and prices in total or per square foot. Pure functions: nothing here touches the page
   or the browser's storage, so every one is unit tested (tests/store.test.js). The page reads the stored text, hands it to
   these functions and writes back what they return. */
(function (root) {
  "use strict";
  var SCHEMA = 2, KIND = "development budget and pro-forma copy";

  function empty() { return { schema: SCHEMA, notes: [], pick: "", prices: {}, deals: {}, options: {}, done: {}, strip: false, per: "total", at: {}, names: {}, own: [] }; }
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
        .map(function (o) { var one = { name: o.name.trim(), inputs: clone(o.inputs), saved_at: typeof o.saved_at === "string" ? o.saved_at : "" }; if (o.follows === true) one.follows = true; return one; });
      if (list.length) out[p] = list;
    });
    return out;
  }

  /** Short texts by project: the option on screen, and the name the owner gave the project. */
  function cleanTexts(byProject) {
    var out = {};
    if (isObject(byProject)) Object.keys(byProject).forEach(function (p) { if (typeof byProject[p] === "string" && byProject[p].trim()) out[p] = byProject[p].trim(); });
    return out;
  }
  /** Projects the owner added: { id, name }. */
  function cleanOwn(list) { return (Array.isArray(list) ? list : []).filter(function (x) { return isObject(x) && /^own-\d+$/.test(x.id) && typeof x.name === "string" && x.name.trim(); }).map(function (x) { return { id: x.id, name: x.name.trim() }; }); }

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
    s.at = cleanTexts(raw.at); s.names = cleanTexts(raw.names); s.own = cleanOwn(raw.own);
    s.strip = raw.strip === true;
    s.per = raw.per === "sf" ? "sf" : "total";
    return out;
  }

  function textOf(v) { return v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v).trim(); }
  /** Two sets of deal inputs are the same when every input reads the same once typed: "" and a missing input are both blank. */
  function sameInputs(a, b) {
    var keys = {};
    Object.keys(a || {}).concat(Object.keys(b || {})).forEach(function (k) { keys[k] = 1; });
    return Object.keys(keys).every(function (k) {
      var x = textOf(a[k]), y = textOf(b[k]);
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

  // ---------------------------------------------------------------- the options of a project, one of them on screen
  /** The options as the page lists them: { list: [{ name, inputs, follows }], at: the name on screen }.
   *  seed: { name, inputs }, the published numbers. An option that follows holds no inputs of its own: it is the seed, and moves with
   *  a refresh. A project with nothing in `at` (the browser keeps nothing on screen for it yet, or it was last saved by 1.1.0 or
   *  earlier) lists the seed first, then what was saved, then a deal typed and never saved. Only a saved option that follows under the
   *  seed's own name is the seed: one a copy brought. Any other sits beside it, so what is on screen never goes. */
  function optionsOf(store, p, seed) {
    var saved = listOf(store, p), list, deal, same, name, price, typed, kept;
    if (store.at[p]) {
      list = saved.map(function (o) { return o.follows ? { name: o.name, inputs: clone(seed.inputs), follows: true } : clone(o); });
      if (!list.length) list = [{ name: seed.name, inputs: clone(seed.inputs), follows: true }];
      return { list: list, at: list.some(function (o) { return o.name === store.at[p]; }) ? store.at[p] : list[0].name };
    }
    price = store.prices[p]; typed = typeof price === "number" && price !== seed.inputs.price;
    kept = typed ? null : saved.filter(function (o) { return o.follows && o.name.toLowerCase() === seed.name.toLowerCase(); })[0];
    saved = saved.filter(function (o) { return o !== kept; }).map(function (o) { return o.follows ? { name: o.name, inputs: clone(seed.inputs), follows: true } : clone(o); });
    name = seed.name; if (kept) name = kept.name; else for (var i = 2; find(store, p, name); i++) name = seed.name + " (" + i + ")";
    list = [{ name: name, inputs: clone(seed.inputs), follows: true }].concat(saved);
    deal = store.deals[p];
    if (typed) { list[0] = { name: name, inputs: Object.assign({}, seed.inputs, { price: price }) }; }
    if (!deal) return { list: list, at: name };
    same = saved.filter(function (o) { return sameInputs(o.inputs, deal.inputs); })[0];
    if (!same && deal.changed) {
      same = { name: freeName(store, p, deal.from ? deal.from + ", changed" : "Typed deal"), inputs: clone(deal.inputs), saved_at: "" };
      list.push(same);
    }
    return { list: list, at: same ? same.name : name };
  }
  /** The same options written into the store, so that saving, renaming and deleting work on all of them. */
  function begin(store, p, seed) {
    if (store.at[p] && listOf(store, p).length) return store;
    var now = optionsOf(store, p, seed), out = clone(store);
    out.options[p] = now.list.map(function (o) { return Object.assign({ name: o.name, inputs: o.follows ? {} : o.inputs, saved_at: o.saved_at || "" }, o.follows ? { follows: true } : null); });
    out.at[p] = now.at;
    delete out.deals[p]; delete out.prices[p];
    return out;
  }
  function choose(store, p, name) { var out = clone(store), o = find(store, p, name); if (o) out.at[p] = o.name; return out; }
  /** Write inputs into an option. It stops following the published numbers, unless what is typed is the published numbers. */
  function edit(store, p, name, inputs, seed, now) {
    var out = clone(store);
    out.options[p] = listOf(out, p).map(function (o) {
      if (o.name !== name) return o;
      return sameInputs(inputs, seed.inputs) ? { name: o.name, inputs: {}, saved_at: now || "", follows: true } : { name: o.name, inputs: clone(inputs), saved_at: now || "" };
    });
    return out;
  }
  /** Put an option back on the published numbers, as Reset and the Undo of its first change do. */
  function follow(store, p, name) {
    var out = clone(store);
    out.options[p] = listOf(out, p).map(function (o) { return o.name === name ? { name: o.name, inputs: {}, saved_at: o.saved_at || "", follows: true } : o; });
    return out;
  }
  /** A copy of an option right after it, on screen under the next free name. */
  function duplicate(store, p, name, now) {
    var out = clone(store), list = listOf(out, p), at = list.findIndex(function (o) { return o.name === name; }), made = clone(list[at]);
    made.name = freeName(store, p, name.replace(/ \(\d+\)$/, "")); made.saved_at = now || "";
    list.splice(at + 1, 0, made); out.at[p] = made.name;
    return { store: out, name: made.name };
  }
  /** Take an option out. The one before it comes on screen. The last one can't go. */
  function remove(store, p, name) {
    var list = listOf(store, p), at = list.findIndex(function (o) { return o.name === name; });
    if (at === -1 || list.length < 2) return { ok: false, why: "A project keeps at least one option." };
    var out = clone(store), gone = out.options[p].splice(at, 1)[0];
    if (out.at[p] === name) out.at[p] = out.options[p][Math.max(0, at - 1)].name;
    return { ok: true, store: out, removed: gone, place: at };
  }
  function putBack(store, p, option, place) {
    var out = clone(store), back = clone(option);
    back.name = freeName(out, p, back.name);
    out.options[p] = listOf(out, p).slice(); out.options[p].splice(Math.min(place, out.options[p].length), 0, back); out.at[p] = back.name;
    return out;
  }
  /** The owner's own name for a project. An empty name goes back to the published one. */
  function nameProject(store, p, name, published) {
    var out = clone(store), t = String(name || "").trim();
    out.own.forEach(function (x) { if (x.id === p && t) x.name = t; });
    if (!out.own.some(function (x) { return x.id === p; })) { if (t && t !== published) out.names[p] = t; else delete out.names[p]; }
    return out;
  }
  /** now: the time in milliseconds. It makes the id, so a project deleted since and one added later never share one, also through a copy file. */
  function addProject(store, name, now) {
    var out = clone(store), k = now || 1;
    while (out.own.some(function (x) { return x.id === "own-" + k; }) || out.options["own-" + k]) k++;
    out.own.push({ id: "own-" + k, name: name }); out.pick = "own-" + k;
    return { store: out, id: "own-" + k };
  }
  function removeProject(store, p) {
    var out = clone(store), gone = { project: out.own.filter(function (x) { return x.id === p; })[0], options: out.options[p], at: out.at[p] };
    out.own = out.own.filter(function (x) { return x.id !== p; }); delete out.options[p]; delete out.at[p]; delete out.deals[p]; if (out.pick === p) out.pick = "";
    return { store: out, removed: gone };
  }
  function putBackProject(store, gone) {
    var out = clone(store), p = gone.project.id;
    out.own.push(gone.project); if (gone.options) out.options[p] = gone.options; if (gone.at) out.at[p] = gone.at; out.pick = p;
    return out;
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
    if (out.at[project] === had.name) out.at[project] = to;
    return { ok: true, store: out, name: to };
  }

  /** The text of a copy file: every option, every note and every done mark. The key and the pick stay in the browser.
   *  side: what is kept beside the options (tests, flipped marks, typed assumptions, locks), as BudgetSide.forCopy gives it. An option that only follows
   *  the published numbers holds nothing to keep, unless a test, a mark or a typed assumption is kept beside it: then its name goes under `following`, a key
   *  an earlier version of the page does not read, so that page never brings back an option with no inputs. */
  function copyText(store, now, side) {
    var options = {}, following = {}, out;
    Object.keys(store.options).forEach(function (p) {
      var l = store.options[p].filter(function (o) { return !o.follows; });
      if (l.length) options[p] = l;
    });
    /* every option with a test, a mark or a typed assumption goes in: one that is not written out above is listed by name, also when the browser keeps no option for it yet */
    if (side) ["tests", "flips", "notes"].forEach(function (k) {
      if (isObject(side[k])) Object.keys(side[k]).forEach(function (p) { Object.keys(side[k][p]).forEach(function (name) {
        if (!(options[p] || []).some(function (o) { return o.name === name; }) && (following[p] || []).indexOf(name) < 0) (following[p] = following[p] || []).push(name);
      }); });
    });
    out = { kind: KIND, schema: SCHEMA, saved_at: now || "", options: options, notes: store.notes, deals: store.deals, done: store.done || {}, names: store.names || {}, own: store.own || [] };
    if (side) { out.following = following; out.side = side; }
    return JSON.stringify(out, null, 1);
  }

  /** Add a copy file's options and notes to what is there. Nothing already there is replaced: an option the same in name and
   *  inputs is skipped, a clash of names with different inputs keeps both, and a note already there word for word is skipped.
   *  Returns { ok: false, why } for a file that is not a copy, else { ok, store, added: { options: [[project, name]], notes: [text], done: [[project, id]] }, skipped }. */
  function bringBack(store, text, differs, carries) {
    var raw;
    try { raw = JSON.parse(text); } catch (e) { raw = null; }
    if (!isObject(raw) || raw.kind !== KIND) return { ok: false, why: "That file is not a copy saved from this app, so nothing was changed." };
    if (raw.schema !== 1 && raw.schema !== SCHEMA) return { ok: false, why: "That copy was saved by a newer version of the app, so nothing was changed." };
    var out = clone(store), added = { options: [], notes: [], done: [] }, map = [], skipped = 0, options = cleanOptions(raw.options);
    /* differs(project, the name in the copy, the name here): true when the copy's option carries another test or other marks than
       the one here, so the two are not the same option even with the same inputs. An option that follows the published numbers
       comes back following: the copy lists it by name, with no inputs. */
    /* carries(project, name): true when the option here has a test or marks. The published option is on screen also when the browser
       keeps nothing for it, so one with a test of its own is a clash of names like any other, and keeps its test. */
    function other(p, there, here) { return typeof differs === "function" && differs(p, there, here) === true; }
    function same(x, o) { return !!x.follows === !!o.follows && (o.follows || sameInputs(x.inputs, o.inputs)); }
    if (isObject(raw.following)) Object.keys(raw.following).forEach(function (p) {
      (Array.isArray(raw.following[p]) ? raw.following[p] : []).forEach(function (n) {
        if (typeof n === "string" && n.trim() && !(options[p] || []).some(function (o) { return o.name === n.trim(); })) (options[p] = options[p] || []).push({ name: n.trim(), inputs: {}, saved_at: "", follows: true });
      });
    });
    Object.keys(options).forEach(function (p) {
      options[p].forEach(function (o) {
        var had = find(out, p, o.name), unkept = !had && typeof carries === "function" && carries(p, o.name) === true;
        if (unkept) had = { name: o.name, inputs: {}, saved_at: "", follows: true };
        if (had && same(had, o) && !other(p, o.name, had.name)) { skipped++; return; }
        // a clash of names with different inputs keeps both; a second round finds the copy already kept under its new name
        var twin = listOf(out, p).filter(function (x) { return x.name.toLowerCase().indexOf(o.name.toLowerCase() + " (") === 0 && same(x, o) && !other(p, o.name, x.name); })[0];
        if (had && twin) { skipped++; return; }
        if (unkept) { out.options[p] = out.options[p] || []; out.options[p].push(had); }   // now that there are two, the one here is kept too
        var name = had ? freeName(out, p, o.name) : o.name;
        out.options[p] = out.options[p] || [];
        out.options[p].push(Object.assign({ name: name, inputs: o.follows ? {} : o.inputs, saved_at: o.saved_at }, o.follows ? { follows: true } : null));
        added.options.push([p, name]); map.push([p, o.name, name]);
      });
    });
    cleanNotes(raw.notes).forEach(function (n) {
      if (out.notes.some(function (h) { return h.text === n.text; })) { skipped++; return; }
      out.notes.push(n); added.notes.push(n.text);
    });
    var done = cleanDone(raw.done);
    /* an added project comes back with its options; a name the owner gave a project comes back only where none is set here */
    cleanOwn(raw.own).forEach(function (x) { if (!out.own.some(function (h) { return h.id === x.id; })) { out.own.push(x); (added.own = added.own || []).push(x.id); } });
    raw.names = cleanTexts(raw.names);
    Object.keys(raw.names).forEach(function (p) { if (!out.names[p]) { out.names[p] = raw.names[p]; (added.names = added.names || []).push(p); } });
    out.done = out.done || {};
    Object.keys(done).forEach(function (p) { Object.keys(done[p]).forEach(function (id) {
      if (out.done[p] && out.done[p][id]) { skipped++; return; }
      (out.done[p] = out.done[p] || {})[id] = done[p][id]; added.done.push([p, id]);
    }); });
    return { ok: true, store: out, added: added, skipped: skipped, map: map, side: isObject(raw.side) ? raw.side : null };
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
    (added.own || []).forEach(function (id) { out.own = out.own.filter(function (x) { return x.id !== id; }); if (out.pick === id) out.pick = ""; });
    (added.names || []).forEach(function (p) { delete out.names[p]; });
    (added.done || []).forEach(function (pair) { if (out.done && out.done[pair[0]]) { delete out.done[pair[0]][pair[1]]; if (!Object.keys(out.done[pair[0]]).length) delete out.done[pair[0]]; } });
    return out;
  }

  var api = { SCHEMA: SCHEMA, KIND: KIND, empty: empty, read: read, sameInputs: sameInputs, find: find, freeName: freeName, saveOption: saveOption, restoreOption: restoreOption, optionsOf: optionsOf, begin: begin, choose: choose, edit: edit, follow: follow, duplicate: duplicate, remove: remove, putBack: putBack, nameProject: nameProject, addProject: addProject, removeProject: removeProject, putBackProject: putBackProject,
    deleteOption: deleteOption, renameOption: renameOption, copyText: copyText, bringBack: bringBack, undoBringBack: undoBringBack };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BudgetStore = api;
})(typeof window !== "undefined" ? window : globalThis);
