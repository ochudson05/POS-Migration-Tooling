---
name: prove-the-fix
description: Before calling a change or bug fix done, run the checks that match the files changed (regress.py for converter changes, the tests/_test-*.html pages, a build, a browser check) and add a small check for every bug fixed so it can't quietly come back. The verdict is what the checks report, not what the code looks like. Use after any edit to src/tools/menu-converter.html, src/shared/menu-knowledge.js, worker/relay-worker.js, scripts/build_apps.py, shared .js files or a tool page, when fixing a reported bug, and before commit or deploy.
---

# Prove the fix

Distilled from ECC `ai-regression-testing`, `module-regression` and `verification-loop`, fitted to this repo.

When the same model writes a fix and then reviews it, it brings the same blind spots to both steps. Rereading the change catches little. A check that runs and passes or fails catches the bug.

## 1. Map changed files to required checks

Collect everything changed: `git status -s` and `git diff --name-only` (staged, unstaged and untracked). Then run every row that matches:

| Changed | Run | Pass means |
|---|---|---|
| `src/tools/menu-converter.html`, `src/shared/menu-knowledge.js`, converter parts of `scripts/build_apps.py` | `python training/regress.py` | exit 0 (no metric drops > 0.5 pts vs `training/baseline.json`) |
| `worker/relay-worker.js` | open `tests/_test-syntax.html` in the browser pane | shows `IMPORT OK function` |
| a page with a matching `tests/_test-*.html` (guide, planner, portal, report, kg, claude, guide-recorder) | open that test page | all its checks pass, no console errors |
| any source page or shared `.js` that goes into the launcher | `python scripts/build_apps.py` | runs clean. `apps.html` / `public/` regenerate. `worker/kg-steps.js` is generated, so don't hand-edit it |
| anything visible | the changed flow in the browser pane (`local-preview-test`) | flow works, console clean, light + dark |
| shared state writers | `button-flow-audit` on their callers | no undo/race findings |

If a needed input is missing (e.g. `training/testset.json` is local-only), report the check as **NOT RUN** with the reason. Never count a skipped check as a pass.

Only use `regress.py --update` when the user agrees a score change is intended.

## 2. One bug, one check

Every fixed bug leaves something that would catch it again:

- converter/parsing bug → add the smallest failing menu snippet to the test set or a fixture, so `regress.py` covers it
- Worker bug → an assertion in a `tests/_test-*.html` page (or a new one) that hits the logic
- UI flow bug → a step in the relevant `tests/_test-*.html`, or at minimum a written repro in the commit message

Name it after the bug ("Redcat size fill-down, venue X"). Write it before the fix if you can, and watch it fail.

## 3. AI-made bugs to look for first

1. **Two paths, one fixed**: local vs hosted (`src/shared/hosted.js`), source page vs built `apps.html`, server OCR vs Claude fallback, light vs dark. Fixing one and forgetting the other is the most common repeat.
2. **Field added but not carried**: new column in the export but not in the CSV header, the price list merge or session restore. New D1 column not in the `SELECT` or `INSERT`.
3. **Stale data on error**: error shown but old rows still visible.
4. **No rollback**: UI removes the row before the server confirms.
5. **Line endings**: Git Bash `sed` silently turning CRLF files to LF (see `locked-down-windows`).

## 4. Report

```
CHECKS
  regress.py ............ PASS (category 91.2 = baseline, printer 88.0 +0.4)
  tests/_test-syntax.html ..... PASS
  scripts/build_apps.py ......... PASS
  browser: Menu Update .. PASS (screenshot)
  testset ............... NOT RUN: testset.json not present
NEW CHECKS ADDED: 1 (fixture: redcat-size-filldown)
VERDICT: ready / not ready (why)
```

Any red row means the work isn't finished: fix it and run the checks again. Don't explain a failure away.
