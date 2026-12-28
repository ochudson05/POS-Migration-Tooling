---
name: button-flow-audit
description: Trace what a button, tab, toggle or form submit actually does, step by step through every function it calls, to find bugs where each function works alone but together they cancel out, leave stale data on screen, or save the wrong thing. Use when a user says a button "does nothing", "didn't save", "showed the old venue", "reset my settings", after refactoring shared state (venue record, localStorage keys, the launcher shell, venue links), or before release on a key flow.
---

# Button flow audit

Distilled from ECC `click-path-audit`, fitted to this repo's plain-JS pages.

The bugs this finds don't throw errors. The handler exists, every function runs, and the screen still ends up wrong because a later call quietly undoes an earlier one.

## Step 1: map who writes shared state (do this first)

For the area you're auditing, list each function that writes shared state and what it **sets** and what it **also resets**. Shared state here means:

- module or global objects (`state`, `rows`, current venue, current tab)
- `localStorage` / `sessionStorage` keys. Note the known pairs that must not be confused, e.g. `venues` (Venues tab) vs `venue` (Restaurant Lookup)
- the venue record (`src/shared/venue-record.js`), venue link payloads (`src/shared/venue-link.js`), session restore in the converter
- DOM that a `render()` rebuilds from scratch, wiping inputs, ticks and scroll position
- server state behind the Worker (D1 rows, artifact db)

```
renderVenue(v)      sets: #venue panel        RESETS: unsaved notes textarea
loadSession()       sets: rows, settings      RESETS: price overrides (!)
switchTab(t)        sets: active tab           RESETS: nothing / or: clears filter
```

Highlight every "resets something it doesn't own" line. Those are the suspects.

## Step 2: trace each touchpoint

```
TOUCHPOINT: "Apply" in src/shared/kds-router.js:LINE
  1. assignProfile(p, kds)   -> sets map[p]=kds
  2. refresh()               -> reloads from storage, RESETS map   <- CONFLICT
  EXPECTED: product shows on the new KDS
  ACTUAL:   reverts after refresh
```

Check for these patterns:

1. **Undo in sequence**: call B resets what call A just set (often a `load…()` or `render()` after a change, before saving).
2. **Async race**: two `fetch`es resolve in either order. The last one wins, or a slow old request overwrites a newer venue. Look for missing "is this still the current request?" checks.
3. **Saved to one place, read from another**: writes `venue`, reads `venues`. Or writes localStorage but the hosted build reads D1. Or the launcher copy (`apps.html`) differs from the source page.
4. **Missing step**: "Save" only validates, "Send" only builds the payload, "Delete" only hides the row.
5. **Dead branch**: the `if` that does the real work can't be true at that point (flag never set, element not yet in the DOM).
6. **Listener interference**: a `storage`, `input` or `change` listener, or a timer, puts the old value back.
7. **Stale on error**: error message shown but the previous venue's data is still on screen.

## Step 3: report, then prove

```
FLOW-001 [HIGH] "Apply" (src/shared/kds-router.js:LINE): undo in sequence
  trace: assignProfile -> refresh RESETS map
  fix:   save before refresh, or make refresh merge
```

Then reproduce it in the browser pane (see `local-preview-test`) before fixing, and leave a check behind (see `prove-the-fix`).

## Scope

- One reported button: audit that handler plus everything it calls (~15 min).
- After changing a shared writer: audit **every caller** of that writer (grep the function name across `*.html` and `*.js`, including `apps.html` output).
- Whole tool before release: build the Step 1 map once, then split pages across subagents.

Not for layout/styling issues or Worker-only API bugs.
