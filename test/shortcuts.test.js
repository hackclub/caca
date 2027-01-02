// The list of keyboard shortcuts: what opens it, and what it says of the keys.

import test from 'node:test';
import assert from 'node:assert/strict';
import { doing, isAsking, isSearching, keyOf, movesBy, nameOf } from '../viewer/src/keys.js';
import { linesOf } from '../viewer/src/shortcuts.js';

const pressed = (key, more = {}) => ({ key, ...more });
const graph = (name) => name === 'AltGraph';

test('a ? is asked for with whatever key the keyboard has it on', () => {
    // English, German (Shift+ß) and Russian (Shift+7), one with nothing held, and one with AltGr, which Windows has as Ctrl and Alt.
    for (const code of ['Slash', 'Minus', 'Digit7']) assert.ok(isAsking(pressed('?', { shiftKey: true, code })));
    assert.ok(isAsking(pressed('?')));
    assert.ok(isAsking(pressed('?', { ctrlKey: true, altKey: true, getModifierState: graph })));
    assert.ok(isAsking(pressed('؟', { shiftKey: true })));
    // The same key without it, and what the browser may have Ctrl or Cmd with it for.
    for (const one of [pressed('/'), pressed('ß'), pressed('?', { ctrlKey: true }), pressed('?', { metaKey: true, shiftKey: true }), pressed('Shift', { shiftKey: true })]) assert.equal(isAsking(one), false);
});

test('a key does what its group says, and one that is only listed does nothing', () => {
    const [fit, other] = [() => 'fit', () => 'other'];
    const groups = [{ title: 'View', keys: { Home: ['Fit the view', fit], Esc: ['Let go'] } }, { title: 'Viewer', keys: { Home: ['Something else', other], F: ['Full page', other] } }];
    assert.equal(doing(groups, 'Home'), fit);
    assert.equal(doing(groups, 'F'), other);
    assert.equal(doing(groups, 'Esc'), undefined);
    assert.equal(doing(groups, 'constructor'), undefined);
    assert.deepEqual([nameOf('ArrowLeft'), nameOf('PageUp'), nameOf('f'), nameOf('End')], ['Left', 'Page Up', 'F', 'End']);
});

test('keys that do the same share a line, and the arrows are one', () => {
    const does = () => {};
    const lines = linesOf({
        Home: ['Fit the view', does],
        'Ctrl+Home': ['Fit the view', does],
        'Shift+Up': ['Move the view', does],
        'Shift+Down': ['Move the view', does],
        'Shift+Left': ['Move the view', does],
        'Shift+Right': ['Move the view', does],
        '+': ['Next layer', does],
        'Page Up': undefined,
    }, false);
    assert.deepEqual(lines, [
        { words: 'Fit the view', presses: [['Home'], ['Ctrl', 'Home']] },
        { words: 'Move the view', presses: [['Shift', 'Arrow keys']] },
        { words: 'Next layer', presses: [['+']] },
    ]);
});

test('a Mac has Cmd and Option', () => {
    const keys = { 'Ctrl+Shift+Z': ['Redo'], 'Alt+Backspace': ['Sheet above'], 'Alt+Drag': ['Turn it freely'] };
    assert.deepEqual(linesOf(keys, true).map(({ presses }) => presses[0].join('+')), ['Cmd+Shift+Z', 'Option+Delete', 'Option+Drag']);
    assert.deepEqual(linesOf(keys, false).map(({ presses }) => presses[0].join('+')), Object.keys(keys));
    // (And there Cmd is pressed for what is kept as Ctrl.)
    assert.equal(keyOf(pressed('z', { metaKey: true, shiftKey: true })), 'Ctrl+Shift+Z');
});

test('a / is for searching on any keyboard, and not with Ctrl, Cmd or Alt', () => {
    for (const more of [{}, { shiftKey: true, code: 'Digit7' }, { ctrlKey: true, altKey: true, getModifierState: graph }]) assert.ok(isSearching(pressed('/', more)));
    for (const one of [pressed('/', { ctrlKey: true }), pressed('/', { metaKey: true }), pressed('/', { altKey: true }), pressed('?', { shiftKey: true })]) assert.equal(isSearching(one), false);
});

test('the arrows stay with what moves by them', () => {
    const inside = (given) => ({ closest: (list) => list.includes(given) });
    assert.equal(movesBy(inside('.cad-marker'), 'ArrowLeft'), true);
    assert.equal(movesBy(inside('.cad-files-pane'), 'ArrowDown'), true);
    assert.equal(movesBy(inside('.cad-files-pane'), 'Home'), false);
    assert.equal(movesBy(inside('.cad-marker'), 's'), false);
    assert.equal(movesBy(inside('.cad-stage'), 'ArrowLeft'), false);
    assert.equal(movesBy({}, 'ArrowLeft'), false);
});
