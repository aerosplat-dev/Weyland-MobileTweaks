import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const lib = fileURLToPath(new URL('../lib/', import.meta.url));

test('pure lib modules import in Node with no browser globals', async () => {
    const files = readdirSync(lib).filter(f => f.endsWith('.js'));
    assert.ok(files.length > 0);
    for (const f of files) await import(pathToFileURL(join(lib, f)).href);
});
