// node test/live/check.mjs <engine> <scenario> [--profile=<name>] [--streamlined|--full] [--moonlit]
import { openSession, openLongChat, PROFILES, scratch } from './harness.mjs';

const args = process.argv.slice(2);
const [engine, scenario] = args.filter(a => !a.startsWith('--'));
const flag = (name) => args.find(a => a.startsWith(`--${name}`));
const profile = flag('profile')?.split('=')[1] ?? 'phone-portrait';
const streamlined = flag('streamlined') ? true : flag('full') ? false : undefined;
const moonlit = Boolean(flag('moonlit'));

const failures = [];
const expect = (cond, msg) => { if (!cond) failures.push(msg); };
const setClass = (page, cls, on) => page.evaluate(([c, o]) => document.body.classList.toggle(c, o), [cls, on]);
const shot = (page, name) => page.screenshot({ path: `${scratch}${name}-${engine}-${profile}-${streamlined ? 'sui' : 'full'}.png` });
const bodyClasses = (page) => page.evaluate(() => [...document.body.classList].filter(c => c.startsWith('wtm-')));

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
            const gaps = items.slice(1).map((it, i) => Math.round((it.r.left - items[i].r.right) * 10) / 10);
            const rows = new Set(items.map(it => Math.round((it.r.top + it.r.bottom) / 2 / 4)));
            return { ids: items.map(i => i.id), gaps, left: items[0].r.left - h.left, right: h.right - items.at(-1).r.right, rows: rows.size };
        });
        const tb = await topBar();
        expect(Math.max(...tb.gaps) - Math.min(...tb.gaps) <= 1, `unequal gaps ${tb.gaps}`);
        expect(Math.abs(tb.left - tb.right) <= 2, `not centered: left ${tb.left} right ${tb.right}`);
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
            };
        });
        if (m.narrow) {
            expect(Math.abs(m.ta.w - m.nonQR.w) <= 2, `textarea ${m.ta.w} not full width of ${m.nonQR.w}`);
            expect(m.left.t >= m.ta.b - 1 && m.right.t >= m.ta.b - 1, 'button groups not below the textarea');
            expect(Math.abs(m.left.l - m.nonQR.l) <= 2 && Math.abs(m.right.r - m.nonQR.r) <= 2, 'button groups not at the edges');
            expect(m.qr.t >= m.nonQR.b - 1, `QR bar (top ${m.qr.t}) not below the input (bottom ${m.nonQR.b})`);
            if (streamlined) expect(m.qr.h <= 39, `QR bar ${m.qr.h}px tall, more than one row`);
        } else {
            expect(m.qr.b <= m.nonQR.t + 1, 'wide screen: QR bar should stay above the input as in core');
        }
        if (streamlined === false) expect(m.wrap === 'nowrap', `quick-reply-ext one-row rule lost: ${m.wrap}`);
        expect(m.sendHit, 'send button is covered');
        await shot(page, 'input');
        return m;
    },
};

if (import.meta.url === `file://${process.argv[1]}`) {
    const { browser, page } = await openSession(engine, profile, { moonlit, streamlined });
    let result;
    try {
        if (!scenarios[scenario]) throw new Error(`Unknown scenario ${scenario}`);
        result = await scenarios[scenario](page, { engine, profile, streamlined, moonlit, expect });
    } finally {
        await browser.close();
    }
    console.log(JSON.stringify({ engine, scenario, profile, streamlined, moonlit, ok: failures.length === 0, failures, result }));
    process.exitCode = failures.length ? 1 : 0;
}
