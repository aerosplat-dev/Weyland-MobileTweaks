// node test/live/check.mjs <engine> <scenario> [--profile=<name>] [--streamlined|--full]
// One scenario in one session. To run a set, use run.mjs (it also puts the settings back).
import { MODULE_NAME, featureClasses, getSettings } from '../../lib/settings.js';
import { openSession, openLongChat, waitForApp, PROFILES, IOS_TEST_CONDITION, platformOf } from './harness.mjs';

const args = process.argv.slice(2);
const [engine, scenario] = args.filter(a => !a.startsWith('--'));
const flag = (name) => args.find(a => a.startsWith(`--${name}`));
const profile = flag('profile')?.split('=')[1] ?? 'phone-portrait';
const streamlined = flag('streamlined') ? true : flag('full') ? false : undefined;

const failures = [];
/** Layout height with an on-screen keyboard open: it covers about 43% of any phone or tablet screen. */
const keyboardLayoutHeight = (vp) => Math.round(vp.height * 0.57);
/**
 * Waits until #chat's scroll position holds still for 300ms (at most 3s). Headless engines draw frames
 * slowly on heavy layouts, so the keeper's last correction (after core's own resize shift) can land
 * hundreds of ms after a resize; on a device it lands one frame later.
 */
const chatSettled = (page) => page.evaluate(() => new Promise((resolve) => {
    const chat = document.getElementById('chat');
    let last = chat.scrollTop, still = performance.now();
    const start = still;
    const tick = () => {
        const now = performance.now();
        if (chat.scrollTop !== last) { last = chat.scrollTop; still = now; }
        if (now - still >= 300 || now - start >= 3000) resolve();
        else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}));
const expect = (cond, msg) => { if (!cond) failures.push(msg); };
/** The home screen's #chat scrollTop: now, after the layout gets 80px shorter, and after it is back. */
const homeAfterResize = async (page) => {
    const vp = page.viewportSize();
    const top = () => page.evaluate(() => Math.round(document.getElementById('chat').scrollTop));
    const seen = [await top()];
    await page.setViewportSize({ width: vp.width, height: vp.height - 80 });
    await page.waitForTimeout(500);
    seen.push(await top());
    await page.setViewportSize(vp);
    await page.waitForTimeout(500);
    seen.push(await top());
    return seen;
};
const setClass = (page, cls, on) => page.evaluate(([c, o]) => document.body.classList.toggle(c, o), [cls, on]);
const bodyClasses = (page) => page.evaluate(() => [...document.body.classList].filter(c => c.startsWith('wtm-')));
/**
 * The focused textarea's caret line (measured with a hidden copy of it) and the area where it can be
 * seen: the visual viewport cut down to its nearest scrolling ancestor's box.
 */
const caretLine = (page) => page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLTextAreaElement)) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const m = document.createElement('div');
    for (const p of ['boxSizing', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle']) m.style[p] = cs[p];
    Object.assign(m.style, { position: 'absolute', visibility: 'hidden', left: '-9999px', top: '0', boxSizing: 'content-box', width: (el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) + 'px', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
    m.textContent = el.value.slice(0, el.selectionEnd);
    const s = document.createElement('span');
    s.textContent = '\u200b';
    m.append(s);
    document.body.append(m);
    const top = r.top + parseFloat(cs.borderTopWidth) + s.offsetTop - el.scrollTop;
    const bottom = top + s.offsetHeight;
    m.remove();
    let sc = el.parentElement;
    while (sc && sc !== document.body && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight + 1)) sc = sc.parentElement;
    const vv = window.visualViewport;
    let viewTop = vv?.offsetTop ?? 0;
    let viewBottom = viewTop + (vv?.height ?? innerHeight);
    if (sc && sc !== document.body) {
        const b = sc.getBoundingClientRect();
        viewTop = Math.max(viewTop, b.top + sc.clientTop);
        viewBottom = Math.min(viewBottom, b.top + sc.clientTop + sc.clientHeight);
    }
    return { fieldTop: Math.round(r.top), top: Math.round(top), bottom: Math.round(bottom), viewTop: Math.round(viewTop), viewBottom: Math.round(viewBottom), scroller: sc?.id || sc?.className?.split(' ')[0], scrollTop: Math.round(sc?.scrollTop ?? 0), kb: document.body.classList.contains('wtm-kb-open') };
});

export const scenarios = {
    async boot(page) {
        const env = await page.evaluate(() => ({
            coarse: matchMedia('(pointer: coarse)').matches, screen: [screen.width, screen.height], touch: navigator.maxTouchPoints,
            streamlined: document.body.classList.contains('streamlined-ui'), panel: Boolean(document.getElementById('wtm-feature-topBar')),
        }));
        const classes = await bodyClasses(page);
        const expectedDevice = PROFILES[profile].touch ? `wtm-device-${PROFILES[profile].touch}` : 'wtm-device-desktop';
        expect(classes.includes(expectedDevice), `device class ${expectedDevice} missing: ${classes}`);
        // Exactly the enabled features' classes (featureClasses, the same function the extension uses),
        // plus the always-on model-icon thinking toggle.
        const saved = await page.evaluate((name) => SillyTavern.getContext().extensionSettings[name], MODULE_NAME);
        const expectedFeatures = [...featureClasses(getSettings({ [MODULE_NAME]: structuredClone(saved) })), 'wtm-thinkicon'].sort();
        const actualFeatures = classes.filter(c => !c.startsWith('wtm-device-') && !c.startsWith('wtm-kb')).sort();
        expect(JSON.stringify(actualFeatures) === JSON.stringify(expectedFeatures), `feature classes ${actualFeatures} vs enabled ${expectedFeatures}`);
        expect(env.panel, 'settings drawer missing');
        // Home screen (no chat open; Streamlined hides the input there): nothing below the bottom panel.
        const home = await page.evaluate(() => {
            const shown = ['form_sheld', 'chat'].map(id => document.getElementById(id)).filter(e => e && e.getClientRects().length);
            return { welcome: Boolean(document.querySelector('#chat .welcomePanel')), narrow: innerWidth <= 1000 || document.body.matches('.wtm-device-phone, .wtm-device-tablet'), gap: +(innerHeight - Math.max(...shown.map(e => e.getBoundingClientRect().bottom))).toFixed(2) };
        });
        if (home.welcome && home.narrow) expect(Math.abs(home.gap) <= 0.5, `home screen: ${home.gap}px of page background below the bottom panel`);
        if (home.welcome) {
            const homeScroll = await homeAfterResize(page);
            expect(homeScroll.every(t => t <= 1), `home screen scrolled down after a resize: ${homeScroll}`);
        }
        // Recent chats on the home screen: a faint tint on each, like Streamlined UI's, from Message
        // backgrounds in the full layout; with Streamlined UI on, its own rule decides, not ours.
        const recentBg = () => page.evaluate(() => { const r = document.querySelector('#chat .welcomeRecent .recentChatList .recentChat:not(.hidden)'); return r ? getComputedStyle(r).backgroundColor : null; });
        const recent = { on: await recentBg() };
        if (recent.on !== null) {
            const TINT = 'rgba(255, 255, 255, 0.067)';
            await page.evaluate(() => document.getElementById('wtm-feature-messageBackground').click());
            recent.off = await recentBg();
            await page.evaluate(() => document.getElementById('wtm-feature-messageBackground').click());
            expect(recent.on === TINT, `recent chat background ${recent.on}, expected ${TINT}`);
            if (env.streamlined) expect(recent.off === TINT, `Streamlined UI's recent chat tint changed with Message backgrounds off: ${recent.off}`);
            else expect(recent.off === 'rgba(0, 0, 0, 0)', `recent chat background with Message backgrounds off: ${recent.off}`);
        }
        if (streamlined !== undefined) expect(env.streamlined === streamlined, `layout is not ${streamlined ? 'Streamlined' : 'full'}`);
        return { env, classes, recent };
    },

    async 'layout-top'(page) {
        const topBar = () => page.evaluate(() => {
            const holder = document.getElementById('top-settings-holder');
            const h = holder.getBoundingClientRect();
            const items = [...holder.children].filter(e => e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none')
                .map(e => ({ id: e.id || e.className, r: e.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left);
            // Spacing between neighbouring menu icons (drawers carry Moonlit-style padding, so their boxes touch).
            const icons = [...holder.querySelectorAll(':scope > .drawer .drawer-icon')].map(i => i.getBoundingClientRect()).filter(r => r.width > 0).sort((a, b) => a.left - b.left);
            const iconGaps = icons.slice(1).map((r, i) => Math.round(r.left - icons[i].right));
            // Every button's glyph (its content box, without its own padding), Streamlined UI's Home and
            // downloader included: the space between neighbours is the same all along the bar.
            const glyphs = [...holder.children].filter(e => e.getClientRects().length).map(e => {
                const g = e.matches('#wt-char-menu-btn, #external_import_button') ? e : e.querySelector(':scope .drawer-icon, :scope > i');
                if (!g || !g.getClientRects().length) return null;
                const r = g.getBoundingClientRect(), cs = getComputedStyle(g);
                return { id: e.id, l: r.left + parseFloat(cs.paddingLeft), r: r.right - parseFloat(cs.paddingRight) };
            }).filter(g => g && g.r - g.l > 0).sort((a, b) => a.l - b.l);
            const glyphGaps = glyphs.slice(1).map((g, i) => Math.round(g.l - glyphs[i].r));
            const rows = new Set(items.map(it => Math.round((it.r.top + it.r.bottom) / 2 / 4)));
            // Centered on the screen, not just inside the holder.
            return { ids: items.map(i => i.id), iconGaps, glyphGaps, glyphIds: glyphs.map(g => g.id), holder: [Math.round(h.left), Math.round(h.width)], vw: document.documentElement.clientWidth, left: Math.round(items[0].r.left), right: Math.round(document.documentElement.clientWidth - items.at(-1).r.right), rows: rows.size };
        });
        const tb = await topBar();
        expect(tb.holder[0] <= 1 && tb.holder[1] >= tb.vw - 1, `top bar does not span the screen: ${tb.holder} of ${tb.vw}`);
        expect(Math.abs(tb.left - tb.right) <= 3, `not centered on screen: left ${tb.left} right ${tb.right}`);
        expect(Math.min(...tb.iconGaps) >= 6, `icons too tight: ${tb.iconGaps}`);
        expect(Math.max(...tb.glyphGaps) - Math.min(...tb.glyphGaps) <= 2, `uneven top bar spacing: ${tb.glyphGaps} (${tb.glyphIds})`);
        expect(tb.rows === 1, `top bar items on ${tb.rows} rows`);

        // Drawers keep their position with the feature on and off.
        await page.click('#persona-management-button .drawer-toggle');
        await page.waitForTimeout(800);
        const drawerRect = () => page.evaluate(() => { const r = document.querySelector('#persona-management-button .drawer-content').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; });
        const onRect = await drawerRect();
        await setClass(page, 'wtm-topbar', false);
        const offRect = await drawerRect();
        await setClass(page, 'wtm-topbar', true);
        // With the feature on the drawer is on screen. It matches core's placement whenever that is on
        // screen too; on iPad landscape core's iOS block anchors a screen-wide drawer inside the narrow
        // centered holder, pushing it past the right edge, and the full-width holder fixes that.
        const vw = page.viewportSize().width;
        const onScreen = (r) => r[0] >= -1 && r[0] + r[1] <= vw + 1;
        expect(onScreen(onRect), `drawer off screen with the centered top bar: ${onRect} (screen ${vw})`);
        if (onScreen(offRect)) expect(Math.abs(onRect[0] - offRect[0]) <= 1 && Math.abs(onRect[1] - offRect[1]) <= 1, `drawer moved: on ${onRect} off ${offRect}`);
        await page.click('#persona-management-button .drawer-toggle');
        await page.waitForTimeout(500);

        const computed = () => page.evaluate(() => ({
            transition: [...document.querySelectorAll('.drawer-content')].filter(e => e.parentElement?.getClientRects().length).map(e => getComputedStyle(e).transitionDuration).join(','),
            appearance: getComputedStyle(document.querySelector('input[type=number]')).appearance,
            spin: getComputedStyle(document.querySelector('input[type=number]'), '::-webkit-inner-spin-button').getPropertyValue('-webkit-appearance'),
            scrollbar: getComputedStyle(document.getElementById('chat')).scrollbarWidth,
            narrow: matchMedia('(max-width: 1000px)').matches,
        }));
        const on = await computed();
        for (const c of ['wtm-noanim', 'wtm-nospin', 'wtm-noscrollbars']) await setClass(page, c, false);
        const off = await computed();
        for (const c of ['wtm-noanim', 'wtm-nospin', 'wtm-noscrollbars']) await setClass(page, c, true);
        expect(on.transition.split(',').every(t => t.trim() === '0s'), `transition not removed: ${on.transition}`);
        expect(off.transition !== on.transition, 'transition unchanged when off');
        expect(on.appearance === 'textfield', `number appearance ${on.appearance}`);
        // WebKit already defaults number inputs to textfield; there the spin button is what changes.
        if (engine === 'webkit') expect(on.spin === 'none' || on.spin === '', `spin button appearance ${on.spin}`);
        else expect(off.appearance !== 'textfield', 'number appearance unchanged when off');
        if (on.scrollbar !== undefined) {
            if (on.narrow) expect(on.scrollbar === 'none', `scrollbar-width ${on.scrollbar} on a narrow screen`);
            else expect(on.scrollbar === off.scrollbar, `scrollbar-width changed on a wide screen: ${off.scrollbar} -> ${on.scrollbar}`);
        }
        return { tb, onRect, offRect, on, off };
    },

    async 'layout-input'(page) {
        await openLongChat(page);
        const m = await page.evaluate(() => {
            const R = s => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
            const send = document.getElementById('send_but').getBoundingClientRect();
            const hit = document.elementFromPoint(send.left + send.width / 2, send.top + send.height / 2);
            return {
                narrow: matchMedia('(max-width: 1000px)').matches,
                touchDevice: document.body.matches('.wtm-device-phone, .wtm-device-tablet'),
                nonQR: R('#nonQRFormItems'), ta: R('#send_textarea'), left: R('#leftSendForm'), right: R('#rightSendForm'), qr: R('#qr--bar'),
                wrap: getComputedStyle(document.querySelector('#qr--bar > .qr--buttons')).flexWrap,
                sendHit: Boolean(hit && hit.closest('#send_but')),
                // The seam between the chat and the input: no gap, no border line.
                icons: [...document.querySelectorAll('#leftSendForm > div, #rightSendForm > div')].filter(e => e.offsetParent).map(e => ({ id: e.id, font: parseFloat(getComputedStyle(e).fontSize), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) })),
                qrBelow: document.getElementById('form_sheld').getBoundingClientRect().bottom - document.getElementById('qr--bar').getBoundingClientRect().bottom,
                // Nothing below the input panel: the chat column and the input reach the bottom of the page.
                bottomGap: { sheld: innerHeight - document.getElementById('sheld').getBoundingClientRect().bottom, form: innerHeight - document.getElementById('form_sheld').getBoundingClientRect().bottom },
                seam: (() => { const c = document.getElementById('chat'); return { gap: document.getElementById('form_sheld').getBoundingClientRect().top - c.getBoundingClientRect().bottom, border: parseFloat(getComputedStyle(c).borderBottomWidth) }; })(),
            };
        });
        // Core's script progress (a slash command run from the message box): one straight bar along the
        // top edge of the whole input panel, in core's colours, instead of the text box's own top border.
        const bar = () => page.evaluate(() => {
            const f = document.getElementById('send_form'), b = getComputedStyle(f, '::before');
            // The bar is placed against the panel itself only if the panel is positioned.
            // Drawn width: the bar's box times its horizontal scale.
            const scale = b.transform === 'none' ? 1 : new DOMMatrix(b.transform).a;
            return { formPos: getComputedStyle(f).position, content: b.content, w: parseFloat(b.width) * scale, h: parseFloat(b.height), top: b.top, left: b.left, borderTop: parseFloat(getComputedStyle(f).borderTopWidth), color: b.backgroundColor, opacity: parseFloat(b.opacity), formW: f.getBoundingClientRect().width, taTop: getComputedStyle(document.getElementById('send_textarea')).borderTopColor };
        });
        await page.evaluate(() => { const t = document.getElementById('send_textarea'); t.value = '/delay 600 | /delay 600 | /delay 600'; t.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send_but').click(); });
        // Engines start the script at different moments: wait for each state rather than for set times.
        const until = async (test, ms) => { let last; for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(50)) { last = await bar(); if (test(last)) break; } return last; };
        const progMid = await until(b => b.w > 1 && b.w < b.formW - 1, 3000);
        const progDone = await until(b => b.color === 'rgb(81, 163, 81)' && Math.abs(b.w - b.formW) <= 1, 4000);
        const progGone = await until(b => b.w === 0 || b.opacity === 0, 4000);
        // Positioned against the panel, over its top border, from its outer left edge.
        expect(progMid.content !== 'none' && progMid.formPos !== 'static' && progMid.h === 3 && parseFloat(progMid.top) === -progMid.borderTop && parseFloat(progMid.left) === -progMid.borderTop, `progress bar not at the panel's top edge: ${JSON.stringify(progMid)}`);
        expect(progMid.w > 0 && progMid.w < progMid.formW - 1 && progMid.color === 'rgb(146, 190, 252)', `progress mid-run: ${progMid.w}/${progMid.formW} ${progMid.color}`);
        expect(progMid.taTop === 'rgba(0, 0, 0, 0)', `text box still draws its own progress border: ${progMid.taTop}`);
        expect(Math.abs(progDone.w - progDone.formW) <= 1 && progDone.color === 'rgb(81, 163, 81)', `progress when done: ${progDone.w}/${progDone.formW} ${progDone.color}`);
        expect(progGone.w === 0 || progGone.opacity === 0, `progress bar left on screen: ${JSON.stringify(progGone)}`);
        await page.evaluate(() => { const t = document.getElementById('send_textarea'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); });

        if (m.narrow) {
            // One row: left buttons, text box, send button, vertically centered on each other.
            const mid = (b) => (b.t + b.b) / 2;
            expect(Math.abs(mid(m.left) - mid(m.ta)) <= 3 && Math.abs(mid(m.right) - mid(m.ta)) <= 3, `not one row: left ${mid(m.left)}, text ${mid(m.ta)}, right ${mid(m.right)}`);
            expect(m.left.r <= m.ta.l + 1 && m.ta.r <= m.right.l + 1, 'order is not left buttons, text box, send');
            // At the edges, inside the row's 10px side padding.
            expect(Math.abs(m.left.l - m.nonQR.l - 10) <= 2 && Math.abs(m.nonQR.r - m.right.r - 10) <= 2, `button groups not at the edges: left ${m.left.l - m.nonQR.l}, right ${m.nonQR.r - m.right.r}`);
            expect(m.qr.t >= m.nonQR.b - 1, `QR bar (top ${m.qr.t}) not below the input (bottom ${m.nonQR.b})`);
            if (streamlined) expect(m.qr.h <= 39, `QR bar ${m.qr.h}px tall, more than one row`);
            expect(m.icons.every(i => i.font === 16), `input icons not 16px: ${JSON.stringify(m.icons)}`);
            expect(m.icons.every(i => i.w >= 24 && i.h >= 24), `input buttons too small to tap: ${JSON.stringify(m.icons)}`);
            expect(m.qrBelow >= 8, `only ${m.qrBelow}px under the QR bar`);
        } else {
            expect(m.qr.b <= m.nonQR.t + 1, 'wide screen: QR bar should stay above the input as in core');
        }
        if (streamlined === false) expect(m.wrap === 'nowrap', `quick-reply-ext one-row rule lost: ${m.wrap}`);
        expect(m.sendHit, 'send button is covered');
        // Square corners at the screen edge (a rounded screen clips them anyway), and no highlight while typing.
        const look = () => page.evaluate(() => { const f = getComputedStyle(document.getElementById('send_form')); return { radii: [f.borderTopLeftRadius, f.borderTopRightRadius, f.borderBottomRightRadius, f.borderBottomLeftRadius].join(' '), border: f.borderTopColor, outline: f.outlineStyle === 'none' ? 'none' : `${f.outlineStyle} ${f.outlineWidth} ${f.outlineColor}` }; });
        await page.evaluate(() => document.activeElement?.blur());
        await page.waitForTimeout(200);
        const idleLook = await look();
        await page.focus('#send_textarea');
        await page.waitForTimeout(200);
        const focusLook = await look();
        await page.evaluate(() => document.activeElement?.blur());
        if (m.narrow || m.touchDevice) expect(idleLook.radii === '0px 0px 0px 0px', `input panel corners ${idleLook.radii}`);
        if (m.touchDevice) expect(focusLook.border === idleLook.border && focusLook.outline === idleLook.outline, `input panel highlighted while typing: ${JSON.stringify(focusLook)} vs idle ${JSON.stringify(idleLook)}`);
        if (m.narrow || m.touchDevice) expect(Math.abs(m.bottomGap.sheld) <= 0.5 && Math.abs(m.bottomGap.form) <= 0.5, `page background below the input: ${JSON.stringify(m.bottomGap)}`);
        expect(Math.abs(m.seam.gap) <= 0.5 && m.seam.border === 0, `seam above the input: gap ${m.seam.gap}, chat border ${m.seam.border}`);
        return m;
    },

    async 'message-bg'(page) {
        await openLongChat(page);
        const styles = ['flatchat', 'bubblechat', 'documentstyle'];
        const read = () => page.evaluate(() => {
            const theme = getComputedStyle(document.body);
            const norm = (c) => { const d = document.createElement('div'); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; };
            const pick = (user) => { const m = document.querySelector(`#chat .mes[is_user="${user}"]`); if (!m) return null; const b = getComputedStyle(m.querySelector('.mes_block')); const r = getComputedStyle(m); return { block: b.backgroundColor, radius: b.borderTopLeftRadius, row: r.backgroundColor, rowShadow: r.boxShadow }; };
            return { bot: pick('false'), user: pick('true'), botTint: norm(theme.getPropertyValue('--SmartThemeBotMesBlurTintColor')), userTint: norm(theme.getPropertyValue('--SmartThemeUserMesBlurTintColor')) };
        });
        const original = await page.evaluate((list) => list.filter(c => document.body.classList.contains(c)), styles);
        const out = {};
        for (const style of styles) {
            await page.evaluate(([list, c]) => { for (const x of list) document.body.classList.remove(x); document.body.classList.add(c); }, [styles, style]);
            await page.waitForTimeout(200);
            const r = out[style] = await read();
            for (const who of ['bot', 'user']) {
                const m = r[who];
                if (!m) continue;
                expect(m.block === r[`${who}Tint`] && m.radius === '15px', `${style} ${who}: block ${m.block} (${m.radius}) instead of ${r[`${who}Tint`]}`);
                expect(m.row === 'rgba(0, 0, 0, 0)' && m.rowShadow === 'none', `${style} ${who}: message row keeps ${m.row} / ${m.rowShadow}`);
            }
            // The same space left and right of every message, scrollbar or not (Document style keeps its
            // own 30px right gutter).
            if (style !== 'documentstyle') {
                const sides = out[`${style}Sides`] = await page.evaluate(() => {
                    const c = document.getElementById('chat').getBoundingClientRect();
                    return [...document.querySelectorAll('#chat .mes[mesid]')].slice(-4).map(m => { const b = m.querySelector('.mes_block').getBoundingClientRect(); return [Math.round((b.left - c.left) * 10) / 10, Math.round((c.right - b.right) * 10) / 10]; });
                });
                for (const [l, r] of sides) expect(l >= 6 && Math.abs(l - r) <= 1, `${style}: message sides ${l}px / ${r}px, expected equal and at least 6px`);
            }
            // The last message's swipe arrow and counter sit inside its background, below its text.
            const sw = out[`${style}Swipes`] = await page.evaluate(() => {
                const mes = document.querySelector('#chat .last_mes');
                const R = (e) => { if (!e || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
                const text = mes.querySelector('.mes_text'), pad = parseFloat(getComputedStyle(text).paddingBottom);
                return { block: R(mes.querySelector('.mes_block')), parts: [R(mes.querySelector('.swipe_right')), R(mes.querySelector('.swipes-counter')), R(mes.querySelector('.swipe_left'))].filter(Boolean), textBottom: R(text).b - pad,
                    arrow: R(mes.querySelector('.swipe_right')), arrowFont: parseFloat(getComputedStyle(mes.querySelector('.swipe_right')).fontSize) };
            });
            // The arrow sits a fixed 8px inside the bubble's corner, at a size that suits the bubble.
            if (sw.arrow) expect(Math.abs(sw.block.r - sw.arrow.r - 8) <= 1 && sw.arrowFont === 16, `${style}: swipe arrow ${(sw.block.r - sw.arrow.r).toFixed(1)}px inside the bubble (want 8), ${sw.arrowFont}px (want 16)`);
            for (const p of sw.parts) {
                const b = sw.block;
                expect(p.l >= b.l - 1 && p.r <= b.r + 1 && p.t >= b.t - 1 && p.b <= b.b + 1, `${style}: swipe control ${JSON.stringify(p)} outside the message background ${JSON.stringify(b)}`);
                expect(p.t >= sw.textBottom - 1, `${style}: swipe control (top ${p.t}) over the message text (bottom ${sw.textBottom})`);
            }
        }
        await page.evaluate(() => document.getElementById('wtm-feature-messageBackground').click());
        out.off = await read();
        expect(out.off.bot?.radius !== '15px', 'block still rounded with the feature off');
        await page.evaluate(() => document.getElementById('wtm-feature-messageBackground').click());
        await page.evaluate(([list, keep]) => { for (const x of list) document.body.classList.remove(x); for (const x of keep) document.body.classList.add(x); }, [styles, original]);
        await page.waitForTimeout(2500);
        return out;
    },

    async 'message-header'(page) {
        await openLongChat(page);
        // This check needs the pill switch on (the restore puts the operator's own choice back).
        await page.evaluate(() => { const box = document.getElementById('wtm-feature-messageMeta'); if (!box.checked) box.click(); });
        // The operator keeps numbers and token counts off: show them in this page only, no settings write.
        await page.evaluate(() => document.body.classList.remove('no-mesIDDisplay', 'no-tokenCount'));
        await page.evaluate(() => document.querySelector('#chat .mes.wtm-has-think')?.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(800);
        const out = {};
        out.pill = await page.evaluate(() => {
            const rows = [];
            for (const mes of [...document.querySelectorAll('#chat .mes')].slice(-6)) {
                const R = (e) => e.getBoundingClientRect();
                const badge = mes.querySelector('.ch_name .wtm-mes-meta'), name = mes.querySelector('.name_text');
                const id = badge?.querySelector('.wtm-mes-id'), tok = badge?.querySelector('.wtm-mes-tokens');
                rows.push({
                    mesid: mes.getAttribute('mesid'), badge: Boolean(badge),
                    left: badge ? R(badge).right <= R(name).left + 1 : false,
                    midDiff: badge ? Math.abs((R(badge).top + R(badge).bottom) / 2 - (R(name).top + R(name).bottom) / 2) : null,
                    stacked: id && tok && tok.textContent ? R(id).bottom <= R(tok).top + 1 : null,
                    idText: id?.textContent, coreIdShown: getComputedStyle(mes.querySelector('.mesAvatarWrapper .mesIDDisplay')).display !== 'none',
                    smaller: badge ? parseFloat(getComputedStyle(badge).fontSize) < parseFloat(getComputedStyle(name).fontSize) : null,
                });
            }
            return rows;
        });
        for (const r of out.pill) {
            expect(r.badge && r.left, `#${r.mesid}: pill missing or not left of the name`);
            expect(r.midDiff <= 2, `#${r.mesid}: pill not centered on the name (${r.midDiff}px)`);
            expect(r.stacked !== false, `#${r.mesid}: number and tokens not stacked`);
            expect(r.idText === `#${r.mesid}`, `#${r.mesid}: pill says ${r.idText}`);
            expect(!r.coreIdShown && r.smaller, `#${r.mesid}: core's number still shown, or pill text not smaller`);
        }
        const state = () => page.evaluate(() => {
            const mes = document.querySelector('#chat .mes.wtm-has-think');
            const icon = mes.querySelector('.wtm-think-toggle'), details = mes.querySelector('.mes_reasoning_details');
            return {
                open: details.open, expanded: icon.getAttribute('aria-expanded'), tip: icon.querySelector('title')?.textContent,
                headerShown: mes.querySelector('.mes_reasoning_header').getClientRects().length > 0,
                thinkingShown: mes.querySelector('.mes_reasoning').getClientRects().length > 0,
                actionsShown: mes.querySelector('.mes_reasoning_copy').getClientRects().length > 0,
                labelHidden: getComputedStyle(document.querySelector('label[for="messageModelIconEnabled"]')).display === 'none',
                plainIcons: [...document.querySelectorAll('#chat .mes:not(.wtm-has-think) .timestamp-icon')].map(i => i.getAttribute('role')),
            };
        });
        out.row = await page.evaluate(() => {
            const mes = document.querySelector('#chat .mes.wtm-has-think');
            const mid = (e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
            const block = mes.querySelector('.mes_block').getBoundingClientRect(), icon = mes.querySelector('.wtm-think-toggle').getBoundingClientRect();
            return { nameIcon: Math.abs(mid(mes.querySelector('.name_text')) - mid(mes.querySelector('.wtm-think-toggle'))), inside: icon.right <= block.right && icon.left >= block.left };
        });
        expect(out.row.nameIcon <= 4 && out.row.inside, `model icon not on the name row: ${JSON.stringify(out.row)}`);
        const icon = page.locator('#chat .mes.wtm-has-think .wtm-think-toggle').first();
        out.closed = await state();
        expect(!out.closed.open && !out.closed.headerShown && !out.closed.thinkingShown, `closed: ${JSON.stringify(out.closed)}`);
        expect(out.closed.expanded === 'false' && /^Show thinking/.test(out.closed.tip), `closed label: ${out.closed.expanded} / ${out.closed.tip}`);
        expect(out.closed.labelHidden, 'Model Icons option still in User Settings');
        expect(out.closed.plainIcons.every(r => r === null), 'icon without thinking became a button');
        await icon.click();
        await page.waitForTimeout(300);
        out.opened = await state();
        expect(out.opened.open && out.opened.thinkingShown && !out.opened.headerShown && out.opened.actionsShown, `after click: ${JSON.stringify(out.opened)}`);
        expect(out.opened.expanded === 'true' && /^Hide thinking/.test(out.opened.tip), `open label: ${out.opened.expanded} / ${out.opened.tip}`);
        await icon.focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
        out.keyClosed = (await state()).open;
        expect(out.keyClosed === false, 'Enter did not close the thinking');
        await page.keyboard.press(' ');
        await page.waitForTimeout(300);
        out.spaceOpened = (await state()).open;
        expect(out.spaceOpened === true, 'Space did not open the thinking');
        await icon.click();
        // Idle: nothing in the chat should keep changing once the page settles.
        out.idleMutations = await page.evaluate(() => new Promise((done) => {
            let n = 0;
            const o = new MutationObserver((list) => { n += list.length; });
            setTimeout(() => {
                o.observe(document.getElementById('chat'), { subtree: true, childList: true, attributes: true, characterData: true });
                setTimeout(() => { o.disconnect(); done(n); }, 2000);
            }, 500);
        }));
        expect(out.idleMutations === 0, `${out.idleMutations} chat mutations while idle`);
        // Editing the message keeps the icon as the toggle: core's row stays hidden.
        await page.evaluate(() => document.querySelector('#chat .mes.wtm-has-think .mes_edit').click());
        await page.waitForTimeout(600);
        out.editing = await state();
        await icon.click();
        await page.waitForTimeout(300);
        const editOpened = await state();
        out.editing = { closedHeader: out.editing.headerShown, openedHeader: editOpened.headerShown, opened: editOpened.open, actions: editOpened.actionsShown, textarea: await page.locator('#curEditTextarea').count() };
        expect(out.editing.textarea === 1, 'edit box did not open');
        expect(!out.editing.closedHeader && !out.editing.openedHeader && out.editing.opened && out.editing.actions, `while editing: ${JSON.stringify(out.editing)}`);
        await icon.click();
        await page.evaluate(() => document.querySelector('#chat .mes.wtm-has-think .mes_edit_cancel').click());
        await page.waitForTimeout(400);
        // A theme with Model Icons off (applyTheme: power_user off, then switchIcons) is overridden: the icon
        // comes straight back, through core's own checkbox handler.
        out.themeOff = await page.evaluate(async () => {
            const pu = SillyTavern.getContext().powerUserSettings, box = document.getElementById('messageModelIconEnabled');
            pu.timestamp_model_icon = false;
            document.body.classList.add('no-modelIcons');
            box.checked = false;
            await new Promise(r => setTimeout(r, 300));
            const icon = document.querySelector('#chat .mes.wtm-has-think .wtm-think-toggle');
            const r = { setting: pu.timestamp_model_icon, cls: document.body.classList.contains('no-modelIcons'), box: box.checked, icon: Boolean(icon && icon.getClientRects().length) };
            if (!r.setting || r.cls) { pu.timestamp_model_icon = true; document.body.classList.remove('no-modelIcons'); box.checked = true; } // never leave it off
            return r;
        });
        expect(out.themeOff.setting && !out.themeOff.cls && out.themeOff.box && out.themeOff.icon, `Model Icons left off after a theme turned them off: ${JSON.stringify(out.themeOff)}`);
        // Document style hides the whole name row, icon included: core's own "Thought for..." row stays.
        out.documentstyle = await page.evaluate(() => {
            document.body.classList.add('documentstyle');
            const mes = document.querySelector('#chat .mes.wtm-has-think');
            const shown = (e) => Boolean(e && e.getClientRects().length);
            const r = { header: shown(mes.querySelector('.mes_reasoning_header')), details: shown(mes.querySelector('.mes_reasoning_details')), chevron: shown(mes.querySelector('.wtm-think-chevron')) };
            document.body.classList.remove('documentstyle');
            return r;
        });
        expect(out.documentstyle.header && out.documentstyle.details && !out.documentstyle.chevron, `thinking unreachable in Document style: ${JSON.stringify(out.documentstyle)}`);
        // The header row: message buttons either fit beside the name group (timestamp not cut short) or
        // move to their own line, on the left. Never overlapping.
        const header = () => page.evaluate(() => [...document.querySelectorAll('#chat .mes')].slice(-6).map((mes) => {
            const R = (e) => e.getBoundingClientRect();
            const row = mes.querySelector('.ch_name'), group = row.querySelector(':scope > .flex-container'), buttons = row.querySelector(':scope > .mes_buttons'), ts = row.querySelector('.timestamp');
            const g = R(group), b = R(buttons), r = R(row);
            if (!b.width) return { mesid: mes.getAttribute('mesid'), skip: true };
            const below = b.bottom <= g.top + 1; // moved: on its own line above the name group
            const gap = below ? g.top - b.bottom : null;
            const nameBox = R(row.querySelector('.name_text')), last = row.querySelector('.wtm-think-chevron') ?? ts;
            return { mesid: mes.getAttribute('mesid'), below, overlap: !below && b.left < R(last).right - 0.5, leftAligned: Math.abs(b.left - r.left) <= 2, gap, sameLine: b.top < g.bottom && b.bottom > g.top, truncated: ts.scrollWidth > ts.clientWidth + 1 && !below, nameLeft: nameBox.left };
        }));
        const checkHeader = (rows, tag) => {
            for (const h of rows) {
                if (h.skip) continue;
                expect(!h.overlap, `${tag} #${h.mesid}: buttons overlap the name row`);
                expect(!h.below || h.leftAligned, `${tag} #${h.mesid}: buttons moved up but not on the left`);
                expect(!h.below || h.gap >= 6, `${tag} #${h.mesid}: only ${h.gap}px between the buttons and the name`);
                expect(h.below || h.sameLine, `${tag} #${h.mesid}: buttons neither beside nor above the name`);
                expect(!h.truncated, `${tag} #${h.mesid}: timestamp cut short while the buttons share its line`);
            }
        };
        out.header = await header();
        checkHeader(out.header, 'as is');
        await page.evaluate(() => { for (const b of [...document.querySelectorAll('#chat .mes .mes_block')].slice(-6)) b.style.maxWidth = '250px'; });
        await page.waitForTimeout(200);
        out.narrow = await header();
        checkHeader(out.narrow, 'narrow');
        expect(out.narrow.some(h => h.below), 'squeezed to 250px, no message moved its buttons up');
        await page.evaluate(() => { for (const b of document.querySelectorAll('#chat .mes .mes_block')) b.style.removeProperty('max-width'); });
        await page.locator('#chat .mes .ch_name').last().scrollIntoViewIfNeeded();
        await page.evaluate(() => document.getElementById('wtm-feature-messageMeta').click());
        await page.waitForTimeout(400);
        out.off = await page.evaluate(() => {
            const mes = document.querySelector('#chat .mes.reasoning');
            return { pills: document.querySelectorAll('.wtm-mes-meta').length, coreId: getComputedStyle(mes.querySelector('.mesIDDisplay')).display !== 'none' };
        });
        expect(out.off.pills === 0 && out.off.coreId, `pill switched off: ${JSON.stringify(out.off)}`);
        await page.evaluate(() => document.getElementById('wtm-feature-messageMeta').click());
        await page.waitForTimeout(2500);
        return out;
    },

    async 'world-info'(page) {
        await page.click('#WIDrawerIcon');
        await page.waitForTimeout(900);
        const read = () => page.evaluate(() => {
            const R = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; };
            const picker = document.getElementById('WIMultiSelector'), pin = document.getElementById('WI_panel_pin_div'), row = pin.parentElement;
            const h3 = row.querySelector(':scope > h3'), wim = document.getElementById('wim-toolbar-button');
            const block = document.querySelector('#wiTopBlock > .range-block:has(> .inline-drawer)');
            const bar = block.querySelector('.inline-drawer-header'), select = document.getElementById('world_info');
            const wi = document.getElementById('WorldInfo'), del = document.getElementById('world_popup_delete');
            const label = picker.querySelector('.wtm-wi-count');
            return {
                home: picker.parentElement?.id === 'wiTopBlock', picker: R(picker), title: R(h3), wim: R(wim), row: R(row),
                wimAfterPicker: wim ? picker.nextElementSibling === wim : null,
                blockShown: Boolean(R(block)), bar: R(bar), barText: bar.innerText.replace(/\s+/g, ' ').trim(),
                titleShown: Boolean(R(block.querySelector('.range-block-title'))), selectId: select?.id,
                native: !select.classList.contains('select2-hidden-accessible'), selected: select.selectedOptions.length,
                label: label && R(label) ? label.textContent : null, selectBox: R(select), labelBox: R(label),
                hiddenText: [select, ...select.options].every(e => { const c = getComputedStyle(e); return /rgba\(0, 0, 0, 0\)|transparent/.test(c.webkitTextFillColor || c.color); }),
                editorRow: R(document.getElementById('world_editor_select').parentElement),
                overflow: wi.scrollWidth - wi.clientWidth, delRight: R(del)?.r, wiRight: R(wi).r,
                delRowScrolls: (() => { const row = del.parentElement; return /auto|scroll/.test(getComputedStyle(row).overflowX) && row.scrollWidth > row.clientWidth; })(),
                adv: R(document.getElementById('wi-advanced-options-toggle')),
            };
        });
        const out = { on: await read() };
        const m = out.on;
        const mid = (b) => (b.t + b.b) / 2;
        // The picker stays where core puts it: its own line under the title, above the activation bar,
        // with World Info Monitor's button right after it on that line, whatever the width.
        expect(m.home && m.picker, 'picker moved out of its place at the top of the activation block');
        if (m.picker) {
            expect(m.picker.t >= m.title.b - 1, `picker (top ${m.picker.t}) not below the title (bottom ${m.title.b})`);
            if (m.bar) expect(m.picker.b <= m.bar.t + 1, `picker (bottom ${m.picker.b}) not above the activation bar (top ${m.bar.t})`);
            expect(m.picker.w >= 6 * 15, `picker only ${m.picker.w}px wide`);
        }
        // World Info Monitor lays out its button on the picker's line, at the picker box's height.
        const wimBeside = (r, tag) => {
            if (!r.wim) return;
            expect(r.wimAfterPicker, `${tag}: World Info Monitor button is not right after the picker`);
            expect(r.wim.l >= r.picker.r - 1 && r.wim.t >= r.picker.t - 1 && r.wim.b <= r.picker.b + 1, `${tag}: World Info Monitor button ${JSON.stringify(r.wim)} not beside the picker ${JSON.stringify(r.picker)}`);
            expect(r.wim.r <= r.wiRight + 1, `${tag}: World Info Monitor button (right ${r.wim.r}) past the menu (right ${r.wiRight})`);
        };
        wimBeside(m, 'compact');
        if (m.adv) {
            // Streamlined's Advanced Options toggle floats over the title row: nothing may run under it.
            const hit = (a, b) => a && b && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
            for (const [name, box] of [['title', m.title], ['picker', m.picker], ['World Info Monitor button', m.wim]]) {
                expect(!hit(m.adv, box), `${name} runs under Streamlined's Advanced Options toggle`);
            }
        }
        // Desktop's tag picker (select2) shows the names itself; the label is for the browser's own picker.
        if (!m.native) expect(m.label === null, `"${m.label}" label drawn over the desktop tag picker`);
        if (m.native) {
            expect(m.label === `Active Items: ${m.selected}`, `picker label "${m.label}", ${m.selected} selected`);
            expect(m.labelBox && Math.abs(mid(m.labelBox) - mid(m.selectBox)) <= 2, 'label not over the picker');
            expect(m.hiddenText, "the picker's own text still shows under the label");
        }
        if (m.blockShown) {
            expect(m.barText === 'Global Activation Options' && !m.titleShown, `bar: "${m.barText}" (title shown ${m.titleShown})`);
            expect(Math.abs(m.bar.w - m.row.w) <= 12, `bar ${m.bar.w}px, menu ${m.row.w}px`);
            expect(m.editorRow.t - m.bar.b <= 12, `${m.editorRow.t - m.bar.b}px between the bar and the lorebook row`);
        }
        // The delete button is on screen, or its row scrolls to it (the row cannot shrink further).
        expect(m.overflow <= 1 && (m.delRight <= m.wiRight + 1 || m.delRowScrolls), `World Info scrolls sideways by ${m.overflow}px; delete button right ${m.delRight}, menu right ${m.wiRight}`);
        // Scrolling: with a lorebook open, the menu scrolls up and down only; an entry too wide for it
        // scrolls sideways by itself. (Opening a book in the editor only reads it.)
        // Prefer a book with an entry whose Depth box core hides (position not "at Depth"); up to five tried.
        const books = await page.evaluate(() => [...document.querySelectorAll('#world_editor_select option')].filter(o => o.value !== '').slice(0, 5).map(o => o.value));
        for (const book of books) {
            await page.selectOption('#world_editor_select', book);
            await page.waitForTimeout(2000);
            if (await page.evaluate(() => Boolean(document.querySelector('#world_popup_entries_list input[name="depth"][style*="visibility: hidden"]')))) break;
        }
        const book = books[0];
        if (book !== undefined) {
            out.scroll = await page.evaluate(() => {
                const wi = document.getElementById('WorldInfo');
                const rowSel = '#WorldInfo > .flex-container:has(> #WI_panel_pin_div), #world_popup > .flex-container';
                const sideways = [...wi.querySelectorAll('*'), wi].filter(e => /auto|scroll/.test(getComputedStyle(e).overflowX) && !e.closest('.world_entry') && !e.matches('textarea, select') && !e.matches(rowSel))
                    .map(e => e.id || e.className);
                const entry = wi.querySelector('#world_popup_entries_list .world_entry');
                if (!entry) return { sideways, entry: false };
                const header = entry.querySelector('.inline-drawer-header');
                header.style.minWidth = '1200px';
                const r = { sideways, entry: true, entryScrolls: entry.scrollWidth > entry.clientWidth && /auto|scroll/.test(getComputedStyle(entry).overflowX), menuWide: wi.scrollWidth - wi.clientWidth, entryInside: entry.getBoundingClientRect().right <= wi.getBoundingClientRect().right + 1 };
                header.style.removeProperty('min-width');
                // Field labels in entry headers (shown on narrow screens): no label without its field.
                const shown = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
                r.orphans = [];
                for (const control of wi.querySelectorAll('#world_popup_entries_list .WIEnteryHeaderControls > .world_entry_form_control')) {
                    const label = control.querySelector(':scope > label');
                    const field = control.querySelector(':scope > input, :scope > select');
                    if (shown(label) && !shown(field)) r.orphans.push(label.textContent.trim());
                }
                // Every row has the expand bar's width (the #wi-holder box); a row needing more scrolls itself.
                const holder = document.getElementById('wi-holder').getBoundingClientRect();
                const rows = [...wi.querySelectorAll(rowSel), document.getElementById('wiTopBlock'), document.getElementById('world_popup_entries_list')];
                r.rows = rows.map(e => { const b = e.getBoundingClientRect(); return { row: e.id || e.firstElementChild?.id || e.className, l: Math.round(b.left - holder.left), r: Math.round(holder.right - b.right), scrolls: /auto|scroll/.test(getComputedStyle(e).overflowX) }; });
                // The lorebook row: one line; the book dropdown shrinks first, to no less than 6em; the row only
                // scrolls once the dropdown is at that floor.
                const booksRow = document.getElementById('world_editor_select').parentElement, pick = document.getElementById('world_editor_select');
                const kids = [...booksRow.children].filter(k => k.getClientRects().length && k.getBoundingClientRect().width > 2);
                const em = parseFloat(getComputedStyle(pick).fontSize);
                r.booksRow = { spread: (() => { const mids = kids.map(k => { const b = k.getBoundingClientRect(); return (b.top + b.bottom) / 2; }); return Math.round(Math.max(...mids) - Math.min(...mids)); })(),
                    pickEm: +((document.querySelector('#world_editor_select ~ .select2-container') ?? pick).getBoundingClientRect().width / em).toFixed(2),
                    slack: Math.round(booksRow.getBoundingClientRect().right - parseFloat(getComputedStyle(booksRow).paddingRight) - Math.max(...kids.map(k => k.getBoundingClientRect().right))), overflow: booksRow.scrollWidth - booksRow.clientWidth,
                    labels: [...booksRow.querySelectorAll(':scope > small, #world_create_button > span')].map(e => e.getBoundingClientRect().width > 2) };
                const tools = wi.querySelector('#world_popup > .flex-container');
                const filler = document.createElement('div');
                filler.style.cssText = 'min-width: 1200px; height: 1px; flex: 0 0 auto';
                tools.append(filler);
                r.wideRow = { scrolls: tools.scrollWidth > tools.clientWidth, menuWide: wi.scrollWidth - wi.clientWidth, inside: tools.getBoundingClientRect().right <= holder.right + 1 };
                filler.remove();
                return r;
            });
            for (const row of out.scroll.rows) {
                expect(Math.abs(row.l) <= 1 && Math.abs(row.r) <= 1, `row ${row.row} is not the bar's width (left ${row.l}, right ${row.r})`);
            }
            const br = out.scroll.booksRow;
            expect(br.spread <= 4, `lorebook row wraps (${br.spread}px between its items' centers)`);
            expect(br.pickEm >= 5.9, `book dropdown squeezed to ${br.pickEm}em`);
            expect(br.overflow > 1 || br.slack <= 2, `book dropdown leaves ${br.slack}px of the row unused`);
            expect(br.overflow <= 1 || br.pickEm <= 6.2, `lorebook row scrolls (${br.overflow}px) while the dropdown is still ${br.pickEm}em`);
            expect(br.overflow <= 1 || br.labels.every(v => !v), `lorebook row scrolls while "New"/"or" still take room`);
            for (const row of out.scroll.rows.slice(0, 3)) expect(row.scrolls, `row ${row.row} cannot scroll sideways`);
            expect(out.scroll.wideRow.scrolls && out.scroll.wideRow.menuWide <= 1 && out.scroll.wideRow.inside, `too-wide row: ${JSON.stringify(out.scroll.wideRow)}`);
            expect(out.scroll.sideways.length === 0, `parts of the menu can scroll sideways: ${out.scroll.sideways.join(', ')}`);
            expect(!out.scroll.orphans?.length, `labels without their field: ${[...new Set(out.scroll.orphans)].join(', ')} (${out.scroll.orphans?.length})`);
            if (out.scroll.entry) expect(out.scroll.entryScrolls && out.scroll.menuWide <= 1 && out.scroll.entryInside, `too-wide entry: ${JSON.stringify(out.scroll)}`);
        }
        await page.evaluate(() => document.getElementById('wtm-feature-compactWorldInfo').click());
        await page.waitForTimeout(400);
        out.off = await read();
        expect(out.off.home && out.off.selectId === 'world_info' && out.off.label === null, `picker not as core has it: ${JSON.stringify(out.off)}`);
        wimBeside(out.off, 'compact menu off');
        expect(await page.evaluate(() => document.getElementById('wiTopBlock').firstElementChild?.id === 'WIMultiSelector'), 'picker not back at the top of its block');
        if (out.off.blockShown) expect(out.off.titleShown && /Click to expand/.test(out.off.barText), `bar not restored: "${out.off.barText}"`);
        await page.evaluate(() => document.getElementById('wtm-feature-compactWorldInfo').click());
        await page.waitForTimeout(2500);
        return out;
    },

    async 'menu-fit'(page) {
        await openLongChat(page);
        const out = {};
        const drawerVsForm = () => page.evaluate(() => {
            const d = document.querySelector('#persona-management-button .drawer-content').getBoundingClientRect();
            const f = document.getElementById('form_sheld').getBoundingClientRect();
            return { drawerBottom: d.bottom, formTop: f.top, drawerH: d.height };
        });
        await page.click('#persona-management-button .drawer-toggle');
        await page.waitForTimeout(800);
        out.persona = await drawerVsForm();
        expect(out.persona.drawerH > 50, 'persona drawer did not open');
        expect(out.persona.drawerBottom <= out.persona.formTop + 2, `drawer bottom ${out.persona.drawerBottom} below input top ${out.persona.formTop}`);
        // A pinch zoom (no keyboard) also shrinks the visual viewport; open menus keep their size.
        out.pinch = await page.evaluate(async () => {
            document.activeElement?.blur();
            const vv = window.visualViewport, proto = Object.getPrototypeOf(vv);
            const h = Object.getOwnPropertyDescriptor(proto, 'height'), sc = Object.getOwnPropertyDescriptor(proto, 'scale');
            Object.defineProperty(vv, 'height', { get: () => h.get.call(vv) / 2, configurable: true });
            Object.defineProperty(vv, 'scale', { get: () => 2, configurable: true });
            vv.dispatchEvent(new Event('resize'));
            await new Promise(r => setTimeout(r, 300));
            const d = document.querySelector('#persona-management-button .drawer-content').getBoundingClientRect();
            const r = { drawerH: d.height, vvh: document.documentElement.style.getPropertyValue('--wtm-vvh') };
            delete vv.height; delete vv.scale;
            vv.dispatchEvent(new Event('resize'));
            await new Promise(r2 => setTimeout(r2, 200));
            return r;
        });
        expect(Math.abs(out.pinch.drawerH - out.persona.drawerH) <= 1 && out.pinch.vvh === '', `pinch zoom resized the menu: ${out.persona.drawerH} -> ${out.pinch.drawerH} (--wtm-vvh '${out.pinch.vvh}')`);
        await page.click('#persona-management-button .drawer-toggle');
        await page.waitForTimeout(600);

        // Phones and tablets: side panels run from the bottom of the top bar to the bottom of the screen,
        // leaving their own top-bar button free to close them (core's iOS block pins them over the top
        // bar on iPad). Desktop keeps core's side columns beside the top bar. Streamlined hides some buttons.
        out.side = {};
        const touchDevice = await page.evaluate(() => document.body.matches('.wtm-device-phone, .wtm-device-tablet'));
        for (const [button, panel] of [['#leftNavDrawerIcon', '#left-nav-panel'], ['#rightNavDrawerIcon', '#right-nav-panel'], ['#WIDrawerIcon', '#WorldInfo']]) {
            if (!touchDevice || !(await page.evaluate((b) => document.querySelector(b)?.getClientRects().length > 0, button))) continue;
            await page.evaluate((b) => document.querySelector(b).click(), button);
            await page.waitForTimeout(800);
            const r = out.side[panel] = await page.evaluate(([b, p]) => {
                const btn = document.querySelector(b).getBoundingClientRect(), box = document.querySelector(p).getBoundingClientRect();
                const top = document.getElementById('top-bar').getBoundingClientRect().bottom;
                return { top: Math.round(box.top), bottom: Math.round(box.bottom), barBottom: Math.round(top), vh: innerHeight, movingUI: document.body.classList.contains('movingUI'),
                    free: Boolean(document.elementFromPoint(btn.left + btn.width / 2, btn.top + btn.height / 2)?.closest(b)) };
            }, [button, panel]);
            expect(r.free, `the open ${panel} covers the top-bar button that closes it`);
            if (!r.movingUI) expect(r.top >= r.barBottom - 1 && r.bottom <= r.vh + 1, `${panel} at ${r.top}-${r.bottom}, screen below the top bar ${r.barBottom}-${r.vh}`);
            if (!r.movingUI && panel !== '#WorldInfo') expect(r.bottom >= r.vh - 3, `${panel} ends at ${r.bottom}, ${r.vh - r.bottom}px short of the bottom`);
            await page.evaluate((b) => document.querySelector(b).click(), button);
            await page.waitForTimeout(600);
        }

        // Android keyboard model: focus the input, then the layout shrinks.
        const vp = page.viewportSize();
        await page.focus('#send_textarea');
        await page.setViewportSize({ width: vp.width, height: keyboardLayoutHeight(vp) });
        await page.waitForTimeout(600);
        out.kb = await page.evaluate(() => ({ open: document.body.classList.contains('wtm-kb-open'), vvh: document.documentElement.style.getPropertyValue('--wtm-vvh') }));
        expect(out.kb.open, 'wtm-kb-open not set with a shrunken layout and a focused field');
        expect(out.kb.vvh === `${keyboardLayoutHeight(vp)}px`, `--wtm-vvh ${out.kb.vvh}`);
        await page.click('#persona-management-button .drawer-toggle');
        await page.waitForTimeout(800);
        out.kbPersona = await drawerVsForm();
        expect(out.kbPersona.drawerBottom <= out.kbPersona.formTop + 2, `with keyboard: drawer bottom ${out.kbPersona.drawerBottom} below input top ${out.kbPersona.formTop}`);
        await page.click('#persona-management-button .drawer-toggle');
        await page.setViewportSize(vp);
        await page.waitForTimeout(600);

        // Residue: both tracker users off means no inline variables and no class.
        await page.evaluate(() => { document.getElementById('wtm-feature-menuFit').click(); document.getElementById('wtm-feature-keyboard').click(); });
        out.residue = await page.evaluate(() => ({ style: document.documentElement.getAttribute('style') ?? '', kb: document.body.classList.contains('wtm-kb-open') }));
        // Top bar size (still on) keeps its own fitting variables.
        expect(!/--wtm-(?!topbar-)/.test(out.residue.style), `inline vars left behind: ${out.residue.style}`);
        expect(!out.residue.kb, 'wtm-kb-open left behind');
        await page.evaluate(() => { document.getElementById('wtm-feature-menuFit').click(); document.getElementById('wtm-feature-keyboard').click(); });
        // --wtm-vvh is written only while a keyboard is open; the tracker always writes the input height.
        out.back = await page.evaluate(() => /--wtm-formHeight/.test(document.documentElement.getAttribute('style') ?? ''));
        expect(out.back, 'tracker did not restart');
        await page.waitForTimeout(2500);
        return out;
    },

    async 'text-size'(page) {
        await openLongChat(page);
        const device = PROFILES[profile].touch ?? 'desktop';
        const defaults = { desktop: 15, tablet: 14, phone: 15 };
        const sizes = () => page.evaluate(() => {
            const fs = s => { const e = document.querySelector(s); return e ? parseFloat(getComputedStyle(e).fontSize) : null; };
            const html = getComputedStyle(document.documentElement);
            return {
                fontScaleUi: (() => { const r = document.getElementById('font_scale'), b = r.closest('.flex-container'); return { shown: getComputedStyle(b).display !== 'none', disabled: r.disabled && document.getElementById('font_scale_counter').disabled, note: document.getElementById('wtm-font-scale-note')?.textContent ?? null }; })(),
                control: document.getElementById('wtm-text-size')?.value ?? null,
                place: (() => { const b = document.getElementById('wtm-text-size-block'); return b ? { inPanel: Boolean(b.closest('#wtm-settings')), afterSwitch: b.previousElementSibling?.htmlFor ?? null, shown: getComputedStyle(b).display !== 'none' } : null; })(),
                detected: document.querySelector('#wtm-text-size-block .wtm-size-meta')?.textContent ?? null,
                body: fs('body'), mes: fs('#chat .mes_text'), input: fs('#send_textarea'), icon: fs('.drawer-icon'),
                topBar: document.getElementById('top-bar').getBoundingClientRect().height,
                sendBtn: parseFloat(getComputedStyle(document.getElementById('send_but')).fontSize),
                adjust: html.getPropertyValue('text-size-adjust') || html.getPropertyValue('-webkit-text-size-adjust'),
                adjustSupported: CSS.supports('text-size-adjust', '100%') || CSS.supports('-webkit-text-size-adjust', '100%'),
                fontScale: SillyTavern.getContext().powerUserSettings.font_scale,
            };
        });
        const setSize = (px) => page.evaluate((v) => { const r = document.getElementById('wtm-text-size'); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); }, px);
        await page.evaluate(() => localStorage.removeItem('wtm:textSize'));
        const out = { start: await sizes() };
        // The slider sits in the extension's panel right under its switch; core's Font Scale stays in
        // User Settings, disabled, with a note that this extension sets the text size.
        expect(out.start.place?.inPanel && out.start.place.afterSwitch === 'wtm-feature-textSize' && out.start.place.shown, `text size slider placement ${JSON.stringify(out.start.place)}`);
        expect(out.start.fontScaleUi.shown && out.start.fontScaleUi.disabled && /Weyland Mobile Tweaks/.test(out.start.fontScaleUi.note ?? ''), `Font Scale while overridden: ${JSON.stringify(out.start.fontScaleUi)}`);
        expect(out.start.detected?.includes(`Detected: ${device[0].toUpperCase()}${device.slice(1)}`), `detected line: ${out.start.detected}`);
        // Only engines that implement text-size-adjust (mobile browsers; Chromium) can show it.
        if (out.start.adjustSupported) expect(out.start.adjust.trim() === '100%', `text-size-adjust ${out.start.adjust}`);
        else out.adjustNote = `${engine} does not implement text-size-adjust; not verifiable here`;

        await setSize(12);
        out.at12 = await sizes();
        expect(out.at12.body === 12, `body ${out.at12.body}px at 12`);
        expect(out.at12.input === 12, `input ${out.at12.input}px at 12`);
        expect(out.at12.mes < out.start.mes, `message text did not shrink (${out.start.mes} -> ${out.at12.mes})`);
        expect(out.at12.icon === out.start.icon && Math.abs(out.at12.topBar - out.start.topBar) < 0.5 && out.at12.sendBtn === out.start.sendBtn,
            `controls changed size: icon ${out.start.icon}->${out.at12.icon}, bar ${out.start.topBar}->${out.at12.topBar}, send ${out.start.sendBtn}->${out.at12.sendBtn}`);
        expect(out.at12.fontScale === out.start.fontScale, 'font_scale changed');

        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForApp(page);
        out.reloaded = await sizes();
        expect(out.reloaded.control === '12' && out.reloaded.body === 12, `size not kept after reload: ${out.reloaded.control} / ${out.reloaded.body}px`);

        // Emptying the number box and leaving it keeps the current size.
        await page.evaluate(() => { const c = document.getElementById('wtm-text-size-counter'); c.value = ''; c.dispatchEvent(new Event('change')); });
        out.emptied = await sizes();
        expect(out.emptied.body === 12 && out.emptied.control === '12', `emptied box gave ${out.emptied.body}px / '${out.emptied.control}', expected 12`);

        await page.evaluate(() => document.getElementById('wtm-text-size-reset').click());
        out.reset = await sizes();
        expect(out.reset.body === defaults[device] && out.reset.control === String(defaults[device]), `reset gave ${out.reset.body}px / ${out.reset.control}, expected ${defaults[device]}`);

        await page.evaluate(() => document.getElementById('wtm-feature-textSize').click());
        out.off = await page.evaluate(() => ({
            fontScaleDisabled: document.getElementById('font_scale').disabled || document.getElementById('font_scale_counter').disabled,
            note: Boolean(document.getElementById('wtm-font-scale-note')),
            control: Boolean(document.getElementById('wtm-text-size-block')),
            inline: document.body.style.getPropertyValue('--mainFontSize'),
        }));
        expect(!out.off.fontScaleDisabled && !out.off.note && !out.off.control && out.off.inline === '', `residue after off: ${JSON.stringify(out.off)}`);
        await page.evaluate(() => document.getElementById('wtm-feature-textSize').click());
        await page.waitForTimeout(2500);
        return out;
    },

    // Top bar size per device: the bar and every icon on it (Streamlined UI's Home and downloader
    // buttons included) scale together from core's size, the same in either layout.
    async 'top-bar-size'(page) {
        const device = PROFILES[profile].touch ?? 'desktop';
        const defaults = { desktop: 100, tablet: 125, phone: 125 };
        const read = async () => { await page.waitForTimeout(800); return page.evaluate(() => {
            const bar = document.getElementById('top-bar').getBoundingClientRect();
            const holder = document.getElementById('top-settings-holder');
            const icons = [...holder.querySelectorAll('.drawer-icon, #option_close_chat.home_button i, #wt-char-menu-btn')]
                .filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none');
            const sheld = document.getElementById('sheld').getBoundingClientRect();
            return {
                bar: bar.height, barBottom: bar.bottom, sheldTop: sheld.top, holder: holder.getBoundingClientRect().height,
                refIcon: parseFloat(getComputedStyle(document.getElementById('rightNavDrawerIcon')).fontSize),
                fit: document.documentElement.style.getPropertyValue('--wtm-topbar-fit'),
                icons: Object.fromEntries(icons.map((e, i) => [`${e.id || e.parentElement.id || e.tagName}#${i}`, parseFloat(getComputedStyle(e).fontSize)])),
                outside: icons.map(e => e.getBoundingClientRect()).filter(r => r.top < bar.top - 1 || r.bottom > bar.bottom + 1).length,
                offscreen: icons.map(e => e.getBoundingClientRect()).filter(r => r.left < -1 || r.right > innerWidth + 1).length,
                control: document.getElementById('wtm-topbar-size')?.value ?? null,
                shown: (() => { const b = document.getElementById('wtm-topbar-size-block'); return Boolean(b) && getComputedStyle(b).display !== 'none' && getComputedStyle(document.getElementById('wtm-topbar-size')).display !== 'none'; })(),
                textSizeShown: (() => { const b = document.getElementById('wtm-text-size-block'); return Boolean(b) && getComputedStyle(b).display !== 'none'; })(),
                inPanel: Boolean(document.getElementById('wtm-topbar-size-block')?.closest('#wtm-settings')),
                afterSwitch: document.getElementById('wtm-topbar-size-block')?.previousElementSibling?.htmlFor ?? null,
                detected: document.querySelector('#wtm-topbar-size-block .wtm-size-meta')?.textContent ?? null,
            };
        }); };
        const toggle = () => page.evaluate(() => document.getElementById('wtm-feature-topBarSize').click());
        const setSize = (v) => page.evaluate((x) => { const r = document.getElementById('wtm-topbar-size'); r.value = String(x); r.dispatchEvent(new Event('input', { bubbles: true })); }, v);
        // Core's bar is as tall as its buttons row; the bar's background (core sizes it like the message
        // box) and every icon follow the percent, all icons one size (Streamlined's Home and downloader too).
        const scaled = (now, core, pct, tag) => {
            expect(Math.abs(now.holder - core.holder * pct / 100) <= 1, `${tag}: buttons row ${now.holder}px, expected ${core.holder} x ${pct}%`);
            expect(Math.abs(now.bar - now.holder) <= 1, `${tag}: bar background ${now.bar}px, buttons row ${now.holder}px`);
            expect(now.sheldTop >= now.barBottom - 1, `${tag}: page starts at ${now.sheldTop}, under the bar (bottom ${now.barBottom})`);
            expect(now.outside === 0, `${tag}: ${now.outside} icon(s) stick out of the bar`);
            expect(now.offscreen === 0, `${tag}: ${now.offscreen} icon(s) off the side of the screen`);
            // A row too wide for the screen (the full layout on a phone) gets smaller icons to fit.
            const want = core.refIcon * pct / 100;
            const px = Object.values(now.icons);
            expect(Math.max(...px) - Math.min(...px) <= 0.6, `${tag}: icons of different sizes ${JSON.stringify(now.icons)}`);
            if (now.fit) expect(Math.max(...px) < want, `${tag}: fitted to the screen (${now.fit}) but icons ${Math.max(...px)}px are not smaller than ${want.toFixed(2)}`);
            else expect(Math.abs(px[0] - want) <= 0.6, `${tag}: icons ${px[0]}px, expected ${want.toFixed(2)} (${core.refIcon} x ${pct}%)`);
            expect(Object.keys(now.icons).length === Object.keys(core.icons).length, `${tag}: ${Object.keys(now.icons).length} icons, ${Object.keys(core.icons).length} with the feature off`);
        };
        await page.evaluate(() => localStorage.removeItem('wtm:topBarSize'));
        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForApp(page);
        const out = { start: await read() };
        await toggle();
        out.core = await read();
        expect(out.core.control === null, 'slider still shown with the feature off');
        expect(!/--topBar/.test(await page.evaluate(() => document.documentElement.getAttribute('style') ?? '')), 'top bar variables left on <html> with the feature off');
        await toggle();
        out.on = await read();
        expect(out.on.control === String(defaults[device]), `slider shows ${out.on.control}, expected ${defaults[device]}`);
        expect(out.start.shown && out.on.shown, `top bar size slider hidden (at load ${out.start.shown}, after toggling ${out.on.shown})`);
        expect(out.start.textSizeShown, 'text size slider hidden');
        expect(out.on.detected?.includes(`Detected: ${device[0].toUpperCase()}${device.slice(1)}`), `detected line: ${out.on.detected}`);
        expect(out.on.inPanel && out.on.afterSwitch === 'wtm-feature-topBarSize', `slider in panel ${out.on.inPanel}, after ${out.on.afterSwitch}, expected right under its switch`);
        scaled(out.start, out.core, defaults[device], 'default');
        scaled(out.on, out.core, defaults[device], 'default after toggling');

        await setSize(150);
        out.at150 = await read();
        scaled(out.at150, out.core, 150, '150%');
        // A small phone (320px wide): the row still fits, by narrower gaps and then smaller icons.
        if (device === 'phone') {
            const vp = page.viewportSize();
            await page.setViewportSize({ width: 320, height: vp.height });
            out.small = await read();
            scaled(out.small, out.core, 150, '150% at 320px');
            await page.setViewportSize(vp);
        }

        // Text size does not move the bar or its icons.
        await page.evaluate(() => { const r = document.getElementById('wtm-text-size'); r.value = '20'; r.dispatchEvent(new Event('input', { bubbles: true })); });
        out.text20 = await read();
        scaled(out.text20, out.core, 150, '150% with 20px text');
        await page.evaluate(() => document.getElementById('wtm-text-size-reset').click());

        await page.reload({ waitUntil: 'domcontentloaded' });
        await waitForApp(page);
        out.reloaded = await read();
        expect(out.reloaded.control === '150', `size not kept after reload: ${out.reloaded.control}`);
        scaled(out.reloaded, out.core, 150, 'reloaded');

        await page.evaluate(() => document.getElementById('wtm-topbar-size-reset').click());
        out.reset = await read();
        expect(out.reset.control === String(defaults[device]), `reset gave ${out.reset.control}`);
        scaled(out.reset, out.core, defaults[device], 'reset');
        await page.evaluate(() => localStorage.removeItem('wtm:topBarSize'));
        await page.waitForTimeout(2500);
        return out;
    },

    async 'edit-caret'(page) {
        await openLongChat(page);
        const vp = page.viewportSize();
        const kb = keyboardLayoutHeight(vp);
        // Opens the editor on the tallest of the last messages, its top 100px below the chat's top.
        // Core puts the caret at the end of the text.
        const openEditor = () => page.evaluate(async () => {
            const chat = document.getElementById('chat');
            const mes = [...chat.querySelectorAll('.mes[mesid]')].slice(-12, -1);
            const target = mes.reduce((a, b) => (b.offsetHeight > a.offsetHeight ? b : a));
            chat.scrollTop += target.getBoundingClientRect().top - chat.getBoundingClientRect().top - 100;
            await new Promise(r => setTimeout(r, 400));
            target.querySelector('.mes_edit').click();
            await new Promise(r => setTimeout(r, 300));
            const ta = document.activeElement;
            return { mesid: target.getAttribute('mesid'), height: target.offsetHeight, focused: ta?.tagName, caretAtEnd: ta?.selectionEnd === ta?.value?.length };
        });
        const cancel = () => page.evaluate(() => document.querySelector('#chat .mes_edit_cancel')?.click());
        const run = async () => {
            const r = await openEditor();
            await page.waitForTimeout(400);
            r.opened = await caretLine(page);
            await page.setViewportSize({ width: vp.width, height: kb });
            await page.waitForTimeout(700);
            r.keyboard = await caretLine(page);
            await page.keyboard.type('x');
            await page.waitForTimeout(400);
            r.typed = await caretLine(page);
            await cancel();
            await page.setViewportSize(vp);
            await page.waitForTimeout(800);
            return r;
        };
        const visible = (c) => c && c.bottom <= c.viewBottom - 24 + 4 && c.top >= c.viewTop - 4;
        // The field is not pushed off the top while there is room below the caret.
        const notPushedUp = (c) => c && (c.fieldTop >= c.viewTop - 2 || c.bottom >= c.viewBottom - 24 - 4);

        const out = { on: await run() };
        expect(out.on.focused === 'TEXTAREA' && out.on.caretAtEnd, `editor did not open with the caret at the end: ${JSON.stringify(out.on)}`);
        expect(visible(out.on.keyboard), `caret hidden after the keyboard opened: ${JSON.stringify(out.on.keyboard)}`);
        expect(visible(out.on.typed), `caret hidden after typing: ${JSON.stringify(out.on.typed)}`);
        expect(notPushedUp(out.on.keyboard), `edit box pushed off the top with room under the caret: ${JSON.stringify(out.on.keyboard)}`);
        expect(notPushedUp(out.on.typed), `edit box pushed off the top after typing: ${JSON.stringify(out.on.typed)}`);

        return out;
    },

    async anchor(page) {
        await openLongChat(page);
        const vp = page.viewportSize();
        const edge = () => page.evaluate(() => {
            const chat = document.getElementById('chat');
            const bottom = chat.getBoundingClientRect().bottom;
            const mes = [...chat.querySelectorAll('.mes[mesid]')].filter(m => m.getBoundingClientRect().top < bottom).at(-1);
            return { id: mes.getAttribute('mesid'), into: bottom - mes.getBoundingClientRect().top };
        });
        await page.evaluate(() => { const c = document.getElementById('chat'); c.scrollTop = (c.scrollHeight - c.clientHeight) * 0.6; });
        await page.waitForTimeout(500);
        const out = { before: await edge() };
        await page.focus('#send_textarea');
        await page.setViewportSize({ width: vp.width, height: keyboardLayoutHeight(vp) });
        await page.waitForTimeout(700);
        await chatSettled(page);
        out.shrunk = await edge();
        await page.setViewportSize(vp);
        await page.waitForTimeout(700);
        await chatSettled(page);
        out.restored = await edge();
        for (const k of ['shrunk', 'restored']) {
            expect(out[k].id === out.before.id && Math.abs(out[k].into - out.before.into) <= 4,
                `${k}: bottom edge ${out[k].id}+${Math.round(out[k].into)} vs before ${out.before.id}+${Math.round(out.before.into)}`);
        }
        // Leaving the chat (at its bottom) for the home screen: the home screen stays at its top.
        await page.evaluate(() => { document.activeElement?.blur(); const c = document.getElementById('chat'); c.scrollTop = c.scrollHeight; });
        await page.waitForTimeout(400);
        await page.evaluate(() => SillyTavern.getContext().executeSlashCommandsWithOptions('/closechat'));
        await page.waitForFunction(() => document.querySelector('#chat .welcomePanel'), null, { timeout: 15000 });
        await page.waitForTimeout(800);
        out.home = await homeAfterResize(page);
        expect(out.home.every(t => t <= 1), `home screen scrolled down after leaving the chat: ${out.home}`);
        return out;
    },

    async streaming(page) {
        await openLongChat(page);
        const vp = page.viewportSize();
        await page.focus('#send_textarea');
        await page.setViewportSize({ width: vp.width, height: keyboardLayoutHeight(vp) });
        await page.evaluate(() => { const c = document.getElementById('chat'); c.scrollTop = c.scrollHeight; });
        await page.waitForTimeout(600);
        await chatSettled(page); // the keeper's settling after the keyboard resize is over before content grows
        const state = () => page.evaluate(() => { const c = document.getElementById('chat'); return { top: c.scrollTop, max: c.scrollHeight - c.clientHeight }; });
        const out = { start: await state() };
        // Model streamed text: grow the last message, then scroll the way core's auto-scroll does.
        await page.evaluate(() => {
            const block = document.createElement('div');
            block.id = 'wtm-test-stream';
            block.style.height = '600px';
            document.querySelector('#chat .mes:last-child .mes_text').append(block);
        });
        await page.waitForTimeout(300);
        out.grown = await state();
        expect(Math.abs(out.grown.top - out.start.top) <= 2, `keeper scrolled on its own when content grew: ${out.start.top} -> ${out.grown.top}`);
        await page.evaluate(() => { const c = document.getElementById('chat'); c.scrollTop = c.scrollHeight; });
        await page.waitForTimeout(500);
        out.followed = await state();
        expect(out.followed.max - out.followed.top <= 2, `core's auto-scroll was reverted: top ${out.followed.top} max ${out.followed.max}`);
        await page.evaluate(() => document.getElementById('wtm-test-stream')?.remove());
        await page.setViewportSize(vp);
        return out;
    },

    // Switch layouts with the real Weyland UI Switch button (it saves and reloads), check every feature
    // class and the text size after the reload, then switch back. Run without --streamlined/--full: the
    // harness's layout override would undo the switch on reload.
    async 'ui-switch'(page) {
        const read = () => page.evaluate((name) => ({
            streamlined: document.body.classList.contains('streamlined-ui'),
            classes: [...document.body.classList].filter(c => c.startsWith('wtm-') && !c.startsWith('wtm-device-') && !c.startsWith('wtm-kb')).sort(),
            saved: SillyTavern.getContext().extensionSettings[name],
            size: document.body.style.getPropertyValue('--mainFontSize'),
            stored: localStorage.getItem('wtm:textSize'),
        }), MODULE_NAME);
        // A stored size makes the check meaningful: it must survive the reload.
        await page.evaluate(() => localStorage.setItem('wtm:textSize', '17'));
        await page.reload();
        await waitForApp(page);
        const before = await read();
        const expected = (r) => [...featureClasses(getSettings({ [MODULE_NAME]: structuredClone(r.saved) })), 'wtm-thinkicon'].sort();
        const flip = async () => {
            await page.evaluate(() => {
                const b = document.getElementById('weyland_ui_switch');
                if (!b) throw new Error('UI Switch button not found');
                b.click();
            });
            await page.waitForEvent('load', { timeout: 60000 });
            await waitForApp(page);
            return read();
        };
        const after = await flip();
        expect(after.streamlined !== before.streamlined, `UI Switch did not change the layout (streamlined ${before.streamlined})`);
        expect(JSON.stringify(after.classes) === JSON.stringify(expected(after)), `after the switch: ${after.classes} vs ${expected(after)}`);
        expect(after.size === '17px', `text size after the switch: ${after.size}`);
        const back = await flip();
        expect(back.streamlined === before.streamlined, 'switching back did not restore the layout');
        expect(JSON.stringify(back.classes) === JSON.stringify(expected(back)), `after switching back: ${back.classes} vs ${expected(back)}`);
        await page.evaluate(() => localStorage.removeItem('wtm:textSize'));
        return { before: { streamlined: before.streamlined, size: before.size }, after: { streamlined: after.streamlined, size: after.size }, back: { streamlined: back.streamlined } };
    },

    async caret(page) {
        const vp = page.viewportSize();
        const out = {};
        await page.click('#persona-management-button .drawer-toggle');
        await page.waitForTimeout(1000);
        // Any visible textarea in the persona drawer (core's, or one an extension like Weyland-Persona adds).
        const fieldId = await page.evaluate(() => {
            const f = [...document.querySelectorAll('#persona-management-button .drawer-content textarea')].find(t => t.offsetParent);
            if (!f) return null;
            if (!f.id) f.id = 'wtm-test-field';
            window.__wtmField = f.id;
            return f.id;
        });
        expect(fieldId, 'no visible textarea in the persona drawer');
        if (!fieldId) return out;
        out.field = fieldId;
        const SCROLLER = '#persona-management-button .drawer-content';
        const caretInfo = () => caretLine(page);
        out.original = await page.evaluate((id) => document.getElementById(id).value, fieldId);
        try {
            // Put the textarea near the bottom of the full-height screen, so a keyboard would cover it.
            await page.evaluate((id) => {
                const el = document.getElementById(id);
                el.focus();
                el.setSelectionRange(el.value.length, el.value.length);
            }, fieldId);
            await page.waitForTimeout(300);
            // Put the caret line 40px above the drawer's bottom: visible now, covered once it shrinks.
            const pre = await caretInfo();
            await page.evaluate(([id, d]) => { document.getElementById(id).closest('.drawer-content').scrollTop += d; }, [fieldId, pre.bottom - (pre.viewBottom - 40)]);
            await page.waitForTimeout(300);
            out.before = await caretInfo();
            expect(out.before.bottom > keyboardLayoutHeight(vp) - 34, `setup: caret line at ${out.before.bottom} would not be covered by the keyboard`);
            await page.setViewportSize({ width: vp.width, height: keyboardLayoutHeight(vp) });
            await page.waitForTimeout(900);
            out.open = await caretInfo();
            expect(out.open.kb, 'keyboard not detected after shrinking the viewport');
            expect(out.open.bottom <= out.open.viewBottom - 24 + 4, `caret line under keyboard: bottom ${out.open.bottom}, visible to ${out.open.viewBottom}`);
            await page.keyboard.press('Enter');
            await page.keyboard.type('x');
            await page.waitForTimeout(400);
            out.typed = await caretInfo();
            expect(out.typed.bottom <= out.typed.viewBottom - 24 + 4, `caret line under keyboard after typing: bottom ${out.typed.bottom}, visible to ${out.typed.viewBottom}`);
            // A field that is already visible: focusing it must not scroll.
            const visible = await page.evaluate(() => {
                const fields = [...document.querySelectorAll('#persona-management-button .drawer-content input[type=text], #persona-management-button .drawer-content input[type=search], #persona-management-button .drawer-content textarea')]
                    .filter(f => f.id !== window.__wtmField && f.offsetParent);
                const vb = window.visualViewport.offsetTop + window.visualViewport.height;
                const f = fields.find(x => { const r = x.getBoundingClientRect(); return r.top > 80 && r.bottom < vb - 40; });
                if (!f) return null;
                if (!f.id) f.id = 'wtm-test-visible-field';
                return f.id;
            });
            if (visible) {
                await page.evaluate((id) => document.getElementById(id).blur(), fieldId);
                await page.waitForTimeout(300);
                const sc0 = await page.evaluate((sel) => document.querySelector(sel).scrollTop, SCROLLER);
                await page.focus('#' + visible);
                await page.waitForTimeout(600);
                out.visibleField = { id: visible, before: Math.round(sc0), after: Math.round(await page.evaluate((sel) => document.querySelector(sel).scrollTop, SCROLLER)) };
                expect(Math.abs(out.visibleField.after - out.visibleField.before) <= 1, `focusing visible field ${visible} scrolled ${out.visibleField.before} -> ${out.visibleField.after}`);
            } else {
                out.visibleField = 'no visible second field found';
            }
        } finally {
            await page.evaluate(([id, v]) => {
                const el = document.getElementById(id);
                el.value = v;
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.blur();
            }, [fieldId, out.original]);
            await page.setViewportSize(vp);
            await page.waitForTimeout(2500);
        }
        expect(await page.evaluate((id) => document.getElementById(id).value, fieldId) === out.original, 'persona field not restored');
        delete out.original;
        return out;
    },
};

// iOS keyboard model: WebKit on iOS overlays the keyboard (the layout keeps its height, the visual
// viewport shrinks) and pans the page to the focused field. A stub visualViewport stands in for it.
scenarios['ios-slide'] = async function iosSlide(page) {
    await openLongChat(page); // Streamlined UI hides the input until a chat is open
    const out = {};
    // An iOS keyboard leaves about 57% of the screen visible; WebKit then slides the page by the rest of
    // what it needs (a quarter of the screen here). Sized from the profile so landscape works too.
    const vpH = page.viewportSize().height;
    const KB = keyboardLayoutHeight({ height: vpH }), PAN = Math.round(vpH * 0.24);
    const keyboard = (height, offsetTop) => page.evaluate(([h, t]) => {
        window.__vvStub.manual = true;
        window.__vvStub.set({ height: h, offsetTop: t });
        window.__vvStub.fire('resize');
        window.__vvStub.fire('scroll');
    }, [height, offsetTop]);
    const measure = () => page.evaluate(() => {
        const form = document.getElementById('form_sheld').getBoundingClientRect();
        const last = [...document.querySelectorAll('#chat .mes')].at(-1)?.getBoundingClientRect();
        return {
            overlay: document.body.classList.contains('wtm-kb-overlay'),
            scrollY: window.scrollY,
            vvTop: window.visualViewport.offsetTop,
            formBottom: +form.bottom.toFixed(2),
            formTop: Math.round(form.top),
            lastMesBottom: last ? Math.round(last.bottom) : null,
            ourScrollTo: window.__vvStub.calls,
        };
    });
    const closeKeyboard = async () => {
        await page.evaluate(() => document.activeElement?.blur());
        await keyboard(page.viewportSize().height, 0);
        await page.waitForTimeout(400);
    };

    await page.focus('#send_textarea');
    await page.evaluate(() => { window.__vvStub.calls = 0; });
    await keyboard(KB, PAN);
    await page.evaluate((p) => window.__vvStub.pan(p), PAN); // WebKit's own slide
    await page.waitForTimeout(500);
    out.own = await measure();
    expect(out.own.overlay, 'wtm-kb-overlay not set with focus in the chat input');
    expect(out.own.scrollY === 0 && out.own.vvTop === 0, `page still slid: scrollY ${out.own.scrollY}, visual offsetTop ${out.own.vvTop}`);
    expect(Math.abs(out.own.formBottom - KB) <= 0.5, `input area bottom at ${out.own.formBottom}, visible bottom ${KB} (no sliver above the keyboard)`);
    expect(out.own.lastMesBottom === null || out.own.lastMesBottom <= out.own.formTop + 2, `last message (bottom ${out.own.lastMesBottom}) hidden under the input (top ${out.own.formTop})`);
    await closeKeyboard();
    out.closed = await measure();
    expect(!out.closed.overlay, 'wtm-kb-overlay still set after the keyboard closed');

    // Focus inside another extension's overlay (WeyPhone's portal sits outside <body>): stand down.
    await page.evaluate(() => {
        const portal = document.createElement('div');
        portal.id = 'wp-test-portal';
        const field = document.createElement('textarea');
        field.id = 'wp-test-field';
        portal.append(field);
        document.documentElement.append(portal);
        field.focus();
        window.__vvStub.calls = 0;
    });
    await keyboard(KB, PAN);
    await page.evaluate((p) => window.__vvStub.pan(p), PAN);
    await page.waitForTimeout(500);
    out.foreign = await measure();
    expect(!out.foreign.overlay, 'guard active with focus in a foreign overlay');
    expect(out.foreign.ourScrollTo === 0, `guard called scrollTo ${out.foreign.ourScrollTo}x for a foreign overlay`);
    await page.evaluate(() => document.getElementById('wp-test-portal').remove());
    await closeKeyboard();

    // Weyland-LTM's panel, if it is installed: it must still fit in the visible area.
    const ltm = await page.evaluate(async () => {
        const c = SillyTavern.getContext();
        if (!c.SlashCommandParser?.commands?.ltm) return 'not installed';
        const before = new Set(document.querySelectorAll('body *'));
        try { await c.executeSlashCommandsWithOptions('/ltm'); } catch (e) { return 'failed: ' + e.message; }
        await new Promise(r => setTimeout(r, 800));
        const panel = [...document.querySelectorAll('body *')].filter(el => !before.has(el) && el.offsetParent !== null && el.offsetHeight > 150)
            .sort((a, b) => b.offsetHeight - a.offsetHeight)[0];
        if (!panel) return 'no panel appeared';
        panel.dataset.wtmTestLtm = '1';
        return 'open';
    });
    out.ltm = ltm;
    if (ltm === 'open') {
        await page.focus('#send_textarea');
        await keyboard(KB, PAN);
        await page.evaluate((p) => window.__vvStub.pan(p), PAN);
        await page.waitForTimeout(500);
        out.ltmPanel = await page.evaluate(() => { const r = document.querySelector('[data-wtm-test-ltm]').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
        // Weyland-LTM fits itself above a keyboard only in its own mobile layout (max-width: 700px); wider,
        // it shows its desktop floating panel, sized by LTM (official code, out of this extension's reach).
        if (page.viewportSize().width <= 700) expect(out.ltmPanel.bottom <= KB + 2, `LTM panel bottom ${out.ltmPanel.bottom} below the visible ${KB}px`);
        await page.keyboard.press('Escape');
        await closeKeyboard();
    }

    // Feature off: the stubbed keyboard changes nothing of ours.
    await page.evaluate(() => document.getElementById('wtm-feature-keyboard').click());
    await page.waitForTimeout(300);
    const formBefore = (await measure()).formBottom;
    await page.focus('#send_textarea');
    await page.evaluate(() => { window.__vvStub.calls = 0; });
    await keyboard(KB, PAN);
    await page.waitForTimeout(500);
    out.off = await measure();
    expect(!out.off.overlay && out.off.ourScrollTo === 0 && out.off.formBottom === formBefore, `feature off still reacted: ${JSON.stringify(out.off)} (form bottom before ${formBefore})`);
    await closeKeyboard();
    await page.evaluate(() => document.getElementById('wtm-feature-keyboard').click());
    await page.waitForTimeout(2500);
    return out;
};
scenarios['ios-slide'].init = () => {
    const state = { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 };
    const stub = new EventTarget();
    for (const k of Object.keys(state)) Object.defineProperty(stub, k, { get: () => state[k] });
    const control = {
        manual: false,
        calls: 0,
        set: (o) => Object.assign(state, o),
        fire: (type) => stub.dispatchEvent(new Event(type)),
        // WebKit's pan: the visual viewport moves down, the page scrolls with it.
        pan: (y) => { state.offsetTop = y; stub.dispatchEvent(new Event('scroll')); window.dispatchEvent(new Event('scroll')); },
    };
    window.__vvStub = control;
    Object.defineProperty(window, 'visualViewport', { get: () => stub, configurable: true });
    window.addEventListener('resize', () => {
        if (control.manual) return;
        state.width = innerWidth;
        state.height = innerHeight;
        control.fire('resize');
    });
    // scrollTo(0, 0) is how a page undoes the pan: the stub's offset follows it.
    const scrollTo = window.scrollTo.bind(window);
    window.scrollTo = (...args) => {
        const top = typeof args[0] === 'object' ? args[0]?.top : args[1];
        if (new Error().stack.includes('Weyland-MobileTweaks')) control.calls++;
        if (typeof top === 'number') {
            state.offsetTop = top;
            control.fire('scroll');
        }
        return scrollTo(...args);
    };
};

if (import.meta.url === `file://${process.argv[1]}`) {
    const { browser, page } = await openSession(engine, profile, { streamlined, init: scenarios[scenario]?.init });
    const platform = platformOf(engine, profile);
    const iosBlock = await page.evaluate((cond) => [...document.styleSheets].some(sh => { try { return [...sh.cssRules].some(r => r.conditionText === `(${cond})`); } catch { return false; } }), IOS_TEST_CONDITION);
    expect(iosBlock === (platform === 'ios'), `${platform} run ${iosBlock ? 'has' : 'lacks'} core's iOS-only block`);
    let result;
    try {
        if (!scenarios[scenario]) throw new Error(`Unknown scenario ${scenario}`);
        result = await scenarios[scenario](page, { engine, profile, streamlined, expect });
    } finally {
        await browser.close();
    }
    console.log(JSON.stringify({ engine, platform, scenario, profile, streamlined, ok: failures.length === 0, failures, result }));
    process.exitCode = failures.length ? 1 : 0;
}
