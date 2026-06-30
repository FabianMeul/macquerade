# MACquerade UI Harness (macOS-friendly, no Steam Deck or Docker required)

A standalone Vite + React app that renders the **real, unmodified**
`../src/index.tsx` plugin component, with `@decky/api` and `@decky/ui`
swapped out for local mocks via Vite aliases — so you can iterate on
component logic, state transitions, and rough structure without a Steam
Deck, a Linux box, or Docker.

## Why this exists

- Docker doesn't work for this on Apple Silicon: the Steam Linux client,
  gamescope, and the CEF-based Steam UI are all x86_64-only, and there's no
  GPU passthrough path from macOS into an x86 Linux container regardless.
- `@decky/ui` components don't carry their own CSS. They resolve their real
  class names by introspecting Steam's own webpack runtime at runtime
  inside the Steam client (see `node_modules/@decky/ui/dist/class-mapper.js`
  — it scans Steam's *loaded modules* for matching shapes). Outside Steam,
  those lookups return `undefined` and components render unstyled.

## What this harness actually verifies

✅ Component logic: state transitions, button enable/disable rules, the
   "dirty" detection logic, mode-switching, MAC validation
✅ Data flow: what `listSsids()` / `setSsidMode()` / `generateMac()` return
   and how the UI reacts, including the active-connection "warning" path
✅ Structure: which fields/buttons appear in which mode

❌ NOT real Steam Deck visual styling. Buttons, panels, and dropdowns use a
   hand-built approximation stylesheet (`src/preview.css`), not Steam's
   actual QAM (Quick Access Menu) theme. Spacing, fonts, and exact visual
   treatment will differ on a real Deck.
❌ NOT gamepad/D-pad navigation — this is a mouse/keyboard browser page.
❌ NOT real NetworkManager behavior — `src/mock-api.ts` returns canned fake
   SSIDs with simulated network delay; no real `nmcli` calls happen.

For real visual fidelity, you still need either a physical Steam Deck or a
Linux x86_64 machine running `steam -gamepadui` with Decky Loader installed
manually (see the main README's "Deploying to your Deck" section — the
same manual-install path applies there).

## How it stays in sync with the real plugin

`src/main.tsx` imports `../../src/index` directly — the actual file you
edit when working on the plugin. Nothing in `../src/` is duplicated or
forked. Two things are intercepted purely via `vite.config.ts` aliases,
both scoped narrowly so nothing else in the dependency graph is affected:

| Real import (in `src/**`) | Aliased to | Why |
|---|---|---|
| `./api` / `../api` | `harness/src/mock-api.ts` | Avoids needing Decky's RPC bridge; same exported function signatures and types as the real `src/api.ts`. Matched at any importer depth (`src/index.tsx` uses `./api`, `src/components/*` use `../api`) |
| `@decky/ui` | `harness/src/mock-decky-ui.tsx` | Re-implements just the handful of components the plugin uses (`PanelSection`, `ButtonItem`, `DropdownItem`, `TextField`, `Field`, `Spinner`, `ConfirmModal`, `showModal`, `staticClasses`, `definePlugin`) with real behavior, styled via `preview.css` instead of Steam's runtime-resolved classes |

If `index.tsx` starts using a `@decky/ui` export that isn't in
`mock-decky-ui.tsx` yet, Vite will fail with a clear "no matching export"
error at that import — that's your signal to add the missing piece to the
shim, not a sign something is broken.

## Running it

```bash
cd harness
npm install
npm run dev      # starts Vite dev server, prints a localhost URL
```

Open the printed URL in a browser. Edits to `../src/index.tsx` (or
`../src/api.ts`'s types, if you change the shape) hot-reload automatically.

```bash
npm run build     # typecheck + production build, output to harness/dist/
```

## Editing the mock data

`src/mock-api.ts` seeds three fake SSIDs, including one with a colon in the
name (`Coffee:Shop Free WiFi`) to mirror the real edge case `main.py`
handles. Edit the `fakeSsids` array to test different scenarios — e.g. an
empty list (tests the "no networks" empty state), or all three modes
represented at once.
