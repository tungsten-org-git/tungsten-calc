---
title: Tungsten Calculator
emoji: 🧮
colorFrom: blue
colorTo: indigo
sdk: static
license: mit
app_file: index.html
pinned: false
short_description: Graphing, statistics, 3D and 13 converters
---

# Tungsten Calculator

A fast, browser-only calculator with six modes: **Standard, Scientific, Graphing, Programmer, Date and Converter**. Converter includes 13 tools (length, mass, temperature, data, time, fiat, crypto, stocks and more) with cached offline prices.

**Zero runtime CDN dependencies.** No external scripts, styles or fonts load at runtime. Live currency, crypto and stock prices are optional data fetches; cached prices keep the converter working offline. One anonymous page-open count goes to our suite counter (no cookies, no IDs).

- **Live (Version A, PWA):** https://tungsten-org-tungsten-calc.static.hf.space/
- **Suite site (same app):** https://tungsten-suite.tungsten-org.workers.dev/calc/
- **Lite mode:** https://tungsten-org-tungsten-calc.static.hf.space/?mode=lite — compact single-pane calculator, no separate app.
- **Single-file offline build (Version B):** [`version-b/index.html`](version-b/index.html) — open from `file://`, no network needed.

## Features

- No backend, no account and no API key.
- Zero runtime CDN dependencies: all code ships with the app.
- 32 significant digits with decimal.js.
- Dark and light themes, keyboard and numpad support.
- Compact "Keep on Top" view and new-window support.
- Desmos-style graphing: implicit, parametric and polar curves, inequalities, restrictions, piecewise functions, key points, intersections, labels, line styles, RGB/HSV colours, Zoom Fit and Zoom Square.
- Tables, two-way tables, regressions, statistics, histograms, dot plots, box plots and probability distributions.
- 3D surfaces, curves, points and vectors.
- Complex mode, auto sliders, draggable points, `->` actions with a ticker, Web Audio curve sonification, ARIA labels and high contrast.
- Offline PWA with a service worker, plus a "Download Offline HTML" button that saves the complete single-file app.

Yahoo stock data is unofficial and may be delayed or unavailable.

## Backup contract

Settings → Backup & reset exports one JSON file shared by every Tungsten app:

```json
{ "app": "tungsten-calc", "version": 1, "state": { "calc.theme": "\"dark\"", "...": "..." } }
```

Import restores all `calc.*` local keys; Reset erases them and reloads.

## Run locally

```bash
# Version A (PWA) — any static server
cd version-a && python3 -m http.server 8080

# Version B — no server needed
open version-b/index.html
```

## Build Version B

```bash
node scripts/build-single.mjs
```

The shared build script bundles `version-a/js/app.js` with esbuild, inlines all CSS, and writes `version-b/index.html`. Set `ESBUILD_BIN` to use a local esbuild binary; otherwise it runs `npx esbuild@0.25.10`.

## Structure

```
version-a/          PWA source of truth
  index.html
  css/              tokens, base, shell, components, styles
  js/               app modules (shell.js and backup.js are shared)
  vendor/           decimal.mjs
  icons/            favicon and app icon
  manifest.json
  sw.js
version-b/          generated single-file build
scripts/            build-single.mjs
build.config.json
```

## Design

Part of the Tungsten suite. Shared design tokens, 48px top bar, offline status pill, theme toggle and backup contract come from [`tungsten-shell`](https://huggingface.co/spaces/tungsten-org/tungsten-shell).

Built by **Tungsten Fern** — X: [@TungstenFern](https://x.com/TungstenFern) — contact: **contact.enforced387@passinbox.com**

MIT License.
