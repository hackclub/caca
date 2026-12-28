import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FORMATS, toExport } from '../viewer/src/exports.js';
import { iconSet } from '../viewer/src/icons.js';

const of = (component, name, extra = {}) => ({ component, body: { name }, shown: true, rolled: false, ...extra });
const names = (list) => list.map(({ body }) => body.name);

describe('which bodies are exported', () => {
    const [a, b, c, d] = [of(0, 'A'), of(0, 'B', { shown: false }), of(1, 'C'), of(2, 'D', { shown: false })];
    const all = [a, b, c, d];
    it('takes all that is shown when nothing is selected', () => {
        assert.deepEqual(names(toExport([], all, [])), ['A', 'C']);
    });
    it('takes a selected body, hidden or not', () => {
        assert.deepEqual(names(toExport([b, a], all, [])), ['A', 'B']);
    });
    it('takes a component\'s shown bodies, and all of a hidden one\'s', () => {
        assert.deepEqual(names(toExport([{ components: new Set([0]) }], all, [])), ['A']);
        assert.deepEqual(names(toExport([{ components: new Set([2]) }], all, [])), ['D']);
        // One in both is taken once.
        assert.deepEqual(names(toExport([a, { components: new Set([0, 1]) }], all, [])), ['A', 'C']);
    });
    it('takes them as they were at the marker', () => {
        const finished = [{ ...a, rolled: true }, b, { ...c, rolled: true }, { ...d, rolled: true }];
        const was = { component: 0, body: { name: 'Body', of: a.body }, shown: true };
        const gone = { component: 0, body: { name: 'Tool' }, shown: true };
        const same = { component: 1, body: { name: 'C' }, shown: true };
        const earlier = [was, gone, same];
        assert.deepEqual(toExport([a], finished, earlier), [was]);
        assert.deepEqual(toExport([c], finished, earlier), [same]);
        assert.deepEqual(toExport([{ components: new Set([0]) }], finished, earlier), [was, gone]);
        assert.deepEqual(toExport([gone], finished, earlier), [gone]);
        // D isn't there yet, and B is as it ends up.
        assert.deepEqual(toExport([d], finished, earlier), []);
        assert.deepEqual(toExport([b], finished, earlier), [b]);
        assert.deepEqual(toExport([], finished, earlier), [was, gone, same]);
    });
});

it('every kind of file has an icon that no other has', () => {
    const { exports } = iconSet();
    assert.deepEqual(Object.keys(exports), FORMATS.map(([id]) => id));
    assert.equal(new Set(Object.values(exports)).size, FORMATS.length);
    assert.equal(iconSet({ exports: { stl: 'mine' } }).exports.stl, 'mine');
});
