import * as THREE from 'three';

// Selecting bodies with a box drawn over the view, by a drag with Shift. Dragged to the
// right it takes what is all inside, and dragged to the left all that it touches, as in
// other CAD programs. What is behind something else counts too.

// Any less, in pixels, and it is a click.
const CLICK = 4;

const AROUND = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
function widen(box, x, y) {
    if (x < box.left) box.left = x;
    if (x > box.right) box.right = x;
    if (y < box.top) box.top = y;
    if (y > box.bottom) box.bottom = y;
}
const isInside = (one, box) => one.left >= box.left && one.right <= box.right && one.top >= box.top && one.bottom <= box.bottom;
const isApart = (one, box) => !(one.left <= box.right && one.right >= box.left && one.top <= box.bottom && one.bottom >= box.top);

// Whether a triangle meets the box: nothing lies between them along a side of either.
function crosses(points, k, { left, top, right, bottom }) {
    const own = { ...AROUND };
    for (let i = k; i < k + 6; i += 2) widen(own, points[i], points[i + 1]);
    if (isApart(own, { left, top, right, bottom })) return false;
    for (let i = 0; i < 6; i += 2) {
        const [ax, ay] = [points[k + i], points[k + i + 1]];
        const [nx, ny] = [ay - points[k + ((i + 3) % 6)], points[k + ((i + 2) % 6)] - ax];
        const third = nx * (points[k + ((i + 4) % 6)] - ax) + ny * (points[k + ((i + 5) % 6)] - ay);
        // The corner of the box that is nearest to the triangle's side of this line.
        const way = third >= 0 ? 1 : -1;
        const near = way * (nx * ((nx * way > 0 ? right : left) - ax) + ny * ((ny * way > 0 ? bottom : top) - ay));
        if (near < 0) return false;
    }
    return true;
}

/**
 * The triangles of `corners`, a flat list, as they are in a view of `width` by `height`
 * pixels: { points, box }. `matrix` is from where they are to the camera's clip space.
 * What is behind the camera or `plane` (in the same space as they are) is cut off.
 */
export function flattened(corners, matrix, { width, height }, plane = null) {
    const m = matrix.elements;
    const points = [];
    const box = { ...AROUND };
    const add = (x, y) => { points.push(x, y); widen(box, x, y); };
    // Each corner's x, y and w, how far it is in front of the camera and of the plane.
    const shape = [0, 1, 2].map(() => [0, 0, 1, 0, 1]);
    const toPixels = ([x, y, w]) => [((x / (w || 1e-9)) + 1) * width / 2, (1 - y / (w || 1e-9)) * height / 2];
    const keep = (all, side) => all.flatMap((one, k) => {
        const next = all[(k + 1) % all.length];
        const out = one[side] >= 0 ? [one] : [];
        if ((one[side] >= 0) !== (next[side] >= 0)) {
            const t = one[side] / (one[side] - next[side]);
            out.push(one.map((value, n) => value + (next[n] - value) * t));
        }
        return out;
    });
    for (let k = 0; k + 8 < corners.length; k += 9) {
        let isWhole = true;
        for (let i = 0; i < 3; i++) {
            const [x, y, z] = [corners[k + i * 3], corners[k + i * 3 + 1], corners[k + i * 3 + 2]];
            const one = shape[i];
            one[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
            one[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
            one[2] = m[3] * x + m[7] * y + m[11] * z + m[15];
            one[3] = m[2] * x + m[6] * y + m[10] * z + m[14] + one[2];
            if (plane) one[4] = plane.normal.x * x + plane.normal.y * y + plane.normal.z * z + plane.constant;
            if (one[3] < 0 || one[4] < 0) isWhole = false;
        }
        const left = (isWhole ? shape : keep(keep(shape, 3), 4)).map(toPixels);
        for (let i = 2; i < left.length; i++) for (const [x, y] of [left[0], left[i - 1], left[i]]) add(x, y);
    }
    return { points, box };
}

/** Whether a box takes what is `flattened`: all of it, or with `touching` any of it. */
export function isTaken({ points, box }, area, touching) {
    if (!points.length) return false;
    if (isInside(box, area)) return true;
    if (!touching || isApart(box, area)) return false;
    for (let k = 0; k < points.length; k += 6) if (crosses(points, k, area)) return true;
    return false;
}

/**
 * What tells whether a box takes a mesh, seen by `camera` as it is now. The triangles are
 * only looked at where the box round them doesn't settle it, and then once.
 */
export function outlineOf(mesh, camera, size, plane = null) {
    const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    const local = plane?.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox;
    const round = { ...AROUND };
    let sure = true;
    for (let k = 0; k < 8; k++) {
        const corner = new THREE.Vector4(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z, 1).applyMatrix4(matrix);
        if (corner.z < -corner.w || corner.w <= 0) sure = false;
        widen(round, (corner.x / corner.w + 1) * size.width / 2, (1 - corner.y / corner.w) * size.height / 2);
    }
    let flat = null;
    return (area, touching) => {
        if (sure && isApart(round, area)) return false;
        if (sure && !plane && isInside(round, area)) return true;
        if (!flat) {
            const { index, attributes: { position } } = mesh.geometry;
            const corners = index ? Array.from(index.array).flatMap((n) => [position.getX(n), position.getY(n), position.getZ(n)]) : position.array;
            flat = flattened(corners, matrix, size, local);
        }
        return isTaken(flat, area, touching);
    };
}

/**
 * Draws the box in `holder` while it is dragged over `element`, which is in it. `able()` is
 * whether a drag may start one, and `started(is)` is told of each press, before anything
 * else hears of it, whether it may. `over(area, touching)` is told what the box is over, in
 * pixels, once a frame at most, and `done(area, touching)` when it is let go, or with null
 * when it is given up, as with Esc.
 */
export function sweeping({ element, holder, able, started, over, done, signal, page = globalThis, frame = (step) => requestAnimationFrame(step) }) {
    const box = holder.ownerDocument.createElement('div');
    box.className = 'cad-sweep';
    box.hidden = true;
    holder.append(box);
    let drag = null;
    let asked = false;

    const placed = ({ clientX, clientY }) => {
        const { left, top } = element.getBoundingClientRect();
        return [clientX - left, clientY - top];
    };
    const areaOf = ({ from: [ax, ay], to: [bx, by] }) => ({ left: Math.min(ax, bx), top: Math.min(ay, by), right: Math.max(ax, bx), bottom: Math.max(ay, by) });
    const isTouching = ({ from, to }) => to[0] < from[0];
    function end(area, touching) {
        const was = drag?.open;
        drag = null;
        box.hidden = true;
        if (was) done(area, touching);
    }

    // (On the way down to it, so that this comes before what else listens there.)
    holder.addEventListener('pointerdown', (event) => {
        if (event.target !== element) return;
        const { pointerType, button, shiftKey, ctrlKey, metaKey, altKey } = event;
        const is = pointerType !== 'touch' && button === 0 && shiftKey && !ctrlKey && !metaKey && !altKey && able();
        started(is);
        end(null);
        if (!is) return;
        drag = { id: event.pointerId, from: placed(event), to: placed(event), open: false };
        element.setPointerCapture(event.pointerId);
    }, { signal, capture: true });
    element.addEventListener('pointermove', (event) => {
        if (drag?.id !== event.pointerId) return;
        drag.to = placed(event);
        if (!drag.open && Math.hypot(drag.to[0] - drag.from[0], drag.to[1] - drag.from[1]) <= CLICK) return;
        drag.open = true;
        const { left, top, right, bottom } = areaOf(drag);
        Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
        box.classList.toggle('is-touching', isTouching(drag));
        box.hidden = false;
        if (asked) return;
        asked = true;
        frame(() => {
            asked = false;
            if (drag?.open && !signal?.aborted) over(areaOf(drag), isTouching(drag));
        });
    }, { signal });
    element.addEventListener('pointerup', (event) => {
        if (drag?.id !== event.pointerId) return;
        drag.to = placed(event);
        end(areaOf(drag), isTouching(drag));
    }, { signal });
    element.addEventListener('pointercancel', () => end(null), { signal });
    // (Before Esc lets go of anything else.)
    page.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !drag?.open) return;
        event.preventDefault();
        event.stopPropagation();
        end(null);
    }, { signal, capture: true });
}
