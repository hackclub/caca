// The mouse and a finger turning a 3D view: over the top, and freely with Alt.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { isOver, leanOf, move } from '../viewer/src/spacemouse/view.js';
import { facing, stepOf, turner } from '../viewer/src/turn.js';

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const HIGH = 400;
// So many pixels turn it this far.
const pixels = (radians) => (radians * HIGH) / (2 * Math.PI);
const UPS = [['Y', [0, 1, 0], [0, 0, 10]], ['Z', [0, 0, 1], [0, -10, 0]]];

// A page whose frames are drawn when the test says so.
function pageOf() {
    let now = 0;
    let frames = [];
    return Object.assign(new EventTarget(), {
        performance: { now: () => now },
        requestAnimationFrame: (step) => frames.push(step),
        draw(count = 1, ms = 16) { for (let k = 0; k < count; k++) { now += ms; const due = frames; frames = []; due.forEach((step) => step(now)); } },
        get waiting() { return frames.length; },
    });
}
function setUp({ up = [0, 1, 0], at = [0, 0, 10], perspective = false, glide } = {}) {
    const camera = perspective ? new THREE.PerspectiveCamera(40, 1.5, 0.1, 200) : new THREE.OrthographicCamera(-6, 6, 4, -4, 0.1, 200);
    camera.up.set(...up);
    camera.position.set(...at);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const page = pageOf();
    const canvas = Object.assign(new EventTarget(), { style: {}, clientHeight: HIGH, clientWidth: 600, getRootNode: () => new EventTarget(), setPointerCapture() {}, releasePointerCapture() {} });
    const controls = new OrbitControls(camera, canvas);
    const gone = new AbortController();
    const view = { camera, target: controls.target, up: new THREE.Vector3(...up), begun: 0, drawn: 0, begin() { view.begun++; turning.stop(); }, redraw() { view.drawn++; } };
    const turning = turner(view, { glide, page });
    turning.listen(canvas, controls, gone.signal);
    const say = (type, x, y, more = {}) => {
        const event = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, pageX: x, pageY: y, altKey: false, ...more });
        canvas.dispatchEvent(event);
        return event;
    };
    let from = [0, 0];
    return {
        view, page, controls, turning, say, gone, canvas,
        down(more) { from = [0, 0]; say('pointerdown', 0, 0, more); },
        // Moved by so much, in steps of a few pixels as a hand would.
        by(x, y, more, steps = 1) {
            for (let k = 0; k < steps; k++) {
                from = [from[0] + x / steps, from[1] + y / steps];
                say('pointermove', ...from, more);
            }
        },
        up(more) { say('pointerup', ...from, more); },
        key(type, key) { const event = Object.assign(new Event(type, { cancelable: true }), { key }); page.dispatchEvent(event); return event; },
    };
}
const screenUp = ({ camera }) => new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
const seen = ({ camera }, point) => new THREE.Vector3(...point).project(camera);
// OrbitControls, which pans and zooms it, has to leave it where it was.
function agrees({ view, controls }, by = 1e-5) {
    const [turn, place] = [view.camera.quaternion.clone(), view.camera.position.clone()];
    controls.update();
    near(turn.angleTo(view.camera.quaternion), 0, by);
    near(place.distanceTo(view.camera.position), 0, by * 10);
}

for (const [name, up, at] of UPS) {
    test(`a drag turns it as OrbitControls did, short of the poles, with ${name} up`, () => {
        for (const perspective of [false, true]) {
            const ours = setUp({ up, at, perspective });
            const theirs = setUp({ up, at, perspective });
            theirs.gone.abort();
            theirs.controls.enableRotate = true;
            for (const one of [ours, theirs]) {
                one.down();
                one.by(37, 21, {}, 5);
                one.by(-90, -40, {}, 9);
                one.up();
                one.by(50, 50);
            }
            near(ours.view.camera.position.distanceTo(theirs.view.camera.position), 0, 1e-6);
            near(ours.view.camera.quaternion.angleTo(theirs.view.camera.quaternion), 0, 1e-6);
            assert.equal(ours.view.begun, 1);
        }
    });

    test(`a drag goes over the top, upside down and round again, with ${name} up`, () => {
        const it = setUp({ up, at });
        const start = it.view.camera.quaternion.clone();
        it.down();
        let last = start.clone();
        for (let k = 1; k <= 100; k++) {
            it.by(0, pixels((2 * Math.PI) / 100));
            near(last.angleTo(it.view.camera.quaternion), (2 * Math.PI) / 100, 1e-5);
            last = it.view.camera.quaternion.clone();
            near(it.view.camera.position.length(), 10);
            agrees(it);
            if (k === 50) {
                assert.ok(isOver(it.view));
                near(screenUp(it.view).dot(it.view.up), -1);
                assert.ok(it.view.camera.up.equals(it.view.up.clone().negate()));
            }
        }
        near(start.angleTo(it.view.camera.quaternion), 0, 1e-4);
        assert.ok(it.view.camera.up.equals(it.view.up));
    });

    test(`upside down, its front goes with the pointer still, with ${name} up`, () => {
        for (const tip of [0, Math.PI - 0.3, Math.PI + 0.3]) {
            const it = setUp({ up, at });
            it.down();
            it.by(0, pixels(tip), {}, 50);
            it.up();
            const front = it.view.camera.position.clone().normalize();
            it.down();
            it.by(pixels(0.1), 0);
            assert.ok(seen(it.view, front.toArray()).x > 0.01);
            it.by(0, pixels(0.1));
            assert.ok(seen(it.view, front.toArray()).y < -0.01);
            near(leanOf(it.view), 0);
            // Up on screen is the design's up or down, dragged about for long.
            for (let k = 0; k < 500; k++) it.by(3, k % 7 - 2);
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(it.view.camera.quaternion);
            near(right.dot(it.view.up), 0, 1e-9);
        }
    });

    test(`with Alt it turns about the screen's own axes, with ${name} up`, () => {
        const it = setUp({ up, at });
        const other = setUp({ up, at });
        it.down({ altKey: true });
        // Down, across and back up: it has rolled.
        for (const [x, y] of [[0, 1], [1, 0], [0, -1]]) {
            it.by(pixels(x), pixels(y), { altKey: true });
            move(other.view, [0, 0, 0, y, x, 0], 1);
            near(it.view.camera.quaternion.angleTo(other.view.camera.quaternion), 0, 1e-6);
        }
        assert.ok(Math.abs(leanOf(it.view)) > 0.5);
        agrees(it);
        // It stays so when Alt is let go first, and after a click.
        const tilted = leanOf(it.view);
        it.by(0, 0);
        it.up();
        it.down();
        it.by(1, 1);
        it.up();
        it.page.draw(60);
        near(leanOf(it.view), tilted, 0.03);
        assert.equal(it.page.waiting, 0);
    });

    test(`the next plain drag takes a tilt out with no jump, with ${name} up`, () => {
        // Level, tilted, straight down with any side up, upside down.
        for (const [pitch, twist, roll] of [[0.3, 0.4, 0], [0.5, 0.2, 0.6], [Math.PI / 2, 0, 0], [Math.PI / 2, 0, 1], [-Math.PI / 2, 0, 2.5], [2.5, 0.3, 0.2], [0.2, 0, 3], [0, 0, Math.PI / 2]]) {
            const it = setUp({ up, at });
            for (const turn of [[0, 0, 0, pitch, 0, 0], [0, 0, 0, 0, twist, 0], [0, 0, 0, 0, 0, roll]]) move(it.view, turn, 1);
            const was = it.view.camera.quaternion.clone();
            agrees(it);
            const over = isOver(it.view);
            it.down();
            near(was.angleTo(it.view.camera.quaternion), 0, 1e-5);
            let last = was;
            for (let k = 0; k < 40; k++) {
                it.by(2, 1);
                it.page.draw();
                assert.ok(last.angleTo(it.view.camera.quaternion) < 0.35, `${[pitch, twist, roll]}: ${last.angleTo(it.view.camera.quaternion)} at once`);
                last = it.view.camera.quaternion.clone();
            }
            it.up();
            assert.equal(it.page.waiting, 0);
            near(leanOf(it.view), 0, 1e-6);
            // The nearer way up, unless the drag went over a pole.
            if (Math.abs(pitch) < 1) assert.equal(isOver(it.view), over);
            agrees(it);
        }
    });

    test(`looks from a side, the right way up or not, with ${name} up`, () => {
        for (const over of [false, true]) {
            const it = setUp({ up, at });
            it.down({ altKey: true });
            it.by(pixels(2), pixels(3), { altKey: true });
            it.up();
            const side = new THREE.Vector3(1, 0, 0);
            it.turning.lookFrom(side, over);
            it.page.draw(80);
            assert.equal(it.page.waiting, 0);
            near(it.view.camera.quaternion.angleTo(facing(it.view, side, over)), 0, 1e-6);
            near(it.view.camera.position.distanceTo(new THREE.Vector3(10, 0, 0)), 0, 1e-5);
            assert.ok(it.view.camera.up.equals(it.view.up.clone().multiplyScalar(over ? -1 : 1)));
        }
    });
    test(`the buttons at the view cube turn it in steps, which add up, with ${name} up`, () => {
        const it = setUp({ up, at });
        const back = () => new THREE.Vector3(0, 0, 1).applyQuaternion(it.view.camera.quaternion);
        const front = back();
        const right = new THREE.Vector3(1, 0, 0);
        // Pressed again before the turn is over.
        for (let k = 0; k < 6; k++) { it.turning.step('Right', 15); it.page.draw(2); }
        it.page.draw(80);
        assert.equal(it.page.waiting, 0);
        near(back().distanceTo(right), 0);
        near(leanOf(it.view), 0);
        agrees(it);
        it.turning.step('Left', 90);
        it.page.draw(80);
        near(back().distanceTo(front), 0);
        // Over the top, and on.
        it.turning.step('Up', 90);
        it.page.draw(80);
        near(back().distanceTo(it.view.up), 0);
        it.turning.step('Up', 15);
        it.page.draw(80);
        assert.ok(isOver(it.view));
        it.turning.step('Down', 90);
        it.turning.step('Down', 15);
        it.page.draw(80);
        near(back().distanceTo(front), 0);
        // Rolled, the design turns that way on screen, and an arrow goes to what is on its side.
        it.turning.step('Clockwise', 90);
        it.page.draw(80);
        near(seen(it.view, up).x, seen(it.view, screenUp(it.view).cross(back()).toArray()).x);
        it.turning.step('Left', 90);
        it.page.draw(80);
        near(back().distanceTo(it.view.up.clone().negate()), 0);
        it.turning.step('Right', 90);
        it.page.draw(80);
        it.turning.step('Anticlockwise', 90);
        it.page.draw(80);
        near(back().distanceTo(front), 0);
        near(leanOf(it.view), 0);
    });
}

test('Alt pressed or let go in the middle of a drag turns nothing by itself', () => {
    const it = setUp();
    it.down();
    it.by(20, 10);
    const before = it.view.camera.quaternion.clone();
    it.by(1, 0, { altKey: true });
    assert.ok(before.angleTo(it.view.camera.quaternion) < 0.02);
    it.by(60, 60, { altKey: true }, 6);
    it.by(-80, 20, { altKey: true }, 6);
    const lean = leanOf(it.view);
    assert.ok(Math.abs(lean) > 0.05);
    // Still free until the button is let go, so it doesn't stand up by itself.
    const free = it.view.camera.quaternion.clone();
    it.by(1, 0);
    it.page.draw(30);
    assert.ok(free.angleTo(it.view.camera.quaternion) < 0.02);
});

test('Alt that turned it is kept from the browser, and only that', () => {
    const it = setUp();
    assert.ok(!it.key('keydown', 'Alt').defaultPrevented);
    assert.ok(!it.key('keyup', 'Alt').defaultPrevented);
    it.key('keydown', 'Alt');
    it.down({ altKey: true });
    it.by(10, 0, { altKey: true });
    it.up({ altKey: true });
    assert.ok(it.key('keyup', 'Alt').defaultPrevented);
    assert.ok(!it.key('keyup', 'Alt').defaultPrevented);
    it.down();
    assert.ok(it.key('keydown', 'Alt').defaultPrevented);
    assert.ok(!it.key('keydown', 'Tab').defaultPrevented);
    it.up();
});

test('leaves panning, zooming and the arrows that move a part alone', () => {
    const it = setUp();
    const was = it.view.camera.quaternion.clone();
    for (const more of [{ button: 2 }, { button: 1 }, { ctrlKey: true }, { shiftKey: true, altKey: true }]) {
        it.down(more);
        it.by(30, 0, more);
        it.up(more);
        near(was.angleTo(it.view.camera.quaternion), 0, 1e-6);
    }
    assert.ok(it.view.target.length() > 0.1); // panned
    it.down();
    it.controls.enabled = false;
    it.by(30, 30);
    it.controls.enabled = true;
    it.by(30, 30);
    it.up();
    near(was.angleTo(it.view.camera.quaternion), 0, 1e-6);
});

test('one finger turns it, two do not, and the one that stays goes on', () => {
    const it = setUp();
    const finger = (pointerId) => ({ pointerId, pointerType: 'touch' });
    const turned = () => { const now = it.view.camera.quaternion.clone(); const by = now.angleTo(last); last = now; return by; };
    let last = it.view.camera.quaternion.clone();
    it.say('pointerdown', 100, 100, finger(1));
    it.say('pointermove', 120, 100, finger(1));
    assert.ok(turned() > 0.1);
    it.say('pointerdown', 200, 100, finger(2));
    it.say('pointermove', 140, 100, finger(1));
    it.say('pointermove', 240, 100, finger(2));
    near(turned(), 0, 1e-6);
    it.say('pointerup', 140, 100, finger(1));
    it.say('pointermove', 260, 100, finger(2));
    near(turned(), (20 / HIGH) * 2 * Math.PI, 1e-6);
    it.say('pointerup', 260, 100, finger(2));
    it.say('pointermove', 300, 100, finger(2));
    near(turned(), 0);
});

test('a view that glides ends as far round, and stops when told to', () => {
    const it = setUp({ glide: 80 });
    it.down();
    it.by(pixels(1), 0, {}, 5);
    it.page.draw(3);
    const part = it.view.camera.position.angleTo(new THREE.Vector3(0, 0, 10));
    assert.ok(part > 0.2 && part < 0.9);
    it.page.draw(100);
    assert.equal(it.page.waiting, 0);
    near(it.view.camera.position.angleTo(new THREE.Vector3(0, 0, 10)), 1, 1e-6);
    it.by(pixels(1), 0);
    it.turning.stop();
    const still = it.view.camera.quaternion.clone();
    it.page.draw(10);
    near(still.angleTo(it.view.camera.quaternion), 0);
});

test('stops with the viewer', () => {
    const it = setUp({ glide: 80 });
    it.down();
    it.by(50, 0);
    it.gone.abort();
    it.page.draw(2);
    const still = it.view.drawn;
    it.by(50, 0);
    it.page.draw(5);
    assert.equal(it.view.drawn, still);
    assert.equal(it.page.waiting, 0);
});

test('an arrow turns it for as long as it is held, faster with Shift', () => {
    for (const [, up, at] of UPS) {
        const it = setUp({ up, at });
        const from = it.view.camera.position.clone();
        const press = (name, type = 'keydown', shiftKey = false) => {
            it.page.dispatchEvent(Object.assign(new Event(type), { key: `Arrow${name.replace('Shift+', '')}`, shiftKey }));
            if (type === 'keydown') assert.equal(it.turning.keys[name][1](), true);
        };
        press('Right');
        it.page.draw(25, 20);
        press('Right');
        const turned = it.view.camera.position.angleTo(from);
        near(turned, Math.PI / 4, 1e-6);
        // Round to the right, so that the right side of the design shows.
        const right = new THREE.Vector3(1, 0, 0);
        assert.ok(it.view.camera.position.dot(right) > 1);
        press('Right', 'keyup');
        it.page.draw(5, 20);
        near(it.view.camera.position.angleTo(from), turned);
        assert.equal(it.page.waiting, 0);

        it.view.camera.position.copy(from);
        it.view.camera.lookAt(0, 0, 0);
        press('Shift+Up', 'keydown', true);
        it.page.draw(10, 20);
        near(it.view.camera.position.angleTo(from), (3 * Math.PI) / 10, 1e-6);
        assert.ok(it.view.camera.position.dot(it.view.up) > 1);
        // Shift let go of: on at the other speed.
        it.page.dispatchEvent(Object.assign(new Event('keyup'), { key: 'Shift', shiftKey: false }));
        it.page.draw(10, 20);
        near(it.view.camera.position.angleTo(from), (4 * Math.PI) / 10, 1e-6);
        it.page.dispatchEvent(new Event('blur'));
        it.page.draw(2);
        assert.equal(it.page.waiting, 0);
    }
});

test('the arrows leave a view alone that something else has, and a drag takes over from them', () => {
    const it = setUp();
    it.controls.enabled = false;
    assert.equal(it.turning.keys.Left[1](), false);
    it.controls.enabled = true;
    it.turning.keys.Left[1]();
    it.turning.keys.Down[1]();
    it.page.draw(10);
    assert.ok(it.view.camera.position.x < -0.5 && it.view.camera.position.y < -0.5);
    it.down();
    it.by(pixels(0.1), 0, {}, 5);
    it.page.draw(50);
    assert.equal(it.page.waiting, 0);
});

test('a button at the view cube goes further with Shift, and less far with Ctrl', () => {
    assert.deepEqual([{}, { shiftKey: true }, { ctrlKey: true }, { metaKey: true }].map(stepOf), [15, 90, 5, 5]);
});
