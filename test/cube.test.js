// The view cube's shape and what is drawn on its sides.

import test from 'node:test';
import assert from 'node:assert/strict';
import { TRIAD, cubeShape, drawSide, REACH, regionAt, ROUND, SIDES } from '../viewer/src/cube.js';

const COLOURS = { cube: '#111111', cubeTop: '#222222', cubeRim: '#333333', cubeText: '#444444' };

// A canvas whose letters are all so wide for their size.
function canvasOf(wide) {
    const seen = { fills: [], words: [] };
    const g = {
        fillRect() { seen.fills.push(g.fillStyle); },
        strokeRect() {},
        measureText: (words) => ({ width: words.length * wide * Number.parseFloat(g.font.split(' ')[1]) }),
        fillText(words) { seen.words.push([words, g.measureText(words).width, g.fillStyle]); },
    };
    return { width: 256, height: 256, getContext: () => g, seen };
}

test('a side has its name on it, which fits in a wide font too', () => {
    for (const wide of [0.45, 0.9]) {
        for (const side of SIDES) {
            const canvas = canvasOf(wide);
            drawSide(canvas, side, COLOURS);
            const [[words, width, colour]] = canvas.seen.words;
            assert.equal(words, side);
            assert.equal(colour, COLOURS.cubeText);
            assert.ok(width < 256 * (1 - ROUND), `${side} is ${width} wide`);
            assert.deepEqual(canvas.seen.fills, [side === 'Top' || side === 'Bottom' ? COLOURS.cubeTop : COLOURS.cube]);
        }
    }
});

test('the cube is round at its edges, flat on its sides and closed all round', () => {
    const { positions, normals, sides } = cubeShape();
    const at = (from, n) => from.slice(n * 3, n * 3 + 3);
    const open = new Map();
    for (const side of sides) {
        for (let k = 0; k < side.length; k += 3) {
            const corners = side.slice(k, k + 3);
            const [a, b, c] = corners.map((n) => at(positions, n));
            const [u, v] = [b, c].map((to) => to.map((value, i) => value - a[i]));
            const across = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            // Turned outwards, as three.js leaves out what is turned away.
            assert.ok(across.reduce((sum, value, i) => sum + value * at(normals, corners[0])[i], 0) > 0);
            const keys = [a, b, c].map((point) => point.map((value) => (value + 0).toFixed(5).replace('-0.00000', '0.00000')).join());
            for (let i = 0; i < 3; i++) {
                const [from, to] = [keys[i], keys[(i + 1) % 3]];
                const edge = [from, to].sort().join(' ');
                open.set(edge, (open.get(edge) ?? 0) + (from < to ? 1 : -1));
            }
        }
    }
    assert.ok([...open.values()].every((count) => count === 0));
    assert.equal(Math.max(...positions), 1);
    for (let n = 0; n < positions.length / 3; n++) {
        const core = at(positions, n).map((value, i) => value - at(normals, n)[i] * ROUND);
        assert.ok(core.every((value) => Math.abs(value) <= 1 - ROUND + 1e-9));
    }
});

test('each face, edge and corner is only its own part of the surface', () => {
    const { positions, sides, regions } = cubeShape();
    assert.equal(regions.size, 26);
    let all = 0;
    for (const [region, corners] of regions) {
        all += corners.length;
        for (let k = 0; k < corners.length; k += 3) {
            const middle = [0, 1, 2].map((axis) => corners.slice(k, k + 3).reduce((sum, n) => sum + positions[n * 3 + axis] / 3, 0));
            assert.equal(regionAt(middle).map((value) => value + 0).join(), region);
        }
    }
    assert.equal(all, sides.flat().length);
});

test('a picture on a side is the right way up, and not mirrored', () => {
    const { positions, uvs, sides } = cubeShape();
    const spot = (side, u, v) => {
        const n = sides[SIDES.indexOf(side)].find((k) => Math.sign(uvs[k * 2] - 0.5) === u && Math.sign(uvs[k * 2 + 1] - 0.5) === v);
        return positions.slice(n * 3, n * 3 + 3).map(Math.sign);
    };
    // The top right of each, as seen from outside.
    assert.deepEqual(spot('Front', 1, 1), [1, 1, 1]);
    assert.deepEqual(spot('Back', 1, 1), [-1, 1, -1]);
    assert.deepEqual(spot('Right', 1, 1), [1, 1, -1]);
    assert.deepEqual(spot('Left', 1, 1), [-1, 1, 1]);
    assert.deepEqual(spot('Top', 1, 1), [1, 1, -1]);
    assert.deepEqual(spot('Bottom', 1, 1), [1, -1, 1]);
});

test('nothing of it goes past the view, however it is turned', () => {
    const { positions } = cubeShape();
    for (let n = 0; n < positions.length; n += 3) assert.ok(Math.hypot(...positions.slice(n, n + 3)) < REACH);
    // The corners of a letter, which always faces the view, as far as it is drawn on.
    const letter = Math.hypot(TRIAD.start + TRIAD.letter, TRIAD.start, TRIAD.start);
    assert.ok(letter + Math.hypot(0.19, 0.19) < REACH);
    assert.ok(TRIAD.start + TRIAD.tip < TRIAD.start + TRIAD.letter);
});
