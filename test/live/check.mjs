// node test/live/check.mjs <engine> <scenario> [--profile=<name>] [--streamlined|--full]
import { openSession, openLongChat, waitForApp, PROFILES, scratch } from './harness.mjs';

const args = process.argv.slice(2);
const [engine, scenario] = args.filter(a => !a.startsWith('--'));
const flag = (name) => args.find(a => a.startsWith(`--${name}`));
const profile = flag('profile')?.split('=')[1] ?? 'phone-portrait';
const streamlined = flag('streamlined') ? true : flag('full') ? false : undefined;

const failures = [];
const expect = (cond, msg) => { if (!cond) failures.push(msg); };
const setClass = (page, cls, on) => page.evaluate(([c, o]) => document.body.classList.toggle(c, o), [cls, on]);
const shot = (page, name) => page.screenshot({ path: `${scratch}${name}-${engine}-${profile}-${streamlined ? 'sui' : 'full'}.png` });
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
        expect(classes.filter(c => !c.startsWith('wtm-device-')).length === 8, `expected 8 feature classes: ${classes}`);
        expect(env.panel, 'settings drawer missing');
        if (streamlined !== undefined) expect(env.streamlined === streamlined, `layout is not ${streamlined ? 'Streamlined' : 'full'}`);
        await page.evaluate(() => { const b = document.getElementById('wtm-feature-topBar'); b.click(); });
        const off = await bodyClasses(page);
        await page.evaluate(() => { const b = document.getElementById('wtm-feature-topBar'); b.click(); });
        const on = await bodyClasses(page);
        await page.waitForTimeout(2500); // let core's debounced settings save run before the browser closes
        expect(!off.includes('wtm-topbar'), 'toggle off kept wtm-topbar');
        expect(on.includes('wtm-topbar'), 'toggle on did not restore wtm-topbar');
        return { env, classes };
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
            const rows = new Set(items.map(it => Math.round((it.r.top + it.r.bottom) / 2 / 4)));
            // Centered on the screen, not just inside the holder.
            return { ids: items.map(i => i.id), iconGaps, holder: [Math.round(h.left), Math.round(h.width)], vw: document.documentElement.clientWidth, left: Math.round(items[0].r.left), right: Math.round(document.documentElement.clientWidth - items.at(-1).r.right), rows: rows.size };
        });
        const tb = await topBar();
        expect(tb.holder[0] <= 1 && tb.holder[1] >= tb.vw - 1, `top bar does not span the screen: ${tb.holder} of ${tb.vw}`);
        expect(Math.abs(tb.left - tb.right) <= 3, `not centered on screen: left ${tb.left} right ${tb.right}`);
        expect(Math.min(...tb.iconGaps) >= 6, `icons too tight: ${tb.iconGaps}`);
        expect(tb.rows === 1, `top bar items on ${tb.rows} rows`);
        await shot(page, 'top');

        // Drawers keep their position with the feature on and off.
        await page.click('#persona-management-button .drawer-toggle');
        await page.waitForTimeout(800);
        const drawerRect = () => page.evaluate(() => { const r = document.querySelector('#persona-management-button .drawer-content').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; });
        const onRect = await drawerRect();
        await setClass(page, 'wtm-topbar', false);
        const offRect = await drawerRect();
        await setClass(page, 'wtm-topbar', true);
        expect(Math.abs(onRect[0] - offRect[0]) <= 1 && Math.abs(onRect[1] - offRect[1]) <= 1, `drawer moved: on ${onRect} off ${offRect}`);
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
                nonQR: R('#nonQRFormItems'), ta: R('#send_textarea'), left: R('#leftSendForm'), right: R('#rightSendForm'), qr: R('#qr--bar'),
                wrap: getComputedStyle(document.querySelector('#qr--bar > .qr--buttons')).flexWrap,
                sendHit: Boolean(hit && hit.closest('#send_but')),
                // The seam between the chat and the input: no gap, no border line.
                icons: [...document.querySelectorAll('#leftSendForm > div, #rightSendForm > div')].filter(e => e.offsetParent).map(e => ({ id: e.id, font: parseFloat(getComputedStyle(e).fontSize), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) })),
                qrBelow: document.getElementById('form_sheld').getBoundingClientRect().bottom - document.getElementById('qr--bar').getBoundingClientRect().bottom,
                seam: (() => { const c = document.getElementById('chat'); return { gap: document.getElementById('form_sheld').getBoundingClientRect().top - c.getBoundingClientRect().bottom, border: parseFloat(getComputedStyle(c).borderBottomWidth) }; })(),
            };
        });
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
        expect(Math.abs(m.seam.gap) <= 0.5 && m.seam.border === 0, `seam above the input: gap ${m.seam.gap}, chat border ${m.seam.border}`);
        await shot(page, 'input');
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
        }
        await page.evaluate(() => document.getElementById('wtm-feature-messageBackground').click());
        out.off = await read();
        expect(out.off.bot?.radius !== '15px', 'block still rounded with the feature off');
        await page.evaluate(() => document.getElementById('wtm-feature-messageBackground').click());
        await page.evaluate(([list, keep]) => { for (const x of list) document.body.classList.remove(x); for (const x of keep) document.body.classList.add(x); }, [styles, original]);
        await shot(page, 'mesbg');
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
        await page.click('#persona-management-button .drawer-toggle');
        await page.waitForTimeout(600);

        await page.click('#rightNavDrawerIcon');
        await page.waitForTimeout(800);
        out.side = await page.evaluate(() => {
            const p = document.getElementById('right-nav-panel').getBoundingClientRect();
            const top = parseFloat(getComputedStyle(document.body).getPropertyValue('--topBarBlockSize')) || document.getElementById('top-bar').getBoundingClientRect().height;
            return { h: p.height, expected: window.innerHeight - top, movingUI: document.body.classList.contains('movingUI') };
        });
        if (!out.side.movingUI) expect(Math.abs(out.side.h - out.side.expected) <= 3, `side panel ${out.side.h}px, expected ${out.side.expected}px`);
        await page.click('#rightNavDrawerIcon');
        await page.waitForTimeout(600);

        // Android keyboard model: focus the input, then the layout shrinks.
        const vp = page.viewportSize();
        await page.focus('#send_textarea');
        await page.setViewportSize({ width: vp.width, height: 480 });
        await page.waitForTimeout(600);
        out.kb = await page.evaluate(() => ({ open: document.body.classList.contains('wtm-kb-open'), vvh: document.documentElement.style.getPropertyValue('--wtm-vvh') }));
        expect(out.kb.open, 'wtm-kb-open not set with a shrunken layout and a focused field');
        expect(out.kb.vvh === '480px', `--wtm-vvh ${out.kb.vvh}`);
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
        expect(!/--wtm-/.test(out.residue.style), `inline vars left behind: ${out.residue.style}`);
        expect(!out.residue.kb, 'wtm-kb-open left behind');
        await page.evaluate(() => { document.getElementById('wtm-feature-menuFit').click(); document.getElementById('wtm-feature-keyboard').click(); });
        out.back = await page.evaluate(() => /--wtm-vvh/.test(document.documentElement.getAttribute('style') ?? ''));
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
                fontScaleHidden: document.getElementById('font_scale').closest('.flex-container').classList.contains('wtm-hidden'),
                control: document.getElementById('wtm-text-size')?.value ?? null,
                detected: document.querySelector('#wtm-text-size-block .wtm-text-size-meta')?.textContent ?? null,
                moonlitNote: document.getElementById('wtm-text-size-moonlit') ? !document.getElementById('wtm-text-size-moonlit').hidden : null,
                body: fs('body'), mes: fs('#chat .mes_text'), input: fs('#send_textarea'), icon: fs('.drawer-icon'),
                topBar: document.getElementById('top-bar').getBoundingClientRect().height,
                sendBtn: parseFloat(getComputedStyle(document.getElementById('send_but')).fontSize),
                adjust: html.getPropertyValue('text-size-adjust') || html.getPropertyValue('-webkit-text-size-adjust'),
                adjustSupported: CSS.supports('text-size-adjust', '100%') || CSS.supports('-webkit-text-size-adjust', '100%'),
                fontScale: SillyTavern.getContext().powerUserSettings.font_scale,
            };
        });
        const setSize = (px) => page.evaluate((v) => { const r = document.getElementById('wtm-text-size'); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); }, px);
        const out = { start: await sizes() };
        await page.evaluate(() => localStorage.removeItem('wtm:textSize'));
        out.start = await sizes();
        expect(out.start.fontScaleHidden, 'Font Scale block not hidden');
        expect(out.start.detected?.includes(`Detected: ${device[0].toUpperCase()}${device.slice(1)}`), `detected line: ${out.start.detected}`);
        // Only engines that implement text-size-adjust (mobile browsers; Chromium) can show it.
        if (out.start.adjustSupported) expect(out.start.adjust.trim() === '100%', `text-size-adjust ${out.start.adjust}`);
        else out.adjustNote = `${engine} does not implement text-size-adjust; not verifiable here`;
        expect(out.start.moonlitNote === false, 'Moonlit note shown without Moonlit');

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

        await page.evaluate(() => document.getElementById('wtm-text-size-reset').click());
        out.reset = await sizes();
        expect(out.reset.body === defaults[device] && out.reset.control === String(defaults[device]), `reset gave ${out.reset.body}px / ${out.reset.control}, expected ${defaults[device]}`);

        await page.evaluate(() => document.getElementById('wtm-feature-textSize').click());
        out.off = await page.evaluate(() => ({
            fontScaleHidden: document.getElementById('font_scale').closest('.flex-container').classList.contains('wtm-hidden'),
            control: Boolean(document.getElementById('wtm-text-size-block')),
            inline: document.body.style.getPropertyValue('--mainFontSize'),
        }));
        expect(!out.off.fontScaleHidden && !out.off.control && out.off.inline === '', `residue after off: ${JSON.stringify(out.off)}`);
        await page.evaluate(() => document.getElementById('wtm-feature-textSize').click());
        await page.waitForTimeout(2500);
        return out;
    },

    async 'edit-caret'(page) {
        await openLongChat(page);
        const vp = page.viewportSize();
        const kb = Math.round(vp.height * 0.57); // layout height with an on-screen keyboard open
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
        const run = async (label) => {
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

        const out = { on: await run('on') };
        expect(out.on.focused === 'TEXTAREA' && out.on.caretAtEnd, `editor did not open with the caret at the end: ${JSON.stringify(out.on)}`);
        expect(visible(out.on.keyboard), `caret hidden after the keyboard opened: ${JSON.stringify(out.on.keyboard)}`);
        expect(visible(out.on.typed), `caret hidden after typing: ${JSON.stringify(out.on.typed)}`);
        expect(notPushedUp(out.on.keyboard), `edit box pushed off the top with room under the caret: ${JSON.stringify(out.on.keyboard)}`);
        expect(notPushedUp(out.on.typed), `edit box pushed off the top after typing: ${JSON.stringify(out.on.typed)}`);

        // Same steps with the feature off, to show the check can fail (core + browser behavior).
        await page.evaluate(() => document.getElementById('wtm-feature-keyboard').click());
        out.off = await run('off');
        out.off.caretHidden = !visible(out.off.keyboard);
        await page.evaluate(() => document.getElementById('wtm-feature-keyboard').click());
        await page.waitForTimeout(2500);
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
        await page.setViewportSize({ width: vp.width, height: 480 });
        await page.waitForTimeout(700);
        out.shrunk = await edge();
        await page.setViewportSize(vp);
        await page.waitForTimeout(700);
        out.restored = await edge();
        for (const k of ['shrunk', 'restored']) {
            expect(out[k].id === out.before.id && Math.abs(out[k].into - out.before.into) <= 4,
                `${k}: bottom edge ${out[k].id}+${Math.round(out[k].into)} vs before ${out.before.id}+${Math.round(out.before.into)}`);
        }
        return out;
    },

    async streaming(page) {
        await openLongChat(page);
        const vp = page.viewportSize();
        await page.focus('#send_textarea');
        await page.setViewportSize({ width: vp.width, height: 480 });
        await page.evaluate(() => { const c = document.getElementById('chat'); c.scrollTop = c.scrollHeight; });
        await page.waitForTimeout(600);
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

    async caret(page) {
        const vp = page.viewportSize();
        const out = {};
        // WTM_FEATURE_OFF=keyboard runs the same steps with that feature off, to show the check can fail.
        if (process.env.WTM_FEATURE_OFF) await page.evaluate((k) => document.getElementById(`wtm-feature-${k}`).click(), process.env.WTM_FEATURE_OFF);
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
        // Caret line of the focused textarea (mirror measurement in the page) and the visible area.
        const caretInfo = () => page.evaluate(() => {
            const el = document.activeElement;
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            const m = document.createElement('div');
            for (const p of ['boxSizing', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle']) m.style[p] = cs[p];
            Object.assign(m.style, { position: 'absolute', visibility: 'hidden', left: '-9999px', top: '0', width: r.width + 'px', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
            m.textContent = el.value.slice(0, el.selectionEnd);
            const s = document.createElement('span'); s.textContent = '\u200b'; m.append(s); document.body.append(m);
            const top = r.top + parseFloat(cs.borderTopWidth) + s.offsetTop - el.scrollTop;
            const bottom = top + s.offsetHeight; m.remove();
            const vv = window.visualViewport;
            const scroller = el.closest('.drawer-content') ?? el.parentElement;
            const box = scroller.getBoundingClientRect();
            const visible = Math.min((vv?.offsetTop ?? 0) + (vv?.height ?? innerHeight), box.top + scroller.clientTop + scroller.clientHeight);
            return { bottom: Math.round(bottom), viewBottom: Math.round(visible), scrollTop: Math.round(scroller.scrollTop), kb: document.body.classList.contains('wtm-kb-open') };
        });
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
            expect(out.before.bottom > 480 - 34, `setup: caret line at ${out.before.bottom} would not be covered by the keyboard`);
            await page.setViewportSize({ width: vp.width, height: 480 });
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
            if (process.env.WTM_FEATURE_OFF) await page.evaluate((k) => document.getElementById(`wtm-feature-${k}`).click(), process.env.WTM_FEATURE_OFF);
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
            formBottom: Math.round(form.bottom),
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
    await keyboard(500, 200);
    await page.evaluate(() => window.__vvStub.pan(200)); // WebKit's own slide
    await page.waitForTimeout(500);
    out.own = await measure();
    expect(out.own.overlay, 'wtm-kb-overlay not set with focus in the chat input');
    expect(out.own.scrollY === 0 && out.own.vvTop === 0, `page still slid: scrollY ${out.own.scrollY}, visual offsetTop ${out.own.vvTop}`);
    expect(Math.abs(out.own.formBottom - 500) <= 2, `input area bottom at ${out.own.formBottom}, visible bottom 500`);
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
    await keyboard(500, 200);
    await page.evaluate(() => window.__vvStub.pan(200));
    await page.waitForTimeout(500);
    out.foreign = await measure();
    expect(!out.foreign.overlay, 'guard active with focus in a foreign overlay');
    expect(out.foreign.ourScrollTo === 0, `guard called scrollTo ${out.foreign.ourScrollTo}x for a foreign overlay`);
    await page.evaluate(() => document.getElementById('wp-test-portal').remove());
    await closeKeyboard();

    // Weyland-LTM's panel, if it is installed: it must still fit in the visible 500px.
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
        await keyboard(500, 200);
        await page.evaluate(() => window.__vvStub.pan(200));
        await page.waitForTimeout(500);
        out.ltmPanel = await page.evaluate(() => { const r = document.querySelector('[data-wtm-test-ltm]').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
        expect(out.ltmPanel.bottom <= 502, `LTM panel bottom ${out.ltmPanel.bottom} below the visible 500px`);
        await page.keyboard.press('Escape');
        await closeKeyboard();
    }

    // Feature off: the stubbed keyboard changes nothing of ours.
    await page.evaluate(() => document.getElementById('wtm-feature-keyboard').click());
    await page.waitForTimeout(300);
    const formBefore = (await measure()).formBottom;
    await page.focus('#send_textarea');
    await page.evaluate(() => { window.__vvStub.calls = 0; });
    await keyboard(500, 200);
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
    let result;
    try {
        if (!scenarios[scenario]) throw new Error(`Unknown scenario ${scenario}`);
        result = await scenarios[scenario](page, { engine, profile, streamlined, expect });
    } finally {
        await browser.close();
    }
    console.log(JSON.stringify({ engine, scenario, profile, streamlined, ok: failures.length === 0, failures, result }));
    process.exitCode = failures.length ? 1 : 0;
}
