import * as THREE from 'three';

// How a SpaceMouse moves a view. The viewer and the board in 3D each give one:
//
//   camera      the camera in use, perspective or orthographic
//   target      the point it looks at and turns about, which moves with it
//   up          the way that is up in the design, however the view is tilted
//   bounds()    a sphere around what is drawn
//   under(ray)  the first point on what is drawn, or null
//   element     what the wheel is kept from while the SpaceMouse moves the view
//   begin()     it starts to move, so anything else that turns it stops (the
//               mouse says so too, see ../turn.js)
//   redraw()    draws it, once the camera has been moved
//   fit()       shows all of it again

const halfFov = (camera) => THREE.MathUtils.degToRad(camera.fov) / 2;

// How high the view is at the point it turns about, in the design's units.
export const heightOf = ({ camera, target }) => (camera.isOrthographicCamera
    ? (camera.top - camera.bottom) / camera.zoom
    : 2 * Math.tan(halfFov(camera)) * camera.position.distanceTo(target));

const screenUp = (camera) => new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

// Moves the view at `speeds` (see speedsOf) for `seconds`. It is free: it goes
// over the top and tilts, and the model turns about the screen's own axes.
export function move(view, speeds, seconds) {
    const { camera, target } = view;
    const [right, above, nearer, ...turns] = speeds.map((speed) => speed * seconds);
    const height = heightOf(view);
    let distance = camera.position.distanceTo(target);

    // The model turning one way is the camera going round it the other way.
    const about = new THREE.Vector3(...turns);
    const angle = about.length();
    if (angle > 0) {
        camera.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(about.divideScalar(angle), -angle)).normalize();
    }
    const closer = Math.exp(-nearer);
    if (camera.isOrthographicCamera) {
        camera.zoom /= closer;
        camera.updateProjectionMatrix();
    } else distance *= closer;

    target.add(new THREE.Vector3(-right * height, -above * height, 0).applyQuaternion(camera.quaternion));
    camera.position.set(0, 0, distance).applyQuaternion(camera.quaternion).add(target);
    settle(view);
}

// What turns the view next goes by the camera's up, so that is kept as it is
// on screen. One that is level has the design's own, or its opposite where the
// design is upside down.
export function settle(view) {
    const { camera, up } = view;
    const lean = leanOf(view);
    if (lean === null || Math.abs(lean) > 1e-4) camera.up.copy(screenUp(camera));
    else camera.up.copy(up).multiplyScalar(isOver(view) ? -1 : 1);
    camera.updateMatrixWorld();
}

// ---- for 3Dconnexion's driver ----
//
// It works out the moves itself: it asks where the camera is and says where it
// goes, in matrices with the columns one after another, as three.js has them.
// It is told that Y is up, so where Z is, all of it is turned on the way.

const Y = new THREE.Vector3(0, 1, 0);
const standing = ({ up }) => new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, Y));

export function affineOf(view) {
    view.camera.updateMatrixWorld();
    return standing(view).multiply(view.camera.matrixWorld).toArray();
}
export function boundsOf(view) {
    const { center, radius } = view.bounds();
    const [x, y, z] = center.clone().applyMatrix4(standing(view)).toArray();
    return [x - radius, y - radius, z - radius, x + radius, y + radius, z + radius];
}
// Half the width and height of an orthographic view, and how far it goes.
export function extentsOf({ camera }) {
    const [wide, high] = [(camera.right - camera.left) / 2 / camera.zoom, (camera.top - camera.bottom) / 2 / camera.zoom];
    return [-wide, -high, -camera.far, wide, high, -camera.near];
}
export function frustumOf({ camera }) {
    const high = camera.near * Math.tan(halfFov(camera));
    return [-high * camera.aspect, high * camera.aspect, -high, high, camera.near, camera.far];
}
export const fovOf = ({ camera }) => halfFov(camera) * 2;

// What the driver's ray from `from` meets, or null.
export function hitOf(view, from, direction) {
    const back = standing(view).invert();
    const ray = new THREE.Ray(vector(from).applyMatrix4(back), vector(direction).transformDirection(back));
    const hit = view.under(ray);
    return hit ? hit.clone().applyMatrix4(standing(view)).toArray() : null;
}
const vector = (list) => new THREE.Vector3().fromArray(list);
const numbers = (list, count) => Array.isArray(list) && list.length >= count && list.slice(0, count).every(Number.isFinite);

// Puts the camera where the driver says. `pivot` is what it turns about, if it
// said, and the camera then looks at the point in front of it that is as far.
export function place(view, { affine, extents, pivot }) {
    const { camera, target } = view;
    const distance = camera.position.distanceTo(target);
    if (numbers(affine, 16)) {
        const matrix = standing(view).invert().multiply(new THREE.Matrix4().fromArray(affine));
        const [position, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
        matrix.decompose(position, turn, size);
        camera.position.copy(position);
        camera.quaternion.copy(turn);
    }
    if (camera.isOrthographicCamera && numbers(extents, 6)) {
        const zoom = (camera.top - camera.bottom) / (extents[4] - extents[1]);
        if (zoom > 0 && Number.isFinite(zoom)) camera.zoom = zoom;
        camera.updateProjectionMatrix();
        // One that isn't about its middle is the camera moved sideways.
        camera.translateX((extents[0] + extents[3]) / 2);
        camera.translateY((extents[1] + extents[4]) / 2);
    }
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const about = numbers(pivot, 3) ? vector(pivot).applyMatrix4(standing(view).invert()) : target.clone();
    const depth = about.sub(camera.position).dot(ahead);
    target.copy(camera.position).addScaledVector(ahead, depth > distance * 1e-3 ? depth : distance);
    settle(view);
}

// How near to straight up or down no way is level: a fifth of a degree, which
// nobody sees.
const POLE = 0.003;

// Whether the design is upside down on screen.
export const isOver = ({ camera, up }) => screenUp(camera).dot(up) < -POLE;

// How far the view is tilted sideways, in radians, from the nearer of the two
// ways it is level: the design standing up, or upside down. Null at a pole.
export function leanOf({ camera, up }) {
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const level = up.clone().projectOnPlane(ahead);
    if (level.length() < POLE) return null;
    level.normalize();
    const now = screenUp(camera);
    const tilt = Math.atan2(ahead.dot(level.clone().cross(now)), level.dot(now));
    return Math.abs(tilt) > Math.PI / 2 ? tilt - Math.sign(tilt) * Math.PI : tilt;
}
