// A view that zooms by itself: smoothly, and on from where it is when that changes.

import assert from 'node:assert/strict';
import test from 'node:test';
import { easer } from '../viewer/src/ease.js';

// A window whose frames come when the test says so, 16 ms apart.
function setUp() {
    let [time, frames] = [0, []];
    const page = { performance: { now: () => time }, requestAnimationFrame: (step) => frames.push(step) };
    const drawn = [];
    const frame = (passed = 16) => { time += passed; const now = frames; frames = []; for (const step of now) step(); return now.length; };
    return { easing: easer({ page }), drawn, draw: (at, last) => drawn.push({ at: [...at], last }), frame, all() { let count = 0; while (frame()) count++; return count; } };
}

test('it gets there without a jump or going past, and says when it is', () => {
    const { easing, drawn, draw, all } = setUp();
    easing.go([0, 5], [1, 2], draw);
    assert.deepEqual(drawn[0], { at: [0, 5], last: false });
    assert.ok(easing.on);
    const frames = all();
    assert.ok(frames > 15 && frames < 70, `${frames} frames`);
    assert.deepEqual(drawn.at(-1), { at: [1, 2], last: true });
    assert.equal(easing.on, false);
    assert.equal(drawn.filter(({ last }) => last).length, 1);
    for (let k = 1; k < drawn.length; k++) {
        const step = drawn[k].at[0] - drawn[k - 1].at[0];
        assert.ok(step >= 0 && step < 0.16, `a step of ${step}`);
        assert.ok(drawn[k].at[0] <= 1);
    }
});

test('somewhere else to go on the way is no jump either', () => {
    const { easing, drawn, draw, frame, all } = setUp();
    easing.go([0], [1], draw);
    for (let k = 0; k < 8; k++) frame();
    const pace = drawn.at(-1).at[0] - drawn.at(-2).at[0];
    // (Where it starts is where it is.)
    easing.go([99], [2], draw);
    frame();
    const next = drawn.at(-1).at[0] - drawn.at(-2).at[0];
    assert.ok(next > 0 && Math.abs((drawn.at(-1).at[0] - drawn.at(-3).at[0]) - pace) < 0.09);
    all();
    assert.deepEqual(drawn.at(-1), { at: [2], last: true });
});

test('it can be left where it is, or be there at once', () => {
    const { easing, drawn, draw, frame } = setUp();
    easing.go([0], [1], draw);
    frame();
    easing.stop();
    const count = drawn.length;
    frame();
    assert.deepEqual([drawn.length, easing.on], [count, false]);
    easing.finish();
    assert.equal(drawn.length, count);
    easing.go([0], [1], draw);
    easing.finish();
    assert.deepEqual(drawn.at(-1), { at: [1], last: true });
    frame();
    assert.ok(drawn.at(-1).last);
    // A page that was away for a while.
    easing.go([0], [1], draw);
    frame(60_000);
    assert.deepEqual(drawn.at(-1), { at: [1], last: true });
});

test('the last of the way, which nobody sees, is known from the rest', () => {
    const { easing, draw, frame } = setUp();
    assert.equal(easing.isSeen, false);
    // (One that is as good as there doesn't count.)
    easing.go([0, 5 + 1e-15], [1, 5], draw);
    let [seen, all] = [0, 0];
    while (easing.on) { frame(); all++; if (easing.isSeen) seen++; }
    assert.ok(seen > all * 0.4 && seen < all * 0.65, `${seen} of ${all} frames`);
});
