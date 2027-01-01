# Modulo Texts

A calm, browser-based word processor for scientific writing, for laptops and iPad.

**Status:** milestone 1 of 8. The foundation and an iPad test page exist. There is no editor yet. See [the plan](docs/PLAN.md) and [the research behind it](docs/RESEARCH.md).

## Run it

Needs Node 22 or later.

```bash
npm install
npm run dev
```

The iPad check is at `/check.html`.

## Test it

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run typecheck` | TypeScript, strict |
| `npm run build` then `npm run e2e` | Browser tests (Chromium, WebKit, iPad-sized WebKit, Firefox) |

The browser tests need Playwright's browsers once: `npx playwright install`. GitHub runs everything on each push.

## Deploy to Vercel

1. In Vercel, choose **Add New → Project** and import this GitHub repository.
2. Keep the detected settings (Vite) and press **Deploy**.

Each push then gets its own preview address. No environment variables or server functions are needed.

## How it is organised

| Folder | Contents |
|---|---|
| `src/export/` | PDF export. `typst/` runs the Typst compiler in a worker, which is replaced when it uses too much memory |
| `src/storage/` | The `.modulo` file format: a zip with `document.json` and an `assets/` folder |
| `src/check/` | The iPad test page |
| `src/ui/` | Shared styles |
| `tests/e2e/` | Browser tests |

## Licenses

The bundled fonts are under open licenses, listed in `public/fonts/LICENSES.txt`.
