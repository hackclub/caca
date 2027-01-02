import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { measure } from '@arcaege/unc';
import { browserEdge } from './browser-edge.js';
import { centreOf } from './centre.js';
import { choices } from './choices.js';
import { componentSwitch, startsHidden, startsOff } from './components.js';
import { button, decorate, el, reicon, relabel, roomFor, showText } from './dom.js';
import { earlyView } from './early.js';
import { easer } from './ease.js';
import { foldable, onceStill } from './fold.js';
import { growing } from './grow.js';
import { bodyCount, exporter, FORMATS, saveFile, toExport } from './exports.js';
import { fadeEdges } from './fade.js';
import { gapCheck } from './gaps.js';
import { iconSet } from './icons.js';
import { TRIAD, cubeShape, drawSide, lettering, REACH, regionAt, SIDES } from './cube.js';
import { doing, isAsking, keyOf, movesBy, nameOf } from './keys.js';
import { light } from './light.js';
import { markup } from './markup.js';
import { moves } from './moves.js';
import { bodyObject, centreOfMass, drawInOrder, letGo, massOf, planeObject, planeQuad, sketchObject } from './objects.js';
import { comeNearer, dotMaterials, litUp } from './lit.js';
import { outlines } from './outlines.js';
import { piecesNear } from './picking.js';
import { pointing, remembered } from './pointing.js';
import { FUSION } from './programs.js';
import { progressLine } from './progress-line.js';
import { rounding } from './round.js';
import { bend, boxCorners, framing, poseOf, setPose, slowerFor } from './framing.js';
import { settle as settleUp } from './spacemouse/view.js';
import { cutFace } from './section.js';
import { shading } from './shade.js';
import { shortcuts } from './shortcuts.js';
import { spaceMouse } from './spacemouse/index.js';
import { speedMenu } from './speed.js';
import { partAt, surfacesOn } from './surfaces.js';
import { byNumber, describeCurve, grouped, lengthText, plain, vector } from './text.js';
import { onScreen, themeOf } from './theme.js';
import { treeEntries } from './tree.js';
import { morph, paced, holdOut, SWITCH, tip } from './icon-motion.js';
import { outlineOf, sweeping } from './sweep.js';
import { stepOf, turner, TURNING } from './turn.js';
import { steps, shownStep } from './steps.js';
import { standing, upLabel, waysUp } from './up.js';

// The viewer for one design: the parts list floating over the canvas with a
// switch on every body, sketch and folder, a move gizmo on whatever is
// selected, and the history as a bar of icons along the bottom. Clicking a
// step shows its parameters and settings, and a sketch also lights up in the
// canvas. Whatever is clicked in the canvas is measured.
//
// Reading files, joints and measurements is unc's work; this draws what it
// gives.

const mounted = new WeakSet();
const UP = new THREE.Vector3(0, 1, 0);
// The fastest the history plays with every step shown, and how long a screen
// shows a frame, in milliseconds.
const EVERY_STEP = 4;
const FRAME = 16;
// The most of a history that is passed over at once, so that a slow design
// still shows how it came about.
const LEAP = 1 / 20;

// Whether keys pressed there are for it. A slider has no use for letters.
const isTyping = (target) => (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && target.type !== 'range') || target.isContentEditable;

// Puts a viewer in `host`, an empty element. docs/using-the-viewer.md lists
// the options. Returns { destroy() }, which takes it down again.
export function mount(host, { open, app = FUSION, icons: given, fullPage = true, shortcutsButton, listKeys = null, starting = 'Downloading…', onSummary = () => {} }) {
    if (mounted.has(host)) return null;
    mounted.add(host);
    const icons = iconSet(given);
    // What Ctrl+Z takes back: parts moved, and things shown or hidden.
    const past = steps();
    const { entry, setLeaf, reveal } = treeEntries(icons, { switched: (...pressed) => wasSwitched(...pressed) });
    let wasSwitched = () => {};
    host.classList.add('cad-root');
    host.innerHTML = markup(app);
    // Everything to undo when the viewer goes: listeners on the document,
    // renderers (browsers allow only a few WebGL contexts), observers.
    const stop = new AbortController();
    const cleanups = [];
    let destroyed = false;
    const handle = {
        destroy() {
            if (destroyed) return;
            destroyed = true;
            stop.abort();
            cleanups.forEach((step) => step());
            document.documentElement.classList.remove('cad-locked');
            host.replaceChildren();
            mounted.delete(host);
        },
    };

    const frame = host.querySelector('.cad');
    const stage = host.querySelector('[data-cad-stage]');
    // Not there until there is a history to show.
    host.querySelector('[data-cad-timeline]').hidden = true;
    const statusLine = host.querySelector('[data-cad-status]');
    const dialog = host.querySelector('[data-cad-dialog]');
    const theme = themeOf(frame);
    const { colours, paint } = theme;
    const progress = progressLine(statusLine.querySelector('.cad-status-text'));
    const status = (text) => { statusLine.hidden = !text; progress.say(text); };
    const working = (text) => { statusLine.hidden = !text; progress.work(text); };
    // Escape closes what is open, innermost first; each layer adds itself.
    const escapes = [];

    // The full-page switch works before the design has loaded.
    const fullButton = decorate(host.querySelector('[data-cad-full]'), icons.tools.full, 'Shift+F');
    for (const [selector, icon] of [
        ['[data-cad-mode="translate"]', icons.tools.move],
        ['[data-cad-mode="rotate"]', icons.tools.rotate],
        ['[data-cad-isolate]', icons.tools.isolate],
        ['[data-cad-reset]', icons.tools.reset],
        ['[data-cad-fit]', icons.tools.fit],
        ['[data-cad-projection]', icons.tools.projection],
        ['[data-cad-up]', icons.tools.up],
        ['[aria-haspopup]:has(+ [data-cad-display-menu])', icons.tools.edges],
        ['[aria-haspopup]:has(+ [data-cad-export-menu])', icons.tools.export],
        ['[aria-haspopup]:has(+ [data-cad-inspect-menu])', icons.tools.inspect],
    ]) decorate(host.querySelector(selector), icon);
    fullButton.hidden = !fullPage;
    const setFull = (on) => {
        frame.classList.toggle('is-fullpage', on);
        document.documentElement.classList.toggle('cad-locked', on);
        relabel(fullButton, on ? 'Exit full page' : 'Full page');
        reicon(fullButton, on ? icons.tools.exit : icons.tools.full);
        fullButton.setAttribute('aria-pressed', String(on));
    };
    fullButton.addEventListener('click', () => setFull(!frame.classList.contains('is-fullpage')));
    // The keys work while the pointer is over the viewer, or while
    // keyboard focus is in it, so that none fires for a key typed elsewhere
    // on the page. Focus left behind by a click doesn't count (until Tab
    // moves it): after clicking Fit and moving away, S should still skip.
    let clicked = false;
    frame.addEventListener('pointerdown', () => { clicked = true; }, { signal: stop.signal });
    document.addEventListener('keydown', (event) => { if (event.key === 'Tab') clicked = false; }, { capture: true, signal: stop.signal });
    const viewerKeys = () => !fullPage || frame.matches(':hover') || frame.classList.contains('is-fullpage')
        || (!clicked && frame.contains(document.activeElement));
    // The design's own keys, once it is there, and what only the list of
    // shortcuts has: the timeline's keys, and the mouse.
    let designKeys = [];
    const others = { timeline: null, mouse: [] };
    const viewerGroup = {
        title: 'Viewer',
        keys: {
            ...(fullPage && { 'Shift+F': ['Full page', () => setFull(!frame.classList.contains('is-fullpage'))] }),
            Esc: [fullPage ? 'Close or let go, then leave full page' : 'Close or let go'],
            '?': ['Show or hide this list'],
        },
    };
    const help = shortcuts({ stage, tools: fullButton.parentElement, icon: icons.tools.keyboard, own: shortcutsButton, signal: stop.signal, groups: () => [...designKeys, others.timeline, viewerGroup, listKeys, ...others.mouse].filter(Boolean) });
    document.addEventListener('keydown', (event) => {
        if (isTyping(event.target)) return;
        if (isAsking(event)) {
            if (!help.on && !viewerKeys()) return;
            if (!event.repeat) help.toggle();
        } else {
            if (event.altKey || movesBy(event.target, event.key) || !viewerKeys()) return;
            const ctrl = event.metaKey || event.ctrlKey;
            const isArrow = event.key.startsWith('Arrow');
            if (event.repeat && !ctrl && !isArrow) return;
            const groups = [...designKeys, viewerGroup];
            // (Shift makes no difference to a letter that has nothing of its own with it.)
            const does = doing(groups, keyOf(event)) ?? (ctrl || isArrow ? null : doing(groups, event.key.toUpperCase()));
            // (One with nothing to do just then leaves the press to the page.)
            if (!does || does() === false) return;
        }
        // Taken before any keys of the page around the viewer.
        event.preventDefault();
        event.stopPropagation();
    }, { capture: true, signal: stop.signal });
    escapes.push(() => {
        if (!frame.classList.contains('is-fullpage')) return false;
        setFull(false);
        return true;
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || isTyping(event.target)) return;
        // (The list of shortcuts is over all the rest.)
        if (help.close()) { event.preventDefault(); event.stopPropagation(); return; }
        for (let k = escapes.length - 1; k >= 0; k--) {
            if (escapes[k]()) { event.preventDefault(); event.stopPropagation(); return; }
        }
    }, { capture: true, signal: stop.signal });

    cleanups.push(browserEdge(stage, stage.querySelector('.cad-browser')));
    for (const panel of stage.querySelectorAll('.cad-panels > .cad-dialog')) growing(panel, { signal: stop.signal });

    working(starting);
    // The parts of a big file that are ready are looked at meanwhile.
    const early = earlyView(stage, paint);
    cleanups.push(() => early.stop());
    let from = null;
    const options = {
        signal: stop.signal,
        onProgress: (event) => { if (!destroyed) { statusLine.hidden = false; progress.follow(event); } },
        onBodies: (bodies, about) => { if (!destroyed) early.add(bodies, about); },
    };
    open(options)
        .then(async (design) => {
            // With no body to show, any that were hidden are all there is.
            if (design.loadHidden && design.components?.length && !design.components.some((c) => c.bodies.length)) {
                working('Working out the hidden bodies…');
                await design.loadHidden().catch(() => { /* their names are still listed */ });
            }
            if (destroyed) design.dispose?.(); else show(design);
        })
        .catch((error) => {
            if (destroyed) return;
            early.stop();
            status(`Couldn't preview this file: ${error.message}.`);
            onSummary('Preview failed');
        });

    function show(design) {
        from = early.stop();
        // Whatever the reader keeps running for the design (a mesher for
        // rolling the timeline back) stops with the viewer.
        if (design.dispose) cleanups.push(() => design.dispose());
        if (design.picture) {
            pictureUrl = URL.createObjectURL(new Blob([design.picture], { type: 'image/png' }));
            cleanups.push(() => URL.revokeObjectURL(pictureUrl));
        }
        const components = design.components || [];
        // Hidden bodies the file has no preview of, and (FreeCAD) hidden ones
        // that are drawn but start switched off.
        // When every drawn body was saved hidden they are all shown (see
        // scene), so none of them counts as hidden.
        const allHidden = components.some((c) => c.bodies.length) && components.every((c) => c.bodies.every((b) => b.hidden));
        let sketchCount = components.reduce((total, c) => total + c.sketches.length, 0);
        // Sketches that come with a timeline loaded later (Onshape's) are
        // counted once they arrive, even where the app's own aren't.
        let lateSketches = 0;
        // A program can name its own parts and leave out sketches it doesn't draw.
        const [one, many] = app.bodyWords || ['body', 'bodies'];
        const summarize = (added = 0) => {
            lateSketches += added;
            sketchCount += added;
            // (Hidden bodies can join their components later.)
            const count = (wanted) => components.reduce((total, c) => total + c.bodies.filter(wanted).length, 0) + design.hiddenBodies.length;
            const bodyCount = count(() => true);
            const hiddenCount = count((b) => b.hidden && !allHidden);
            onSummary([
            bodyCount || !sketchCount ? `${bodyCount} ${bodyCount === 1 ? one : many}` : null,
            hiddenCount ? `${hiddenCount} hidden` : null,
            // Zero sketches or an empty history is no news, so it isn't said.
            ((app.noSketches || design.sketchFolder) && !lateSketches) || !sketchCount ? null : `${sketchCount} sketch${sketchCount === 1 ? '' : 'es'}`,
            // A timeline the app loads on request isn't counted until then.
            design.timeline?.length ? app.history(design.timeline.length) : null,
            // (Onshape's root holds no parts of its own, so it isn't counted.)
            components.length > 1 ? (app.componentWord ? `${components.length - 1} ${app.componentWord}` : `${components.length} components`) : null,
            design.references.length ? `${design.references.length} referenced designs` : null,
            // What a reader sums up itself (G-code's layers, a sliced print's time).
            design.summary || null,
            ].filter(Boolean).join(' · '));
        };
        summarize();

        const viewer = components.some((c) => c.bodies.length || c.sketches.some((s) => s.lines))
            ? scene(design, components, design.unit, summarize)
            : null;
        if (!viewer) {
            status(design.note || (design.components
                ? 'Nothing to draw: no bodies or sketches.'
                : 'Nothing to draw: no display data saved.'));
            // The program's own picture of it, when the file has one.
            if (pictureUrl) {
                const image = el('img', 'cad-picture is-stage');
                image.src = pictureUrl;
                image.alt = 'The picture saved with the design';
                statusLine.prepend(image);
            }
        }
        if (design.timeline) {
            timeline(design.timeline, viewer, design);
        } else {
            timelineOnRequest(design, viewer, summarize);
        }
    }

    function scene(design, components, unit, counted) {
        status('');
        const three = new THREE.Scene();
        // Orthographic by default, as CAD programs usually are; the
        // toolbar swaps to perspective. The frustum's half height sets the
        // orthographic view's size, and `zoom` scales it as the wheel turns.
        const perspective = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
        const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
        let camera = orthographic;
        // What it is drawn with on the way from the one to the other, and how much perspective
        // that has, from 0 to 1. All the rest goes by `camera`, which is the next one at once.
        const lens = new THREE.PerspectiveCamera();
        let bent = null;
        const halfFov = THREE.MathUtils.degToRad(perspective.fov) / 2;
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        cleanups.push(() => { lights.dispose(); shade.dispose(); filling.dispose(); renderer.dispose(); renderer.forceContextLoss(); });
        renderer.setClearColor(0x000000, 0);
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        stage.prepend(renderer.domElement);
        const lights = light(three, renderer);
        const filling = cutFace(three, paint);
        const shade = shading(renderer);
        // The middle and size of what was last framed, which light goes by.
        const framed = new THREE.Sphere(new THREE.Vector3(), 1);
        three.add(perspective, orthographic);

        const controls = new OrbitControls(camera, renderer.domElement);
        // How much of the design the view is high, at the point it turns about.
        const viewHeight = () => (camera.isOrthographicCamera
            ? (camera.top - camera.bottom) / camera.zoom : 2 * Math.tan(halfFov) * camera.position.distanceTo(controls.target));
        // The grid and the view cube follow the camera on every frame.
        const beforeRender = [];
        // Whether corners are darkened: not where bodies are seen through.
        let shaded = () => true;
        const afterRender = [];
        // While the view is worked out that it will ease to, nothing is drawn.
        let muted = false;
        const render = () => {
            if (muted) return;
            beforeRender.forEach((step) => step());
            lights.aim(camera, framed.center, framed.radius);
            const eye = bent === null ? camera : bend(lens, camera, controls.target, { half: viewHeight() / 2, slope: Math.tan(halfFov) * Math.max(bent, 0.01), aspect: perspective.aspect });
            renderer.render(three, eye);
            if (shaded()) shade.draw(three, eye, Math.min(framed.radius * 0.09, viewHeight() * 0.06), cut.plane);
            afterRender.forEach((step) => step());
        };
        controls.addEventListener('change', render);
        // A view that frames something by itself eases there, until someone
        // moves it.
        const easing = easer();
        const stillness = matchMedia('(prefers-reduced-motion: reduce)');
        cleanups.push(easing.stop);
        controls.addEventListener('start', easing.stop);
        // What the mouse turns and a SpaceMouse moves.
        const probe = new THREE.Raycaster();
        const view = {
            up: UP, target: controls.target, element: stage,
            get camera() { return camera; },
            bounds: () => framed,
            // Only worth finding when what is seen isn't the whole design.
            under(ray) {
                if (viewHeight() > framed.radius * 2) return null;
                probe.ray.copy(ray);
                return probe.intersectObjects(meshes, false).find(kept)?.point || null;
            },
            centre: (at) => centreOf({ camera, box: boxOfShown, hit: (ray) => {
                probe.ray.copy(ray);
                const hit = probe.intersectObjects(meshes, false).find(kept);
                // The inside of a body, seen through a section: the cut's own
                // face is in front of it.
                return hit && isInside(hit, ray) ? ray.intersectPlane(cut.plane, new THREE.Vector3()) || hit.point : hit?.point;
            } }, at),
            // What keeps a view as it was framed goes on doing so.
            turned(change) {
                const key = viewKey();
                const framings = [[explode, 'view'], [framedPicked, 'key']].filter(([one, name]) => one?.[name] === key);
                change();
                for (const [one, name] of framings) one[name] = viewKey();
            },
            begin() { turning.stop(); easing.stop(); },
            redraw: () => render(),
            fit: () => fitShown(),
        };
        const turning = turner(view);
        turning.listen(renderer.domElement, controls, stop.signal);

        const model = new THREE.Group();
        three.add(model);
        // The sketch the timeline is on, drawn over everything.
        const picked = new THREE.Group();
        model.add(picked);
        const sketchesByName = new Map();
        // The construction planes and sketches a section can be cut along,
        // as { name, kind, object, group } (its component), and word to the
        // section's panel of new ones.
        const cutBases = [];
        let cutBasesChanged = () => {};
        const meshes = [];
        // Every drawn body and its object, for rolling the timeline back.
        const everyBody = [];
        // Those drawn in their place while it is rolled back, and to which step.
        let earlier = [];
        let rolledStep = null;
        // (One drawn for a step has no row to be chosen by.)
        const whatIsSelected = () => { const several = chosen?.objects() || []; return several.length ? several : [selected].filter(Boolean); };
        const canExport = Boolean(design.export && design.components?.some((component) => component.bodies.length || component.hidden?.length));
        const exports = canExport ? exporter({ design, stage, step: () => rolledStep, escapes, signal: stop.signal, bodies() {
            const listed = ({ component, body, object }) => ({ component, body, shown: isShown(object), rolled: rolledBodies.has(object) });
            const picked = whatIsSelected().map((object) => {
                const one = [...everyBody, ...earlier].find((each) => each.object === object);
                if (one) return one;
                // A component, and those inside it.
                const own = componentGroups.indexOf(object);
                const inside = (index) => index === own || (design.components[index].parent > 0 && inside(design.components[index].parent));
                return { components: new Set(design.components.map((_, index) => index).filter(inside)) };
            });
            return toExport(picked, everyBody.map(listed), earlier.map(listed));
        } }) : null;
        // What a click can land on: shown, not cut away by a section, and
        // inside what is isolated. The section and isolate code below set
        // the last two.
        const cut = { plane: null };
        let isolated = null;
        // Whether something is in a body or component, or in one that is in it.
        // (Components are drawn side by side, so which is in which comes from
        // the design. The first is the design itself.)
        const holders = new Map();
        const holderOf = (group) => {
            if (!holders.has(group)) holders.set(group, componentGroups[design.components[componentGroups.indexOf(group)]?.parent || 0]);
            return holders.get(group);
        };
        const isIn = (object, holder) => {
            for (let o = object; o; o = o.parent) {
                if (o === holder) return true;
                if (o.parent !== model) continue;
                for (let up = holderOf(o); up && up !== componentGroups[0]; up = holderOf(up)) if (up === holder) return true;
                return false;
            }
            return false;
        };
        // (The gap check shows what is picked for it alone, as isolating would.)
        let gaps = null;
        const alone = () => Boolean(isolated || gaps?.alone);
        const within = (object) => (!isolated || isIn(object, isolated)) && (!gaps?.alone || gaps.alone.some((part) => isIn(object, part)));
        const keptPoint = (point) => !cut.plane || cut.plane.distanceToPoint(point) >= -1e-6;
        const kept = (hit) => isShown(hit.object) && within(hit.object) && keptPoint(hit.point);

        // ---- moving things: a gizmo on the selected body or component ----
        const gizmo = new TransformControls(camera, renderer.domElement);
        gizmo.setSize(0.8);
        three.add(gizmo);
        const rows = new Map();
        // What each of those rows shows and hides, and several chosen together.
        const showing = new Map();
        let chosen = null;
        const moved = moves({ offset: (object) => explodedOffset(object), past, placed: () => replaced() });
        const tools = host.querySelector('[data-cad-tools]');
        const modeButtons = [...tools.querySelectorAll('[data-cad-mode]')];
        const resetButton = tools.querySelector('[data-cad-reset]');
        let selected = null;
        let onGizmo = false;
        // The gizmo sits on a pivot at the selection's centre of mass, lined
        // up with the design's axes, and the selection follows the pivot.
        const pivot = new THREE.Object3D();
        three.add(pivot);
        gizmo.setSpace('local');
        const pivotStart = new THREE.Matrix4();
        const selectedStart = new THREE.Matrix4();

        // ---- assemblies: a part moves only as its joints allow ----
        // design.joints (from the Onshape reader, for one) lists joints
        // between components: a type, the two components' indexes (null for
        // the ground) and the joint's frame in the design's coordinates.
        // design.mechanism() works out which components move as one cluster
        // and what each cluster's joints allow, and solves a drag so every
        // joint still holds. What is here ties its clusters to the groups in
        // the scene. The gizmo shows the motions of the joint that reaches
        // the cluster first from the grounded ones.
        const componentGroups = [];
        let mechanism = null;
        function buildMechanism() {
            if (!componentGroups.length) return null;
            model.updateMatrixWorld(true);
            const toModel = model.matrixWorld.clone().invert();
            const start = new Map(componentGroups.map((g) => [g, toModel.clone().multiply(g.matrixWorld)]));
            const boxOf = (groups) => groups.reduce((box, group) => box.expandByObject(group), new THREE.Box3());
            const whole = boxOf(componentGroups);
            const joints = design.mechanism({
                centre(indexes) {
                    const box = boxOf(indexes.map((k) => componentGroups[k]));
                    return box.isEmpty() ? [0, 0, 0] : box.getCenter(new THREE.Vector3()).applyMatrix4(toModel).toArray();
                },
                size: (whole.isEmpty() ? 1 : whole.getSize(new THREE.Vector3()).length() * toModel.getMaxScaleOnAxis()) || 1,
            });
            if (!joints) return null;
            const groupsOf = (cluster) => cluster.components.map((k) => componentGroups[k]);
            // Where a group is now, against where it started (design space).
            // The model's own turn now, which the up-axis switch changes
            // after this was built.
            const moved = (group) => model.matrixWorld.clone().invert().multiply(group.matrixWorld).multiply(start.get(group).clone().invert());
            // Not in exploded view, where the parts aren't where their joints
            // have them.
            const solves = (cluster) => !explode.on && joints.solves(cluster);
            const poses = () => joints.clusters.map((cluster) => moved(groupsOf(cluster)[0]).elements.slice());
            return {
                // Every cluster's pose now, against where it was drawn.
                poses,
                // For a drag the solver doesn't follow: the move, in world
                // space, that brings the cluster back within its joint's
                // limits, or null. Not in exploded view, nor with a unc too
                // old to know limits.
                limit(cluster) {
                    if (explode.on || !joints.limit) return null;
                    model.updateMatrixWorld(true);
                    const back = joints.limit(poses(), cluster.index);
                    return back ? model.matrixWorld.clone().multiply(new THREE.Matrix4().fromArray(back)).multiply(model.matrixWorld.clone().invert()) : null;
                },
                // Puts every cluster where `poses` says.
                place(poses) {
                    model.updateMatrixWorld(true);
                    const pose = new THREE.Matrix4();
                    joints.clusters.forEach((cluster, k) => {
                        pose.fromArray(poses[k]);
                        for (const group of groupsOf(cluster)) {
                            const world = model.matrixWorld.clone().multiply(pose).multiply(start.get(group));
                            world.premultiply(group.parent.matrixWorld.clone().invert());
                            world.decompose(group.position, group.quaternion, group.scale);
                            group.updateMatrixWorld(true);
                        }
                    });
                },
                drag: joints.drag,
                reset: joints.reset,
                index: (cluster) => cluster.index,
                every: () => joints.clusters.flatMap(groupsOf),
                toDesign: () => model.matrixWorld.clone().invert(),
                clusterOf(object) {
                    for (let o = object; o; o = o.parent) {
                        const k = componentGroups.indexOf(o);
                        if (k > 0) return joints.clusterOf(k);
                    }
                    return null;
                },
                // Everything that moves with the cluster: its groups and those
                // of every cluster hanging off it.
                movers: (cluster) => joints.movers(cluster).map((k) => componentGroups[k]),
                solves,
                // The motion the cluster's joint allows, with the joint's
                // frame where it is now, in world space; null for no joint.
                motion(cluster) {
                    const motion = joints.motion(cluster, { solved: solves(cluster) });
                    if (!motion?.frame) return motion;
                    // The joint's frame goes with the cluster itself, so it is
                    // right wherever the drag left the clusters around it.
                    model.updateMatrixWorld(true);
                    const placedFrame = moved(groupsOf(cluster)[0]).multiply(new THREE.Matrix4().fromArray(motion.frame));
                    return { ...motion, frame: model.matrixWorld.clone().multiply(placedFrame) };
                },
            };
        }
        let movers = [];
        let explodedOffset = () => null;
        const moverStarts = new Map();
        let motion = null;
        // The gizmo shows only the handles the joint allows.
        function fitGizmo() {
            const mode = gizmo.getMode();
            const allowed = motion && motion.frame ? (mode === 'rotate' ? motion.turn : motion.move) : [1, 1, 1];
            const locked = motion?.locked;
            gizmo.showX = !locked && Boolean(allowed[0]);
            gizmo.showY = !locked && Boolean(allowed[1]);
            gizmo.showZ = !locked && Boolean(allowed[2]);
            modeButtons.forEach((b) => {
                const own = motion && motion.frame ? (b.dataset.cadMode === 'rotate' ? motion.turn : motion.move) : [1, 1, 1];
                b.hidden = !selected || locked || !own.some(Boolean);
            });
            if (motion && motion.frame && !allowed.some(Boolean)) {
                const other = mode === 'rotate' ? 'translate' : 'rotate';
                const otherAllowed = other === 'rotate' ? motion.turn : motion.move;
                if (otherAllowed.some(Boolean)) {
                    gizmo.setMode(other);
                    modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cadMode === other)));
                    fitGizmo();
                }
            }
        }
        function placePivot() {
            pivot.position.copy(centreOfMass(selected));
            model.getWorldQuaternion(pivot.quaternion);
            if (motion?.frame) {
                // At the joint, lined up with it.
                motion.frame.decompose(pivot.position, pivot.quaternion, new THREE.Vector3());
            }
            pivot.updateMatrixWorld();
        }

        const isShown = (object) => {
            for (let o = object; o; o = o.parent) if (!o.visible) return false;
            return true;
        };
        // The row that stands for what is selected. A body drawn as it was at an
        // earlier step has none, so it goes by the one it ends up as, or else by
        // its component's.
        const rowOf = (object) => {
            const then = rows.has(object) ? null : earlier.find((one) => one.object === object);
            const now = then?.body.of && everyBody.find(({ body }) => body === then.body.of)?.object;
            return rows.get(now || object) || (then && rows.get(componentGroups[then.component])) || null;
        };
        let lit = null;
        function select(object) {
            // One picked in the browser is for the gap check while that is on.
            if (object && gaps?.on) { gaps.take([object]); return; }
            chosen?.clear();
            lit?.classList.remove('is-selected');
            lit = null;
            if (mechanism === null && design.joints?.length) mechanism = buildMechanism() || false;
            // In an assembly with joints, a part is picked up with its cluster
            // (what is fastened to it) and moves as the cluster's joint allows.
            const cluster = object && mechanism ? mechanism.clusterOf(object) : null;
            selected = object && isShown(object) ? object : null;
            motion = cluster && selected ? mechanism.motion(cluster) : null;
            movers = cluster && selected ? mechanism.movers(cluster) : selected ? [selected] : [];
            if (selected) {
                placePivot();
                if (motion?.locked) gizmo.detach();
                else gizmo.attach(pivot);
                lit = rowOf(selected);
                lit?.classList.add('is-selected');
            } else {
                gizmo.detach();
            }
            modeButtons.forEach((b) => { b.hidden = !selected; });
            fitGizmo();
            showMotion();
            render();
        }
        // A line under the toolbar saying why a part can't move as dragged.
        const motionNote = el('p', 'cad-motion');
        motionNote.hidden = true;
        stage.append(motionNote);
        // Only for a part that can't move, or whose joint isn't followed.
        function showMotion() {
            if (!motion || !selected || (!motion.locked && !motion.free)) { motionNote.hidden = true; return; }
            const name = motion.name ? ` (${motion.name})` : '';
            motionNote.textContent = motion.locked
                ? `${motion.label === 'Grounded' ? 'Grounded' : `Held by its joints${name}`}: it can't move here.`
                : `Joint${name} not supported here, so it moves freely.`;
            motionNote.hidden = false;
        }
        const changed = () => {
            if (selected && !isShown(selected)) select(null);
            gaps?.check(isShown);
            render();
        };
        gizmo.addEventListener('change', render);
        gizmo.addEventListener('dragging-changed', (event) => { controls.enabled = !event.value; });
        // A drag the solver follows: where the clusters were, the point
        // grabbed (where the gizmo is) in the dragged cluster's own drawn
        // coordinates, and the cluster's pose when the drag began.
        let solving = null;
        // Whether a drag the solver didn't follow was stopped at a limit, so
        // the gizmo goes back onto the part when it ends.
        let held = false;
        gizmo.addEventListener('mouseDown', () => {
            onGizmo = true;
            if (picks.length) setPicks([]);
            resetButton.hidden = false;
            moved.begin();
            pivot.updateMatrixWorld();
            pivotStart.copy(pivot.matrixWorld).invert();
            moverStarts.clear();
            solving = null;
            const cluster = selected && mechanism ? mechanism.clusterOf(selected) : null;
            if (cluster && mechanism.solves(cluster)) {
                const poses = mechanism.poses();
                const k = mechanism.index(cluster);
                const toDesign = mechanism.toDesign();
                const grabbed = new THREE.Vector3().setFromMatrixPosition(pivot.matrixWorld).applyMatrix4(toDesign);
                const pose = new THREE.Matrix4().fromArray(poses[k]);
                solving = { k, poses, pose, local: grabbed.clone().applyMatrix4(pose.clone().invert()).toArray(), grabbed };
                for (const object of mechanism.every()) moved.touch(object);
                selectedStart.copy(selected.matrixWorld);
                return;
            }
            for (const object of movers) {
                moved.touch(object);
                object.updateMatrixWorld();
                moverStarts.set(object, object.matrixWorld.clone());
            }
            selectedStart.copy(selected.matrixWorld);
        });
        gizmo.addEventListener('objectChange', () => {
            pivot.updateMatrixWorld();
            const delta = pivot.matrixWorld.clone().multiply(pivotStart);
            if (solving) {
                // The drag in the design's coordinates, and where it asks the
                // grabbed point (and, turning, the cluster) to go.
                const toDesign = mechanism.toDesign();
                const change = toDesign.clone().multiply(delta).multiply(model.matrixWorld);
                const point = solving.grabbed.clone().applyMatrix4(change).toArray();
                const turn = gizmo.getMode() === 'rotate' ? change.clone().multiply(solving.pose).setPosition(0, 0, 0).elements.slice() : null;
                solving.poses = mechanism.drag(solving.poses, solving.k, { local: solving.local, point, turn });
                mechanism.place(solving.poses);
                return;
            }
            for (const object of movers) {
                const matrix = delta.clone().multiply(moverStarts.get(object))
                    .premultiply(object.parent.matrixWorld.clone().invert());
                matrix.decompose(object.position, object.quaternion, object.scale);
            }
            // Past the joint's limits: back to them, with what hangs off it.
            const cluster = selected && mechanism ? mechanism.clusterOf(selected) : null;
            const back = cluster && motion && !motion.locked && motion.limits ? mechanism.limit(cluster) : null;
            if (back) {
                for (const object of movers) object.updateMatrixWorld(true);
                for (const object of movers) {
                    const matrix = back.clone().multiply(object.matrixWorld)
                        .premultiply(object.parent.matrixWorld.clone().invert());
                    matrix.decompose(object.position, object.quaternion, object.scale);
                }
                held = true;
            }
        });
        modeButtons.forEach((b) => b.addEventListener('click', () => {
            gizmo.setMode(b.dataset.cadMode);
            modeButtons.forEach((other) => other.setAttribute('aria-pressed', String(other === b)));
            fitGizmo();
        }));
        // After a drag the solver followed, the gizmo goes back onto the
        // joint (or the part's middle), wherever the drag left it.
        gizmo.addEventListener('mouseUp', () => {
            moved.end();
            resetButton.hidden = !moved.any;
            if (held) {
                held = false;
                if (selected) placePivot();
                render();
            }
            if (!solving) return;
            solving = null;
            const cluster = selected && mechanism ? mechanism.clusterOf(selected) : null;
            if (cluster) motion = mechanism.motion(cluster);
            if (selected) placePivot();
            fitGizmo();
            render();
        });
        // The parts were put somewhere else than by a drag.
        function replaced() {
            resetButton.hidden = !moved.any;
            if (mechanism && !moved.any) mechanism.reset();
            const cluster = selected && mechanism ? mechanism.clusterOf(selected) : null;
            if (cluster) motion = mechanism.motion(cluster);
            if (selected) placePivot();
            fitGizmo();
            if (picks.length) setPicks([]);
            gaps?.again();
            render();
        }
        resetButton.addEventListener('click', () => {
            moved.reset();
            replaced();
        });
        escapes.push(() => {
            if (!selected) return false;
            select(null);
            return true;
        });

        // A click (not a drag) on the canvas selects what's under it, which
        // lights up before.
        const raycaster = new THREE.Raycaster();
        // The second half of a double click that picked a section's plane.
        let ignoreClicks = 0;
        // Has the line of sight go through the pointer, and gives the canvas's
        // place on the page.
        function sightAt(event) {
            const rect = renderer.domElement.getBoundingClientRect();
            raycaster.setFromCamera(new THREE.Vector2(
                ((event.clientX - rect.left) / rect.width) * 2 - 1,
                -((event.clientY - rect.top) / rect.height) * 2 + 1,
            ), camera);
            return rect;
        }
        // What a click there does, and what lights up as the pointer is there:
        // { lit, act(event) }, or null where it does nothing. (Where it only
        // lets go of what is selected, nothing lights up.)
        function aim(event) {
            if (event.timeStamp < ignoreClicks) return null;
            const rect = sightAt(event);
            if (section.picking) return cutAt(rect);
            if (gaps.on) {
                const object = raycaster.intersectObjects(meshes, false).find(kept)?.object.parent;
                return {
                    lit: object ? partOf(object) : null,
                    // (The second half of a double click doesn't take it back.)
                    act({ detail }) { if (detail < 2) gaps.take(object ? [object] : []); },
                };
            }
            const pick = measureAt(event, rect);
            // Clicking what is already picked (as a double click does)
            // keeps it, rather than measuring it against itself.
            if (pick && picks.length === 1 && pick.key === picks[0].key) return null;
            return { lit: pick, act() {
                if (pick) {
                    viewLast = true;
                    setPicks(picks.length === 1 ? [picks[0], pick] : [pick]);
                } else {
                    setPicks([]);
                    select(null);
                }
            } };
        }
        // A body or component, to light up: what is shown of it, or where it is
        // if none of it is.
        const samePart = remembered();
        function partOf(object) {
            const own = componentGroups.includes(object) ? meshes.filter((mesh) => isIn(mesh, object)) : object.children.filter((one) => one.isMesh);
            const there = own.filter((mesh) => isShown(mesh) && within(mesh));
            const all = there.length ? there : own;
            return samePart([there.length, ...all.flatMap((mesh) => [mesh, mesh.geometry.attributes.position, ...mesh.matrixWorld.elements])], () => ({ meshes: all, hidden: !there.length }));
        }
        const glow = litUp(three, paint);
        // What is measured.
        const measured = litUp(three, paint, { picked: true });
        // What is selected where that is several, and what a box would select (see sweep.js).
        const several = litUp(three, paint, { picked: true });
        const sameSeveral = remembered();
        let swept = null;
        let severalNow = null;
        function hold() {
            const objects = new Set(swept || chosen?.several());
            // (As isIn has it, for many at once.)
            const isOne = (object) => {
                for (let o = object; o; o = o.parent !== model ? o.parent : o !== componentGroups[0] && holderOf(o)) if (objects.has(o)) return true;
                return false;
            };
            const all = objects.size ? meshes.filter((mesh) => isOne(mesh) && isShown(mesh) && within(mesh)) : [];
            const now = all.length ? sameSeveral(all.flatMap((mesh) => [mesh, mesh.geometry.attributes.position, ...mesh.matrixWorld.elements]), () => ({ meshes: all, hidden: false })) : null;
            if (now === severalNow) return;
            severalNow = now;
            several.show(now, toModel, gaps.on);
        }
        cleanups.push(() => { glow.dispose(); measured.dispose(); several.dispose(); });
        let lighting = false;
        const pointer = pointing({
            element: renderer.domElement, aim, signal: stop.signal,
            light(lit, drawing) {
                model.updateMatrixWorld(true);
                glow.show(lit, toModel, gaps.on);
                if (drawing) return;
                lighting = true;
                render();
                lighting = false;
            },
            // (Its arrows light up by themselves.)
            busy: () => Boolean(gizmo.object && (gizmo.dragging || gizmo.axis)),
            taken() {
                const had = onGizmo;
                onGizmo = false;
                return had;
            },
        });
        // How the design was last seen, to tell when that changes.
        let sight = [];
        beforeRender.push(() => {
            glow.place(renderer, model, cut.plane);
            measured.place(renderer, model, cut.plane);
            hold();
            several.place(renderer, model, cut.plane);
            if (lighting) return;
            camera.updateMatrixWorld();
            const now = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, ...model.matrixWorld.elements];
            const turned = now.some((value, k) => value !== sight[k]);
            sight = now;
            pointer.drawing(turned);
        });
        // A double click picks up the body under the pointer to move it.
        renderer.domElement.addEventListener('dblclick', (event) => {
            if (section.picking || gaps.on || event.timeStamp < ignoreClicks) return;
            sightAt(event);
            const hit = raycaster.intersectObjects(meshes, false).find(kept);
            if (!hit) return;
            setPicks([]);
            select(hit.object.parent);
            if (lit) reveal(lit);
        });
        // A drag with Shift selects bodies with a box.
        let seen = { from: '', all: new Map() };
        function rowsIn(area, touching) {
            camera.updateMatrixWorld();
            model.updateMatrixWorld(true);
            const size = { width: stage.clientWidth, height: stage.clientHeight };
            // (Kept for as long as the view stays as it is.)
            const from = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, size.width, size.height].join();
            if (seen.from !== from) seen = { from, all: new Map() };
            const isIt = (mesh) => {
                if (!seen.all.has(mesh)) seen.all.set(mesh, outlineOf(mesh, camera, size, cut.plane));
                return seen.all.get(mesh)(area, touching);
            };
            // A row may stand for several that are drawn.
            const parts = new Map();
            for (const { object } of [...everyBody, ...earlier]) {
                const row = isShown(object) && within(object) && rowOf(object);
                if (row) parts.set(row, [...(parts.get(row) || []), ...object.children.filter((one) => one.isMesh && isShown(one))]);
            }
            return [...parts].filter(([, all]) => all.length && (touching ? all.some(isIt) : all.every(isIt))).map(([row]) => row);
        }
        sweeping({
            element: renderer.domElement, holder: stage, signal: stop.signal,
            able: () => !section.picking && !gizmo.dragging && !(gizmo.object && gizmo.axis),
            // (OrbitControls would move the view.)
            started(is) { controls.mouseButtons.LEFT = is ? null : THREE.MOUSE.ROTATE; },
            over(area, touching) {
                const rows = new Set(rowsIn(area, touching));
                swept = [...everyBody, ...earlier].map(({ object }) => object).filter((object) => rows.has(rowOf(object)));
                render();
            },
            done(area, touching) {
                swept = null;
                if (area) {
                    viewLast = false;
                    setPicks([]);
                    chosen.take(rowsIn(area, touching));
                }
                seen = { from: '', all: new Map() };
                render();
            },
        });
        // One picked while the browser was folded up is shown once it is open.
        foldable(host.querySelector('.cad-browser details')).addEventListener('toggle', ({ target }) => {
            onceStill(target, () => { if (target.open && lit) reveal(lit); });
        }, { signal: stop.signal });

        // ---- measuring ----
        // Whatever is clicked is measured straight away, and a
        // second click measures between the two.
        const panel = host.querySelector('[data-cad-measure-panel]');
        const marks = new THREE.Group();
        model.add(marks);
        let picks = [];
        // Whether the view was clicked after the browser was, for V.
        let viewLast = false;
        const isFlat = (pick) => Boolean(pick?.triangles && pick.normal && (!pick.surface || pick.surface.kind === 'plane'));

        const toModel = (object) => new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(object.matrixWorld);
        const toScreen = (point, rect) => {
            const p = model.localToWorld(point.clone()).project(camera);
            return [rect.left + ((p.x + 1) / 2) * rect.width, rect.top + ((1 - p.y) / 2) * rect.height];
        };

        // How much of the design one pixel covers.
        const pixelSize = (rect) => viewHeight() / rect.height;

        // The edge or sketch curve nearest the pointer on screen (within a
        // few pixels) that isn't behind a face, or its end point when the
        // pointer is near one; otherwise the face under the pointer.
        const NEAR = 8;
        function measureAt(event, rect) {
            const perPixel = pixelSize(rect);
            // Lines of sight run from the eye, or in orthographic straight
            // along the view from behind the point.
            const view = camera.getWorldDirection(new THREE.Vector3());
            const mx = event.clientX - rect.left;
            const my = event.clientY - rect.top;
            const a = new THREE.Vector3();
            const b = new THREE.Vector3();
            const pa = new THREE.Vector3();
            const pb = new THREE.Vector3();
            const near = [];
            // How much of the design that many pixels cover, as far off as the
            // far side of something is.
            const reach = ({ center, radius }) => NEAR * 1.01 * (camera.isOrthographicCamera ? perPixel
                : (2 * Math.tan(halfFov) * (camera.position.distanceTo(center) + radius)) / rect.height);
            model.traverse((object) => {
                if (!object.isLineSegments || !object.userData.starts || object.parent === marks || !isShown(object) || !within(object)) return;
                const position = object.geometry.attributes.position;
                piecesNear(object, raycaster.ray, reach, (k) => {
                    a.fromBufferAttribute(position, k).applyMatrix4(object.matrixWorld);
                    b.fromBufferAttribute(position, k + 1).applyMatrix4(object.matrixWorld);
                    pa.copy(a).project(camera);
                    pb.copy(b).project(camera);
                    if (pa.z > 1 || pb.z > 1) return;
                    const ax = ((pa.x + 1) / 2) * rect.width;
                    const ay = ((1 - pa.y) / 2) * rect.height;
                    const dx = ((pb.x + 1) / 2) * rect.width - ax;
                    const dy = ((1 - pb.y) / 2) * rect.height - ay;
                    const t = dx || dy ? Math.min(1, Math.max(0, ((mx - ax) * dx + (my - ay) * dy) / (dx * dx + dy * dy))) : 0;
                    const gap = Math.hypot(ax + t * dx - mx, ay + t * dy - my);
                    if (gap < NEAR && (keptPoint(a) || keptPoint(b))) near.push({ gap, object, index: k, point: a.clone().lerp(b, t) });
                });
            });
            // The nearest one a face doesn't hide: a ray from the camera to
            // it must not meet a face well before it.
            near.sort((x, y) => x.gap - y.gap);
            // On the cut's face, only edges that reach it are in sight.
            const under = cut.plane && raycaster.intersectObjects(meshes, false).find(kept);
            const seen = under && isInside(under) ? near.filter(({ point }) => Math.abs(cut.plane.distanceToPoint(point)) < perPixel * 6) : near;
            const sight = new THREE.Raycaster();
            const hit = seen.filter((one) => !isSeam(one)).slice(0, 24).find(({ point }) => {
                const distance = point.distanceTo(camera.position);
                if (camera.isOrthographicCamera) sight.set(point.clone().addScaledVector(view, -distance), view);
                else sight.set(camera.position, point.clone().sub(camera.position).normalize());
                sight.far = distance;
                const face = sight.intersectObjects(meshes, false).find(kept);
                return !face || face.distance > distance - Math.max(perPixel * 4, distance * 2e-3);
            });
            if (!hit) return pickFace();

            const curve = partAt(hit.object.userData.starts, hit.index / 2);
            const curves = surfacesBeside(hit.object)?.curvesWith(curve) || [{ curve, backwards: false }];
            const matrix = toModel(hit.object);
            const { pick, ends } = sameCurve([hit.object, curves[0].curve, curves.length, hit.object.geometry.attributes.position, ...matrix.elements], () => curveOf(hit.object, curves, matrix));
            // A short edge keeps room between its ends to be picked itself.
            const close = ends.length ? Math.min(7, Math.max(4, longOnScreen(pick.segments, rect, 35) / 5)) : 0;
            return ends.find(({ point }) => {
                const [x, y] = toScreen(point, rect);
                return Math.hypot(x - event.clientX, y - event.clientY) < close;
            }) || pick;
        }
        // How many pixels long something is, as far as `most`.
        function longOnScreen(segments, rect, most) {
            let long = 0;
            let [x, y] = toScreen(segments[0][0], rect);
            for (const [, point] of segments) {
                const [u, v] = toScreen(point, rect);
                long += Math.hypot(u - x, v - y);
                if (long >= most) return most;
                [x, y] = [u, v];
            }
            return long;
        }
        // The surfaces that a body's edges are between. (A sketch has none.)
        function surfacesBeside({ parent }) {
            const mesh = parent.children.find((one) => one.userData.body);
            return mesh?.userData.faceStarts?.length ? surfacesOn(mesh) : null;
        }
        // Whether an edge only divides a surface in two, like a cylinder that
        // its program keeps as two halves. The surface is picked there.
        const isSeam = ({ object, index }) => Boolean(surfacesBeside(object)?.isSeam(partAt(object.userData.starts, index / 2)));
        // An edge or curve to measure, and its two ends.
        const sameCurve = remembered();
        function curveOf(object, curves, matrix) {
            const { position } = object.geometry.attributes;
            const { starts, label } = object.userData;
            const corner = (v) => new THREE.Vector3().fromBufferAttribute(position, v).applyMatrix4(matrix);
            const segments = curves.flatMap(({ curve, backwards }) => {
                const end = curve + 1 < starts.length ? starts[curve + 1] : position.count / 2;
                const pieces = [];
                for (let k = starts[curve]; k < end; k++) pieces.push([corner(k * 2), corner(k * 2 + 1)]);
                return backwards ? pieces.reverse().map(([a, b]) => [b, a]) : pieces;
            });
            const key = `${object.uuid} curve ${curves[0].curve}`;
            const [first, last] = [segments[0], segments[segments.length - 1]];
            const way = ([a, b]) => b.clone().sub(a).normalize();
            // One that closes smoothly, like a circle, has no ends.
            const closes = first[0].distanceTo(last[1]) < 1e-5 && way(first).dot(way(last)) > 0.8;
            return {
                pick: { ...describeCurve(segments), segments, label, key, object },
                ends: closes ? [] : [first[0], last[1]].map((point) => ({ type: 'Point', point, segments: [[point, point]], label, key: `${key} point ${point.toArray()}`, object })),
            };
        }

        // Whether what is hit is the inside of a body, seen through a section:
        // there the cut's own face is in front of it.
        const isInside = ({ face: { normal }, object }, ray = raycaster.ray) => Boolean(cut.plane)
            && normal.clone().transformDirection(object.matrixWorld).dot(ray.direction) > 0;

        function pickFace() {
            const hit = raycaster.intersectObjects(meshes, false).find(kept);
            if (hit && isInside(hit)) return null;
            const starts = hit?.object.userData.faceStarts;
            if (!starts || !starts.length) return null;
            const faces = surfacesOn(hit.object).facesWith(partAt(starts, hit.faceIndex));
            const matrix = toModel(hit.object);
            return sameFace([hit.object, ...faces, hit.object.geometry.attributes.position, ...matrix.elements], () => faceOf(hit.object, faces, matrix));
        }
        // A surface to measure, which can be several of a body's faces, or null
        // where nothing can be said of it.
        const sameFace = remembered();
        function faceOf(object, faces, matrix) {
            const [face] = faces;
            const { position } = object.geometry.attributes;
            const { faceStarts: starts, surfaces, label } = object.userData;
            const corner = (v) => new THREE.Vector3().fromBufferAttribute(position, v).applyMatrix4(matrix);
            const triangles = [];
            for (const one of faces) {
                const end = one + 1 < starts.length ? starts[one + 1] : position.count / 3;
                for (let t = starts[one]; t < end; t++) triangles.push(new THREE.Triangle(corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)));
            }
            const found = measure.describeFace(triangles.map((t) => [t.a.toArray(), t.b.toArray(), t.c.toArray()]));
            if (!found) return null;
            const { area } = found;
            const centre = vector(found.centre);
            const normal = found.normal && vector(found.normal);
            const segments = triangles.flatMap((t) => [[t.a, t.b], [t.b, t.c], [t.c, t.a]]);
            // The face's exact surface, where the reader found it, placed
            // as the body is now.
            const exact = surfaces?.[face] || null;
            let surface = null;
            if (exact && exact.kind !== 'spline') {
                const turn = new THREE.Matrix3().setFromMatrix4(matrix);
                surface = { ...exact };
                if (exact.point) surface.point = new THREE.Vector3(...exact.point).applyMatrix4(matrix);
                for (const key of ['axis', 'normal']) if (exact[key]) surface[key] = new THREE.Vector3(...exact[key]).applyMatrix3(turn).normalize();
            }
            const type = surface ? surface.kind[0].toUpperCase() + surface.kind.slice(1) : normal ? 'Plane' : 'Face';
            return { type, area, normal, centre, triangles, segments, surface, label, key: `${object.uuid} face ${face}`, object };
        }

        // The ends of the line between two picks.
        const ends = dotMaterials(paint, 'between', { through: true });
        cleanups.push(() => ends.forEach((material) => material.dispose()));
        function dots(points) {
            const geometry = new THREE.BufferGeometry().setFromPoints(points);
            return ends.map((material, k) => {
                const object = new THREE.Points(geometry, material);
                object.renderOrder = 27 + k;
                return object;
            });
        }

        const areaText = (squareCentimetres) => `${(squareCentimetres * 100).toFixed(2)} mm\u00b2`;
        const describe = (pick) => {
            const s = pick.surface;
            if (s?.kind === 'cylinder') return `Cylinder \u2300 ${lengthText(s.radius * 2)}`;
            if (s?.kind === 'sphere') return `Sphere \u2300 ${lengthText(s.radius * 2)}`;
            if (s?.kind === 'cone') return `Cone ${s.angle.toFixed(1)}\u00b0`;
            if (s?.kind === 'torus') return `Fillet R ${lengthText(s.minor)}`;
            if (pick.triangles) return `${pick.type === 'Plane' ? 'Flat face' : 'Face'} ${areaText(pick.area)}`;
            if (pick.type === 'Point') return 'Point';
            if (pick.type === 'Circle') return `Circle \u2300 ${lengthText(pick.radius * 2)}`;
            if (pick.type === 'Arc') return `Arc R ${lengthText(pick.radius)}`;
            return `${pick.type} ${lengthText(pick.length)}`;
        };
        const degrees = (radians) => `${THREE.MathUtils.radToDeg(radians).toFixed(1)} deg`;

        function results() {
            const rows = [];
            const [one, two] = picks;
            if (!two) {
                const s = one.surface;
                if (s?.kind === 'cylinder' || s?.kind === 'sphere') rows.push(['Diameter', lengthText(s.radius * 2)], ['Radius', lengthText(s.radius)]);
                if (s?.kind === 'cone') rows.push(['Half angle', `${s.angle.toFixed(2)}\u00b0`]);
                if (s?.kind === 'torus') rows.push(['Radius', lengthText(s.minor)], ['Around', lengthText(s.major)]);
                if (s?.axis) rows.push(['Axis', ['x', 'y', 'z'].map((axis) => s.axis[axis].toFixed(3)).join(', ')]);
                if (one.triangles) {
                    rows.push(['Area', areaText(one.area)]);
                    if (one.normal) rows.push(['Normal', ['x', 'y', 'z'].map((axis) => one.normal[axis].toFixed(3)).join(', ')]);
                } else if (one.type === 'Point') {
                    rows.push(['X', lengthText(one.point.x)], ['Y', lengthText(one.point.y)], ['Z', lengthText(one.point.z)]);
                } else if (one.type === 'Circle') {
                    rows.push(['Diameter', lengthText(one.radius * 2)], ['Radius', lengthText(one.radius)], ['Circumference', lengthText(one.length)]);
                } else if (one.type === 'Arc') {
                    rows.push(['Radius', lengthText(one.radius)], ['Arc Length', lengthText(one.length)], ['Angle', degrees(one.angle)]);
                } else {
                    rows.push(['Length', lengthText(one.length)]);
                }
                return rows;
            }
            const { gap, pair, delta, axisToAxis, axisToPlane, planeToPlane, angle, centreToCentre } = measure.between(plain(one), plain(two));
            rows.push(['Distance', lengthText(gap)]);
            // Exact surfaces: the distance between two parallel axes, or
            // from an axis to a plane along it.
            if (axisToAxis !== null) rows.push(['Axis to axis', lengthText(axisToAxis)]);
            if (axisToPlane !== null) rows.push(['Axis to plane', lengthText(axisToPlane)]);
            if (planeToPlane !== null) rows.push(['Plane to Plane', lengthText(planeToPlane)]);
            rows.push(...['\u0394X', '\u0394Y', '\u0394Z'].map((label, k) => [label, lengthText(Math.abs(delta[k]))]));
            if (angle !== null) rows.push(['Angle', degrees(angle)]);
            if (centreToCentre !== null) rows.push(['Centre to Centre', lengthText(centreToCentre)]);
            if (gap > 0) marks.add(lineBetween(pair.map(vector)), ...dots(pair.map(vector)));
            return rows;
        }

        function lineBetween(pair) {
            const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pair),
                paint(new THREE.LineBasicMaterial({ depthTest: false }), 'between'));
            line.renderOrder = 26;
            return line;
        }

        function setPicks(next) {
            picks = next;
            marks.clear();
            measured.show(picks, toModel);
            const head = el('div', 'cad-dialog-head');
            const title = el('span', 'cad-dialog-title');
            title.append(el('span', '', 'MEASURE'));
            const close = button('cad-dialog-close', '&times;', 'Clear the selection');
            close.addEventListener('click', () => setPicks([]));
            head.append(title, close);
            const body = el('div', 'cad-dialog-body');
            const list = el('dl', 'cad-params');
            const row = (label, value, note) => {
                const item = el('div', 'cad-param');
                const cell = el('dd');
                cell.append(el('span', 'cad-param-value', value));
                if (note) item.title = note;
                item.append(el('dt', '', label), cell);
                list.append(item);
            };
            picks.forEach((pick, k) => row(`Selection ${k + 1}`, describe(pick), pick.label));
            if (picks.length) results().forEach(([label, value]) => row(label, value));
            if (picks.length) body.append(list);
            if (picks.length === 1 && isFlat(picks[0])) {
                const along = button('cad-tool cad-cut-here', 'Section along this face', 'Cut the model open along this face');
                along.addEventListener('click', () => {
                    if (cut.plane) { cutAlong(chosenFace()); drawSectionPanel(); render(); } else setSection(true);
                });
                body.append(along);
            }
            if (measure.clearances && pickedParts().length === 2) {
                const fit = button('cad-tool cad-cut-here', 'Tolerances between these parts', 'Show the gaps on all sides of the two parts (G)');
                fit.addEventListener('click', () => setGaps(true));
                body.append(fit);
            }
            // (Closing, it still shows what it did.)
            if (picks.length) panel.replaceChildren(head, body);
            panel.hidden = !picks.length;
            render();
        }
        escapes.push(() => {
            if (!picks.length) return false;
            setPicks([]);
            return true;
        });

        // The bodies that what is measured is on.
        const pickedParts = () => [...new Set(picks.map(({ object }) => object.parent))].filter((object) => meshes.includes(object.children[0]));

        // ---- the parts list ----
        // The root component holds Document Settings and Named Views, then
        // each component (the root first) its Origin, Bodies and Sketches,
        // with the other components nested under the root as occurrences.
        // Properties and the parameter list, for the programs whose readers
        // give them (Fusion's and Onshape's).
        const { properties } = app;
        const drawn = [];
        const infoButton = (label, open) => {
            const info = button('cad-info', icons.tree.info, `Properties of ${label}`);
            info.addEventListener('click', open);
            return info;
        };
        // What the file says of a body or of the design: the area its
        // program saved, and volume, size and centre worked out from the
        // display mesh, with the mass the design's physical material gives.
        function showProperties(one) {
            const shown = one ? [one] : drawn.filter(({ object }) => isShown(object));
            // Nothing solid shown (a G-code toolpath, a design of sketches):
            // the size of what is drawn, and what the file says about itself.
            if (!one && !shown.length) {
                const box = new THREE.Box3();
                // In the design's own axes, not the view's.
                const toDesign = model.matrixWorld.clone().invert();
                model.traverseVisible((o) => {
                    if (!o.isLineSegments || !o.geometry || o.parent === marks || !within(o)) return;
                    o.geometry.computeBoundingBox();
                    box.union(o.geometry.boundingBox.clone().applyMatrix4(toDesign.clone().multiply(o.matrixWorld)));
                });
                const rows = [['Bodies', '0', 'Only the bodies that are shown']];
                if (!box.isEmpty()) {
                    const size = box.getSize(new THREE.Vector3());
                    rows.push(['Size', `${[size.x, size.y, size.z].map((v) => grouped(v * 10, 1)).join(' \u00d7 ')} mm`, 'Of the lines shown, along X, Y and Z']);
                }
                rows.push(...(design.details || []).map(([label, value]) => [label, value]));
                showSheet({ icon: icons.tree.component, title: 'Properties', name: design.name || design.rootName || 'Design', rows });
                return;
            }
            const meshOf = new Map(shown.map(({ body, object }) => [body, object.children[0].geometry]));
            const { volume, area, grams, density, closed, exact, size } = design.properties(shown.map(({ body }) => body), (body) => massOf(meshOf.get(body)));
            // A hidden Fusion body is drawn from its exact shape, not a display mesh.
            const source = shown.every(({ body }) => body.fromBrep) ? 'the triangles drawn from its exact shape' : 'the display mesh';
            const rows = [];
            if (!one) rows.push(['Bodies', String(shown.length), 'Only the bodies that are shown']);
            if (closed && grams !== null) rows.push(['Mass', `${grouped(grams, 3)} g`, 'Volume times the physical material\'s density']);
            rows.push(['Volume', closed ? `${grouped(volume * 1000, 2)} mm\u00b3` : 'open mesh',
                !closed ? 'A body here isn\'t closed' : exact ? `${app.name}'s own volume` : `From ${source}, so curved faces make it a little smaller than ${app.name}'s`]);
            rows.push(['Area', `${grouped(area * 100, 2)} mm\u00b2`, `${app.name}'s own surface area where the file names the body, else the display mesh's`]);
            const materials = [...new Set(shown.map(({ body }) => body.material).filter(Boolean))].join(', ');
            if (materials) rows.push(['Material', materials]);
            else if (design.material?.kind) rows.push(['Material', design.material.kind, 'The physical material\'s class, as the file names it']);
            if (density) rows.push(['Density', `${density.toFixed(3)} g/cm\u00b3`, 'The physical material\'s']);
            const look = one ? one.body.appearanceName : [...new Set(shown.map(({ body }) => body.appearanceName).filter(Boolean))].join(', ');
            if (look) rows.push(['Appearance', look]);
            if (size) rows.push(['Size', `${size.map((v) => grouped(v * 10, 1)).join(' \u00d7 ')} mm`, 'Along the design\'s X, Y and Z']);
            if (one?.body.centreOfMass) {
                rows.push(['Centre of mass', `${one.body.centreOfMass.map((v) => grouped(v * 10, 2)).join(', ')} mm`, `${app.name}'s own, in the design's X, Y and Z`]);
            }
            // Moments of inertia about the centre of mass, along the design's
            // axes, in kg mm\u00b2.
            if (one?.body.inertia && density) {
                const kgmm2 = (v) => `${grouped(v * density * 0.1, 2)} kg mm\u00b2`;
                const i = one.body.inertia;
                rows.push(['Ixx', kgmm2(i.xx), 'Moment of inertia about the centre of mass, round X']);
                rows.push(['Iyy', kgmm2(i.yy), 'Round Y']);
                rows.push(['Izz', kgmm2(i.zz), 'Round Z']);
            }
            if (one) rows.push(['Faces', String(one.body.faceStarts?.length || 0)]);
            showSheet({ icon: one ? icons.tree.body : icons.tree.component, title: 'Properties', name: one ? one.name : (design.name || design.rootName || 'Design'), rows });
        }
        const tree = el('ul', 'cad-tree');
        const root = entry({
            label: design.name || design.rootName || 'Design',
            icon: icons.tree.component, object: model, onChange: changed,
        });
        tree.append(root.item);
        // The design's size, from the points of the bodies that start shown, or
        // else of all there is: the model is still empty here (its parts are
        // added below), and the origin's axes and planes are sized from this.
        const raw = new THREE.Box3();
        const away = startsHidden(components);
        const spread = (values, matrix = null) => {
            if (!values || values.length < 3) return;
            const box = new THREE.Box3().setFromArray(values);
            if (matrix) box.applyMatrix4(new THREE.Matrix4().fromArray(matrix));
            if (Number.isFinite(box.min.x) && Number.isFinite(box.max.x)) raw.union(box);
        };
        const spreadBodies = (wanted) => components.forEach((component, index) => {
            for (const body of component.bodies) {
                const { of, matrix } = body.copy || { of: body };
                if (wanted(body, index)) spread(of.triangles, matrix);
            }
        });
        spreadBodies((body, index) => !body.hidden && !away[index]);
        if (raw.isEmpty()) {
            spreadBodies(() => true);
            for (const { sketches } of components) for (const sketch of sketches) spread(sketch.lines);
        }
        const span = raw.isEmpty() ? 1 : Math.max(raw.getSize(new THREE.Vector3()).length() / 4, 1e-3);

        const settings = entry({ label: 'Document Settings', icon: icons.tree.folder, open: false });
        settings.children.append(setLeaf(entry({ label: `Units: ${unit}`, icon: icons.tree.setting })).item);
        // Who made the file and when, as the file itself says (dates are
        // as saved, in the saver's own time zone where none is given).
        if (design.details?.length) {
            settings.children.append(setLeaf(entry({ label: 'File details', icon: icons.tree.setting, note: String(design.details.length),
                onSelect: () => showSheet({ icon: icons.tree.setting, title: 'File details', name: design.name || design.rootName || '',
                    rows: design.details.map(([label, value]) => [label, value]),
                    note: 'As the file records them, not proof of who made it.' }),
                selectTitle: 'Who saved the file, and when' })).item);
        }
        // Every parameter the design saved.
        // A timeline loaded on request adds this once it arrives.
        const listParameters = (steps) => {
            const parameters = properties ? steps.flatMap((step) => step.parameters.map((parameter) => ({ ...parameter, step }))) : [];
            if (!parameters.length) return;
            settings.children.append(setLeaf(entry({ label: 'Parameters', icon: icons.tree.setting, note: String(parameters.length),
                onSelect: () => showSheet({ icon: icons.tree.setting, title: 'Parameters', name: `${parameters.length} saved`,
                    rows: parameters.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
                        .map((parameter) => {
                            // FreeCAD's parameters are named by what they set
                            // (their role) and carry any formula as "= ...".
                            const formula = parameter.name?.startsWith('= ');
                            const label = (formula ? '' : parameter.name) || parameter.role || '';
                            return [label ? `${label} \u00b7 ${parameter.step.name}` : parameter.step.name,
                                formula ? `${parameter.expression} ${parameter.name}` : parameter.expression, parameter.label];
                        }) }),
                selectTitle: 'List every parameter in the design' })).item);
        };
        if (design.timeline) listParameters(design.timeline);
        else timelineArrived = listParameters;
        root.children.append(settings.item);
        const views = entry({ label: 'Named Views', icon: icons.tree.folder, open: false });
        for (const [label, direction] of [['TOP', [0, 1, 0.0001]], ['FRONT', [0, 0, 1]], ['RIGHT', [1, 0, 0]], ['HOME', [1, 0.8, 1]]]) {
            views.children.append(setLeaf(entry({ label, icon: icons.tree.view,
                onSelect: () => (label === 'HOME' ? goHome() : lookFrom(new THREE.Vector3(...direction))), selectTitle: `Look at the design from the ${label.toLowerCase()}` })).item);
        }
        if (pictureUrl) {
            views.children.append(setLeaf(entry({ label: 'Saved picture', icon: icons.tree.picture,
                onSelect: () => showPicture(), selectTitle: 'The picture saved with the design' })).item);
        }
        root.children.append(views.item);
        if (properties) {
            root.row.append(infoButton(design.name || design.rootName || 'Design', () => showProperties(null)));
        }

        // The origin: three axes and three planes, hidden to start.
        function originObject() {
            const group = new THREE.Group();
            group.visible = false;
            const axis = (to, color) => new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), to]),
                paint(new THREE.LineBasicMaterial(), color));
            group.add(axis(new THREE.Vector3(span, 0, 0), 'x'), axis(new THREE.Vector3(0, span, 0), 'y'), axis(new THREE.Vector3(0, 0, span), 'z'));
            const square = (a, b) => new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(), a.clone(), a.clone().add(b), b.clone(),
            ].map((p) => p.multiplyScalar(0.8))), paint(new THREE.LineBasicMaterial(), 'originPlane'));
            const [x, y, z] = [new THREE.Vector3(span, 0, 0), new THREE.Vector3(0, span, 0), new THREE.Vector3(0, 0, span)];
            group.add(square(x, y), square(x, z), square(y, z));
            return group;
        }
        function originEntry(group) {
            const object = originObject();
            group.add(object);
            const node = entry({ label: 'Origin', icon: icons.tree.folder, object, onChange: changed, open: false });
            for (const label of ['O', 'X', 'Y', 'Z', 'XY', 'XZ', 'YZ']) node.children.append(setLeaf(entry({ label, icon: icons.tree.origin })).item);
            return node.item;
        }

        const copies = new Map();
        // A component's Sketches folder, hidden to start, as a finished
        // design usually has them: the bodies are what people look at
        // first. A design with no bodies at all shows its sketches, since
        // they are all there is. Onshape's come later (see sketchesLater).
        const noBodies = !components.some((c) => c.bodies.length);
        function addSketches(list, group, parent) {
            const sketches = new THREE.Group();
            sketches.visible = noBodies;
            group.add(sketches);
            // A drawing's layers or a print's kinds of move are what it is
            // made of, so their folder is named for them and starts open.
            const folder = entry({ label: design.sketchFolder || 'Sketches', icon: icons.tree.folder, object: sketches, onChange: changed,
                open: Boolean(design.sketchFolder), note: String(list.length) });
            parent.append(folder.item);
            list.forEach((sketch, k) => {
                const name = sketch.name || `Sketch (${k + 1})`;
                const object = sketchObject(sketch, name, paint);
                sketches.add(object);
                if (sketch.name && sketch.lines) sketchesByName.set(sketch.name, object);
                if (sketch.lines && !design.sketchFolder) cutBases.push({ name, kind: 'sketch', object, group });
                folder.children.append(setLeaf(entry({ label: name, icon: icons.steps.sketch, object, onChange: changed })).item);
            });
        }
        // The Sketches folder of a program that is asked for them once the
        // design is open (Onshape): there from the start, with every sketch
        // hidden. A sketch's bulb shows that sketch and the folder's shows
        // them all; asked to show before they have come, it shows them when
        // they do, and after a failed read it asks again.
        let lateSketches = null;
        function sketchesLater(group, parent) {
            const sketches = new THREE.Group();
            group.add(sketches);
            const bulbs = [];
            let state = 'loading';
            let wanted = noBodies;
            let counted = () => {};
            const all = {
                get visible() { return sketches.children.length ? sketches.children.some((sketch) => sketch.visible) : wanted; },
                set visible(on) {
                    wanted = on;
                    for (const sketch of sketches.children) sketch.visible = on;
                    bulbs.forEach((sync) => sync());
                    if (on && state === 'failed') ask();
                },
            };
            const folder = entry({ label: 'Sketches', icon: icons.tree.folder, object: all, onChange: changed, open: false, note: 'loading…' });
            const count = folder.row.querySelector('.cad-count');
            parent.append(folder.item);
            function ask() {
                state = 'loading';
                count.textContent = 'loading…';
                design.loadSketches().then((answer) => { arrived(answer.sketches, answer.failed); planesArrived(answer.planes); }, () => arrived([], true));
            }
            function arrived(list, failed) {
                if (destroyed || state === 'ready') return;
                if (failed) {
                    state = 'failed';
                    wanted = noBodies;
                    count.textContent = 'not loaded';
                    folder.row.title = `${app.name} didn't give the sketches. Show them to try again.`;
                    folder.sync();
                    return;
                }
                state = 'ready';
                folder.row.title = '';
                if (!list.length) { folder.item.remove(); return; }
                count.textContent = String(list.length);
                list.forEach((sketch, k) => {
                    const name = sketch.name || `Sketch (${k + 1})`;
                    const object = sketchObject(sketch, name, paint);
                    object.visible = wanted;
                    sketches.add(object);
                    if (sketch.name) sketchesByName.set(sketch.name, object);
                    cutBases.push({ name, kind: 'sketch', object, group });
                    const node = setLeaf(entry({ label: name, icon: icons.steps.sketch, object, onChange: () => { folder.sync(); changed(); } }));
                    bulbs.push(node.sync);
                    folder.children.append(node.item);
                });
                folder.sync();
                cutBasesChanged();
                counted(list.length);
                changed();
            }
            return { arrived, whenCounted(tell) { counted = tell; } };
        }
        const allHidden = components.some((c) => c.bodies.length) && components.every((c) => c.bodies.every((b) => b.hidden));
        // The design's own construction planes, hidden to start like the
        // sketches; the timeline lights one up as it does a sketch.
        function addPlanes(list, group, parent) {
            const construction = new THREE.Group();
            construction.visible = false;
            group.add(construction);
            const folder = entry({ label: 'Construction', icon: icons.tree.folder, object: construction, onChange: changed,
                open: false, note: String(list.length) });
            parent.append(folder.item);
            list.forEach((plane, k) => {
                const name = plane.name || `Plane (${k + 1})`;
                const object = planeObject(plane.fill ? plane : planeQuad(plane, raw), paint);
                construction.add(object);
                const outline = object.children[1];
                if (outline && plane.name) {
                    sketchesByName.set(plane.name, outline);
                    sketchesByName.set(`Work${plane.name}`, outline);
                }
                cutBases.push({ name, kind: 'plane', object: object.children[0], group });
                folder.children.append(setLeaf(entry({ label: name, icon: icons.steps.plane, object, onChange: changed })).item);
            });
            cutBasesChanged();
        }
        // Planes that come with the sketches (Onshape's), once.
        let planesCame = false;
        function planesArrived(list) {
            if (destroyed || planesCame || !list?.length) return;
            planesCame = true;
            addPlanes(list, componentGroups[0] || model, root.children);
        }
        // A component's Bodies folder, which comes after its origin once there
        // is anything to put in it.
        // What a row shows and hides, for the choice of several. A body that the
        // timeline has rolled away stays away, and is as asked once it is back.
        const switchOf = (object, node, seen = object) => ({
            get on() { return rolledBodies.has(object) ? rolledBodies.get(object) : object.visible; },
            get there() { return isShown(seen); },
            show(on) {
                if (rolledBodies.has(object)) rolledBodies.set(object, on);
                else object.visible = on;
                node.sync();
            },
        });
        function bodyList(component, group, origin) {
            const bodies = new THREE.Group();
            let folder = null;
            let items = [];
            const add = (name, body) => {
                let object = null;
                if (body) {
                    object = bodyObject(body, name, paint);
                    // Drawn, but hidden as it was when the file was saved,
                    // unless every body was: an empty view helps no one.
                    if (body.hidden && !allHidden) object.visible = false;
                    bodies.add(object);
                    meshes.push(object.children[0]);
                    everyBody.push({ component: componentGroups.indexOf(group), body, object });
                }
                const node = setLeaf(entry({ label: name, icon: icons.tree.body, object, onChange: changed, off: !body, offTitle: app.hiddenNote(name),
                    onSelect: object ? () => select(object) : null }));
                if (object) {
                    rows.set(object, node.row);
                    showing.set(node.row, switchOf(object, node));
                }
                if (object && properties) {
                    drawn.push({ name, body, object });
                    node.row.append(infoButton(name, () => showProperties({ name, body, object })));
                }
                return { name, body, object, item: node.item };
            };
            // Puts in the bodies that aren't there yet, and the names of those
            // there is no shape for. Gives the new bodies' objects.
            return { fill() {
                const names = component.hidden || [];
                const there = new Set(items.map(({ body }) => body));
                const fresh = component.bodies.map((body, k) => ({ body, name: body.name || `Body (${k + 1})` })).filter(({ body }) => !there.has(body)).map(({ name, body }) => add(name, body));
                items = [...items.filter(({ body }) => body), ...fresh, ...names.map((name) => add(name, null))].sort(byNumber);
                if (!items.length) return [];
                if (!folder) {
                    group.add(bodies);
                    // Onshape calls them parts.
                    folder = entry({ label: app.bodiesLabel || 'Bodies', icon: icons.tree.folder, object: bodies, onChange: changed, note: '' });
                    origin.after(folder.item);
                }
                folder.row.querySelector('.cad-count').textContent = String(items.length);
                folder.children.replaceChildren(...items.map(({ item }) => item));
                return fresh;
            } };
        }
        const bodyLists = [];
        const componentNodes = [];
        const switches = [];
        const off = startsOff(components);
        components.forEach((component, index) => {
            const group = new THREE.Group();
            model.add(group);
            componentGroups[index] = group;
            let parent = root.children;
            if (index) {
                // Each placed copy (an occurrence) of a component shows
                // as its name and the copy's number.
                const name = component.name || `Component${index}`;
                copies.set(name, (copies.get(name) || 0) + 1);
                // A FreeCAD part has a label of its own and no copies.
                switches[index] = componentSwitch(group, switches[component.parent]);
                if (off[index]) switches[index].visible = false;
                const node = entry({ label: component.label || `${name}:${copies.get(name)}`, icon: icons.tree.component, object: switches[index], onChange: changed,
                    onSelect: () => select(group), open: false });
                rows.set(group, node.row);
                showing.set(node.row, switchOf(switches[index], node, group));
                // A component inside another sits under it.
                const holder = component.parent ? componentNodes[component.parent] : null;
                (holder || root.children).append(node.item);
                componentNodes[index] = node.children;
                parent = node.children;
            }
            const origin = originEntry(group);
            parent.append(origin);
            bodyLists[index] = bodyList(component, group, origin);
            bodyLists[index].fill();
            if (component.sketches.length) addSketches(component.sketches, group, parent);
            if (component.planes?.length) addPlanes(component.planes, group, parent);
        });
        if (design.loadSketches) lateSketches = sketchesLater(componentGroups[0] || model, root.children);
        host.querySelector('[data-cad-tree]').replaceChildren(tree);
        tree.addEventListener('pointerdown', () => { viewLast = false; }, { signal: stop.signal });
        // A body or component lights up in the view from its row too, where a
        // click would select it: on the name, or anywhere on the row of one that
        // can't be seen.
        const ofRow = (target) => {
            const row = target.closest('.cad-row');
            if (!showing.has(row) || target.closest('button') || (showing.get(row).there && !target.closest('.cad-name'))) return null;
            return [...rows].find(([, one]) => one === row)[0];
        };
        tree.addEventListener('pointerover', (event) => {
            const object = event.pointerType === 'touch' ? null : ofRow(event.target);
            pointer.over(object && (() => (object === selected ? null : partOf(object))));
        }, { signal: stop.signal });
        tree.addEventListener('pointerleave', () => pointer.over(null), { signal: stop.signal });
        // What was shown or hidden, by V, a switch or a button, is taken back as it
        // was done: several at once come back at once.
        const keepShown = (all, on, after = changed) => past.add(shownStep(all.map(({ shows, was }) => ({ show: (to) => shows.show(to), isOn: () => shows.on, was })), on, after));
        wasSwitched = (row, object, was, after) => keepShown([{ shows: showing.get(row) || { get on() { return object.visible; }, show(on) { object.visible = on; } }, was }], !was, after);
        chosen = choices({ tree, pane: host.querySelector('[data-cad-tree]').parentElement, rows, showing, selected: () => selected, select, changed, marked: () => render(), switched: keepShown, taken(objects) { if (gaps.on) gaps.take(objects); return gaps.on; }, formats: canExport ? FORMATS : [], save: (format) => exports.save(format), escapes, signal: stop.signal });
        // Designs it uses that aren't drawn: closed, as there can be a lot.
        if (design.references.length) {
            const folder = entry({ label: 'References, not drawn', icon: icons.tree.folder, open: false, note: String(design.references.length) });
            for (const name of design.references) {
                const node = setLeaf(entry({ label: name, icon: icons.tree.component }));
                node.item.classList.add('is-off');
                node.row.title = name;
                folder.children.append(node.item);
            }
            root.children.append(folder.item);
        }

        // As the design's modelling orientation says, usually Z up or Y up (Z
        // when the file doesn't say). The grid lies on the two other
        // axes, and the grid, the origin and the view cube always agree.
        const ways = waysUp(design.upAxis);
        let up = ways[0];
        const upButton = tools.querySelector('[data-cad-up]');

        // Around what is shown. Nothing else counts, so a stray construction
        // line far away in a hidden sketch doesn't shrink the model to a dot.
        function everyShown() {
            const out = [];
            model.traverse((object) => {
                if ((object.isMesh || object.isLineSegments) && object.parent !== marks && object.parent !== gapMarks && isShown(object) && within(object)) out.push(object);
            });
            return out;
        }
        function boxOfShown() {
            const box = new THREE.Box3();
            for (const object of everyShown()) box.expandByObject(object);
            return box;
        }

        // How the design stands: the way it is turned, its ground, and the colours of the axes on that.
        const tipping = easer();
        cleanups.push(tipping.stop);
        const axisColours = () => [axes.material.uniforms.xColor.value, axes.material.uniforms.otherColor.value, upAxis.material.color];
        const stance = () => [...model.quaternion.toArray(), grid.position.x, grid.position.z, grid.scale.x, ...axisColours().flatMap((colour) => colour.toArray())];
        // What the view is aimed at, as the design has it, so that it is the same point when that turns.
        const aimedAt = () => controls.target.clone().applyQuaternion(model.quaternion.clone().invert());
        function stand(numbers) {
            const aim = aimedAt();
            model.quaternion.fromArray(numbers).normalize();
            model.updateMatrixWorld(true);
            const along = aim.applyQuaternion(model.quaternion).sub(controls.target);
            controls.target.add(along);
            camera.position.add(along);
            camera.updateMatrixWorld();
            layGrid(...numbers.slice(4, 7));
            axisColours().forEach((colour, k) => colour.fromArray(numbers, 7 + k * 3));
            if (selected) placePivot();
        }

        // From the given direction (the view's, with up as up), or the home
        // view. `upward` is up on screen, for a view that was turned over.
        // `smooth` has it ease there, turning on the way where that is another side.
        // `closer`, called once all of it is framed, can frame something else.
        function fit(direction, upward = UP, smooth = false, closer = () => {}) {
            turning.stop();
            const seen = () => [Math.log(viewHeight()), ...aimedAt().toArray()];
            const pose = poseOf(camera);
            const start = smooth && !stillness.matches ? [...seen(), ...pose] : null;
            const stood = stance();
            if (start) muted = true; else { easing.stop(); tipping.stop(); }
            camera.up.copy(upward);
            // Home is from above for a flat drawing (a DXF), else at an angle.
            const home = design.flat ? new THREE.Vector3(0, 1, 0.001) : new THREE.Vector3(1, 0.8, 1);
            const from = (direction instanceof THREE.Vector3 ? direction : home).clone().normalize();
            const { turn, ground: [across, along] } = standing(up);
            model.rotation.set(turn[0], 0, turn[1]);
            model.updateMatrixWorld(true);
            if (selected) placePivot();
            axes.material.uniforms.xColor.value.set(colours[across]);
            axes.material.uniforms.otherColor.value.set(colours[along]);
            paint(upAxis.material, up.at(-1));
            model.updateMatrixWorld(true);
            const box = boxOfShown();
            if (box.isEmpty()) box.setFromObject(model);
            placeGrid(box);
            const sphere = box.getBoundingSphere(new THREE.Sphere());
            const radius = sphere.radius || 1;
            framed.set(sphere.center, radius);
            // A stage taller than it is wide (a phone) is fitted by its width.
            const narrow = Math.atan(Math.tan(halfFov) * Math.min(1, stage.clientWidth / stage.clientHeight || 1));
            const distance = (radius / Math.sin(narrow)) * 0.95;
            for (const each of [perspective, orthographic]) {
                each.near = distance / 1000;
                each.far = distance * 20;
            }
            orthographic.zoom = 1;
            sizeOrthographic(distance * Math.tan(halfFov));
            camera.position.copy(sphere.center).add(from.multiplyScalar(distance));
            camera.updateProjectionMatrix();
            controls.target.copy(sphere.center);
            controls.update();
            relabel(upButton, upLabel(up));
            // Framed while pulled apart: the exploded view keeps it framed.
            if (explode.on) explode.view = viewKey();
            closer();
            muted = false;
            if (!start) { render(); return; }
            const end = poseOf(camera, pose);
            const to = [...seen(), ...end];
            const target = controls.target.clone();
            const away = camera.position.distanceTo(target);
            const { zoom } = camera;
            // (Exactly there in the end, or it wouldn't count as framed.)
            const arrive = () => { if (controls.target.distanceTo(target) < radius * 1e-4) { camera.position.add(target).sub(controls.target); controls.target.copy(target); } };
            // Another way up: the design tips over on its ground, while the view goes where it goes.
            // Someone who takes hold of the view doesn't stop this.
            const stands = stance();
            const tips = poseOf(model, stood).some((value, k) => Math.abs(value - stood[k]) > 1e-9);
            // (All but at once, as it is a switch and not a way to look around.)
            const slower = tips ? 0.18 : slowerFor(pose, end);
            if (tips) {
                stands.splice(0, 4, ...poseOf(model, stood));
                muted = true;
                stand(stood);
                tipping.go(stood, stands, (numbers, last) => {
                    stand(numbers);
                    if (last) arrive();
                    if (!easing.on) render();
                }, slower);
                muted = false;
            }
            easing.go(start, to, ([height, x, y, z, ...turned], last) => {
                const wider = last ? 1 : Math.exp(height - to[0]);
                controls.target.set(x, y, z).applyQuaternion(model.quaternion);
                setPose(camera, controls.target, away * (camera.isOrthographicCamera ? 1 : wider), turned);
                if (last) arrive();
                // (So that someone who takes hold of it on the way goes on from there.)
                if (last) camera.up.copy(upward); else settleUp(view);
                if (camera.isOrthographicCamera) camera.zoom = zoom / wider;
                camera.updateProjectionMatrix();
                camera.updateMatrixWorld();
                render();
            }, slower);
        }
        // The first view of all of it.
        const goHome = () => fit(undefined, UP, true);
        // All of what is shown, from where it is looked at now.
        const refit = (smooth = false) => fit(camera.position.clone().sub(controls.target), camera.up.clone(), smooth);

        // What is selected, or else all that is shown, as big as it goes beside the list,
        // from where it is looked at now. A face that was clicked stands for its body.
        const browser = host.querySelector('[data-cad-tree]').parentElement;
        const fitButton = tools.querySelector('[data-cad-fit]');
        function fitShown() {
            holdOut(fitButton, () => easing.isSeen);
            const all = everyShown();
            const picked = viewLast && picks.length ? picks.map(({ object }) => object.parent) : whatIsSelected();
            const own = all.filter((object) => object.isMesh && picked.some((one) => isIn(object, one)));
            fit(camera.position.clone().sub(controls.target), camera.up.clone(), true, () => {
                const [wide, high] = [stage.clientWidth || 1, stage.clientHeight || 1];
                const room = roomFor(browser, wide);
                camera.updateMatrixWorld();
                const to = framing(camera, boxCorners(own.length ? own : all), { aspect: (wide - room) / high, slope: Math.tan(halfFov) });
                if (!to) return;
                const back = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
                const high3d = camera.isOrthographicCamera ? to.half : to.distance * Math.tan(halfFov);
                // (To the middle of what the list leaves.)
                to.target.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), (-room / high) * high3d);
                // An orthographic camera stays as far off as it was, clear of all the rest.
                if (camera.isOrthographicCamera) {
                    back.multiplyScalar(camera.position.distanceTo(controls.target));
                    camera.zoom = camera.top / to.half;
                } else {
                    back.multiplyScalar(to.distance);
                    camera.near = Math.min(camera.near, to.distance / 50);
                }
                controls.target.copy(to.target);
                camera.position.copy(to.target).add(back);
                camera.updateProjectionMatrix();
                controls.update();
                if (explode.on && !own.length) explode.view = viewKey();
            });
        }

        // ---- the ground grid ----
        // A square on the design's ground plane (XY for a Z-up design) a
        // little bigger than the design and centred under it, with thin lines
        // every power of ten of the design's unit and slightly stronger ones
        // every ten. The fine lines fade out where they'd crowd, and the
        // whole square fades out towards its edge.
        const unitBase = unit === 'in' ? 2.54 : 1;
        // Its shader sets `line` and how much of that there is, `alpha`, for a point `p` of the ground.
        const ground = (uniforms, picture, offset) => new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, side: THREE.DoubleSide,
            polygonOffset: true, ...offset,
            uniforms,
            vertexShader: `
                varying vec3 vWorld;
                void main() {
                    vec4 world = modelMatrix * vec4(position, 1.0);
                    vWorld = world.xyz;
                    gl_Position = projectionMatrix * viewMatrix * world;
                }`,
            fragmentShader: `
                uniform float minor;
                uniform float major;
                uniform vec3 minorColor;
                uniform vec3 majorColor;
                uniform vec2 centre;
                uniform vec3 xColor;
                uniform vec3 otherColor;
                uniform float extent;
                varying vec3 vWorld;
                float lines(vec2 p, float step) {
                    vec2 c = p / step;
                    vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
                    return 1.0 - min(min(g.x, g.y), 1.0);
                }
                void main() {
                    vec2 p = vWorld.xz;
                    vec3 line;
                    float alpha;
                    ${picture}
                    vec2 d = abs(p - centre) / extent;
                    alpha *= 1.0 - smoothstep(0.7, 1.0, max(d.x, d.y));
                    if (alpha < 0.01) discard;
                    gl_FragColor = vec4(line, alpha);
                    #include <colorspace_fragment>
                }`,
        });
        const placed = { centre: { value: new THREE.Vector2() }, extent: { value: 1 } };
        const grid = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), ground({
            minor: { value: 1 }, major: { value: 10 },
            minorColor: { value: new THREE.Color() }, majorColor: { value: new THREE.Color() },
            ...placed,
        }, `
                    float pixel = max(fwidth(p.x), fwidth(p.y));
                    float a = lines(p, minor) * (1.0 - smoothstep(minor * 0.08, minor * 0.25, pixel)) * 0.55;
                    // The ten-step lines fade too where they crowd, as on a
                    // large design seen at a low angle, or they fill in grey.
                    float b = lines(p, major) * (1.0 - smoothstep(major * 0.08, major * 0.25, pixel)) * 0.8;
                    line = b >= a ? majorColor : minorColor;
                    alpha = max(a, b);`));
        // The axes through the origin, a little wider: X along world x, and the
        // grid's other axis (Y when Z is up, Z when Y is up) along world z. They
        // go in front of any face that lies on them, from whichever side.
        const axes = new THREE.Mesh(grid.geometry, ground({
            xColor: { value: new THREE.Color(colours.x) }, otherColor: { value: new THREE.Color(colours.y) },
            ...placed,
        }, `
                    vec2 w = fwidth(p) * 1.5;
                    float onX = 1.0 - min(abs(p.y) / w.y, 1.0);
                    float onOther = 1.0 - min(abs(p.x) / w.x, 1.0);
                    line = onX >= onOther ? xColor : otherColor;
                    alpha = max(onX, onOther);`, { polygonOffsetFactor: -3, polygonOffsetUnits: -32 }));
        axes.renderOrder = -0.75;
        grid.add(axes);
        // The bottom of a design often lies on the ground. The grid goes well behind it from above,
        // and well in front from below, where it would be hidden: with only a little between them,
        // the two take turns to show as the view moves.
        grid.onBeforeRender = (_renderer, _scene, eye) => {
            const fromBelow = (eye.isOrthographicCamera ? eye.matrixWorld.elements[9] : eye.matrixWorld.elements[13]) < 0;
            grid.material.polygonOffsetFactor = fromBelow ? -3 : 3;
            grid.material.polygonOffsetUnits = fromBelow ? -32 : 32;
        };
        grid.renderOrder = -1;
        three.add(grid);
        // The origin point at the middle of the axes.
        const disc = paint(new THREE.PointsMaterial({ size: 8, sizeAttenuation: false, transparent: true }), 'origin');
        // (Nearer by twice its width, as the ground is often seen from low down.)
        disc.onBeforeCompile = (shader) => {
            comeNearer(shader, 16);
            shader.fragmentShader = shader.fragmentShader.replace('#include <map_particle_fragment>', `
                diffuseColor.a *= clamp((0.5 - length(gl_PointCoord - 0.5)) / fwidth(gl_PointCoord.x), 0.0, 1.0);
                if (diffuseColor.a == 0.0) discard;`);
        };
        const originDot = new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]), disc);
        // Over the grid, and behind bodies that are seen through.
        originDot.renderOrder = -0.5;
        three.add(originDot);
        // The up axis, standing up from the origin.
        const upAxis = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]),
            paint(new THREE.LineBasicMaterial(), 'z'));
        three.add(upAxis);
        // Under what is shown, out to half its size again, in whole major steps.
        function placeGrid(box) {
            const size = box.getSize(new THREE.Vector3());
            const centre = box.getCenter(new THREE.Vector3());
            // By what is shown, as the box is: parts that are hidden can be far
            // away, and would leave a design in a corner of one big square.
            const minorStep = unitBase * 10 ** Math.round(Math.log10(Math.max(size.length(), 1e-3) / 20 / unitBase));
            const major = minorStep * 10;
            grid.material.uniforms.minor.value = minorStep;
            grid.material.uniforms.major.value = major;
            const extent = Math.max(major, Math.ceil((Math.max(size.x, size.z) * 0.75 + major * 0.5) / major) * major);
            const x = Math.round(centre.x / minorStep) * minorStep;
            const z = Math.round(centre.z / minorStep) * minorStep;
            layGrid(x, z, extent);
        }
        function layGrid(x, z, extent) {
            grid.position.set(x, 0, z);
            grid.scale.setScalar(extent);
            grid.material.uniforms.centre.value.set(x, z);
            grid.material.uniforms.extent.value = extent;
            upAxis.scale.setScalar(extent * 0.5);
        }

        // An orthographic view zooms out without its camera going any further
        // back, so what comes into view can be behind it, and the ground, and
        // parts pulled out, would be cut off along a line. Standing further
        // back changes nothing else in this view.
        const ball = new THREE.Sphere();
        beforeRender.push(() => {
            if (!camera.isOrthographicCamera) return;
            three.updateMatrixWorld();
            const view = camera.getWorldDirection(new THREE.Vector3());
            let nearest = Infinity;
            let furthest = -Infinity;
            const reach = (object) => {
                if (!object.visible) return;
                const { geometry } = object;
                if (geometry) {
                    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
                    ball.copy(geometry.boundingSphere).applyMatrix4(object.matrixWorld);
                    const depth = ball.center.sub(camera.position).dot(view);
                    // (One with nothing in it has no size.)
                    if (ball.radius >= 0 && Number.isFinite(depth)) {
                        nearest = Math.min(nearest, depth - ball.radius);
                        furthest = Math.max(furthest, depth + ball.radius);
                    }
                }
                for (const child of object.children) reach(child);
            };
            for (const object of [model, grid, upAxis]) reach(object);
            const step = nearest < camera.near * 2 ? camera.near * 2 - nearest + (furthest - nearest) * 0.5 : 0;
            if (!Number.isFinite(step) || (!step && furthest < camera.far)) return;
            camera.position.addScaledVector(view, -step);
            camera.far = Math.max(camera.far, (furthest + step) * 2);
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        });

        // ---- the view cube ----
        // Top right: a light cube with the design's
        // X/Y/Z triad along its edges and buttons around it that turn and roll the
        // view a little. Click a face, edge or corner to look from there, drag
        // it to orbit, and the house goes back to the home view.
        // Its faces are the view's own (Top is up on screen whichever axis
        // the design calls up), the same ones the Named Views use.
        const cubeBox = el('div', 'cad-cube');
        const cubeRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        cleanups.push(() => { cubeRenderer.dispose(); cubeRenderer.forceContextLoss(); });
        cubeRenderer.setClearColor(0x000000, 0);
        cubeRenderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        const homeButton = button('cad-cube-home', icons.tree.home, 'Home view');
        // (The names are turn.js's.)
        const turnButtons = [['Up', 'Turn the view up'], ['Down', 'Turn the view down'],
            ['Left', 'Turn the view left'], ['Right', 'Turn the view right'],
            ['Anticlockwise', 'Roll the view anticlockwise'], ['Clockwise', 'Roll the view clockwise']]
            .map(([way, title]) => {
                const b = button(`cad-cube-turn is-${way.toLowerCase()}`, way.endsWith('wise') ? icons.tree.roll : icons.tree.turn, `${title} by 15°, or by 90° with Shift`);
                b.addEventListener('click', (event) => turning.step(way, stepOf(event)));
                return b;
            });
        // (The picture is bigger than this, and not in the way of what is beside the cube.)
        const cubeHold = el('div', 'cad-cube-hold');
        cubeBox.append(cubeRenderer.domElement, cubeHold, homeButton, ...turnButtons);
        stage.append(cubeBox);
        const cubeScene = new THREE.Scene();
        const cubeCamera = new THREE.OrthographicCamera(-REACH, REACH, REACH, -REACH, 0.1, 10);
        const shape = cubeShape();
        const cubeGeometry = new THREE.BufferGeometry();
        cubeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.positions, 3));
        cubeGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(shape.normals, 3));
        cubeGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uvs, 2));
        cubeGeometry.setIndex(shape.sides.flat());
        let started = 0;
        shape.sides.forEach((side, k) => {
            cubeGeometry.addGroup(started, side.length, k);
            started += side.length;
        });
        const cubeMaterials = SIDES.map(() => new THREE.MeshLambertMaterial());
        const cube = new THREE.Mesh(cubeGeometry, cubeMaterials);
        // A line around it: the inside of a slightly bigger one, behind it.
        const cubeLine = new THREE.Mesh(cubeGeometry, new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
        cubeLine.scale.setScalar(1.035);
        // The part under the pointer, which is that much of the cube's own surface.
        const hoverGeometry = new THREE.BufferGeometry();
        hoverGeometry.setAttribute('position', cubeGeometry.getAttribute('position'));
        const parts = new Map();
        const partCorners = [];
        for (const [region, corners] of shape.regions) {
            parts.set(region, [partCorners.length, corners.length]);
            partCorners.push(...corners);
        }
        hoverGeometry.setIndex(partCorners);
        const hover = new THREE.Mesh(hoverGeometry, paint(new THREE.MeshBasicMaterial({
            transparent: true, opacity: 0.5, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
        }), 'hover'));
        hover.visible = false;
        // Light from where it is looked at, and a little from above, which shows how round it is.
        const cubeLight = new THREE.DirectionalLight(0xffffff, 0.42 * Math.PI);
        const cubeGlow = new THREE.AmbientLight(0xffffff, 0.62 * Math.PI);
        // The design's axes, from the cube's corner where all three start,
        // so they run along its edges, hidden behind it, and out past them.
        const triad = new THREE.Group();
        const letters = [];
        for (const [axis, color, letter] of [[new THREE.Vector3(1, 0, 0), 'x', 'X'],
            [new THREE.Vector3(0, 1, 0), 'y', 'Y'], [new THREE.Vector3(0, 0, 1), 'z', 'Z']]) {
            const material = paint(new THREE.MeshBasicMaterial(), color);
            const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, TRIAD.tip - 0.3, 8), material);
            const tip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 12), material);
            shaft.position.y = (TRIAD.tip - 0.3) / 2;
            tip.position.y = TRIAD.tip - 0.17;
            const arm = new THREE.Group();
            arm.add(shaft, tip);
            arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 64;
            const map = new THREE.CanvasTexture(canvas);
            map.colorSpace = THREE.SRGBColorSpace;
            const label = new THREE.Sprite(paint(new THREE.SpriteMaterial({ map, depthTest: false }), color));
            label.scale.setScalar(0.5);
            label.position.copy(axis).multiplyScalar(TRIAD.letter);
            triad.add(arm, label);
            letters.push({ letter, canvas, map });
        }
        cubeScene.add(cube, cubeLine, triad, hover, cubeLight, cubeGlow);
        afterRender.push(() => {
            cubeCamera.position.copy(camera.position).sub(controls.target).normalize().multiplyScalar(4);
            cubeCamera.up.copy(camera.up);
            cubeCamera.lookAt(0, 0, 0);
            cubeLight.position.copy(cubeCamera.position).addScaledVector(cubeCamera.up, 2);
            triad.quaternion.copy(model.quaternion);
            // On the round edges, which are that much further in than sharp ones.
            triad.position.setScalar(TRIAD.start).applyQuaternion(model.quaternion);
            cubeRenderer.render(cubeScene, cubeCamera);
        });

        function paintCube() {
            SIDES.forEach((side, k) => {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 256;
                drawSide(canvas, side, colours);
                cubeMaterials[k].map?.dispose();
                cubeMaterials[k].map = new THREE.CanvasTexture(canvas);
                cubeMaterials[k].map.colorSpace = THREE.SRGBColorSpace;
                cubeMaterials[k].map.anisotropy = cubeRenderer.capabilities.getMaxAnisotropy();
                cubeMaterials[k].needsUpdate = true;
            });
            for (const { letter, canvas, map } of letters) {
                const g = canvas.getContext('2d');
                g.clearRect(0, 0, 64, 64);
                g.fillStyle = '#ffffff';
                g.font = lettering(46);
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillText(letter, 32, 34);
                map.needsUpdate = true;
            }
            cubeLine.material.color.set(colours.cubeEdge);
            // Thin lines, the major ones only a little stronger.
            grid.material.uniforms.minorColor.value.set(colours.grid);
            grid.material.uniforms.majorColor.value.set(colours.gridMajor);
        }
        paintCube();
        theme.watch(() => {
            tipping.finish();
            theme.repaint(three);
            theme.repaint(cubeScene);
            paintCube();
            gaps.repaint();
            const { ground: [across, along] } = standing(up);
            axes.material.uniforms.xColor.value.set(colours[across]);
            axes.material.uniforms.otherColor.value.set(colours[along]);
            paintAnalysis();
            if (dressing) dress();
            render();
        }, stop.signal);

        // The face, edge or corner under the pointer, as the direction to
        // look from: one axis for a face, two for an edge, three for a corner.
        const cubeRay = new THREE.Raycaster();
        function cubeRegion(event) {
            const rect = cubeRenderer.domElement.getBoundingClientRect();
            cubeRay.setFromCamera(new THREE.Vector2(
                ((event.clientX - rect.left) / rect.width) * 2 - 1,
                -((event.clientY - rect.top) / rect.height) * 2 + 1,
            ), cubeCamera);
            const hit = cubeRay.intersectObject(cube, false)[0];
            if (!hit) return null;
            return new THREE.Vector3(...regionAt(hit.point.toArray()));
        }
        function showHover(region) {
            hover.visible = Boolean(region);
            if (region) hoverGeometry.setDrawRange(...parts.get(region.toArray().map((v) => v + 0).join()));
            render();
        }

        let cubeDown = null;
        cubeHold.addEventListener('pointerdown', (event) => {
            cubeDown = { x: event.clientX, y: event.clientY, dragged: false, drag: turning.grab() };
            cubeHold.setPointerCapture(event.pointerId);
        });
        cubeHold.addEventListener('pointermove', (event) => {
            if (!cubeDown) { showHover(cubeRegion(event)); return; }
            const dx = event.clientX - cubeDown.x;
            const dy = event.clientY - cubeDown.y;
            if (!cubeDown.dragged && Math.hypot(dx, dy) < 3) return;
            cubeDown.dragged = true;
            cubeDown.x = event.clientX;
            cubeDown.y = event.clientY;
            hover.visible = false;
            cubeDown.drag(dx, dy, 0.012, event.altKey);
        });
        cubeHold.addEventListener('pointerup', (event) => {
            const down = cubeDown;
            cubeDown = null;
            if (down && !down.dragged) {
                const region = cubeRegion(event);
                if (region) lookFrom(region);
            }
        });
        cubeHold.addEventListener('pointercancel', () => { cubeDown = null; });
        cubeHold.addEventListener('pointerleave', () => { if (!cubeDown) showHover(null); });
        homeButton.addEventListener('click', goHome);
        // Turns the camera to look from the given direction (the view's,
        // with up as up), keeping its distance, in a short animation.
        function lookFrom(direction) {
            const to = direction.clone().normalize();
            // Straight down or up, tipped a hair so the front is at the bottom.
            if (Math.abs(to.y) > 0.9999) to.set(0, Math.sign(to.y), 1e-4).normalize();
            turning.lookFrom(to);
        }

        // The orthographic frustum for the given half height at zoom 1.
        function sizeOrthographic(half) {
            const aspect = stage.clientWidth / Math.max(stage.clientHeight, 1) || 1;
            orthographic.top = half;
            orthographic.bottom = -half;
            orthographic.left = -half * aspect;
            orthographic.right = half * aspect;
            orthographic.updateProjectionMatrix();
        }

        // Swaps cameras, keeping the view and how big the design looks.
        const projectionButton = tools.querySelector('[data-cad-projection]');
        function setProjection(ortho) {
            const from = camera;
            const to = ortho ? orthographic : perspective;
            relabel(projectionButton, ortho ? 'Orthographic' : 'Perspective');
            morph(projectionButton, ortho ? icons.tools.projection : icons.tools.perspective, SWITCH);
            if (from === to) return;
            turning.stop();
            easing.finish();
            const offset = from.position.clone().sub(controls.target);
            if (ortho) {
                orthographic.zoom = 1;
                sizeOrthographic(offset.length() * Math.tan(halfFov));
            } else {
                const half = orthographic.top / orthographic.zoom;
                offset.setLength(half / Math.tan(halfFov));
            }
            to.position.copy(controls.target).add(offset);
            to.up.copy(from.up);
            to.near = from.near;
            to.far = Math.max(from.far, offset.length() * 20);
            to.updateProjectionMatrix();
            // (Before anything draws it.)
            bent ??= ortho ? 1 : 0;
            camera = to;
            controls.object = camera;
            gizmo.camera = camera;
            controls.update();
            bendTo(ortho ? 0 : 1);
        }
        // Draws it with more perspective or less until it is there, as the button's icon turns.
        let bending = 0;
        function bendTo(end) {
            const start = bent;
            const id = ++bending;
            const began = performance.now();
            const frame = () => {
                if (id !== bending || stop.signal.aborted) return;
                const t = stillness.matches ? 1 : Math.min(1, (performance.now() - began) / SWITCH);
                bent = t < 1 ? start + (end - start) * paced(t) : null;
                render();
                if (t < 1) requestAnimationFrame(frame);
            };
            frame();
        }
        projectionButton.addEventListener('click', () => setProjection(!camera.isOrthographicCamera));
        setProjection(true);

        fitButton.addEventListener('click', fitShown);
        upButton.addEventListener('click', () => { tip(upButton); up = ways[(ways.indexOf(up) + 1) % ways.length]; fit(undefined, UP, true); });
        tools.querySelectorAll('[data-cad-scene]').forEach((b) => { b.hidden = false; });
        tools.querySelector('[data-cad-export-menu]').parentElement.hidden = !canExport;

        // ---- display styles, section, overhangs, isolate ----
        // The body materials are patched once, the first time any of these
        // is used: a section's cut gets its face, and faces a printer would
        // need supports for are tinted.
        const uniforms = {
            uSupport: { value: new THREE.Vector3() }, uContact: { value: new THREE.Vector3() },
            uOverhang: { value: 0 }, uOverhangCos: { value: Math.cos(THREE.MathUtils.degToRad(45)) },
            uBedY: { value: 0 }, uBedTolerance: { value: 0.02 },
        };
        function paintAnalysis() {
            for (const [uniform, name] of [['uSupport', 'support'], ['uContact', 'contact']]) {
                const { r, g, b } = onScreen(colours[name]);
                uniforms[uniform].value.set(r, g, b);
            }
        }
        paintAnalysis();
        // How much steeper than the angle counts as steeper. A face made at that
        // very angle prints, and rounding would have it flicker otherwise.
        const LEVEL = 0.001;
        const patched = new WeakSet();
        const edgesOf = (mesh) => mesh.parent ? mesh.parent.children.filter((c) => c.isLineSegments) : [];
        let style = 'edges';
        // The sides of round faces, which have no edges.
        const sides = outlines({ paint, redraw: () => render() });
        cleanups.push(sides.stop);
        shaded = () => style !== 'xray' && style !== 'wireframe' && !seeThrough();
        function prepare(mesh) {
            const material = mesh.material;
            if (patched.has(material)) return;
            patched.add(material);
            const nth = meshes.indexOf(mesh);
            material.userData.base = { transparent: material.transparent, opacity: material.opacity, depthWrite: material.depthWrite };
            material.onBeforeCompile = (shader) => {
                Object.assign(shader.uniforms, uniforms);
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', `#include <common>
uniform float uOverhang; uniform float uOverhangCos;
uniform float uBedY; uniform float uBedTolerance; uniform vec3 uSupport; uniform vec3 uContact;`)
                    .replace('#include <dithering_fragment>', `#include <dithering_fragment>
if (uOverhang > 0.5 && gl_FrontFacing) {
    vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
    vec3 worldPoint = (inverse(viewMatrix) * vec4(-vViewPosition, 1.0)).xyz;
    float down = -worldNormal.y;
    if (down > 0.996 && worldPoint.y < uBedY + uBedTolerance) gl_FragColor.rgb = mix(gl_FragColor.rgb, uContact, 0.55);
    else if (down > uOverhangCos + ${LEVEL}) gl_FragColor.rgb = mix(gl_FragColor.rgb, uSupport, 0.7);
}`);
                filling.patch(shader, Boolean(cut.plane), nth);
            };
            material.customProgramCacheKey = () => (cut.plane ? 'cad-cut' : 'cad-analysis');
            material.needsUpdate = true;
        }
        // Puts the current style, section and isolation on every body,
        // including bodies drawn after the style was picked.
        function dress() {
            drawInOrder(meshes, style === 'xray' || seeThrough());
            for (const mesh of meshes) {
                prepare(mesh);
                const material = mesh.material;
                const base = material.userData.base;
                const xray = style === 'xray' || seeThrough();
                material.visible = style !== 'wireframe';
                material.transparent = xray || base.transparent;
                material.opacity = xray ? (seeThrough() ? 0.16 : 0.28) : base.opacity;
                material.depthWrite = xray ? false : base.depthWrite;
                const planes = cut.plane ? [cut.plane] : [];
                if (material.clippingPlanes?.length !== planes.length) {
                    material.clippingPlanes = planes;
                    material.needsUpdate = true;
                }
                for (const edge of edgesOf(mesh)) {
                    edge.material.visible = style !== 'shaded';
                    edge.material.color.set(style === 'wireframe' ? colours.wire : colours.edge);
                    // (Lines would hide the gaps' colours.)
                    edge.material.transparent = seeThrough();
                    edge.material.opacity = seeThrough() ? 0.25 : 1;
                    if (edge.material.clippingPlanes?.length !== planes.length) {
                        edge.material.clippingPlanes = planes;
                        edge.material.needsUpdate = true;
                    }
                }
            }
        }
        // Drawn as the edges are.
        beforeRender.push(() => {
            sides.show(style === 'wireframe' ? meshes : null);
            if (style !== 'wireframe') return;
            const { material } = sides;
            const planes = cut.plane ? [cut.plane] : [];
            if ((material.clippingPlanes?.length || 0) !== planes.length || material.transparent !== seeThrough()) material.needsUpdate = true;
            material.clippingPlanes = planes;
            material.transparent = seeThrough();
            material.opacity = seeThrough() ? 0.25 : 1;
        });
        let dressed = 0;
        let dressing = false;
        // A body drawn later (one loaded on request) is dressed on the next
        // frame.
        beforeRender.push(() => {
            if (dressing && meshes.length !== dressed) { dress(); dressed = meshes.length; }
        });
        function restyle() {
            dressing = true;
            dress();
            dressed = meshes.length;
            render();
        }

        // The menus in the toolbar: one open at a time, closed by a click
        // elsewhere or Esc.
        const menus = [...tools.querySelectorAll('[data-cad-menu-button]')].map((opener) => {
            const menu = opener.nextElementSibling;
            const set = (open) => {
                menu.hidden = !open;
                opener.setAttribute('aria-expanded', String(open));
                // One that is longer than what is under its button scrolls.
                if (open) menu.style.maxHeight = `${Math.max(120, Math.floor(stage.getBoundingClientRect().bottom - menu.getBoundingClientRect().top - 8))}px`;
            };
            opener.addEventListener('click', (event) => {
                event.stopPropagation();
                const open = menu.hidden;
                menus.forEach((other) => other.set(false));
                set(open);
            });
            return { menu, set };
        });
        document.addEventListener('click', (event) => {
            if (!event.target.closest?.('.cad-menu')) menus.forEach((m) => m.set(false));
        }, { signal: stop.signal });
        escapes.push(() => {
            const open = menus.find((m) => !m.menu.hidden);
            if (!open) return false;
            open.set(false);
            return true;
        });
        function menuItem(menu, label, role, onChoose, title = '', icon = '', key = '') {
            const item = el('button', 'cad-menu-item', label);
            if (icon || key) decorate(item, icon, key);
            item.type = 'button';
            item.setAttribute('role', role);
            if (title) item.title = title;
            item.addEventListener('click', () => {
                menus.forEach((m) => m.set(false));
                onChoose();
            });
            menu.append(item);
            return item;
        }

        // The kinds of file to save it as, under what would be saved.
        if (canExport) {
            const exportMenu = tools.querySelector('[data-cad-export-menu]');
            const heading = el('span', 'cad-menu-title');
            exportMenu.append(heading);
            for (const [id, label, title] of FORMATS) menuItem(exportMenu, label, 'menuitem', () => exports.save(id), title, icons.exports[id]);
            exportMenu.previousElementSibling.addEventListener('click', () => {
                heading.textContent = `${whatIsSelected().length ? 'Selected' : 'All shown'}: ${bodyCount(exports.count())}`;
            });
        }

        // The ways to draw it.
        const displayMenu = tools.querySelector('[data-cad-display-menu]');
        const STYLES = [
            ['edges', 'Shaded with edges', 'Faces and edges'],
            ['shaded', 'Shaded', 'Faces only'],
            ['wireframe', 'Wireframe', 'Edges only, hidden ones too'],
            ['xray', 'X-ray', 'See-through faces'],
        ];
        const styleItems = STYLES.map(([value, label, title]) => {
            const item = menuItem(displayMenu, label, 'menuitemradio', () => setStyle(value), title, icons.tools[value]);
            item.dataset.value = value;
            return item;
        });
        // The button has the icon of the one that is picked.
        function showStyle() {
            styleItems.forEach((item) => item.setAttribute('aria-checked', String(item.dataset.value === style)));
            const opener = displayMenu.previousElementSibling;
            morph(opener, icons.tools[style]);
            opener.title = `How the model is drawn: ${STYLES.find(([value]) => value === style)[1]}`;
        }
        function setStyle(value) {
            style = value;
            showStyle();
            restyle();
        }
        showStyle();
        displayMenu.append(el('span', 'cad-menu-line'));
        menuItem(displayMenu, 'Capture image', 'menuitem', capture, 'Save the view as a PNG', icons.tools.capture);

        // Saves the view as a PNG on a white background, named for the design.
        function capture() {
            // A theme's light edges would be lost on the white.
            const recolour = (color) => {
                meshes.forEach((mesh) => edgesOf(mesh).forEach((edge) => edge.material.color.set(color)));
                sides.material.color.set(color);
            };
            recolour('#1b1f24');
            render();
            const source = renderer.domElement;
            const out = document.createElement('canvas');
            out.width = source.width;
            out.height = source.height;
            const context = out.getContext('2d');
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, out.width, out.height);
            context.drawImage(source, 0, 0);
            recolour(style === 'wireframe' ? colours.wire : colours.edge);
            render();
            out.toBlob((blob) => {
                if (!blob) return;
                saveFile(blob, `${design.name || design.rootName || 'design'}.png`);
            }, 'image/png');
        }

        // The box the bodies fill, in the design's own axes.
        function designBox() {
            const box = new THREE.Box3();
            const toDesign = model.matrixWorld.clone().invert();
            for (const mesh of meshes) {
                if (!isShown(mesh) || !within(mesh)) continue;
                if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld).applyMatrix4(toDesign));
            }
            return box;
        }

        // The gap check. What is close on parts is mostly where they hide each
        // other, so they are see-through, unless a section opens them up.
        const seeThrough = () => Boolean(gaps?.on) && !cut.plane;
        const gapMarks = new THREE.Group();
        model.add(gapMarks);
        gaps = gapCheck({
            stage, panel: host.querySelector('[data-cad-gaps-panel]'), group: gapMarks, colours,
            bodies: () => [...new Set(meshes.filter((mesh) => isShown(mesh) && (!isolated || isIn(mesh, isolated))).map((mesh) => mesh.parent))],
            isIn,
            partOf(object) {
                // (An assembly can have thousands, so a body doesn't look through them all.)
                const whole = componentGroups.includes(object);
                return {
                    object,
                    meshes: (whole ? meshes.filter((mesh) => isIn(mesh, object)) : object.children.filter((one) => one.isMesh)).filter(isShown),
                    get name() {
                        const nameOf = (one) => rowOf(one)?.querySelector('.cad-name')?.textContent;
                        const own = whole ? null : everyBody.find((one) => one.object === object);
                        const holder = own?.component ? nameOf(componentGroups[own.component]) : null;
                        return [holder, nameOf(object) || 'Body'].filter(Boolean).join(' \u203a ');
                    },
                };
            },
            toModel(mesh) { model.updateMatrixWorld(true); return toModel(mesh); },
            project(point) {
                const p = model.localToWorld(point.clone()).project(camera);
                return [((p.x + 1) / 2) * stage.clientWidth, ((1 - p.y) / 2) * stage.clientHeight, p.z < 1 && keptPoint(model.localToWorld(point.clone()))];
            },
            turned: (direction) => vector(direction).transformDirection(model.matrixWorld).toArray(),
            plane: () => cut.plane,
            changed({ picked }) {
                if (picked) { markPicked(picked); framePicked(); restyle(); }
                render();
            },
            close: () => setGaps(false),
        });
        cleanups.push(() => gaps.stop());
        afterRender.push(() => gaps.place());
        // Their rows in the browser show which are picked.
        let markedRows = [];
        function markPicked(objects) {
            for (const row of markedRows) row.classList.remove('is-selected');
            markedRows = objects.map(rowOf).filter(Boolean);
            for (const row of markedRows) row.classList.add('is-selected');
        }
        // Small parts of something big are brought closer when they are shown by
        // themselves. The view goes back out after, unless it was moved meanwhile.
        let framedPicked = null;
        let framedFor = '';
        function framePicked() {
            const wanted = gaps.alone?.map(({ id }) => id).join() || '';
            if (wanted && wanted !== framedFor) {
                const before = framedPicked || { zoom: camera.zoom, half: orthographic.top, target: controls.target.clone(), away: camera.position.distanceTo(controls.target), of: camera };
                refit();
                // Where one is much the smaller, it is round that one that they meet.
                const boxOfAll = (object) => meshes.filter((mesh) => isIn(mesh, object)).reduce((box, mesh) => box.expandByObject(mesh), new THREE.Box3());
                const small = gaps.alone.map((object) => boxOfAll(object).getBoundingSphere(new THREE.Sphere())).sort((a, b) => a.radius - b.radius)[0];
                const closer = framed.radius / (small.radius * 1.6);
                if (closer > 1.5 && gaps.alone.length === 2) {
                    const from = camera.position.clone().sub(controls.target);
                    if (camera.isOrthographicCamera) camera.zoom *= closer;
                    else from.divideScalar(closer);
                    controls.target.copy(small.center);
                    camera.position.copy(small.center).add(from);
                    camera.updateProjectionMatrix();
                    controls.update();
                }
                framedPicked = { ...before, key: viewKey() };
            } else if (!wanted && framedPicked) {
                const { zoom, half, target, away, key, of } = framedPicked;
                framedPicked = null;
                if (key === viewKey() && of === camera) {
                    turning.stop();
                    const from = camera.position.clone().sub(controls.target).setLength(away);
                    camera.zoom = zoom;
                    sizeOrthographic(half);
                    controls.target.copy(target);
                    camera.position.copy(target).add(from);
                    camera.updateProjectionMatrix();
                    controls.update();
                }
            }
            if (wanted !== framedFor && section.size) refreshSection();
            framedFor = wanted;
        }
        const gapsItem = menuItem(tools.querySelector('[data-cad-inspect-menu]'), 'Tolerances', 'menuitemcheckbox', () => setGaps(!gaps.on),
            'How far apart the parts are. Click some to see only those', icons.tools.gaps, 'G');
        gapsItem.setAttribute('aria-checked', 'false');
        // (An older unc doesn't measure them.)
        gapsItem.hidden = !measure.clearances;
        function setGaps(on) {
            if (!measure.clearances) return;
            // What is measured or selected already is what to check.
            const start = on ? (pickedParts().length ? pickedParts() : whatIsSelected().filter(isShown)) : [];
            if (on) {
                setPicks([]);
                select(null);
                // Pulled apart, the gaps would be the view's and not the design's.
                if (explode.on) { setExplode(false); easing.finish(); }
                if (isolated && !start.every((object) => isIn(object, isolated))) setIsolate(false);
            }
            gaps.set(on, start);
            gapsItem.setAttribute('aria-checked', String(on));
        }
        escapes.push(() => {
            if (!gaps.on) return false;
            if (!gaps.back()) setGaps(false);
            return true;
        });

        // Section analysis: a plane across one of the design's axes, or
        // along a flat face, a sketch or a construction plane, moved with a
        // slider; the side past it is cut away and the cut
        // filled in (section.js).
        const inspectMenu = tools.querySelector('[data-cad-inspect-menu]');
        const sectionPanel = host.querySelector('[data-cad-section-panel]');
        // What the cut runs along: a point and the direction it moves in,
        // in the design's own axes. X, Y and Z start from the origin.
        const AXES = ['X', 'Y', 'Z'].map((name, axis) => ({
            name, axis, point: new THREE.Vector3(), normal: new THREE.Vector3().setComponent(axis, 1),
        }));
        // `at` is how far along `normal` from the base's point the cut is,
        // between `low` and `high`, where the bodies end.
        const section = { base: AXES[2], at: 0, low: 0, high: 0, size: 0, flip: false, picking: false, said: '' };
        const local = new THREE.Plane();
        function placeCut() {
            if (!cut.plane) return;
            const { base, at, low, high, size, flip } = section;
            const hair = size * 2e-5;
            // At either end nothing (or everything) is cut. Exactly on the
            // base, the cut is a hair inside what is kept, so that a face
            // lying in it is cut cleanly rather than flickering.
            let from = base.point.dot(base.normal) + at;
            if (at >= high) from += hair;
            else if (at <= low) from -= hair;
            else if (base.axis === undefined && at === 0) from += flip ? hair : -hair;
            local.normal.copy(base.normal).multiplyScalar(flip ? 1 : -1);
            local.constant = flip ? -from : from;
            model.updateMatrixWorld(true);
            cut.plane.copy(local).applyMatrix4(model.matrixWorld);
            const whole = style !== 'wireframe' ? meshes.map((mesh, nth) => [mesh, nth]).filter(([mesh]) => isShown(mesh) && within(mesh)) : [];
            filling.place(cut.plane, viewHeight(), renderer, whole, style === 'xray');
        }
        beforeRender.push(placeCut);
        // Where the bodies start and end along the base's normal, by their
        // own corners, so that the slider has no dead ends on a tilted plane.
        function measureReach() {
            const { base } = section;
            const start = base.point.dot(base.normal);
            const corner = new THREE.Vector3();
            let low = Infinity;
            let high = -Infinity;
            model.updateMatrixWorld(true);
            for (const mesh of meshes) {
                if (!isShown(mesh) || !within(mesh)) continue;
                const e = toModel(mesh).elements;
                const n = base.normal;
                // The normal in the body's own coordinates.
                corner.set(e[0] * n.x + e[1] * n.y + e[2] * n.z, e[4] * n.x + e[5] * n.y + e[6] * n.z, e[8] * n.x + e[9] * n.y + e[10] * n.z);
                const shift = e[12] * n.x + e[13] * n.y + e[14] * n.z - start;
                const { array } = mesh.geometry.attributes.position;
                for (let k = 0; k < array.length; k += 3) {
                    const d = array[k] * corner.x + array[k + 1] * corner.y + array[k + 2] * corner.z + shift;
                    if (d < low) low = d;
                    if (d > high) high = d;
                }
            }
            if (low > high) return false;
            // An end lying on the base, but for rounding, is on it.
            const round = (value) => (Math.abs(value) < (high - low) * 1e-5 ? 0 : value);
            section.low = round(low);
            section.high = round(high);
            section.size = Math.max(high - low, designBox().getSize(new THREE.Vector3()).length());
            // A plane clear of the bodies can still be cut from.
            if (base.axis === undefined) {
                section.low = Math.min(section.low, 0);
                section.high = Math.max(section.high, 0);
            }
            return true;
        }
        // Cuts along another base: an axis half way through the bodies,
        // anything else exactly where it lies.
        function setBase(base) {
            const was = section.base;
            section.base = base;
            if (!measureReach()) { section.base = was; return; }
            if (base.axis !== undefined) { section.at = (section.low + section.high) / 2; return; }
            // The side towards the viewer is what is cut away, unless that
            // is all there is (a sketch on the ground under a part).
            section.at = 0;
            section.flip = false;
            if (section.low === 0 && section.high > 0) {
                base.normal.negate();
                measureReach();
            }
        }
        // The flat face that is selected, as something to cut along.
        function chosenFace() {
            const [pick] = picks;
            if (picks.length !== 1 || !isFlat(pick)) return null;
            return towardsViewer({ name: 'the selected face', point: pick.triangles[0].a.clone(), normal: pick.normal.clone() });
        }
        function cutAlong(base) {
            setPicks([]);
            setPicking(false);
            setBase(base);
        }
        const sectionItem = menuItem(inspectMenu, 'Section analysis', 'menuitemcheckbox', () => setSection(!cut.plane),
            'Cut the model open along a plane', icons.tools.section, 'S');
        function setSection(on) {
            if (on && !cut.plane) {
                // Opened again, it is where it was left.
                const first = !section.size;
                const chosen = chosenFace();
                if (!measureReach()) return;
                section.at = first ? (section.low + section.high) / 2 : Math.min(section.high, Math.max(section.low, section.at));
                cut.plane = new THREE.Plane();
                renderer.localClippingEnabled = true;
                if (chosen) cutAlong(chosen);
            } else if (!on) {
                cut.plane = null;
                filling.clear();
                setPicking(false);
            }
            sectionItem.setAttribute('aria-checked', String(on));
            sectionPanel.hidden = !on;
            if (on) drawSectionPanel();
            restyle();
        }
        sectionItem.setAttribute('aria-checked', 'false');

        // The bodies moved (the exploded view): the slider's ends follow and
        // the cut stays where it is.
        let showSection = () => {};
        function refreshSection() {
            if (!cut.plane || !measureReach()) return;
            section.at = Math.min(section.high, Math.max(section.low, section.at));
            showSection();
            render();
        }

        // Picking what to cut along in the view: a flat face, or a sketch or
        // construction plane that is shown.
        function setPicking(on, said = '') {
            section.picking = on;
            section.said = said;
            renderer.domElement.style.cursor = on ? 'crosshair' : '';
        }
        // The plane a sketch or construction plane lies in now, in the
        // design's axes, facing the viewer; null when it isn't flat.
        function planeOf({ name, object }) {
            if (object.userData.flat === undefined) {
                const plane = measure.planeThrough(object.geometry.attributes.position.array);
                object.userData.flat = plane && { point: vector(plane.point), normal: vector(plane.normal) };
            }
            const { flat } = object.userData;
            if (!flat) return null;
            model.updateMatrixWorld(true);
            const matrix = toModel(object);
            return towardsViewer({
                name, object,
                point: flat.point.clone().applyMatrix4(matrix),
                normal: flat.normal.clone().transformDirection(matrix),
            });
        }
        function towardsViewer(base) {
            const view = camera.isOrthographicCamera ? camera.getWorldDirection(new THREE.Vector3())
                : model.localToWorld(base.point.clone()).sub(camera.position);
            if (base.normal.clone().transformDirection(model.matrixWorld).dot(view) > 1e-6) base.normal.negate();
            return base;
        }
        // Whether a point in a sketch's plane is inside its closed loops (a
        // line from it crosses them an odd number of times), or within
        // `near` of a curve. All in the sketch's own coordinates.
        function onSketch(object, point, near) {
            const { array } = object.geometry.attributes.position;
            const { normal } = object.userData.flat;
            const u = new THREE.Vector3(Math.abs(normal.x) < 0.9 ? 1 : 0, Math.abs(normal.x) < 0.9 ? 0 : 1, 0).cross(normal).normalize();
            const v = normal.clone().cross(u);
            const a = new THREE.Vector3();
            const b = new THREE.Vector3();
            let inside = false;
            for (let k = 0; k + 5 < array.length; k += 6) {
                a.fromArray(array, k).sub(point);
                b.fromArray(array, k + 3).sub(point);
                const [ax, ay, bx, by] = [a.dot(u), a.dot(v), b.dot(u), b.dot(v)];
                const [dx, dy] = [bx - ax, by - ay];
                const t = dx || dy ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
                if (Math.hypot(ax + t * dx, ay + t * dy) < near) return true;
                if ((ay > 0) !== (by > 0) && ax - (ay * dx) / dy > 0) inside = !inside;
            }
            return inside;
        }
        // What a click there cuts along, as aim() gives it.
        const sameSheet = remembered();
        function cutAt(rect) {
            const ray = raycaster.ray;
            const found = [];
            const first = raycaster.intersectObjects(meshes, false).find(kept);
            const hit = first && !isInside(first) ? first : null;
            for (const base of cutBases) {
                const { object, kind } = base;
                if (!isShown(object) || !within(object)) continue;
                if (kind === 'plane') {
                    const on = raycaster.intersectObject(object, false)[0];
                    if (on) found.push({ base, distance: on.distance });
                    continue;
                }
                if (!planeOf(base)) continue;
                const inverse = object.matrixWorld.clone().invert();
                const { point, normal } = object.userData.flat;
                const own = ray.clone().applyMatrix4(inverse);
                const at = own.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point), new THREE.Vector3());
                if (at && onSketch(object, at, pixelSize(rect) * 8)) {
                    found.push({ base, distance: at.applyMatrix4(object.matrixWorld).distanceTo(ray.origin) });
                }
            }
            found.sort((a, b) => a.distance - b.distance);
            // A sketch or plane lying on a face counts as in front of it.
            const named = found.find(({ distance }) => !hit || distance <= hit.distance + section.size * 1e-3);
            let base = null;
            let lit = null;
            let said = 'Nothing flat there. Click a flat face, or a sketch or plane that is shown.';
            if (named) {
                base = planeOf(named.base);
                const { kind, object } = named.base;
                const rim = kind === 'plane' ? object.parent.children.find((one) => one.isLineSegments) : object;
                lit = base && sameSheet([object, object.geometry.attributes.position, ...object.matrixWorld.elements], () => ({ object, rim }));
            } else if (hit) {
                const face = pickFace();
                if (face ? isFlat(face) : hit.face) {
                    const normal = face ? face.normal.clone() : hit.face.normal.clone().transformDirection(toModel(hit.object));
                    base = towardsViewer({ name: 'the picked face', point: model.worldToLocal(hit.point.clone()), normal });
                    lit = face || cornersOf(hit);
                } else said = 'That face is curved. Click a flat one.';
            }
            return { lit, act({ timeStamp }) {
                if (base) {
                    setPicking(false);
                    ignoreClicks = timeStamp + 400;
                    setBase(base);
                } else section.said = said;
                drawSectionPanel();
                render();
            } };
        }
        // The one triangle that was hit, of a body whose faces aren't known.
        const sameCorners = remembered();
        function cornersOf({ object, faceIndex }) {
            const { position } = object.geometry.attributes;
            const matrix = toModel(object);
            return sameCorners([object, faceIndex, position, ...matrix.elements], () => {
                const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, faceIndex * 3 + k).applyMatrix4(matrix));
                return { type: 'Face', segments: [], triangles: [new THREE.Triangle(a, b, c)] };
            });
        }

        function drawSectionPanel() {
            const { base } = section;
            const custom = base.axis === undefined;
            const head = el('div', 'cad-dialog-head');
            const title = el('span', 'cad-dialog-title');
            title.append(el('span', '', 'SECTION ANALYSIS'));
            const close = button('cad-dialog-close', '&times;', 'End the section');
            close.addEventListener('click', () => setSection(false));
            head.append(title, close);
            const body = el('div', 'cad-dialog-body');
            const buttons = el('div', 'cad-segmented');
            buttons.setAttribute('role', 'group');
            buttons.setAttribute('aria-label', 'Cut across');
            const choice = (text, tip, pressed, onChoose) => {
                const node = el('button', 'cad-tool', text);
                node.type = 'button';
                node.title = tip;
                node.setAttribute('aria-pressed', String(pressed));
                node.addEventListener('click', onChoose);
                buttons.append(node);
                return node;
            };
            const choose = (next) => {
                setPicking(false);
                setBase(next);
                drawSectionPanel();
                render();
            };
            for (const axis of AXES) choice(axis.name, `Cut across the ${axis.name} axis`, base === axis && !section.picking, () => choose(axis));
            choice('Face', 'Cut along the selected flat face, or click a face, sketch or plane', section.picking || (custom && !base.object), () => {
                const chosen = !section.picking && chosenFace();
                if (chosen) cutAlong(chosen); else setPicking(!section.picking);
                drawSectionPanel();
            });
            choice('Flip', 'Keep the other side', section.flip, (event) => {
                section.flip = !section.flip;
                event.currentTarget.setAttribute('aria-pressed', String(section.flip));
                showSection();
                render();
            });

            // Every construction plane and flat sketch by name, shown or not.
            const list = el('select', 'cad-section-list');
            list.setAttribute('aria-label', 'Cut along a construction plane or sketch');
            let flats = [];
            cutBasesChanged = () => {
                flats = cutBases.filter((one) => planeOf(one));
                list.hidden = !flats.length;
                const option = (text, value) => {
                    const node = el('option', '', text);
                    node.value = value;
                    return node;
                };
                // Two components can each have a Sketch1.
                const seen = new Map();
                for (const { name } of flats) seen.set(name, (seen.get(name) || 0) + 1);
                const called = ({ name, group }) => {
                    const component = components[componentGroups.indexOf(group)];
                    return seen.get(name) > 1 && component?.name ? `${name} in ${component.name}` : name;
                };
                list.replaceChildren(option('Along a plane or sketch…', ''));
                for (const [kind, label] of [['plane', 'Construction planes'], ['sketch', 'Sketches']]) {
                    const group = el('optgroup');
                    group.label = label;
                    flats.forEach((one, k) => { if (one.kind === kind) group.append(option(called(one), String(k))); });
                    if (group.children.length) list.append(group);
                }
                const now = flats.findIndex((one) => one.object === section.base.object);
                list.value = now < 0 ? '' : String(now);
            };
            cutBasesChanged();
            list.addEventListener('change', () => {
                const one = list.value && flats[Number(list.value)];
                choose(one ? planeOf(one) : AXES[2]);
            });

            const slider = el('input', 'cad-slider');
            slider.type = 'range';
            slider.min = '0';
            slider.max = '1000';
            slider.setAttribute('aria-label', 'Where to cut');
            const where = el('span', 'cad-param-value', '');
            const note = el('p', 'cad-dialog-note');
            showSection = () => {
                const { at, low, high, flip } = section;
                slider.value = String(Math.round(((at - low) / ((high - low) || 1)) * 1000));
                where.textContent = !custom ? `${base.name} = ${lengthText(at)}`
                    : at === 0 ? `On ${base.name}` : `${lengthText(at)} from ${base.name}`;
                // On the design's outside there is nothing to cut off yet,
                // or nothing left.
                const outside = custom && at === (flip ? low : high);
                const nothing = at === (flip ? high : low);
                note.textContent = section.picking ? (section.said || 'Click a flat face, or a sketch or plane that is shown. Esc to cancel.')
                    : outside ? 'This is the outside of the design. Move the slider to cut into it.'
                        : nothing ? 'Everything is cut away here. Move the slider, or flip it.'
                            : '';
                note.hidden = !note.textContent;
            };
            slider.addEventListener('input', () => {
                section.at = section.low + (section.high - section.low) * (Number(slider.value) / 1000);
                showSection();
                render();
            });
            showSection();
            const row = el('div', 'cad-param');
            const cell = el('dd');
            cell.append(where);
            row.append(el('dt', '', 'Plane'), cell);
            const params = el('dl', 'cad-params');
            params.append(row);
            body.append(buttons, list, slider, params, note);
            sectionPanel.replaceChildren(head, body);
        }
        escapes.push(() => {
            if (!cut.plane) return false;
            if (section.picking) { setPicking(false); drawSectionPanel(); } else setSection(false);
            return true;
        });

        // Overhangs, for 3D printing: faces pointing down more
        // steeply than the angle (from flat, measured from the build plate)
        // need supports. The model is printed the way up it is shown, on
        // its lowest point; faces resting there are the bed contact.
        const overhangPanel = host.querySelector('[data-cad-overhang-panel]');
        const overhang = { on: false, angle: 45, key: '', stats: null };
        const overhangItem = menuItem(inspectMenu, 'Overhangs', 'menuitemcheckbox', () => setOverhang(!overhang.on),
            'Colour faces that need supports', icons.tools.overhang, 'O');
        overhangItem.setAttribute('aria-checked', 'false');
        function bedY() {
            let lowest = Infinity;
            for (const mesh of meshes) {
                if (!isShown(mesh) || !within(mesh)) continue;
                if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                lowest = Math.min(lowest, mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld).min.y);
            }
            return Number.isFinite(lowest) ? lowest : 0;
        }
        beforeRender.push(() => { if (overhang.on) uniforms.uBedY.value = bedY(); });
        function setOverhang(on) {
            overhang.on = on;
            uniforms.uOverhang.value = on ? 1 : 0;
            overhangItem.setAttribute('aria-checked', String(on));
            overhangPanel.hidden = !on;
            overhang.key = '';
            if (on) drawOverhangPanel();
            restyle();
        }
        // The areas, worked out again whenever what is shown or where it
        // sits has changed.
        function overhangAreas() {
            const cosine = Math.cos(THREE.MathUtils.degToRad(overhang.angle));
            const bed = bedY();
            const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
            const ab = new THREE.Vector3();
            const ac = new THREE.Vector3();
            let total = 0;
            let support = 0;
            let contact = 0;
            for (const mesh of meshes) {
                if (!isShown(mesh) || !within(mesh)) continue;
                const position = mesh.geometry.attributes.position;
                const index = mesh.geometry.index;
                const count = index ? index.count : position.count;
                for (let k = 0; k + 2 < count; k += 3) {
                    const at = (n) => (index ? index.getX(k + n) : k + n);
                    a.fromBufferAttribute(position, at(0)).applyMatrix4(mesh.matrixWorld);
                    b.fromBufferAttribute(position, at(1)).applyMatrix4(mesh.matrixWorld);
                    c.fromBufferAttribute(position, at(2)).applyMatrix4(mesh.matrixWorld);
                    ab.subVectors(b, a);
                    ac.subVectors(c, a);
                    const normal = ab.cross(ac);
                    const twice = normal.length();
                    if (!twice) continue;
                    const area = twice / 2;
                    total += area;
                    const down = -normal.y / twice;
                    if (down > 0.996 && Math.max(a.y, b.y, c.y) < bed + uniforms.uBedTolerance.value) contact += area;
                    else if (down > cosine + LEVEL) support += area;
                }
            }
            return { total, support, contact };
        }
        function drawOverhangPanel() {
            const stats = overhang.stats;
            const head = el('div', 'cad-dialog-head');
            const title = el('span', 'cad-dialog-title');
            title.append(el('span', '', 'OVERHANGS'));
            const close = button('cad-dialog-close', '&times;', 'End the analysis');
            close.addEventListener('click', () => setOverhang(false));
            head.append(title, close);
            const body = el('div', 'cad-dialog-body');
            const slider = el('input', 'cad-slider');
            slider.type = 'range';
            slider.min = '20';
            slider.max = '80';
            slider.value = String(overhang.angle);
            slider.setAttribute('aria-label', 'Steepest overhang printed without supports');
            slider.addEventListener('input', () => {
                overhang.angle = Number(slider.value);
                uniforms.uOverhangCos.value = Math.cos(THREE.MathUtils.degToRad(overhang.angle));
                overhang.key = '';
                render();
            });
            const list = el('dl', 'cad-params');
            const row = (label, value, hint, swatch) => {
                const item = el('div', 'cad-param');
                if (hint) item.title = hint;
                const cell = el('dd');
                cell.append(el('span', 'cad-param-value', value));
                const name = el('dt', '', label);
                if (swatch) name.prepend(el('span', `cad-swatch is-${swatch}`));
                item.append(name, cell);
                list.append(item);
            };
            const share = (part) => (stats.total ? ` (${((part / stats.total) * 100).toFixed(1)}%)` : '');
            row('Overhang angle', `${overhang.angle}\u00b0`, 'Steeper faces need supports. Most printers manage 45\u00b0');
            if (stats) {
                row('Needs support', `${(stats.support * 100).toFixed(0)} mm\u00b2${share(stats.support)}`, 'Down-facing area steeper than the overhang angle', 'support');
                row('On the build plate', `${(stats.contact * 100).toFixed(0)} mm\u00b2`, 'Flat area resting on the plate at the lowest point', 'contact');
            }
            body.append(slider, list, el('p', 'cad-dialog-note',
                'Printed as shown. Use the up button to try another way up.'));
            overhangPanel.replaceChildren(head, body);
        }
        afterRender.push(() => {
            if (!overhang.on) return;
            const key = meshes.filter((m) => isShown(m) && within(m)).map((m) => m.matrixWorld.elements.join()).join('|') + overhang.angle;
            if (key === overhang.key) return;
            overhang.key = key;
            overhang.stats = overhangAreas();
            const focused = overhangPanel.contains(document.activeElement) ? document.activeElement.className : null;
            drawOverhangPanel();
            if (focused) overhangPanel.querySelector(`.${focused.split(' ')[0]}`)?.focus();
        });
        escapes.push(() => {
            if (!overhang.on) return false;
            setOverhang(false);
            return true;
        });

        // Exploded view: each part (a component in an assembly, otherwise a
        // body) pushed out from the middle of the design, along the line from
        // there to its own middle, by the slider's amount. The parts' own
        // moves are kept; the explosion goes on top and comes off again.
        const explodePanel = host.querySelector('[data-cad-explode-panel]');
        const explode = { on: false, amount: 0, parts: [], view: null };
        const explodeItem = menuItem(inspectMenu, 'Exploded view', 'menuitemcheckbox', () => setExplode(!explode.on),
            'Pull the parts apart', icons.tools.explode, 'E');
        explodeItem.setAttribute('aria-checked', 'false');
        function explodeParts() {
            const groups = componentGroups.slice(1).filter((g) => g && g.children.length);
            const parts = groups.length > 1 ? groups : meshes.map((mesh) => mesh.parent).filter(Boolean);
            const box = new THREE.Box3();
            parts.forEach((part) => box.expandByObject(part));
            const middle = box.getCenter(new THREE.Vector3());
            const size = box.getSize(new THREE.Vector3()).length() || 1;
            return parts.map((part) => {
                const own = new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3());
                let away = own.clone().sub(middle);
                if (away.length() < size * 1e-3) away = new THREE.Vector3(0, 0, 0);
                // In the part's parent's coordinates, as its position is.
                const parentTurn = new THREE.Matrix3().setFromMatrix4(part.parent.matrixWorld).invert();
                return { part, direction: away.applyMatrix3(parentTurn), size };
            });
        }
        let applied = [];
        // Where a part would be without the exploded view, so that Reset
        // puts parts moved while exploded back where they started.
        explodedOffset = (part) => applied.find((entry) => entry.part === part)?.offset || null;
        // The most the slider pulls apart, in the parts' distances from the
        // middle (times 1.5).
        const EXPLODE_MOST = 5;
        // The corners of the box around each shown body, on the screen.
        function shownCorners() {
            const out = [];
            model.updateMatrixWorld(true);
            for (const mesh of meshes) {
                if (!isShown(mesh) || !within(mesh)) continue;
                if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                const { min, max } = mesh.geometry.boundingBox;
                for (let k = 0; k < 8; k++) {
                    out.push(new THREE.Vector3(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z).applyMatrix4(mesh.matrixWorld));
                }
            }
            return out;
        }
        function inView() {
            camera.updateMatrixWorld();
            return shownCorners().every((point) => {
                const p = point.project(camera);
                return Math.abs(p.x) <= 1.02 && Math.abs(p.y) <= 1.02 && (camera.isOrthographicCamera || Math.abs(p.z) <= 1);
            });
        }
        // How the view is zoomed and aimed, whichever way it is turned.
        const viewKey = () => [camera.isOrthographicCamera, camera.zoom, (camera.isOrthographicCamera ? camera.top : camera.position.distanceTo(controls.target)).toPrecision(5),
            ...controls.target.toArray().map((v) => v.toPrecision(5))].join();
        // Keeps parts that spread out in view, zooming out from the same
        // side; a view someone has zoomed in or moved is left alone.
        function followExplode(followed) {
            if (followed && !inView()) refit(true);
        }
        function applyExplode() {
            const followed = easing.on || explode.view === viewKey() || inView();
            moveExploded();
            if (explode.on) followExplode(followed);
            else if (explode.view) {
                // Together again: back in close, if this view was framed for
                // the parts pulled apart.
                if (easing.on || explode.view === viewKey()) refit(true);
                explode.view = null;
            }
            refreshSection();
        }
        function moveExploded() {
            applied.forEach(({ part, offset }) => part.position.sub(offset));
            applied = [];
            if (!explode.on || !explode.amount) { render(); return; }
            for (const { part, direction } of explode.parts) {
                const offset = direction.clone().multiplyScalar(explode.amount * 1.5);
                part.position.add(offset);
                applied.push({ part, offset });
            }
            if (selected) placePivot();
            render();
        }
        function setExplode(on) {
            if (on && !explode.on) {
                if (gaps.on) setGaps(false);
                model.updateMatrixWorld(true);
                explode.parts = explodeParts();
                if (explode.parts.length < 2) return;
            }
            explode.on = on;
            if (!on) explode.amount = 0;
            explodeItem.setAttribute('aria-checked', String(on));
            explodePanel.hidden = !on;
            if (on) {
                const head = el('div', 'cad-dialog-head');
                const title = el('span', 'cad-dialog-title');
                title.append(el('span', '', 'EXPLODED VIEW'));
                const close = button('cad-dialog-close', '&times;', 'Put the parts back together');
                close.addEventListener('click', () => setExplode(false));
                head.append(title, close);
                const body = el('div', 'cad-dialog-body');
                const slider = el('input', 'cad-slider');
                slider.type = 'range';
                slider.min = '0';
                slider.max = '1000';
                // Squared, so that small distances are still easy to set.
                const place = () => { slider.value = String(Math.round(Math.sqrt(explode.amount / EXPLODE_MOST) * 1000)); };
                slider.setAttribute('aria-label', 'How far apart');
                slider.addEventListener('input', () => {
                    explode.amount = (Number(slider.value) / 1000) ** 2 * EXPLODE_MOST;
                    applyExplode();
                });
                body.append(slider, el('p', 'cad-dialog-note',
                    `${explode.parts.length} parts pulled apart. Close to put them back.`));
                explodePanel.replaceChildren(head, body);
                if (!explode.amount) explode.amount = 0.4;
                place();
            }
            applyExplode();
        }
        escapes.push(() => {
            if (!explode.on) return false;
            setExplode(false);
            return true;
        });

        // Isolate: only the selection is drawn (and can be picked) until it
        // is switched off. The parts list's switches are left as they were.
        const isolateButton = tools.querySelector('[data-cad-isolate]');
        const hiddenForIsolate = [];
        beforeRender.push(() => {
            isolateButton.hidden = !(selected || isolated);
            if (!alone()) return;
            model.traverse((object) => {
                if (object.parent === picked || !object.visible || !(object.isMesh || object.isLineSegments || object.isLine)) return;
                if (object.parent === marks || object.parent === gapMarks || within(object)) return;
                object.visible = false;
                hiddenForIsolate.push(object);
            });
        });
        afterRender.push(() => {
            while (hiddenForIsolate.length) hiddenForIsolate.pop().visible = true;
        });
        function setIsolate(on) {
            isolated = on ? selected : null;
            isolateButton.setAttribute('aria-pressed', String(Boolean(isolated)));
            relabel(isolateButton, isolated ? 'Show all' : 'Isolate');
            isolateButton.title = isolated ? 'Show everything again (I)' : 'Show only the selection (I)';
            if (overhang.on) overhang.key = '';
            // Frame what is left, from where the view is now.
            refit();
            gaps.check(isShown);
        }
        isolateButton.addEventListener('click', () => setIsolate(!isolated && Boolean(selected)));
        escapes.push(() => {
            if (!isolated) return false;
            setIsolate(false);
            return true;
        });

        // The keys, which work while the pointer is over the viewer.
        function selectAll() {
            // The gap check takes all of them when none is picked.
            if (gaps.on) { gaps.back(); return; }
            const shown = [...everyBody, ...earlier].map(({ object }) => object).filter((object) => isShown(object) && within(object));
            viewLast = false;
            chosen.take([...new Set(shown.map(rowOf))]);
        }
        function toggleChosen() {
            // When the view was clicked after the browser, what was
            // clicked there stands for the body it is on. Its marks go, as
            // they would float in the air, and the body stays chosen so V
            // shows it again.
            const clicked = viewLast ? [...new Set(picks.map(({ object }) => rowOf(object.parent)).filter(Boolean))] : [];
            if (!chosen.toggle(clicked.length ? clicked : undefined)) return false;
            if (clicked.length) setPicks([]);
            return true;
        }
        // (Not under a drag that is going on.)
        const undo = () => { if (!gizmo.dragging) past.undo(); };
        const redo = () => { if (!gizmo.dragging) past.redo(); };
        designKeys = [
            { title: 'View', keys: { F: ['Fit what is selected, or all of it', fitShown], ...turning.keys } },
            {
                title: 'Inspect',
                keys: {
                    ...(measure.clearances && {
                        G: ['Tolerances', () => setGaps(!gaps.on)],
                        H: ['Labels, while Tolerances is open', () => { if (!gaps.on) return false; gaps.toggleLabels(); return true; }],
                    }),
                    S: ['Section analysis', () => setSection(!cut.plane)],
                    O: ['Overhangs', () => setOverhang(!overhang.on)],
                    E: ['Exploded view', () => setExplode(!explode.on)],
                },
            },
            {
                title: 'Selection',
                keys: {
                    'Ctrl+A': ['Select all that is shown', selectAll],
                    V: ['Hide or show the selected', toggleChosen],
                    I: ['Isolate the selected, or show all', () => { if (!selected && !isolated) return false; setIsolate(!isolated); return true; }],
                    'Ctrl+Z': ['Undo', undo],
                    'Ctrl+Shift+Z': ['Redo', redo],
                    'Ctrl+Y': ['Redo', redo],
                },
            },
        ];
        others.mouse = [
            { title: 'Mouse', keys: { Click: ['Measure a face, an edge or a point'], 'Double click': ['Pick up a part to move'],
                'Shift+Drag right': ['Select the bodies inside a box'], 'Shift+Drag left': ['Select the bodies it touches'], ...TURNING, 'Shift+Drag': null, 'Ctrl+Drag': ['Move the view'] } },
            { title: `Mouse in the ${app.pane || 'Browser'} list`, keys: { 'Shift+Click': ['Select all from the last one to here'], 'Ctrl+Click': ['Add one, or take it out'] } },
        ];
        help.again();

        // The cube is drawn as big as the page has the rest (`--cad-scale`).
        let cubeSize = 0;
        const CUBE = 168;
        function resize() {
            const scale = Number.parseFloat(getComputedStyle(stage).getPropertyValue('--cad-scale')) || 1;
            if (cubeSize !== Math.round(CUBE * scale)) {
                cubeSize = Math.round(CUBE * scale);
                cubeRenderer.setSize(cubeSize, cubeSize);
            }
            const width = stage.clientWidth;
            const height = stage.clientHeight;
            if (!width || !height) return;
            renderer.setSize(width, height);
            perspective.aspect = width / height;
            perspective.updateProjectionMatrix();
            sizeOrthographic(orthographic.top);
            render();
        }
        const observer = new ResizeObserver(resize);
        observer.observe(stage);
        // The toolbar takes as many rows as its buttons need, which depends on
        // the width, the font and what is selected, so the view cube (and what
        // is under it) goes below wherever it ends.
        const toolbar = new ResizeObserver(() => stage.style.setProperty('--cad-tools-end', `${tools.offsetTop + tools.offsetHeight}px`));
        toolbar.observe(tools);
        cleanups.push(() => toolbar.disconnect());
        cleanups.push(() => observer.disconnect());
        // Round faces with enough sides, for the finished bodies and for those
        // of the step that the timeline is at.
        const rounder = { redraw: () => render(), done() { overhang.key = ''; gaps.again(); render(); } };
        const [finished, rolled] = [rounding(rounder), rounding(rounder)];
        cleanups.push(() => { finished.stop(); rolled.stop(); });
        finished.take(everyBody.map(({ object }) => object), isShown);
        resize();
        fit(from?.direction, from?.up);
        spaceMouse(view, stop.signal);

        // What each face is exactly (a cylinder of this radius, ...), for
        // measuring, worked out once the design is on screen.
        if (design.exactFaces) {
            const later = setTimeout(() => {
                design.exactFaces().then((found) => {
                    if (destroyed || !found) return;
                    for (const mesh of meshes) mesh.userData.surfaces = (mesh.userData.source?.copy?.of ?? mesh.userData.source)?.faceSurfaces || mesh.userData.surfaces;
                    gaps.again();
                }).catch(() => { /* measuring still reads the display mesh */ });
            }, 200);
            cleanups.push(() => clearTimeout(later));
        }

        // The bodies that were hidden when the file was saved, where it takes a
        // while to work them out: they join the browser switched off.
        if (design.loadHidden) {
            const later = setTimeout(() => {
                design.loadHidden({ ahead: true }).then((found) => {
                    if (destroyed || !found) return;
                    const fresh = bodyLists.flatMap((list) => list.fill());
                    for (const { body, object } of fresh) {
                        if (rolledReplaces?.(body)) markRolled(object);
                    }
                    finished.take(fresh.map(({ object }) => object), isShown);
                    dressed = -1;
                    overhang.key = '';
                    counted();
                    changed();
                }).catch(() => { /* their names are still listed */ });
            }, 200);
            cleanups.push(() => clearTimeout(later));
        }

        // The timeline rolled back: sketches made after the marker hidden,
        // and, where the reader knows how the model looked then, the bodies
        // it replaces hidden and that model drawn in their place.
        const rolledSketches = new Map();
        const rolledBodies = new Map();
        const rolledObjects = [];
        let rolledReplaces = null;
        function markRolled(object) {
            rolledBodies.set(object, object.visible);
            object.visible = false;
            rows.get(object)?.classList.add('is-rolled');
        }
        function rollSketches(later) {
            for (const [object, was] of rolledSketches) object.visible = was;
            rolledSketches.clear();
            for (const name of later) {
                const object = sketchesByName.get(name);
                if (!object || rolledSketches.has(object)) continue;
                rolledSketches.set(object, object.visible);
                object.visible = false;
            }
            changed();
        }
        // `step` is the one the marker is at, or null at the end.
        function rollBodies(list, replaces, step = null) {
            rolledStep = step;
            for (const object of rolledObjects) {
                object.removeFromParent();
                const at = meshes.indexOf(object.children[0]);
                if (at >= 0) meshes.splice(at, 1);
                letGo(object);
            }
            rolled.stop();
            rolledObjects.length = 0;
            earlier = [];
            for (const [object, was] of rolledBodies) {
                object.visible = was;
                rows.get(object)?.classList.remove('is-rolled');
            }
            rolledBodies.clear();
            rolledReplaces = list ? replaces : null;
            if (isolated) setIsolate(false);
            if (list) {
                // As the editors list only what exists at the marker, the
                // bodies it replaces are dimmed in the browser.
                for (const { body, object } of everyBody) {
                    if (replaces(body)) markRolled(object);
                }
                // Saved hidden stays hidden, unless all of it was (as for
                // the finished model).
                const allOff = list.length && list.every(({ body }) => body.hidden);
                for (const { component, body } of list) {
                    const object = bodyObject(body, body.name || 'Body', paint);
                    if (body.hidden && !allOff) object.visible = false;
                    (componentGroups[component] || model).add(object);
                    rolledObjects.push(object);
                    earlier.push({ component, body, object });
                    meshes.push(object.children[0]);
                }
                rolled.take(rolledObjects, isShown);
            }
            // The new bodies take the current style, section and overhang.
            dressed = -1;
            overhang.key = '';
            if (destroyed) return;
            if (selected) select(null);
            gaps.back();
            changed();
        }
        cleanups.push(() => rollBodies(null));

        return {
            rollSketches,
            rollBodies,
            // Sketches that arrive after the design (Onshape's), or word that
            // they couldn't be read; `tell` hears how many there are.
            sketchesArrived(list, failed, tell) {
                lateSketches?.whenCounted(tell);
                lateSketches?.arrived(list, failed);
            },
            planesArrived,
            // Lights up the named sketch, or clears the light when there's none.
            pick(name) {
                picked.clear();
                const sketch = name && sketchesByName.get(name);
                if (sketch) {
                    const line = new THREE.LineSegments(sketch.geometry, paint(new THREE.LineBasicMaterial({ depthTest: false }), 'picked'));
                    line.userData = sketch.userData;
                    line.renderOrder = 10;
                    picked.add(line);
                }
                render();
                return Boolean(sketch);
            },
        };
    }

    // A read-only dialog in the feature dialog's place: a title, rows of
    // label, value and (on hover) what it is, any extra nodes, and a note.
    function showSheet({ icon, title, name, rows = [], nodes = [], note }) {
        clearStep();
        const head = el('div', 'cad-dialog-head');
        const heading = el('span', 'cad-dialog-title');
        heading.innerHTML = icon;
        heading.append(el('span', '', title.toUpperCase()), el('span', 'cad-dialog-name', name));
        const close = button('cad-dialog-close', '&times;', 'Close');
        close.addEventListener('click', () => hideFeature());
        head.append(heading, close);
        const body = el('div', 'cad-dialog-body');
        if (rows.length) {
            const list = el('dl', 'cad-params cad-sheet');
            for (const [label, value, hint] of rows) {
                const row = el('div', 'cad-param');
                if (hint) row.title = hint;
                const cell = el('dd');
                cell.append(el('span', 'cad-param-value', value));
                row.append(el('dt', '', label), cell);
                list.append(row);
            }
            body.append(list);
        }
        body.append(...nodes);
        if (note) body.append(el('p', 'cad-dialog-note', note));
        dialog.replaceChildren(head, body);
        dialog.hidden = false;
    }

    // The picture saved with the design, made once into a URL that
    // goes when the viewer does.
    let pictureUrl = null;
    function showPicture() {
        const image = el('img', 'cad-picture');
        image.src = pictureUrl;
        image.alt = 'The picture saved with the design';
        showSheet({ icon: icons.tree.picture, title: 'Saved picture', name: 'from the file', nodes: [image],
            note: app.name === 'Fusion' ? 'Saved by Fusion with the design.' : 'Saved with the file.' });
    }

    // What a step did: its settings and parameters, read-only.
    function showFeature(step, lit) {
        const head = el('div', 'cad-dialog-head');
        const title = el('span', 'cad-dialog-title');
        title.innerHTML = icons.steps[step.kind];
        title.append(el('span', '', step.title.toUpperCase()), el('span', 'cad-dialog-name', step.name));
        const close = button('cad-dialog-close', '&times;', 'Close');
        close.addEventListener('click', () => hideFeature());
        head.append(title, close);

        const body = el('div', 'cad-dialog-body');
        if (step.settings.length) {
            const list = el('dl', 'cad-params cad-settings');
            for (const [label, value] of step.settings) {
                const row = el('div', 'cad-param');
                const cell = el('dd');
                cell.append(el('span', 'cad-param-value cad-setting', value));
                row.append(el('dt', '', label), cell);
                list.append(row);
            }
            body.append(list);
        }
        if (step.parameters.length) {
            const list = el('dl', 'cad-params');
            for (const parameter of step.parameters) {
                const row = el('div', 'cad-param');
                const value = el('dd');
                value.append(el('span', 'cad-param-value', parameter.expression), el('span', 'cad-param-name', parameter.name));
                row.append(el('dt', '', parameter.label), value);
                list.append(row);
            }
            body.append(list);
        } else {
            body.append(el('p', 'cad-dialog-empty', step.sketch && step.kind === 'sketch'
                ? 'This sketch has no dimensions.'
                : 'This feature has no numeric parameters.'));
        }
        const notes = [];
        if (lit) notes.push('Lit up in the canvas.');
        if (app.featureNote) notes.push(app.featureNote(step));
        if (notes.length) body.append(el('p', 'cad-dialog-note', notes.join(' ')));
        dialog.replaceChildren(head, body);
        dialog.hidden = false;
    }

    let clearStep = () => {};
    // Set by the scene when the timeline is loaded on request.
    let timelineArrived = null;
    function hideFeature() {
        if (dialog.hidden) return false;
        dialog.hidden = true;
        clearStep();
        return true;
    }
    escapes.push(hideFeature);

    // A timeline that costs a request (Onshape's feature list) is asked for
    // as the design opens, or waits for a click where the app says so; then
    // it is drawn as any other.
    function timelineOnRequest(design, viewer, summarize) {
        const bar = host.querySelector('[data-cad-timeline]');
        const label = bar.querySelector('[data-cad-step]');
        const load = button('cad-load-timeline', '', app.timelineButtonTitle || 'Load the timeline');
        load.removeAttribute('aria-label');
        load.textContent = app.timelineButton || 'Load the timeline';
        decorate(load, icons.tools.list);
        label.replaceChildren(load);
        bar.hidden = false;
        label.hidden = false;
        load.addEventListener('click', async () => {
            load.disabled = true;
            load.classList.add('is-busy');
            relabel(load, 'Loading…');
            try {
                const answer = await design.loadTimeline();
                if (destroyed) return;
                const steps = Array.isArray(answer) ? answer : answer.steps;
                design.timeline = steps;
                label.replaceChildren();
                label.hidden = true;
                summarize();
                viewer?.sketchesArrived(answer.sketches || [], Boolean(answer.sketchesFailed), summarize);
                viewer?.planesArrived(answer.planes);
                timelineArrived?.(steps);
                timeline(steps, viewer, design);
            } catch (error) {
                if (destroyed) return;
                viewer?.sketchesArrived([], true, summarize);
                load.disabled = false;
                load.classList.remove('is-busy');
                relabel(load, app.timelineButton || 'Load the timeline');
                label.append(` Couldn't load it: ${error.body?.message || error.message}`);
            }
        });
        if (!app.timelineOnClick) load.click();
    }

    function timeline(steps, viewer, design) {
        const bar = host.querySelector('[data-cad-timeline]');
        const track = bar.querySelector('[data-cad-steps]');
        const label = bar.querySelector('[data-cad-step]');
        bar.hidden = !steps.length;
        if (!steps.length) return;
        let current = null;
        clearStep = () => {
            current?.classList.remove('is-current');
            current = null;
            viewer?.pick(null);
        };
        const items = [];
        steps.forEach((step, k) => {
            const item = button(`cad-step is-${step.kind}`, icons.steps[step.kind], `${step.name} (step ${k + 1} of ${steps.length})`);
            item.addEventListener('click', () => {
                if (current === item) { hideFeature(); return; }
                current?.classList.remove('is-current');
                current = item;
                item.classList.add('is-current');
                item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                // A sketch lights itself up; other features the profile
                // they name.
                const lit = viewer ? viewer.pick(step.sketch ? step.name : step.profile || null) : false;
                showFeature(step, lit);
            });
            track.append(item);
            items.push(item);
        });
        // One row that scrolls sideways; a plain mouse wheel scrolls it too.
        track.addEventListener('wheel', (event) => {
            if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
            if (track.scrollWidth <= track.clientWidth) return;
            event.preventDefault();
            track.scrollLeft += event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
        }, { passive: false });
        historyMarker(steps, viewer, design, track, items);
        cleanups.push(fadeEdges(track));
    }

    // The history marker: dragged back along the timeline (or moved by
    // the buttons beside it or the arrow keys), it shows the design as it
    // was after that step. Steps after it are dimmed and sketches made after
    // it hidden; where the reader can say how the model looked then (a
    // FreeCAD file keeps each feature's shape, Onshape can be asked), the
    // model rolls back too, once the marker stops.
    function historyMarker(steps, viewer, design, track, items) {
        const total = steps.length;
        if (!viewer || !total || design?.noRollback) return;
        const row = el('div', 'cad-timeline-row');
        track.replaceWith(row);
        const play = el('div', 'cad-play');
        let at = total;
        const controls = [
            ['first', 'Back to the start (Home)', () => 0],
            ['back', 'One step back (←)', () => at - 1],
            ['forward', 'One step forward (→)', () => at + 1],
            ['last', 'To the end (End)', () => total],
        ].map(([name, title, to]) => {
            const control = button('cad-play-button', icons.play[name], title);
            control.addEventListener('click', () => { stop(); go(to(), true); });
            play.append(control);
            return control;
        });
        // Playing asks for every step in turn, so not where each costs a
        // request (Onshape's).
        const player = design?.loadTimeline ? null : button('cad-play-button', '', '');
        if (player) {
            controls[1].after(player);
            player.addEventListener('click', () => (playing ? stop() : start()));
        }
        const gone = new AbortController();
        cleanups.push(() => gone.abort());
        const speed = player && speedMenu({ opener: player, holder: play, escapes, signal: gone.signal });
        // The strip above the steps, where the marker's head runs: pressed, the
        // marker comes there. It shows where that would be as it is pointed at.
        const rail = el('div', 'cad-track');
        const strip = el('div', 'cad-strip');
        const ghost = el('span', 'cad-ghost');
        strip.setAttribute('aria-hidden', 'true');
        ghost.hidden = true;
        strip.append(ghost);
        rail.append(track, strip);
        row.append(play, rail);
        const marker = el('span', 'cad-marker');
        marker.tabIndex = 0;
        marker.title = 'Drag back to see the design as it was';
        marker.setAttribute('role', 'slider');
        marker.setAttribute('aria-label', 'History marker');
        marker.setAttribute('aria-valuemin', '0');
        marker.setAttribute('aria-valuemax', String(total));
        let token = 0;
        let pending = null;
        // Said over the model's corner, so nothing moves when it comes and goes.
        const note = host.querySelector('[data-cad-step-note]');
        const say = (text) => {
            showText(note, text);
            note.hidden = !text;
        };
        const place = (k) => {
            at = Math.max(0, Math.min(total, k));
            // Moving the marker in the page takes the keyboard focus off it.
            const focused = document.activeElement === marker;
            track.insertBefore(marker, items[at] || null);
            if (focused) marker.focus({ preventScroll: true });
            items.forEach((item, i) => item.classList.toggle('is-rolled', i >= at));
            marker.setAttribute('aria-valuenow', String(at));
            marker.setAttribute('aria-valuetext', at === total ? 'The end of the history' : `After step ${at} of ${total}`);
            const lost = controls.includes(document.activeElement);
            controls[0].disabled = controls[1].disabled = at === 0;
            controls[2].disabled = controls[3].disabled = at === total;
            // A button that just turned itself off hands the keys to the marker.
            if (lost && document.activeElement?.disabled) marker.focus({ preventScroll: true });
            // Scrolled into view within the timeline only, never the page.
            const strip = track.getBoundingClientRect();
            const bar = marker.getBoundingClientRect();
            // (Clear of where its edges fade.)
            const clear = Number.parseFloat(getComputedStyle(track).scrollPaddingLeft) || 12;
            if (bar.left < strip.left + clear) track.scrollLeft -= strip.left + clear - bar.left;
            else if (bar.right > strip.right - clear) track.scrollLeft += bar.right - strip.right + clear;
        };
        // Sketches follow the marker as it moves; the model (meshing, or a
        // request) waits until it settles.
        // Answers once the model shows that step: true, or false if it couldn't
        // or something else was asked for since.
        const go = async (k, settle, wait = 200) => {
            place(k);
            // (By name: a sketch, or a drawing such as FreeCAD's Draft
            // shapes, made after the marker.)
            viewer.rollSketches(steps.slice(at).map((step) => step.name));
            clearTimeout(pending);
            const mine = ++token;
            if (at === total) {
                viewer.rollBodies(null);
                say('');
                return true;
            }
            const where = `Step ${at} of ${total}${at ? `: ${steps[at - 1].name}` : ''}.`;
            if (!design?.rollback) {
                say(`${where} ${app.rollbackNote || 'Only sketches roll back in this file.'}`);
                return true;
            }
            if (!settle) { say(where); return false; }
            say(playing ? where : `${where} Loading…`);
            await new Promise((resolve) => { pending = setTimeout(resolve, wait); });
            if (destroyed || mine !== token) return false;
            try {
                const state = await design.rollback(at);
                if (destroyed || mine !== token) return false;
                viewer.rollBodies(state.bodies, state.replaces, at);
                say(state.note ? `${where} ${state.note}` : where);
                return true;
            } catch (error) {
                if (destroyed || mine !== token) return false;
                say(`${where} Couldn't load this step: ${error.body?.message || error.message}.`);
                return false;
            }
        };
        // Played as the editors do: a step at a time from the marker, or from
        // the start when it is at the end. A long history goes faster, and a
        // step that takes longer to work out is waited for. Past EVERY_STEP
        // times the usual speed, steps are passed over to keep up instead: they
        // come faster than a screen shows them.
        let playing = null;
        const pace = Math.max(150, Math.min(600, 30000 / total));
        const showPlaying = () => {
            if (!player) return;
            player.innerHTML = playing ? icons.play.pause : icons.play.play;
            const does = playing ? 'Pause' : 'Play the history';
            player.title = `${does} (right-click for speed)`;
            player.setAttribute('aria-label', does);
            // Read out where it stops, not every step on the way.
            note.setAttribute('aria-live', playing ? 'off' : 'polite');
        };
        const stop = () => {
            if (!playing) return;
            playing = null;
            showPlaying();
        };
        const start = async () => {
            const mine = playing = {};
            showPlaying();
            let next = at === total ? 0 : at + 1;
            // How many steps it is behind. The first isn't counted: a design
            // may have to get ready for it.
            let behind = 0;
            for (let first = true; ; first = false) {
                const each = pace / speed();
                const began = performance.now();
                const [shown] = await Promise.all([go(next, true, 0), new Promise((resolve) => { setTimeout(resolve, Math.max(each, FRAME)); })]);
                if (destroyed || playing !== mine) return;
                if (!shown || at === total) break;
                let by = 1;
                if (speed() > EVERY_STEP && !first) {
                    behind += (performance.now() - began) / each;
                    by = Math.max(1, Math.min(LEAP * total, behind) | 0);
                    behind = Math.min(1, Math.max(0, behind - by));
                }
                next = Math.min(total, at + by);
            }
            stop();
        };
        showPlaying();
        cleanups.push(() => { clearTimeout(pending); token++; playing = null; });
        // How many steps are before a place on the screen.
        const stepsBefore = (x) => items.filter((item) => {
            const box = item.getBoundingClientRect();
            return box.left + box.width / 2 < x;
        }).length;
        const point = (x) => {
            const k = stepsBefore(x);
            ghost.hidden = k === at;
            strip.classList.toggle('is-marker', k === at);
            if (k === at) return;
            const edge = k < total ? items[k].getBoundingClientRect().left : items[total - 1].getBoundingClientRect().right;
            ghost.style.left = `${edge - strip.getBoundingClientRect().left}px`;
        };
        strip.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') point(event.clientX); });
        strip.addEventListener('pointerleave', () => { ghost.hidden = true; });
        strip.addEventListener('wheel', (event) => {
            if (event.ctrlKey || track.scrollWidth <= track.clientWidth) return;
            event.preventDefault();
            const by = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
            track.scrollLeft += event.deltaMode === 1 ? by * 16 : by;
            point(event.clientX);
        }, { passive: false });
        // The marker moves in the page as it is dragged, which would drop
        // pointer capture, so the drag is followed on the window.
        const drag = (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            stop();
            marker.focus();
            marker.classList.add('is-dragging');
            ghost.hidden = true;
            const held = new AbortController();
            const move = (moved) => {
                const k = stepsBefore(moved.clientX);
                if (k !== at) go(k, Boolean(design?.rollbackLive));
            };
            const up = () => {
                held.abort();
                marker.classList.remove('is-dragging');
                if (!destroyed) go(at, true);
            };
            window.addEventListener('pointermove', move, { signal: held.signal });
            window.addEventListener('pointerup', up, { signal: held.signal });
            window.addEventListener('pointercancel', up, { signal: held.signal });
            cleanups.push(() => held.abort());
            if (event.currentTarget === strip) move(event);
        };
        // What the keys do once the marker has them: the step each goes to.
        const MARKER = {
            Left: ['One step back', () => at - 1],
            Right: ['One step forward', () => at + 1],
            Home: ['To the start', () => 0],
            End: ['To the end', () => total],
        };
        others.timeline = { title: 'Timeline, after a click on its marker', keys: MARKER };
        if (player) others.mouse[0].keys['Right click'] = ['Play speed, on the play button'];
        help.again();
        marker.addEventListener('pointerdown', drag);
        strip.addEventListener('pointerdown', drag);
        marker.addEventListener('keydown', (event) => {
            const to = MARKER[nameOf(event.key)]?.[1]();
            if (to === undefined) return;
            event.preventDefault();
            event.stopPropagation();
            stop();
            go(to, true);
        });
        place(total);
    }

    return handle;
}
