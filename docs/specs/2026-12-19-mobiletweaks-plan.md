# Weyland-MobileTweaks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A SillyTavern extension that makes Weyland Tavern comfortable on phones and tablets: per-device text size replacing Font Scale, keyboard-aware scrolling, and the functional parts of Moonlit Echoes (centered top bar, phone input layout, hidden scrollbars, menus that fit the screen, no menu animations, no number spinners).

**Architecture:** Pure logic in `lib/` (settings, device classification, text-size storage, scroll and keyboard math), unit-tested in Node. Browser-only runtime modules in `lib/runtime/` (viewport tracker, chat keeper, caret keeper, page-slide guard) and DOM builders in `lib/ui/`, verified live with Playwright. `index.js` is thin glue. All CSS lives in `style.css`, every rule scoped under a per-feature body class so a disabled feature leaves nothing behind. No DOM element is ever moved.

**Tech Stack:** Plain ES modules, no build step, no dependencies; `node --test`; Playwright 1.61.1 (`/home/adener/.npm/_npx/e41f203b7505f1fb/node_modules/playwright`) with WebKit, Chromium and Firefox.

**Spec:** `docs/specs/2026-12-19-mobiletweaks-design.md` (same repo). Read it before any task. Sections 5.2 and 5.3 carry live-verified findings (body-scoped text size; the edit-jump diagnosis) that this plan builds on.

## Global Constraints

- Repo root: `SillyTavern/data/default-user/extensions/Weyland-MobileTweaks/` (own git repo, branch `main`). Run `git rev-parse --show-toplevel` before every commit; it must print that folder. Never commit in the parent WeylandTavern repo.
- SillyTavern core 1.13.3. Never edit core, Streamlined UI, Weyland UI Switch, quick-reply / quick-reply-ext, Weyland-Formatter, WeyPhone, Weyland-LTM, Moonlit, or any tracked `default-user` content.
- Never move, re-parent or remove a core DOM element. Reorder only with CSS (`order`, grid areas). Hiding the Font Scale block with a class is allowed (Task 5).
- No hardcoded install path: no `third-party/` string anywhere. Core modules are imported only by absolute URL (`/scripts/power-user.js` etc.) and only from `index.js`. Everything under `lib/` must import in Node with no browser globals at import time (runtime modules receive `window`/`document` as arguments).
- `MODULE_NAME = 'Weyland-MobileTweaks'` (= manifest `display_name`, `extension_settings` key, log prefix `[Weyland-MobileTweaks]`). DOM id/class/CSS-variable prefix `wtm-`. localStorage key prefix `wtm:`.
- `manifest.json`: `display_name: "Weyland-MobileTweaks"`, `author: "Weyland University"`, `version: "1.0.0"`, `auto_update: false`, `js: "index.js"`, `css: "style.css"`, `loading_order: 1001` (after Streamlined UI 999 and UI Switch 1000, so their DOM changes exist when we look up elements; our CSS does not depend on order), `minimum_client_version: "1.13.3"`, `homePage: "https://github.com/aerosplat-dev/Weyland-MobileTweaks"`, `requires: []`, `optional: []`.
- Narrow-screen rules use `@media screen and (max-width: 1000px)` (core's breakpoint), nothing else.
- Never touch `context.chat`, `chat_metadata`, or `power_user.font_scale`. No `innerHTML`/`outerHTML`/`insertAdjacentHTML` (build DOM with `createElement`/`textContent`). No `position: fixed`.
- Every runtime module returns `{ destroy() }` that removes every listener, observer, inline property and class it added.
- User-facing copy: no em dashes.
- Tests: always bounded: `timeout 120 node --max-old-space-size=512 --test` from the repo root.
- **Live Playwright steps are run by the controller session, never by a subagent** (credentials stay out of subagent briefs). Credentials come from env vars `WT_URL`, `WT_USER`, `WT_PASS`; never write them into a file. LAN URL currently `https://192.168.7.201:8000` (check `hostname -I`). Every live run backs up `../../settings.json` first and diffs it afterwards; restore from the backup if it changed and the operator did not change it.
- Commit identity is set in the repo config. End every commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Pinch zoom read as a keyboard.** iOS ignores `user-scalable=no`; a pinch shrinks `visualViewport` too. Nothing keyboard-related may activate while `visualViewport.scale` is not 1. → Task 4 test `keyboardState ignores pinch zoom`.
2. **localStorage throws or holds junk** (`'abc'`, `'500'`, `'14.5'`, private mode throwing on access). Must fall back to the device default and never break init. → Task 5 tests `parseStoredSize rejects junk` and `readTextSize survives a throwing storage`.
3. **A feature switched off at runtime leaves something behind** (inline `--mainFontSize`, `--wtm-*` vars, body classes, observers). → Task 1 test `featureClasses maps exactly the enabled features`; live residue check in Tasks 4 to 8 and Task 9.
4. **Streaming with the keyboard open while at the bottom.** The chat keeper must follow new content, not pin the old bottom message. → Task 6 test `anchorScrollTop keeps the bottom when content grows`, plus the live streaming-model check in Task 6.
5. **UI Switch reload into the other layout.** Every feature must re-apply after the page reloads into Streamlined or full UI. → Task 9 live matrix runs every check in both layouts.

---

## File Structure

| File | Responsibility |
|---|---|
| `manifest.json`, `package.json` | Manifest (values above); `{"name":"weyland-mobiletweaks","version":"1.0.0","private":true,"type":"module","scripts":{"test":"node --max-old-space-size=512 --test"}}` |
| `index.js` | Glue: settings, body classes, device class, mounting UI, starting and stopping runtime modules |
| `style.css` | All CSS, scoped by feature body classes |
| `lib/settings.js` | `MODULE_NAME`, `FEATURES`, `defaultSettings`, `getSettings`, `featureClasses` |
| `lib/device.js` | `classifyDevice` |
| `lib/textSize.js` | Text-size limits, defaults, storage read/write |
| `lib/keyboard.js` | `keyboardState` |
| `lib/scrollMath.js` | `captureAnchor`, `anchorScrollTop`, `holdScrollTop`, `revealDelta` |
| `lib/runtime/viewport.js` | Visual-viewport and input-area tracking, CSS vars, keyboard events |
| `lib/runtime/chatKeeper.js` | `#chat` anchor restore and edit hold |
| `lib/runtime/caretKeeper.js` | Keep the caret line above the keyboard in any field |
| `lib/runtime/pageSlide.js` | iOS-style page-slide guard |
| `lib/ui/settingsPanel.js` | Inline drawer in `#extensions_settings2` |
| `lib/ui/textSizeControl.js` | Replacement for the Font Scale block |
| `test/*.test.js` | Unit tests for `lib/*.js`, plus `imports.test.js` and `invariants.test.js` |
| `test/live/harness.mjs` | Playwright login, device profiles, Moonlit switch, settings backup/diff |
| `test/live/check.mjs` | Live scenarios, `node test/live/check.mjs <engine> <scenario> [--streamlined|--full]` |
| `README.md` | User-facing only: what it does, the switches, the text-size control |

---

### Task 1: Scaffold, settings, device class, settings drawer, live harness

**Files:**
- Create: `manifest.json`, `package.json`, `index.js`, `style.css` (empty sections with one comment heading per feature), `lib/settings.js`, `lib/device.js`, `lib/ui/settingsPanel.js`, `test/settings.test.js`, `test/device.test.js`, `test/imports.test.js`, `test/invariants.test.js`, `test/live/harness.mjs`, `test/live/check.mjs`

**Interfaces:**
- Produces:
  - `MODULE_NAME: string`
  - `FEATURES: Array<{ key: string, bodyClass: string, label: string }>`, in this order and with these exact values: `textSize`/`wtm-textsize`/`Text size per device`, `keyboard`/`wtm-keyboard`/`Keyboard and scroll fixes`, `topBar`/`wtm-topbar`/`Centered top bar`, `inputLayout`/`wtm-input`/`Phone input layout`, `hideScrollbars`/`wtm-noscrollbars`/`Hide scrollbars on narrow screens`, `menuFit`/`wtm-menufit`/`Menus fit the screen`, `noMenuAnimations`/`wtm-noanim`/`No menu animations`, `hideNumberArrows`/`wtm-nospin`/`Hide arrows in number fields`.
  - `defaultSettings: { features: Record<featureKey, boolean> }`, every feature `true`.
  - `getSettings(extensionSettings: object) → object` returns `extensionSettings[MODULE_NAME]`, creating it with `structuredClone(defaultSettings)` and back-filling missing feature keys in place.
  - `featureClasses(settings) → string[]` body classes of enabled features, in `FEATURES` order.
  - `classifyDevice({ coarsePointer: boolean, screenWidth: number, screenHeight: number }) → 'phone'|'tablet'|'desktop'`; `TABLET_MIN_SHORT_SIDE = 600`.
  - `mountSettingsPanel({ doc, settings, onToggle(key, enabled) }) → HTMLElement` builds an inline drawer (core classes `inline-drawer`, `inline-drawer-toggle`, `inline-drawer-header`, `inline-drawer-icon fa-solid fa-circle-chevron-down down`, `inline-drawer-content`) titled `Weyland-MobileTweaks`, one `checkbox_label` row per feature (`id="wtm-feature-<key>"`), appended to `#extensions_settings2`. Leave an empty `<div id="wtm-panel-extra">` at the end for later tasks.
  - `index.js` exports nothing; it adds `wtm-device-<type>` and the `featureClasses` to `document.body`, re-classifies on `screen.orientation` `change` and `resize`, and on toggle saves with `saveSettingsDebounced()` and updates classes immediately. It keeps a registry `const features = { [key]: { start(), stop() } }` that later tasks fill; toggling calls `start`/`stop`.
  - `harness.mjs` exports `PROFILES` (`phone-portrait` 390x844, `phone-landscape` 844x390, `tablet-portrait` 820x1180, `tablet-landscape` 1180x820, `desktop` 1440x900; touch profiles use `hasTouch: true`, `isMobile: true` except on Firefox, a mobile user agent: iOS Safari UA on WebKit, Android Chrome UA otherwise; set `screen` to the viewport size; desktop has no touch and a desktop UA), `openSession(engine, profile, { moonlit, streamlined })` → `{ browser, page }` (logs in via `GET /csrf-token` + `POST /api/users/login`; Moonlit off means `page.route(/MoonlitEchoesTheme/, r => r.abort())`; `streamlined` true or false is forced by rewriting `extension_settings.disabledExtensions` in the `POST /api/settings/get` response via `page.route` (add or remove `streamlined-ui`); core may save that rewritten list back, which the settings backup and restore below undoes), `backupSettings()` and `diffSettings()` (JSON-level diff against the backup in `.scratch/`, which is git-excluded).
  - On Firefox, if `screen.width/height` do not follow the profile, the harness overrides `Screen.prototype` `width`/`height` getters with `addInitScript`.

- [ ] **Step 1: Write the failing tests**

`test/settings.test.js`: `getSettings creates defaults` (empty object → all eight features `true`, and the stored object is not `defaultSettings` itself); `getSettings back-fills a missing feature` (stored `{ features: { topBar: false } }` → `topBar` stays `false`, the other seven become `true`); `featureClasses maps exactly the enabled features` (`topBar` and `menuFit` off → the six other classes in `FEATURES` order, neither `wtm-topbar` nor `wtm-menufit`).
`test/device.test.js`: `classifyDevice` cases: `{true, 390, 844}` → `phone`; `{true, 844, 390}` → `phone` (rotation keeps type); `{true, 820, 1180}` → `tablet`; `{true, 599, 900}` → `phone`; `{true, 600, 900}` → `tablet`; `{false, 1440, 900}` → `desktop`; `{false, 390, 844}` → `desktop`.
`test/imports.test.js`: every file under `lib/` except `lib/runtime/` and `lib/ui/` imports in Node without throwing.
`test/invariants.test.js`: across all `.js` files outside `test/`: no `third-party/`, no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, no `position: fixed` in `style.css`, no `font_scale` assignment, no `context.chat` / `chat_metadata`; core URL imports (`from '/`) appear only in `index.js`.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `timeout 120 node --max-old-space-size=512 --test`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement** `manifest.json`, `package.json`, `lib/settings.js`, `lib/device.js`, `lib/ui/settingsPanel.js`, `index.js` (device type from `matchMedia('(pointer: coarse)').matches`, `screen.width`, `screen.height`), `test/live/harness.mjs`, and a `check.mjs` with scenario `boot` that prints body classes, whether `#wtm-feature-topBar` exists, and toggles it off and on, printing the classes after each.

- [ ] **Step 4: Run the unit tests and confirm they pass**

Run: `timeout 120 node --max-old-space-size=512 --test`
Expected: all PASS.

- [ ] **Step 5: Commit** `git add -A && git commit -m "Scaffold extension: settings, device class, settings drawer, live harness"`

- [ ] **Step 6 (controller): Live check.** For each engine in `webkit chromium firefox`, profiles `phone-portrait` and `desktop`, both `--streamlined` and not: `node test/live/check.mjs <engine> boot ...`. Expected: `wtm-device-phone` or `wtm-device-desktop` as appropriate, all eight feature classes, the drawer present, toggling removes and restores `wtm-topbar`. Record per engine what it reports for `(pointer: coarse)`, `screen.width/height` and `maxTouchPoints`. Settings diff empty except the toggle's own save (restore if needed).

---

### Task 2: Centered top bar and carry-overs (a), (c), (f)

**Files:** Modify `style.css`; extend `test/live/check.mjs` (scenario `layout-top`).

**Interfaces:** Consumes the body classes from Task 1. CSS only.

- [ ] **Step 1: Implement in `style.css`:**
  - `body.wtm-topbar` (all widths): `#top-settings-holder { width: auto; justify-content: center; gap: <G> }`; `.drawer` and Streamlined UI's top-bar items `#option_close_chat.home_button`, `#external_import_button`, `#wt-char-menu-btn` get `width: auto; flex: 0 0 auto`. Pick `G` so the icons sit roughly as in Moonlit (start at `12px` desktop, `6px` at max-width 1000px).
  - `body.wtm-noscrollbars` at max-width 1000px: `* { scrollbar-width: none }`, `*::-webkit-scrollbar { display: none }`.
  - `body.wtm-noanim`: `.drawer-content, .fillLeft, .fillRight { transition: none }`.
  - `body.wtm-nospin`: hide `input[type=number]::-webkit-inner-spin-button, ::-webkit-outer-spin-button` (`-webkit-appearance: none; margin: 0`), `input[type=number] { appearance: textfield; -moz-appearance: textfield }`.

- [ ] **Step 2: Unit tests still pass** (`timeout 120 node --max-old-space-size=512 --test`).

- [ ] **Step 3: Commit** `git commit -am "Centered top bar, hidden scrollbars, no menu animations, no number arrows"`

- [ ] **Step 4 (controller): Live check `layout-top`** on all three engines, `phone-portrait`, `tablet-landscape`, `desktop`, Streamlined on and off, Moonlit off. Assert: the gap between consecutive visible top-bar items is equal (within 1px) and the group is centered (left and right margins within 2px); Home and character-menu buttons in the same row in Streamlined; computed `transition-duration` of `.drawer-content` is `0s`; a number input's computed `appearance` is `textfield`; at phone width `#chat`'s computed `scrollbar-width` is `none` (where supported). With each feature toggled off, the corresponding computed value returns to core's. Save one screenshot per engine and layout to `.scratch/` and look at them.

---

### Task 3: Phone input layout and QuickReplies bar

**Files:** Modify `style.css`; extend `check.mjs` (scenario `layout-input`).

**Interfaces:** CSS only.

- [ ] **Step 1: Implement in `style.css`, under `body.wtm-input` at max-width 1000px:**
  - `#send_form { display: flex; flex-direction: column }`; `#file_form { order: 1 }`, `#nonQRFormItems { order: 2 }`, `#qr--bar { order: 3 }`.
  - `#nonQRFormItems { display: grid; grid-template-columns: 1fr 1fr; grid-template-areas: "textarea textarea" "left right"; gap: 0 }`; `#send_textarea { grid-area: textarea; width: 100%; box-sizing: border-box }`; `#leftSendForm { grid-area: left; justify-content: flex-start }`; `#rightSendForm { grid-area: right; justify-content: flex-end }`; both `display: flex; align-items: center`.
  - Bottom-row icons: `font-size: 16px` glyphs, `#leftSendForm > div { width: var(--bottomFormBlockSize) }`.
  - QuickReplies one row: only under `body.streamlined-ui.wtm-input` (full layout already forces one row via quick-reply-ext; do not override it): `#qr--bar { max-height: <one row>; overflow-y: auto }` where one row is the rendered height of one `.qr--button` row plus its margins (measure it live; Moonlit used `38px`).

- [ ] **Step 2: Unit tests still pass.**

- [ ] **Step 3: Commit** `git commit -am "Phone input layout with QuickReplies bar below the input"`

- [ ] **Step 4 (controller): Live check `layout-input`** on all three engines, `phone-portrait`, `phone-landscape`, `tablet-portrait` (all at or under 1000px), and `tablet-landscape` (over 1000px: layout must be core's), Streamlined on and off. Assert: `#send_textarea` spans the full width of `#nonQRFormItems` (within 2px); `#leftSendForm` and `#rightSendForm` are both below it, left- and right-aligned; `#qr--bar`'s top is below `#nonQRFormItems`'s bottom; in Streamlined the bar is one row tall; in full UI quick-reply-ext's `flex-wrap: nowrap` is still the computed value. `#send_but` is visible and clickable (`elementFromPoint` at its center is the button); do not actually send. Screenshots to `.scratch/`.

---

### Task 4: Viewport tracker, keyboard state, menus fit the screen (b)

**Files:**
- Create: `lib/keyboard.js`, `lib/runtime/viewport.js`, `test/keyboard.test.js`
- Modify: `index.js`, `style.css`, `check.mjs` (scenario `menu-fit`)

**Interfaces:**
- Produces:
  - `KEYBOARD_MIN_PX = 120`
  - `keyboardState({ baselineHeight, layoutHeight, visualHeight, scale }) → { open: boolean, kind: 'overlay'|'resize'|null }`. `overlay` = layout kept its height but the visual viewport shrank by at least `KEYBOARD_MIN_PX` (iOS); `resize` = the layout itself shrank by at least `KEYBOARD_MIN_PX` from the baseline (Android). If `Math.abs(scale - 1) > 0.01`, always `{ open: false, kind: null }`.
  - `createViewportTracker({ win, doc }) → { state(): { open, kind, visualHeight, visualTop, layoutHeight }, onChange(fn): unsubscribe, destroy() }`. Baseline = the largest `innerHeight` seen for the current orientation, reset on `screen.orientation` change. It writes `--wtm-vvh` and `--wtm-vvtop` (px) on `document.documentElement`, toggles `wtm-kb-open` on `document.body`, and writes `--wtm-formHeight` from a `ResizeObserver` on `#form_sheld`. Listens to `visualViewport` `resize` and `scroll` and `window` `resize`. `destroy()` removes all of it.
  - `index.js` creates one tracker when either `keyboard` or `menuFit` is enabled and destroys it when both are off; later tasks get it from a module-level `getTracker()`.

- [ ] **Step 1: Write failing tests** `test/keyboard.test.js`: `overlay when visual shrinks and layout does not` (`{844, 844, 500, 1}` → `{open:true, kind:'overlay'}`); `resize when layout shrinks` (`{844, 480, 480, 1}` → `{open:true, kind:'resize'}`); `closed under the threshold` (`{844, 844, 760, 1}` → closed); `keyboardState ignores pinch zoom` (`{844, 844, 400, 2}` → `{open:false, kind:null}`); `browser toolbar change is not a keyboard` (`{844, 790, 790, 1}` → closed).

- [ ] **Step 2: Run, confirm failure.**

- [ ] **Step 3: Implement** `lib/keyboard.js`, `lib/runtime/viewport.js`, wire in `index.js`, and in `style.css` under `body.wtm-menufit:not(.movingUI)`:
  - `.fillLeft, .fillRight, #left-nav-panel, #right-nav-panel { height: calc(100dvh - var(--topBarBlockSize)); min-height: same; max-height: same }`.
  - `.drawer-content { max-height: calc(var(--wtm-vvh, 100dvh) - var(--topBarBlockSize) - var(--wtm-formHeight, 0px)) }` at all widths.

- [ ] **Step 4: Run tests, confirm pass.**

- [ ] **Step 5: Commit** `git commit -am "Viewport tracker, keyboard state, menus fit the screen"`

- [ ] **Step 6 (controller): Live check `menu-fit`** on all three engines, `phone-portrait` and `tablet-landscape`, Streamlined on and off: open the persona drawer and the AI settings side panel. Assert: `.drawer-content`'s bottom edge is at or above `#form_sheld`'s top edge (within 2px); side panel height equals viewport height minus top bar. Shrink the viewport to 480px tall (Android model): `wtm-kb-open` set, `--wtm-vvh` updated, the drawer still ends above the input. Toggle `menuFit` and `keyboard` off: no `--wtm-*` inline properties on `<html>`, no `wtm-kb-open`.

---

### Task 5: Text size per device

**Files:**
- Create: `lib/textSize.js`, `lib/ui/textSizeControl.js`, `test/textSize.test.js`
- Modify: `index.js`, `style.css`, `check.mjs` (scenario `text-size`)

**Interfaces:**
- Produces:
  - `TEXT_SIZE_MIN = 10`, `TEXT_SIZE_MAX = 24`, `DEFAULT_TEXT_SIZE = { desktop: 15, tablet: 14, phone: 15 }`, `STORAGE_KEY = 'wtm:textSize'`.
  - `parseStoredSize(raw: string|null) → number|null`: an integer string within the limits → that number; anything else → `null`.
  - `readTextSize(storage, device) → number`: stored value or the device default; any exception from `storage` → the default.
  - `writeTextSize(storage, px) → number`: rounds and clamps to the limits, stores, returns the stored value; storage exceptions are caught (value still returned).
  - `clearTextSize(storage) → void` (exceptions caught).
  - `mountTextSizeControl({ doc, deviceLabel, value, min, max, onChange(px), onReset(), moonlitActive }) → { setValue(px), setMoonlitActive(bool), destroy() }`. Finds the Font Scale block as `doc.getElementById('font_scale')?.closest('.flex-container')`, adds class `wtm-hidden` to it (CSS: `display: none !important`), and inserts the control right after it: label `Text size (this device)`, a range input `#wtm-text-size` and number input `#wtm-text-size-counter` (core classes `neo-range-slider` / `neo-range-input`), a `Reset to default` link `#wtm-text-size-reset`, a small line `Detected: Phone` / `Tablet` / `Desktop`, and, when `moonlitActive`, the line `Moonlit Echoes is on, so message text will not follow this size until it is turned off.` `destroy()` removes the control and the `wtm-hidden` class.
  - In `index.js`, feature `textSize`: `start()` applies `document.body.style.setProperty('--mainFontSize', `${px}px`, 'important')` and mounts the control; `stop()` removes the property and destroys the control. `moonlitActive` = `document.documentElement.style.getPropertyValue('--messageTextFontSize') !== ''`, re-checked when the control is mounted and on `settings_updated`.
  - In `style.css` under `body.wtm-textsize`: `html { -webkit-text-size-adjust: 100%; text-size-adjust: 100% }` (use `:root:has(body.wtm-textsize)` or set it from JS on `<html>` if `:has` is unsuitable; either way it is removed when the feature is off).

- [ ] **Step 1: Write failing tests** `test/textSize.test.js`: `parseStoredSize rejects junk` (`'abc'`, `'500'`, `'14.5'`, `''`, `null`, `'9'`, `'25'` → `null`; `'10'` → 10; `'24'` → 24); `readTextSize falls back to the device default` (empty storage: phone 15, tablet 14, desktop 15); `readTextSize survives a throwing storage` (a storage whose `getItem` throws → default); `writeTextSize rounds and clamps` (`13.6` → 14, `3` → 10, `99` → 24, stored as strings); `writeTextSize survives a throwing storage` (returns the value, does not throw).

- [ ] **Step 2: Run, confirm failure.**

- [ ] **Step 3: Implement** the three pieces above.

- [ ] **Step 4: Run tests, confirm pass.**

- [ ] **Step 5: Commit** `git commit -am "Per-device text size replacing Font Scale"`

- [ ] **Step 6 (controller): Live check `text-size`** on all three engines, `phone-portrait`, `tablet-portrait`, `desktop`, Streamlined on and off, Moonlit off: the Font Scale block is hidden and the control shows the device default and the right `Detected:` line; set 12: `body` font-size 12px, `.mes_text` 10.8px, `#send_textarea` 12px, `.drawer-icon` 30px, `#top-bar` height 34.5px, `#send_but` 28.5px; reload: still 12 (localStorage); Reset: back to the default; computed `text-size-adjust` (or `-webkit-text-size-adjust`) is `100%`; `power_user.font_scale` unchanged and settings diff free of `font_scale`. Then with Moonlit on: the Moonlit note is shown. Toggle the feature off: Font Scale block visible again, no inline `--mainFontSize` on body.

---

### Task 6: Chat keeper (anchor restore and edit hold)

**Files:**
- Create: `lib/scrollMath.js`, `lib/runtime/chatKeeper.js`, `test/scrollMath.test.js`
- Modify: `index.js`, `check.mjs` (scenarios `edit-hold`, `anchor`, `streaming`)

**Interfaces:**
- Consumes: `getTracker()` from Task 4.
- Produces:
  - `AT_BOTTOM_EPS = 2`
  - `captureAnchor({ scrollTop, clientHeight, scrollHeight, items: Array<{ id: string, top: number }> }) → { atBottom: true } | { atBottom: false, id: string, offset: number }`. `items` are message tops in content coordinates, ascending. At bottom when `scrollHeight - scrollTop - clientHeight <= AT_BOTTOM_EPS`. Otherwise pick the last item with `top < scrollTop + clientHeight`; `offset = scrollTop + clientHeight - item.top`.
  - `anchorScrollTop(anchor, { clientHeight, scrollHeight, topOf(id) → number|null }) → number|null`: at bottom → `scrollHeight - clientHeight`; else `topOf(id) + offset - clientHeight`, clamped to `[0, scrollHeight - clientHeight]`; `null` if `topOf` returns `null`.
  - `holdScrollTop({ itemTop, screenOffset, clientHeight, scrollHeight }) → number`: `itemTop - screenOffset`, clamped to `[0, scrollHeight - clientHeight]`.
  - `HOLD_MS = 1500`
  - `createChatKeeper({ win, doc, chat, tracker }) → { isHolding(): boolean, destroy() }`:
    - Anchor: refresh the anchor on `#chat` `scroll` (passive) except while holding. A `ResizeObserver` on `#chat` (created after core's, so it runs after core's callback) sets `chat.scrollTop = anchorScrollTop(...)` when the size changed and not holding. Message tops come from `.mes[mesid]` elements' `offsetTop`; ids are `mesid` values.
    - Edit hold: a capture-phase `click` listener on `doc` for `.mes_edit` records the message's `mesid` and `screenOffset = mes.offsetTop - chat.scrollTop` before core's handler runs. Holding starts; for `HOLD_MS`, re-apply `holdScrollTop(...)` on every `#chat` `scroll` event, `#chat` resize and tracker change (re-reading `itemTop` each time). The hold ends early on `touchstart`, `wheel` or `keydown`/`input` inside `#chat` from the user, or `pointerdown` anywhere. When it ends, refresh the anchor.
  - `index.js` feature `keyboard`: `start()` creates the chat keeper (once `#chat` exists); `stop()` destroys it.

- [ ] **Step 1: Write failing tests** `test/scrollMath.test.js`: `captureAnchor at bottom` (`{scrollTop: 900, clientHeight: 100, scrollHeight: 1001}` → `{atBottom:true}`); `captureAnchor picks the message at the bottom edge` (items `{id:'0',top:0}`, `{id:'1',top:300}`, `{id:'2',top:600}`, `{id:'3',top:900}`, `scrollTop 400, clientHeight 300, scrollHeight 1200` → `{atBottom:false, id:'2', offset:100}`); `anchorScrollTop restores the same bottom-edge message after a shrink` (anchor `{atBottom:false, id:'2', offset:100}`, `clientHeight 150, scrollHeight 1200`, `topOf('2') = 600` → `550`); `anchorScrollTop keeps the bottom when content grows` (`{atBottom:true}`, `scrollHeight` 1500, `clientHeight` 100 → 1400); `anchorScrollTop clamps` (result below 0 → 0; above max → max); `anchorScrollTop returns null for a removed message`; `holdScrollTop keeps the item at its screen offset` (`itemTop 2000, screenOffset 120, clientHeight 400, scrollHeight 5000` → 1880); `holdScrollTop clamps` (near the top → 0).

- [ ] **Step 2: Run, confirm failure.**

- [ ] **Step 3: Implement** `lib/scrollMath.js` and `lib/runtime/chatKeeper.js`, wire in `index.js`.

- [ ] **Step 4: Run tests, confirm pass.**

- [ ] **Step 5: Commit** `git commit -am "Chat keeper: anchor restore and edit hold"`

- [ ] **Step 6 (controller): Live checks**, all three engines, `phone-portrait`, Streamlined on and off, Moonlit off. Reuse the method from `.scratch/diagnose.mjs` (open a chat with more than 12 messages via `selectCharacterById`; never save an edit; cancel with `.mes_edit_cancel`).
  - `edit-hold`: pick the tallest of the last 12 messages, scroll so its top is 100px below the chat's top, click its `.mes_edit` (a real click, so the capture listener sees it), then shrink the viewport to 480px. Expected: the message's top stays 100px (within 4px) below the chat's top after focus and after the resize on all engines. Feature off: Chromium and WebKit reproduce the jump (the edit box top leaves the view), which proves the check can fail.
  - `anchor`: scroll to the middle, record the message at the bottom edge, shrink to 480px. Expected: the same message at the bottom edge on all engines, Firefox included (core does not compensate there).
  - `streaming`: at the bottom with the viewport at 480px, append a tall element inside the last `.mes_text` (models streamed text; remove it afterwards). Expected: the view follows to the new bottom and core's auto-scroll is not reverted.

---

### Task 7: Caret keeper

**Files:**
- Create: `lib/runtime/caretKeeper.js`
- Modify: `lib/scrollMath.js`, `test/scrollMath.test.js`, `index.js`, `check.mjs` (scenario `caret`)

**Interfaces:**
- Consumes: `getTracker()`, `chatKeeper.isHolding()`.
- Produces:
  - `REVEAL_MARGIN_PX = 24`
  - `revealDelta({ top, bottom, viewTop, viewBottom, margin }) → number`: `0` if `top >= viewTop + margin && bottom <= viewBottom - margin`; positive (`bottom - (viewBottom - margin)`) to scroll content up when the target is below; negative (`top - (viewTop + margin)`) when above; if the target is taller than the view, align its bottom.
  - `createCaretKeeper({ win, doc, tracker, isHolding }) → { destroy() }`. Visible area = `tracker.state().visualTop` to `visualTop + visualHeight`, in the same coordinates as `getBoundingClientRect`. Target = the caret line: for `textarea` measure the caret with a mirror element (copy font, padding, width and wrapping; text up to `selectionEnd`; a marker span gives the line's top and bottom); for `input` and `contenteditable` use the element's rect. Scroll the nearest ancestor with `overflow-y` `auto`/`scroll` and `scrollHeight > clientHeight` by `revealDelta` (`scrollTop += delta`); nothing if the delta is `0`.
  - When it runs: on `focusin` and on a tracker change to `open`, for fields outside `#chat`; on `input` for every field, including `#chat` edit boxes and `#send_textarea`. Never while `isHolding()` is true. Only while `tracker.state().open`.
  - `index.js` feature `keyboard` starts and stops it with the chat keeper.

- [ ] **Step 1: Write failing tests** (append to `test/scrollMath.test.js`): `revealDelta is 0 when visible`; `revealDelta scrolls up for a target under the keyboard` (`top 700, bottom 724, viewTop 0, viewBottom 480, margin 24` → 268); `revealDelta scrolls down for a target above` (`top -50, bottom -26, viewTop 0, viewBottom 480, margin 24` → -74); `revealDelta aligns the bottom of a tall target` (`top 0, bottom 900, viewTop 0, viewBottom 480, margin 24` → 444).

- [ ] **Step 2: Run, confirm failure.**

- [ ] **Step 3: Implement** `revealDelta` and `lib/runtime/caretKeeper.js`, wire in `index.js`.

- [ ] **Step 4: Run tests, confirm pass.**

- [ ] **Step 5: Commit** `git commit -am "Caret keeper: keep the typing line above the keyboard"`

- [ ] **Step 6 (controller): Live check `caret`**, all three engines, `phone-portrait`, Streamlined on and off: open persona management, focus the persona description textarea, put the caret on its last line, shrink the viewport to 480px. Expected: the caret line's bottom is at least 24px above the visual viewport's bottom (within 4px). Type a newline: still visible. Focus a field that is already visible: no scroll happens (`scrollTop` unchanged). In a `#chat` edit box during the hold: no scroll until the user types.

---

### Task 8: Page-slide guard (iOS model)

**Files:**
- Create: `lib/runtime/pageSlide.js`
- Modify: `index.js`, `style.css`, `check.mjs` (scenario `ios-slide`)

**Interfaces:**
- Consumes: `getTracker()`.
- Produces:
  - `OWN_UI_SELECTOR = '#sheld, #top-settings-holder, #left-nav-panel, #right-nav-panel, .drawer-content, .popup, dialog, #movingDivs'`.
  - `createPageSlideGuard({ win, doc, tracker }) → { destroy() }`: active while `tracker.state().kind === 'overlay'` and `doc.activeElement?.closest(OWN_UI_SELECTOR)` is truthy and the active element is not inside any WeyPhone or other extension portal (anything outside `<body>`, or matching `[id^="wp-"]`, counts as foreign). While active: body class `wtm-kb-overlay`, and on `visualViewport` `scroll` and `window` `scroll` call `win.scrollTo(0, 0)`. Inactive otherwise: class removed, listeners idle.
  - `style.css`, `body.wtm-kb-overlay`: `body { height: var(--wtm-vvh) !important }`, `#sheld { height: calc(var(--wtm-vvh) - var(--topBarBlockSize) - 1px) !important; max-height: same }`, and whatever else the live check shows still uses `100dvh` in the chat column. Goal: `#form_sheld`'s bottom edge sits at the visual viewport's bottom.
  - `index.js` feature `keyboard` starts and stops it with the other two keyboard modules.

- [ ] **Step 1: Implement** `lib/runtime/pageSlide.js`, the CSS and the wiring. (No unit test: logic is the tracker's `keyboardState`, already tested; this module is DOM wiring verified live.)

- [ ] **Step 2: Unit tests still pass.**

- [ ] **Step 3: Commit** `git commit -am "Page-slide guard for keyboards that overlay the page"`

- [ ] **Step 4 (controller): Live check `ios-slide`** on all three engines (the model is engine-independent; WebKit matters most), `phone-portrait`: with `addInitScript`, replace `window.visualViewport` with a controllable `EventTarget` stub (`width`, `height`, `offsetTop`, `offsetLeft`, `scale: 1`) before the app loads. Focus `#send_textarea`, set the stub's height to 500 and `offsetTop` to 200, dispatch `resize` and `scroll`, and call `window.scrollTo(0, 200)` to mimic WebKit's pan. Expected: `wtm-kb-overlay` set, `window.scrollY` back to 0, `#form_sheld`'s bottom at 500 (within 2px), the last chat message visible above it. Focus inside WeyPhone (open it if available; otherwise a test element appended outside `<body>`): the guard stands down (class absent, no `scrollTo` calls). Weyland-LTM: open `/ltm` if available and check its panel still fits inside the stubbed 500px. Feature off: nothing changes on the stubbed resize.

---

### Task 9: Full live matrix, README, final review

**Files:** Create `README.md`; extend `check.mjs` with scenario `all` (runs every scenario above for one engine, profile and layout).

- [ ] **Step 1: Write `README.md`** (user-facing only, no dev history): what the extension does, the eight switches and where they are, the text-size control and that it is saved per browser on each device, a note that Moonlit Echoes overrides message size while it is on.

- [ ] **Step 2: Commit** `git add README.md test/live && git commit -m "README and full live matrix"`

- [ ] **Step 3 (controller): Run the matrix**: `all` on `webkit`, `chromium`, `firefox` × `phone-portrait`, `phone-landscape`, `tablet-portrait`, `tablet-landscape`, `desktop` × Streamlined on and off (Moonlit Echoes is always kept out of test sessions: operator ruling 2026-12-19, only official extensions matter for conflicts). Also: switch layouts with the real Weyland UI Switch button once per engine (it reloads) and confirm every feature class and the text size are present after the reload; restore the operator's layout afterwards. Settings diff must be empty after restore. Report, per engine, which behaviors were verified only against an emulated keyboard model (Tasks 6 to 8).

- [ ] **Step 4: Final whole-branch review** by a freshly dispatched reviewer (not an implementer), told not to trust prior reports, re-checking by reading code: no DOM moves; no `power_user.font_scale` writes; every runtime module's `destroy()` removes everything it added; the chat keeper's hold ends on user input and never fights streaming; the page-slide guard stands down outside SillyTavern's own UI; no hardcoded install paths.
