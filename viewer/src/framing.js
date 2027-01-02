import * as THREE from 'three';

// Where a camera goes to have some points fill the view, seen from the side they are seen
// from now: only how near it is and what it is aimed at change.

// How much more than the points themselves the view has room for.
const MARGIN = 1.15;

/**
 * For `points`, in a view `aspect` times as wide as it is high: { target, half, distance }.
 * `target` is the middle of them on screen, `half` what an orthographic camera has to have
 * from there to the top, and `distance` how far off a perspective one has to be, where
 * `slope` is the tangent of half its angle. Null without points.
 */
export function framing({ quaternion }, points, { aspect, slope }) {
    const [right, up, back] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((axis) => new THREE.Vector3(...axis).applyQuaternion(quaternion));
    const box = new THREE.Box3();
    const seen = points.map((point) => new THREE.Vector3(point.dot(right), point.dot(up), point.dot(back)));
    for (const point of seen) box.expandByPoint(point);
    if (box.isEmpty()) return null;
    const middle = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    // (Something flat that is seen edge on, or a single point, still has a size.)
    const least = Math.max(size.length() / 20, 1e-6);
    const half = Math.max(size.y / 2, size.x / 2 / aspect, least) * MARGIN;
    // What is nearer looks bigger, so each point has its own say.
    const distance = seen.reduce((far, { x, y, z }) => Math.max(far, z - middle.z + (Math.max(Math.abs(y - middle.y), Math.abs(x - middle.x) / aspect) / slope) * MARGIN), (least * MARGIN) / slope);
    const target = right.multiplyScalar(middle.x).addScaledVector(up, middle.y).addScaledVector(back, middle.z);
    return { target, half, distance };
}

/** The corners of what `objects` have drawn in them, each in a box of its own. */
export function boxCorners(objects) {
    const out = [];
    for (const object of objects) {
        const { geometry } = object;
        if (!geometry) continue;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        for (let k = 0; k < 8; k++) {
            const corner = new THREE.Vector3(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z).applyMatrix4(object.matrixWorld);
            if (Number.isFinite(corner.x + corner.y + corner.z)) out.push(corner);
        }
    }
    return out;
}

/**
 * Which way a camera is turned, in numbers that it can ease to from `from`, which are another's:
 * of the two ways to write it, the one that is the short way round.
 */
export function poseOf({ quaternion }, from = null) {
    const pose = quaternion.toArray();
    return from && pose.reduce((sum, value, k) => sum + value * from[k], 0) < 0 ? pose.map((value) => -value) : pose;
}

/** Puts a camera `far` from `target`, turned as those numbers say, or some on the way to them. */
export function setPose(camera, target, far, pose) {
    camera.quaternion.fromArray(pose).normalize();
    camera.position.set(0, 0, far).applyQuaternion(camera.quaternion).add(target);
}

/** How many times as long a view takes to get from one to the other: longer for a big turn. */
export const slowerFor = (from, to) => {
    const angle = 2 * Math.acos(Math.min(1, Math.abs(from.reduce((sum, value, k) => sum + value * to[k], 0))));
    return 1 + Math.min(1, angle / Math.PI);
};

/**
 * Sets `lens`, a perspective camera, to show what `camera` does with less perspective or
 * more: `slope` is half the height of what it sees over how far off that is, and next to
 * none of it looks orthographic. It goes further off for that, so that what is as far off
 * as `target` stays as big, where the view is `half` high from the middle up.
 */
export function bend(lens, camera, target, { half, slope, aspect }) {
    const before = camera.position.distanceTo(target);
    const away = half / slope;
    lens.quaternion.copy(camera.quaternion);
    lens.up.copy(camera.up);
    lens.position.copy(camera.position).sub(target).setLength(away).add(target);
    lens.fov = THREE.MathUtils.radToDeg(Math.atan(slope)) * 2;
    lens.aspect = aspect;
    // The same things in front and behind, as far as it isn't in the middle of them.
    lens.near = Math.max(away / 1000, away - (before - camera.near));
    lens.far = Math.max(lens.near * 2, away + camera.far - before);
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    return lens;
}
