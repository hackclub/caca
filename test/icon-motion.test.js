// The icons of buttons that turn into one another, and the one that answers a press.

import test from 'node:test';
import assert from 'node:assert/strict';
import { between, holdOut, moveEye } from '../viewer/src/icon-motion.js';
import { iconSet } from '../viewer/src/icons.js';

test('a path goes from one shape to another by its numbers', () => {
    const [from, to] = ['M8 2 13.5 5zM2.5 5', 'M8 4 14.5-5zM.5 5'];
    const halfway = between(from, to, 0.5).match(/-?[\d.]+/g).map(Number);
    assert.deepEqual(halfway, [8, 3, 14, 0, 1.5, 5]);
    // Each number stays one of its own.
    assert.equal(between('l-5.5-3.1', 'l5.5 3.1', 1).match(/-?[\d.]+/g).length, 2);
});

test('the icons that turn into one another are drawn with the same pieces', () => {
    const { tools } = iconSet();
    const form = (icon) => icon.replace(/-?[\d.]+/g, '#').replace(/# +/g, '#');
    for (const all of [['projection', 'perspective'], ['edges', 'shaded', 'wireframe', 'xray']]) {
        for (const name of all) {
            assert.equal(form(tools[name]), form(tools[all[0]]), name);
            if (name !== all[0]) assert.notEqual(tools[name], tools[all[0]]);
        }
    }
});

test('a page that has one icon for both projections keeps it', () => {
    assert.equal(iconSet({ tools: { projection: 'own' } }).tools.perspective, 'own');
    assert.equal(iconSet({ tools: { projection: 'own', perspective: 'other' } }).tools.perspective, 'other');
});

test('the icon goes out, stays so until the view is there, and comes back', () => {
    let now = 0;
    let frames = [];
    const page = { performance: { now: () => now }, requestAnimationFrame: (step) => frames.push(step) };
    const pass = (ms) => { for (let k = 0; k < ms; k += 10) { now += 10; const due = frames; frames = []; due.forEach((step) => step()); } };
    const said = [];
    const icon = { animate([from, to], { fill }) { const way = `${from.transform} to ${to.transform}${fill ? ', held' : ''}`; said.push(way); return { cancel: () => said.push('let go') }; } };
    const button = { querySelector: () => icon };
    let isMoving = true;
    holdOut(button, () => isMoving, page);
    pass(600);
    // Pressed again on the way: it is out already.
    holdOut(button, () => isMoving, page);
    pass(600);
    assert.deepEqual(said, ['none to scale(1.3), held']);
    isMoving = false;
    pass(20);
    assert.deepEqual(said.slice(1), ['scale(1.3) to none', 'let go']);
    assert.equal(frames.length, 0);
    // Where nothing has to move it still goes all the way out.
    holdOut(button, () => false, page);
    pass(100);
    assert.equal(said.length, 4);
    pass(100);
    assert.equal(said.length, 6);
});

test('the eye shrinks away as it is hidden, and comes back, and an icon without one just changes', () => {
    const part = (look) => ({ look, animate(frames) { this.frames = frames; } });
    const eye = part({ stroke: 'ink' });
    const pupil = part({ fill: 'ink' });
    let pressed = true;
    const button = { querySelector: (name) => ({ '.cad-i-eye': eye, '.cad-i-pupil': pupil })[name], getAttribute: () => String(pressed) };
    const styleOf = ({ look }) => look;
    moveEye(button, () => { pressed = false; eye.look = { stroke: 'grey' }; pupil.look = { fill: 'none' }; }, styleOf);
    assert.deepEqual(eye.frames, [{ stroke: 'ink', strokeDasharray: '3px 0px' }, { stroke: 'grey', strokeDasharray: '1.5px 1.5px' }]);
    assert.deepEqual(pupil.frames.map(({ transform, fill }) => [transform, fill]), [['scale(1)', 'ink'], ['scale(0)', 'ink']]);
    moveEye(button, () => { pressed = true; eye.look = { stroke: 'ink' }; pupil.look = { fill: 'ink' }; }, styleOf);
    assert.deepEqual(eye.frames.map(({ strokeDasharray }) => strokeDasharray), ['1.5px 1.5px', '3px 0px']);
    assert.deepEqual(pupil.frames.map(({ transform, fill }) => [transform, fill]), [['scale(0)', 'ink'], ['scale(1)', 'ink']]);
    let changed = 0;
    moveEye({ querySelector: () => null }, () => { changed++; });
    assert.equal(changed, 1);
});
