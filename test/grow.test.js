// A dialog that grows and shrinks as what is in it changes, and stays where it was scrolled.

import test from 'node:test';
import assert from 'node:assert/strict';
import { growing } from '../viewer/src/grow.js';

// A dialog as high as it is told, and a window whose observers speak when the test does.
function setUp() {
    let [tell, resize] = [null, null];
    const page = {
        MutationObserver: class { constructor(step) { tell = step; } observe() {} disconnect() { tell = () => {}; } },
        ResizeObserver: class { constructor(step) { resize = step; } observe() {} disconnect() {} },
    };
    const classes = new Set();
    const parts = { body: null, title: null };
    const panel = Object.assign(new EventTarget(), {
        hidden: true, offsetHeight: 0, moves: [],
        classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
        querySelector: (name) => parts[name.replace('.cad-dialog-', '')],
        animate([from, to]) { const motion = { cancel() { this.cancelled = true; } }; this.moves.push([from.height, to.height]); this.motion = motion; return motion; },
    });
    const fill = (title, height, { tall = false } = {}) => {
        parts.title = { textContent: title };
        parts.body = { scrollTop: 0, scrollHeight: tall ? 900 : 50, clientHeight: 50 };
        Object.assign(panel, { hidden: false, offsetHeight: height });
        tell();
    };
    const end = new AbortController();
    growing(panel, { page, signal: end.signal });
    return { panel, parts, classes, fill, end, resize: () => resize(), close() { panel.hidden = true; tell(); } };
}

test('it goes from the height it had to the new one, and not as it opens', () => {
    const { panel, classes, fill, close } = setUp();
    fill('MEASURE', 120);
    assert.deepEqual(panel.moves, []);
    fill('MEASURE', 200);
    assert.deepEqual([panel.moves, [...classes]], [[['120px', '200px']], ['is-growing']]);
    panel.motion.onfinish();
    assert.equal(classes.size, 0);
    fill('MEASURE', 200);
    assert.equal(panel.moves.length, 1);
    close();
    fill('MEASURE', 90);
    assert.equal(panel.moves.length, 1);
});

test('more room, or less, is no change of its own', () => {
    const { panel, fill, resize } = setUp();
    fill('MEASURE', 300, { tall: true });
    panel.offsetHeight = 240;
    resize();
    fill('MEASURE', 240, { tall: true });
    assert.deepEqual(panel.moves, []);
});

test('filled again it is scrolled as far as it was, and under another title from the top', () => {
    const { panel, parts, classes, fill } = setUp();
    fill('MEASURE', 300, { tall: true });
    parts.body.scrollTop = 70;
    const scroll = Object.assign(new Event('scroll'));
    Object.defineProperty(scroll, 'target', { value: parts.body });
    panel.dispatchEvent(scroll);
    fill('MEASURE', 320, { tall: true });
    assert.equal(parts.body.scrollTop, 70);
    // (It still has its scrollbar on the way.)
    assert.equal(classes.size, 0);
    fill('EXTRUDE', 320, { tall: true });
    assert.equal(parts.body.scrollTop, 0);
});

test('once the viewer is gone it does nothing more', () => {
    const { panel, fill, end } = setUp();
    fill('MEASURE', 120);
    end.abort();
    fill('MEASURE', 200);
    assert.deepEqual(panel.moves, []);
});
