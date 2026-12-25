import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { el } from './dom.js';
import { light } from './light.js';
import { bodyObject, letGo } from './objects.js';
import { turner } from './turn.js';
import { standing } from './up.js';

const HOME = new THREE.Vector3(1, 0.8, 1).normalize();
// The view is fitted anew when the design has grown by this share.
const GROWN = 1.05;

// Draws the bodies of a big file as they get ready, in `stage`, until the whole
// design is. It is only for looking: it can be turned, and that is all. Gives
// add(bodies, { upAxis }), and stop(), which takes it away and gives how it was
// looked at, as { direction, up }, or null where nobody turned it.
export function earlyView(stage, paint) {
    let parts = null;
    const start = () => {
        const three = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setClearColor(0x000000, 0);
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        const box = el('div', 'cad-early');
        box.append(renderer.domElement);
        stage.prepend(box);
        stage.classList.add('is-early');
        const lights = light(three, renderer);
        const controls = new OrbitControls(camera, renderer.domElement);
        const model = new THREE.Group();
        three.add(model);
        const gone = new AbortController();
        const made = { three, camera, renderer, box, lights, controls, model, gone, sphere: new THREE.Sphere(new THREE.Vector3(), 0), up: null, turned: false };
        turner({ camera, target: controls.target, up: camera.up.clone(), begin() { made.turned = true; }, redraw: render })
            .listen(renderer.domElement, controls, gone.signal);
        controls.addEventListener('start', () => { made.turned = true; });
        controls.addEventListener('change', render);
        made.observer = new ResizeObserver(() => { size(); render(); });
        made.observer.observe(stage);
        return made;
    };
    function render() {
        if (!parts) return;
        const { three, camera, renderer, lights, sphere } = parts;
        lights.aim(camera, sphere.center, sphere.radius || 1);
        renderer.render(three, camera);
    }
    function size() {
        if (!parts) return;
        const { camera, renderer, sphere } = parts;
        const { clientWidth: width, clientHeight: height } = stage;
        if (!width || !height) return;
        renderer.setSize(width, height);
        // The design fits whichever way the stage is narrower.
        const half = (sphere.radius || 1) * 1.05 * Math.max(1, height / width);
        [camera.left, camera.right, camera.top, camera.bottom] = [(-half * width) / height, (half * width) / height, half, -half];
        camera.updateProjectionMatrix();
    }
    function fit(sphere) {
        const { camera, controls } = parts;
        const away = camera.position.clone().sub(controls.target);
        const from = parts.turned ? away.normalize() : HOME;
        parts.sphere.copy(sphere);
        camera.near = sphere.radius / 1000;
        camera.far = sphere.radius * 20;
        controls.target.copy(sphere.center);
        camera.position.copy(sphere.center).addScaledVector(from, sphere.radius * 4);
        size();
        controls.update();
    }
    return {
        add(bodies, { upAxis } = {}) {
            // Without WebGL nothing is drawn early, and what follows says why.
            if (parts === false) return;
            try {
                parts ||= start();
            } catch {
                parts = false;
                return;
            }
            const { model } = parts;
            for (const body of bodies) model.add(bodyObject(body, body.name, paint));
            const { turn } = standing(upAxis) || standing('z');
            model.rotation.set(turn[0], 0, turn[1]);
            model.updateMatrixWorld(true);
            const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
            const grown = sphere.radius > parts.sphere.radius * GROWN || sphere.center.distanceTo(parts.sphere.center) > parts.sphere.radius * (GROWN - 1);
            if (grown || parts.up !== upAxis) fit(sphere);
            parts.up = upAxis;
            render();
        },
        stop() {
            if (!parts) return null;
            const { model, observer, controls, gone, lights, renderer, box, camera, turned } = parts;
            const from = turned ? { direction: camera.position.clone().sub(controls.target), up: camera.up.clone() } : null;
            parts = false;
            observer.disconnect();
            gone.abort();
            controls.dispose();
            letGo(model);
            lights.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            box.remove();
            stage.classList.remove('is-early');
            return from;
        },
    };
}
