# Weyland-MobileTweaks: phone and tablet quality-of-life

Status: approved by the operator 2026-12-19.

## 1. Intent

The operator uses Weyland Tavern daily on phones and tablets in every popular mobile browser,
including Safari on iOS. Five annoyances make that unpleasant:

1. Chat text gets bigger when rotating portrait to landscape and does not shrink back.
2. Message text is too large on tablets (both orientations) and on phones in landscape.
3. Tapping the chat input opens the keyboard (correct) but the chat loses its scroll position.
4. Editing an earlier message with the keyboard open makes it easy to lose your place.
5. Entering any text field (persona fields, settings) makes the page scroll position unwieldy.

Moonlit Echoes (a third-party theme the operator installed personally; not part of Weyland's
tracked files) currently provides the mobile layout the operator likes, but it also forces message
text to a fixed `15px` that overrides SillyTavern's Font Scale, and it brings a lot of visual
restyling the operator does not need. The plan is to rebuild the few *functional* Moonlit features
the operator values in a new first-party extension, retire Moonlit, and fix the text-size and
keyboard issues in the same extension.

Success: on phone and tablet, text size is right for the device and stays put on rotation; opening
or closing the keyboard never loses your place in the chat, in a message being edited, or in a
form field; the top bar and input area work as they do under Moonlit today; nothing in Weyland's
official extensions has to change.

## 2. Goals, non-goals, anti-goals

Goals
- Per-device text size that replaces SillyTavern's account-wide Font Scale slider.
- Stop browser text auto-inflation on rotation.
- Keyboard-aware scroll handling for the chat, message editing, and every text field.
- Rebuild from Moonlit: centered top bar with fixed gaps; phone input layout with the QuickReplies
  bar below the input; (a) hidden scrollbars on narrow screens; (b) side menus sized to the screen
  and stopping above the input area; (c) no top-menu slide animations; (f) no spin arrows in
  number fields.
- Works identically with Streamlined UI on and off (Weyland UI Switch flips between them).

Non-goals
- Colours, blur, borders, avatar styles, chat styles, or any other Moonlit look-and-feel option.
- Moonlit's (d) inline name/timestamp line and (e) compact World Info headers (operator: ignore
  for now).
- Changing how the QuickReplies set or its buttons behave; only where the bar sits and how tall it
  is on narrow screens.

Anti-goals (failure even if it technically works)
- Moving DOM elements around. Streamlined UI already relocates elements in this area; two
  extensions relocating nodes near each other will fight.
- Editing official code: core SillyTavern, Streamlined UI, Weyland UI Switch, quick-reply /
  quick-reply-ext, Weyland-Formatter, WeyPhone, Weyland-LTM, or any tracked `default-user`
  content. All read-only.
- Breaking WeyPhone's or Weyland-LTM's own keyboard handling. Weyland-LTM sizes its panel from
  `visualViewport` (`Weyland-LTM/mobile-ui.js`). WeyPhone's portal is `position: fixed;
  height: 100dvh` and uses `visualViewport` only for `--wp-topbar-bottom`; on iOS it currently
  relies on WebKit's own page slide to lift its composer above the keyboard.
- A text-size change on one device changing another device.
- Shrinking touch targets on phones to the point they are hard to hit.

## 3. Constraints

- Lives at `SillyTavern/data/default-user/extensions/Weyland-MobileTweaks/`, its own nested git repo
  (house pattern, like Weyland-Persona; remote `aerosplat-dev/Weyland-MobileTweaks` when the operator
  asks for a push). Never commit to the parent WeylandTavern repo.
- House conventions (see project CLAUDE.md): `MODULE_NAME` = display name, used as the
  `extensionSettings` key and log/toast prefix; `defaultSettings` + `getSettings()` with
  `structuredClone` and back-fill; author "Weyland University"; `auto_update: false`; one unique
  id/class prefix, here `wtm-`. No hardcoded extension-location strings: derive the folder from
  `import.meta.url` if a template or asset path is needed.
- No DOM relocation. Restyle stock elements where they sit (`#top-settings-holder`, `.drawer`,
  `#send_form`, `#nonQRFormItems`, `#leftSendForm`, `#rightSendForm`, `#qr--bar`,
  `.drawer-content`, `.fillLeft`/`.fillRight`, `#left-nav-panel`/`#right-nav-panel`). Reorder with
  CSS (`order`, grid areas), never by moving nodes.
- Every rule is scoped under a body class that exists only while the feature is on (for example
  `body.wtm-topbar`), so a disabled feature leaves zero residue and specificity beats core and
  Streamlined UI without relying on load order. Streamlined UI loads at 999 and UI Switch at 1000.
- Platform quirks: at `max-width: 1000px` core sets `body { position: fixed; overflow: hidden;
  touch-action: none }` (`css/mobile-styles.css`); above 1000px (a landscape tablet) it does not, so
  keyboard work must cover both cases. `<html>` carries an identity transform. Any
  `position: fixed` work must account for this.
- Core already compensates for `#chat` resizing: a `ResizeObserver` in `RossAscends-mods.js`
  (~line 870, only where `CSS.supports('field-sizing','content')`) shifts `scrollTop` by the
  height delta whenever the view is not at the bottom. Anything we add must not double that
  correction.
- SillyTavern's own phone layout switches at `max-width: 1000px`. Layout features use that same
  breakpoint. A portrait tablet therefore gets the phone input layout, a landscape tablet the
  desktop one, matching Moonlit today. (Operator-confirmed.)
- On iOS every browser is WebKit, so "all browsers on iPhone" is one engine. Android Chrome and
  Firefox differ: the viewport meta in core `index.html` has `interactive-widget=resizes-content`,
  which Android Chrome honors (the layout shrinks when the keyboard opens) and iOS ignores (iOS
  pans the visual viewport instead).
- No automated test can open a real on-screen keyboard or reproduce iOS text inflation, and
  development is headless (Playwright only). Keyboard behavior is verified against emulated models
  on WebKit, Chromium and Firefox (section 6); anything only verified against a model is called out
  so the operator can spot-check it on their own devices in normal use.

## 4. Approaches considered

- **A. Additive extension: scoped CSS plus small scripts, no DOM moves (chosen).** Styles stock
  elements in place; JS only for what CSS cannot do (per-device storage, keyboard and scroll,
  measuring the input area). Each feature has its own on/off switch. Works in both Streamlined and
  full layouts because nothing depends on an element's position in the DOM.
- B. DOM rearrangement like Streamlined UI's patcher. Rejected: collides with Streamlined UI's own
  moves in the same area and with UI Switch's layout reloads.
- C. CSS only. Rejected: cannot store a size per device or react to the keyboard, which is
  issues 1 to 5.

Text size, considered separately:
- **Replace the Font Scale slider with an explicit per-device pixel size (chosen).**
- Keep Font Scale as a multiplier over per-device base sizes. Rejected: the slider is still saved
  account-wide, so adjusting it on the tablet still changes the phone.
- Hijack the existing slider's save path. Rejected: core and theme switching both write
  `font_scale`; fighting them is fragile.

## 5. Design

### 5.1 Device type

A small pure function classifies the device once at startup and again on screen changes:
- `phone`: coarse pointer (touch) and the screen's shorter side is under 600 CSS px.
- `tablet`: coarse pointer and the shorter side is 600 CSS px or more.
- `desktop`: everything else.

Use the screen's shorter side, not the current width, so rotating never changes the type. The
result is set as a class on `<body>` (`wtm-device-phone|tablet|desktop`) and used for text-size
defaults and the settings label. Layout features do **not** use it; they use the 1000px media query
(5.4, 5.5). Thresholds are the builder's call within this intent.

### 5.2 Text size (issues 1 and 2)

- **Stop auto-inflation:** `html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }`
  while the feature is on. This is expected to fix issue 1 on its own and part of issue 2.
- **Per-device size:** one pixel value per device, stored in `localStorage` (key prefixed `wtm:`),
  never in `settings.json`. Note for the operator's expectations: storage is per browser, so Safari
  and Chrome on the same phone, or an iOS home-screen web app, each keep their own value.
- **Defaults by device type** when the device has no stored value: desktop `15px` (today's size),
  tablet and phone starting points chosen by the builder; the operator adjusts them from the
  control afterwards.
- **Scope (operator decision): all text follows the chosen size; bars, icons and buttons keep
  their standard size.**
- **How it applies (mechanism verified live 2026-12-19 on WebKit, Chromium and Firefox):** set
  `--mainFontSize` inline on **`document.body`** (not `<html>`) with `important` priority. Core
  declares the control variables (`--topBarIconSize`, `--topBarBlockPadding`,
  `--bottomFormIconSize`, `--bottomFormBlockPadding` and the block sizes built from them) on `:root`,
  where they are resolved with the root's 15px and inherited as finished values. So text inside
  `<body>` follows the new size while the controls keep their standard size with no pin list.
  Measured at 12px: message text 13.5 to 10.8px, input text 15 to 12px, menus 15 to 12px; top-bar
  icon 30px, top bar 34.5px, send button 28.5px unchanged. Nothing else in core, the themes or the
  bundled extensions writes `--mainFontSize`. Theme switches rewrite `font_scale`, which cannot
  reach a body-level override. `power_user.font_scale` is never written. Turning the feature off
  removes the inline property and core's Font Scale applies again. Side effect, intended: elements
  mounted outside `<body>` (WeyPhone's portal is a sibling of `<body>`) do not follow.
- **The control:** hide the Font Scale block (the container around `#font_scale`, found from
  `#font_scale` itself, not a hardcoded path) and insert in its place "Text size (this device)":
  a slider plus number field in whole pixels (range is the builder's call, roughly 10 to 24), a
  "Reset to default" action, and a small note naming the detected device type. This spot is in
  User Settings in the full layout and inside the merged Settings panel under Streamlined UI; it
  must be found and work in both.
- **Moonlit still enabled:** Moonlit pins message paragraphs with an inline `!important`
  `--messageTextFontSize` on `<html>`. Do not fight it. Detect it by that inline property (never
  by Moonlit's folder name) and, when present, show a one-line note under the control saying
  message text will not follow until Moonlit is turned off.

### 5.3 Keyboard and scroll (issues 3, 4 and 5)

Behavior the operator should see:
- **Chat:** opening or closing the keyboard keeps whatever was at the bottom edge of the chat at
  the bottom edge. If you were at the very bottom, you stay at the very bottom.
- **Editing a message:** while a message's edit box has focus, the line with the caret stays
  visible above the keyboard as the box grows, and the chat does not jump away from it.
- **Any text field** (persona fields, settings, drawers, popups): focusing a field and typing
  keeps the caret line visible above the keyboard with the smallest scroll that achieves it. No
  scroll at all if it is already visible.
- **iOS:** the whole page must not slide up when the keyboard opens. The app area should behave as
  if it had been resized to the visible area, which is what Android already does.

Mechanism (direction; details are the builder's):
- **What the operator sees (firsthand, all browsers):** two different failures in two contexts.
  - In the chat, the keyboard appearing always pushes the chat to the very bottom of the last
    message. Editing a message higher up, you lose your place entirely. This is a **jump to the
    bottom**, not a drift.
  - In menu fields (persona fields and similar), the keyboard covers the field being typed into.
- **Diagnosis (done 2026-12-19, Playwright, Moonlit on and off, all three engines).** Not a
  script bug and not Moonlit. Two things add up:
  1. Core opens the editor with the caret at the **end** of the message (`script.js` ~10267:
     `focus()` then `setSelectionRange(len, len)`). The browser itself then scrolls `#chat` to
     bring the caret into view. No script makes this scroll (no setter call was logged, only a
     scroll event): measured +484px on Chromium and +133px on WebKit for a 770px message;
     Firefox did not scroll.
  2. When the keyboard shrinks the viewport, core's `#chat` `ResizeObserver`
     (`RossAscends-mods.js:882`) keeps the bottom edge fixed by shifting `scrollTop` by the height
     lost (+364px for a 364px shrink), pushing the top of the edit box further up and out of view.
     Firefox lacks `field-sizing`, so core's observer is inactive there and nothing compensates.
  Together the view lands on the last lines of the message being edited, which is what the
  operator sees. Moonlit made no difference.
- **Fix for editing: keep the caret line above the keyboard, the same rule as every other field
  (operator ruling 2026-12-19, replacing an earlier "hold the message where it was" fix that left
  the caret of a long message under the keyboard).** While a field inside `#chat` has focus, a
  `#chat` size change (keyboard opening, core's bottom-edge shift, the iOS page-slide fix) is
  answered by revealing that field's caret line with the smallest scroll, instead of restoring the
  reading anchor below. Core's own behavior (caret at the end) is not changed. One caret keeper
  serves chat edit boxes and menu fields alike (5.4).
- Keep an up-to-date **chat anchor** from `#chat` scroll events: whether the view is at the
  bottom, plus the message element at the bottom edge and its offset. On a `#chat` size change
  (`ResizeObserver`), restore from the anchor by computing the **absolute** `scrollTop` (never by
  adding a delta), so the result is correct whether or not core's observer ran first. Only size
  changes trigger a restore, so SillyTavern's own auto-scroll during streaming is left alone. On
  iOS `#chat` does not resize when the keyboard opens until the page-slide fix below is active.
- When a message edit box has focus, the restore targets the caret instead of the anchor.
- Track `window.visualViewport` (`resize` and `scroll`) to know the visible height and whether
  the keyboard is open. Expose it as CSS variables (`--wtm-vvh`, `--wtm-vvtop`) for 5.5(b).
- **iOS page-slide fix:** while the keyboard is open, size the app to the visible height and keep
  the window scrolled to the top so WebKit has nothing to pan. The exact technique is the
  builder's call; verify it on WebKit against the iOS keyboard model (section 6). **It applies only while the focused field
  is inside SillyTavern's own UI** (`#sheld`, the top-bar drawers, side panels, core popups). When
  focus is inside any other overlay, WeyPhone's portal included, it stands down and lets WebKit
  slide the page as it does today (operator review: builder's call, see section 9). Verify
  Weyland-LTM's panel still fits with the fix active, and WeyPhone's composer with it standing
  down.
- Caret visibility: on `focusin`, `input`, and `selectionchange` while the keyboard is open,
  compute the caret line's position (a mirror measurement for textareas is fine) and scroll the
  nearest scrollable ancestor only if that line is hidden.

### 5.4 Layout rebuilt from Moonlit

**Top bar (all widths, as Moonlit did):** `#top-settings-holder` shrinks to its content
(`width: auto`, still centered) instead of spanning `--sheldWidth`, and each `.drawer` is
`width: auto` with a fixed gap between icons (use flex `gap`; the value is the builder's call,
roughly Moonlit's look). Streamlined UI puts two non-drawer items in the top bar,
`#option_close_chat.home_button` and `#external_import_button` (renamed `#wt-char-menu-btn` by
Weyland-Downloader), both styled `width: 100%` in `streamlined-ui/style.css`. They must also
shrink to their content and sit in the same row with the same gap.

**Phone input area (`max-width: 1000px`):**
- `#nonQRFormItems` becomes a two-row grid: `#send_textarea` spans the full first row;
  `#leftSendForm` sits bottom-left and `#rightSendForm` bottom-right.
- The QuickReplies bar (`#qr--bar`) moves below the input with CSS `order` inside `#send_form`
  (`#file_form` first, `#nonQRFormItems` second, `#qr--bar` third).
- The QuickReplies bar stays one row tall, matching the operator's current Moonlit choice. In the
  full layout quick-reply-ext already forces one non-wrapping row with shrinking buttons
  (`body:not(.streamlined-ui) #qr--bar > .qr--buttons { flex-wrap: nowrap }`); leave that rule
  alone. Under Streamlined UI, where buttons wrap, cap the bar at one row's height with scrolling
  for the rest. No row-count setting (builder's call, see section 9).
- Bottom-row icons at a comfortable touch size (Moonlit used 16px glyphs and the standard
  `--bottomFormBlockSize` width). Moonlit's focus glow and rounded corners are look-and-feel; omit.
- Must work with both quick-reply-ext's `body:not(.streamlined-ui) #qr--bar` rules and
  Streamlined UI's `#qr--bar` rules in place.

### 5.5 Moonlit carry-overs

- **(a) Hidden scrollbars** at `max-width: 1000px`: `scrollbar-width: none` and
  `::-webkit-scrollbar { display: none }`. Scrolling itself is unaffected. Whether to also remove
  the padding Moonlit stripped from a few scroll containers is the builder's call.
- **(b) Menus fit the screen**, reproducing what the operator's two Moonlit options
  (`forceFixedMenuHeight` + `newMenuMaxHeight`) actually do today:
  - Side panels (`.fillLeft`, `.fillRight`, `#left-nav-panel`, `#right-nav-panel`) are locked to
    the full height below the top bar. (Moonlit's smaller max height for these never takes effect,
    because its `min-height` wins.)
  - Top-bar menus (`.drawer-content`: settings, persona, World Info, extensions) stop above the
    input area at every width: max height = visible height minus top bar minus input area.
  - The input area's height comes from a `ResizeObserver` on `#form_sheld` written to
    `--wtm-formHeight`. With the keyboard open, use the visible height from 5.3, not `dvh` (iOS
    does not shrink `dvh` for the keyboard). Persona fields (issue 5) live in a `.drawer-content`,
    so this and 5.3 must work together.
  - Skip this feature when SillyTavern's MovingUI is on (Moonlit warned it conflicts).
- **(c) No top-menu animations:** remove transitions on `.drawer-content`, `.fillLeft`,
  `.fillRight`.
- **(f) No number-field spin arrows** (all widths): hide WebKit spin buttons and use
  `appearance: textfield`.

### 5.6 Settings

- An inline drawer "Weyland-MobileTweaks" in `#extensions_settings2` (house style like
  Weyland-Proofreader: native ST classes, no custom panel). Under Streamlined UI this panel lives
  inside the merged Settings panel; it must work there too.
- One on/off switch per feature, all on by default: Text size, Keyboard and scroll, Centered top
  bar, Phone input layout, Hidden scrollbars, Menus fit the
  screen, No menu animations, Hide number arrows. These switches are account-wide
  (`extension_settings`); only the text size value is per device.
- Toggling a switch applies immediately (add or remove the body class, attach or detach
  listeners), no reload.

### 5.7 Retiring Moonlit

The operator does this themselves after the extension is verified, not as part of the build:
first disable Moonlit in Manage extensions (reversible), live with it, then uninstall. Losing
Moonlit's styling and the red accent from its "Weyland" preset is accepted. During development,
verify with Moonlit **disabled**, and once with it enabled to confirm the 5.2 note appears and
nothing breaks.

## 6. Verification

- Unit tests (`node --test`, bounded with timeout and heap cap) for the pure logic: device
  classification, per-device size storage and defaults, chat-anchor restore math, caret-visibility
  scroll math, settings back-fill.
- Live Playwright on `default-user` (snapshot and restore `settings.json`) is the **only** live
  test tool: development runs on a headless, terminal-only server, so there is no real device and
  no operator hand-off for testing. Run every live check on all three Playwright engines:
  **WebKit** (closest to iOS Safari, and to every iOS browser), **Chromium** (Android Chrome) and
  **Firefox** (Android Firefox). Use mobile emulation: phone portrait and landscape, tablet
  portrait and landscape, desktop; `hasTouch`/`isMobile` where the engine supports it (Firefox does
  not support `isMobile`; emulate with viewport plus touch where possible). Streamlined UI on and off.
- Check: top bar, input layout, QuickReplies bar position and one-row cap, menu heights, text size
  per device class with controls kept at standard size, Font Scale replaced, auto-inflation
  disabled (`text-size-adjust` computed), the jump-to-bottom reproduced and fixed with an edit box
  focused higher up, menu-field caret kept visible, WeyPhone and Weyland-LTM panels still fit.
- Keyboard simulation: shrink the viewport (`setViewportSize`) to model Android's layout resize,
  and for the iOS model keep the layout size while emulating the visual-viewport shrink and page
  pan (for example by stubbing `visualViewport` height/offset and dispatching its events). These
  are models, not the real thing: state in each report which behaviors were only verified against
  a model, so the operator knows what to spot-check on their own devices in normal use.

## 7. Left to the builder

File layout and module split; exact device thresholds; default pixel sizes for phone and tablet
(operator adjusts afterwards); slider range; top-bar gap value; caret measurement technique; the
exact iOS page-slide technique (must pass the WebKit model check); whether to strip Moonlit's
scroll-container padding with (a).

## 8. Parked

- A separate phone-landscape size, if the auto-inflation fix does not settle issue 2 for phones.
- Moonlit (d) inline name/timestamp and (e) compact World Info headers.

## 9. Calls made after the builder review (operator may override)

- Menus fit the screen (5.5 b) reproduces Moonlit's real effect: side panels full height, top-bar
  menus stop above the input area.
- QuickReplies bar: one row, no row-count setting; quick-reply-ext's own full-layout rule is left
  untouched.
- iOS page-slide fix stands down when focus is outside SillyTavern's own UI, so WeyPhone keeps
  today's behavior.
- Chat anchor restores an absolute position. The edit jump was diagnosed (5.3) and is fixed by
  keeping the edit box's caret line visible, the same caret keeper as menu fields (operator, after
  trying the earlier hold-in-place fix on a device), not by changing core's caret placement.
- Text size applies on `<body>`, not `<html>`, so controls keep their size without a pin list.

## 10. Operator review 2 (2026-12-19)

- **Phone input layout is one row.** Left buttons (menu, wand and any other enabled button), the
  text box, then the send button, as core lays them out; on narrow screens the QuickReplies bar
  still moves below that row. (Moonlit's "New Mobile Input Field" option gave the text box its own
  row; the operator wants the single row.)
- **No seam above the input.** Under the phone input layout, `#chat`'s 1px bottom border and
  `#form_sheld`'s 1px top margin are removed at every width.
- **Message backgrounds (new switch, on by default).** Moonlit's message blocks for every chat
  style: `.mes` loses its background, border and shadow; `.mes_block` gets
  `--SmartThemeBotMesBlurTintColor` (user messages: `--SmartThemeUserMesBlurTintColor`), 15px
  radius and Moonlit's padding.
- **Moonlit Echoes is out of the test suite.** Only official extensions matter for conflicts;
  Moonlit will be uninstalled once this extension is finished.

## 11. Operator review 4 (2026-12-19): message header

- **Message number and tokens beside the name (new switch, on by default).** The extension adds its
  own pill (`.wtm-mes-meta`) just before `.name_text`: number above token count, smaller text,
  vertically centered on the name (fixed height with equal negative margins, so the baseline-aligned
  row keeps its height). It copies the text of core's `.mesIDDisplay`/`.tokenCounterDisplay`, which
  stay in place hidden, and follows them with a MutationObserver. Core's `no-mesIDDisplay` /
  `no-tokenCount` toggles still apply.
- **Model icon shows the thinking (always on, no switch: operator ruling).** On a message with non-empty
  thinking and a model icon (`.timestamp-icon`), the icon gets `role=button`, `tabindex=0`,
  `aria-expanded`, a label in its `<title>` ("Show/Hide thinking (Thought for...)") and an added
  chevron; click, Enter or Space toggles `details.mes_reasoning_details.open`. Core's
  "Thought for..." header is hidden and the block shows only while open (its copy/edit/collapse
  buttons stay in the summary row), also while the message is being edited (operator ruling).
  Fallbacks to core: no thinking, or no icon. At load the extension turns core's Model Icons on through
  `#messageModelIconEnabled` (its `input` handler saves) and hides that option from User Settings
  (Streamlined already hides it).
- **Header wraps instead of clipping (always on).** The name group (pill, name, timestamp, icon)
  starts at its content width (`flex: 1 1 auto` instead of core's `flex: 1`) inside a wrapping
  `.ch_name` (`wrap-reverse`, `align-items: flex-end` for core's top alignment, 8px row gap), so
  when the message or edit buttons do not fit beside it they move to their own line above the name,
  left aligned. The group itself does not wrap; only if it alone is wider than the message does the
  timestamp take an ellipsis.
- All writes from both observers are skipped when nothing changes (idle chat: 0 mutations).

## 12. Compact World Info menu (2026-12-19, new switch, on by default)

- `#WIMultiSelector` is moved (DOM move: CSS cannot place it in another container) to the end of the
  row holding `#WI_panel_pin_div`; flex `order` puts it after the title and before anything else in
  that row (World Info Monitor re-inserts its button right after the title, so the picker must not
  depend on sibling order). It takes the free width (`flex: 1 1 auto`); its own label is hidden.
  Core finds the picker by id, so its handlers keep working. Switching off puts it back.
- The global activation settings block spans the full width; its `.range-block-title` and core's
  "Click to expand" text are hidden and the extension adds a copy of the title inside the bar.
- Moonlit's own "Compact Worlds/Lorebooks Top Bar" was measured and not copied: with the operator's
  settings it made entries taller (57px vs core's 47px on a phone) and added space above the editor.
- Native `<select multiple>` is a one-line control on real iOS and Android browsers; desktop
  Playwright engines draw it as a listbox, so the title row is taller in test screenshots only.

### 12.1 Operator review (2026-12-19)

- **Picker wraps when narrow.** The title row is a size container (`wtm-wi-title`); at
  `max-width: 30em` the picker takes `order: 3; flex-basis: 100%`, its own line under the title,
  while World Info Monitor's button stays on the title line. The row wraps (it was nowrap, which at
  large text sizes could overflow the menu sideways).
- **"Active Items: N".** On phones and tablets core uses the browser's own `<select multiple>`, whose
  "N Items" text cannot be changed. The extension adds `.wtm-wi-count` over it (pointer-events none,
  so taps open the real picker), hides the select's text (`color`/`-webkit-text-fill-color:
  transparent`) and keeps the count current (MutationObserver on the options, native change/input,
  and a jQuery `change` handler, since core announces changes with jQuery `trigger`). Desktop keeps
  select2's chips.
- **Bar text** "Global Activation Options" (fixed English text).
- **Spacing.** The activation block's bottom margin is 0 and the divider's margin 4px (bar to
  lorebook row: 9px, was 16px).
- **Lorebook row fits.** `#world_editor_select` gets `min-width: 0` (a select is otherwise as wide
  as its longest option); the operator saw the delete button pushed off screen. Not reproduced in
  Playwright at text sizes up to 22px; the wrapping title row is the other likely cause and is fixed.
- **Vertical scrolling only.** `#WorldInfo` (core restores its `scrollTop`, so it stays the scroller),
  `#world_popup` and `#world_popup_entries_list` get `overflow-x: hidden; overscroll-behavior-x:
  none`; each `.world_entry` is `max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain`,
  so only an entry wider than the menu scrolls sideways, by itself. No `touch-action` on the menu:
  it is inherited as an intersection and would stop the entries' sideways scrolling too.
- **Streamlined's Advanced Options toggle.** Streamlined positions `#wi-advanced-options-toggle`
  absolutely at the menu's top-right, over the title row. Without changing Streamlined, the
  extension measures the toggle (ResizeObserver, MutationObserver for it appearing or going away)
  and pads the title row's right end by its width (`--wtm-wi-adv`); a wrapped picker extends back
  under that room with a negative right margin, since the toggle covers the first line only.
- **No label without its field.** At `max-width: 1000px` (where core shows the per-field labels) a
  `.world_entry_form_control` whose depth input core has set to `visibility: hidden` (position not
  "at Depth") leaves the layout, label included; wide screens keep it so the columns stay under
  `#WIEntryHeaderTitlesPC`. While Streamlined's Advanced Options are off it hides the Position list
  but not its label; `[name=PositionBlock]` goes too, mirroring Streamlined's own condition.
- **Narrow title row.** Within the 30em container query the title takes `flex: 1 1 0` with an
  ellipsis, so the World Info Monitor button stays on the title line next to Streamlined's toggle.
- **One width (operator ruling).** Everything takes the expand bar's width (`#wi-holder`'s box): the
  title row gets the same 5px side margins; the title row and the `#world_popup > .flex-container`
  rows are `max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain`, so whatever needs more
  room (the operator's iOS device pushed the lorebook row past the edge; not reproduced in Playwright
  at 360-390px and text sizes up to 24px) scrolls inside its row instead of widening the menu.
- **Lorebook row: shrink, then scroll (operator ruling).** The row (`wtm-wi-books` size container)
  does not wrap; non-dropdown items keep their size; `#world_editor_select` is `flex: 1 1 auto` with a
  6em floor; under 26em the words "New" and "or" are visually hidden (kept for screen readers); only
  then does the row scroll sideways. Measured: phone at 15px text, dropdown 12em, no scroll; at 24px,
  dropdown at the 6em floor and the row scrolls 15px.
- **iOS block (found on the operator's iPhone).** Core's `@supports (-webkit-touch-callout: none)`
  block (every browser on iPhone/iPad) sizes `#world_popup` like a free-standing drawer: `calc(100dvw -
  5px)` wide, screen-height tall, 36px top margin. Inside the menu that made the lorebook rows 22px
  wider than the menu and caused the dead space under the activation bar. Compact mode resets it to
  fill the menu. Test engines never match that `@supports`, so the world-info check loads the block's
  rules from core's own `mobile-styles.css` on touch profiles.

### 13. iPhone and Android parity (operator request, 2026-12-19)

- Live checks stand for real platforms: touch WebKit = iPhone/iPad (served core's iOS-only
  `@supports (-webkit-touch-callout: none)` block, condition rewritten so the engine matches it),
  touch Chromium = Android Chrome, touch Firefox = Firefox for Android (neither gets the block). Every
  run asserts its platform. The reported screen orientation follows the profile, as a device keeps it
  while a keyboard shrinks the page.
- **Menus fit the screen, iPhone/iPad:** the iOS block hangs drawers from the top with a fixed 36px
  margin, not following the 35px top bar, so they ended inside the input; at `max-width: 1000px` menu
  fit places them under the top bar as core does on Android.
- **Centered top bar, iPad landscape:** the iOS block makes drawers screen-wide but anchors them inside
  core's narrow centered holder, so without the feature they run past the right edge; the full-width
  holder centers them. The check asserts the drawer is on screen, and unchanged whenever core's own
  placement is.
- **Chat keeper ordering:** core's #chat ResizeObserver can run after the keeper's and shift scrollTop
  by the height change; the scroll event it fires during the settle frames restores the place (one
  frame on a device, longer in headless engines, so the anchor check waits for the chat to settle).
- **Nothing below the input (operator report).** Core sizes `#sheld` 1px short of the page bottom
  (desktop drag "wiggle room"; the iOS block leaves the same 1px), showing a sliver of page background
  under the input on both platforms. With the phone input layout at `max-width: 1000px` (not MovingUI,
  not waifu mode) `#sheld` is `100dvh` minus the top bar. layout-input checks it.
  Streamlined's home screen (no chat open, input hidden) sizes `#chat:has(.welcomePanel)` the same 1px
  short; the extension mirrors that selector without the 1px (Streamlined untouched). boot checks it.
- **Scope widened (iPad landscape run):** the bottom-sliver rules apply on phones and tablets in any
  orientation (`wtm-device-phone`/`-tablet`) as well as at `max-width: 1000px`.
- **Square input, no focus highlight (operator request).** With the phone input layout on phones and
  tablets (and narrow windows for the corners), `#send_form` has `border-radius: 0` (core: `0 0 10px
  10px`; rounded screens clip it anyway) and keeps its idle border while the textarea is focused
  (core recolours the border and adds an outline). Desktop keeps core's look. The top bar has no
  rounded corners (measured). layout-input checks both.

### 14. Final review fixes (2026-12-19)

- **Model Icons stay on under any theme (operator ruling).** Applying a theme with Model Icons off
  runs core's `switchIcons()` (body.no-modelIcons); the extension turns the setting straight back on
  through core's checkbox handler (core draws the icon only while the setting is on, so CSS can't).
  The thinking-toggle CSS also stands down under `no-modelIcons` and `documentstyle`, so core's
  "Thought for..." row stays wherever the icon can't be seen (Document style hides the name row).
- **Pinch zoom:** `--wtm-vvh` is written only while a keyboard is open; otherwise CSS falls back to
  `100dvh`, so a pinch no longer shrinks open menus.
- **No sliver above the iOS keyboard:** the keyboard-overlay `#sheld` height drops core's `- 1px`.
- **Text size box:** an emptied or non-numeric box goes back to the current size (`parseTypedSize`).

### 15. Test suite (2026-12-19)

- Unit tests: `node --test test/*.test.js` (pure logic and repo invariants, about a second).
- Live: `node test/live/run.mjs` runs the essentials plan (about 10 minutes): layout checks on
  iPhone, Android and desktop in both layouts, plus iPad landscape and Firefox; behaviour checks
  (keyboard, thinking, text size) once per phone platform, since they do not depend on the layout.
  `node test/live/run.mjs full` runs every scenario on every engine, screen size and layout (over an
  hour), for a release. Both put back the settings the checks touch.
- `node test/live/check.mjs <engine> <scenario> ...` runs one scenario, for debugging.

### 16. World Info picker line (operator ruling, 2026-12-19)

- Weyland World Info Monitor (our own extension) owns its button's position and layout: right after
  core's "Active World(s)" picker, on the picker's line at every width (it turns core's narrow-screen
  column into a wrapping row), as tall as a one-line picker box, level with its bottom. The picker
  shrinks to make room. This holds with or without Mobile Tweaks.
- Mobile Tweaks no longer moves the picker or positions anything around it; the compact menu only
  restyles it (heading hidden, one line tall, "Active Items: N" label on the browser's own picker,
  none over desktop's tag picker). This supersedes the title-row placement and the "picker wraps when
  narrow" container-query design above.

### 17. Operator reports after the Moonlit removal (2026-12-19)

- Moonlit Echoes is gone from this deployment (extension, settings and theme style); Mobile Tweaks
  no longer detects it or notes it beside the text size control.
- Home screen scrolled to its bottom: the chat keeper treated a chat with no message at the bottom
  edge (the home screen) as "at the bottom", so the next resize pinned it there. In Streamlined UI
  the home screen hides the input in the same frame it fills #chat, so that resize came right after
  every load and every return home. The keeper now keeps the scroll position itself when there is no
  message at the edge or the view is at the very top, and re-reads its place (and the size it
  counts from) whenever #chat's content is replaced, so nothing carries over from the previous view.
- Swipe arrow and counter: core pins them to the message row's bottom-right corner, outside the
  message background. With message backgrounds on they sit side by side inside the background's
  bottom-right corner (clear of Document style's 30px right gutter), and every message that shows
  them keeps 20px under its text.

### 18. Top bar size per device (operator request, 2026-12-19)

- New switch "Top bar size per device" (on by default), with a "Top bar size, % (this device)"
  slider in User Settings right after the text size control: 100% to 150% in steps of 5, saved in
  the device's localStorage (`wtm:topBarSize`); phones and tablets default to 125% (about Apple's
  44pt tap height), computers to 100% (operator's choice).
- It scales core's `--topBarIconSize` and `--topBarBlockPadding` on `<html>`, so `--topBarBlockSize`
  and everything placed under the bar follow. Core sizes `#top-bar`'s background with
  `--bottomFormBlockSize`, so it gets `--topBarBlockSize`.
- Same size with Streamlined UI on or off (operator): Streamlined's Home and character downloader
  icons (180% of the text font) get the other icons' size.
- A row wider than the screen (the full layout has nine buttons) narrows its gaps, then shrinks its
  icons (`lib/runtime/topBarFit.js`, `--wtm-topbar-pad` / `--wtm-topbar-fit`); the bar keeps its height.
- Operator follow-up (2026-12-19): both per-device sliders live in the extension's panel, right under
  their switch, and exist only while the switch is on. Core's Font Scale is no longer hidden: while
  Text size per device is on its slider and box are disabled and dimmed, with the note "Overridden by
  Weyland Mobile Tweaks (Text size per device)." inside its block. (The first version copied the
  hidden Font Scale block's classes into the new top bar slider, which therefore never showed; the
  checks now assert the sliders are displayed.)

- Recent chats (2026-12-19): with Message backgrounds on and Streamlined UI off, each home-screen recent chat gets Streamlined's #FFFFFF11 tint (core hover kept); with Streamlined UI on (body.streamlined-ui) its own rule applies.

### 19. Desktop review (operator report, 2026-12-20)

- Top bar spacing with Streamlined UI on: its hidden logo slot (`#logo_block`, width 0) kept 11.5px
  padding each side, and Home / downloader had none of the drawers' spacing. The logo slot gets no
  padding; Home and the downloader get the drawers' side padding around a glyph with core's 3px icon
  padding. Checked: equal gaps between every button's glyph, both layouts, desktop and phone.
- Script progress (part of Phone input layout, every width): core draws a running slash command's
  progress as `#send_textarea`'s top border (`--prog` / `--progDone` inline, clip-path), which only
  covers the text box and clips at its corners. The text box's border colour goes transparent (width
  kept, so no layout shift) and `lib/runtime/scriptProgress.js` copies the inline values onto
  `#send_form` (`--wtm-prog` as a 0 to 1 scale, `--wtm-prog-done`, `.wtm-prog-reset` while core
  resets with transitions off). `#send_form::before` draws a 3px bar over the panel's top border,
  edge to edge, scaled from the left, in core's colours by `#form_sheld`'s state classes (running
  blue, paused pulse, success green, error red, aborted orange). `#send_form` becomes
  `position: relative` for it.
- Message sides: Message backgrounds had `.mes { padding: 10px 0 }`, so bubbles touched the chat's
  left edge. Messages now get `--wtm-mes-side` (12px, 8px at 1000px and below) on both sides, and a
  scrollbar that takes room is matched on the left: `lib/runtime/chatGutter.js` measures it into
  `--wtm-chat-sbw` (`scrollbar-gutter: stable both-edges` was tried first; WebKit puts both gutters on
  the right). Overlay and hidden scrollbars measure 0.
- Swipe arrow (operator follow-up): it follows the new side space, 8px inside the bubble's corner,
  and is 16px instead of Weyland's `toggle-dependent.css` 1.5x text-size arrow (an !important rule,
  so the override is !important too). The left arrow sits as far inside the bubble's left edge.
