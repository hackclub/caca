import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { decorate, el, showText } from '../dom.js';
import { spaceMouse } from '../spacemouse/index.js';
import { turner } from '../turn.js';
import { buildBoard, FINISHES, MASKS } from './board3d.js';
import { compileBoard } from './compile.js';
import { modelPlaces, modelReader, modelShapes } from './models.js';
import { describe, plural, toggle } from './parts.js';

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

export function solidPane(host, { board, icons, models = {}, signal }) {
    const side = el('aside', 'cad-browser cad-board-side');
    side.setAttribute('aria-label', 'The board in 3D');
    const panels = el('div', 'cad-panels');
    const info = el('div', 'cad-dialog');
    info.setAttribute('role', 'dialog');
    info.setAttribute('aria-label', 'Selected');
    info.hidden = true;
    panels.append(info);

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
    // What the mouse turns and a SpaceMouse moves.
    const view = {
        camera, target: controls.target, up: camera.up.clone(), element: host,
        bounds: () => whole,
        under(ray) {
            caster.ray.copy(ray);
            return caster.intersectObject(built.group, true)[0]?.point || null;
        },
        begin() { moved = true; turning.stop(); },
        redraw: render,
        fit() { moved = false; see('angle'); },
    };
    // It comes to rest about as panning does, by its damping.
    const turning = turner(view, { glide: 80 });
    turning.listen(renderer.domElement, controls, signal);
    spaceMouse(view, signal);

    let from = 'angle';
    // Far enough back for the whole board, clear of the list at the side.
    function see(where) {
        from = where;
        turning.stop();
        camera.up.copy(view.up);
        const { width, height } = built.bounds.maxX ? { width: built.bounds.maxX * 2, height: built.bounds.maxY * 2 } : { width: size, height: size };
        const half = Math.tan((camera.fov * Math.PI) / 360);
        const away = Math.max(height / 2 / half, width / 2 / half / camera.aspect) * 1.2;
        const at = { top: [0, -0.0001, away], bottom: [0, -0.0001, -away], angle: [0, -away * 0.72, away * 0.72] }[where];
        camera.position.set(...at);
        controls.target.set(0, 0, 0);
        controls.update();
        render();
    }
    let moved = false;
    controls.addEventListener('start', () => { moved = true; });
    const observer = new ResizeObserver(() => {
        const { clientWidth, clientHeight } = host;
        if (!clientWidth || !clientHeight) return;
        renderer.setSize(clientWidth, clientHeight, false);
        // The board sits in the middle of what the list leaves.
        const left = side.offsetWidth < clientWidth * 0.45 ? side.offsetWidth + 8 : 0;
        camera.aspect = (clientWidth - left) / clientHeight;
        camera.setViewOffset(clientWidth - left, clientHeight, -left, 0, clientWidth, clientHeight);
        camera.updateProjectionMatrix();
        if (moved) render(); else see(from);
    });
    observer.observe(host);

    let down = null;
    renderer.domElement.addEventListener('pointerdown', (event) => { down = [event.clientX, event.clientY]; }, { signal });
    renderer.domElement.addEventListener('pointerup', (event) => {
        if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 4) return;
        const box = renderer.domElement.getBoundingClientRect();
        const { fullWidth, fullHeight, offsetX } = camera.view;
        const x = ((event.clientX - box.left) / box.width) * camera.view.width + offsetX;
        caster.setFromCamera(new THREE.Vector2((x / fullWidth) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * (camera.view.height / fullHeight) * 2), camera);
        const hit = built.parts.visible ? caster.intersectObjects(built.pickable, false)[0] : null;
        info.hidden = !hit;
        if (!hit) return;
        const { part: index, model } = hit.object.userData;
        const part = board.parts[index];
        const nameOf = (path) => path.split(/[\\/]/).pop();
        describe(info, {
            title: part.ref,
            detail: part.value,
            facts: [['Value', part.value], ['Footprint', part.footprint], ['3D model', model && nameOf(model)]],
            note: model ? null : `${part.models?.length ? `${reading ? 'Its 3D model is still to come' : "Its 3D model couldn't be shown"} (${nameOf(part.models[0].path)}). This is a box` : 'A box'} from the part's outline, with a guess at how tall it is.`,
        }, () => { info.hidden = true; });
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
    const tools = [
        plain('Top', 'From above', () => see('top')),
        plain('Bottom', 'From below', () => see('bottom')),
        decorate(plain('Fit', 'The whole board, at an angle', view.fit), icons.tools.fit),
    ];
    if (built.pickable.length || reading) {
        const parts = toggle('Parts', 'Show or hide the parts', (on) => { parts.set(on); built.parts.visible = on; info.hidden = true; render(); });
        parts.set(true);
        tools.unshift(parts.node);
    }

    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame);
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
        measure() {},
        escape() {
            if (info.hidden) return false;
            info.hidden = true;
            return true;
        },
    };
}
