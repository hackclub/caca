// The sheets of a schematic as a tree that opens and closes, and the room its list
// takes.

import test from 'node:test';
import assert from 'node:assert/strict';
import { inTree } from '../viewer/src/boards/sheet.js';
import { readKiCad } from '../viewer/src/boards/reader.js';
import { roomFor } from '../viewer/src/dom.js';
import { caretOf, unfold } from '../viewer/src/tree.js';
import { deepSchematic } from './boards.js';

const names = (sheets, nodes) => Object.fromEntries(nodes.map(({ k, under }) => [sheets[k].name, names(sheets, under)]));

test('each sheet is under the one it is placed on', async () => {
    const files = Object.entries(deepSchematic()).map(([name, text]) => ({ name, bytes: new TextEncoder().encode(text) }));
    const { sheets } = (await readKiCad(files)).schematic;
    assert.equal(sheets.length, 11);
    assert.deepEqual(Object.values(names(sheets, inTree(sheets))), [{
        Power: { 'USB input': {}, Regulators: { Digital: {}, Analogue: {} } },
        Controller: {},
        Outputs: { 'Output 1': {}, 'Output 2': {}, 'Output 3': {} },
    }]);
});

test('sheets that lead nowhere, or round in a ring, are all there once', () => {
    const sheets = [-1, 0, 7, 4, 3].map((parent, k) => ({ parent, name: String(k) }));
    assert.deepEqual(inTree(sheets), [{ k: 0, under: [{ k: 1, under: [] }] }, ...[2, 3, 4].map((k) => ({ k, under: [] }))]);
});

// As much of an element as the arrows use.
class Fake extends EventTarget {
    constructor(className = '') { super(); this.classes = new Set(className.split(' ')); this.children = []; this.parentElement = null; }
    set className(value) { this.classes = new Set(value.split(' ')); }
    get classList() { return { contains: (name) => this.classes.has(name), toggle: (name, on = !this.classes.has(name)) => { this.classes[on ? 'add' : 'delete'](name); return on; } }; }
    setAttribute(name, value) { this[name] = value; }
    append(...more) { for (const one of more) { one.parentElement = this; this.children.push(one); } return this; }
    closest(selector) { return this.classes.has(selector.slice(1)) ? this : this.parentElement?.closest(selector) ?? null; }
    querySelector(selector) { for (const one of this.children) { const found = one.classes.has(selector.slice(1)) ? one : one.querySelector(selector); if (found) return found; } return null; }
    click() { this.dispatchEvent(new Event('click')); }
}
function node(label, ...under) {
    const item = new Fake('cad-node');
    const row = new Fake('cad-row');
    const caret = caretOf(item, label, '');
    item.append(row.append(caret), new Fake('cad-children').append(...under.map((one) => one.item)));
    return { item, row, caret, open: () => item.classes.has('is-open') };
}

test('an arrow closes what is under it, and opening a sheet inside opens it again', () => {
    globalThis.document = { createElement: () => new Fake() };
    const digital = node('Digital');
    const regulators = node('Regulators', digital);
    const power = node('Power', regulators);
    new Fake('cad-tree').append(power.item);
    assert.deepEqual([power.open(), power.caret.title], [true, 'Collapse Power']);
    power.caret.click();
    regulators.caret.click();
    assert.deepEqual([power.open(), power.caret.title, power.caret['aria-label']], [false, 'Expand Power', 'Expand Power']);
    unfold(regulators.row);
    assert.deepEqual([power.open(), regulators.open()], [true, false]);
    unfold(digital.row);
    assert.deepEqual([regulators.open(), regulators.caret.title], [true, 'Collapse Regulators']);
});

test('a drawing keeps clear of the list, unless that leaves it little', () => {
    const room = (offsetWidth, whole) => roomFor({ offsetWidth }, whole);
    assert.equal(room(300, 1280), 308);
    assert.equal(room(900, 1280), 908);
    assert.equal(room(1100, 1280), 0);
    assert.equal(room(200, 390), 0);
    assert.equal(room(0, 1280), 0);
});
