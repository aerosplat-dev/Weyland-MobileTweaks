// node test/live/run.mjs [essentials|full]
// Runs live scenarios against the server in WT_URL, each in its own browser session, then puts back
// the settings the checks touch. Touch WebKit stands in for iPhone/iPad, touch Chromium and Firefox
// for Android.
//
// essentials (default, about 10 minutes): each scenario only where its result can differ.
//   Layout checks run on iPhone, Android and desktop, in both layouts, plus iPad landscape (wider
//   than 1000px, core's iOS block) and Firefox. Behaviour checks (keyboard, thinking, text size)
//   run once per phone platform: they do not depend on the layout.
// full (over an hour): every scenario on every engine, screen size and layout. Before a release.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { backupSettings, restoreSettings, untouchedChanges, ENGINES, PROFILES } from './harness.mjs';

const check = fileURLToPath(new URL('./check.mjs', import.meta.url));
const { scenarios } = await import('./check.mjs');
const ALL = Object.keys(scenarios);

const LAYOUT = ['boot', 'layout-top', 'top-bar-size', 'layout-input', 'world-info', 'menu-fit'];
const BEHAVIOUR = ['message-bg', 'message-header', 'text-size', 'edit-caret', 'anchor', 'streaming', 'caret'];

/** [engine, profile, layout ('sui' | 'full' | null: leave the operator's layout), scenarios] */
const PLANS = {
    essentials: [
        ['webkit', 'phone-portrait', 'sui', [...LAYOUT, ...BEHAVIOUR, 'ios-slide']],
        ['webkit', 'phone-portrait', 'full', LAYOUT],
        ['chromium', 'phone-portrait', 'sui', [...LAYOUT, ...BEHAVIOUR]],
        ['chromium', 'phone-portrait', 'full', LAYOUT],
        ['webkit', 'tablet-landscape', 'full', [...LAYOUT, 'message-header']],
        ['firefox', 'phone-portrait', 'full', LAYOUT],
        ['chromium', 'desktop', 'sui', LAYOUT],
        ['chromium', 'desktop', 'full', [...LAYOUT, 'message-bg', 'message-header', 'text-size']],
        ['chromium', 'desktop', null, ['ui-switch']],
    ],
    full: [
        ...ENGINES.flatMap(e => Object.keys(PROFILES).flatMap(p => ['sui', 'full'].map(l => [e, p, l, ALL.filter(s => s !== 'ui-switch')]))),
        ...ENGINES.map(e => [e, 'desktop', null, ['ui-switch']]),
    ],
};

const planName = process.argv[2] ?? 'essentials';
const plan = PLANS[planName];
if (!plan) throw new Error(`Unknown plan ${planName}: ${Object.keys(PLANS).join(', ')}`);

backupSettings();
const failed = [];
let runs = 0;
try {
    for (const [engine, profile, layout, names] of plan) {
        const flags = [`--profile=${profile}`, ...(layout ? [layout === 'sui' ? '--streamlined' : '--full'] : [])];
        const row = [];
        for (const name of names) {
            runs++;
            const run = spawnSync(process.execPath, ['--max-old-space-size=1024', check, engine, name, ...flags], { encoding: 'utf8', timeout: 400000, env: process.env });
            let r;
            try { r = JSON.parse(run.stdout.trim().split('\n').at(-1)); } catch { r = { ok: false, failures: [`crashed: ${(run.stderr || '').trim().split('\n').at(-1)}`] }; }
            row.push(r.ok ? 'ok' : 'FAIL');
            if (!r.ok) failed.push(`${engine} ${profile} ${layout ?? ''} ${name}: ${r.failures.join('; ')}`);
        }
        console.log(`${engine} ${profile} ${layout ?? '(own layout)'}: ${names.map((n, i) => `${n} ${row[i]}`).join(', ')}`);
    }
} finally {
    restoreSettings();
}
console.log(`${runs - failed.length}/${runs} passed (${planName})`);
for (const f of failed) console.log(`  ${f}`);
const left = untouchedChanges();
if (left.length) console.log(`settings changed outside the checks: ${left.join(', ')}`);
process.exitCode = failed.length ? 1 : 0;
