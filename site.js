/* Where the published page finds its numbers, and what the app is called. The page itself holds no figures and no names.
   The app name is set here and in the <title> of index.html, nowhere else. */
window.BUDGET_SITE = {
  app_name: "Development Budget and Pro-forma",
  storage_prefix: "dev-budget-proforma",       // every app on this site shares one browser storage, so this must be this app's own
  legacy_prefix: "construction-budget",        // what the draft before 1.0.0 saved under; its notes and key are read once and left where they are
  data_repo: "cbelknap980/dev-budget-proforma-data",   // private repo that holds the built numbers, as owner/name
  data_branch: "main",
  index_file: "index.json",
  check_minutes: 5                             // how often an open page looks for newer numbers
};
