# Menu Hauler

- Where everything is: [docs/FILE-MAP.md](docs/FILE-MAP.md). How it fits together: [docs/SYSTEM-GUIDE.md](docs/SYSTEM-GUIDE.md).
- Sources are in `src/` and `worker/`. After changing a page or shared file run `python scripts/build_apps.py`; never hand-edit `apps.html`, `public/` or `worker/kg-steps.js`.
- A push to `main` deploys straight to the live site.
- Keep the top folder clean: new tools go in `src/tools/`, scripts in `scripts/`, notes in `docs/`, test pages in `tests/`, venue files and one-off outputs in `exports/`. Update `docs/FILE-MAP.md` when something moves.
