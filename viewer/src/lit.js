import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { placeOf } from './surfaces.js';

// What the pointer is on, lit up: a little lighter, with a white outline that
// has a dark rim. What is selected and every gap has a colour, so without one it
// is taken for none of them, also by someone who sees few colours, and the one or
// the other stands out from a body and a page of any shade. What is measured is
// drawn the same, in its own colour and a little stronger, so that a click only
// colours in what was lit.

// How much of the white a face gets, and where there are colours to be read
// through it.
const FILL = 0.22;
const FAINT = 0.12;
const PICKED = 0.34;
// How wide lines are, in pixels: an edge, which has no fill to show it, a face's
// outline and all of a body's edges.
const [EDGE, OUTLINE, ALL] = [2, 1.5, 1.2];
// With more pieces of edge than this the lines are thin, and drawn from what is
// on the graphics card already.
const MANY = 60_000;
// A face of more triangles than this has no rim, which would take a while.
const BIG = 60_000;

// The pieces of a surface's outline, as numbers: the sides that only one of its
// triangles (a flat list of corners) has.
export function rimOf(corners) {
    const ids = new Map();
    const idAt = (k) => {
        const place = placeOf(corners, k);
        if (!ids.has(place)) ids.set(place, ids.size);
        return ids.get(place);
    };
    const most = corners.length / 3;
    const sides = new Map();
    for (let k = 0; k < corners.length; k += 9) {
        const three = [idAt(k), idAt(k + 3), idAt(k + 6)];
        for (let side = 0; side < 3; side++) {
            const [a, b] = [three[side], three[(side + 1) % 3]];
            if (a === b) continue;
            const key = Math.min(a, b) * most + Math.max(a, b);
            sides.set(key, sides.has(key) ? null : [k + side * 3, k + ((side + 1) % 3) * 3]);
        }
    }
    const out = [];
    for (const side of sides.values()) if (side) for (const k of side) out.push(corners[k], corners[k + 1], corners[k + 2]);
    return out;
}

// three.js draws a point as a square, and all of it as far off as its middle. This has it come
// nearer by so many pixels, its own width or more, so that what it is on doesn't cut into it.
// It stays where it is on the screen, and never comes so near that it is clipped.
export const comeNearer = (shader, pixels) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
                bool isWide = isPerspectiveMatrix(projectionMatrix);
                float ahead = ${pixels.toFixed(1)} / (scale * projectionMatrix[1][1]) * (isWide ? -mvPosition.z : 1.0);
                if (isWide) ahead = min(ahead, -mvPosition.z * 0.5);
                vec4 nearer = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + ahead, 1.0);
                if (gl_Position.z > -gl_Position.w) gl_Position.z = max(nearer.z / nearer.w, -1.0) * gl_Position.w;`);
};

// A point: a see-through disc with a line round it, and a dark rim around that.
// `colour` is one of the theme's, and `through` is for one that is seen through
// what is in front. Both are for the same THREE.Points.
export function dotMaterials(paint, colour, { through = false } = {}) {
    return [['litRim', 13, 1.2, 0], [colour, 11, 1.5, 0.65]].map(([name, size, line, inside]) => {
        const material = paint(new THREE.PointsMaterial({ size, sizeAttenuation: false, depthTest: !through, depthWrite: false, transparent: true, toneMapped: false }), name);
        material.onBeforeCompile = (shader) => {
            comeNearer(shader, 13);
            shader.fragmentShader = shader.fragmentShader.replace('#include <map_particle_fragment>', `
                float away = length(gl_PointCoord - 0.5) * ${size.toFixed(1)};
                float soft = fwidth(gl_PointCoord.x) * ${size.toFixed(1)};
                float line = clamp((away - ${(size / 2 - line).toFixed(2)}) / soft + 0.5, 0.0, 1.0);
                diffuseColor.a *= clamp((${(size / 2).toFixed(2)} - away) / soft, 0.0, 1.0) * mix(${inside.toFixed(2)}, 1.0, line);`);
        };
        material.customProgramCacheKey = () => `dot ${size} ${line} ${inside}`;
        return material;
    });
}

// Draws it in `scene`. `paint` is themeOf's. `picked` is for what is measured.
export function litUp(scene, paint, { picked = false } = {}) {
    const [white, strong, first] = picked ? ['measured', PICKED, 20] : ['lit', FILL, 30];
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    scene.add(group);
    // Kept, so that what is lit next needs nothing compiled. A hair in front of
    // the face it is on.
    const ahead = { transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
    const fill = paint(new THREE.MeshBasicMaterial({ ...ahead, opacity: strong, side: THREE.DoubleSide }), white);
    const thin = paint(new THREE.LineBasicMaterial({ ...ahead }), white);
    // Seen where they are, or through what is in front, and narrower where they
    // are all of a body's.
    const pair = (wide, depthTest) => [['litRim', wide * 2], [white, wide]]
        .map(([colour, linewidth]) => paint(new LineMaterial({ ...ahead, linewidth, depthTest }), colour));
    const [edge, lines, through, narrow, hidden] = [pair(EDGE, true), pair(OUTLINE, true), pair(OUTLINE, false), pair(ALL, true), pair(ALL, false)];
    const wides = [...edge, ...lines, ...through, ...narrow, ...hidden];
    const dots = dotMaterials(paint, white);
    const materials = [fill, thin, ...wides];
    // Whether what is lit is cut away with the design. (A sketch or plane isn't.)
    let cuts = false;

    const put = (object, order, matrix) => {
        object.renderOrder = first + order;
        object.frustumCulled = false;
        if (matrix) { object.matrixAutoUpdate = false; object.matrix.copy(matrix); }
        group.add(object);
    };
    function outline(positions, pair, matrix) {
        if (!positions.length) return;
        const geometry = new LineSegmentsGeometry().setPositions(positions);
        pair.forEach((material, k) => put(new LineSegments2(geometry, material), 1 + k, matrix));
    }
    // (The corners are the body's own, and stay on the graphics card.)
    function sharing(Kind, position, material, order, matrix) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', position);
        const object = new Kind(geometry, material);
        object.userData.shares = true;
        put(object, order, matrix);
    }
    function clear() {
        for (const object of group.children) if (!object.userData.shares) object.geometry.dispose();
        group.clear();
    }

    // A face, an edge or a point, as it is measured.
    function pick({ type, point, segments, triangles }) {
        if (type === 'Point') {
            const geometry = new THREE.BufferGeometry().setFromPoints([point]);
            dots.forEach((material, k) => put(new THREE.Points(geometry, material), 3 + k));
        } else if (triangles) {
            const corners = new Float32Array(triangles.length * 9);
            triangles.forEach(({ a, b, c }, t) => [a, b, c].forEach((corner, k) => corner.toArray(corners, t * 9 + k * 3)));
            put(new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(corners, 3)), fill), 0);
            if (triangles.length <= BIG) outline(rimOf(corners), lines);
        } else outline(segments.flatMap(([a, b]) => [a.x, a.y, a.z, b.x, b.y, b.z]), edge);
    }
    // Bodies, each with its edges. What can't be seen has only those, through
    // all that is in front of it.
    function bodies({ meshes, hidden: unseen }, toModel) {
        const edges = meshes.map((mesh) => mesh.parent.children.find((one) => one.isLineSegments));
        const many = edges.reduce((sum, line) => sum + (line ? line.geometry.attributes.position.count / 2 : 0), 0) > MANY;
        meshes.forEach((mesh, k) => {
            const line = edges[k];
            if (!unseen || !line) sharing(THREE.Mesh, mesh.geometry.attributes.position, fill, 0, toModel(mesh));
            if (!line) return;
            const { position } = line.geometry.attributes;
            if (many) sharing(THREE.LineSegments, position, thin, 1, toModel(line));
            else outline(position.array, unseen ? hidden : narrow, toModel(line));
        });
    }
    // A sketch, or a construction plane with its outline.
    function sheet({ object, rim }, toModel) {
        if (object.isMesh) sharing(THREE.Mesh, object.geometry.attributes.position, fill, 0, toModel(object));
        if (rim) outline(rim.geometry.attributes.position.array, through, toModel(rim));
    }

    return {
        // Lights up `lit`, or nothing: a face, an edge or a point as measureAt
        // gives it, or a list of those, { meshes, hidden } or { object, rim }. `toModel(object)` is
        // where something is in the design. `faint` is for where there are
        // colours to be read through it.
        show(lit, toModel, faint = false) {
            clear();
            if (!lit) return;
            fill.opacity = faint ? FAINT : strong;
            // (The theme may be another one since.)
            for (const material of [...materials, ...dots]) paint(material, material.userData.theme);
            const several = Array.isArray(lit);
            cuts = Boolean(lit.meshes || lit.segments || several);
            if (several) lit.forEach(pick);
            else if (lit.meshes) bodies(lit, toModel);
            else if (lit.segments) pick(lit);
            else sheet(lit, toModel);
        },
        // For each frame: it is where the design is, which is in `model`, and its
        // lines are as wide whatever the size of the view. `plane` is what a
        // section cuts along.
        place(renderer, model, plane = null) {
            if (!group.children.length) return;
            const planes = plane && cuts ? [plane] : [];
            for (const material of materials) {
                if ((material.clippingPlanes?.length || 0) !== planes.length) material.needsUpdate = true;
                material.clippingPlanes = planes;
            }
            group.matrix.copy(model.matrixWorld);
            group.matrixWorldNeedsUpdate = true;
            for (const { resolution } of wides) renderer.getSize(resolution);
        },
        dispose() {
            clear();
            for (const material of [...materials, ...dots]) material.dispose();
        },
    };
}
