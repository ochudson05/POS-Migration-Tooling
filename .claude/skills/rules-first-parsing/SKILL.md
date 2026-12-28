---
name: rules-first-parsing
description: Decide how to pull structured rows (menu items, prices, sizes, modifiers, hardware lines, guide steps) out of text, OCR output or spreadsheets - rules and regex first, a confidence score on every row, and AI only for the rows that score low. Use when adding or changing a reader in the Menu Converter, Menu Knowledge, diagram reader, guide import, shelf/AI check or any new import format, when a parser is "nearly right", or when AI cost per job is creeping up.
---

# Rules first, AI for the leftovers

Distilled from ECC `regex-vs-llm-structured-text`, fitted to this repo.

Most menu and template text repeats a pattern ("Flat White  R 4.5 / L 5.5", Redcat rows, POS exports). Rules handle the bulk for free and give the same answer every time. AI is slow, costs money and varies between runs, so it only gets the rows the rules aren't sure about.

```
source (PDF text / OCR / xlsx / .drawio)
  -> clean      strip page numbers, headers, dot leaders, currency noise
  -> rules      regex + src/shared/menu-knowledge.js lookups -> rows
  -> score      every row gets confidence 0..1 + reasons[]
  -> >= 0.9     keep as-is
  -> <  0.9     send ONLY those rows (plus a few lines of nearby source) to the AI step
  -> merge      AI answer replaces the row; record that it was AI-fixed
```

## Rules

- **Decide by format first.** If more than ~90% of lines follow a pattern, write rules. If the source is free-form prose (a chalkboard photo, a wordy web menu), go straight to the AI path. Don't force regex onto prose.
- **Score with reasons, not just a number.** Examples: no price found, two prices but no size words, name under 3 chars, price far from the category median, category guessed from a fallback, size word not in the known list. The reasons show up in the review UI so the user knows why a row is flagged.
- **Send the AI the row and its context, never the whole document.** Ask it to return the corrected row as JSON or `OK`. Go through the existing server route and fallback chain (OCR → cheap model → strong model; see the `ai-fallback-chain` skill), not a new direct call.
- **Same input, same output.** The rules step must be deterministic so `training/regress.py` scores stay comparable.
- **Don't change rows in place.** Build new row objects in the cleaning, scoring and AI steps. Keep the original text on the row (`src` or similar) so review screens can show it.
- **Count it.** Log rules-hit rate, flagged count and AI calls per job. If flags go above ~10% for a format, fix the rules. Don't raise the AI budget.
- **Every new pattern gets a sample.** When a venue's menu breaks the rules, save the smallest piece of text that shows it as a test case before fixing (see `prove-the-fix`).

## Where this already applies here

- Converter: `src/shared/menu-knowledge.js` (learned conventions) + the `src/tools/menu-converter.html` readers; scored by `training/regress.py`.
- AI check / shelf photos: OCR reads, AI only flags differences. Keep it that way.
- Diagram reader: server OCR / `.drawio` + rules first, Claude only as a fallback.
- Guide import (`src/shared/guide-import.js`): SPEC format check before anything else.

## Anti-patterns

- Sending a whole menu to a model because one section is odd.
- A confidence score that never goes below threshold (check that the flagged list is ever non-empty on real files).
- Adding an AI step without a cache key and a per-job cap.
