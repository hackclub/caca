import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { centreOf } from '../centre.js';
import { decorate, el, roomFor, showText } from '../dom.js';
import { spaceMouse } from '../spacemouse/index.js';
import { settle } from '../spacemouse/view.js';
import { growing } from '../grow.js';
import { holdOut } from '../icon-motion.js';
import { turner, TURNING } from '../turn.js';
import { buildBoard, FINISHES, MASKS } from './board3d.js';
import { compileBoard } from './compile.js';
import { modelPlaces, modelReader, modelShapes } from './models.js';
import { shownStep, steps } from '../steps.js';
import { describe, plural, toggle } from './parts.js';
import { easer } from '../ease.js';
import { boxCorners, framing, poseOf, setPose, slowerFor } from '../framing.js';

// The board as it would be made, in 3D, from FART (see boards/NOTICES.md): its two
// faces painted from its layers, with each part's 3D model on it, or a box.

// How many models are read at once: each STEP file takes an OpenCascade of its own.
const AT_ONCE = 3;

function choiceOf(label, options, does) {
    const row = el('label', 'cad-board-choice');
    const select = el('select', 'cad-section-list');
    options.forEach((name, k) => select.append(Object.assign(el('option', '', name), { value: k })));
    select.addEventListener('change', () => does(Number(select.value)));
    row.append(el('span', '', label), select);
    return row;
}

// Where a click is on the canvas in `box`, as a camera takes it: from -1 to 1 each way. That the board is moved over to
// be clear of the list is already in the camera (setViewOffset), and isn't to be counted again.
export const aimed = (event, box) => new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);

export function solidPane(host, { board, icons, models = {}, signal }) {
    const side = el('aside', 'cad-browser cad-board-side');
    side.setAttribute('aria-label', 'The board in 3D');
    const panels = el('div', 'cad-panels');
    const info = el('div', 'cad-dialog');
    info.setAttribute('role', 'dialog');
    info.setAttribute('aria-label', 'Selected');
    info.hidden = true;
    panels.append(info);
    growing(info, { signal });

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.className = 'cad-board-canvas is-solid';
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', 'The board in 3D');
    host.append(renderer.domElement, side, panels);

    const scene = new THREE.Scene();
    const maker = new THREE.PMREMGenerator(renderer);
    const room = maker.fromScene(new RoomEnvironment(), 0.04);
    maker.dispose();
    scene.environment = room.texture;
    scene.environmentIntensity = 0.55;
    const [key, fill] = [new THREE.DirectionalLight('#ffffff', 1.3), new THREE.DirectionalLight('#ffffff', 0.6)];
    key.position.set(-0.6, -0.9, 1.6);
    fill.position.set(0.6, 0.8, -1.5);
    scene.add(key, fill);

    const look = { ...MASKS[0], finish: FINISHES[0].color };
    const built = buildBoard(board, compileBoard(board), Math.min(4096, renderer.capabilities.maxTextureSize), look);
    scene.add(built.group);
    const size = Math.max(built.bounds.maxX - built.bounds.minX, built.bounds.maxY - built.bounds.minY);

    const camera = new THREE.PerspectiveCamera(35, 1, size / 200, size * 50);
    camera.up.set(0, 0, 1);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.screenSpacePanning = true;

    let frame = 0;
    function render() {
        // One already asked for will do: putting it off each time would show
        // nothing while two things move the view.
        if (frame) return;
        frame = requestAnimationFrame(() => {
            frame = 0;
            const moving = controls.update();
            renderer.render(scene, camera);
            if (moving) render();
        });
    }
    controls.addEventListener('change', render);

    const caster = new THREE.Raycaster();
    const whole = new THREE.Sphere(new THREE.Vector3(), Math.hypot(built.bounds.maxX - built.bounds.minX, built.bounds.maxY - built.bounds.minY) / 2);
    const isShown = (object) => { for (let o = object; o; o = o.parent) if (!o.visible) return false; return true; };
    const hit = (ray) => {
        caster.ray.copy(ray);
        // (Lines are hit from a millimetre off.)
        return caster.intersectObject(built.group, true).find(({ object }) => object.isMesh && isShown(object))?.point || null;
    };
    const { minX, minY, maxX, maxY } = built.bounds;
    const flat = new THREE.Box3(new THREE.Vector3(minX, minY, 0), new THREE.Vector3(maxX, maxY, 0));
    // What the mouse turns and a SpaceMouse moves.
    const view = {
        camera, target: controls.target, up: camera.up.clone(), element: host,
        bounds: () => whole,
        under: hit,
        centre: (at) => centreOf({ camera, hit, box: () => flat }, at),
        begin() { moved = true; turning.stop(); easing.stop(); },
        redraw: render,
        fit: () => fitShown(),
    };
    // It comes to rest about as panning does, by its damping.
    const turning = turner(view, { glide: 80 });
    turning.listen(renderer.domElement, controls, signal);
    spaceMouse(view, signal);
    const easing = easer();
    const stillness = matchMedia('(prefers-reduced-motion: reduce)');

    let from = 'angle';
    const reach = () => [Math.log(camera.position.distanceTo(controls.target)), ...controls.target.toArray()];
    // Eases from `start`, what those and the camera's pose were, to what they are now.
    function easeFrom(start, pose, up = camera.up.clone()) {
        const to = poseOf(camera, pose);
        const go = ([far, x, y, z, ...turned], last) => {
            controls.target.set(x, y, z);
            setPose(camera, controls.target, Math.exp(far), turned);
            // (So that someone who takes hold of it on the way goes on from there.)
            if (last) camera.up.copy(up); else settle(view);
            render();
        };
        easing.go([...start, ...pose], [...reach(), ...to], go, slowerFor(pose, to));
    }
    // Far enough back for the whole board, clear of the list at the side.
    function see(where, smooth = false) {
        const [start, pose] = [reach(), poseOf(camera)];
        from = where;
        moved = false;
        turning.stop();
        if (!smooth || stillness.matches) easing.stop();
        camera.up.copy(view.up);
        const { width, height } = built.bounds.maxX ? { width: built.bounds.maxX * 2, height: built.bounds.maxY * 2 } : { width: size, height: size };
        const half = Math.tan((camera.fov * Math.PI) / 360);
        const away = Math.max(height / 2 / half, width / 2 / half / camera.aspect) * 1.2;
        const at = { top: [0, -0.0001, away], bottom: [0, -0.0001, -away], angle: [0, -away * 0.72, away * 0.72] }[where];
        camera.position.set(...at);
        controls.target.set(0, 0, 0);
        controls.update();
        if (smooth && !stillness.matches) easeFrom(start, pose);
        render();
    }
    let moved = false;
    controls.addEventListener('start', () => { moved = true; easing.stop(); });
    let sized = '';
    const observer = new ResizeObserver(() => {
        const { clientWidth, clientHeight } = host;
        if (!clientWidth || !clientHeight) { sized = ''; return; }
        // The board sits in the middle of what the list leaves.
        const left = roomFor(side, clientWidth);
        // (A list that only got longer changes nothing.)
        const now = [clientWidth, clientHeight, left].join();
        if (now === sized) return;
        sized = now;
        renderer.setSize(clientWidth, clientHeight, false);
        camera.aspect = (clientWidth - left) / clientHeight;
        camera.setViewOffset(clientWidth - left, clientHeight, -left, 0, clientWidth, clientHeight);
        camera.updateProjectionMatrix();
        if (moved) render(); else see(from);
    });
    observer.observe(host);
    observer.observe(side);

    // What is selected, or else the whole board, as big as it goes, from where it is looked at now.
    function fitShown() {
        holdOut(fitButton, () => easing.isSeen);
        scene.updateMatrixWorld(true);
        const all = [];
        built.group.traverse((object) => { if (object.isMesh && isShown(object)) all.push(object); });
        const own = selected === null ? [] : all.filter((object) => object.userData.part === selected);
        const to = framing(camera, boxCorners(own.length ? own : all), { aspect: camera.aspect, slope: Math.tan((camera.fov * Math.PI) / 360) });
        if (!to) return;
        view.begin();
        const back = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
        const distance = Math.min(Math.max(to.distance, camera.near * 2), camera.far / 2);
        const [start, pose] = [reach(), poseOf(camera)];
        controls.target.copy(to.target);
        camera.position.copy(to.target).addScaledVector(back, distance);
        if (!stillness.matches) easeFrom(start, pose);
        render();
    }

    // The part that is selected, and those that V has hidden.
    let selected = null;
    const hidden = new Set();
    const past = steps();
    const isOn = (part) => !hidden.has(part);
    const dress = () => { for (const mesh of built.pickable) mesh.visible = isOn(mesh.userData.part); };
    function show(part, on) {
        if (on) hidden.delete(part); else hidden.add(part);
        dress();
        render();
    }
    // V hides what is selected, which stays so, and V again shows it.
    function toggleSelected() {
        if (selected === null) return;
        const [part, was] = [selected, isOn(selected)];
        show(part, !was);
        past.add(shownStep([{ show: (on) => show(part, on), isOn: () => isOn(part), was }], !was));
    }
    const close = () => { selected = null; info.hidden = true; };

    let down = null;
    renderer.domElement.addEventListener('pointerdown', (event) => { down = [event.clientX, event.clientY]; }, { signal });
    renderer.domElement.addEventListener('pointerup', (event) => {
        if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 4) return;
        caster.setFromCamera(aimed(event, renderer.domElement.getBoundingClientRect()), camera);
        // (A part on the far side is behind the board.)
        const hit = built.parts.visible ? caster.intersectObjects([built.block, ...built.pickable.filter(({ visible }) => visible)], false)[0] : null;
        close();
        if (!hit || hit.object === built.block) return;
        const { part: index, model } = hit.object.userData;
        selected = index;
        const part = board.parts[index];
        const nameOf = (path) => path.split(/[\\/]/).pop();
        describe(info, {
            title: part.ref,
            detail: part.value,
            facts: [['Value', part.value], ['Footprint', part.footprint], ['3D model', model && nameOf(model)]],
            note: model ? null : `${part.models?.length ? `${reading ? 'Its 3D model is still to come' : "Its 3D model couldn't be shown"} (${nameOf(part.models[0].path)}). This is a box` : 'A box'} from the part's outline, with a guess at how tall it is.`,
        }, close);
    }, { signal });

    const choices = el('div', 'cad-board-choices');
    const repaint = (change) => { Object.assign(look, change); built.repaint(look); render(); };
    choices.append(
        choiceOf('Solder mask', MASKS.map(({ name }) => name), (k) => repaint(MASKS[k])),
        choiceOf('Pads', FINISHES.map(({ name, detail }) => `${name} (${detail})`), (k) => repaint({ finish: FINISHES[k].color })),
    );
    side.append(el('div', 'cad-pane-title cad-board-title', 'Board'), choices);

    // ---- the parts' models ----

    // The board shows at once with boxes, and each model takes its boxes' place when
    // it is ready.
    const wanted = modelPlaces(board);
    const note = el('p', 'cad-note');
    note.setAttribute('role', 'status');
    let reading = wanted.length > 0;
    async function standAll() {
        const read = modelReader({ ...models, files: board.embedded });
        const waiting = [...wanted];
        let [done, fromLibrary] = [0, false];
        const tell = () => { if (!signal.aborted) showText(note, `Drawing the parts' 3D models, ${done} of ${wanted.length}…`); };
        tell();
        const work = async () => {
            while (waiting.length && !signal.aborted) {
                const { path, places } = waiting.shift();
                try {
                    const file = await read(path, signal);
                    if (file && !signal.aborted) {
                        const shapes = await modelShapes(file, models.open, signal);
                        if (signal.aborted) { for (const { geometry } of shapes) geometry.dispose(); return; }
                        built.stand(shapes, places);
                        dress();
                        fromLibrary ||= Boolean(file.library);
                        render();
                    }
                } catch (error) {
                    if (!signal.aborted) console.warn(`${path}: ${error.message}`);
                }
                done++;
                tell();
            }
        };
        await Promise.all(Array.from({ length: AT_ONCE }, work));
        if (signal.aborted) return;
        reading = false;
        const left = board.parts.filter((part, k) => part.models?.length && built.boxes.has(k)).length;
        showText(note, [
            left && `${plural(left, 'part')} shown as ${left === 1 ? "a box, as its 3D model wasn't" : "boxes, as their 3D models weren't"} found.`,
            fromLibrary && models.credit,
        ].filter(Boolean).join(' '));
        note.hidden = !note.textContent;
    }
    if (reading) {
        side.append(note);
        standAll();
    }

    const plain = (words, title, does) => {
        const node = el('button', 'cad-tool', words);
        node.type = 'button';
        node.title = title;
        node.addEventListener('click', does);
        return node;
    };
    const fitButton = decorate(plain('Fit', 'Fit the board, or the selected part, to the view (F)', fitShown), icons.tools.fit);
    const tools = [
        plain('Top', 'From above', () => see('top', true)),
        plain('Bottom', 'From below', () => see('bottom', true)),
        fitButton,
    ];
    if (built.pickable.length || reading) {
        const parts = toggle('Parts', 'Show or hide the parts. V is for the selected one alone', (on) => { parts.set(on); built.parts.visible = on; close(); render(); });
        parts.set(true);
        tools.unshift(parts.node);
    }

    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame);
        easing.stop();
        observer.disconnect();
        controls.dispose();
        built.dispose();
        room.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
    });
    return {
        tools,
        repaint: render,
        keys: [
            { title: 'View', keys: { F: ['Fit what is selected, or all of it', fitShown], Home: ['The whole board, at an angle', () => see('angle', true)], ...turning.keys } },
            { title: 'Parts', keys: { V: ['Hide or show the selected', toggleSelected], 'Ctrl+Z': ['Undo', past.undo], 'Ctrl+Shift+Z': ['Redo', past.redo], 'Ctrl+Y': ['Redo', past.redo] } },
        ],
        mouse: { Click: ['Select a part'], ...TURNING },
        escape() {
            if (info.hidden) return false;
            close();
            return true;
        },
    };
}
