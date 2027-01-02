// The theme's button in the bar: what a press goes to, and what is kept.

import assert from 'node:assert/strict';
import { test } from 'node:test';

let opened = 0;
// Opens the page with this kept from last time. Without storage, `kept` throws.
async function open(kept) {
    const root = { dataset: {} };
    const classes = new Set();
    const button = {
        dataset: {}, classList: classes,
        setAttribute(name, value) { this[name] = value; },
        addEventListener(type, run) { this[type] = run; },
    };
    globalThis.document = { documentElement: root, getElementById: () => button };
    globalThis.localStorage = {
        getItem() { if (kept === null) throw new Error('off'); return kept; },
        setItem(key, value) { if (kept === null) throw new Error('off'); kept = value; },
    };
    await import(`../site/src/theme-choice.js?${opened++}`);
    return { button, classes, theme: () => root.dataset.theme, kept: () => kept };
}

test('a press goes from night to day to auto, and each is kept', async () => {
    const page = await open('dark');
    assert.equal(page.theme(), 'dark');
    const seen = [];
    for (let k = 0; k < 3; k++) { page.button.click(); seen.push([page.theme(), page.kept(), page.button.title]); }
    assert.deepEqual(seen, [
        ['light', 'light', 'Theme: day'],
        [undefined, '', 'Theme: auto (follows your system)'],
        ['dark', 'dark', 'Theme: night'],
    ]);
    assert.equal(page.button['aria-label'], 'Theme: night');
});

test('a theme picked in the old list still holds, and the icon moves only once pressed', async () => {
    const page = await open('light');
    assert.equal(page.button.dataset.picked, 'light');
    assert.equal(page.classes.has('was-pressed'), false);
    page.button.click();
    assert.ok(page.classes.has('was-pressed'));
});

test('it is auto with nothing kept, a theme that is gone, or no storage', async () => {
    for (const kept of ['', 'sepia', null]) {
        const page = await open(kept);
        assert.equal(page.theme(), undefined);
        assert.equal(page.button.dataset.picked, 'auto');
        page.button.click();
        assert.equal(page.theme(), 'dark');
    }
});
