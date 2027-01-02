// The viewer's icons, drawn like the views on an engineering drawing: the part
// in outline, what a step did to it in the accent colour (`hot`), and centre
// lines and directions as thin lines (`way`). The colours are in viewer.css.
//
// A page can bring its own: mount(host, { icons: { steps, tree, tools, play,
// files, exports } }), each a set of SVG strings by name. What it leaves out is
// taken from here.

const SVG = (inner) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${inner}</svg>`;
const part = (d) => `<path class="cad-i-part" d="${d}"/>`;
const hot = (d) => `<path class="cad-i-hot" d="${d}"/>`;
const way = (d) => `<path class="cad-i-way" d="${d}"/>`;
const axis = (d) => `<path class="cad-i-axis" d="${d}"/>`;
const line = (d, extra = '') => SVG(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>${extra}`);
// What fills an icon in while its button is on (viewer.css).
const filling = (d) => `<path class="cad-key-fill" d="${d}"/>`;
const ring = (r, extra = '') => `<circle cx="8" cy="8" r="${r}" fill="none" stroke="currentColor" stroke-width="1.3"/>${extra}`;

// One for each kind of step unc names.
const steps = {
    sketch: SVG(way('M2.5 13.5h11M2.5 13.5v-11') + hot('M5 10.5 10.7 4.8l1.5 1.5L6.5 12H5z')),
    extrude: SVG(hot('M3 9.5h10v4H3z') + way('M8 7.5v-5M5.8 4.6 8 2.4l2.2 2.2')),
    revolve: SVG(hot('M8.5 4h4.5v8H8.5z') + axis('M6 1.5v13') + way('M2.2 6.5C1.2 9 3 11 5 11M3.7 9.6 5.2 11l-1.5 1.5')),
    hole: SVG(part('M2.5 3.5h11v9h-11z') + hot('M6 3.5h4v9H6z') + axis('M8 1.2v13.6')),
    fillet: SVG(part('M2.5 13.5v-11h3a8 8 0 0 1 8 8v3z') + `<path class="cad-i-edge" d="M5.5 2.5a8 8 0 0 1 8 8"/>`),
    chamfer: SVG(part('M2.5 13.5v-11h4l7 7v4z') + `<path class="cad-i-edge" d="M6.5 2.5l7 7"/>`),
    combine: SVG(part('M2 5h8v8.5H2z') + part('M6 2.5h8V11H6z') + hot('M6 5h4v6H6z')),
    move: SVG(way('M8 2v12M2 8h12M6.3 3.7 8 2l1.7 1.7M6.3 12.3 8 14l1.7-1.7M3.7 6.3 2 8l1.7 1.7M12.3 6.3 14 8l-1.7 1.7')),
    moveFace: SVG(part('M2.5 8.5h11v5h-11z') + `<path class="cad-i-edge" d="M2.5 5.5h11"/>` + way('M8 4.3V1.8')),
    offsetFaces: SVG(part('M4.5 6.5h7v7h-7z') + `<path class="cad-i-edge" d="M2 13.5V4h12v9.5"/>`),
    split: SVG(part('M2.5 3.5h11v9h-11z') + `<path class="cad-i-edge" d="M1.5 11 14.5 5"/>`),
    mirror: SVG(part('M6 4v8H2z') + hot('M10 4v8h4z') + axis('M8 1.5v13')),
    pattern: SVG(part('M2 2h4.5v4.5H2z') + hot('M9.5 2H14v4.5H9.5zM2 9.5h4.5V14H2zM9.5 9.5H14V14H9.5z')),
    shell: SVG(part('M2.5 3h2v8.5h7V3h2v10.5h-11z') + `<path class="cad-i-edge" d="M4.5 3v8.5h7V3"/>`),
    sweep: SVG(axis('M3.5 11.5C4 6 8 3.5 14 3.5') + hot('M1.5 10h4v4h-4z')),
    loft: SVG(part('M2 13.5 6 3h4l4 10.5z') + `<path class="cad-i-edge" d="M2 13.5h12M6 3h4"/>`),
    draft: SVG(part('M4.5 13.5v-11h4l3.5 11z') + `<path class="cad-i-edge" d="M8.5 2.5l3.5 11"/>` + axis('M8.5 2.5v11')),
    scale: SVG(part('M2 9h5v5H2z') + axis('M2 7V2h12v12H9') + way('M8.5 7.5 11.5 4.5M9.3 4.5h2.2v2.2')),
    emboss: SVG(part('M2 9.5h12v4H2z') + hot('M4 6.5h2v3H4zM7 6.5h2v3H7zM10 6.5h2v3h-2z')),
    deleteFace: SVG(part('M2.5 3.5h11v9h-11z') + `<path class="cad-i-edge" d="M6 6l4 4M10 6l-4 4"/>`),
    primitive: SVG(`<circle class="cad-i-hot" cx="8" cy="8" r="5.5"/>` + axis('M8 1v14M1 8h14')),
    base: SVG(part('M2.5 4.5h11v9h-11z') + way('M8 1.5v7.5M5.8 6.8 8 9l2.2-2.2')),
    component: SVG(part('M2 2.5h8v8H2z') + hot('M8 8.5h6V14H8z')),
    joint: SVG(part('M1.5 6h5v4h-5zM9.5 6h5v4h-5z') + `<circle class="cad-i-hot" cx="8" cy="8" r="2.3"/>`),
    jointOrigin: SVG(axis('M8 1.5v13M1.5 8h13') + `<circle class="cad-i-hot" cx="8" cy="8" r="2.3"/>`),
    motion: SVG(`<circle class="cad-i-part" cx="5.2" cy="9.5" r="3.7"/><circle class="cad-i-hot" cx="11.5" cy="5" r="2.5"/>`),
    canvas: SVG(part('M2 3h12v10H2z') + hot('M3.5 11.5l3-4 2.2 2.5 1.5-1.5 2.3 3z')),
    plane: SVG(hot('M1.5 11.5l4-7h9l-4 7z')),
    other: SVG(part('M3 3h10v10H3z')),
};

const tree = {
    body: SVG(part('M3 3.5h10v9H3z')),
    component: SVG(part('M2 5.5h8.5v8H2z') + part('M5.5 2.5H14v8H5.5z')),
    folder: SVG(part('M2 4h4.5l1.3 1.7H14v7.3H2z')),
    origin: SVG(way('M3.5 2.5v10h10M1.8 4.2 3.5 2.5l1.7 1.7M11.8 10.8l1.7 1.7-1.7 1.7')),
    view: SVG(part('M2 4h12v8H2z') + `<circle class="cad-i-hot" cx="8" cy="8" r="2"/>`),
    setting: SVG(way('M2.5 5h11M2.5 11h11') + `<circle class="cad-i-hot" cx="10" cy="5" r="1.7"/><circle class="cad-i-hot" cx="6" cy="11" r="1.7"/>`),
    picture: SVG(part('M2 3h12v10H2z') + way('M3.5 11.5l3-4 2.2 2.5 1.5-1.5 2.3 3')),
    bulb: SVG('<path class="cad-i-eye" d="M1.5 8C3.3 5 5.5 3.7 8 3.7S12.7 5 14.5 8C12.7 11 10.5 12.3 8 12.3S3.3 11 1.5 8z"/><circle class="cad-i-pupil" cx="8" cy="8" r="2"/>'),
    info: SVG('<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M8 7v4.5" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="4.9" r=".95" fill="currentColor"/>'),
    caret: line('M6 4.5 9.5 8 6 11.5'),
    home: line('M2.5 8 8 3l5.5 5M4.2 6.7v6.3h7.6V6.7'),
    turn: SVG('<path d="M8 3.5 13 11H3z" fill="currentColor"/>'),
    // Clockwise, on the circle round the view cube that the arrows are on, with a wider line
    // that can't be seen to press. The other way round is its mirror image.
    roll: '<svg viewBox="0 0 24 22" width="24" height="22" aria-hidden="true"><path d="M4.4 7.2A60 60 0 0 1 19.4 16.7" fill="none" stroke="transparent" stroke-width="14"/><path d="M4.4 7.2A60 60 0 0 1 19.4 16.7M18.8 12.2L19.4 16.7 14.8 16.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

// A cube, for the ways to draw a body: its outline, the edges in front, and its three faces, each as see-through as said.
const CUBE = { outline: 'M8 1.8 13.5 4.9v6.2L8 14.2 2.5 11.1V4.9z', front: 'M2.5 4.9 8 8l5.5-3.1M8 8v6.2' };
const faces = (...shades) => ['M8 1.8 13.5 4.9 8 8 2.5 4.9z', 'M2.5 4.9 8 8v6.2l-5.5-3.1z', 'M13.5 4.9 8 8v6.2l5.5-3.1z']
    .map((d, k) => `<path d="${d}" fill="currentColor" opacity="${shades[k]}"/>`).join('');
const drawn = (d, extra = '') => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" ${extra}/>`;

// The ways to draw one are the same pieces, so that one can turn into the next (see
// icon-motion.js): how solid each face is, the outline and the edges in front, and how
// the edges behind are dashed. All of those start in the middle, and are less than 7 long.
const EDGES = { front: ['M8 8 2.5 4.9', 'M8 8l5.5-3.1', 'M8 8v6.2'], behind: ['M8 8l-5.5 3.1', 'M8 8l5.5 3.1', 'M8 8V1.8'] };
const edge = (d, dashes, extra = '') => drawn(d, `stroke-dasharray="${dashes}" opacity="${dashes === NONE ? 0 : 1}"${extra}`);
const [NONE, ALL, DASHED] = ['0 7', '7 0', '1.6 1.4'];
const cubeOf = (shades, outline, front, behind) => SVG(`${faces(...shades)}${drawn(CUBE.outline, `opacity="${outline}"`)}${
    EDGES.front.map((d) => edge(d, front, ' stroke-linecap="round"')).join('')}${EDGES.behind.map((d) => edge(d, behind)).join('')}`);

// A stack of layers, with the top one filled and those under it as solid as said.
const layers = (under) => SVG(`<path d="M8 2l6 3-6 3-6-3z" fill="currentColor" fill-opacity=".45"/>${drawn('M8 2l6 3-6 3-6-3z', 'stroke-linecap="round"')}${under ? drawn('M2 8l6 3 6-3M2 11l6 3 6-3', `stroke-linecap="round" opacity="${under}"`) : ''}`);

const tools = {
    edges: cubeOf([0.15, 0.35, 0.55], 1, ALL, NONE),
    shaded: cubeOf([0.4, 0.65, 0.95], 0, NONE, NONE),
    wireframe: cubeOf([0, 0, 0], 1, ALL, ALL),
    xray: cubeOf([0.15, 0.2, 0.25], 1, NONE, DASHED),
    move: line('M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6 2 8l2 2M12 6l2 2-2 2'),
    rotate: line('M13 8a5 5 0 1 1-1.6-3.7M13.2 2.6v2.6h-2.6'),
    isolate: SVG(ring(4.5, '<circle cx="8" cy="8" r="1.5" fill="currentColor"/>') + '<path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'),
    reset: line('M3 3.5v3.5h3.5M3.4 7a5 5 0 1 1 .9 4.3'),
    fit: line('M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10'),
    // A cube without perspective and with it, its near edge the longest. They are drawn alike, so
    // that one turns into the other.
    projection: line('M8 2 13.5 5 13.5 11 8 14 2.5 11 2.5 5zM2.5 5 8 8 13.5 5M8 8 8 14'),
    perspective: line('M8 2 13.6 4.3 12.8 10.3 8 14 3.2 10.3 2.4 4.3zM2.4 4.3 8 7.5 13.6 4.3M8 7.5 8 14'),
    up: line('M8 13.5v-11M4.5 6 8 2.5 11.5 6'),
    export: line('M5.2 6.5H3v7h10v-7h-2.2M8 10V2M5.2 4.6 8 1.8l2.8 2.8', filling('M3 6.5h3V10a2 2 0 0 0 4 0V6.5h3v7H3z')),
    // A microscope.
    inspect: line('M6.2 2.2 9 3.3 7 8.6 4.2 7.5zM8.6 4.6a4.6 4.6 0 0 1-.6 8.9M3 13.5h10.5M3.5 10.5h4', filling('M6.2 2.2 9 3.3 7 8.6 4.2 7.5zM8.6 4.6a4.6 4.6 0 0 1-.6 8.9h3.6a5.6 5.6 0 0 0-3-8.9z')),
    full: line('M2.5 6V2.5H6M2.5 2.5 6 6M10 2.5h3.5V6M13.5 2.5 10 6M13.5 10v3.5H10M13.5 13.5 10 10M6 13.5H2.5V10M2.5 13.5 6 10'),
    exit: line('M6 2.5V6H2.5M6 6 2.5 2.5M10 2.5V6h3.5M10 6l3.5-3.5M10 13.5V10h3.5M10 10l3.5 3.5M6 13.5V10H2.5M6 10l-3.5 3.5'),
    section: line('M2.5 3.5h11v9h-11zM2.5 12.5 8 7M5.5 12.5 8 10M2.5 9 8 3.5M8 1.5v13'),
    overhang: line('M2.5 13.5h6l5-8M8.5 13.5a3 3 0 0 1 1.7-2.6'),
    gaps: line('M1.5 3h4v10h-4zM10.5 3h4v10h-4zM8 5.5v5M6.8 6.7 8 5.5l1.2 1.2M6.8 9.3 8 10.5l1.2-1.2'),
    explode: line('M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z'),
    list: line('M5.5 4h8M5.5 8h8M5.5 12h8', '<circle cx="2.8" cy="4" r=".9" fill="currentColor"/><circle cx="2.8" cy="8" r=".9" fill="currentColor"/><circle cx="2.8" cy="12" r=".9" fill="currentColor"/>'),
    measure: line('M2 10.5 10.5 2 14 5.5 5.5 14zM4.6 8 6 9.4M6.7 5.8 8.8 7.9M8.9 3.7l1.4 1.4'),
    fills: SVG('<path d="M2.5 2.5h11v11h-11z" fill="currentColor" opacity=".45"/>' + drawn('M2.5 2.5h11v11h-11z') + '<circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/>'),
    grid: SVG([3, 8, 13].flatMap((y) => [3, 8, 13].map((x) => `<circle cx="${x}" cy="${y}" r="1.15" fill="currentColor"/>`)).join('')),
    // What becomes of the layers under the active one: as they are, dimmed, or gone.
    layersNormal: layers(1),
    layersDim: layers(0.35),
    layersHide: layers(0),
    // (viewer.css fills it in while the list is open.)
    keyboard: SVG(`<g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path class="cad-key-fill" d="M1.5 4h13v8.5h-13z"/><path d="M1.5 4h13v8.5h-13z"/>${['M4 6.7h.01', 'M6.7 6.7h.01', 'M9.3 6.7h.01', 'M12 6.7h.01', 'M5 9.9h6'].map((d) => `<path class="cad-key" d="${d}"/>`).join('')}</g>`),
    capture: line('M2.5 5.5h2.2l1.2-1.8h4.2l1.2 1.8h2.2v7h-11z', '<circle cx="8" cy="9" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/>'),
};

const playing = (d) => SVG(`<path d="${d}" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`);
const play = {
    first: playing('M4 3v10M12.5 3.5 6 8l6.5 4.5z'),
    back: playing('M11 3.5 4.5 8l6.5 4.5z'),
    play: playing('M4 2.5 13 8l-9 5.5z'),
    pause: playing('M4.5 3h2v10h-2zM9.5 3h2v10h-2z'),
    forward: playing('M5 3.5 11.5 8 5 12.5z'),
    last: playing('M12 3v10M3.5 3.5 10 8l-6.5 4.5z'),
};

const files = {
    folder: tree.folder,
    file: SVG(part('M3.5 1.5h6l3 3v10h-9z') + way('M9.5 1.5v3h3')),
    design: SVG(part('M3.5 1.5h6l3 3v10h-9z') + hot('M5.5 7.5h5v4.5h-5z')),
    download: line('M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10'),
    // The kinds of file, in a list of the key ones.
    notes: line('M8 4C6.5 2.8 4.5 2.5 2 2.5v10c2.5 0 4.5.3 6 1.5 1.5-1.2 3.5-1.5 6-1.5v-10c-2.5 0-4.5.3-6 1.5zM8 4v10'),
    model: line('M8 2l5.5 3v6L8 14l-5.5-3V5zM2.5 5 8 8l5.5-3M8 8v6'),
    board: line('M4 4h8v8H4zM6.5 6.5h3v3h-3zM6 4V2M10 4V2M6 14v-2M10 14v-2M4 6H2M4 10H2M14 6h-2M14 10h-2'),
    gerber: line('M8 2l6 3-6 3-6-3zM2 8l6 3 6-3M2 11l6 3 6-3'),
    archive: line('M2 3h12v3H2zM3 6v7.5h10V6M6.5 9h3'),
    table: line('M2.5 2.5h11v11h-11zM2.5 6h11M2.5 9.7h11M6.5 2.5v11'),
    document: line('M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3M6 8h4M6 11h4'),
    code: line('M5 4.5 1.5 8 5 11.5M11 4.5 14.5 8 11 11.5M9.5 2.5l-3 11'),
    picture: line('M2.5 3h11v10h-11zM2.5 11l3.5-3.5 2.5 2.5 2-2 3 3', '<circle cx="10.5" cy="5.8" r="1" fill="currentColor"/>'),
    outside: line('M7 3.5H3v9.5h9.5V9M9.5 2.5h4v4M13.5 2.5 7.5 8.5'),
    search: line('M10.2 10.2 14 14', '<circle cx="6.8" cy="6.8" r="4.3" fill="none" stroke="currentColor" stroke-width="1.3"/>'),
};

// The kinds of file the Export menu saves, by their names there.
// docs/theming.md says where each logo is from.
const tint = (d, shade = 0.35) => `<path d="${d}" fill="currentColor" opacity="${shade}"/>`;
// The makers' own shapes, in the text's colour.
const logo = (box, inner) => `<svg viewBox="${box}" width="16" height="16" aria-hidden="true"><g fill="currentColor">${inner}</g></svg>`;
const logos = {
    solidworks: logo('0 0 24 24', '<path d="M21.1854 8.0254c1.064.192 1.9321.34 2.1311.79.223.51-.936.541-1.52.552-2.7992.054-4.4862.11-4.5712 1.061-.11 1.2241 1.196 2.4572 2.486 4.1852 1.1781 1.577 2.5172 3.1351 2.1322 4.5862-.482 1.809-2.6991 2.192-4.8102 2.192-2.0211.001-3.9382-.323-4.7432-.482-1.002-.199-.852-.694-.585-.853.298-.178 2.002-.182 3.187-.252.9751-.058 3.8052-.056 4.2463-.781.54-.889-.783-2.4081-2.0001-4.0002-1.519-1.984-3.1862-4.0341-2.3031-5.5322 1.14-1.936 4.4842-1.803 6.3502-1.466m-13.6905 2.95c1.772-.104 3.9261.206 5.1342 1.1301a2.172 2.172 0 01.78 2.2771c-.698 2.7521-3.3041 6.0833-9.0933 8.6434-1.8411.813-3.2892 1.125-3.5932.906-.326-.234.624-2.052.909-2.6541.9251-1.952 2.0791-3.8532 3.2052-5.5952.414-.64 1.055-1.7521 1.634-1.6621.519.08-.089 1.26-.488 2.011-.672 1.2601-2.523 4.7603-1.912 4.9693 1.35.462 7.6803-4.3542 6.7462-7.0363-.432-1.245-3.1801-1.363-4.9122-1.363-.787 0-2.508.186-2.603-.417-.102-.5561 2.613-1.1161 4.192-1.2101M11.8672.013c2.068-.098 4.5141.342 4.9702 1.8021.747 2.3901-3.0402 5.8772-6.3383 7.5873-.809.42-1.3.536-1.504.507-.195-.027-.225-.221-.162-.355.118-.252.65-.764 1.361-1.322 3.7151-2.9001 4.9232-5.0282 4.2212-5.8903-.45-.552-2.3321-.937-4.2872-.937-.53 0-1.925.123-2.068-.367C7.942.634 9.814.108 11.866.012"/>'),
    // Its three orange faces are three shades, and the letters under the F are
    // left out, as they can't be read this small.
    fusion: logo('-14 -14 284 284', '<path opacity=".6" d="M 46.4,0.4 46.8,0 C 46.7,59.9 46.6,119.9 46.8,179.8 40.2,183.8 12.2,200.6 7.8,203.2 7.8,143.4 7.8,83.7 7.8,23.9 16.7,15.7 38.8,8.8 46.4,0.4 Z"/><path fill-rule="evenodd" d="m 46.8,0 h 171.6 c 6.1,1 12,5.7 12.2,12.3 0.2,9.3 0,18.7 0.1,28 0,46.5 0,93 0,139.5 -61.3,0.1 -122.6,0 -183.9,0 C 46.6,119.9 46.7,59.9 46.8,0 m 65,40.5 c 0,33.1 0,66.2 0,99.4 8.3,0 16.6,0.1 24.9,0 -0.1,-13.4 0,-26.7 0,-40.1 10.9,0 21.7,-0.1 32.6,0 0.1,-5.9 0.2,-11.8 0,-17.7 -10.9,0.1 -21.7,0 -32.6,0.1 -0.1,-7.9 0.1,-15.8 -0.1,-23.6 12.9,-0.2 25.8,0 38.7,-0.1 0,-6 0,-11.9 0,-17.9 -21.2,0 -42.4,0 -63.6,0 z"/><path opacity=".4" d="M230.7 40.3 C 236.6 40.3 242.6 40.1 248.5 40.4 C 248.3 112.3 248.5 184.1 248.4 256 L 40.9 256 C 35.1 254.8 29.4 250.3 29.2 244 C 29 226.2 29.1 208.3 29.1 190.5 C 35 186.9 40.9 183.4 46.8 179.8 C 108.1 179.8 169.4 179.9 230.7 179.8 C 230.7 133.3 230.7 86.8 230.7 40.3"/>'),
    freecad: logo('-1 -1 26 26', '<path d="M6 0h16v7.996a.7.7 0 0 1-.288.566l-2.173 1.58a.7.7 0 0 0-.289.565v.586c0 .224.107.434.289.566l1.895 1.377a.7.7 0 0 1 .254.783l-.649 1.997a.7.7 0 0 1-.665.484H18.03a.7.7 0 0 0-.566.288l-.344.474a.7.7 0 0 0-.1.627l.724 2.229a.7.7 0 0 1-.254.782l-1.699 1.234a.7.7 0 0 1-.823 0l-1.895-1.377a.7.7 0 0 0-.628-.099l-.556.18a.7.7 0 0 0-.45.45l-.724 2.228a.7.7 0 0 1-.665.484H2V4zm12 8V4H6v16h4v-5h4v-4h-4V8z"/>'),
    rhino: logo('0 0 24 24', '<path d="M6.823 3.103c-.1 0-.213.006-.34.017-.511.044-1.25.18-1.802.329a6.269 6.269 0 0 0-1.15.42c-.231.112-.33.178-.354.273-.023.094.028.217.16.436s.346.533.535.961c.19.428.356.97.361 1.651.006.68-.149 1.5-.245 1.962-.096.462-.133.568-.227.618-.094.05-.245.044-.525-.021-.281-.065-.69-.187-1.1-.259-.41-.072-.819-.093-1.122-.038-.304.056-.504.189-.645.369-.14.18-.224.406-.282.75A6.957 6.957 0 0 0 0 11.687c.005.317.047.49.136.584.088.094.223.109.492.054s.672-.18 1.224-.215a6.302 6.302 0 0 1 1.94.202c.685.182 1.353.49 1.95.93.598.438 1.127 1.007 1.566 1.593.438.586.787 1.189 1.004 1.541.217.353.304.455.372.42.068-.035.117-.207.145-.417a3.141 3.141 0 0 0-.02-.848 7.467 7.467 0 0 0-.32-1.365 5.617 5.617 0 0 0-.495-1.018c-.146-.247-.241-.408-.245-.51-.004-.103.085-.148.51-.315.424-.167 1.185-.457 1.958-.808.772-.351 1.556-.764 2.042-1.106.486-.341.674-.61.724-.937.05-.326-.039-.71-.16-1.076a6.93 6.93 0 0 0-.529-1.193A13.696 13.696 0 0 0 11.28 5.6a9.187 9.187 0 0 0-1.1-1.236c-.282-.255-.421-.31-.51-.29-.09.02-.131.115-.168.47-.037.356-.07.973-.144 1.559a7.468 7.468 0 0 1-.432 1.773 12.543 12.543 0 0 1-.99 1.982c-.388.64-.803 1.212-1.054 1.462-.25.25-.336.18-.477.064l-.486-.4c-.15-.125-.253-.213-.273-.293-.02-.08.045-.15.27-.448.227-.299.615-.825.96-1.478a7.75 7.75 0 0 0 .796-2.282 10.1 10.1 0 0 0 .095-2.338c-.044-.564-.124-.77-.306-.896-.137-.095-.332-.146-.638-.146zm6.48 7.034h-.012c-.084.01-.192.112-.415.294a6.86 6.86 0 0 1-1.017.7c-.458.257-1.038.507-1.51.734-.47.226-.831.429-1.004.712-.172.283-.155.648.04.85.194.204.566.246.883.259.318.013.58-.002.826.087.246.09.475.285.764.516.288.23.637.498.925.561.289.063.518-.079.766-.202.249-.124.516-.23.888-.225.371.005.847.12 1.318.37.47.248.938.63 1.184.866.247.236.272.327.245.362-.028.036-.108.018-.304-.14-.196-.157-.508-.454-.917-.688-.41-.234-.916-.404-1.4-.391-.482.013-.94.21-1.23.55-.29.34-.412.822-.546 1.164-.133.341-.28.543-.47.617-.19.074-.424.02-.703-.099-.28-.12-.604-.307-.874-.442-.269-.136-.484-.22-.62-.353-.136-.132-.195-.31-.203-.571-.01-.26.032-.6.05-.853.02-.25.018-.413-.038-.56a1.079 1.079 0 0 0-.232-.35c-.07-.07-.099-.075-.113-.058-.014.017-.012.058.01.158.023.1.067.26.05.581-.019.321-.098.803-.16 1.17-.062.366-.107.618-.02.808.087.191.306.322.707.54.4.22.982.527 1.518.855.537.327 1.027.673 1.562 1.089.534.415 1.112.9 1.5 1.238.39.339.588.532.742.59.154.059.264-.018.307-.138.044-.12.023-.285-.014-.429a1.174 1.174 0 0 0-.24-.46 4.92 4.92 0 0 0-.68-.704c-.287-.243-.614-.463-.803-.614-.19-.151-.242-.233-.212-.259.03-.026.14.004.302.108.162.103.375.28.612.459.237.178.499.356.733.584.235.228.443.506.583.706.14.201.214.324.294.372.08.049.165.022.277-.05a3.03 3.03 0 0 0 .426-.355c.178-.169.398-.393.551-.633.154-.24.242-.496.299-.772.056-.276.08-.572.247-.862.167-.29.476-.574.994-1.025.518-.451 1.244-1.07 1.891-1.664.648-.595 1.216-1.165 1.696-1.802.479-.638.87-1.342 1.067-1.743.199-.4.205-.498.14-.526-.063-.027-.198.015-.61.313-.414.297-1.106.849-1.886 1.43-.781.58-1.65 1.19-2.336 1.569-.686.378-1.19.524-1.55.562-.361.037-.58-.034-.724-.11-.143-.077-.21-.158-.224-.241-.013-.084.03-.17.135-.275.106-.106.277-.232.447-.392.17-.16.338-.354.468-.556.13-.202.22-.411.261-.592.042-.181.034-.333-.04-.376-.074-.043-.215.023-.376.11-.162.086-.343.192-.593.3a2.683 2.683 0 0 1-.92.235 1.626 1.626 0 0 1-1.088-.313c-.343-.26-.635-.71-.866-1.147-.23-.438-.398-.865-.512-1.12-.108-.242-.168-.33-.246-.33zm-2.215 4.075a.422.422 0 0 0-.294.115c-.094.086-.145.2-.034.338.112.137.385.297.636.469.252.172.481.357.666.42.184.064.323.006.402-.096.08-.102.1-.247-.003-.404-.103-.157-.327-.325-.564-.481-.238-.157-.488-.302-.681-.346a.574.574 0 0 0-.128-.015zm.252.208c.025 0 .053.003.083.01.118.026.272.115.418.211.145.096.283.2.333.289.05.089.014.163-.048.216a.255.255 0 0 1-.247.053c-.1-.031-.216-.126-.36-.219-.145-.093-.319-.184-.387-.268-.068-.084-.031-.162.029-.218a.26.26 0 0 1 .18-.074zm4.778 3.728c.211-.008.42.06.602.24.183.178.34.467.383.732.042.265-.03.505-.125.692a1.58 1.58 0 0 1-.289.397c-.074.074-.109.095-.14.095h-.003c-.033-.001-.062-.023-.208-.171a7.39 7.39 0 0 1-.573-.642c-.165-.22-.232-.383-.263-.568-.032-.185-.027-.39.082-.536.109-.146.323-.23.534-.239zm.093 1.111a.258.258 0 0 0-.153.046c-.058.041-.105.113-.093.185.012.073.085.146.174.255.089.11.195.255.264.335.068.08.1.093.127.091.029-.002.054-.018.086-.048a.349.349 0 0 0 .094-.157.518.518 0 0 0 .002-.316.668.668 0 0 0-.218-.282.476.476 0 0 0-.283-.109z"/>'),
    solidcraft: logo('116.4 53.4 791.2 904.4', '<path d="M547.883 282.66 L709.797 188.211 L709.797 375.985 ZM727.797 593.626 L727.797 407.136 L889.571 500.381 ZM530 521.17 L691.797 427.912 L691.797 655.928 L907.594 531.545 L907.594 740.159 L530 957.8 ZM116.406 510.769 L116.406 303.529 L494 521.17 L494 957.8 L314.203 854.167 L314.203 624.777 ZM134.374 272.334 L512 53.364 L691.828 157.015 L476.117 282.846 L673.752 396.761 L512 489.993 Z"/>'),
};
const exports = {
    // Steps, for its name.
    step: SVG(tint('M2 13.5V10h4V6.5h4V3h4v10.5z') + drawn('M2 13.5V10h4V6.5h4V3h4v10.5z')),
    // A surface and the lines it is drawn with.
    iges: SVG(tint('M1.8 11.5C3 6 5.5 3.5 9 3L14.2 7.5C10.5 8 8 10 7 14z', 0.25) + drawn('M1.8 11.5C3 6 5.5 3.5 9 3L14.2 7.5C10.5 8 8 10 7 14zM4.4 12.7C5.5 8 8 5.7 11.6 5.2M4.2 6.3 9.5 9.6')),
    // A solid.
    x_b: SVG(faces(0.15, 0.35, 0.6) + drawn(CUBE.outline + CUBE.front)),
    sldprt: logos.solidworks,
    f3d: logos.fusion,
    fcstd: logos.freecad,
    '3dm': logos.rhino,
    solidcraft: logos.solidcraft,
    // A body in a camera's view, as in AR.
    usdz: SVG(drawn('M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3', 'stroke-linecap="round"') + tint('M8 4.7 11 6.4 8 8 5 6.4z', 0.25) + tint('M5 6.4 8 8v3.3L5 9.6z', 0.5) + tint('M11 6.4 8 8v3.3l3-1.7z', 0.9)),
    // A printer's nozzle over its layers.
    '3mf': SVG(tint('M5 1.5h6v3L8.8 7H7.2L5 4.5z', 0.6) + drawn('M5 1.5h6v3L8.8 7H7.2L5 4.5zM4 9.5h8M2.5 11.7h11M2.5 14h11', 'stroke-linecap="round"')),
    // Triangles.
    stl: SVG(tint('M1.5 12.5 4.8 4 8 12.5zM8 12.5 11.2 4l3.3 8.5z', 0.45) + drawn('M4.8 4h6.4l3.3 8.5h-13zL8 12.5 11.2 4')),
};

export function iconSet(own = {}) {
    const all = Object.fromEntries(Object.entries({ steps, tree, tools, play, files, exports }).map(([group, set]) => [group, { ...set, ...own[group] }]));
    // (A page that has one for both keeps it.)
    if (own.tools?.projection && !own.tools.perspective) all.tools.perspective = own.tools.projection;
    return all;
}
