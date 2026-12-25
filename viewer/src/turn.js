import * as THREE from 'three';
import { isOver, leanOf, move, settle } from './spacemouse/view.js';

// How the mouse and a finger turn a 3D view (see spacemouse/view.js for what a
// view gives). three.js's OrbitControls still pans and zooms it, but stops
// turning at the top and the bottom.
//
// Dragged, the design turns about its own up axis and about the screen's
// horizontal, over the top and on until it is upside down and round again. With
// Alt held it turns about the screen's own axes, as a SpaceMouse turns it, so it
// can be tilted any way. The next plain drag takes the tilt out again.

// How far the pointer moves, in pixels, before it is a drag and not a click.
const CLICK = 4;
// How long a tilt takes to go, in milliseconds.
const LEVEL = 250;

const [X, Z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)];

// Puts the camera round its target again, once it is turned.
function follow(view) {
    const { camera, target } = view;
    const distance = camera.position.distanceTo(target);
    camera.position.set(0, 0, distance).applyQuaternion(camera.quaternion).add(target);
    settle(view);
}

// Turns the design by `x` and `y` radians, to the right and down on screen.
// `over` says it is upside down, so that its front goes with the pointer still.
export function orbit(view, x, y, over) {
    const { camera, up } = view;
    camera.quaternion
        .premultiply(new THREE.Quaternion().setFromAxisAngle(up, over ? x : -x))
        .multiply(new THREE.Quaternion().setFromAxisAngle(X, -y))
        .normalize();
    follow(view);
}

// Makes a view that is level but for a hair, or straight up or down, exactly so.
function square(view) {
    const { camera, up } = view;
    const right = X.clone().applyQuaternion(camera.quaternion).projectOnPlane(up).normalize();
    const back = Z.clone().applyQuaternion(camera.quaternion).projectOnPlane(right).normalize();
    camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, back.clone().cross(right), back));
    follow(view);
}

// Where the camera is turned to look at its target from `direction`, with the
// design standing up or, where `over`, upside down.
export function facing({ up }, direction, over = false) {
    const matrix = new THREE.Matrix4().lookAt(direction, new THREE.Vector3(), up.clone().multiplyScalar(over ? -1 : 1));
    return new THREE.Quaternion().setFromRotationMatrix(matrix);
}

// `glide` is how long the design takes to come to rest, in milliseconds, for a
// view whose panning does so too. `page` is the window, or a test's own.
export function turner(view, { glide = 0, page = globalThis } = {}) {
    // What is running: a tilt being taken out, a glide, or a turn to a side. A
    // number that is no longer this one has been stopped.
    let [levelling, gliding, going] = [0, 0, 0];
    let ids = 0;
    let rest = null;
    let altUsed = false;

    // Calls step(time since it began, time since the last) on each frame.
    const run = (step) => {
        const start = page.performance.now();
        let last = start;
        const frame = () => {
            const now = page.performance.now();
            const more = step(now - start, now - last);
            last = now;
            if (more) page.requestAnimationFrame(frame);
        };
        page.requestAnimationFrame(frame);
    };
    const stop = () => { levelling = gliding = going = 0; rest = null; };

    // Takes the tilt out a little at a time, while the view goes on turning.
    function straighten() {
        if (levelling) return;
        const lean = leanOf(view);
        if (lean === null || Math.abs(lean) < 1e-4) { square(view); return; }
        const id = levelling = ++ids;
        let left = 1;
        run((time) => {
            if (id !== levelling) return false;
            const now = (1 - Math.min(1, time / LEVEL)) ** 2;
            // This frame's share of what is still there.
            const share = 1 - now / left;
            left = now;
            const tilt = leanOf(view);
            if (tilt !== null) {
                view.camera.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(Z, tilt * share)).normalize();
                follow(view);
            }
            if (!left) { levelling = 0; square(view); }
            view.redraw();
            return left > 0;
        });
    }

    function turn(x, y, free, over) {
        // As fast as a SpaceMouse would in a second.
        if (free) move(view, [0, 0, 0, y, x, 0], 1);
        else orbit(view, x, y, over);
    }
    function add(x, y, free, over) {
        if (!glide) {
            turn(x, y, free, over);
            view.redraw();
            return;
        }
        // One way of turning doesn't go on in the other.
        if (rest && (rest.free !== free || rest.over !== over)) turn(rest.x, rest.y, rest.free, rest.over);
        rest = rest?.free === free && rest.over === over ? { ...rest, x: rest.x + x, y: rest.y + y } : { x, y, free, over };
        if (gliding) return;
        const id = gliding = ++ids;
        run((_, seconds) => {
            if (id !== gliding) return false;
            const still = Math.hypot(rest.x, rest.y) < 1e-4;
            const share = still ? 1 : 1 - Math.exp(-seconds / glide);
            turn(rest.x * share, rest.y * share, rest.free, rest.over);
            rest.x -= rest.x * share;
            rest.y -= rest.y * share;
            if (still) gliding = 0;
            view.redraw();
            return !still;
        });
    }

    // One drag. Gives what turns the design as the pointer moves by `dx` and
    // `dy` pixels, each `by` radians. Once Alt has been held it stays free until
    // it is let go: Alt is often let go first, and what was tilted would stand
    // up again under the pointer.
    function grab() {
        let [far, free, over] = [0, false, false];
        return (dx, dy, by, alt) => {
            if (!dx && !dy) return;
            if (!far) {
                view.begin();
                // Kept for the whole drag, so it doesn't turn back on itself as
                // it goes over the top.
                over = isOver(view);
            }
            far += Math.hypot(dx, dy);
            if (alt) { altUsed = true; free = true; }
            if (free) levelling = 0;
            else if (far > CLICK) straighten();
            add(dx * by, dy * by, free, over);
        };
    }

    // Turns it by drags on `canvas`: with the main button or one finger, where
    // `controls` do nothing else with it.
    function listen(canvas, controls, signal) {
        controls.enableRotate = false;
        // (That alone has them trip over a finger left from two.)
        controls.touches.ONE = null;
        const fingers = new Map();
        let held = null;
        const hold = (id, x, y) => { held = { id, x, y, drag: grab() }; };
        canvas.addEventListener('pointerdown', (event) => {
            if (!controls.enabled) return;
            if (event.altKey) altUsed = true;
            if (event.pointerType === 'touch') {
                fingers.set(event.pointerId, [event.clientX, event.clientY]);
                if (fingers.size > 1) { held = null; return; }
            } else if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
            hold(event.pointerId, event.clientX, event.clientY);
            canvas.setPointerCapture(event.pointerId);
        }, { signal });
        canvas.addEventListener('pointermove', (event) => {
            if (fingers.has(event.pointerId)) fingers.set(event.pointerId, [event.clientX, event.clientY]);
            if (held?.id !== event.pointerId) return;
            // Something else has it: the arrows that move a part.
            if (!controls.enabled) { held = null; return; }
            const [dx, dy] = [event.clientX - held.x, event.clientY - held.y];
            [held.x, held.y] = [event.clientX, event.clientY];
            // A whole turn from the top of the view to the bottom.
            held.drag(dx, dy, (2 * Math.PI) / canvas.clientHeight, event.altKey);
        }, { signal });
        const letGo = (event) => {
            fingers.delete(event.pointerId);
            if (held?.id === event.pointerId) held = null;
            // One finger of two lifted: the other goes on turning it.
            if (event.pointerType === 'touch' && fingers.size === 1) {
                const [[id, [x, y]]] = fingers;
                hold(id, x, y);
            }
        };
        for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, letGo, { signal });
        // Alt on its own opens the browser's menu on Windows and some Linux
        // desktops, so one that turned something is kept from it.
        page.addEventListener('keydown', (event) => { if (event.key === 'Alt' && held) event.preventDefault(); }, { signal });
        page.addEventListener('keyup', (event) => {
            if (event.key !== 'Alt') return;
            if (held || altUsed) event.preventDefault();
            altUsed = false;
        }, { signal });
        signal?.addEventListener('abort', stop);
    }

    // Turns the view to look from `direction` in a short animation.
    function lookFrom(direction, over = false) {
        view.begin();
        const { camera } = view;
        const [from, to] = [camera.quaternion.clone(), facing(view, direction, over)];
        // Longer for more than a quarter turn.
        const takes = 300 * Math.max(1, from.angleTo(to) / (Math.PI / 2));
        const id = going = ++ids;
        run((time) => {
            if (id !== going) return false;
            const t = Math.min(1, time / takes);
            view.camera.quaternion.slerpQuaternions(from, to, t * (2 - t));
            follow(view);
            if (t === 1) going = 0;
            view.redraw();
            return t < 1;
        });
    }

    return { grab, listen, lookFrom, stop };
}
