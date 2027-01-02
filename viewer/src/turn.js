import * as THREE from 'three';
import { placeOn } from './centre.js';
import { nameOf } from './keys.js';
import { isOver, leanOf, move, settle } from './spacemouse/view.js';

// How the mouse, a finger and the arrow keys turn a 3D view (see spacemouse/view.js for what a
// view gives). three.js's OrbitControls still pans and zooms it, but stops
// turning at the top and the bottom.
//
// Dragged, the design turns about its own up axis and about the screen's
// horizontal, over the top and on until it is upside down and round again. With
// Alt held it turns about the screen's own axes, as a SpaceMouse turns it, so it
// can be tilted any way. The next plain drag takes the tilt out again.
//
// What it turns about is chosen when a drag starts (see centre.js), and stays
// where it is on screen. The view may also give:
//
//   centre(at)       the point to turn about, for a drag from `at` on the canvas,
//                    or from nowhere on it. Without it, that is the target
//   turned(change)   calls change(), which moves the target though nobody has
//                    panned or zoomed

// How far the pointer moves, in pixels, before it is a drag and not a click.
const CLICK = 4;
// A step of the wheel zooms 8%, where one of OrbitControls is 5%.
const WHEEL = Math.log(0.92) / Math.log(0.95);
// How long a tilt takes to go, in milliseconds.
const LEVEL = 250;

// How fast an arrow key turns it, in radians a second, and how many times that with Shift.
const SPEED = Math.PI / 2;
const FASTER = 3;
// Which way each takes the camera round the design, as the arrows at the view cube do:
// Right shows more of its right side. (So the design goes the other way, in orbit()'s x and y.)
const WAYS = { Up: [0, 1], Down: [0, -1], Left: [1, 0], Right: [-1, 0] };

// How far one press of a button at the view cube turns it, in degrees, as in Onshape.
export const stepOf = ({ shiftKey, ctrlKey, metaKey }) => (shiftKey ? 90 : ctrlKey || metaKey ? 5 : 15);

const [X, Y, Z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((axis) => new THREE.Vector3(...axis));

// What the mouse does to it, for the list of shortcuts (shortcuts.js).
export const TURNING = {
    Drag: ['Turn the view'],
    'Alt+Drag': ['Turn it freely'],
    'Right drag': ['Move the view'],
    'Shift+Drag': ['Move the view'],
    Wheel: ['Zoom'],
    'Middle drag': ['Zoom'],
};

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
    // Where that turn to a side ends, for the next one to go on from.
    let heading = null;
    let ids = 0;
    let rest = null;
    // What it turns about, where that isn't the target.
    let centre = null;
    let altUsed = false;
    // The arrow keys that are held, and whether Shift is with them.
    const held = new Set();
    let [steering, fast] = [0, false];
    let canTurn = () => true;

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
    const stop = () => {
        levelling = gliding = going = steering = 0;
        held.clear();
        rest = centre = heading = null;
    };

    const keep = (change) => (view.turned ? view.turned(change) : change());
    // Chooses what it turns about. Nothing moves on screen: only how far off the
    // target is changes, to be as far as that point is. Panning and zooming go by
    // it, and the view cube and a SpaceMouse then find it among what was turned.
    function aim(at) {
        centre = view.centre?.(at)?.clone() || null;
        if (!centre) return;
        const { camera, target } = view;
        const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const further = centre.clone().sub(target).dot(ahead);
        keep(() => {
            // An orthographic camera comes along, as it sees the same from there.
            if (camera.isOrthographicCamera) camera.position.addScaledVector(ahead, further);
            else if (camera.position.distanceTo(target) + further <= 0) return;
            target.addScaledVector(ahead, further);
            camera.updateMatrixWorld();
        });
    }
    // What turns the camera does so about the target. This then moves both, so
    // that it was about `centre`.
    function about(change) {
        if (!centre) { change(); return; }
        const { camera, target } = view;
        keep(() => {
            const was = camera.quaternion.clone().invert();
            change();
            const off = target.clone().sub(centre);
            const by = off.clone().applyQuaternion(camera.quaternion.clone().multiply(was)).sub(off);
            target.add(by);
            camera.position.add(by);
            camera.updateMatrixWorld();
        });
    }

    // Takes the tilt out a little at a time, while the view goes on turning.
    function straighten() {
        if (levelling) return;
        const lean = leanOf(view);
        if (lean === null || Math.abs(lean) < 1e-4) { about(() => square(view)); return; }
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
                about(() => {
                    view.camera.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(Z, tilt * share)).normalize();
                    follow(view);
                });
            }
            if (!left) { levelling = 0; about(() => square(view)); }
            view.redraw();
            return left > 0;
        });
    }

    function turn(x, y, free, over) {
        // As fast as a SpaceMouse would in a second.
        if (free) about(() => move(view, [0, 0, 0, y, x, 0], 1));
        else about(() => orbit(view, x, y, over));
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

    // One drag, from `at` on the canvas if it is on it. Gives what turns the
    // design as the pointer moves by `dx` and `dy` pixels, each `by` radians.
    // Once Alt has been held it stays free until it is let go: Alt is often let
    // go first, and what was tilted would stand up again under the pointer.
    function grab(at = null) {
        let [far, free, over] = [0, false, false];
        return (dx, dy, by, alt) => {
            if (!dx && !dy) return;
            if (!far) {
                view.begin();
                aim(at);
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

    // Turns it for as long as that arrow is held, and two of them slantwise. False where
    // something else has the view.
    function steer(name, shift) {
        if (!canTurn()) return false;
        fast = shift;
        if (held.has(name)) return true;
        if (!held.size) {
            view.begin();
            aim(null);
            const over = isOver(view);
            straighten();
            const id = steering = ++ids;
            run((_, since) => {
                if (id !== steering) return false;
                // (A page that was busy for a while doesn't make up for it.)
                const by = (SPEED * (fast ? FASTER : 1) * Math.min(since, 50)) / 1000;
                const [x, y] = [...held].reduce(([a, b], one) => [a + WAYS[one][0], b + WAYS[one][1]], [0, 0]);
                if (!x && !y) return true;
                about(() => orbit(view, x * by, y * by, over));
                view.redraw();
                return true;
            });
        }
        held.add(name);
        return true;
    }
    function letGoOf(names) {
        for (const name of names) held.delete(name);
        if (!held.size) steering = 0;
    }
    // What the arrows do, for the keys of the view (keys.js).
    const keys = Object.fromEntries([['', 'Turn the view'], ['Shift+', 'Turn it faster']].flatMap(([shift, words]) => Object.keys(WAYS)
        .map((name) => [`${shift}${name}`, [words, () => steer(name, Boolean(shift))]])));

    // Turns it by drags on `canvas`: with the main button or one finger, where
    // `controls` do nothing else with it.
    function listen(canvas, controls, signal) {
        controls.enableRotate = false;
        canTurn = () => controls.enabled;
        // (That alone has them trip over a finger left from two.)
        controls.touches.ONE = null;
        // The same number would have two fingers zoom further than they move, on
        // a screen or a touchpad (which has Ctrl with its wheel), so it is only
        // for the wheel.
        canvas.addEventListener('wheel', (event) => { controls.zoomSpeed = event.ctrlKey ? 1 : WHEEL; }, { signal, capture: true, passive: true });
        canvas.addEventListener('pointerdown', () => { controls.zoomSpeed = 1; }, { signal, capture: true });
        const fingers = new Map();
        let drag = null;
        const hold = (id, x, y) => { drag = { id, x, y, turn: grab(view.centre && placeOn(canvas, { clientX: x, clientY: y })) }; };
        canvas.addEventListener('pointerdown', (event) => {
            if (!controls.enabled) return;
            if (event.altKey) altUsed = true;
            if (event.pointerType === 'touch') {
                fingers.set(event.pointerId, [event.clientX, event.clientY]);
                if (fingers.size > 1) { drag = null; return; }
            } else if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
            hold(event.pointerId, event.clientX, event.clientY);
            canvas.setPointerCapture(event.pointerId);
        }, { signal });
        canvas.addEventListener('pointermove', (event) => {
            if (fingers.has(event.pointerId)) fingers.set(event.pointerId, [event.clientX, event.clientY]);
            if (drag?.id !== event.pointerId) return;
            // Something else has it: the arrows that move a part.
            if (!controls.enabled) { drag = null; return; }
            const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
            [drag.x, drag.y] = [event.clientX, event.clientY];
            // A whole turn from the top of the view to the bottom.
            drag.turn(dx, dy, (2 * Math.PI) / canvas.clientHeight, event.altKey);
        }, { signal });
        const letGo = (event) => {
            fingers.delete(event.pointerId);
            if (drag?.id === event.pointerId) drag = null;
            // One finger of two lifted: the other goes on turning it.
            if (event.pointerType === 'touch' && fingers.size === 1) {
                const [[id, [x, y]]] = fingers;
                hold(id, x, y);
            }
        };
        for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, letGo, { signal });
        // Alt on its own opens the browser's menu on Windows and some Linux
        // desktops, so one that turned something is kept from it.
        page.addEventListener('keydown', (event) => { if (event.key === 'Alt' && drag) event.preventDefault(); }, { signal });
        page.addEventListener('keyup', (event) => {
            if (event.key !== 'Alt') return;
            if (drag || altUsed) event.preventDefault();
            altUsed = false;
        }, { signal });
        // (A Mac says nothing of a key that is let go while Cmd is held, and no page hears
        // of one let go in another window.)
        for (const type of ['keydown', 'keyup']) {
            page.addEventListener(type, (event) => {
                if (!held.size) return;
                fast = event.shiftKey;
                if (event.key === 'Meta') letGoOf([...held]);
                else if (type === 'keyup') letGoOf([nameOf(event.key)]);
            }, { signal, capture: true });
        }
        page.addEventListener('blur', () => letGoOf([...held]), { signal });
        signal?.addEventListener('abort', stop);
    }

    // Turns the view to look from `direction` in a short animation.
    const lookFrom = (direction, over = false) => goTo(facing(view, direction, over));

    // The same by so many degrees: round the design to a side of it ('Left', 'Right', 'Up'
    // or 'Down'), or rolled on screen ('Clockwise' or 'Anticlockwise').
    function step(way, degrees) {
        const by = THREE.MathUtils.degToRad(degrees);
        const to = (heading || view.camera.quaternion).clone();
        const then = { camera: { quaternion: to }, up: view.up };
        const turned = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
        if (WAYS[way]) {
            const [x, y] = WAYS[way];
            // Level, it goes round the design's own up axis and stays level. A view that was
            // rolled, or is from straight above or below, goes to the side the arrow is on.
            if (Math.abs(leanOf(then) ?? 1) > 1e-3) to.multiply(turned(Y, -x * by));
            else to.premultiply(turned(view.up, (isOver(then) ? x : -x) * by));
            to.multiply(turned(X, -y * by));
        } else to.multiply(turned(Z, way === 'Clockwise' ? by : -by));
        goTo(to.normalize());
    }

    function goTo(to) {
        view.begin();
        aim(null);
        heading = to;
        const from = view.camera.quaternion.clone();
        // Longer for more than a quarter turn.
        const takes = 300 * Math.max(1, from.angleTo(to) / (Math.PI / 2));
        const id = going = ++ids;
        run((time) => {
            if (id !== going) return false;
            const t = Math.min(1, time / takes);
            about(() => {
                view.camera.quaternion.slerpQuaternions(from, to, t * (2 - t));
                follow(view);
            });
            if (t === 1) { going = 0; heading = null; }
            view.redraw();
            return t < 1;
        });
    }

    return { grab, keys, listen, lookFrom, step, stop };
}
