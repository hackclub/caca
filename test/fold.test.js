// What slides open and shut: how far, from where, and what a second press does.

import test from 'node:test';
import assert from 'node:assert/strict';
import { foldable, heightsOf, onceStill, slide } from '../viewer/src/fold.js';

const place = (top, height) => ({ top, height, bottom: top + height });
const node = (rect, style = {}, parentElement = null) => ({ getBoundingClientRect: () => rect, style: { overflowY: 'visible', ...style }, parentElement, scrollTop: 0 });
const styleOf = (one) => one.style;

test('it goes down to its head, and up to all of it', () => {
    const box = node(place(100, 320), { paddingTop: '10px', paddingBottom: '12px', borderTopWidth: '1px' });
    assert.deepEqual(heightsOf(box, node(place(111, 20)), { styleOf, room: 900 }), { shut: 43, open: 320, past: 0, pane: null, inner: 23 });
});

test('of a long one, only what can be seen moves', () => {
    const pane = node(place(50, 400), { overflowY: 'auto' });
    const list = node(place(100, 5000), {}, pane);
    assert.equal(heightsOf(list, node(place(100, 24)), { styleOf, room: 900 }).open, 350);
    assert.equal(heightsOf(list, node(place(100, 24)), { styleOf, room: 300 }).open, 200);
    // Scrolled 1000 down, with its head still at the top of the pane.
    const { open, past, pane: found } = heightsOf(node(place(-950, 5000), {}, pane), node(place(50, 24)), { styleOf, room: 900 });
    assert.deepEqual([open, past, found], [400, 1000, pane]);
});

function folding({ animates = true } = {}) {
    globalThis.getComputedStyle = styleOf;
    globalThis.innerHeight = 900;
    const classes = new Set();
    const box = node(place(0, 200));
    box.classList = { add: (...names) => names.forEach((name) => classes.add(name)), remove: (...names) => names.forEach((name) => classes.delete(name)), toggle: (name, on) => classes[on ? 'add' : 'delete'](name) };
    const motion = { turned: 0, reverse() { this.turned++; } };
    if (animates) box.animate = (frames) => { motion.frames = frames.map(({ height }) => height); return motion; };
    return { box, head: node(place(0, 20)), classes, motion };
}

test('it stays laid out until it is shut, and then says so', () => {
    const { box, head, classes, motion } = folding();
    const said = [];
    slide(box, head, false, (open) => said.push(open));
    onceStill(box, () => said.push('still'));
    assert.deepEqual([motion.frames, [...classes], said], [['200px', '20px'], ['is-closing', 'is-sliding'], []]);
    motion.onfinish();
    assert.deepEqual([[...classes], said], [[], [false, 'still']]);
    onceStill(box, () => said.push('at once'));
    assert.equal(said.at(-1), 'at once');
});

test('pressed again on the way, it turns round', () => {
    const { box, head, classes, motion } = folding();
    const said = [];
    slide(box, head, false, (open) => said.push(open));
    slide(box, head, true);
    assert.deepEqual([motion.turned, classes.has('is-closing')], [1, false]);
    motion.onfinish();
    assert.deepEqual(said, [true]);
});

test('where nothing can move, it is there at once', () => {
    const { box, head, classes } = folding({ animates: false });
    const said = [];
    slide(box, head, false, (open) => said.push(open));
    assert.deepEqual([said, classes.size], [[false], 0]);
});

test('pressed twice in a row, it selects no text', () => {
    const head = new EventTarget();
    foldable({ querySelector: () => head });
    const isStopped = (detail) => !head.dispatchEvent(Object.assign(new Event('mousedown', { cancelable: true }), { detail }));
    assert.deepEqual([1, 2, 3].map(isStopped), [false, true, true]);
});
