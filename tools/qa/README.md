# QA scripts

Browser checks for the client app and the admin panel, run through headless Edge with `playwright-core`
(any folder that has `node_modules/playwright-core` will do; pass it as `<pw dir>`).

Run them against a **local sample-mode server**, never a live account:

```
npm run build
PORT=3098 DATA_DIR=<a scratch data dir> ADMIN_KEY=scratch-admin APOLLO_API_KEY= OPENAI_API_KEY= TREG_API_KEY= SERPAPI_KEY= GOOGLE_MAPS_KEY= PUBLIC_URL=http://127.0.0.1:3098 BASE_PATH= node server/dist/index.js
```

The data dir needs a client with the slug `acme` and at least one saved finder (the one `tools/docshots.mjs` seeds works).

| Script | What it does |
|---|---|
| `fixes.mjs <base> <out dir> <pw dir> <admin key>` | 52 pass/fail checks for the 25 December 2026 fixes: push results, finder confirmations, the wait card, keyboard access, phone and tablet layout, admin, dark theme. Push answers are faked in the browser, so nothing is written anywhere. |
| `checks.mjs local <base> <out dir> <pw dir> <admin key>` | The audit's follow-up measurements: focus rings, filter groups, empty search, the wait card, the push bar and finder row on a phone. |
| `sweep.mjs local <base> <out dir> <pw dir> <admin key>` | The full sweep: 35 screens at 1440, 1280, 768 and 390 px, measuring sideways overflow, landmarks, labels, tap targets, contrast and the tab order. Slow (about half an hour). Writes `report-local.json`. |
| `compare.py <before json> <after json>` | Totals of two sweep reports side by side. |

`sweep.mjs live` and `checks.mjs liveperf` observe the live site without changing it: every request that is not a GET is refused in the browser except the link's own sign-in. They read the access key from `tools/qa/live-key.txt`, which is git-ignored. Delete that file after use and never print the key.
