/* Gets the numbers, then starts the app. The page reads them from the private data repo named in site.js, with a read-only
   access key pasted once and kept in this browser. It first reads the list of projects, then the file of the project picked.
   It looks for newer numbers while the page is open. It talks to api.github.com and to nothing else. */
(function () {
  "use strict";
  var C = window.BudgetCore, SITE = window.BUDGET_SITE || {};
  var NAME = SITE.app_name || "This app", PRE = SITE.storage_prefix || "budget-app";
  var KEY = PRE + "-key";                      // the access key, in this browser only
  var OLD_KEY = SITE.legacy_prefix ? SITE.legacy_prefix + "-key" : "";
  var FRESH = PRE + "-fresh";                  // set across a reload that brought newer numbers
  var startup = document.getElementById("startup"), connect = document.getElementById("connect");
  var indexTag = "", builtAt = "", lastCheck = null, checking = false;
  var fail = window.BudgetFail;

  function get(k, session) { try { return (session ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } }
  function set(k, v, session) {
    try { var st = session ? sessionStorage : localStorage; if (v === null) st.removeItem(k); else st.setItem(k, v); return true; } catch (e) { return false; }
  }
  function savedKey() { return get(KEY) || (OLD_KEY ? get(OLD_KEY) : null); }

  // until the numbers are in, the start-up screen says it is loading, not that it failed
  startup.classList.add("loading");
  startup.querySelector("h1").textContent = NAME;
  document.getElementById("startup-why").textContent = "Loading your numbers...";
  document.getElementById("connect-reload").addEventListener("click", function () { location.reload(); });

  function url(file) {
    return "https://api.github.com/repos/" + SITE.data_repo + "/contents/" + encodeURIComponent(file) + "?ref=" + encodeURIComponent(SITE.data_branch || "main");
  }
  /** done(status, data, tag): status 200 with data, 304 when nothing changed, 0 when GitHub could not be reached, otherwise GitHub's error status. */
  function fetchFile(file, key, known, done) {
    var headers = { "Authorization": "Bearer " + key, "Accept": "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28" };
    if (known) headers["If-None-Match"] = known;
    // done is always called outside the promise's own error handling, so a fault in the app is never reported as "GitHub could not be reached"
    function finish(status, data, tag) { setTimeout(function () { done(status, data, tag); }, 0); }
    fetch(url(file), { headers: headers, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) {
      if (r.status !== 200) return finish(r.status, null, "");
      var tag = r.headers.get("ETag") || "";
      return r.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        finish(200, data, tag);
      });
    }).catch(function () { finish(0, null, ""); });
  }

  function showConnect(why) {
    startup.hidden = true; connect.hidden = false;
    document.getElementById("app").hidden = true;
    document.getElementById("connect-repo").textContent = SITE.data_repo;
    document.getElementById("connect-why").textContent = why || "";
    var field = document.getElementById("connect-key"), go = document.getElementById("connect-go");
    function tryKey() {
      if (go.disabled) return;                 // one try at a time, and none after it worked
      var key = field.value.trim();
      if (!key) { document.getElementById("connect-why").textContent = "Paste the access key first."; return; }
      go.disabled = true; go.textContent = "Checking...";
      fetchFile(SITE.index_file, key, "", function (status, index, tag) {
        var problem = status !== 200 ? C.sourceProblem(status, SITE.data_repo) : C.indexProblem(index, C.DATA_SCHEMA);
        if (problem) { go.disabled = false; go.textContent = "Connect"; document.getElementById("connect-why").textContent = problem; return; }
        var kept = set(KEY, key);
        field.value = "";
        begin(index, tag);
        if (!kept) toast("This browser would not save the access key, so the page will ask for it again next time.", null, 0);
      });
    }
    go.onclick = tryKey;
    field.onkeydown = function (e) { if (e.key === "Enter") tryKey(); };
    field.focus();
  }

  /** Read one project's file. done(problem, data): problem is an empty string when the data can be shown. */
  function loadProject(entry, done) {
    var key = savedKey();
    if (!key) return done("The access key is gone from this browser. Reload the page and paste it again.", null);
    fetchFile(entry.file, key, "", function (status, data) {
      if (status !== 200) return done(C.sourceProblem(status, SITE.data_repo), null);
      done(C.dataProblem(data, C.DATA_SCHEMA), data);
    });
  }

  function begin(index, tag) {
    indexTag = tag; builtAt = index.built_at || ""; lastCheck = new Date();
    connect.hidden = true;
    if (!window.BudgetApp) return fail("The file app.js did not load.");
    window.BudgetApp.begin(index, loadProject);
    if (get(FRESH, true)) { set(FRESH, null, true); toast("Newer numbers loaded.", null, 9000); }
    var every = Math.max(1, SITE.check_minutes || 5) * 60000;
    setInterval(function () { if (!document.hidden) check(); }, every);
    document.addEventListener("visibilitychange", function () { if (!document.hidden && lastCheck && new Date() - lastCheck > 60000) check(); });
  }

  /** True while a reload would cost something: a field in use, a note not yet added, an open panel or an offer to undo. */
  function busy() {
    var a = document.activeElement;
    if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT")) return true;
    if (document.querySelector(".drill, .ask, .undo:not(#app-toast)")) return true;
    return Array.prototype.some.call(document.querySelectorAll("textarea"), function (t) { return t.value.trim() !== ""; });
  }
  /** Look for newer numbers. Nothing changed: stay quiet. Newer: load them, unless that would interrupt something.
   *  done(what, why): "same", "newer", "busy" (a look is already running), "nokey" (the key is gone from this browser) or "problem". */
  function check(done) {
    var key = savedKey();
    if (!key) { if (done) done("nokey"); return; }
    if (checking) { if (done) done("busy"); return; }
    checking = true;
    fetchFile(SITE.index_file, key, indexTag, function (status, index) {
      checking = false;
      if (status === 304 || (status === 200 && index && index.built_at === builtAt)) { lastCheck = new Date(); if (done) done("same"); return; }
      var problem = status !== 200 ? C.sourceProblem(status, SITE.data_repo) : C.indexProblem(index, C.DATA_SCHEMA);
      if (problem) {
        // a key that stopped working is said out loud; a dropped connection is not, because the next look usually succeeds
        if (status === 401 || status === 403 || status === 404) toast("The page can no longer read your numbers. " + problem, "Paste a key", 0, function () { set(KEY, null); location.reload(); });
        if (done) done("problem", problem);
        return;
      }
      lastCheck = new Date();
      if (done) done("newer");
      if (busy()) toast("Newer numbers are ready.", "Load them", 0);
      else reloadFresh();
    });
  }
  function reloadFresh() { set(FRESH, "1", true); location.reload(); }

  function toast(text, action, ms, act) {
    var old = document.getElementById("app-toast");
    if (old) old.remove();
    var box = document.createElement("div");
    box.id = "app-toast"; box.className = "undo"; box.setAttribute("role", "status");
    var span = document.createElement("span"); span.textContent = text; box.appendChild(span);
    if (action) { var b = document.createElement("button"); b.type = "button"; b.textContent = action; b.onclick = act || reloadFresh; box.appendChild(b); }
    var x = document.createElement("button"); x.type = "button"; x.textContent = "Dismiss"; x.onclick = function () { box.remove(); }; box.appendChild(x);
    document.body.appendChild(box);
    if (ms) setTimeout(function () { box.remove(); }, ms);
  }

  window.BudgetStart = {
    where: function () { return "Your private GitHub repo " + SITE.data_repo; },
    lastCheck: function () { return lastCheck; },
    checkNow: function (done) { check(done); },
    forget: function () { set(KEY, null); location.reload(); },
    toast: toast
  };

  if (!C) return fail("The file core.js did not load.");
  if (!SITE.data_repo || !SITE.index_file) return fail("The page does not know where its numbers are kept yet.", "The private data repo has not been named in site.js. Tell Claude what this screen says.");
  var saved = savedKey();
  if (!saved) return showConnect("");
  fetchFile(SITE.index_file, saved, "", function (status, index, tag) {
    if (status === 0) return fail(C.sourceProblem(0, SITE.data_repo), "The numbers are read from GitHub each time the page opens, so it needs a connection. Reload to try again.");
    if (status === 401 || status === 403 || status === 404) return showConnect(C.sourceProblem(status, SITE.data_repo));
    if (status !== 200) return fail(C.sourceProblem(status, SITE.data_repo));
    var problem = C.indexProblem(index, C.DATA_SCHEMA);
    if (problem) return fail(problem);
    begin(index, tag);
  });
})();
