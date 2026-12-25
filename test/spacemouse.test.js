// A SpaceMouse moving the 3D view, with stand-ins for the device, the browser
// and 3Dconnexion's driver. Nobody can plug one in here.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { connect } from '../viewer/src/spacemouse/driver.js';
import { follower, speedsOf, SPEEDS } from '../viewer/src/spacemouse/feel.js';
import { isSpaceMouse } from '../viewer/src/spacemouse/gamepad.js';
import { createSpaceMouse, driverAccess } from '../viewer/src/spacemouse/index.js';
import { heightOf, move } from '../viewer/src/spacemouse/view.js';

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const wait = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });

function viewOf({ perspective = false, up = [0, 1, 0], at = [0, 0, 10] } = {}) {
    const camera = perspective ? new THREE.PerspectiveCamera(40, 1.5, 0.1, 200) : new THREE.OrthographicCamera(-6, 6, 4, -4, 0.1, 200);
    camera.up.set(...up);
    camera.position.set(...at);
    const target = new THREE.Vector3();
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const log = [];
    return {
        camera, target, up: new THREE.Vector3(...up), log, element: Object.assign(new EventTarget(), { clientWidth: 600, contains: (node) => node === 'inside' }),
        bounds: () => new THREE.Sphere(new THREE.Vector3(1, 2, 3), 2), under: () => null,
        begin: () => log.push('begin'), redraw: () => log.push('redraw'), fit: () => log.push('fit'),
    };
}
// Where a point of the design is on screen: x right, y up, both to 1.
const seen = ({ camera }, point) => new THREE.Vector3(...point).project(camera);
// One speed on its own, by what it does to the model.
const only = (name, speed) => ['right', 'up', 'nearer', 'pitch', 'twist', 'roll'].map((one) => (one === name ? speed : 0));
const screenUp = ({ camera }) => new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
const KINDS = [['orthographic', false], ['perspective', true]];

const padNamed = (id, more = {}) => ({ id, connected: true, axes: [0, 0, 0, 0, 0, 0], buttons: [], ...more });

test('tells a SpaceMouse from other gamepads', () => {
    for (const id of ['SpaceMouse Compact (Vendor: 256f Product: c635)', 'SpaceNavigator (Vendor: 046d Product: c626)',
        '3Dconnexion Universal Receiver (Vendor: 256F Product: C652)', '46d-c626-3Dconnexion SpaceNavigator']) assert.ok(isSpaceMouse(padNamed(id)), id);
    for (const id of ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', 'Logitech Dual Action (Vendor: 046d Product: c216)',
        'Xbox 360 Controller (XInput STANDARD GAMEPAD)', '046d-c21d-Logitech Gamepad F310', 'SpaceMouse', '']) assert.ok(!isSpaceMouse(padNamed(id)), id);
    const id = 'SpaceMouse Compact (Vendor: 256f Product: c635)';
    assert.ok(!isSpaceMouse(padNamed(id, { connected: false })));
    assert.ok(!isSpaceMouse(padNamed(id, { axes: [0, 0] })));
    assert.ok(!isSpaceMouse(null));
});

test('the model goes the way the cap is pushed', () => {
    // What a SpaceMouse Compact says, from the tests of
    // https://github.com/justinberi/spacemouse-onshape, one motion at a time.
    const strongest = (...raw) => {
        const speeds = speedsOf(raw.map((one) => one / 350));
        const k = speeds.reduce((best, speed, at) => (Math.abs(speed) > Math.abs(speeds[best]) ? at : best), 0);
        return `${['right', 'up', 'nearer', 'pitch', 'twist', 'roll'][k]} ${Math.sign(speeds[k])}`;
    };
    assert.equal(strongest(350, 0, 0, 0, 0, 0), 'right 1');
    assert.equal(strongest(110, 0, -350, 0, -57, 0), 'up 1');
    assert.equal(strongest(36, 350, -39, 33, 29, 0), 'nearer 1');
    assert.equal(strongest(0, 0, 69, 0, 0, 350), 'twist -1');
    assert.equal(strongest(0, 239, 42, 294, 48, 6), 'pitch 1');
    assert.equal(strongest(248, 0, 149, -38, -299, 2), 'roll -1');
    // The least that a device says moves it, and what rounding leaves doesn't.
    assert.ok(speedsOf([1, 1, 1, 1, 1, 1].map((one) => one / 350)).every((speed) => speed !== 0));
    assert.ok(speedsOf([2e-5, -2e-5, 0, 2e-5, -2e-5, 0]).every((speed) => !speed));
});

test('the harder the push the faster, and a fast move takes little force', () => {
    const at = (push) => speedsOf([push, 0, 0, 0, 0, 0])[0];
    // What 0.1.15 did, which was hard to go fast with.
    const before = (push) => ((push - 0.04) / 0.96) ** 1.6;
    assert.ok(at(0.5) > before(0.5) * 2);
    // What took all of its way now takes half.
    assert.ok(at(0.5) > before(1));
    near(at(1), SPEEDS.move.GENTLE + SPEEDS.move.STRONG);
    near(at(3), at(1));
    for (let push = 0.01; push < 1; push += 0.01) assert.ok(at(push + 0.01) > at(push));
    near(at(-0.5), -at(0.5));
});

test('the speed follows smoothly, as far on a slow page as on a fast one, and stops', () => {
    const times = { follow: 35, letGo: 20 };
    const full = [2, 0, 0, 0, 0, 0];
    const none = [0, 0, 0, 0, 0, 0];
    // Pushed for half a second, then let go.
    const run = (rate) => {
        const speeds = follower(times);
        let [way, last, jump] = [0, 0, 0];
        const each = 1 / rate;
        for (let k = 0; k < rate / 2; k++) {
            const [speed] = speeds.next(full, each);
            jump = Math.max(jump, Math.abs(speed - last));
            last = speed;
            way += speed * each;
        }
        near(last, 2, 0.01);
        let frames = 0;
        while (!speeds.still) {
            const [speed] = speeds.next(none, each);
            assert.ok(speed >= 0);
            way += speed * each;
            frames++;
        }
        return { way, jump, stopping: frames * each };
    };
    const [slow, usual, fast] = [20, 60, 240].map(run);
    near(slow.way, usual.way, 0.02);
    near(fast.way, usual.way, 0.02);
    assert.ok(usual.jump < 0.5);
    assert.ok(usual.stopping < 0.3);
    // It hardly goes on: less than what a twentieth of a second does.
    assert.ok(usual.way < 2 * 0.5);
    // Readings that come every other frame don't make it stutter.
    const speeds = follower(times);
    const seen = [];
    for (let k = 0; k < 60; k++) seen.push(speeds.next([k >> 1, 0, 0, 0, 0, 0], 1 / 60)[0]);
    const steps = seen.slice(20).map((speed, k, all) => (k ? speed - all[k - 1] : 0.5));
    assert.ok(steps.every((step) => step > 0.3 && step < 0.7));
});

test('with no time to follow in, the speed is what the cap says', () => {
    const speeds = follower({ follow: 0, letGo: 0 });
    for (const seconds of [0, 1e-6, 1 / 240, 1 / 60, 0.1]) {
        speeds.next([2, 0, 0, 0, 0, -1], seconds);
        assert.deepEqual(speeds.next([2, 0, 0, 0, 0, -1], seconds), [2, 0, 0, 0, 0, -1]);
        assert.ok(speeds.next([0, 0, 0, 0, 0, 0], seconds).every(Number.isFinite));
        assert.ok(speeds.still);
    }
});

for (const [name, perspective] of KINDS) {
    test(`pushing, lifting and pulling (${name})`, () => {
        let view = viewOf({ perspective });
        const height = heightOf(view);
        move(view, only('right', 1), 0.25);
        // A quarter of the view's height in a quarter of a second.
        near(view.target.x, -height / 4);
        assert.ok(seen(view, [0, 0, 0]).x > 0.1);
        near(seen(view, [0, 0, 0]).y, 0);

        view = viewOf({ perspective });
        move(view, only('up', 1), 0.25);
        assert.ok(seen(view, [0, 0, 0]).y > 0.1);

        view = viewOf({ perspective });
        const before = seen(view, [1, 0, 0]).x;
        move(view, only('nearer', 1.5), 0.25);
        assert.ok(seen(view, [1, 0, 0]).x > before * 1.2);
        near(heightOf(view), height * Math.exp(-1.5 / 4));
        // However long it is pulled it never goes through what it looks at.
        for (let k = 0; k < 100; k++) move(view, only('nearer', 1.5), 0.1);
        assert.ok(view.camera.position.z > 0);
    });
}

for (const up of [[0, 1, 0], [0, 0, 1]]) {
    const at = up[1] ? [0, 0, 10] : [0, -10, 0];
    const close = up[1] ? [0, 0, 1] : [0, -1, 0];
    test(`twisting and tilting, with ${up[1] ? 'Y' : 'Z'} up`, () => {
        // Clockwise from above, the near side goes left.
        let view = viewOf({ up, at });
        move(view, only('twist', -2), 0.1);
        assert.ok(seen(view, close).x < -0.02);
        near(seen(view, close).y, 0);
        near(view.camera.position.length(), 10);
        assert.ok(view.camera.up.equals(view.up));
        // Tilted towards you, the top comes nearer and the near side goes down.
        view = viewOf({ up, at });
        const top = seen(view, up).z;
        move(view, only('pitch', 2), 0.1);
        assert.ok(seen(view, up).z < top);
        assert.ok(seen(view, close).y < -0.02);
        // Tilted to the right it rolls clockwise on screen, about the middle.
        view = viewOf({ up, at });
        move(view, only('roll', -2), 0.1);
        assert.ok(seen(view, up).x > 0.02);
        near(screenUp(view).angleTo(view.up), 0.2);
        near(view.camera.position.distanceTo(new THREE.Vector3(...at)), 0);
    });

    test(`goes over the top and all the way round, with ${up[1] ? 'Y' : 'Z'} up`, () => {
        const view = viewOf({ up, at });
        const start = view.camera.quaternion.clone();
        // A whole turn in 90 steps, all of them alike, through both poles.
        for (let k = 1; k <= 90; k++) {
            const [before, was] = [view.camera.quaternion.clone(), view.camera.position.clone()];
            move(view, only('pitch', (Math.PI * 2) / 90), 1);
            near(before.angleTo(view.camera.quaternion), (Math.PI * 2) / 90);
            near(was.distanceTo(view.camera.position), 2 * 10 * Math.sin(Math.PI / 90));
            if (k === 45) assert.ok(screenUp(view).dot(view.up) < -0.999); // upside down, behind it
        }
        near(start.angleTo(view.camera.quaternion), 0, 1e-5);

        // All six at once, for long: it still looks at its target, from as far.
        for (let k = 0; k < 2000; k++) move(view, [0.3, 0.2, 0, 1, 0.7, -0.4], 0.016);
        near(view.camera.position.distanceTo(view.target), 10);
        const turn = view.camera.quaternion.clone();
        view.camera.lookAt(view.target);
        near(turn.angleTo(view.camera.quaternion), 0, 1e-6);
    });
}

test('looks for the driver where nobody is asked, and in Chromium on a Mac', async () => {
    const permissions = (state) => ({ query: async ({ name }) => { assert.equal(name, 'loopback-network'); return { state }; } });
    const unknown = { query: async () => { throw new TypeError('no such permission'); } };
    const safari = { platform: 'MacIntel', vendor: 'Apple Computer, Inc.', permissions: unknown };
    const firefox = { platform: 'Win32', vendor: '' };
    const chrome = { platform: 'MacIntel', userAgentData: { platform: 'macOS' }, vendor: 'Google Inc.' };
    assert.equal(await driverAccess(safari), 'yes');
    assert.equal(await driverAccess({ ...safari, maxTouchPoints: 5 }), 'no'); // an iPad
    for (const browser of [firefox, { ...firefox, platform: 'MacIntel' }]) {
        for (const state of ['prompt', 'denied']) assert.equal(await driverAccess({ ...browser, permissions: permissions(state) }), 'no');
        assert.equal(await driverAccess({ ...browser, permissions: unknown }), 'no');
        assert.equal(await driverAccess(browser), 'no');
        assert.equal(await driverAccess({ ...browser, permissions: permissions('granted') }), 'yes');
    }
    for (const [state, access] of [['prompt', 'ask'], ['denied', 'no'], ['granted', 'yes']]) assert.equal(await driverAccess({ ...chrome, permissions: permissions(state) }), access);
    // One from before the permission had this name, or a fork without it.
    assert.equal(await driverAccess({ ...chrome, permissions: unknown }), 'ask');
    // Neither needs it: one lists the device, and the other has no driver.
    for (const state of ['prompt', 'granted']) {
        assert.equal(await driverAccess({ userAgentData: { platform: 'Windows' }, permissions: permissions(state) }), 'no');
        assert.equal(await driverAccess({ platform: 'Linux x86_64', permissions: permissions(state) }), 'no');
    }
});

// ---- 3Dconnexion's driver ----

// Says what the real one was recorded saying, in its order.
class FakeDriver extends EventTarget {
    static last = null;
    constructor(address, protocol) {
        super();
        Object.assign(this, { address, protocol, readyState: 0, heard: [], asked: 0, waiting: new Map() });
        FakeDriver.last = this;
        queueMicrotask(() => { this.readyState = 1; this.say([0, 'session', 1, 'Nl-Proxy v1.5.0']); });
    }
    say(message) { this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(message) })); }
    send(text) {
        const message = JSON.parse(text);
        this.heard.push(message);
        const [kind, id, what, topic] = message;
        if (kind === 3) this.waiting.get(id)?.([message[2]]);
        if (kind === 4) this.waiting.get(id)?.(null);
        if (kind !== 2) return;
        const result = what === '3dx_rpc:create' ? (topic === '3dconnexion:3dmouse' ? { connexion: 'mouse' } : { instance: 370170960790 }) : {};
        queueMicrotask(() => this.say([3, id, result]));
    }
    // One of its own questions: [the answer], or null if it was refused.
    ask(what, name, ...value) {
        const id = `driver-${++this.asked}`;
        const answer = new Promise((resolve) => { this.waiting.set(id, resolve); });
        this.say([8, '3dconnexion:3dcontroller/370170960790', [2, id, what, '', name, ...value]]);
        return answer;
    }
    read(name) { return this.ask('self:read', name); }
    write(name, value) { return this.ask('self:update', name, value); }
    updates() { return this.heard.filter(([kind, , what]) => kind === 2 && what === '3dx_rpc:update').map((message) => message[4]); }
    close() { if (this.readyState !== 3) { this.readyState = 3; this.dispatchEvent(new Event('close')); } }
}
// Frames are drawn when the test says so.
function pageOf(more = {}) {
    const frames = [];
    let now = 1000;
    return {
        fetch: async (address) => { assert.equal(address, 'https://127.51.68.120:8181/3dconnexion/nlproxy'); return { json: async () => ({ port: 8184 }) }; },
        WebSocket: FakeDriver, performance: { now: () => now },
        requestAnimationFrame: (step) => frames.push(step),
        draw(ms = 16) { now += ms; frames.splice(0).forEach((step) => step(now)); },
        frames, setTimeout, clearTimeout,
        ...more,
    };
}

test("answers what the driver asks, and goes where it says", async () => {
    for (const [, perspective] of KINDS) {
        const page = pageOf();
        const view = viewOf({ perspective });
        const moves = [];
        const link = await connect({ view: () => view, onMove: (on) => moves.push(on), page });
        const driver = FakeDriver.last;
        assert.equal(driver.address, 'wss://127.51.68.120:8184');
        assert.equal(driver.protocol, 'wamp');
        assert.deepEqual(driver.heard.filter(([kind]) => kind === 1).map(([, name]) => name), ['3dx_rpc', '3dconnexion', 'self']);
        assert.deepEqual(driver.heard.find(([kind]) => kind === 5), [5, '3dconnexion:3dcontroller/370170960790']);
        link.focus(true);
        assert.deepEqual(driver.updates().slice(0, 2), [{ frame: { timingSource: 1 } }, { focus: true }]);
        // At rest it is told the time now and then, or it wouldn't notice the cap.
        await wait(120);
        assert.ok(driver.updates().some(({ frame }) => frame?.time));

        assert.deepEqual(await driver.read('view.perspective'), [perspective]);
        assert.deepEqual(await driver.read('view.affine'), [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 10, 1]]);
        assert.deepEqual(await driver.read('model.extents'), [[-1, 0, 1, 3, 4, 5]]);
        // Each kind of view has its own size, all of it numbers.
        for (const name of ['view.extents', 'view.frustum', 'view.fov']) {
            const answer = await driver.read(name);
            assert.equal(answer === null, (name === 'view.extents') === perspective, name);
            assert.ok(!answer || answer.flat().every(Number.isFinite), name);
        }
        assert.deepEqual(await driver.read('hit.lookat'), [null]);
        assert.equal(await driver.read('view.target'), null);
        assert.equal(await driver.read('constructor'), null);

        await driver.write('pivot.position', [0, 0, 0]);
        await driver.write('motion', true);
        assert.deepEqual(view.log, ['begin']);
        // The camera goes 90 degrees round, tilted a little, and 1 up.
        const matrix = new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(new THREE.Matrix4().makeRotationZ(0.2)).setPosition(10, 1, 0);
        await driver.write('transaction', 1);
        await driver.write('view.affine', matrix.toArray());
        page.draw();
        near(view.camera.position.z, 10); // half a step isn't drawn
        if (!perspective) await driver.write('view.extents', [-3, -2, -200, 3, 2, -0.1]);
        await driver.write('transaction', 0);
        page.draw();
        assert.deepEqual(view.log, ['begin', 'redraw']);
        view.camera.matrixWorld.toArray().forEach((value, k) => near(value, matrix.toArray()[k]));
        near(view.target.x, 0);
        near(view.target.y, 1);
        if (!perspective) near(view.camera.zoom, 2);
        // Looking at its target with its own up is the same view, so the mouse
        // goes on from there.
        const turn = view.camera.quaternion.clone();
        view.camera.lookAt(view.target);
        near(turn.angleTo(view.camera.quaternion), 0, 1e-6);
        // It reads back what it wrote.
        const [back] = await driver.read('view.affine');
        back.forEach((value, k) => near(value, matrix.toArray()[k]));

        await driver.write('motion', false);
        page.draw();
        assert.deepEqual(moves, [true, false]);
        assert.equal(page.frames.length, 0);
        link.close();
        assert.equal(driver.readyState, 3);
    }
});

test('the driver is told Y is up where Z is', async () => {
    const view = viewOf({ up: [0, 0, 1], at: [0, -10, 0] });
    let ray = null;
    view.under = (asked) => { ray = asked.clone(); return new THREE.Vector3(0, -1, 0); };
    const page = pageOf();
    const link = await connect({ view: () => view, page });
    const driver = FakeDriver.last;
    const [affine] = await driver.read('view.affine');
    // From the front is from +Z for it.
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 10, 1].forEach((value, k) => near(affine[k], value));
    await driver.write('hit.lookfrom', [0, 0, 10]);
    await driver.write('hit.direction', [0, 0, -1]);
    const [hit] = await driver.read('hit.lookat');
    [0, 0, 1].forEach((value, k) => near(hit[k], value));
    near(ray.origin.y, -10);
    near(ray.direction.y, 1);
    affine[13] = 2; // up
    await driver.write('view.affine', affine);
    page.draw();
    near(view.camera.position.z, 2);
    near(view.camera.position.y, -10);
    assert.ok(view.camera.up.equals(view.up));
    link.close();
});

test('nonsense from the driver leaves the view alone', async () => {
    const view = viewOf();
    const page = pageOf();
    const link = await connect({ view: () => view, page });
    const driver = FakeDriver.last;
    for (const affine of [null, [1, 2], Array(16).fill(null), 'x']) {
        await driver.write('view.affine', affine);
        await driver.write('view.extents', affine);
        page.draw();
    }
    assert.deepEqual(view.camera.position.toArray(), [0, 0, 10]);
    assert.equal(view.camera.zoom, 1);
    driver.dispatchEvent(Object.assign(new Event('message'), { data: '{' }));
    link.close();
});

// ---- on the page ----

const safari = { platform: 'MacIntel', vendor: 'Apple Computer, Inc.' };
function browser({ driver = false, ...navigator } = {}) {
    const document = Object.assign(new EventTarget(), { front: true, hidden: false, hasFocus: () => document.front });
    const timers = new Set();
    const page = Object.assign(new EventTarget(), pageOf(), {
        document, pads: [], timers,
        navigator: { platform: 'Win32', getGamepads: () => page.pads, ...navigator },
        setTimeout(step, ms) { const id = setTimeout(() => { timers.delete(id); step(); }, ms); timers.add(id); return id; },
        clearTimeout(id) { timers.delete(id); clearTimeout(id); },
    });
    if (!driver) page.fetch = async () => assert.fail('looked for the driver');
    const listen = page.addEventListener.bind(page);
    page.addEventListener = (type, heard, options) => { if (type === 'wheel') page.wheel = heard; listen(type, heard, options); };
    return { page, mouse: createSpaceMouse(page), gone: new AbortController() };
}
function plugIn(page, axes = [0, 0, 0, 0, 0, 0]) {
    const pad = padNamed('SpaceMouse Compact (Vendor: 256f Product: c635)', { axes, buttons: [{ pressed: false }, { pressed: false }] });
    page.pads = [null, pad];
    page.dispatchEvent(new Event('gamepadconnected'));
    return pad;
}
const wheel = (page, target) => {
    const event = new Event('wheel', { cancelable: true });
    Object.defineProperty(event, 'target', { value: target });
    // Node sets the target itself, so the listener is given the event directly.
    page.wheel(event);
    return event.defaultPrevented;
};

test('nothing runs for people without one, or with another gamepad', async () => {
    const { page, mouse, gone } = browser();
    const view = viewOf();
    mouse.attach(view, gone.signal);
    page.pads = [padNamed('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', { axes: [1, 1, 1, 1, 1, 1] })];
    page.dispatchEvent(new Event('gamepadconnected'));
    await wait(60);
    assert.equal(page.frames.length + page.timers.size, 0);
    assert.deepEqual(view.log, []);
    assert.equal(wheel(page, 'inside'), false);
});

test('one that is plugged in moves the view, while the page is in front', async () => {
    const { page, mouse, gone } = browser();
    const view = viewOf();
    mouse.attach(view, gone.signal);
    const pad = plugIn(page, [1, 0, 0, 0, 0, 0]);
    assert.deepEqual(view.log, ['begin']);
    page.draw(100);
    page.draw(100);
    assert.ok(view.target.x < -1);
    // The driver's wheel turns are dropped in the view, and only there.
    assert.equal(wheel(page, 'inside'), true);
    assert.equal(wheel(page, 'outside'), false);
    // Let go, it stops, and the driver's last wheel turns are dropped too.
    pad.axes = [0, 0, 0, 0, 0, 0];
    for (let k = 0; k < 5; k++) page.draw();
    assert.equal(page.frames.length, 0);
    assert.equal(wheel(page, 'inside'), true);
    page.draw(200);
    assert.equal(wheel(page, 'inside'), false);

    // At rest it is looked at now and then, and nothing is drawn.
    const drawn = view.log.length;
    await wait(100);
    assert.equal(page.frames.length, 0);
    assert.equal(view.log.length, drawn);
    pad.axes = [0, 1, 0, 0, 0, 0];
    await wait(60);
    page.draw(100);
    assert.ok(view.camera.zoom > 1);

    // Going to another program with the cap held stops it: the cap is for that.
    page.document.front = false;
    page.dispatchEvent(new Event('blur'));
    page.draw(100);
    const { zoom } = view.camera;
    await wait(60);
    assert.equal(page.frames.length + page.timers.size, 0);
    assert.equal(view.camera.zoom, zoom);
    page.document.front = true;
    page.dispatchEvent(new Event('focus'));
    page.draw(100);
    assert.ok(view.camera.zoom > zoom);
    pad.axes = [0, 0, 0, 0, 0, 0];
    for (let k = 0; k < 20; k++) page.draw();

    // The Fit button counts once however long it is held.
    pad.buttons[1].pressed = true;
    await wait(100);
    assert.equal(view.log.filter((what) => what === 'fit').length, 1);

    // Unplugged, and plugged in again.
    pad.connected = false;
    await wait(60);
    assert.equal(page.frames.length + page.timers.size, 0);
    plugIn(page, [1, 0, 0, 0, 0, 0]);
    assert.equal(view.log.at(-1), 'begin');
    gone.abort();
});

test('a hand lying on the cap leaves the mouse its wheel and the view cube its turn', async () => {
    const { page, mouse, gone } = browser();
    const view = viewOf();
    mouse.attach(view, gone.signal);
    const pad = plugIn(page, [1 / 350, 0, 0, 0, 0, 0]);
    for (let k = 0; k < 10; k++) page.draw();
    assert.ok(view.target.x < 0);
    assert.ok(!view.log.includes('begin'));
    assert.equal(wheel(page, 'inside'), false);
    // Pushed on purpose it has the view, and then not.
    pad.axes = [0.5, 0, 0, 0, 0, 0];
    page.draw();
    assert.equal(view.log.filter((what) => what === 'begin').length, 1);
    assert.equal(wheel(page, 'inside'), true);
    pad.axes = [1 / 350, 0, 0, 0, 0, 0];
    page.draw();
    page.draw(200);
    assert.equal(wheel(page, 'inside'), false);
    // What rounding leaves of a cap at rest doesn't keep the page drawing.
    pad.axes = [2e-5, 0, 0, 0, 0, 0];
    for (let k = 0; k < 5; k++) page.draw();
    assert.equal(page.frames.length, 0);
    gone.abort();
});

test('it moves the view last pointed at, and lets go of one that closes', async () => {
    const { page, mouse } = browser();
    const pad = plugIn(page);
    const [one, two] = [viewOf(), viewOf()];
    const closes = [new AbortController(), new AbortController()];
    mouse.attach(one, closes[0].signal);
    mouse.attach(two, closes[1].signal);
    const nudge = async () => { pad.axes = [1, 0, 0, 0, 0, 0]; await wait(60); page.draw(); pad.axes = [0, 0, 0, 0, 0, 0]; page.draw(); };
    await nudge();
    assert.deepEqual([one.log.length > 0, two.log.length > 0], [false, true]);
    one.element.dispatchEvent(new Event('pointerenter'));
    await nudge();
    assert.ok(one.log.length > 0);
    const before = two.log.length;
    closes[0].abort();
    await nudge();
    assert.ok(two.log.length > before);
    closes[1].abort();
    await wait(60);
    page.draw();
    assert.equal(page.frames.length + page.timers.size, 0);
});

test('through the driver, with nothing pressed', async () => {
    const { page, mouse, gone } = browser({ driver: true, ...safari });
    const view = viewOf();
    mouse.attach(view, gone.signal);
    await wait(5);
    const driver = FakeDriver.last;
    assert.ok(driver.updates().some(({ focus }) => focus === true));
    page.document.front = false;
    page.dispatchEvent(new Event('blur'));
    assert.equal(driver.updates().at(-1).focus, false);
    page.document.front = true;
    page.dispatchEvent(new Event('focus'));
    await driver.write('motion', true);
    assert.deepEqual(view.log, ['begin']);
    assert.equal(wheel(page, 'inside'), true);

    // One that is also listed doesn't move it twice.
    plugIn(page, [1, 0, 0, 0, 0, 0]);
    page.draw(100);
    near(view.target.x, 0);

    // It stops, and is found again when the page next comes to the front.
    driver.close();
    page.dispatchEvent(new Event('focus'));
    await wait(5);
    assert.notEqual(FakeDriver.last, driver);
    assert.equal(FakeDriver.last.readyState, 1);
    page.pads = [];
    gone.abort();
    assert.equal(FakeDriver.last.updates().at(-1).focus, false);
    FakeDriver.last.close();
});

test('no driver there is not worth a word', async (t) => {
    const warned = ['log', 'warn', 'error'].map((how) => t.mock.method(console, how));
    const { page, mouse, gone } = browser({ driver: true, ...safari });
    let looked = 0;
    page.fetch = async () => { looked++; throw new TypeError('refused'); };
    mouse.attach(viewOf(), gone.signal);
    await wait(5);
    assert.equal(looked, 1);
    // It isn't looked for again each time the page comes to the front.
    page.dispatchEvent(new Event('focus'));
    await wait(5);
    assert.equal(looked, 1);
    assert.equal(page.timers.size, 0);
    assert.ok(warned.every(({ mock }) => mock.callCount() === 0));
});

test('Chromium on a Mac is given time to ask, once, and a no is taken', async () => {
    const chrome = (state) => ({ platform: 'MacIntel', userAgentData: { platform: 'macOS' }, permissions: { query: async () => ({ state: state.now }) } });
    const state = { now: 'prompt' };
    const { page, mouse, gone } = browser({ driver: true, ...chrome(state) });
    const waits = [];
    const later = page.setTimeout;
    page.setTimeout = (step, ms) => { waits.push(ms); return later(step, ms); };
    let [asked, answer] = [0, null];
    const reach = page.fetch;
    page.fetch = (...rest) => { asked += 1; return new Promise((resolve, reject) => { answer = (yes) => (yes ? resolve(reach(...rest)) : reject(new TypeError('Failed to fetch'))); }); };
    assert.equal(asked, 0); // not before there is a view
    mouse.attach(viewOf(), gone.signal);
    await wait(5);
    assert.equal(asked, 1);
    assert.ok(waits.includes(120000));
    // Waved away: the next view, and coming back to the page, don't ask again.
    answer(false);
    await wait(5);
    mouse.attach(viewOf(), gone.signal);
    page.dispatchEvent(new Event('focus'));
    await wait(5);
    assert.equal(asked, 1);
    // Allowed since, in the browser's settings.
    state.now = 'granted';
    mouse.attach(viewOf(), gone.signal);
    await wait(5);
    assert.equal(asked, 2);
    const before = FakeDriver.last;
    answer(true);
    await wait(20);
    assert.notEqual(FakeDriver.last, before);
    assert.ok(FakeDriver.last.updates().some(({ focus }) => focus === true));
    gone.abort();
    FakeDriver.last.close();

    const refused = browser(chrome({ now: 'denied' })); // fails if it looks
    refused.mouse.attach(viewOf(), refused.gone.signal);
    await wait(5);
    refused.gone.abort();
});
