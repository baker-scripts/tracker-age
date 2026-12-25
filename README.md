# tracker-age

Devvit app for r/OpenSignups. It checks the tracker named in each new post against the Jackett and Prowlarr definition history ([tracker-age-index](https://github.com/baker-scripts/tracker-age-index)) and reports young or unknown trackers to the modqueue.

## Behaviour

- Trigger: `onPostSubmit`. Matching order: link URL, domains in the title and body, then a bracketed or leading title token. No fuzzy matching. A link to an unknown domain outranks a known tracker that only the body text names, unlinked.
- Verdicts: first added a year or more ago (nothing happens), under a year (report `Tracker definition first added YYYY-MM-DD (<1 year)`), not found (report `not in Jackett/Prowlarr`), or no tracker named (nothing happens). Not-found needs a domain or a bracketed token.
- The first-added date is a lower bound on tracker age: a tracker may be older than its first add.
- Dry run is the default setting: a mod note only. Live mode reports to the modqueue, sets the mod-only flair if a template ID is set, and adds a mod note. Nothing is removed.
- Menu item "Age check: last 200 posts (dry run)" writes a CSV to the mod-only wiki page `tracker-age-dryrun`.
- Index: fetched from `raw.githubusercontent.com` and cached six hours; falls back to the stale cache, then to the copy committed in `src/core/index.bundled.json` (refresh it with `npm run bundle-index`).

## Develop

```bash
npm ci
npm run type-check
npm test
npm run build
```

Upload and install use the moderator's Reddit login (`devvit login`, `devvit upload`, `devvit install`).
