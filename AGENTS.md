# SiteBoard – rules for developers and AI assistants

Read this before changing anything. It applies to people and to every AI tool (Claude, ChatGPT, Codex, Copilot…).

## 1. One line of development
- There is one source line. Start every change from the latest released package (`releases/siteboard-vX.Y.Z.zip`) or the live repository, never from an older copy or from another tool's unreleased work.
- One change set per version. Do not run two versions in parallel.
- Version numbers: patch (x.y.Z) for fixes, minor (x.Y.0) for features. Set the version in `js/config.js` and `tools/build_docs.py`, and add a line to `docs-src/changelog.md`.

## 2. What must never change without a planned migration
These hold the users' work. Changing them silently loses data.
- localStorage names: `wp12dash.v1`, `wp12dash.v1.<id>`, `wp12dash.ws`, `wp12dash.profile` (see `js/workspace.js`).
- IndexedDB names `wp12-site-dash`, `wp12-site-dash-<id>` and their stores (`js/db.js`); the report cache version in `js/scanner.js` (raise it only when the parsed report shape changes; all reports are then read again).
- The shared settings file `siteboard-settings.json` (fields in `js/features.js` `sharedObject` / `mergeShared`). Add fields; never rename or remove one.
- Issued files under `_SiteBoard/Issued/<year>` in the reports folder.
- The SDR data embedded in report PDFs (`WP12SDR1:` in the PDF Keywords, read by `js/parser.js` `applyEmbedded`). Read the embedded data first; layout parsing is the fallback for older reports.

## 3. Code layout
- No build step, no framework: plain ES modules in `js/`, vendored libraries in `vendor/` (exact versions, licences in `THIRD_PARTY_NOTICES.md`).
- `js/app.js` – state, folder reading, navigation, drawer and wiring only. Keep it small.
- `js/views/*.js` – pages that used to live in app.js (overview/submissions, activities/chainage/RFI, report files, generate report, settings).
- Other pages are modules `js/<name>.js` with a `make<Name>(ctx)` function that receives what it needs from app.js and returns its view functions. Follow the same pattern for new pages.
- Calculations go in `js/analysis.js`, `js/model.js`, `js/quality.js` (no DOM there), so they can be tested.
- Optional features (map, quality, future concept map or ML) must be switch-off-able and the rest of the app must work without them.

## 4. Release steps (all required)
1. `python tools/build_docs.py` and `python tools/build_shell.py`.
2. `python tests/run_all.py --data <folder of SDR PDFs> --ref <folder of the previous release>`. Every check must pass. For a release that is meant to change results, list the expected differences in `tests/expected-changes.json` (`{"allow": ["/views/qa", ...]}`) and explain them in the changelog.
3. `python tools/package_release.py` – creates `../releases/siteboard-vX.Y.Z.zip` with a hash manifest. Never edit a package by hand.
4. Pilot the package locally on the real reports folders before uploading; upload the complete package. Keep the previous package for rollback.

## 5. Privacy
Reports, photos and settings stay on the user's computer. Do not add any service that uploads report content. External requests are limited to map tiles and fonts.
