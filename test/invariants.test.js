import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const skip = new Set(['test', 'node_modules', '.git', '.scratch', '.superpowers', 'docs']);

function walk(dir, out = []) {
    for (const name of readdirSync(dir)) {
        if (skip.has(name)) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else out.push(p);
    }
    return out;
}
const files = walk(root);
const js = files.filter(f => f.endsWith('.js'));
const read = f => readFileSync(f, 'utf8');

test('there is code to check', () => assert.ok(js.length > 0));

test('no hardcoded install path', () => {
    for (const f of files.filter(f => /\.(js|css|json|html)$/.test(f))) assert.ok(!read(f).includes('third-party/'), relative(root, f));
});

test('no HTML string injection', () => {
    for (const f of js) assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(read(f)), relative(root, f));
});

test('no position: fixed in CSS', () => {
    for (const f of files.filter(f => f.endsWith('.css'))) assert.ok(!/position\s*:\s*fixed/.test(read(f)), relative(root, f));
});

test('never writes font_scale, chat or chat_metadata', () => {
    for (const f of js) {
        const s = read(f);
        assert.ok(!/font_scale\s*=[^=]/.test(s), `${relative(root, f)} writes font_scale`);
        assert.ok(!/context\.chat\b|chat_metadata/.test(s), `${relative(root, f)} touches chat`);
    }
});

test('core URL imports only in index.js', () => {
    for (const f of js) {
        if (relative(root, f) === 'index.js') continue;
        assert.ok(!/from\s+['"]\//.test(read(f)), relative(root, f));
    }
});
