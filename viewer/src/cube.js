// The view cube: its shape, with round edges and corners, and what is drawn on its sides.

/** The sides, in the order three.js has those of a box. */
export const SIDES = ['Right', 'Left', 'Top', 'Bottom', 'Front', 'Back'];

/** How round its edges are, where it reaches from -1 to 1. The sides are flat up to there. */
export const ROUND = 0.3;

/** Where the design's axes start, on its round corner, and how far along them their arrows
    and letters are. */
export const TRIAD = { start: ROUND * (1 - Math.SQRT1_2) - 1, tip: 2.87, letter: 3.15 };
/** How far from its middle the view of it goes, which has room for all of it however it is
    turned. */
export const REACH = 3.44;

// A plain font at its normal width, whatever the page has. A narrow one is hard to read on a
// side that is seen from an angle, which makes it narrower still.
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
export const lettering = (size) => `600 ${size}px ${FONT}`;

// Each side as the way it faces, and the ways to the right and up on it.
const FACING = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

/** The face, edge or corner that a point on the cube is in, as the way to look from: one
    axis for a face, two for an edge and three for a corner. */
export const regionAt = (point) => point.map((v) => (Math.abs(v) > 1 - ROUND ? Math.sign(v) : 0));

/**
 * The cube as triangles: `positions`, `normals` and `uvs`, the corners of each of the `sides`
 * in turn, and of each part that can be clicked, in `regions` by its `regionAt`.
 *
 * A picture on a side lies flat on it and isn't bent round the edges.
 */
export function cubeShape(steps = 6) {
    const flat = 1 - ROUND;
    // Across a side: round, flat, and round again. Each side has half of the way round.
    const across = [];
    for (let k = steps; k >= 0; k--) across.push([-flat, -Math.tan((k / steps) * (Math.PI / 4))]);
    for (let k = 0; k <= steps; k++) across.push([flat, Math.tan((k / steps) * (Math.PI / 4))]);
    const shape = { positions: [], normals: [], uvs: [], sides: [], regions: new Map() };
    const partOf = (k) => (k < steps ? -1 : k === steps ? 0 : 1);
    for (const [out, right, up] of FACING) {
        const first = shape.positions.length / 3;
        const side = [];
        for (const [y, leanY] of across) {
            for (const [x, leanX] of across) {
                const long = Math.hypot(1, leanX, leanY);
                const normal = out.map((v, k) => (v + right[k] * leanX + up[k] * leanY) / long);
                const point = normal.map((v, k) => flat * out[k] + x * right[k] + y * up[k] + v * ROUND);
                const along = (way) => point.reduce((sum, v, k) => sum + v * way[k], 0);
                shape.positions.push(...point);
                shape.normals.push(...normal);
                shape.uvs.push((along(right) + 1) / 2, (along(up) + 1) / 2);
            }
        }
        const wide = across.length;
        for (let j = 0; j < wide - 1; j++) {
            for (let i = 0; i < wide - 1; i++) {
                const a = first + j * wide + i;
                const corners = [a, a + 1, a + wide + 1, a, a + wide + 1, a + wide];
                side.push(...corners);
                // (Adding 0 makes -0 a plain 0.)
                const region = out.map((v, k) => v + right[k] * partOf(i) + up[k] * partOf(j) + 0).join();
                if (!shape.regions.has(region)) shape.regions.set(region, []);
                shape.regions.get(region).push(...corners);
            }
        }
        shape.sides.push(side);
    }
    return shape;
}

/** Draws the side called `words` on `canvas`, a square. */
export function drawSide(canvas, words, colours) {
    const size = canvas.width;
    const g = canvas.getContext('2d');
    const flat = words === 'Top' || words === 'Bottom';
    g.fillStyle = flat ? colours.cubeTop : colours.cube;
    g.fillRect(0, 0, size, size);
    // A faint line round the flat part.
    g.strokeStyle = colours.cubeRim;
    g.lineWidth = size * 0.012;
    g.strokeRect(size * (ROUND / 2), size * (ROUND / 2), size * (1 - ROUND), size * (1 - ROUND));
    g.fillStyle = colours.cubeText;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // On the flat part, also where the system's font is a wide one.
    const big = size * 0.24;
    g.font = lettering(big);
    const room = size * (1 - ROUND) * 0.96;
    const { width } = g.measureText(words);
    if (width > room) g.font = lettering(big * (room / width));
    g.fillText(words, size / 2, size * 0.51);
}
