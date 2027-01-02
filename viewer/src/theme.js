import * as THREE from 'three';

// The colours in the 3D view. Each is a CSS variable, set on the viewer or
// anything around it, so a page themes the view with the same stylesheet as
// everything else; the panels' own colours are in viewer.css. Values are hex or
// rgb(). docs/theming.md lists them all. One that isn't set is the colour given here, or
// that of the panels' variable after it.
const VARIABLES = {
    // A body whose file gives it no colour, and every body's edges.
    body: ['--cad-3d-body', '#a0a0a0'],
    edge: ['--cad-3d-edge', '#1b1f24'],
    // Edges with no faces behind them (wireframe).
    wire: ['--cad-3d-wire', '#dce9f7'],
    sketch: ['--cad-3d-sketch', '#2a7fd4'],
    plane: ['--cad-3d-plane', '#f2a93b'],
    // The sketch a picked step is about.
    picked: ['--cad-3d-picked', '#ff8a00'],
    measured: ['--cad-3d-measured', '#18b4ff'],
    between: ['--cad-3d-between', '#ff3d7f'],
    // What a click would select, and the line around that.
    lit: ['--cad-3d-lit', '#ffffff'],
    litRim: ['--cad-3d-lit-rim', '#0b0e11'],
    // The outline of what a section cuts through.
    cut: ['--cad-3d-cut', '#0b0e11'],
    // Overhangs: what needs support, and what rests on the plate.
    support: ['--cad-3d-support', '#ed3329'],
    contact: ['--cad-3d-contact', '#2e73e6'],
    // The gap check: where two parts overlap, touch, are under 0.1 mm apart,
    // under 0.3 mm, and under 0.5 mm. (Colour-blind people can tell them all
    // apart: the last is as dark as it is for that.)
    overlap: ['--cad-3d-overlap', '#ed3329'],
    touching: ['--cad-3d-touching', '#3f7df6'],
    tight: ['--cad-3d-tight', '#ffb300'],
    close: ['--cad-3d-close', '#1fb287'],
    loose: ['--cad-3d-loose', '#7326b5'],
    // The axes, shared by the grid, the origin and the view cube.
    x: ['--cad-3d-x', '#e0383e'],
    y: ['--cad-3d-y', '#2ea043'],
    z: ['--cad-3d-z', '#2f6fe0'],
    origin: ['--cad-3d-origin', '#f2a33a'],
    originPlane: ['--cad-3d-origin-plane', '#e0a030'],
    grid: ['--cad-3d-grid', '#34485d'],
    gridMajor: ['--cad-3d-grid-major', '#46607a'],
    // The view cube, which looks like the panels unless it is given colours of its own.
    cube: ['--cad-3d-cube', '#1c2024', '--cad-panel-solid'],
    cubeTop: ['--cad-3d-cube', '#262b30', '--cad-head'],
    cubeRim: ['--cad-3d-cube-rim', '#434b53', '--cad-line-soft'],
    cubeEdge: ['--cad-3d-cube-edge', '#838d96', '--cad-ink-3'],
    cubeText: ['--cad-3d-cube-text', '#edf0f2', '--cad-ink'],
    hover: ['--cad-3d-hover', '#4aa3e8'],
};

function read(element) {
    const style = getComputedStyle(element);
    const of = (variable) => (variable ? style.getPropertyValue(variable).trim() : '');
    return Object.fromEntries(Object.entries(VARIABLES).map(([name, [variable, otherwise, panels]]) => [name, of(variable) || of(panels) || otherwise]));
}

// The colours at `element` now. `paint(material, name)` gives a material one
// of them, and `watch(changed)` keeps the colours up with the page: when its
// theme changes, `repaint(scene)` puts the new ones on what was painted.
export function themeOf(element) {
    const colours = read(element);
    return {
        colours,
        paint(material, name) {
            material.userData.theme = name;
            material.color.set(colours[name]);
            return material;
        },
        repaint(scene) {
            scene.traverse(({ material }) => {
                for (const one of [material].flat()) if (one?.userData.theme) one.color.set(colours[one.userData.theme]);
            });
        },
        // The system's light or dark setting, or a class, attribute or style
        // on the page, its body or anything the viewer is in.
        watch(changed, signal) {
            let last = JSON.stringify(colours);
            const check = () => {
                const now = read(element);
                if (JSON.stringify(now) === last) return;
                last = JSON.stringify(now);
                Object.assign(colours, now);
                changed();
            };
            matchMedia('(prefers-color-scheme: dark)').addEventListener('change', check, { signal });
            const observer = new MutationObserver(check);
            for (let node = element; node?.nodeType === 1; node = node.parentElement) observer.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
            signal.addEventListener('abort', () => observer.disconnect());
        },
    };
}

// A colour as the numbers a shader puts on screen.
export const onScreen = (colour) => new THREE.Color(colour).getRGB({}, THREE.SRGBColorSpace);
