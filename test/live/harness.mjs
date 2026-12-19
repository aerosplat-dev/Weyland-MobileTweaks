// Live Playwright harness. Run by the controller only; credentials come from WT_URL, WT_USER, WT_PASS.
// WT_TEST_CHARACTER names the one character (avatar file, e.g. "Name.png") whose chat tests may open;
// the operator chooses it. Opening a chat re-saves it and adds a backup, so no other chat is ever opened.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PLAYWRIGHT = process.env.WT_PLAYWRIGHT ?? '/home/adener/.npm/_npx/e41f203b7505f1fb/node_modules/playwright';
export const pw = require(PLAYWRIGHT);

const SETTINGS = fileURLToPath(new URL('../../../../settings.json', import.meta.url));
const SCRATCH = fileURLToPath(new URL('../../.scratch/', import.meta.url));
const BACKUP = `${SCRATCH}settings.backup.json`;

const UA = {
    ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    androidTablet: 'Mozilla/5.0 (Linux; Android 15; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    desktop: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

export const PROFILES = {
    'phone-portrait': { width: 390, height: 844, touch: 'phone' },
    'phone-landscape': { width: 844, height: 390, touch: 'phone' },
    'tablet-portrait': { width: 820, height: 1180, touch: 'tablet' },
    'tablet-landscape': { width: 1180, height: 820, touch: 'tablet' },
    // An unfolded dual-screen phone (the operator's device reports 669x867, classified as a phone).
    'fold-portrait': { width: 669, height: 867, touch: 'phone' },
    'fold-landscape': { width: 867, height: 669, touch: 'phone' },
    desktop: { width: 1440, height: 900, touch: null },
};
export const ENGINES = ['webkit', 'chromium', 'firefox'];

function userAgent(engine, touch) {
    if (!touch) return UA.desktop;
    if (engine === 'webkit') return touch === 'tablet' ? UA.ipad : UA.ios;
    return touch === 'tablet' ? UA.androidTablet : UA.android;
}

/**
 * Which real platform a run stands for: touch WebKit is an iPhone/iPad (every browser there is WebKit),
 * touch Chromium is Android Chrome, touch Firefox is Firefox for Android.
 */
export function platformOf(engine, profileName) {
    if (!PROFILES[profileName]?.touch) return 'desktop';
    return engine === 'webkit' ? 'ios' : 'android';
}

/** The condition core's iOS-only block is served under on iOS runs (see openSession). */
export const IOS_TEST_CONDITION = '--wtm-test-ios: 1';

/**
 * Opens a logged-in page. streamlined: undefined keeps the operator's layout. Only official extensions
 * matter for conflicts, so the third-party Moonlit Echoes theme is always kept out of test sessions.
 */

export async function openSession(engine, profileName, { streamlined, init } = {}) {
    const { WT_URL, WT_USER, WT_PASS } = process.env;
    if (!WT_URL || !WT_USER || !WT_PASS) throw new Error('Set WT_URL, WT_USER and WT_PASS');
    const profile = PROFILES[profileName];
    if (!profile) throw new Error(`Unknown profile ${profileName}`);
    const viewport = { width: profile.width, height: profile.height };
    const opts = { viewport, screen: viewport, ignoreHTTPSErrors: true, userAgent: userAgent(engine, profile.touch) };
    if (profile.touch) {
        opts.hasTouch = true;
        if (engine !== 'firefox') opts.isMobile = true;
    }
    const browser = await pw[engine].launch();
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    page.on('pageerror', e => console.error(`[pageerror] ${e.message}`));

    // Screen size must follow the profile (Firefox headless reports its own) for the device classifier.
    // Only touch profiles claim a coarse pointer; desktop must report a fine one on every engine.
    await context.addInitScript(({ w, h, coarse }) => {
        Object.defineProperty(Screen.prototype, 'width', { get: () => w, configurable: true });
        Object.defineProperty(Screen.prototype, 'height', { get: () => h, configurable: true });
        // A device keeps its orientation while the keyboard shrinks the page (the checks shrink the viewport).
        if (window.ScreenOrientation) Object.defineProperty(ScreenOrientation.prototype, 'type', { get: () => (w > h ? 'landscape-primary' : 'portrait-primary'), configurable: true });
        const original = window.matchMedia.bind(window);
        window.matchMedia = (q) => {
            if (/\(\s*pointer\s*:\s*coarse\s*\)/.test(q)) return { ...original(q), matches: coarse, media: q, addEventListener() {}, removeEventListener() {} };
            return original(q);
        };
    }, { w: profile.width, h: profile.height, coarse: Boolean(profile.touch) });
    if (init) await context.addInitScript(init); // a scenario's own stubs, installed before the app loads

    await page.route(/MoonlitEchoesTheme/, r => r.abort());
    if (platformOf(engine, profileName) === 'ios' && !process.env.WT_NO_IOS_BLOCK) { // WT_NO_IOS_BLOCK=1: diagnosis only
        // Every iPhone/iPad browser applies core's iOS-only block, @supports (-webkit-touch-callout: none),
        // which no test engine matches (Android browsers don't either). Serve mobile-styles.css with that
        // condition swapped for one the engine matches, so iOS runs get those rules from page load, in
        // core's own cascade order.
        await page.route(/\/css\/mobile-styles\.css/, async (route) => {
            const response = await route.fetch();
            const css = await response.text();
            await route.fulfill({ response, body: css.replace('@supports (-webkit-touch-callout: none)', `@supports (${IOS_TEST_CONDITION})`) });
        });
    }
    // Streamlined UI on or off in this browser only, by rewriting the settings the page receives.
    if (streamlined !== undefined) {
        await page.route('**/api/settings/get', async (route) => {
            const response = await route.fetch();
            const body = await response.json();
            const s = JSON.parse(body.settings);
            const list = (s.extension_settings.disabledExtensions ?? []).filter(x => x !== 'streamlined-ui');
            if (!streamlined) list.push('streamlined-ui');
            s.extension_settings.disabledExtensions = list;
            body.settings = JSON.stringify(s);
            await route.fulfill({ response, json: body });
        });
    }

    await page.goto(`${WT_URL}/login`, { waitUntil: 'domcontentloaded' });
    const status = await page.evaluate(async ({ u, p }) => {
        const { token } = await (await fetch('/csrf-token')).json();
        const r = await fetch('/api/users/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token }, body: JSON.stringify({ handle: u, password: p }) });
        return r.status;
    }, { u: WT_USER, p: WT_PASS });
    if (status !== 200) throw new Error(`Login failed: ${status}`);
    await page.goto(WT_URL, { waitUntil: 'domcontentloaded' });
    await waitForApp(page);
    return { browser, context, page };
}

/** Waits until core and the extensions are up (also after page.reload()). */
export async function waitForApp(page, depth = 0) {
    // getContext() throws while core's modules are still initializing; treat that as not ready yet.
    await page.waitForFunction(() => {
        try { return window.SillyTavern?.getContext?.()?.characters?.length > 0 && Boolean(document.querySelector('#send_textarea')); } catch { return false; }
    }, null, { timeout: 120000 });
    await page.waitForTimeout(2500);
    await dismissPopups(page, depth);
}

/**
 * Startup sometimes opens a core popup (QuickReply prompts and similar); log its text and close it.
 * Core's chat-integrity popup reloads the page once closed, so wait for the app to come back.
 */
export async function dismissPopups(page, depth = 0) {
    for (let i = 0; i < 3; i++) {
        const texts = await page.evaluate(() => [...document.querySelectorAll('dialog.popup[open]')].map(d => d.innerText.replace(/\s+/g, ' ').slice(0, 160)));
        if (!texts.length) return;
        console.error(`[popup dismissed] ${texts.join(' | ')}`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(800);
        if (texts.some(t => /integrity check failed/i.test(t)) && depth < 2) {
            await page.waitForTimeout(2000);
            await waitForApp(page, depth + 1);
            return;
        }
    }
}

/** Makes sure the WT_TEST_CHARACTER chat (at least `min` messages) is open, via core's own character selection. */
export async function openLongChat(page, min = 13) {
    const avatar = process.env.WT_TEST_CHARACTER;
    if (!avatar) throw new Error('Set WT_TEST_CHARACTER to the avatar file of the chat tests may open');
    const count = () => page.evaluate(() => document.querySelectorAll('#chat .mes').length);
    if (await count() >= min) return;
    // Never fall back to another chat.
    const found = await page.evaluate(async (wanted) => {
        const c = SillyTavern.getContext();
        const idx = c.characters.findIndex(ch => ch.avatar === wanted);
        if (idx < 0) return false;
        await c.selectCharacterById(String(idx));
        return true;
    }, avatar);
    if (!found) throw new Error(`${avatar} not found; refusing to open any other chat`);
    await page.waitForFunction(m => document.querySelectorAll('#chat .mes').length >= m, min, { timeout: 60000 });
    await page.waitForTimeout(1500);
    await dismissPopups(page);
    if (await count() < min) await openLongChat(page, min); // an integrity reload drops the open chat
}

export function backupSettings() {
    mkdirSync(SCRATCH, { recursive: true });
    copyFileSync(SETTINGS, BACKUP);
}

function diff(a, b, path = '') {
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) {
        const out = [];
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
            if (!(k in a)) out.push(`${path}/${k} added`);
            else if (!(k in b)) out.push(`${path}/${k} removed`);
            else out.push(...diff(a[k], b[k], `${path}/${k}`));
        }
        return out;
    }
    return JSON.stringify(a) === JSON.stringify(b) ? [] : [path];
}

/** Paths in settings.json that differ from the backup. */
export function diffSettings() {
    return diff(JSON.parse(readFileSync(BACKUP, 'utf8')), JSON.parse(readFileSync(SETTINGS, 'utf8')));
}

/**
 * Settings a test session changes and must put back: the extension's own switches, the layout and
 * theme switches a session forces, the persona a chat can lock, per-character Quick Reply configs.
 * Everything else is left as it is now (the operator may be using the app while tests run).
 */
const TEST_TOUCHED = [
    ['extension_settings', 'Weyland-MobileTweaks'],
    ['extension_settings', 'disabledExtensions'],
    ['extension_settings', 'quickReplyV2', 'characterConfigs'],
    ['user_avatar'],
    ['power_user', 'default_persona'],
    ['power_user', 'timestamp_model_icon'],
    // The official Weyland QR startup turns its Mobile set on for phones/tablets and off for desktop.
    ['extension_settings', 'quickReplyV2', 'config', 'setList'],
    // Core records which side drawers are open; checks open and close them.
    ['accountStorage', 'NavOpened'],
    ['accountStorage', 'LNavOpened'],
    ['accountStorage', 'WINavOpened'],
];

export function restoreSettings() {
    const before = JSON.parse(readFileSync(BACKUP, 'utf8'));
    const now = JSON.parse(readFileSync(SETTINGS, 'utf8'));
    let changed = false;
    for (const path of TEST_TOUCHED) {
        const get = (o) => path.reduce((x, k) => (x == null ? undefined : x[k]), o);
        const was = get(before);
        if (JSON.stringify(was) === JSON.stringify(get(now))) continue;
        const parent = path.slice(0, -1).reduce((x, k) => (x[k] ??= {}), now);
        if (was === undefined) delete parent[path.at(-1)];
        else parent[path.at(-1)] = was;
        changed = true;
    }
    if (changed) writeFileSync(SETTINGS, JSON.stringify(now, null, 4));
}

/** Differences left after restoreSettings that are not the per-device display globals. */
export function untouchedChanges() {
    return diffSettings().filter(p => !p.startsWith('/extension_settings/variables/global/'));
}

export const scratch = SCRATCH;
