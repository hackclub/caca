// KiCad's grid and keys in the board and schematic viewers.

import test from 'node:test';
import assert from 'node:assert/strict';
import { dotsAlong, GRIDS, pitchAt } from '../viewer/src/boards/grid.js';
import { press } from '../viewer/src/boards/keys.js';
import { nextCopper } from '../viewer/src/boards/layers.js';
import { keyOf } from '../viewer/src/keys.js';

const pressed = (key, more = {}) => ({ key, ...more });

test("the grid starts on KiCad's sizes", () => {
    const start = (what) => GRIDS[what].sizes[GRIDS[what].start];
    assert.deepEqual([start('board').words, start('sheet').words], ['0.5 mm', '50 mil (1.27 mm)']);
    assert.deepEqual([start('board').size, start('sheet').size], [0.5, 1.27]);
    assert.equal(GRIDS.board.sizes.length, 22);
});

test('dots that would be too close together are ten times as far apart', () => {
    assert.equal(pitchAt(0.5, 30), 0.5);
    // (Ten pixels is still too close.)
    assert.equal(pitchAt(0.5, 20), 5);
    assert.equal(pitchAt(0.5, 1), 50);
});

test('every tenth dot is a bigger one, counted from where the grid starts', () => {
    // 20 pixels apart, with the design's 0 at 50 and the grid 1 mm on from that.
    const dots = dotsAlong(300, 50, 1, 1, 20);
    assert.deepEqual(dots.map(([at]) => at).slice(0, 3), [10, 30, 50]);
    assert.deepEqual(dots.filter(([, isTenth]) => isTenth), [[70, true], [270, true]]);
    assert.ok(dots.every(([at]) => at >= 0 && at <= 300));
});

test('keys go by the names KiCad gives them', () => {
    assert.equal(keyOf(pressed('n')), 'N');
    assert.equal(keyOf(pressed('N', { shiftKey: true })), 'Shift+N');
    // (Caps Lock.)
    assert.equal(keyOf(pressed('N')), 'N');
    assert.equal(keyOf(pressed('+', { shiftKey: true })), '+');
    assert.equal(keyOf(pressed('~', { shiftKey: true })), '~');
    assert.equal(keyOf(pressed('PageUp')), 'Page Up');
    assert.equal(keyOf(pressed('ArrowUp', { altKey: true })), 'Alt+Up');
    assert.equal(keyOf(pressed('Z', { metaKey: true, shiftKey: true })), 'Ctrl+Shift+Z');
    // What a Mac types with Option, and AltGr where that types a ~.
    assert.equal(keyOf(pressed('£', { altKey: true, code: 'Digit3' })), 'Alt+3');
    assert.equal(keyOf(pressed('~', { altKey: true, ctrlKey: true, getModifierState: (name) => name === 'AltGraph' })), '~');
});

test('a key does its one thing, and once when it is held down', () => {
    const did = [];
    const keys = [{ title: 'Layers', keys: { H: ['Inactive layers', () => did.push('H')], '+': ['Next layer', () => did.push('+')], Esc: ['Only in the list'] } }];
    assert.ok(press(pressed('h'), keys));
    assert.ok(press(pressed('h', { repeat: true }), keys));
    assert.ok(press(pressed('+', { repeat: true }), keys));
    assert.equal(press(pressed('h', { ctrlKey: true }), keys), false);
    assert.equal(press(pressed('x'), keys), false);
    assert.equal(press(pressed('Esc'), keys), false);
    assert.deepEqual(did, ['H', '+']);
});

test('+ and - go round the copper layers that show', () => {
    const layers = [['F.Cu', 'top'], ['B.Cu', 'bottom'], ['In1.Cu', 'inner'], ['In2.Cu', 'inner']].map(([name, side]) => ({ name, side, kind: 'copper' }));
    layers.push({ name: 'F.SilkS', side: 'top', kind: 'silk' });
    const name = (k) => layers[k].name;
    const round = (by, from, counts) => [0, 0, 0, 0].map(() => name(from = nextCopper(layers, from, by, counts)));
    assert.deepEqual(round(1, 0), ['In1.Cu', 'In2.Cu', 'B.Cu', 'F.Cu']);
    assert.deepEqual(round(-1, 0), ['B.Cu', 'In2.Cu', 'In1.Cu', 'F.Cu']);
    assert.deepEqual(round(1, 0, (k) => name(k) !== 'In1.Cu'), ['In2.Cu', 'B.Cu', 'F.Cu', 'In2.Cu']);
    // From another kind of layer, to the far side or the near one.
    assert.deepEqual([name(nextCopper(layers, 4, 1)), name(nextCopper(layers, 4, -1))], ['B.Cu', 'F.Cu']);
    assert.equal(nextCopper([layers[4]], 0, 1), 0);
});
