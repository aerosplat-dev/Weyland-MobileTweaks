// node test/live/check.mjs <engine> <scenario> [--profile=<name>] [--streamlined|--full] [--moonlit]
import { openSession, PROFILES } from './harness.mjs';

const args = process.argv.slice(2);
const [engine, scenario] = args.filter(a => !a.startsWith('--'));
const flag = (name) => args.find(a => a.startsWith(`--${name}`));
const profile = flag('profile')?.split('=')[1] ?? 'phone-portrait';
const streamlined = flag('streamlined') ? true : flag('full') ? false : undefined;
const moonlit = Boolean(flag('moonlit'));

const failures = [];
const expect = (cond, msg) => { if (!cond) failures.push(msg); };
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
