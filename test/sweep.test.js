// The box that selects bodies: what it takes, and the drag that draws it.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { flattened, isTaken, outlineOf, sweeping } from '../viewer/src/sweep.js';

const SIZE = { width: 200, height: 200 };
const area = (left, top, right, bottom) => ({ left, top, right, bottom });
// Ten pixels to a unit, with the middle at 100, 100.
function cameraOf(perspective = false) {
    const camera = perspective ? new THREE.PerspectiveCamera(90, 1, 0.1, 100) : new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    return camera;
}
const clipOf = (camera) => new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
function bodyOf(geometry, at = [0, 0, 0]) {
    const mesh = new THREE.Mesh(geometry);
    mesh.position.set(...at);
    mesh.updateMatrixWorld(true);
    return mesh;
}

test('to the right it takes what is all inside, to the left what it touches', () => {
    const camera = cameraOf();
    // 80 to 120 each way.
    for (const geometry of [new THREE.BoxGeometry(4, 4, 4), new THREE.BoxGeometry(4, 4, 4).toNonIndexed()]) {
        const isIn = outlineOf(bodyOf(geometry), camera, SIZE);
        for (const [box, inside, touching] of [
            [area(70, 70, 130, 130), true, true],
            [area(70, 70, 110, 130), false, true],
            // All of the box in the middle of a face.
            [area(95, 92, 99, 97), false, true],
            [area(130, 70, 150, 130), false, false],
            [area(70, 125, 130, 140), false, false],
        ]) {
            assert.equal(isIn(box, false), inside, `${Object.values(box)}`);
            assert.equal(isIn(box, true), touching, `${Object.values(box)}`);
        }
    }
});

test('it goes by the shape, and not by the box round it', () => {
    const camera = cameraOf();
    const corners = [-5, -5, 0, 5, -5, 0, -5, 5, 0];
    const flat = flattened(corners, clipOf(camera), SIZE);
    assert.deepEqual(Object.values(flat.box).map(Math.round), [50, 50, 150, 150]);
    // Beyond the slanted side, and over it.
    assert.equal(isTaken(flat, area(110, 60, 140, 85), true), false);
    assert.equal(isTaken(flat, area(90, 60, 140, 105), true), true);
    // The same the other way round.
    const turned = flattened([...corners.slice(6), ...corners.slice(3, 6), ...corners.slice(0, 3)], clipOf(camera), SIZE);
    assert.equal(isTaken(turned, area(110, 60, 140, 85), true), false);
    assert.equal(isTaken(turned, area(90, 60, 140, 105), true), true);
});

test('what a section cut away, or is behind the camera, does not count', () => {
    const camera = cameraOf();
    const box = bodyOf(new THREE.BoxGeometry(4, 4, 4));
    // Only the left half is left.
    const isIn = outlineOf(box, camera, SIZE, new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0));
    assert.equal(isIn(area(75, 75, 101, 125), false), true);
    assert.equal(isIn(area(105, 75, 125, 125), true), false);
    const gone = outlineOf(box, camera, SIZE, new THREE.Plane(new THREE.Vector3(-1, 0, 0), -5));
    assert.equal(gone(area(0, 0, 200, 200), true), false);

    const near = cameraOf(true);
    assert.equal(outlineOf(bodyOf(new THREE.BoxGeometry(2, 2, 2), [0, 0, 20]), near, SIZE)(area(0, 0, 200, 200), true), false);
    // One that the camera is in the middle of goes past the edges of the view.
    const round = outlineOf(bodyOf(new THREE.BoxGeometry(4, 4, 40)), near, SIZE);
    assert.equal(round(area(1, 1, 199, 199), false), false);
    assert.equal(round(area(90, 90, 110, 110), true), true);
});

// What a drag over the view says, and what the box looks like meanwhile.
function setUp({ able = () => true } = {}) {
    const classes = new Set();
    const box = { style: {}, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } };
    const element = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 10, top: 20 }), setPointerCapture() {} });
    const holder = Object.assign(new EventTarget(), { ownerDocument: { createElement: () => box }, append() {} });
    const page = new EventTarget();
    const told = [];
    let frames = [];
    sweeping({
        element, holder, page, able, frame: (step) => frames.push(step),
        started: (is) => told.push(['started', is]), over: (...all) => told.push(['over', ...all]), done: (...all) => told.push(['done', ...all]),
    });
    const say = (type, x = 0, y = 0, more = {}) => {
        const event = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x + 10, clientY: y + 20, shiftKey: true, ...more });
        if (type === 'pointerdown') Object.defineProperty(event, 'target', { value: element });
        (type === 'pointerdown' ? holder : type === 'keydown' ? page : element).dispatchEvent(event);
        return event;
    };
    return { box, classes, told, say, draw() { const due = frames; frames = []; due.forEach((step) => step()); } };
}

test('a drag with Shift draws the box, solid to the right and dotted to the left', () => {
    const it = setUp();
    assert.equal(it.box.hidden, true);
    it.say('pointerdown', 50, 50);
    it.say('pointermove', 52, 51);
    assert.equal(it.box.hidden, true);
    it.say('pointermove', 80, 70);
    it.say('pointermove', 90, 40);
    assert.equal(it.box.hidden, false);
    assert.deepEqual(it.box.style, { left: '50px', top: '40px', width: '40px', height: '10px' });
    assert.ok(!it.classes.has('is-touching'));
    it.draw();
    it.say('pointermove', 20, 60);
    assert.ok(it.classes.has('is-touching'));
    it.draw();
    it.say('pointerup', 20, 65);
    assert.equal(it.box.hidden, true);
    assert.deepEqual(it.told, [['started', true], ['over', area(50, 40, 90, 50), false], ['over', area(20, 50, 50, 60), true], ['done', area(20, 50, 50, 65), true]]);
});

test('a click, another drag and one that is given up select nothing', () => {
    const it = setUp();
    it.say('pointerdown', 50, 50);
    it.say('pointerup', 51, 50);
    for (const more of [{ shiftKey: false }, { ctrlKey: true }, { altKey: true }, { button: 2 }, { pointerType: 'touch' }]) {
        it.say('pointerdown', 50, 50, more);
        it.say('pointermove', 90, 90, more);
        it.say('pointerup', 90, 90, more);
    }
    assert.deepEqual(it.told, [true, false, false, false, false, false].map((is) => ['started', is]));
    assert.equal(it.say('keydown', 0, 0, { key: 'Escape' }).defaultPrevented, false);
    it.say('pointerdown', 50, 50);
    it.say('pointermove', 90, 90);
    assert.equal(it.say('keydown', 0, 0, { key: 'Escape' }).defaultPrevented, true);
    it.draw();
    it.say('pointerup', 90, 90);
    assert.deepEqual(it.told.slice(6), [['started', true], ['done', null, undefined]]);
    assert.equal(setUp({ able: () => false }).say('pointerdown', 1, 1).defaultPrevented, false);
});
